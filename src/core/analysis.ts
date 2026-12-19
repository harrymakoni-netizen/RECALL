import type { Case, Analysis, Finding, Rule } from "../contracts";
import { finding, independent, stamp } from "./findings";
import { trace } from "./trace";
import { reconcile } from "./mass";
import { recovery } from "./recovery";

export { trace, backward, forward } from "./trace";
export { mass } from "./mass";
export { recovery } from "./recovery";

/** The assessment covers the selected lot. Unassigned runs must still be
 * reconciled; a missing input could otherwise hide a relevant branch. */
export function analyze(c: Case): Analysis {
  const scope = trace(c);
  const ledger = reconcile(c);
  const rec = recovery(c, scope);
  const findings: Finding[] = [
    ...ledger.findings,
    ...scope.findings,
    ...rec.findings,
  ].map((f) => ({
    ...f,
    sources: [...f.sources],
  }));
  const affected = new Set([...scope.direct, ...scope.indirect]);
  const sources = new Set([
    c.rootLotId,
    ...affected,
    ...ledger.dispositions.map((d) => d.id),
    ...c.inputs.filter((i) => affected.has(i.runId)).map((i) => i.inputId),
    ...rec.rows.map((r) => r.shipment.shipmentId),
    ...c.cleanings
      .filter((k) =>
        c.runs.some((r) => affected.has(r.runId) && r.assetId === k.assetId),
      )
      .map((k) => k.id),
    ...c.receipts.filter((r) => scope.paths[r.shipmentId]).map((r) => r.id),
  ]);
  for (const r of c.runs) {
    const inputs = c.inputs.filter((i) => i.runId === r.runId);
    if (
      !inputs.length ||
      inputs.some(
        (i) =>
          !c.lots.some((l) => l.lotId === i.lotId) &&
          !c.runs.some((p) => p.outputLot === i.lotId),
      )
    ) {
      findings.push(
        finding(c, "input", r.runId, {
          title: "Missing input · Run " + r.runId,
          explanation: "No complete material link exists for this run.",
          timestamps: [r.start, r.end],
          action: "Check the production record.",
          uncertainty: "unknown",
        }),
      );
    }
    if (!affected.has(r.runId)) continue;
    const linked = c.shipments.filter((s) => s.outputLot === r.outputLot);
    const delta = r.outputUnits - linked.reduce((n, s) => n + s.units, 0);
    if (delta !== 0)
      findings.push(
        finding(c, "dispatch", r.runId, {
          title: "Dispatch discrepancy · Run " + r.runId,
          explanation:
            Math.abs(delta) +
            " bottles " +
            (delta > 0
              ? "are missing dispatch records."
              : "exceed recorded output."),
          action: "Reconcile dispatch with recorded output.",
          path: scope.paths[r.runId][0],
          sources: [r.runId, r.outputLot, ...linked.map((s) => s.shipmentId)],
          timestamps: [r.end, ...linked.flatMap(stamp)],
        }),
      );
  }
  for (const subjectId of sources) {
    const records = c.evidence.filter((e) => e.sourceId === subjectId);
    if (!records.length) continue;
    if (
      records.some((e) => e.state === "accepted") &&
      records.some((e) => e.state === "rejected")
    ) {
      findings.push(
        finding(c, "conflict", subjectId, {
          title: "Conflicting evidence · " + subjectId,
          explanation:
            "Both acceptance and rejection are recorded against this source.",
          action: "Reconcile the decisions with an independent reviewer.",
          timestamps: records.flatMap(stamp),
          sources: [subjectId, ...records.map((e) => e.id)],
        }),
      );
    }
    for (const e of records) {
      if (
        (e.state === "accepted" && !independent(e)) ||
        (e.state === "rejected" &&
          (!e.reason.trim() ||
            !e.verifiedBy?.trim() ||
            e.verifiedBy.trim() === e.submittedBy.trim())) ||
        (e.state === "pending" &&
          !findings.some((f) => !f.resolved && f.sources.includes(subjectId)))
      ) {
        findings.push(
          finding(c, "approval", e.id, {
            title: "Independent review needed · " + e.id,
            explanation:
              "No valid independent approval exists for " + e.id + ".",
            action: "Ask a separate reviewer to accept or reject the evidence.",
            timestamps: stamp(e),
            sources: [subjectId, e.id],
            uncertainty: "unknown",
          }),
        );
      }
    }
  }
  for (const t of c.tasks) {
    const open = findings.find((f) => f.id === t.findingId && !f.resolved);
    if (!t.done || t.sync !== "current") {
      const id = t.key || t.findingId;
      findings.push(
        finding(c, "task", id, {
          title: "Follow-up required · " + id,
          explanation:
            t.sync === "current"
              ? "Linked task remains open."
              : "Linked issue is " + t.sync + ".",
          action:
            t.sync === "current"
              ? "Complete the investigation task."
              : "Confirm the issue link and refresh.",
          sources: [id, t.findingId],
          timestamps: [c.lastSync],
          uncertainty: t.sync === "current" ? "recorded" : "unknown",
        }),
      );
    } else if (open) {
      // Preserve the original finding and its owner without double-counting it.
      open.explanation +=
        " " + t.key + " is done, but the evidence is incomplete.";
      open.sources.push(t.key);
    }
  }
  const unresolved = findings.filter((f) => !f.resolved);
  function check(label: string, rules: Rule[], success: string) {
    const failures = unresolved.filter((f) => rules.includes(f.rule));
    return {
      label,
      ok: failures.length === 0,
      detail: failures.length
        ? failures.map((f) => f.title).join(" · ")
        : success,
    };
  }
  const checks = [
    check(
      "Material balance",
      ["mass", "input"],
      "Complete and within tolerance",
    ),
    check("Stock and waste", ["stock", "waste"], "Independently verified"),
    check(
      "Equipment scope",
      ["asset", "overlap"],
      "No open exposure decisions",
    ),
    check(
      "Shipment recovery",
      ["dispatch", "receipt", "over"],
      "All dispatched units accounted for",
    ),
    check(
      "Evidence integrity",
      ["duplicate", "approval", "conflict"],
      "No unresolved conflicts",
    ),
    c.stale
      ? { label: "Jira tasks", ok: false, detail: "Refresh required" }
      : check(
          "Jira tasks",
          ["task"],
          c.tasks.length ? "All linked tasks complete" : "No linked tasks",
        ),
  ];
  return {
    trace: scope,
    mass: ledger.mass,
    recovery: rec,
    findings,
    checks,
    eligible: checks.every((row) => row.ok),
  };
}
