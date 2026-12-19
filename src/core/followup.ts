import type { Analysis, Case, Finding } from "../contracts";
import { analyze } from "./analysis";

/** A Jira follow-up draft built only from the current revision. Pure and
 * deterministic: the backend uses it for the preview and the issue body. */
export interface FollowUpDraft {
  marker: string;
  summary: string;
  sections: { heading: string; lines: string[] }[];
  suggestedRole: string;
}

const num = (n: number) => n.toLocaleString("en-US");
const kg = (g: number | null) =>
  g === null ? "unknown" : num(g / 1000) + " kg";

export const followUpMarker = (c: Case, findingId: string) =>
  `[RECALL ${c.id} ${findingId}]`;

function discrepancy(c: Case, a: Analysis, f: Finding): string[] {
  switch (f.rule) {
    case "mass": {
      const m = a.mass;
      return [
        `Received ${kg(m.receivedG)} − consumed ${kg(m.usedG)} − stock ${kg(m.stockG)} − waste ${kg(m.wasteG)} = ${kg(m.gapG)}.`,
        m.gapG === null
          ? "The balance is incomplete; at least one count is missing."
          : m.gapG > 0
            ? `${kg(m.gapG)} of ${c.rootLotId} is unaccounted for.`
            : `${kg(-m.gapG)} of ${c.rootLotId} is over-allocated.`,
      ];
    }
    case "receipt":
    case "over": {
      const row = a.recovery.rows.find(
        (r) => r.shipment.shipmentId === f.subjectId,
      );
      if (!row) return [f.explanation];
      return [
        `${row.shipment.shipmentId} dispatched ${num(row.shipment.units)} units to ${row.shipment.destinationId}.`,
        `Distinct accepted recovery evidence covers ${num(row.verified)} units; ${num(row.missing)} remain without distinct evidence.`,
      ];
    }
    case "duplicate": {
      const r = c.receipts.find((x) => x.id === f.subjectId);
      return r
        ? [
            `Receipt ${r.id} (${r.issuerId} / ${r.reference}) claims ${num(r.units)} units for ${r.shipmentId}.`,
            "The same issuer reference was already credited elsewhere, so this claim earns no recovery credit.",
          ]
        : [f.explanation];
    }
    case "stock":
    case "waste": {
      const d = c.dispositions.find((x) => x.id === f.subjectId);
      return d
        ? [`${d.id} records ${kg(d.massG)} of ${d.kind} for ${d.lotId} as of ${d.asOf}.`]
        : [f.explanation];
    }
    case "dispatch": {
      const run = c.runs.find((r) => r.runId === f.subjectId);
      const shipped = c.shipments
        .filter((s) => run && s.outputLot === run.outputLot)
        .reduce((n, s) => n + s.units, 0);
      return run
        ? [`Run ${run.runId} produced ${num(run.outputUnits)} units; dispatch records cover ${num(shipped)}.`]
        : [f.explanation];
    }
    default:
      return [f.explanation];
  }
}

function productionRecords(c: Case, f: Finding): string[] {
  const ids = new Set([...f.path, ...f.sources]);
  const lines: string[] = [];
  for (const r of c.runs)
    if (ids.has(r.runId) || ids.has(r.outputLot))
      lines.push(
        `Run ${r.runId} on ${r.assetId} · ${r.start} → ${r.end} · ${num(r.outputUnits)} units (${r.outputLot})`,
      );
  for (const i of c.inputs)
    if (ids.has(i.inputId) || (ids.has(i.runId) && i.lotId === c.rootLotId))
      lines.push(`Input ${i.inputId} · ${kg(i.massG)} of ${i.lotId} → Run ${i.runId}`);
  for (const s of c.shipments)
    if (ids.has(s.shipmentId))
      lines.push(`Shipment ${s.shipmentId} · ${num(s.units)} units → ${s.destinationId}`);
  return lines.slice(0, 12);
}

function evidenceLines(c: Case, f: Finding): string[] {
  const ids = new Set(f.sources);
  return c.evidence
    .filter((e) => ids.has(e.id) || ids.has(e.sourceId))
    .slice(0, 10)
    .map(
      (e) =>
        `${e.id} for ${e.sourceId} · ${e.state}` +
        (e.verifiedBy ? ` · reviewed independently` : " · awaiting independent review"),
    );
}

export function followUpDraft(c: Case, findingId: string): FollowUpDraft | null {
  const a = analyze(c);
  const f = a.findings.find(
    (x) => x.id === findingId && !x.resolved && x.rule !== "task",
  );
  if (!f) return null;
  const evidence = evidenceLines(c, f);
  const records = productionRecords(c, f);
  return {
    marker: followUpMarker(c, f.id),
    summary: f.action.slice(0, 150),
    suggestedRole: f.owner,
    sections: [
      {
        heading: "Investigation",
        lines: [
          `${c.id} · ${c.title} · revision ${c.revision}`,
          `Finding ${f.id} · ${f.title}`,
          `Material lot ${c.rootLotId}`,
          `Classification · ${f.uncertainty}`,
        ],
      },
      { heading: "Calculated discrepancy", lines: discrepancy(c, a, f) },
      {
        heading: "Supporting evidence",
        lines: evidence.length
          ? evidence
          : ["No evidence record is attached to this finding yet."],
      },
      {
        heading: "Relevant production records",
        lines: records.length ? records : ["Sources · " + f.sources.join(", ")],
      },
      {
        heading: "Required action",
        lines: [f.action, `Suggested responsible role · ${f.owner}`],
      },
      {
        heading: "Important",
        lines: [
          "Completing this Jira task does not verify industrial evidence. RECALL keeps the finding open until independent evidence is reviewed.",
          "Synthetic exercise record. Not a safety certification or recall decision.",
        ],
      },
    ],
  };
}
