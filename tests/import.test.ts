import { describe, it, expect } from "vitest";
import {
  authorizeImport,
  base,
  cleaning,
  correction,
  late,
  merge,
  parseImport,
  receipts,
  resolution,
  sample,
} from "../src/core/import";
import { analyze } from "../src/core/analysis";
import type { Case, ImportFile } from "../src/contracts";

const now = "2026-12-19T10:05:00+02:00";
const append = (c: Case, file: ImportFile) =>
  merge(c, authorizeImport(file, "worker", c), now);
const amended = { ...correction, importId: "FIX-Q1" };
const pending = {
  id: "EP",
  sourceId: "INV-01",
  submittedBy: "worker",
  reason: "Count log",
  state: "pending" as const,
};

describe("record ingestion", () => {
  it("01-03 preserves source metadata and retries, applying only an explicit correction", () => {
    const c = sample(0);
    const before = JSON.stringify(c);
    const candidate = append(c, late);
    expect(candidate.revision).toBe(2);
    expect(candidate.inputs.at(-1)).toMatchObject({
      source: "I4",
      occurredAt: "2026-12-14T12:00:00+02:00",
      capturedAt: "2026-12-14T14:00:00+02:00",
      revision: 2,
    });
    expect(append(candidate, late)).toBe(candidate);
    expect(append(candidate, base)).toBe(candidate);
    expect(() =>
      merge(candidate, { ...correction, importId: late.importId }, now),
    ).toThrow(/importId/);
    expect(() => append(candidate, { ...amended, correction: false })).toThrow(
      /I4/,
    );
    expect(analyze(append(candidate, amended)).mass.gapG).toBe(-10000);
    expect(analyze(candidate).mass.gapG).toBe(0);
    expect(JSON.stringify(c)).toBe(before);
  });
  it("04,07-10 accepts only matching sample review decisions and reopens a signed exercise", () => {
    const c = sample(0);
    expect(analyze(append(c, cleaning)).trace.indirect).toEqual([]);
    const q = append(append(c, late), receipts);
    expect(analyze(q).recovery.missing).toBe(800);
    expect(analyze(q).eligible).toBe(false);
    const signed = {
      ...append(q, resolution),
      phase: "Exercise closed" as const,
    };
    expect(analyze(signed).eligible).toBe(true);
    const updated = append(signed, correction);
    expect(updated.phase).toEqual("Reopened");
    expect(updated.decisions).toEqual(signed.decisions);
    expect(analyze(updated).eligible).toBe(false);
  });
  it("reopens evidence when the basis for recovery or scope changes", () => {
    const c = append(append(append(sample(0), late), receipts), resolution);
    const revised = append(c, {
      ...amended,
      shipments: [{ ...c.shipments[0], destinationId: "Kariba" }],
      runs: [{ ...c.runs[0], assetId: "T2" }],
    });
    expect(
      revised.evidence
        .filter((e) => e.state === "pending")
        .map((e) => e.sourceId),
    ).toEqual(["R1", "B"]);
    expect(c.evidence.every((e) => e.state !== "pending")).toBe(true);
  });
  it("uses distinct cases for a verified boundary and a split overclaim", () => {
    const syrup = analyze(sample(1));
    expect(syrup.eligible).toBe(true);
    expect(syrup.trace.direct).toEqual(["E"]);
    expect(syrup.trace.indirect).toEqual([]);
    const mix = analyze(sample(2));
    expect(mix.mass.gapG).toBe(-10000);
    expect(mix.recovery.rows).toHaveLength(3);
    expect(mix.recovery.missing).toEqual(700);
    expect(mix.findings.some((f) => f.rule === "over")).toBe(true);
  });
  it("invalidates a retained scope decision after an input change on the shared tank", () => {
    const c = append(append(sample(0), late), receipts);
    const newInput: ImportFile = {
      schema: 1,
      plantId: "01",
      importId: "ADDITIONAL-USE",
      inputs: [{ inputId: "IX", runId: "B", lotId: "SGR-0248", massG: 1000 }],
    };
    expect(() => append(append(c, newInput), resolution)).toThrow(
      /Tank history changed/,
    );
    const changed = append(append(c, resolution), newInput);
    expect(changed.evidence.find((e) => e.sourceId === "B")?.state).toEqual(
      "pending",
    );
  });
  it("accepts the minimal late.json form and derives times from linked records", () => {
    const c = sample(0);
    const minimal: ImportFile = {
      schema: 1,
      plantId: "01",
      importId: "LATE-01",
      runs: [
        {
          runId: "D",
          assetId: "T3",
          outputLot: "OD",
          start: "2026-12-14T12:00:00+02:00",
          end: "2026-12-14T12:30:00+02:00",
          outputUnits: 800,
        },
      ],
      inputs: [{ inputId: "I4", lotId: "SGR-0248", runId: "D", massG: 80000 }],
      shipments: [
        {
          shipmentId: "S4",
          outputLot: "OD",
          destinationId: "Gweru",
          units: 800,
        },
      ],
    };
    const result = merge(c, minimal, now);
    expect(result.shipments.at(-1)?.occurredAt).toBe(result.runs.at(-1)?.end);
    expect(result.inputs.at(-1)?.occurredAt).toBe(result.runs.at(-1)?.start);
    expect(append(c, minimal)).toEqual(append(c, late));
  });
  it.each([
    [{ schema: 2 }, /schema/],
    [{ plantId: "02" }, /plantId/],
    [{ importId: "constructor" }, /importId/],
    [{ inputs: [{ ...late.inputs![0], massG: 1.5 }] }, /massG/],
    [{ inputs: [{ ...late.inputs![0], massG: -50 }] }, /massG/],
    [
      { inputs: [{ ...late.inputs![0], massG: Number.MAX_SAFE_INTEGER + 1 }] },
      /massG/,
    ],
    [{ inputs: [{ ...late.inputs![0], unit: "kg" }] }, /unit/],
    [{ inputs: [{ ...late.inputs![0], lotId: "SGR-0000" }] }, /I4.lotId/],
    [{ inputs: [{ ...late.inputs![0], runId: "Y" }] }, /I4.runId/],
    [{ inputs: [...late.inputs!, ...late.inputs!] }, /Duplicate record/],
    [
      { runs: [{ ...late.runs![0], start: "2026-02-30T09:00:00+02:00" }] },
      /start/,
    ],
    [{ runs: [{ ...late.runs![0], start: late.runs![0].end }] }, /end/],
    [
      {
        inputs: [
          { ...late.inputs![0], capturedAt: "2026-12-14T11:59:00+02:00" },
        ],
      },
      /I4.capturedAt/,
    ],
    [
      {
        shipments: [
          { ...late.shipments![0], occurredAt: "2026-12-14T12:29:00+02:00" },
        ],
      },
      /S4.occurredAt/,
    ],
    [
      {
        inputs: [
          { ...late.inputs![0], occurredAt: "2026-12-14T12:31:00+02:00" },
        ],
      },
      /I4.occurredAt/,
    ],
    [{ runs: [{ ...late.runs![0], outputLot: "OB" }] }, /Duplicate graph ID/],
    [{ shipments: [{ ...late.shipments![0], units: 810 }] }, /S4.units/],
    [{ receipts: [receipts.receipts![0]] }, /R1.evidenceId/],
    [{ evidence: [{ ...pending, sourceId: "J" }] }, /EP.sourceId/],
    [
      { evidence: [{ ...pending, state: "accepted", verifiedBy: "worker" }] },
      /verifiedBy/,
    ],
    [
      {
        evidence: [
          { ...pending, state: "rejected", verifiedBy: "qa", reason: "" },
        ],
      },
      /reason/,
    ],
  ] as const)(
    "rejects invalid record fields and preserves the current revision %#",
    (invalid, pattern) => {
      const c = sample(0);
      expect(() => merge(c, { ...late, ...invalid }, now)).toThrow(pattern);
      expect(c.revision).toBe(1);
    },
  );
  it("enforces byte and case record limits", () => {
    expect(() => parseImport({ ...late, body: "é".repeat(50000) })).toThrow(
      /100 KB/,
    );
    const dispositions = Array.from({ length: 190 }, (_, n) => ({
      ...base.dispositions![0],
      id: "X" + n,
    }));
    expect(() => merge(sample(0), { ...late, dispositions }, now)).toThrow(
      /200 records/,
    );
  });
  it("prohibits upload impersonation, approval replay on changed facts or overwriting reviewed evidence", () => {
    const c = append(sample(0), late);
    expect(() => append(c, { ...receipts, importId: "OTHER" })).toThrow(
      /pending/,
    );
    expect(() => append(c, { ...receipts, correction: true })).toThrow(
      /Reserved/,
    );
    expect(() => append(append(c, correction), receipts)).toThrow(
      /original records/,
    );
    const evidenceOnly = {
      schema: 1 as const,
      plantId: "01",
      importId: "CHANGE",
      evidence: [pending],
    };
    const next = append(c, evidenceOnly);
    expect(next.evidence[0].state).toBe("pending");
    expect(append(next, evidenceOnly)).toBe(next);
    expect(() =>
      append(next, { ...evidenceOnly, importId: "MODIFY", correction: true }),
    ).toThrow(/new evidence/);
    expect(() => authorizeImport(evidenceOnly, "unauthorized", c)).toThrow(
      /account/,
    );
  });
});
