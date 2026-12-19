// Independent domain validation with records the engines have never seen.
// Expected values below were calculated by hand from the records, not copied
// from engine output.
import { describe, expect, it } from "vitest";
import type { Actor, Case } from "../src/contracts";
import { analyze } from "../src/core/analysis";
import { applyCommand } from "../src/core/commands";
import { merge } from "../src/core/import";

const T = (h: string) => `2026-11-02T${h}:00Z`;
function blank(plantId = "07"): Case {
  return {
    id: "RC-900", projectId: "P", plantId, title: "Salt audit", rootLotId: "SALT-1",
    revision: 0, phase: "Investigating", mode: "sample", toleranceG: 0, tasks: [],
    decisions: [], imports: {}, lastSync: T("18:00"), stale: false,
    lots: [], runs: [], inputs: [], cleanings: [], dispositions: [], shipments: [], receipts: [], evidence: [],
  };
}
const base = {
  schema: 1, plantId: "07", importId: "SALT-BASE",
  lots: [
    { lotId: "SALT-1", supplierId: "SUP-9", receivedG: 500_000, receivedAt: T("06:00") },
    { lotId: "SALT-2", supplierId: "SUP-8", receivedG: 300_000, receivedAt: T("06:00") },
  ],
  runs: [
    { runId: "P1", assetId: "K1", start: T("08:00"), end: T("09:00"), outputLot: "O1", outputUnits: 1000 },
    { runId: "P2", assetId: "K1", start: T("09:30"), end: T("10:30"), outputLot: "O2", outputUnits: 500 },
    { runId: "P3", assetId: "K2", start: T("08:00"), end: T("09:00"), outputLot: "O3", outputUnits: 700 },
    { runId: "P4", assetId: "K3", start: T("11:00"), end: T("12:00"), outputLot: "O4", outputUnits: 300 },
  ],
  inputs: [
    { inputId: "J1", lotId: "SALT-1", runId: "P1", massG: 200_000 },
    { inputId: "J2", lotId: "SALT-2", runId: "P2", massG: 100_000 },
    { inputId: "J3", lotId: "SALT-1", runId: "P3", massG: 150_000 },
    { inputId: "J4", lotId: "O1", runId: "P4", massG: 50_000 }, // multi-stage
  ],
  dispositions: [
    { id: "ST-1", lotId: "SALT-1", kind: "stock", massG: 100_000, asOf: T("13:00"), location: "Bay A" },
    { id: "WS-1", lotId: "SALT-1", kind: "waste", massG: 30_000, asOf: T("13:00") },
  ],
  shipments: [
    { shipmentId: "S1", outputLot: "O1", destinationId: "Depot North", units: 600 },
    { shipmentId: "S2", outputLot: "O1", destinationId: "Depot South", units: 300 }, // partial: 100 undispatched
    { shipmentId: "S3", outputLot: "O2", destinationId: "Depot East", units: 500 },
    { shipmentId: "S4", outputLot: "O3", destinationId: "Depot West", units: 700 },
    { shipmentId: "S5", outputLot: "O4", destinationId: "Depot North", units: 300 },
  ],
};
const recovery = {
  schema: 1, plantId: "07", importId: "SALT-RECOVERY",
  receipts: [
    { id: "Q1", issuerId: "CARRIER-3", reference: "DN-1", shipmentId: "S1", units: 600, evidenceId: "V1" },
    { id: "Q2", issuerId: "CARRIER-3", reference: "DN-2", shipmentId: "S4", units: 900, evidenceId: "V2" }, // conflicting quantity
  ],
  evidence: [
    { id: "V1", sourceId: "Q1", submittedBy: "dock", verifiedBy: "qa-a", state: "accepted", reason: "Count matches" },
    { id: "V2", sourceId: "Q2", submittedBy: "dock", verifiedBy: "qa-a", state: "accepted", reason: "Signed note" },
  ],
};
const at = T("14:00");
const load = () => merge(blank(), base, at);

describe("multi-lot, multi-stage traceability", () => {
  it("classifies direct, multi-stage and shared-equipment exposure for SALT-1", () => {
    const a = analyze(load());
    expect(a.trace.direct).toEqual(["P1", "P3", "P4"]);
    expect(a.trace.indirect).toEqual(["P2"]);
    expect(a.trace.directUnits).toBe(1000 + 700 + 300);
    expect(a.trace.indirectUnits).toBe(500);
    const shared = a.findings.find((f) => f.id === "asset:P2")!;
    expect(shared.uncertainty).toBe("potential");
    expect(shared.explanation).toContain("30 min");
  });

  it("traces SALT-2 without propagating backward along shared equipment", () => {
    const a = analyze({ ...load(), rootLotId: "SALT-2" });
    expect(a.trace.direct).toEqual(["P2"]);
    expect(a.trace.indirect).toEqual([]);
  });

  it("counts a run reachable through two paths once", () => {
    const c = merge(load(), {
      schema: 1, plantId: "07", importId: "SALT-EXTRA",
      inputs: [{ inputId: "J5", lotId: "SALT-1", runId: "P4", massG: 10_000 }],
    }, at);
    const a = analyze(c);
    expect(a.trace.paths["P4"].length).toBeGreaterThanOrEqual(2);
    expect(a.trace.directUnits).toBe(2000);
    expect(a.mass.gapG).toBe(10_000);
  });

  it("closes the shared-equipment path only with independently accepted cleaning", () => {
    const cleaning = (state: "pending" | "accepted") => ({
      schema: 1, plantId: "07", importId: "CLEAN-" + state,
      cleanings: [{ id: "CL-1", assetId: "K1", start: T("09:05"), end: T("09:25"), evidenceId: "V9", approved: true }],
      evidence: [
        state === "accepted"
          ? { id: "V9", sourceId: "CL-1", submittedBy: "line", verifiedBy: "qa-b", state, reason: "Swab clean" }
          : { id: "V9", sourceId: "CL-1", submittedBy: "line", state, reason: "Swab clean" },
      ],
    });
    expect(analyze(merge(load(), cleaning("pending"), at)).trace.indirect).toEqual(["P2"]);
    expect(analyze(merge(load(), cleaning("accepted"), at)).trace.indirect).toEqual([]);
    // A cleaning that overlaps production cannot separate runs.
    const overlapping = { ...cleaning("accepted"), importId: "CLEAN-OVERLAP" };
    overlapping.cleanings = [{ ...overlapping.cleanings[0], start: T("08:50") }];
    expect(analyze(merge(load(), overlapping, at)).trace.indirect).toEqual(["P2"]);
  });

  it("flags overlapping runs on one asset", () => {
    const c = merge(load(), {
      schema: 1, plantId: "07", importId: "SALT-OVERLAP",
      runs: [{ runId: "P5", assetId: "K2", start: T("08:30"), end: T("09:30"), outputLot: "O5", outputUnits: 10 }],
      inputs: [{ inputId: "J6", lotId: "SALT-2", runId: "P5", massG: 1_000 }],
    }, at);
    expect(analyze(c).findings.map((f) => f.id)).toContain("overlap:P5");
  });
});

describe("material balance", () => {
  it("reconciles received, consumed, stock and waste to a 20 kg gap", () => {
    const m = analyze(load()).mass;
    expect(m).toEqual({ receivedG: 500_000, usedG: 350_000, stockG: 100_000, wasteG: 30_000, gapG: 20_000, balanced: false });
    expect(analyze(load()).findings.find((f) => f.id === "mass:SALT-1")!.title).toBe("20 kg unaccounted for");
  });

  it("reports a negative balance as over-allocation", () => {
    const c = merge(blank("08"), {
      schema: 1, plantId: "08", importId: "NEG",
      lots: [{ lotId: "SALT-1", supplierId: "S", receivedG: 100_000, receivedAt: T("06:00") }],
      runs: [{ runId: "N1", assetId: "M1", start: T("08:00"), end: T("09:00"), outputLot: "NO1", outputUnits: 10 }],
      inputs: [{ inputId: "NI1", lotId: "SALT-1", runId: "N1", massG: 120_000 }],
      dispositions: [
        { id: "NS", lotId: "SALT-1", kind: "stock", massG: 0, asOf: T("10:00") },
        { id: "NW", lotId: "SALT-1", kind: "waste", massG: 0, asOf: T("10:00") },
      ],
    }, at);
    const a = analyze(c);
    expect(a.mass.gapG).toBe(-20_000);
    expect(a.findings.find((f) => f.rule === "mass")!.title).toBe("20 kg over-allocated");
  });

  it("treats missing inventory as unknown, never as zero", () => {
    const noStock = { ...base, importId: "NO-STOCK", dispositions: [base.dispositions[1]] };
    const a = analyze(merge(blank(), noStock, at));
    expect(a.mass.stockG).toBeNull();
    expect(a.mass.gapG).toBeNull();
    const f = a.findings.find((x) => x.rule === "mass")!;
    expect(f.title).toBe("Incomplete material balance");
    expect(f.explanation).toContain("inventory count");
    expect(f.uncertainty).toBe("unknown");
  });

  it("applies the configured tolerance in grams", () => {
    const c = { ...load(), toleranceG: 20_000 };
    expect(analyze(c).mass.balanced).toBe(true);
    expect(analyze({ ...c, toleranceG: 19_999 }).mass.balanced).toBe(false);
  });

  it("uses integer grams and rejects fractional or negative quantities", () => {
    const bad = (massG: number) => ({
      schema: 1, plantId: "07", importId: "BAD-" + String(massG).replace(/\W/g, ""),
      inputs: [{ inputId: "JX", lotId: "SALT-1", runId: "P1", massG }],
    });
    expect(() => merge(load(), bad(1.5), at)).toThrow();
    expect(() => merge(load(), bad(-10), at)).toThrow();
    expect(() => merge(load(), bad(0), at)).toThrow();
  });
});

describe("distribution and recovery", () => {
  it("caps conflicting quantities, reports partial dispatch and outstanding units", () => {
    const a = analyze(merge(load(), recovery, at));
    expect(a.recovery.shipped).toBe(600 + 300 + 500 + 700 + 300);
    expect(a.recovery.verified).toBe(600 + 700);
    expect(a.recovery.missing).toBe(2400 - 1300);
    expect(a.findings.find((f) => f.id === "over:S4")!.explanation).toContain("900 units claimed for 700");
    expect(a.findings.find((f) => f.id === "dispatch:P1")!.explanation).toBe("100 bottles are missing dispatch records.");
  });

  it("gives a duplicate issuer reference no second credit", () => {
    const dup = {
      schema: 1, plantId: "07", importId: "SALT-DUP",
      receipts: [{ id: "Q3", issuerId: "carrier-3 ", reference: " dn-1", shipmentId: "S5", units: 300, evidenceId: "V3" }],
      evidence: [{ id: "V3", sourceId: "Q3", submittedBy: "dock", verifiedBy: "qa-a", state: "accepted", reason: "ok" }],
    };
    const a = analyze(merge(merge(load(), recovery, at), dup, at));
    const row = a.recovery.rows.find((r) => r.shipment.shipmentId === "S5")!;
    expect(row.verified).toBe(0);
    expect(row.conflicts).toEqual(expect.arrayContaining(["Q1", "Q3"]));
    expect(a.findings.find((f) => f.id === "duplicate:Q3")!.resolved).toBe(false);
  });

  it("rejects dispatch beyond production", () => {
    expect(() =>
      merge(load(), {
        schema: 1, plantId: "07", importId: "OVER-SHIP",
        shipments: [{ shipmentId: "S9", outputLot: "O4", destinationId: "X", units: 1 }],
      }, at),
    ).toThrow(/exceeds production/);
  });
});

describe("imports, revisions and integrity", () => {
  it("rejects other facilities, unsupported fields, versions and collections", () => {
    expect(() => merge(load(), { ...recovery, plantId: "08" }, at)).toThrow(/Expected Plant 07/);
    expect(() => merge(load(), { ...recovery, schema: 2 }, at)).toThrow();
    expect(() => merge(load(), { ...recovery, pallets: [] }, at)).toThrow();
    const extra = { ...recovery, importId: "EXTRA", receipts: [{ ...recovery.receipts[0], id: "Q8", temperature: 4 }] };
    expect(() => merge(load(), extra, at)).toThrow();
  });

  it("rejects duplicate entries and silent overwrites; exact retries are no-ops", () => {
    const twice = { schema: 1, plantId: "07", importId: "DUP-IN", inputs: [base.inputs[0], base.inputs[0]] };
    expect(() => merge(load(), twice, at)).toThrow(/Duplicate record/);
    const again = { schema: 1, plantId: "07", importId: "AGAIN", inputs: [base.inputs[0]] };
    expect(() => merge(load(), again, at)).toThrow(/Record exists/);
    const c = load();
    expect(merge(c, base, at)).toBe(c);
    expect(() => merge(c, { ...base, runs: base.runs.slice(1) }, at)).toThrow(/Content changed/);
  });

  it("returns changed sources to pending review on correction, preserving the revision trail", () => {
    const c = merge(load(), recovery, at);
    const corrected = merge(c, {
      schema: 1, plantId: "07", importId: "FIX-Q1", correction: true,
      receipts: [{ ...recovery.receipts[0], units: 550 }],
    }, T("15:00"));
    expect(corrected.revision).toBe(c.revision + 1);
    expect(corrected.evidence.find((e) => e.id === "V1")).toMatchObject({ state: "pending" });
    expect(corrected.evidence.find((e) => e.id === "V1")!.verifiedBy).toBeUndefined();
    expect(analyze(corrected).recovery.verified).toBe(700);
  });

  it("enforces independent review of evidence and signing", () => {
    const c = merge(load(), {
      schema: 1, plantId: "07", importId: "PENDING",
      receipts: [{ id: "Q7", issuerId: "C", reference: "R7", shipmentId: "S2", units: 300, evidenceId: "V7" }],
      evidence: [{ id: "V7", sourceId: "Q7", submittedBy: "rev-1", state: "pending", reason: "Note" }],
    }, at);
    const actor = (id: string, role: Actor["role"]): Actor => ({ id, role, projectId: "P" });
    const review = { type: "reviewEvidence" as const, evidenceId: "V7", verdict: "accepted" as const, reason: "ok" };
    expect(() => applyCommand(c, review, actor("rev-1", "reviewer"), at)).toThrow(/permissions/);
    expect(() => applyCommand(c, review, actor("coord", "coordinator"), at)).toThrow(/permissions/);
    const ok = applyCommand(c, review, actor("rev-2", "reviewer"), at);
    expect(ok.evidence.find((e) => e.id === "V7")).toMatchObject({ state: "accepted", verifiedBy: "rev-2" });
    expect(() => applyCommand(ok, review, actor("rev-3", "reviewer"), at)).toThrow(/pending/);
    expect(() => applyCommand(c, { type: "requestReview" }, actor("coord", "coordinator"), at)).toThrow(/outstanding/);
  });

  it("reopens a review with a recorded reason and leaves history intact", () => {
    const c = { ...load(), phase: "In review" as const, revision: 1 };
    const actor: Actor = { id: "coord", role: "coordinator", projectId: "P" };
    expect(() => applyCommand(c, { type: "reopen", reason: " " }, actor, at)).toThrow();
    const next = applyCommand(c, { type: "reopen", reason: "Carrier disputes DN-1" }, actor, at);
    expect(next).toMatchObject({ phase: "Reopened", revision: 2 });
    expect(next.decisions.at(-1)).toMatchObject({ action: "Review withdrawn", reason: "Carrier disputes DN-1", previousRevision: 1 });
    expect(() => applyCommand(next, { type: "reopen", reason: "again" }, actor, at)).toThrow(/Only a review/);
    expect(() => applyCommand(c, { type: "reopen", reason: "x" }, { ...actor, role: "investigator" }, at)).toThrow(/permissions/);
  });
});
