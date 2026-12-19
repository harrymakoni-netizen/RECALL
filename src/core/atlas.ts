import type { AtlasAnswer, Case, Finding } from "../contracts";
import { analyze } from "./analysis";
import { records } from "./timeline";

const num = (n: number) => n.toLocaleString("en-US");
const kg = (g: number | null) =>
  g === null ? "unknown" : num(g / 1000) + " kg";
export const topics = {
  brief: "Executive briefing",
  path: "Why is this run in scope?",
  equipment: "Which equipment links runs?",
  evidence: "What evidence is missing?",
  balance: "How does the balance work?",
  review: "Can review proceed?",
  changes: "What changed?",
};

export function explain(
  c: Case,
  findingId: string,
  previous?: Case,
): AtlasAnswer {
  const {
    trace: t,
    recovery: r,
    mass: m,
    findings,
    checks,
    eligible,
  } = analyze(c);
  const open = findings.filter((f) => !f.resolved);
  const direct = t.direct.map((id) => "Run " + id).join(", ") || "No runs";
  const indirect = t.indirect.map((id) => "Run " + id).join(", ");
  const ids = (list: Finding[]) =>
    list.flatMap((f) => [...f.sources, ...f.path]);
  const reply = (
    text: string,
    sources: string[],
    questions: string[] = [],
  ): AtlasAnswer => ({
    text,
    sources: [...new Set(sources)],
    revision: c.revision,
    questions: [...new Set(questions)],
  });
  const finding = findings.find((f) => f.id === findingId);
  if (finding)
    return reply(
      finding.explanation,
      [...finding.sources, ...finding.path],
      finding.resolved ? [] : [finding.action],
    );
  const runs = [...t.direct, ...t.indirect];
  const massSources = [
    c.rootLotId,
    ...c.inputs.filter((x) => x.lotId === c.rootLotId).map((x) => x.inputId),
    ...c.dispositions.filter((x) => x.lotId === c.rootLotId).map((x) => x.id),
  ];
  if (findingId.startsWith("path/")) {
    const id = findingId.slice(5);
    const run = c.runs.find((x) => x.runId === id);
    if (!run)
      return reply("This run is unavailable in the selected records.", []);
    const links = findings.filter(
      (x) => x.rule === "asset" && x.subjectId === id,
    );
    const paths = t.paths[id] ?? [];
    const link = t.direct.includes(id)
      ? `Run ${id} has a recorded link to ${c.rootLotId}.`
      : t.indirect.includes(id)
        ? `Run ${id} has a potential shared-equipment link. Exposure is unconfirmed.`
        : `No current path from ${c.rootLotId} reaches Run ${id}.`;
    const destinations = c.shipments.filter(
      (x) => x.outputLot === run.outputLot,
    );
    const text = [
      link,
      ...links.map((x) => x.explanation),
      ...paths.slice(0, 3).map((x) => x.join(" → ")),
      ...destinations.map(
        (x) => `${x.shipmentId} · ${num(x.units)} units to ${x.destinationId}`,
      ),
    ];
    return reply(
      text.join("\n"),
      [
        c.rootLotId,
        id,
        run.assetId,
        ...paths.flat(),
        ...ids(links),
        ...destinations.map((x) => x.shipmentId),
      ],
      links.filter((x) => !x.resolved).map((x) => x.action),
    );
  }
  switch (findingId) {
    case "brief": {
      const link = indirect
        ? `${indirect} ${t.indirect.length === 1 ? "accounts" : "account"} for ${num(t.indirectUnits)} additional units under review. Shared equipment alone cannot confirm exposure.`
        : "No additional units are linked through equipment.";
      const summary = [
        `${direct} · ${num(t.directUnits)} units directly linked to ${c.rootLotId}.`,
        link,
        `The material gap is ${kg(m.gapG)}. Distinct recovery records account for ${num(r.verified)} of ${num(r.shipped)} dispatched units. ${num(r.missing)} remain outstanding.`,
        eligible
          ? "The exercise is eligible for human review."
          : `${open.length} open ${open.length === 1 ? "finding" : "findings"}. Human review is blocked by ${
              checks
                .filter((x) => !x.ok)
                .map((x) =>
                  x.label === "Jira tasks" ? x.label : x.label.toLowerCase(),
                )
                .join(", ") || "outstanding checks"
            }.`,
      ];
      return reply(
        summary.join("\n\n"),
        [
          ...massSources,
          ...runs,
          ...r.rows.map((x) => x.shipment.shipmentId),
          ...c.receipts
            .filter((x) =>
              r.rows.some((y) => y.shipment.shipmentId === x.shipmentId),
            )
            .map((x) => x.id),
          ...ids(open),
        ],
        open.slice(0, 3).map((x) => x.action),
      );
    }
    case "equipment": {
      const concerns = findings.filter(
        (f) => f.rule === "asset" || f.rule === "overlap",
      );
      const assets = [...new Set(c.runs.map((x) => x.assetId))]
        .map((id) => ({
          id,
          runs: c.runs
            .filter((x) => x.assetId === id)
            .sort((a, b) => Date.parse(a.start) - Date.parse(b.start)),
        }))
        .filter((x) => x.runs.length > 1);
      const lines = [
        ...assets.map(
          (x) => x.id + " · " + x.runs.map((y) => "Run " + y.runId).join(" → "),
        ),
        ...concerns.map((x) => x.explanation),
      ];
      if (!concerns.length)
        lines.push(
          "No shared equipment concerns were identified for this lot in the available records.",
        );
      return reply(
        lines.join("\n\n"),
        [
          ...assets.flatMap((x) => [x.id, ...x.runs.map((r) => r.runId)]),
          ...ids(concerns),
          ...c.cleanings.map((x) => x.id),
        ],
        concerns.filter((x) => !x.resolved).map((x) => x.action),
      );
    }
    case "balance": {
      const direction =
        m.gapG === null
          ? "The available information is incomplete."
          : m.balanced
            ? "This is within the configured tolerance."
            : m.gapG > 0
              ? "Some received material is unaccounted for."
              : "Allocated material exceeds receipts.";
      return reply(
        `Received ${kg(m.receivedG)}\n− Consumed ${kg(m.usedG)}\n− Stock ${kg(m.stockG)}\n− Waste ${kg(m.wasteG)}\n\nMaterial gap · ${kg(m.gapG)}\n${direction}`,
        massSources,
        open
          .filter((x) => ["mass", "stock", "waste", "input"].includes(x.rule))
          .map((x) => x.action),
      );
    }
    case "evidence":
      return reply(
        open.map((x) => x.subjectId + " · " + x.explanation).join("\n\n") ||
          "No unresolved findings were identified in this revision.",
        [...ids(open), ...c.evidence.map((x) => x.id)],
        open.map((x) => x.action),
      );
    case "review": {
      const tasks = c.tasks.filter(
        (x) => x.done && x.sync === "current",
      ).length;
      return reply(
        [
          eligible
            ? "The current exercise can proceed to independent human review."
            : "Review remains blocked.",
          `${tasks} of ${c.tasks.length} tasks have current completion records. Task status alone cannot verify recovery.`,
          ...checks.map(
            (x) =>
              (x.ok ? "Passed" : "Blocked") +
              " · " +
              x.label +
              " — " +
              x.detail,
          ),
        ].join("\n\n"),
        [
          ...ids(open),
          ...c.tasks.map((x) => x.key),
          ...c.evidence.map((x) => x.id),
        ],
        open.map((x) => x.action),
      );
    }
    case "changes": {
      const latest = c.decisions.filter((x) => x.revision === c.revision);
      const summary = latest.map((x) => x.action + " · " + x.reason);
      if (
        previous &&
        previous.id === c.id &&
        previous.projectId === c.projectId &&
        previous.revision === c.revision - 1
      ) {
        const old = analyze(previous);
        summary.push(
          `Tracked units · ${num(old.trace.directUnits + old.trace.indirectUnits)} → ${num(t.directUnits + t.indirectUnits)}`,
          `Material gap · ${kg(old.mass.gapG)} → ${kg(m.gapG)}`,
          `Outstanding recovery · ${num(old.recovery.missing)} → ${num(r.missing)}`,
        );
      } else summary.push("An earlier snapshot is unavailable for comparison.");
      const changed = records(c).filter((x) => x.revision === c.revision);
      if (changed.length)
        summary.push(
          `${changed.length} source records added or changed in revision ${c.revision}.`,
        );
      return reply(summary.join("\n\n"), [c.id, ...changed.map((x) => x.id)]);
    }
    default:
      return reply("This finding is unavailable for the current revision.", []);
  }
}
