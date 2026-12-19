// Persistence: optimistic concurrency, interrupted writes, idempotency and
// limits (mocked KVS that models FAIL_IF_EXISTS and prefix queries).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Case } from "../src/contracts";
import { handler } from "../src";
import { late, receipts } from "../src/core/import";
import {
  command,
  importFile,
  invoke,
  load,
  ready,
  ref,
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
useHandler(handler as never);
beforeEach(async () => {
  reset();
  await ready();
});

const ok = (results: { ok: boolean }[]) => results.filter((r) => r.ok).length;

describe("optimistic concurrency", () => {
  it("lets exactly one of two simultaneous edits win; the other is told to reload", async () => {
    const c = await sampleCase();
    const results = await Promise.all([
      command("coord", "updateCase", c, { type: "tolerance", grams: 100 }),
      command("admin", "updateCase", c, { type: "tolerance", grams: 200 }),
    ]);
    expect(ok(results)).toBe(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ code: "STALE_REVISION" });
    const saved = (await load()).cases[0];
    expect(saved.revision).toBe(2);
    expect([100, 200]).toContain(saved.toleranceG);
    expect(saved.decisions).toHaveLength(2);
  });

  it("never lets two reviewers both sign, nor overwrite each other's evidence decisions", async () => {
    let c = await sampleCase();
    c = await importFile(c, late);
    c = await importFile(c, receipts);
    const decide = (user: string, verdict: string) =>
      command(user, "reviewEvidence", c, { type: "reviewEvidence", evidenceId: "E1X", verdict, reason: user + " decision" });
    const results = await Promise.all([decide("qa", "rejected"), decide("qa2", "accepted")]);
    expect(ok(results)).toBe(1);
    const saved = (await load()).cases[0];
    const e = saved.evidence.find((x) => x.id === "E1X")!;
    expect(e.verifiedBy === "qa" ? e.state === "rejected" : e.state === "accepted").toBe(true);
  });

  it("rejects simultaneous approval attempts after a review request except one", async () => {
    let c = await sampleCase();
    for (const f of [late, receipts]) c = await importFile(c, f);
    const { resolution } = await import("../src/core/import");
    c = await importFile(c, resolution);
    c = unwrap(await command("coord", "requestReview", c, { type: "requestReview" }));
    const results = await Promise.all([
      command("qa", "signExercise", c, { type: "sign", reason: "QA one" }),
      command("qa2", "signExercise", c, { type: "sign", reason: "QA two" }),
    ]);
    expect(ok(results)).toBe(1);
    const saved = (await load()).cases[0];
    expect(saved.decisions.filter((d) => d.action === "Exercise closed")).toHaveLength(1);
  });

  it("creates distinct cases under concurrent sample loads", async () => {
    const results = await Promise.all([0, 0, 0].map(() => invoke<Case>("coord", "loadSample", { sample: 0 })));
    const ids = results.map((r) => unwrap(r).id).sort();
    expect(new Set(ids).size).toBe(3);
    expect((await load()).cases).toHaveLength(3);
  });

  it("lets a reviewer revoke a decision through the resolver, and nobody else", async () => {
    let c = await sampleCase();
    c = await importFile(c, late);
    c = await importFile(c, receipts);
    const revoke = { type: "revokeEvidence", evidenceId: "E1", reason: "Wrong dock log" };
    for (const user of ["coord", "inv", "viewer"])
      expect(await command(user, "reviewEvidence", c, revoke)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    const next = unwrap(await command("qa", "reviewEvidence", c, revoke));
    expect(next.evidence.find((e) => e.id === "E1")!.state).toBe("pending");
    expect(next.decisions.at(-1)!.action).toBe("Evidence decision revoked");
    // Replaying against the old revision is stale, never a second revocation.
    expect(await command("qa2", "reviewEvidence", c, revoke)).toMatchObject({ ok: false, code: "STALE_REVISION" });
  });
});

describe("interrupted writes", () => {
  it("rolls forward when a commit succeeded but its head hint was never written", async () => {
    const c = await sampleCase();
    store.failSet = (key) => key.endsWith(":head");
    const next = unwrap(await command("coord", "updateCase", c, { type: "tolerance", grams: 50 }));
    store.failSet = null;
    expect(next.revision).toBe(2);
    const saved = (await load()).cases[0];
    expect(saved).toMatchObject({ revision: 2, toleranceG: 50 });
    // A writer still based on revision 1 cannot overwrite revision 2.
    expect(await command("admin", "updateCase", c, { type: "tolerance", grams: 9 })).toMatchObject({ code: "STALE_REVISION" });
  });

  it("leaves no visible change when the revision write itself fails", async () => {
    const c = await sampleCase();
    store.failSet = (key) => key.includes(":rev:2");
    expect(await command("coord", "updateCase", c, { type: "tolerance", grams: 50 })).toMatchObject({ ok: false, code: "UNAVAILABLE" });
    store.failSet = null;
    expect((await load()).cases[0]).toMatchObject({ revision: 1, toleranceG: 0 });
    // The user can simply retry.
    expect(unwrap(await command("coord", "updateCase", c, { type: "tolerance", grams: 50 })).revision).toBe(2);
  });

  it("hides a case whose creation was interrupted before registration", async () => {
    store.failSet = (key) => key.includes(":case:");
    expect(await invoke("coord", "loadSample", { sample: 0 })).toMatchObject({ ok: false });
    store.failSet = null;
    expect((await load()).cases).toHaveLength(0);
    // The orphaned ID is never reused for a different case.
    expect(unwrap(await invoke<Case>("coord", "loadSample", { sample: 0 })).id).toBe("RC-014-2");
  });

  it("reads a corrupted head hint safely", async () => {
    const c = await sampleCase();
    const head = [...store.data.keys()].find((k) => k.endsWith(":c:RC-014:head"))!;
    store.data.set(head, 99);
    expect((await load()).cases[0].revision).toBe(c.revision);
  });
});

describe("idempotency, limits and archive", () => {
  it("treats a repeated import commit with the same operation ID as one change", async () => {
    const c = await sampleCase();
    const { previewId } = unwrap(await invoke<{ previewId: string }>("coord", "previewImport", { ...ref(c), file: late }));
    const payload = { ...ref(c), previewId, operationId: crypto.randomUUID() };
    const [a, b] = [unwrap(await invoke("coord", "commitImport", payload)), unwrap(await invoke("coord", "commitImport", payload))];
    expect(a.revision).toBe(2);
    expect(b.revision).toBe(2);
    // Another user cannot replay someone else's operation ID.
    expect(await invoke("admin", "commitImport", payload)).toMatchObject({ ok: false });
  });

  it("archives a case only with explicit confirmation and never touches Jira", async () => {
    const c = await sampleCase();
    expect(await invoke("viewer", "archiveCase", { ...ref(c), confirm: c.id })).toMatchObject({ code: "FORBIDDEN" });
    expect(await invoke("coord", "archiveCase", { ...ref(c), confirm: "yes" })).toMatchObject({ code: "INVALID_RECORD" });
    unwrap(await invoke("coord", "archiveCase", { ...ref(c), confirm: c.id }));
    expect((await load()).cases).toHaveLength(0);
    // History is retained, and a new sample gets a new identifier.
    expect([...store.data.keys()].some((k) => k.includes(":c:RC-014:rev:1"))).toBe(true);
    expect(unwrap(await invoke<Case>("coord", "loadSample", { sample: 0 })).id).toBe("RC-014-2");
  });

  it("caps active cases per project", async () => {
    for (let i = 0; i < 12; i++) unwrap(await invoke("coord", "loadSample", { sample: i % 3 }));
    expect(await invoke("coord", "loadSample", { sample: 0 })).toMatchObject({ ok: false, code: "INVALID_RECORD" });
  });
});
