// Jira follow-up workflow: preview, creation, duplicate prevention,
// uncertain outcomes and synchronisation (mocked Jira; not a live test).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Case, FollowUpPreview } from "../src/contracts";
import { handler } from "../src";
import { analyze } from "../src/core/analysis";
import { late, receipts } from "../src/core/import";
import { RELEASE_AFTER_MS } from "../src/backend/cases";
import {
  command,
  importFile,
  invoke,
  jira,
  load,
  ready,
  ref,
  reset,
  sampleCase,
  unwrap,
  useHandler,
} from "./helpers/harness";

vi.mock("@forge/kvs", async () => (await import("./helpers/harness")).kvsModule());
vi.mock("@forge/api", async (orig) =>
  (await import("./helpers/harness")).apiModule(await orig()),
);
useHandler(handler as never);

const task = (findingId: string, extra: object = {}) => ({
  type: "task",
  findingId,
  operationId: crypto.randomUUID(),
  summary: "Obtain an independent receipt",
  ...extra,
});
const preview = (c: Case, findingId: string, user = "coord") =>
  invoke<FollowUpPreview>(user, "previewFollowUp", {
    ...ref(c),
    findingId,
    operationId: crypto.randomUUID(),
  }).then(unwrap);

let c: Case;
beforeEach(async () => {
  reset();
  await ready();
  c = await sampleCase();
  c = await importFile(c, late);
  c = await importFile(c, receipts);
});

describe("follow-up preview", () => {
  it("builds a grounded preview for the 800-bottle recovery gap", async () => {
    const p = await preview(c, "receipt:S4");
    expect(p).toMatchObject({
      marker: "[RECALL RC-014 receipt:S4]",
      project: { key: "QA" },
      issueType: { id: "1001", name: "Task" },
      suggestedRole: "Logistics coordinator",
      writesEnabled: true,
    });
    const text = JSON.stringify(p.sections);
    expect(text).toContain("RC-014");
    expect(text).toContain("SGR-0248");
    expect(text).toContain("800 units to Gweru");
    expect(text).toContain("covers 0 units; 800 remain");
    expect(text).toContain("E1X");
    expect(text).toContain("does not verify industrial evidence");
    expect(p.blocked).toBeUndefined();
  });

  it("explains why a preview cannot be submitted instead of failing silently", async () => {
    expect((await preview(c, "receipt:S4", "qa")).blocked).toBeTruthy();
    jira.users.coord.perms["42"] = ["BROWSE_PROJECTS"];
    expect((await preview(c, "receipt:S4")).blocked).toMatch(/create issues/i);
  });
});

describe("follow-up creation", () => {
  it("creates one genuine issue with the correlation property, ADF body and stable link", async () => {
    const next = unwrap(await command("coord", "createFollowUp", c, task("receipt:S4", { assignee: "inv" })));
    expect(jira.posts).toHaveLength(1);
    const body = jira.posts[0].body;
    expect(body.fields.summary).toBe("[RECALL RC-014 receipt:S4] Obtain an independent receipt");
    expect(body.fields.description).toMatchObject({ type: "doc", version: 1 });
    expect(body.fields.assignee).toEqual({ accountId: "inv" });
    expect(body.properties[0]).toMatchObject({ key: "recall-link", value: { caseId: "RC-014", findingId: "receipt:S4", projectId: "42" } });
    expect(next.tasks[0]).toMatchObject({ key: "QA-50", issueId: "10050", sync: "current", url: "/browse/QA-50", assignee: "Ivy Investigator" });
    expect(next.decisions.map((d) => d.action).slice(-2)).toEqual(["Jira submission pending", "Jira task linked"]);
  });

  it("prevents duplicate tasks for one finding, including simultaneous submissions", async () => {
    const results = await Promise.all([
      command("coord", "createFollowUp", c, task("receipt:S4")),
      command("admin", "createFollowUp", c, task("receipt:S4")),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(jira.posts).toHaveLength(1);
    const latest = (await load()).cases[0];
    expect(await command("coord", "createFollowUp", latest, task("receipt:S4"))).toMatchObject({ ok: false, code: "INVALID_RECORD" });
    expect(jira.posts).toHaveLength(1);
  });

  it("removes the reservation and reports Jira's reason when Jira rejects the request", async () => {
    jira.postMode = "reject";
    const r = await command("coord", "createFollowUp", c, task("receipt:S4"));
    expect(r).toMatchObject({ ok: false, code: "INVALID_RECORD" });
    expect(!r.ok && r.message).toContain("customfield_1");
    const latest = (await load()).cases[0];
    expect(latest.tasks).toHaveLength(0);
    expect(latest.decisions.at(-1)!.action).toBe("Jira rejected request");
  });

  it("offers only assignable users to coordinators", async () => {
    const users = unwrap(await invoke<{ accountId: string }[]>("coord", "searchAssignees", { query: "i" }));
    expect(users.map((u) => u.accountId)).toContain("inv");
    expect(users.map((u) => u.accountId)).not.toContain("viewer");
    expect(await invoke("viewer", "searchAssignees", { query: "i" })).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("rejects assignees Jira would not accept and non-coordinators", async () => {
    expect(await command("coord", "createFollowUp", c, task("receipt:S4", { assignee: "outsider" }))).toMatchObject({ ok: false, code: "INVALID_RECORD" });
    expect(await command("inv", "createFollowUp", c, task("receipt:S4"))).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(jira.posts).toHaveLength(0);
  });

  it("never releases a reservation while Jira holds the issue, and allows release after a confirmed absence", async () => {
    jira.postMode = "networkError";
    expect(await command("coord", "createFollowUp", c, task("receipt:S4"))).toMatchObject({ code: "UNCONFIRMED" });
    let latest = (await load()).cases[0];
    expect(await command("coord", "reconcileFollowUp", latest, { type: "reconcile", findingId: "receipt:S4" })).toMatchObject({ code: "INVALID_RECORD" });
    expect(await command("coord", "releaseFollowUp", latest, { type: "release", findingId: "receipt:S4" })).toMatchObject({ code: "INVALID_RECORD" });
    vi.useFakeTimers({ now: Date.now() + RELEASE_AFTER_MS + 1000, toFake: ["Date"] });
    try {
      latest = unwrap(await command("coord", "releaseFollowUp", latest, { type: "release", findingId: "receipt:S4" }));
    } finally {
      vi.useRealTimers();
    }
    expect(latest.tasks).toHaveLength(0);
    jira.postMode = "ok";
    const created = unwrap(await command("coord", "createFollowUp", latest, task("receipt:S4")));
    expect(created.tasks[0].sync).toBe("current");
    expect(jira.posts).toHaveLength(2);
    expect(jira.issues.size).toBe(1);
  });

  it("refuses release when the issue exists, even after the wait", async () => {
    jira.postMode = "lostResponse";
    await command("coord", "createFollowUp", c, task("receipt:S4"));
    const latest = (await load()).cases[0];
    vi.useFakeTimers({ now: Date.now() + RELEASE_AFTER_MS + 1000, toFake: ["Date"] });
    try {
      expect(await command("coord", "releaseFollowUp", latest, { type: "release", findingId: "receipt:S4" })).toMatchObject({ code: "INVALID_RECORD" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the core demonstration", () => {
  it("keeps review blocked when every Jira task is done but 800 bottles lack distinct evidence", async () => {
    let latest = c;
    for (const f of ["receipt:S4", "duplicate:R1X", "asset:B"])
      latest = unwrap(await command("coord", "createFollowUp", latest, task(f)));
    for (const issue of jira.issues.values()) issue.status = "done";
    latest = unwrap(await command("coord", "refresh", latest, { type: "refresh" }));
    expect(latest.tasks.every((t) => t.done && t.sync === "current")).toBe(true);
    const a = analyze(latest);
    expect(a.mass.gapG).toBe(0);
    expect(a.recovery.missing).toBe(800);
    expect(a.eligible).toBe(false);
    expect(a.checks.find((x) => x.label === "Jira tasks")!.ok).toBe(true);
    expect(a.checks.find((x) => x.label === "Shipment recovery")!.ok).toBe(false);
    expect(await command("coord", "requestReview", latest, { type: "requestReview" })).toMatchObject({ ok: false, code: "INVALID_RECORD" });
  });

  it("reopens readiness when a completed Jira task is reopened", async () => {
    let latest = unwrap(await command("coord", "createFollowUp", c, task("receipt:S4")));
    jira.byIdOrKey("QA-50")!.status = "done";
    latest = unwrap(await command("coord", "refresh", latest, { type: "refresh" }));
    jira.byIdOrKey("QA-50")!.status = "indeterminate";
    const view = (await load()).cases[0];
    expect(view.stale).toBe(true);
    expect(await command("coord", "updateCase", latest, { type: "tolerance", grams: 1 })).toMatchObject({ code: "STALE_REVISION" });
    latest = unwrap(await command("coord", "refresh", latest, { type: "refresh" }));
    expect(latest.tasks[0]).toMatchObject({ done: false, status: "In Progress" });
    expect(analyze(latest).checks.find((x) => x.label === "Jira tasks")!.ok).toBe(false);
  });
});
