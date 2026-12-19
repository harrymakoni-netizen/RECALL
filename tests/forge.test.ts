// The real resolver runs against in-memory Jira and KVS doubles (mocked
// integration tests; no Atlassian credentials or network).
import { beforeEach, describe, it, expect, vi } from "vitest";
import type { Case, Workspace } from "../src/contracts";
import { handler } from "../src";
import { late, receipts, resolution } from "../src/core/import";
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

const op = () => crypto.randomUUID();
const task = (c: Case, findingId = "asset:B", extra: object = {}) => ({
  type: "task",
  findingId,
  operationId: op(),
  summary: "Check cleaning",
  ...extra,
});

beforeEach(async () => {
  reset();
  await ready();
});

describe("Forge resolver contracts against test doubles", () => {
  it("denies unknown projects, observers, missing permissions and forged browser identity", async () => {
    await sampleCase();
    expect(await invoke("viewer", "loadSample", { sample: 1 })).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    expect(await invoke("outsider", "getCase")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    // A client-supplied identity is ignored: the trusted principal decides.
    const forged = await invoke<Workspace>("viewer", "getCase", { accountId: "coord" });
    expect(unwrap(forged).actor).toMatchObject({ id: "viewer", role: "observer" });
    expect(await invoke("viewer", "updateCase", {
      caseId: "RC-014",
      revision: 1,
      command: { type: "tolerance", grams: 5 },
    })).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("binds previews to actor and revision and exercises the full sample review", async () => {
    let c = await sampleCase();
    expect(c.tasks).toHaveLength(0);
    for (const file of [late, receipts, resolution]) {
      const r = ref(c);
      const { previewId } = unwrap(
        await invoke<{ previewId: string }>("coord", "previewImport", { ...r, file }),
      );
      expect((await load()).cases[0].revision).toBe(c.revision);
      const payload = { ...r, previewId, operationId: op() };
      expect(await invoke("qa", "commitImport", payload)).toMatchObject({
        ok: false,
        code: "STALE_REVISION",
      });
      c = unwrap(await invoke("coord", "commitImport", payload));
      // An exact retry of the same operation returns the same result.
      expect(unwrap(await invoke("coord", "commitImport", payload)).revision).toBe(c.revision);
    }
    c = unwrap(await command("coord", "requestReview", c, { type: "requestReview" }));
    expect(c.phase).toBe("In review");
    expect(
      await command("coord", "signExercise", c, { type: "sign", reason: "Self" }),
    ).toMatchObject({ ok: false, code: "FORBIDDEN" });
    c = unwrap(await command("qa", "signExercise", c, { type: "sign", reason: "Exercise complete" }));
    expect(c.phase).toBe("Exercise closed");
    // Revocation keeps the signed decision and records why.
    c = unwrap(await command("qa2", "reopenCase", c, { type: "reopen", reason: "New receipt dispute" }));
    expect(c.phase).toBe("Reopened");
    expect(c.decisions.map((d) => d.action)).toContain("Exercise closed");
    expect(c.decisions.at(-1)).toMatchObject({ action: "Exercise reopened", actor: "qa2" });
    expect(jira.posts).toHaveLength(0);
  });

  it("returns root-specific paths and grounded revision changes", async () => {
    const c = await sampleCase();
    const r = unwrap(
      await invoke<{ paths: string[][] }>("coord", "trace", {
        ...ref(c),
        direction: "forward",
        nodeId: "SGR-0300",
      }),
    );
    expect(r.paths.flat()).toContain("B");
    expect(r.paths.flat()).not.toContain("A");
    const next = await importFile(c, late);
    const result = unwrap(
      await invoke<{ text: string }>("viewer", "explainFinding", { ...ref(next), findingId: "changes" }),
    );
    expect(result.text).toContain("9,800");
  });

  it("leaves a lost POST response unconfirmed and reconciles by correlation instead of retrying", async () => {
    const c = await sampleCase();
    jira.postMode = "lostResponse";
    expect(await command("coord", "createFollowUp", c, task(c))).toMatchObject({
      ok: false,
      code: "UNCONFIRMED",
    });
    const pending = (await load()).cases[0];
    expect(pending.tasks[0]).toMatchObject({ sync: "unconfirmed" });
    // A blind retry against the old revision is stale; against the new one the
    // finding already has a reservation.
    expect(await command("coord", "createFollowUp", c, task(c))).toMatchObject({
      ok: false,
      code: "STALE_REVISION",
    });
    expect(await command("coord", "createFollowUp", pending, task(pending))).toMatchObject({
      ok: false,
      code: "INVALID_RECORD",
    });
    const linked = unwrap(
      await command("coord", "reconcileFollowUp", pending, { type: "reconcile", findingId: "asset:B" }),
    );
    expect(linked.tasks[0]).toMatchObject({ key: "QA-50", sync: "current", issueId: "10050" });
    expect(jira.posts).toHaveLength(1);
  });

  it("refreshes status and denies inaccessible issue details", async () => {
    let c = await sampleCase();
    c = unwrap(await command("coord", "createFollowUp", c, task(c)));
    expect(c.tasks[0]).toMatchObject({ done: false, key: "QA-50", url: "/browse/QA-50" });
    jira.byIdOrKey("QA-50")!.status = "done";
    const updated = unwrap(await command("coord", "refresh", c, { type: "refresh" }));
    expect(updated.tasks[0]).toMatchObject({ done: true, status: "Done" });
    expect(
      unwrap(await invoke<Workspace>("viewer", "getCase", {}, { issueKey: "QA-50" })).cases,
    ).toHaveLength(1);
    jira.byIdOrKey("QA-50")!.hiddenFrom.add("coord");
    const view = await load();
    expect(view.cases[0].stale).toBe(true);
    expect(JSON.stringify(view.cases)).not.toContain("QA-50");
    jira.byIdOrKey("QA-50")!.hiddenFrom.add("viewer");
    expect(await invoke("viewer", "getCase", {}, { issueKey: "QA-50" })).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
  });

  it("allows only an authorised coordinator to repair an inaccessible issue while stale", async () => {
    let c = await sampleCase();
    c = unwrap(await command("coord", "createFollowUp", c, task(c)));
    jira.issues.delete("10050");
    const replacement = jira.addIssue("42", "[RECALL RC-014 asset:B] Recreated");
    const cmd = { type: "relink", findingId: "asset:B", key: replacement.key };
    expect(await command("viewer", "relink", c, cmd)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await command("qa", "relink", c, cmd)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await command("coord", "updateCase", c, { type: "tolerance", grams: 100 })).toMatchObject({
      ok: false,
      code: "STALE_REVISION",
    });
    // An unmarked issue cannot be linked.
    const other = jira.addIssue("42", "Unrelated");
    expect(await command("coord", "relink", c, { ...cmd, key: other.key })).toMatchObject({
      ok: false,
      code: "INVALID_RECORD",
    });
    const repaired = unwrap(await command("coord", "relink", c, cmd));
    expect(repaired.stale).toBe(false);
    expect(repaired.tasks[0]).toMatchObject({ key: replacement.key, sync: "current" });
    expect(jira.posts).toHaveLength(1);
  });

  it("fails closed for disabled writes, invalid required options and client-supplied status", async () => {
    const c = await sampleCase();
    expect(
      await command("coord", "updateCase", c, { type: "status", done: true, key: "QA-50" }),
    ).toMatchObject({ ok: false });
    jira.requiredFields = [
      {
        fieldId: "priority",
        name: "Priority",
        required: true,
        schema: { type: "priority" },
        allowedValues: [{ id: "2", name: "High" }],
      },
    ];
    expect(
      await command("coord", "createFollowUp", c, task(c, "asset:B", { fields: { priority: "0" } })),
    ).toMatchObject({ ok: false, code: "INVALID_RECORD" });
    expect((await load()).cases[0].tasks).toHaveLength(0);
    const s = unwrap(await invoke<any>("admin", "getSetup"));
    unwrap(await invoke("admin", "configureProject", { version: s.config.version, jira: { writes: false } }));
    expect(await command("coord", "createFollowUp", c, task(c))).toMatchObject({
      ok: false,
      code: "NOT_CONFIGURED",
    });
    expect(jira.posts).toHaveLength(0);
  });
});
