import { describe, it, expect } from "vitest";
import type { Case, ImportFile } from "../src/contracts";
import {
  analyze,
  backward,
  forward,
  trace,
  mass,
  recovery,
} from "../src/core/analysis";
import {
  sample,
  merge,
  late,
  correction,
  receipts,
  resolution,
  cleaning,
} from "../src/core/import";
import { applyCommand } from "../src/core/commands";
const now = "2026-12-14T17:00:00+02:00";
const load = (...files: ImportFile[]) =>
  files.reduce<Case>((c, f) => merge(c, f, now), sample(0));
const complete = () => load(late, receipts, resolution);
describe("RECALL specification · investigation", () => {
  it("01 distinguishes direct production and the Tank 1 review path", () => {
    const { trace: t, mass: m, eligible } = analyze(sample(0));
    expect(m).toMatchObject({
      receivedG: 1000000,
      usedG: 700000,
      stockG: 200000,
      wasteG: 20000,
      gapG: 80000,
    });
    expect(t).toMatchObject({
      direct: ["A", "C"],
      indirect: ["B"],
      directUnits: 7000,
      indirectUnits: 2000,
    });
    expect(t.paths.S2).toContainEqual([
      "SGR-0248",
      "I1",
      "A",
      "T1",
      "B",
      "OB",
      "S2",
    ]);
    expect(t.findings[0]).toMatchObject({
      uncertainty: "potential",
      resolved: false,
      subjectId: "B",
    });
    expect(t.findings[0].explanation).toContain("09:00–09:15");
    expect(eligible).toBe(false);
  });
  it("02 changes totals exactly once for the late record", () => {
    const c = load(late, late);
    expect(c.revision).toBe(2);
    const a = analyze(c);
    expect(a.trace.directUnits).toBe(7800);
    expect(a.trace.indirectUnits).toBe(2000);
    expect(a.recovery.shipped).toBe(9800);
    expect(a.mass.gapG).toBe(0);
  });
  it("03 blocks a negative balance outside tolerance", () => {
    const c = load(late, receipts, resolution, correction);
    const a = analyze(c);
    expect(a.mass.gapG).toBe(-10000);
    expect(a.eligible).toBe(false);
    expect(mass({ ...c, toleranceG: 9999 }).balanced).toBe(false);
    expect(mass({ ...c, toleranceG: 10000 }).balanced).toBe(true);
  });
  it("04 requires approved independent evidence to remove B", () => {
    const c = load(cleaning);
    expect(trace(c)).toMatchObject({ direct: ["A", "C"], indirect: [] });
    c.evidence[0].verifiedBy = c.evidence[0].submittedBy;
    expect(trace(c).indirect).toEqual(["B"]);
    c.evidence[0].verifiedBy = "QA";
    c.cleanings[0].approved = false;
    expect(trace(c).indirect).toEqual(["B"]);
  });
  it("05 explains wrong-asset and out-of-interval cleaning mismatches", () => {
    const c = load(cleaning);
    c.cleanings[0].assetId = "T2";
    expect(trace(c).indirect).toEqual(["B"]);
    expect(trace(c).findings[0].explanation).toContain("different asset");
    c.cleanings[0].assetId = "T1";
    c.cleanings[0].end = "2026-12-14T09:16:00+02:00";
    expect(trace(c).indirect).toEqual(["B"]);
    expect(trace(c).findings[0].explanation).toContain("outside");
  });
  it("06 traces shipments back through intermediate output and input records", () => {
    const c = load(late);
    expect(backward(c, "S4")).toEqual([["S4", "OD", "D", "I4", "SGR-0248"]]);
    expect(backward(c, "S2")).toEqual([
      ["S2", "OB", "B", "I2", "SGR-0300"],
      ["S2", "OB", "B", "T1", "A", "I1", "SGR-0248"],
    ]);
    expect(c.inputs.find((i) => i.inputId === "I4")?.occurredAt).toContain(
      "12:00",
    );
  });
  it("07 quarantines a duplicate even with case and whitespace changes", () => {
    const c = load(late, receipts);
    c.receipts[3].reference = " r1 ";
    const a = analyze(c);
    expect(a.recovery).toMatchObject({ verified: 9000, missing: 800 });
    expect(a.recovery.rows[3].conflicts).toEqual(["R1", "R1X"]);
    expect(a.findings.find((f) => f.id === "duplicate:R1X")?.resolved).toBe(
      false,
    );
    expect(a.eligible).toBe(false);
  });
  it("08 distinguishes completed work from evidence", () => {
    const c = load(late, receipts);
    expect(c.tasks.every((t) => t.done)).toBe(true);
    const a = analyze(c);
    expect(a.eligible).toBe(false);
    expect(a.findings.find((f) => f.id === "asset:B")?.explanation).toContain(
      "is done",
    );
    expect(
      a.checks.find((x) => x.label === "Shipment recovery")?.detail,
    ).toContain("S4");
  });
  it("09 keeps B in scope and requires independent closure at a current revision", () => {
    const c = complete();
    const a = analyze(c);
    expect(a.recovery).toMatchObject({ verified: 9800, missing: 0 });
    expect(a.trace.indirect).toEqual(["B"]);
    expect(a.findings.every((f) => f.resolved)).toBe(true);
    expect(a.eligible).toBe(true);
    expect(analyze({ ...c, stale: true }).eligible).toBe(false);
    const review = applyCommand(
      c,
      { type: "requestReview" },
      { id: "Coordinator", role: "coordinator", projectId: c.projectId },
      now,
    );
    expect(() =>
      applyCommand(
        review,
        { type: "sign", reason: "Done" },
        { id: "Coordinator", role: "reviewer", projectId: c.projectId },
        now,
      ),
    ).toThrow();
    expect(() =>
      applyCommand(
        review,
        { type: "sign", reason: "Done" },
        { id: "Logistics desk", role: "reviewer", projectId: c.projectId },
        now,
      ),
    ).toThrow();
  });
  it("10 preserves the decision after a correction and reopens the exercise", () => {
    const c = complete();
    const review = applyCommand(
      c,
      { type: "requestReview" },
      { id: "Coordinator", role: "coordinator", projectId: c.projectId },
      now,
    );
    const closed = applyCommand(
      review,
      { type: "sign", reason: "Checked current revision" },
      { id: "QA", role: "reviewer", projectId: c.projectId },
      now,
    );
    const reopened = applyCommand(
      closed,
      { type: "import", file: correction },
      { id: "Coordinator", role: "coordinator", projectId: c.projectId },
      now,
    );
    expect(closed.phase).toBe("Exercise closed");
    expect(reopened.phase).toBe("Reopened");
    expect(reopened.decisions.at(-2)).toEqual(closed.decisions.at(-1));
    expect(analyze(reopened).eligible).toBe(false);
  });
  it("14 does not infer an upstream run from a later use of the same asset", () => {
    const c = sample(0);
    c.rootLotId = "SGR-0300";
    expect(trace(c)).toMatchObject({
      direct: ["B"],
      indirect: [],
      directUnits: 2000,
    });
    expect(recovery(c).shipped).toBe(2000);
  });
});

describe("Evidence boundaries", () => {
  it("traverses intermediate outputs, terminates on cycles and deduplicates units", () => {
    const c = sample(0);
    c.inputs.push(
      { inputId: "I4", lotId: "OA", runId: "C", massG: 1000 },
      { inputId: "I5", lotId: "OC", runId: "A", massG: 1000 },
    );
    const t = trace(c);
    expect(t.directUnits).toBe(7000);
    expect(t.indirectUnits).toBe(2000);
    expect(t.paths.C).toHaveLength(2);
    expect(t.paths.C).toContainEqual(["SGR-0248", "I1", "A", "OA", "I4", "C"]);
    expect(backward(c, "S3")).toHaveLength(2);
  });
  it("prefers direct totals without erasing the indirect path", () => {
    const c = sample(0);
    c.inputs.push({
      inputId: "I4",
      lotId: c.rootLotId,
      runId: "B",
      massG: 500,
    });
    const t = trace(c);
    expect(t.directUnits).toBe(9000);
    expect(t.indirectUnits).toBe(0);
    expect(t.paths.S2).toHaveLength(2);
    expect(t.findings.some((f) => f.id === "asset:B")).toBe(true);
    expect(recovery(c).shipped).toBe(9000);
  });
  it("keeps unverified overlap separate from an ordinary gap", () => {
    const c = sample(0);
    c.runs[1].start = "2026-12-14T08:55:00+02:00";
    expect(trace(c).findings[0].rule).toBe("overlap");
  });
  it("rejects stale mixed-location inventory and missing waste", () => {
    const c = sample(0);
    c.dispositions.push({
      ...c.dispositions[0],
      id: "INV-02",
      location: "Second silo",
      asOf: "2026-12-14T12:15:00+02:00",
    });
    expect(mass(c).stockG).toBeNull();
    expect(mass(c).gapG).toBeNull();
    c.dispositions = c.dispositions.slice(0, 1);
    expect(mass(c).wasteG).toBeNull();
    expect(mass(c).gapG).toBeNull();
    c.dispositions = [];
    expect(mass(c).stockG).toBeNull();
  });
  it("deduplicates repeated inputs, waste and receipts", () => {
    const c = complete();
    c.inputs.push({ ...c.inputs[0] });
    c.dispositions.push({ ...c.dispositions[1] });
    c.receipts.push({ ...c.receipts[0] });
    expect(mass(c).gapG).toBe(0);
    expect(recovery(c).verified).toBe(9800);
  });
  it("does not compensate for missing receipts with excess from another shipment", () => {
    const c = complete();
    c.receipts[1].units += 100;
    c.receipts[2].units -= 100;
    const a = analyze(c);
    expect(a.recovery.verified).toBe(9700);
    expect(a.recovery.missing).toBe(100);
    expect(a.findings.some((f) => f.id === "over:S2")).toBe(true);
    expect(a.eligible).toBe(false);
  });
  it("rejects conflicting evidence even when an acceptance exists", () => {
    const c = complete();
    c.evidence.push({
      ...c.evidence[0],
      id: "EX",
      state: "rejected",
      reason: "Another reviewer disputes this receipt.",
    });
    const a = analyze(c);
    expect(a.findings.some((f) => f.id === "conflict:R1")).toBe(true);
    expect(a.recovery.missing).toBe(4000);
    expect(a.eligible).toBe(false);
  });
  it("disallows lost task links and unassigned dispatch quantities", () => {
    const c = complete();
    c.tasks[0].sync = "missing";
    expect(analyze(c).eligible).toBe(false);
    c.tasks = [];
    c.shipments.splice(3, 1);
    expect(analyze(c).eligible).toBe(false);
  });
  it("does not mutate any projections or source records on repeated calculation", () => {
    const c = load(late, receipts);
    const original = structuredClone(c);
    expect(analyze(c)).toEqual(analyze(c));
    expect(c).toEqual(original);
  });
});

it("supports explicit context entry without cross-linking suppliers, warehouses or destinations", () => {
  const c = complete();
  expect(backward(c, "Gweru")).toEqual([
    ["Gweru", "S4", "OD", "D", "I4", c.rootLotId],
  ]);
  expect(backward(c, "E4")).toEqual([
    ["E4", "R4", "S4", "OD", "D", "I4", c.rootLotId],
  ]);
  expect(forward(c, "SUP-01")).toContainEqual([
    "SUP-01",
    c.rootLotId,
    "I1",
    "A",
    "OA",
    "S1",
  ]);
  expect(forward(c, "SUP-02")).toEqual([
    ["SUP-02", "SGR-0300", "I2", "B", "OB", "S2"],
  ]);
  expect(forward(c, "T1")).toEqual([
    ["T1", "A", "OA", "S1"],
    ["T1", "B", "OB", "S2"],
  ]);
  expect(forward(c, "Plant 01 warehouse")).toHaveLength(4);
  expect(forward(c, "R1")).toEqual([["R1", "E1"]]);
  expect(backward(load(cleaning), "E-CIP")).toEqual([
    ["E-CIP", "CIP-01", "T1"],
  ]);
  expect(forward(c, "S1")).toEqual([["S1", "R1"]]);
});
