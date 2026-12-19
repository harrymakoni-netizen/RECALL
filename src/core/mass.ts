import type { Case, Disposition, Finding, Mass } from "../contracts";
import { accepted, finding } from "./findings";

function total(values: number[]): number {
  if (values.some((n) => !Number.isSafeInteger(n) || n < 0))
    throw new Error("Expected nonnegative integer grams");
  const sum = values.reduce((n, v) => n + v, 0);
  if (!Number.isSafeInteger(sum))
    throw new Error("Mass exceeds the safe integer range");
  return sum;
}

/** Count only the latest common snapshot. A stock record is a point-in-time
 * count, never a movement to add to older stock counts. */
export function reconcile(c: Case): {
  mass: Mass;
  findings: Finding[];
  dispositions: Disposition[];
} {
  const root = c.rootLotId;
  const lot = c.lots.find((l) => l.lotId === root);
  const receivedG = lot ? total([lot.receivedG]) : null;
  const disps = [
    ...new Map(
      c.dispositions.filter((d) => d.lotId === root).map((d) => [d.id, d]),
    ).values(),
  ];
  const stocks = disps.filter((d) => d.kind === "stock");
  const cutoff = stocks.length
    ? Math.max(...stocks.map((d) => Date.parse(d.asOf)))
    : Infinity;
  const latest = stocks.filter((d) => Date.parse(d.asOf) === cutoff);
  const locations = new Set(stocks.map((d) => d.location ?? ""));
  const ambiguous =
    new Set(latest.map((d) => d.location ?? "")).size !== latest.length;
  const complete =
    latest.length > 0 && !ambiguous && latest.length === locations.size;
  const stockG = complete ? total(latest.map((d) => d.massG)) : null;
  const waste = disps.filter(
    (d) => d.kind === "waste" && Date.parse(d.asOf) <= cutoff,
  );
  const wasteG = waste.length ? total(waste.map((d) => d.massG)) : null;
  const allUses = [
    ...new Map(
      c.inputs.filter((i) => i.lotId === root).map((i) => [i.inputId, i]),
    ).values(),
  ];
  const uses = allUses.filter((i) => {
    const at = i.occurredAt ?? c.runs.find((r) => r.runId === i.runId)?.start;
    return !at || Date.parse(at) <= cutoff;
  });
  const usedG = total(uses.map((i) => i.massG));
  const gapG =
    receivedG == null || stockG == null || wasteG == null
      ? null
      : receivedG - total([usedG, stockG, wasteG]);
  const balanced = gapG != null && Math.abs(gapG) <= c.toleranceG;
  const mass: Mass = { receivedG, usedG, stockG, wasteG, gapG, balanced };
  const findings: Finding[] = [];
  const dispositions = [...latest, ...waste];
  const missing = [
    ...(!lot ? ["inbound quantity"] : []),
    ...(stockG === null ? ["inventory count"] : []),
    ...(wasteG === null ? ["waste record"] : []),
  ];
  if (!balanced) {
    const qty =
      gapG == null
        ? ""
        : (Math.abs(gapG) / 1000).toLocaleString("en-US") + " kg";
    const title =
      gapG == null
        ? "Incomplete material balance"
        : gapG > 0
          ? qty + " unaccounted for"
          : qty + " over-allocated";
    findings.push(
      finding(c, "mass", root, {
        title,
        explanation:
          gapG == null
            ? "Missing or ambiguous " +
              missing.join(", ") +
              " for " +
              root +
              "."
            : "Received " +
              receivedG! / 1000 +
              " kg less " +
              usedG / 1000 +
              " kg consumed, " +
              stockG! / 1000 +
              " kg stock and " +
              wasteG! / 1000 +
              " kg waste leaves " +
              gapG / 1000 +
              " kg.",
        action:
          gapG == null
            ? "Supply each missing count at a common cutoff."
            : "Check production entries, stock counts and waste records.",
        sources: [
          root,
          lot?.source ?? root,
          ...uses.map((i) => i.inputId),
          ...disps.map((d) => d.id),
        ],
        timestamps: [
          lot?.receivedAt ?? "",
          ...uses.map((i) => i.occurredAt ?? ""),
          ...disps.map((d) => d.asOf),
        ],
        uncertainty: gapG == null ? "unknown" : "recorded",
      }),
    );
  }
  if (
    uses.length !== allUses.length ||
    disps.some((d) => Date.parse(d.asOf) > cutoff)
  ) {
    findings.push(
      finding(c, "stock", root, {
        title: "Inventory cutoff precedes movements",
        explanation:
          "Additional movements occurred after the inventory count. The ledger shows quantities through that count only.",
        action: "Recount inventory after the latest movement.",
        uncertainty: "unknown",
        sources: [...stocks.map((d) => d.id), ...allUses.map((i) => i.inputId)],
        timestamps: stocks.map((d) => d.asOf),
      }),
    );
  }
  for (const d of dispositions)
    if (!accepted(c, d.id)) {
      findings.push(
        finding(c, d.kind, d.id, {
          title:
            d.kind === "stock"
              ? "Stock count unverified"
              : "Waste record unverified",
          explanation:
            d.id +
            " records " +
            d.massG / 1000 +
            " kg of " +
            d.kind +
            " without independent verification.",
          path: [root, d.id],
          sources: [root, d.id],
          timestamps: [d.asOf],
          uncertainty: "unknown",
          action: "Obtain independent approval for " + d.id + ".",
        }),
      );
    }
  return { mass, findings, dispositions };
}

export function mass(c: Case): Mass {
  return reconcile(c).mass;
}
