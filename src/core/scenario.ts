import type { Case } from "../contracts";
import { analyze } from "./analysis";

export interface Assumptions {
  detectionAt: string | null;
  interruptionAt: string | null;
  consumptionG: Record<string, number>;
  cleaning: "recorded" | "confirmed" | "unverified";
  delayMinutes: number;
  additionalRecovery: number;
  unitCents: number;
}
export function assumptions(): Assumptions {
  return {
    detectionAt: null,
    interruptionAt: null,
    consumptionG: {},
    cleaning: "recorded",
    delayMinutes: 0,
    additionalRecovery: 0,
    // No default cost: RECALL never supplies a financial figure by itself.
    unitCents: 0,
  };
}

const ms = (iso: string | null) => (iso === null ? Infinity : Date.parse(iso));
const iso = (time: number) => new Date(time).toISOString();

function checkInteger(x: number, min: number, max: number) {
  if (!Number.isSafeInteger(x) || x < min || x > max)
    throw new Error(`Enter a whole number from ${min} to ${max}.`);
}

// Approved boundaries are hypothetical and confined to the in-memory branch.
function modelCleaning(c: Case) {
  let counter = 0;
  const ids = new Set([...c.cleanings, ...c.evidence].map((x) => x.id));
  const nextId = () => {
    while (ids.has("assumption-" + counter)) counter++;
    return "assumption-" + counter++;
  };
  for (const prior of c.runs) {
    const next = c.runs
      .filter(
        (x) => x.assetId === prior.assetId && ms(x.start) > ms(prior.start),
      )
      .sort((a, b) => ms(a.start) - ms(b.start))[0];
    if (!next || ms(next.start) <= ms(prior.end)) continue;
    const id = nextId();
    const evidenceId = nextId();
    c.cleanings.push({
      id,
      assetId: prior.assetId,
      start: prior.end,
      end: next.start,
      evidenceId,
      approved: true,
    });
    c.evidence.push({
      id: evidenceId,
      sourceId: id,
      submittedBy: "model",
      verifiedBy: "assumed",
      state: "accepted",
      reason: "Scenario assumption only",
    });
  }
}

export function simulate(source: Case, p: Assumptions) {
  const stop = ms(p.interruptionAt),
    detect = ms(p.detectionAt);
  if (Number.isNaN(stop) || Number.isNaN(detect))
    throw new Error("Choose a valid date and time.");
  checkInteger(p.delayMinutes, 0, 1440);
  checkInteger(p.additionalRecovery, 0, 100);
  checkInteger(p.unitCents, 0, 100000);
  const c = structuredClone(source);
  c.runs = c.runs.filter((r) => ms(r.start) < stop);
  // Root-lot material recorded for runs the interruption prevents would stay
  // in the silo; it is retained stock, not missing material.
  const retainedG = source.inputs
    .filter(
      (x) =>
        x.lotId === source.rootLotId &&
        !c.runs.some((r) => r.runId === x.runId),
    )
    .reduce((n, x) => n + x.massG, 0);
  c.inputs = c.inputs
    .filter((x) => c.runs.some((r) => r.runId === x.runId))
    .map((x) => {
      if (!Object.hasOwn(p.consumptionG, x.inputId)) return x;
      const massG = p.consumptionG[x.inputId];
      checkInteger(massG, 1, 1e12);
      return { ...x, massG };
    });
  if (p.cleaning === "unverified") c.cleanings = [];
  if (p.cleaning === "confirmed") modelCleaning(c);
  c.shipments = c.shipments.filter((s) => {
    const run = c.runs.find((r) => r.outputLot === s.outputLot);
    if (!run) return false;
    const time = ms(s.occurredAt ?? run.end) + p.delayMinutes * 60_000;
    s.occurredAt = iso(time);
    return time < detect;
  });
  c.receipts = c.receipts.filter((x) =>
    c.shipments.some((s) => s.shipmentId === x.shipmentId),
  );
  if (p.delayMinutes) {
    const shifted = (time: string | undefined) =>
      time ? iso(ms(time) + p.delayMinutes * 60_000) : undefined;
    for (const x of c.shipments) x.capturedAt = shifted(x.capturedAt);
    for (const x of [
      ...c.receipts,
      ...c.evidence.filter((e) =>
        c.receipts.some((r) => r.evidenceId === e.id),
      ),
    ]) {
      x.occurredAt = shifted(x.occurredAt);
      x.capturedAt = shifted(x.capturedAt);
    }
  }
  const inactive = new Set([
    ...source.receipts
      .filter((x) => !c.receipts.some((y) => y.id === x.id))
      .map((x) => x.id),
    ...source.runs
      .filter((x) => !c.runs.some((y) => y.runId === x.runId))
      .map((x) => x.runId),
    ...source.cleanings
      .filter((x) => !c.cleanings.some((y) => y.id === x.id))
      .map((x) => x.id),
  ]);
  c.evidence = c.evidence.filter((e) => !inactive.has(e.sourceId));
  const { trace, mass, recovery, findings } = analyze(c);
  const units = trace.directUnits + trace.indirectUnits;
  const destinations = [
    ...new Set(recovery.rows.map((x) => x.shipment.destinationId)),
  ];
  const actions = new Set<string>();
  const held = units - recovery.shipped;
  if (held > 0) actions.add("Check containment of undispatched units");
  if (!mass.balanced) actions.add("Reconcile material balance");
  for (const f of findings) {
    if (
      !f.resolved &&
      [
        "stock",
        "waste",
        "duplicate",
        "over",
        "conflict",
        "asset",
        "overlap",
        "input",
      ].includes(f.rule)
    ) {
      actions.add(f.subjectId + " · " + f.action);
    }
  }
  let outstanding = 0;
  const routes = recovery.rows.map((row) => {
    const { shipment: s, missing } = row;
    const extra = Number(
      (BigInt(missing) * BigInt(p.additionalRecovery)) / 100n,
    );
    outstanding += missing - extra;
    if (missing > extra) actions.add("Confirm recovery for " + s.shipmentId);
    return {
      id: s.shipmentId,
      destination: s.destinationId,
      units: s.units,
      missing: missing - extra,
      time: s.occurredAt,
    };
  });
  const cents = outstanding * p.unitCents;
  if (!Number.isSafeInteger(cents))
    throw new Error("Cost estimate exceeds the supported range.");
  return {
    units,
    direct: trace.directUnits,
    indirect: trace.indirectUnits,
    destinations,
    held,
    outstanding,
    unitsShipped: recovery.shipped,
    actions: [...actions],
    gapG: mass.gapG === null ? null : mass.gapG - retainedG,
    retainedG,
    cost: p.unitCents ? cents / 100 : null,
    routes,
  };
}
