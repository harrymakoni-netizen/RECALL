import type { Case, Evidence, Finding, Meta, Rule } from "../contracts";

const DAY = 86_400_000;

export function stamp(record: Meta): string[] {
  return [record.occurredAt, record.capturedAt].filter((x): x is string => !!x);
}

export function cat(instant: string): string {
  return new Date(Date.parse(instant) + 7_200_000).toISOString().slice(11, 16);
}

export function independent(e: Evidence): boolean {
  return (
    e.state === "accepted" &&
    !!e.submittedBy.trim() &&
    !!e.verifiedBy?.trim() &&
    e.submittedBy.trim() !== e.verifiedBy.trim() &&
    !!e.reason.trim()
  );
}

/** Conflicting dispositions never open a boundary or authorize a credit. */
export function accepted(
  c: Case,
  sourceId: string,
  evidenceId?: string,
): boolean {
  const evidence = c.evidence.filter((e) => e.sourceId === sourceId);
  return (
    evidence.some(
      (e) => (!evidenceId || e.id === evidenceId) && independent(e),
    ) && !evidence.some((e) => e.state === "rejected")
  );
}

type FindingInput = Pick<Finding, "title" | "explanation" | "action"> &
  Partial<
    Pick<
      Finding,
      "owner" | "sources" | "timestamps" | "path" | "uncertainty" | "resolved"
    >
  >;

const logistics: Rule[] = ["dispatch", "receipt", "over", "duplicate"];
const production: Rule[] = ["mass", "stock", "waste", "input"];

export function finding(
  c: Case,
  rule: Rule,
  subjectId: string,
  d: FindingInput,
): Finding {
  const timestamps = [
    ...new Set(
      (d.timestamps ?? []).filter((t) => Number.isFinite(Date.parse(t))),
    ),
  ];
  if (!timestamps.length && c.lastSync) timestamps.push(c.lastSync);
  const latest = Math.max(...timestamps.map(Date.parse));
  const reference = Number.isFinite(latest) ? latest : Date.parse(c.lastSync);
  const due = Number.isFinite(reference)
    ? new Date(reference + DAY).toISOString()
    : "";
  return {
    id: rule + ":" + subjectId,
    rule,
    subjectId,
    title: d.title,
    explanation: d.explanation,
    action: d.action,
    owner:
      d.owner ??
      (logistics.includes(rule)
        ? "Logistics coordinator"
        : production.includes(rule)
          ? "Production lead"
          : "Quality reviewer"),
    sources: [...new Set(d.sources ?? [subjectId])],
    timestamps,
    path: d.path ?? [subjectId],
    due,
    uncertainty: d.uncertainty ?? "recorded",
    resolved: d.resolved ?? false,
  };
}
