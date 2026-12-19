// Jira event synchronisation and the ATLAS Rovo actions (mocked platform).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Case } from "../src/contracts";
import * as app from "../src";
import { late, receipts } from "../src/core/import";
import {
  asUser,
  command,
  importFile,
  jira,
  load,
  ready,
  reset,
  sampleCase,
  store,
  unwrap,
  useHandler,
} from "./helpers/harness";

vi.mock("@forge/kvs", async () => (await import("./helpers/harness")).kvsModule());
vi.mock("@forge/api", async (orig) =>
  (await import("./helpers/harness")).apiModule(await orig()),
);
useHandler(app.handler as never);

let c: Case;
beforeEach(async () => {
  reset();
  await ready();
  c = await sampleCase();
  c = await importFile(c, late);
  c = await importFile(c, receipts);
  c = unwrap(
    await command("coord", "createFollowUp", c, {
      type: "task",
      findingId: "receipt:S4",
      operationId: crypto.randomUUID(),
      summary: "Obtain receipt",
    }),
  );
});

const event = (eventType: string, issueId = "10050", timestamp?: string) =>
  app.events(
    { eventType, issue: { id: issueId, key: "QA-50", fields: {} }, ...(timestamp ? { timestamp } : {}) },
    { installContext: "ari:cloud:jira::site/site-1" },
  );

describe("Jira event synchronisation", () => {
  it("preserves the epoch milliseconds string from a delayed Jira event", async () => {
    await event("avi:jira:updated:issue", "10050", String(Date.parse(c.lastSync)-60000));
    expect((await load()).cases[0].stale).toBe(false);
  });
  it("flags the linked case stale without writing revisions or calling Jira", async () => {
    const calls = jira.calls.length;
    const before = store.sets;
    const later = new Date(Date.now() + 60_000).toISOString();
    expect(await event("avi:jira:updated:issue", "10050", later)).toMatchObject({ handled: true, changed: true });
    expect(jira.calls.length).toBe(calls);
    expect(store.sets - before).toBe(1); // only the signal
    const ws = await load();
    expect(ws.cases[0].revision).toBe(c.revision);
    expect(ws.cases[0].stale).toBe(true);
    expect(ws.setup!.events).toHaveProperty(c.id);
  });

  it("ignores duplicate, out-of-order, unlinked and foreign-site events", async () => {
    const t1 = new Date(Date.now() + 60_000).toISOString();
    const t0 = new Date(Date.now() + 30_000).toISOString();
    expect(await event("avi:jira:updated:issue", "10050", t1)).toMatchObject({ changed: true });
    expect(await event("avi:jira:updated:issue", "10050", t1)).toMatchObject({ changed: false });
    expect(await event("avi:jira:assigned:issue", "10050", t0)).toMatchObject({ changed: false });
    expect(await event("avi:jira:updated:issue", "99999")).toMatchObject({ handled: false });
    expect(await event("avi:jira:commented:issue")).toMatchObject({ handled: false });
    expect(
      await app.events({ eventType: "avi:jira:updated:issue", issue: { id: "10050" } }, { installContext: "ari:cloud:jira::site/site-2" }),
    ).toMatchObject({ handled: false });
    expect(await app.events({ nonsense: true }, {})).toMatchObject({ handled: false });
  });

  it("treats a delayed event older than the last refresh as already applied", async () => {
    const old = new Date(Date.parse(c.lastSync) - 60_000).toISOString();
    expect(await event("avi:jira:updated:issue", "10050", old)).toMatchObject({ changed: true });
    expect((await load()).cases[0].stale).toBe(false);
  });

  it("handles deletion: the user's next view marks the link missing; manual refresh still works", async () => {
    jira.issues.delete("10050");
    await event("avi:jira:deleted:issue", "10050", new Date(Date.now() + 1000).toISOString());
    const view = (await load()).cases[0];
    expect(view.stale).toBe(true);
    expect(view.tasks[0]).toMatchObject({ sync: "missing", key: "" });
  });
});

const ctx = (user: string) => ({ principal: { accountId: user }, installContext: "ari:cloud:jira::site/site-1" });
const ask = <T = any>(fn: keyof typeof app, user: string, input: Record<string, unknown> = {}) =>
  asUser(user, () =>
    (app[fn] as unknown as (p: unknown, c: unknown) => Promise<T>)(
      { projectKey: "QA", ...input, context: { cloudId: "site-1" } },
      ctx(user),
    ),
  );

describe("ATLAS Rovo actions", () => {
  it("summarises with exact numbers, citations and disclosures", async () => {
    const r = await ask("atlasSummary", "viewer", { caseId: "RC-014" });
    expect(r).toMatchObject({
      source: "RECALL deterministic engine",
      caseId: "RC-014",
      revision: c.revision,
      facts: { trackedUnits: 9800, directUnits: 7800, indirectUnitsUnderReview: 2000, materialGapG: 0, outstandingRecoveryUnits: 800, distinctVerifiedRecoveryUnits: 9000, eligibleForHumanReview: false },
    });
    expect(r.citations).toEqual(expect.arrayContaining(["SGR-0248", "S4"]));
    expect(r.disclosures.join(" ")).toMatch(/does not certify product safety/);
    expect(r.jira).toEqual([{ key: "QA-50", findingId: "receipt:S4", done: false, url: "/browse/QA-50" }]);
  });

  it("answers the duplicate receipt and recovery questions", async () => {
    const r = await ask("atlasRecovery", "viewer");
    expect(r.answer).toContain("S4 → Gweru: 0 of 800 units");
    expect(r.answer).toContain("R1");
    expect(r.facts.duplicateClaims).toBe(1);
    const f = await ask("atlasFinding", "viewer", { findingId: "receipt:S4" });
    expect(f.answer).toContain("unknown — information is missing");
    expect(f.answer).toContain("QA-50");
    const list = await ask("atlasFinding", "viewer");
    expect(list.answer).toContain("duplicate:R1X");
  });

  it("explains balance, equipment, readiness, briefing, trace and revision changes", async () => {
    expect((await ask("atlasBalance", "viewer")).facts).toMatchObject({ receivedG: 1000000, usedG: 780000, stockG: 200000, wasteG: 20000, gapG: 0 });
    const eq = await ask("atlasEquipment", "viewer", { assetId: "T1" });
    expect(eq.answer).toContain("Run B");
    expect(eq.facts.unresolved).toBe(1);
    const ready = await ask("atlasReadiness", "viewer");
    expect(ready.facts.eligibleForHumanReview).toBe(false);
    expect(ready.disclosures.join(" ")).toContain("not an approval");
    const brief = await ask("atlasBriefing", "viewer");
    expect(brief.answer).toContain("800 remain outstanding");
    expect(brief.disclosures.join(" ")).toContain("Synthetic exercise data");
    const trace = await ask("atlasTrace", "viewer", { lotId: "SGR-0248" });
    expect(trace.answer).toContain("SGR-0248 → I4 → D");
    const diff = await ask("atlasCompare", "viewer", { fromRevision: 1 });
    expect(diff.answer).toContain("Tracked units · 9,000 → 9,800");
    expect(diff.answer).toContain("Material gap · 80 kg → 0 kg");
  });

  it("lists investigations and infers the case from Jira issue context", async () => {
    const list = await ask("atlasList", "viewer");
    expect(list.investigations).toEqual([{ caseId: "RC-014", title: "Sugar lot investigation" }]);
    const r = await asUser("viewer", () =>
      app.atlasSummary({ context: { cloudId: "site-1", jira: { projectKey: "QA", issueId: "10050" } } }, ctx("viewer")) as Promise<any>,
    );
    expect(r.caseId).toBe("RC-014");
  });

  it("enforces the same permissions and never writes", async () => {
    const sets = store.sets;
    expect(await ask("atlasSummary", "outsider")).toMatchObject({ error: "FORBIDDEN" });
    expect(await ask("atlasSummary", "admin", { projectKey: "OPS" })).toMatchObject({ error: "NOT_CONFIGURED" });
    expect(
      await asUser("viewer", () => app.atlasSummary({ context: { cloudId: "site-1" } }, ctx("viewer"))),
    ).toMatchObject({ error: "INVALID_RECORD" });
    expect(await asUser("viewer", () => app.atlasSummary({ projectKey: "QA" }, { installContext: "x" }))).toMatchObject({ error: "FORBIDDEN" });
    expect(await ask("atlasSummary", "viewer", { caseId: "RC-999" })).toMatchObject({ error: "FORBIDDEN" });
    expect(await ask("atlasSummary", "viewer", { caseId: "../etc" })).toMatchObject({ error: "INVALID_RECORD" });
    // Hidden issues are not disclosed through ATLAS either.
    jira.byIdOrKey("QA-50")!.hiddenFrom.add("viewer");
    const r = await ask("atlasSummary", "viewer");
    expect(JSON.stringify(r)).not.toContain("QA-50");
    expect(store.sets).toBe(sets);
  });

  it("strips control characters from untrusted record text", async () => {
    const { clean } = await import("../src/core/insights");
    expect(clean("ok\u0000\u001b[31mred")).toBe("ok[31mred");
  });
});
