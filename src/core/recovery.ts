import type { Case, Finding, Receipt, Recovery, Trace } from "../contracts";
import { accepted, finding, stamp } from "./findings";
import { trace } from "./trace";

function receiptKey(r: Receipt) {
  return JSON.stringify([
    r.issuerId.trim().toUpperCase(),
    r.reference.trim().toUpperCase(),
  ]);
}

/** Check uniqueness case-wide before crediting only the selected scope. */
export function recovery(c: Case, scope: Trace = trace(c)): Recovery {
  const findings: Finding[] = [];
  const shipments = c.shipments.filter((s) => scope.paths[s.shipmentId]);
  const active = new Set(shipments.map((s) => s.shipmentId));
  const credited = new Map<string, Receipt[]>();
  const conflicts = new Map<string, Set<string>>();
  const byRef = new Map<string, Receipt[]>();
  for (const r of c.receipts) {
    const key = receiptKey(r);
    const list = byRef.get(key) ?? [];
    list.push(r);
    byRef.set(key, list);
  }
  const acceptedReceipt = (r: Receipt) => accepted(c, r.id, r.evidenceId);
  const rejected = (r: Receipt) =>
    c.evidence.some(
      (e) =>
        e.id === r.evidenceId &&
        e.sourceId === r.id &&
        e.state === "rejected" &&
        !!e.reason.trim() &&
        !!e.verifiedBy &&
        e.verifiedBy !== e.submittedBy,
    );
  for (const group of byRef.values()) {
    // Commit order breaks ties; a late claim cannot displace the first accepted one.
    const owner =
      group.find(acceptedReceipt) ??
      group.find((r) => !rejected(r)) ??
      group[0];
    if (acceptedReceipt(owner)) {
      const receipts = credited.get(owner.shipmentId) ?? [];
      receipts.push(owner);
      credited.set(owner.shipmentId, receipts);
    }
    for (const other of group) {
      if (
        other === owner ||
        (!active.has(other.shipmentId) && !active.has(owner.shipmentId))
      )
        continue;
      if (other.shipmentId === owner.shipmentId && other.units === owner.units)
        continue;
      const resolved = rejected(other);
      const ids = [owner.id, other.id];
      if (!resolved)
        for (const id of [owner.shipmentId, other.shipmentId]) {
          const set = conflicts.get(id) ?? new Set();
          ids.forEach((k) => set.add(k));
          conflicts.set(id, set);
        }
      findings.push(
        finding(c, "duplicate", other.id, {
          title: "Duplicate receipt · " + owner.reference.trim(),
          explanation:
            "Receipt " +
            owner.reference.trim() +
            " for " +
            owner.shipmentId +
            " was also claimed on " +
            other.shipmentId +
            ". " +
            (resolved
              ? "The duplicate was rejected."
              : "The second claim receives no credit."),
          action: resolved
            ? "Retain both submissions."
            : "Review both records and supply a distinct receipt.",
          sources: [
            owner.shipmentId,
            other.shipmentId,
            ...ids,
            owner.evidenceId,
            other.evidenceId,
          ],
          path: [owner.shipmentId, owner.id, other.id, other.shipmentId],
          timestamps: [...stamp(owner), ...stamp(other)],
          resolved,
        }),
      );
    }
  }
  const rows = shipments.map((shipment) => {
    const id = shipment.shipmentId;
    const credits = credited.get(id) ?? [];
    const reported = credits.reduce((n, r) => n + r.units, 0);
    if (!Number.isSafeInteger(reported))
      throw new Error("Recovery exceeds the safe integer range");
    const verified = Math.min(shipment.units, reported);
    const missing = shipment.units - verified;
    const all = c.receipts.filter((r) => r.shipmentId === id);
    const metadata = {
      path: scope.paths[id][0],
      sources: [id, ...all.flatMap((r) => [r.id, r.evidenceId])],
      timestamps: [...stamp(shipment), ...all.flatMap(stamp)],
    };
    if (reported > shipment.units)
      findings.push(
        finding(c, "over", id, {
          ...metadata,
          title: "Excess recovery · " + id,
          explanation:
            reported +
            " units claimed for " +
            shipment.units +
            " dispatched. Credit is capped at dispatch.",
          action: "Reconcile overreported units with the receiver.",
        }),
      );
    if (missing)
      findings.push(
        finding(c, "receipt", id, {
          ...metadata,
          title: "Missing receipt · " + id,
          uncertainty: "unknown",
          explanation:
            shipment.destinationId +
            " lacks distinct accepted evidence for " +
            missing.toLocaleString("en-US") +
            " bottles.",
          action: "Obtain an independent receipt for " + id + ".",
        }),
      );
    return {
      shipment,
      verified,
      missing,
      conflicts: [...(conflicts.get(id) ?? [])],
    };
  });
  return {
    rows,
    findings,
    shipped: rows.reduce((n, r) => n + r.shipment.units, 0),
    verified: rows.reduce((n, r) => n + r.verified, 0),
    missing: rows.reduce((n, r) => n + r.missing, 0),
  };
}
