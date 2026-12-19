import type { Case, Edge, Finding, Run, Trace } from "../contracts";
import { accepted, cat, finding } from "./findings";

function byStart(a: Run, b: Run): number {
  return (
    Date.parse(a.start) - Date.parse(b.start) ||
    a.runId.localeCompare(b.runId, "en")
  );
}

function graph(c: Case): Edge[] {
  const edges: Edge[] = [];
  const record = (from: string, to: string) =>
    edges.push({ from, to, kind: "record" });
  const context = (from: string, to: string) =>
    edges.push({ from, to, kind: "context" });
  for (const l of c.lots) context(l.supplierId, l.lotId);
  for (const i of c.inputs) {
    record(i.lotId, i.inputId);
    record(i.inputId, i.runId);
  }
  const byAsset = new Map<string, Run[]>();
  for (const r of [...c.runs].sort(byStart)) {
    context(r.assetId, r.runId);
    record(r.runId, r.outputLot);
    if (r.outputUnits > 0)
      context(r.outputLot, "Plant " + c.plantId + " warehouse");
    const list = byAsset.get(r.assetId) ?? [];
    list.push(r);
    byAsset.set(r.assetId, list);
  }
  for (const s of c.shipments) {
    record(s.outputLot, s.shipmentId);
    context(s.shipmentId, s.destinationId);
  }
  for (const r of c.receipts) record(r.shipmentId, r.id);
  for (const d of c.dispositions) context(d.lotId, d.id);
  for (const k of c.cleanings) context(k.assetId, k.id);
  for (const e of c.evidence) context(e.sourceId, e.id);

  // Context edges describe membership. They must never join two shipments
  // at a common warehouse or propagate from an asset to an earlier run.
  for (const [asset, runs] of byAsset) {
    const clean = c.cleanings.filter(
      (k) =>
        k.assetId === asset &&
        k.approved &&
        accepted(c, k.id, k.evidenceId) &&
        Date.parse(k.end) > Date.parse(k.start) &&
        !runs.some(
          (r) =>
            Date.parse(k.start) < Date.parse(r.end) &&
            Date.parse(k.end) > Date.parse(r.start),
        ),
    );
    for (const [index, r] of runs.entries()) {
      for (const later of runs.slice(index + 1)) {
        if (
          clean.some(
            (k) =>
              Date.parse(k.start) >= Date.parse(r.end) &&
              Date.parse(k.end) <= Date.parse(later.start),
          )
        )
          break;
        edges.push({
          from: r.runId,
          to: later.runId,
          via: asset,
          kind: "asset",
        });
      }
    }
  }
  return edges;
}

interface Visit {
  id: string;
  review: boolean;
  path: string[];
}

// Keep a bounded set of distinct explanations per node AND state. State
// membership, not the choice or count of paths, determines unit totals.
function walk(
  edges: Edge[],
  start: string,
  reverse = false,
  prefixes: string[][] = [[start]],
) {
  const outgoing = new Map<string, Edge[]>();
  for (const e of edges) {
    if (e.kind === "context") continue;
    const key = reverse ? e.to : e.from;
    const rows = outgoing.get(key) ?? [];
    rows.push(e);
    outgoing.set(key, rows);
  }
  const paths: Record<string, string[][]> = Object.create(null);
  const direct = new Set<string>(),
    review = new Set<string>();
  const seen = new Map<string, Set<string>>();
  const queue: Visit[] = prefixes.map((path) => ({
    id: path.at(-1)!,
    review: false,
    path,
  }));
  for (let i = 0; i < queue.length; i++) {
    const v = queue[i];
    const key = Number(v.review) + v.id;
    const signatures = seen.get(key) ?? new Set<string>();
    if (signatures.size >= 3) continue;
    const sig = JSON.stringify(v.path);
    if (signatures.has(sig)) continue;
    signatures.add(sig);
    seen.set(key, signatures);
    (v.review ? review : direct).add(v.id);
    (paths[v.id] ??= []).push(v.path);
    for (const e of outgoing.get(v.id) ?? []) {
      const next = reverse ? e.from : e.to;
      if (v.path.includes(next) || e.via === start) continue;
      const path = e.via ? [...v.path, e.via, next] : [...v.path, next];
      queue.push({ id: next, review: v.review || e.kind === "asset", path });
    }
  }
  for (const list of Object.values(paths))
    list.sort((a, b) => a.length - b.length);
  return { direct, review, paths };
}

// Context is allowed at the explicit entry point only. This prevents a
// warehouse, supplier or destination from merging unrelated material flows.
function entry(c: Case, id: string, reverse: boolean): string[][] {
  const assetRuns = c.runs.filter((r) => r.assetId === id);
  if (assetRuns.length) return assetRuns.map((r) => [id, r.runId]);
  if (id === "Plant " + c.plantId + " warehouse")
    return c.runs
      .filter((r) => r.outputUnits > 0)
      .map((r) => [id, r.outputLot]);
  if (reverse) {
    const evidence = c.evidence.find((e) => e.id === id);
    const source = evidence?.sourceId ?? id;
    const prefix = evidence ? [id, source] : [source];
    const shipments = c.shipments.filter((s) => s.destinationId === source);
    if (shipments.length)
      return shipments.map((s) => [...prefix, s.shipmentId]);
    const d = c.dispositions.find((d) => d.id === source);
    if (d) return [[...prefix, d.lotId]];
    const cleaning = c.cleanings.find((k) => k.id === source);
    if (cleaning) return [[...prefix, cleaning.assetId]];
    return [prefix];
  }
  const lots = c.lots.filter((l) => l.supplierId === id);
  if (lots.length) return lots.map((l) => [id, l.lotId]);
  return [[id]];
}

export function backward(c: Case, id: string): string[][] {
  const prefixes = entry(c, id, true);
  if (prefixes.some((p) => c.cleanings.some((k) => k.id === p.at(-2))))
    return prefixes;
  const { paths } = walk(graph(c), id, true, prefixes);
  return c.lots
    .flatMap((l) => paths[l.lotId] ?? [])
    .sort((a, b) => a.length - b.length);
}

export function forward(c: Case, id: string): string[][] {
  const { paths } = walk(graph(c), id, false, entry(c, id, false));
  const ends = [
    ...c.shipments.map((s) => s.shipmentId),
    ...c.runs
      .filter(
        (r) =>
          !c.shipments.some((s) => s.outputLot === r.outputLot) &&
          !c.inputs.some((i) => i.lotId === r.outputLot),
      )
      .map((r) => r.outputLot),
    ...c.receipts.filter((r) => r.shipmentId === id).map((r) => r.id),
  ];
  const result = ends
    .flatMap((k) => paths[k] ?? [])
    .filter((p) => p.length > 1);
  if (!result.length)
    return c.evidence.filter((e) => e.sourceId === id).map((e) => [id, e.id]);
  return result.sort((a, b) => a.length - b.length);
}

function boundaryFindings(
  c: Case,
  edges: Edge[],
  paths: Trace["paths"],
): Finding[] {
  const runs = new Map(c.runs.map((r) => [r.runId, r]));
  const groups = new Map<string, Run[]>();
  for (const e of edges) {
    if (e.kind !== "asset") continue;
    const previous = runs.get(e.from)!;
    const current = runs.get(e.to)!;
    const overlap = Date.parse(previous.end) > Date.parse(current.start);
    // An earlier run that overlaps the selected one deserves a timing check,
    // but must not be classified as a downstream production branch.
    if (!paths[e.from] && (!overlap || !paths[e.to])) continue;
    const key = (overlap ? "overlap:" : "asset:") + current.runId;
    const list = groups.get(key) ?? [];
    list.push(previous);
    groups.set(key, list);
  }
  const findings: Finding[] = [];
  for (const [key, previous] of groups) {
    const overlap = key.startsWith("overlap:");
    const subjectId = key.slice(key.indexOf(":") + 1);
    const current = runs.get(subjectId)!;
    const prior = previous.at(-1)!;
    const asset = current.assetId;
    const name = asset.replace(/^T(\d+)$/, "Tank $1");
    const gap = (Date.parse(current.start) - Date.parse(prior.end)) / 60_000;
    const approvals = c.evidence.filter((e) => e.sourceId === subjectId);
    const resolved = !overlap && accepted(c, subjectId);
    const window = cat(prior.end) + "–" + cat(current.start) + " CAT";
    const reason = overlap
      ? "Run " +
        subjectId +
        " began before run " +
        prior.runId +
        " finished on " +
        name +
        "."
      : "Run " +
        subjectId +
        " followed " +
        prior.runId +
        " on " +
        name +
        " after " +
        gap +
        " min (" +
        window +
        "). No verified cleaning covers this interval. Exposure is unconfirmed.";
    const candidate = c.cleanings.filter(
      (k) =>
        k.assetId === asset ||
        (Date.parse(k.start) >= Date.parse(prior.end) &&
          Date.parse(k.end) <= Date.parse(current.start)),
    );
    const mismatch = candidate.map((k) => {
      if (k.assetId !== asset)
        return k.id + " covers " + k.assetId + ", a different asset.";
      if (
        Date.parse(k.start) < Date.parse(prior.end) ||
        Date.parse(k.end) > Date.parse(current.start)
      )
        return k.id + " is outside the interval.";
      return k.id + " lacks applicable approval or overlaps production.";
    });
    findings.push(
      finding(c, overlap ? "overlap" : "asset", subjectId, {
        title: overlap
          ? "Overlapping runs on " + name
          : "Shared equipment · " + name,
        explanation: [
          reason,
          ...mismatch,
          ...(resolved ? ["Scope retained by independent review."] : []),
        ].join(" "),
        action: overlap
          ? "Reconcile the conflicting timestamps."
          : resolved
            ? "Keep this output in the exercise."
            : "Check the cleaning log or document a scope decision.",
        owner: "Quality reviewer",
        resolved,
        uncertainty: "potential",
        timestamps: [...previous.map((p) => p.end), current.start],
        path: paths[prior.runId]
          ? [...paths[prior.runId][0], asset, subjectId]
          : [prior.runId, asset, subjectId],
        sources: [
          ...previous.map((p) => p.runId),
          asset,
          subjectId,
          ...candidate.flatMap((k) => [k.id, k.evidenceId]),
          ...approvals.map((a) => a.id),
        ],
      }),
    );
  }
  return findings;
}

export function trace(c: Case): Trace {
  const edges = graph(c);
  const result = walk(edges, c.rootLotId);
  const runs = [...new Map(c.runs.map((r) => [r.runId, r])).values()].sort(
    byStart,
  );
  const direct = runs.filter((r) => result.direct.has(r.runId));
  const indirect = runs.filter(
    (r) => !result.direct.has(r.runId) && result.review.has(r.runId),
  );
  return {
    direct: direct.map((r) => r.runId),
    indirect: indirect.map((r) => r.runId),
    directUnits: direct.reduce((n, r) => n + r.outputUnits, 0),
    indirectUnits: indirect.reduce((n, r) => n + r.outputUnits, 0),
    paths: result.paths,
    edges,
    findings: boundaryFindings(c, edges, result.paths),
  };
}
