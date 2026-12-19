import { afterEach, describe, expect, it, vi } from "vitest";
import type { Actor, Case, Command, ImportFile } from "../src/contracts";
import { analyze } from "../src/core/analysis";
import { applyCommand } from "../src/core/commands";
import {
  correction,
  late,
  receipts,
  resolution,
  sample,
} from "../src/core/import";

const now = "2026-12-15T08:00:00+02:00";
const coordinator: Actor = {
  projectId: "LOCAL",
  id: "coordinator",
  role: "coordinator",
};
const investigator: Actor = {
  ...coordinator,
  id: "operator",
  role: "investigator",
};
const reviewer: Actor = { ...coordinator, id: "reviewer", role: "reviewer" };
const observer: Actor = { ...coordinator, id: "observer", role: "observer" };

const act = (c: Case, cmd: Command, actor = coordinator) =>
  applyCommand(c, cmd, actor, now);
const append = (c: Case, file: ImportFile, actor = coordinator) =>
  act(c, { type: "import", file }, actor);
const ready = () =>
  [late, receipts, resolution].reduce<Case>(
    (c, file) => append(c, file),
    sample(0),
  );
const review = () => act(ready(), { type: "requestReview" });
const sign: Command = {
  type: "sign",
  reason: "  Reconciled every shipment against the exercise file.  ",
};
const task: Command = {
  type: "task",
  summary: "Confirm S2",
  findingId: "receipt:S2",
  operationId: "op-01",
};
const pending: ImportFile = {
  schema: 1,
  plantId: "01",
  importId: "FIELD",
  receipts: [
    {
      id: "FIELD-R",
      reference: "FR1",
      issuerId: "Dock",
      shipmentId: "S1",
      units: 4000,
      evidenceId: "FIELD-E",
    },
  ],
  evidence: [
    {
      id: "FIELD-E",
      sourceId: "FIELD-R",
      submittedBy: investigator.id,
      state: "pending",
      reason: "Dock receipt",
    },
  ],
};
const accept: Command = {
  type: "reviewEvidence",
  evidenceId: "FIELD-E",
  verdict: "accepted",
  reason: "Verified against dock log",
};
const forbidden = (run: () => unknown) =>
  expect(run).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));
const invalid = (run: () => unknown) =>
  expect(run).toThrowError(expect.objectContaining({ code: "INVALID_RECORD" }));

describe("Access boundaries and evidence custody", () => {
  it("11 denies every observer or foreign-project mutation without revealing existence or changing records", () => {
    const c = sample(0);
    const original = structuredClone(c);
    const commands: Command[] = [
      { type: "import", file: late },
      { type: "root", lotId: "SGR-0300" },
      { type: "tolerance", grams: 100 },
      task,
      { type: "status", key: "unknown", done: true },
      { type: "relink", findingId: "secret", key: "SIM-1" },
      accept,
      { type: "requestReview" },
      sign,
    ];
    for (const cmd of commands) {
      forbidden(() => act(c, cmd, observer));
      forbidden(() => act(c, cmd, { ...coordinator, projectId: "42" }));
    }
    forbidden(() => act(c, task, { ...coordinator, id: "" }));
    expect(c).toEqual(original);
  });
  it("allows an investigator to submit receipt evidence without granting production edit rights", () => {
    const c = sample(0);
    forbidden(() => append(c, late, investigator));
    forbidden(() => act(c, task, investigator));
    forbidden(() => act(c, { type: "requestReview" }, investigator));
    forbidden(() => act(c, { type: "root", lotId: c.rootLotId }, investigator));
    const draft = append(c, pending, investigator);
    expect(draft.decisions.at(-1)).toMatchObject({
      actor: investigator.id,
      revision: 2,
      previousRevision: 1,
      time: now,
    });
    expect(analyze(draft).recovery.verified).toBe(0);
    expect(c.receipts).toHaveLength(0);
  });
  it("checks identity independently of role and never allows a second verdict", () => {
    const draft = append(sample(0), pending, investigator);
    forbidden(() => act(draft, accept, investigator));
    forbidden(() => act(draft, accept, coordinator));
    forbidden(() => act(draft, accept, { ...reviewer, id: investigator.id }));
    invalid(() => act(draft, { ...accept, reason: " " }, reviewer));
    const accepted = act(draft, accept, reviewer);
    expect(analyze(accepted).recovery.verified).toBe(4000);
    expect(accepted.evidence[0]).toMatchObject({
      revision: 3,
      state: "accepted",
      verifiedBy: reviewer.id,
      capturedAt: now,
      reason: accept.reason,
    });
    expect(draft.evidence[0].state).toBe("pending");
    invalid(() => act(accepted, { ...accept, verdict: "rejected" }, reviewer));
  });
  it("preserves rejection rationale and gives no credit", () => {
    const draft = append(sample(0), pending, investigator);
    const rejected = act(
      draft,
      { ...accept, verdict: "rejected", reason: " Wrong destination " },
      reviewer,
    );
    expect(rejected.evidence[0]).toMatchObject({
      state: "rejected",
      reason: "Wrong destination",
    });
    expect(rejected.decisions.at(-1)?.reason).toContain("Wrong destination");
    expect(analyze(rejected).recovery.verified).toBe(0);
  });
});

describe("Revision-bound review and sign-off", () => {
  it("blocks review with stale or missing evidence even when all tasks are done", () => {
    const c = append(append(sample(0), late), receipts);
    expect(c.tasks.every((t) => t.done)).toBe(true);
    invalid(() => act(c, { type: "requestReview" }));
    invalid(() => act({ ...ready(), stale: true }, { type: "requestReview" }));
    invalid(() => act(ready(), sign, reviewer));
  });
  it("09 requires independent sign-off and a nonempty reason against the requested revision", () => {
    const c = review();
    expect(c.phase).toBe("In review");
    forbidden(() => act(c, sign));
    forbidden(() => act(c, sign, { ...reviewer, id: coordinator.id }));
    forbidden(() =>
      act(c, sign, { ...reviewer, id: c.evidence[0].submittedBy }),
    );
    invalid(() => act(c, { ...sign, reason: "" }, reviewer));
    invalid(() => act(c, { ...sign, reason: "a".repeat(501) }, reviewer));
    invalid(() => act({ ...c, stale: true }, sign, reviewer));
    const closed = act(c, sign, reviewer);
    expect(closed.decisions.at(-1)).toMatchObject({
      previousRevision: c.revision,
      revision: c.revision + 1,
      reason: sign.reason.trim(),
      actor: reviewer.id,
      time: now,
    });
    expect(closed.phase).toBe("Exercise closed");
    invalid(() => act(closed, { type: "requestReview" }));
  });
  it("fails closed if the request is missing or superseded", () => {
    const c = review();
    invalid(() => act({ ...c, revision: c.revision + 1 }, sign, reviewer));
    invalid(() => act({ ...c, decisions: [] }, sign, reviewer));
    invalid(() =>
      act(
        {
          ...c,
          decisions: [{ ...c.decisions.at(-1)!, action: "Unrelated edit" }],
        },
        sign,
        reviewer,
      ),
    );
  });
  it("10 invalidates a pending request after a correction and preserves a closed decision after a linked task reopens", () => {
    const c = review();
    const edited = append(c, correction);
    expect(edited.phase).toBe("Investigating");
    invalid(() => act(edited, sign, reviewer));
    const closed = act(c, sign, reviewer);
    const reopened = act(closed, {
      type: "status",
      key: closed.tasks[0].key,
      done: false,
    });
    expect(reopened.phase).toBe("Reopened");
    expect(reopened.decisions.at(-2)).toEqual(closed.decisions.at(-1));
    expect(analyze(reopened).eligible).toBe(false);
    const resolved = act(reopened, {
      type: "status",
      key: closed.tasks[0].key,
      done: true,
    });
    expect(resolved.phase).toBe("Reopened");
    invalid(() => act(resolved, sign, reviewer));
    expect(act(resolved, { type: "requestReview" }).phase).toBe("In review");
  });
  it("preserves a closed exercise on read refresh, identical imports and unchanged settings", () => {
    const closed = act(review(), sign, reviewer);
    const noChanges: Command[] = [
      { type: "refresh" },
      { type: "import", file: late },
      { type: "root", lotId: closed.rootLotId },
      { type: "tolerance", grams: closed.toleranceG },
      { type: "status", key: closed.tasks[0].key, done: closed.tasks[0].done },
    ];
    for (const cmd of noChanges) {
      const result = act(closed, cmd);
      expect(result.revision).toBe(closed.revision);
      expect(result.phase).toBe("Exercise closed");
      expect(result.decisions).toEqual(closed.decisions);
    }
  });
});

describe("Local follow-ups", () => {
  it("links a single open finding, disallows recursive tasks and keeps evidence open on completion", () => {
    const c = sample(0);
    const updated = act(c, task);
    const key = updated.tasks.at(-1)!.key;
    expect(updated.tasks).toHaveLength(c.tasks.length + 1);
    expect(act(updated, { ...task, operationId: "op-02" })).toEqual(updated);
    invalid(() => act(updated, { ...task, findingId: "task:" + key }));
    const completed = act(updated, { type: "status", key, done: true });
    expect(
      analyze(completed).findings.some(
        (f) => f.id === task.findingId && !f.resolved,
      ),
    ).toBe(true);
    expect(analyze(completed).eligible).toBe(false);
    invalid(() =>
      act(completed, { type: "status", key: "missing", done: true }),
    );
  });
  it("rejects simulated commands for a live project", () => {
    const c = { ...sample(0), projectId: "42" };
    const actor = { ...coordinator, projectId: "42" };
    forbidden(() => act(c, task, actor));
    forbidden(() =>
      act(c, { type: "status", key: c.tasks[0].key, done: false }, actor),
    );
    forbidden(() =>
      act(
        c,
        { type: "relink", findingId: task.findingId, key: "SIM-X" },
        actor,
      ),
    );
  });
  it("12 relinks an uncertain sample submission without creating a second task", () => {
    const c = act(sample(0), task);
    const row = c.tasks.at(-1)!;
    row.sync = "unconfirmed";
    invalid(() =>
      act(c, { type: "relink", findingId: task.findingId, key: "PROD-10" }),
    );
    const linked = act(c, {
      type: "relink",
      findingId: task.findingId,
      key: "SIM-200",
    });
    expect(linked.tasks).toHaveLength(c.tasks.length);
    expect(linked.tasks.at(-1)).toMatchObject({
      sync: "current",
      done: false,
      key: "SIM-200",
    });
  });
});

describe("Local adapter revision check", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  it("rejects stale commits and same-ID requests across projects without overwriting the stored decision", async () => {
    let value: string | null = null;
    vi.stubGlobal("localStorage", {
      getItem: () => value,
      setItem: (_key: string, data: string) => {
        value = data;
      },
    });
    vi.stubEnv("VITE_LOCAL_ROLE", "coordinator");
    const { service, historyFor } = await import("../src/adapters/local");
    const [initial] = (await service.load()).cases;
    await expect(
      service.preview({ ...initial, projectId: "OTHER" }, late),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await service.preview(initial, late);
    expect((await service.load()).cases[0].revision).toBe(initial.revision);
    const merged = await service.execute(initial, {
      type: "import",
      file: late,
    });
    await expect(
      service.execute(initial, { type: "import", file: late }),
    ).rejects.toMatchObject({ code: "STALE_REVISION" });
    expect(historyFor(merged)).toEqual([initial]);
    expect((await service.load()).cases[0]).toEqual(merged);
  });
});
