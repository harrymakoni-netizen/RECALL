import type { Case, Meta, Records } from "../contracts";

export type Basis = "occurred" | "captured";
export interface RecordEvent {
  kind: keyof Records;
  id: string;
  label: string;
  occurred: string;
  captured: string;
  revision: number;
}
export interface Moment {
  time: string;
  events: RecordEvent[];
}
export type ReplayCase = Case & { replay: { basis: Basis; time: string } };

const number = (x: number) => x.toLocaleString("en-US");
export const localTime = (iso: string) =>
  new Date(+new Date(iso) + 7200000).toISOString().slice(0, 16);
export const clock = (iso: string) => localTime(iso).slice(11);
export const calendar = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Harare",
  });

export function records(c: Case): RecordEvent[] {
  function event(
    kind: keyof Records,
    id: string,
    label: string,
    m: Meta,
    fallback?: string,
  ): RecordEvent {
    const occurred = m.occurredAt ?? fallback ?? m.capturedAt ?? c.lastSync;
    return {
      kind,
      id,
      label,
      occurred,
      captured: m.capturedAt ?? occurred,
      revision: m.revision ?? c.revision,
    };
  }
  return [
    ...c.lots.map((x) =>
      event(
        "lots",
        x.lotId,
        `Received ${number(x.receivedG / 1000)} kg from ${x.supplierId}`,
        x,
        x.receivedAt,
      ),
    ),
    ...c.runs.map((x) =>
      event(
        "runs",
        x.runId,
        `Run ${x.runId} on ${x.assetId} · ${clock(x.start)}–${clock(x.end)}`,
        x,
        x.start,
      ),
    ),
    ...c.inputs.map((x) =>
      event(
        "inputs",
        x.inputId,
        `${number(x.massG / 1000)} kg · ${x.lotId} → Run ${x.runId}`,
        x,
        c.runs.find((r) => r.runId === x.runId)?.start,
      ),
    ),
    ...c.cleanings.map((x) =>
      event(
        "cleanings",
        x.id,
        `Cleaning on ${x.assetId} · ${clock(x.start)}–${clock(x.end)}`,
        x,
        x.end,
      ),
    ),
    ...c.dispositions.map((x) =>
      event(
        "dispositions",
        x.id,
        `${x.kind === "stock" ? "Stock count" : "Waste"} · ${number(x.massG / 1000)} kg of ${x.lotId}`,
        x,
        x.asOf,
      ),
    ),
    ...c.shipments.map((x) =>
      event(
        "shipments",
        x.shipmentId,
        `Dispatched ${number(x.units)} units to ${x.destinationId}`,
        x,
        c.runs.find((r) => r.outputLot === x.outputLot)?.end,
      ),
    ),
    ...c.receipts.map((x) =>
      event(
        "receipts",
        x.id,
        `Receipt ${x.reference} · ${number(x.units)} units for ${x.shipmentId}`,
        x,
      ),
    ),
    ...c.evidence.map((x) =>
      event("evidence", x.id, `Evidence for ${x.sourceId} · ${x.state}`, x),
    ),
  ];
}

// Occurrence reconstructs the latest interpretation. Capture keeps each superseded
// record until the replacement was entered. A replay never writes into a revision.
function frames(c: Case, basis: Basis, history: Case[]) {
  return basis === "occurred"
    ? [c]
    : [
        ...history
          .filter(
            (h) =>
              h.id === c.id &&
              h.projectId === c.projectId &&
              h.revision < c.revision,
          )
          .sort((a, b) => a.revision - b.revision),
        c,
      ];
}

export function moments(
  c: Case,
  basis: Basis = "occurred",
  history: Case[] = [],
): Moment[] {
  const byTime = new Map<number, Map<string, RecordEvent>>();
  for (const frame of frames(c, basis, history)) {
    for (const event of records(frame)) {
      const key = Date.parse(event[basis]);
      if (!byTime.has(key)) byTime.set(key, new Map());
      byTime.get(key)!.set(event.kind + "|" + event.id, event);
    }
  }
  return [...byTime]
    .sort(([a], [b]) => a - b)
    .map(([time, group]) => ({
      time: new Date(time).toISOString(),
      events: [...group.values()],
    }));
}

export function replay(
  c: Case,
  time: string,
  basis: Basis = "occurred",
  history: Case[] = [],
): ReplayCase {
  const cutoff = Date.parse(time);
  if (!Number.isFinite(cutoff)) throw new Error("Invalid replay time");
  const result: ReplayCase = {
    ...c,
    lots: [],
    runs: [],
    inputs: [],
    cleanings: [],
    dispositions: [],
    shipments: [],
    receipts: [],
    evidence: [],
    tasks: [],
    decisions: c.decisions.filter((x) => Date.parse(x.time) <= cutoff),
    imports: {},
    phase: "Investigating",
    stale: true,
    replay: { basis, time },
  };
  const positions = new Map<string, number>();
  for (const frame of frames(c, basis, history)) {
    const indices: Partial<Record<keyof Records, number>> = {};
    for (const entry of records(frame)) {
      const { id, kind } = entry;
      const idx = indices[kind] ?? 0;
      indices[kind] = idx + 1;
      if (Date.parse(entry[basis]) > cutoff) continue;
      const key = kind + "|" + id;
      const pos = positions.get(key) ?? result[kind].length;
      positions.set(key, pos);
      result[kind][pos] = { ...frame[kind][idx] };
    }
  }
  return result;
}
