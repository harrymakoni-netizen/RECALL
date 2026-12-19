import { ArchiveCase, ProjectAccess } from "./Admin";
import { useState } from "react";
import {
  CircleAlert,
  Boxes,
  Scale,
  ScanSearch,
  PackageCheck,
  ArrowUpRight,
  ArrowRight,
  ChevronRight,
  Maximize2,
  CheckCircle2,
  Clock3,
  FileCheck2,
  GitBranch,
  Factory as FactoryIcon,
  Plus,
  ShieldCheck,
  ArrowDownToLine,
  Filter,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { analyze } from "@/core/analysis";
import type { Workspace, Finding } from "@/contracts";
import Factory from "./Factory";
import {
  type Props,
  local,
  percent,
  num,
  kg,
  Bar,
  time,
  LinkBtn,
  FindingRow,
  Empty,
  Info,
  Mark,
} from "./common";
const severity = [
  "mass",
  "duplicate",
  "over",
  "conflict",
  "asset",
  "receipt",
  "approval",
  "stock",
  "waste",
  "input",
  "overlap",
  "task",
  "dispatch",
];
export function sorted(fs: Finding[]) {
  return fs
    .filter((f) => !f.resolved)
    .sort((a, b) => severity.indexOf(a.rule) - severity.indexOf(b.rule));
}
function Readiness({ c, a, open, go }: Props) {
  const done = c.tasks.filter((t) => t.done && t.sync === "current").length;
  const verified = a.checks.filter((check) => check.label !== "Jira tasks");
  const n = verified.filter((check) => check.ok).length;
  return (
    <section className="panel readiness">
      <header className="panelHead">
        <h2>Review readiness</h2>
        <button
          className={"pill " + (a.eligible ? "good" : "warn")}
          onClick={() => open("review")}
        >
          {a.eligible ? "Eligible" : "Blocked"}
        </button>
      </header>
      <button onClick={() => go("tasks")}>
        <span>
          Jira tasks <small>{local ? "· sample" : ""}</small>
        </span>
        <strong>{percent(done, c.tasks.length)}</strong>
        <Bar value={done} max={c.tasks.length} />
      </button>
      <button onClick={() => open("review")}>
        <span>Evidence verification</span>
        <strong className={n === verified.length ? "okText" : "amberText"}>
          {n === verified.length ? "Complete" : "Incomplete"}
        </strong>
        <div className="segments">
          {verified.map((ch) => (
            <i
              key={ch.label}
              title={ch.label}
              className={ch.ok ? "pass" : ""}
            />
          ))}
        </div>
      </button>
    </section>
  );
}
export function Overview(p: Props) {
  const { c, a, go, open } = p,
    { trace: t, mass: m, recovery: r } = a;
  const fs = sorted(a.findings);
  const [filter, set] = useState("all");
  const [expanded, expand] = useState(false);
  const runs = c.runs.filter((run) =>
    filter === "direct"
      ? t.direct.includes(run.runId)
      : filter === "indirect"
        ? t.indirect.includes(run.runId)
        : t.direct.includes(run.runId) || t.indirect.includes(run.runId),
  );
  function focus(which: string) {
    set(which);
    requestAnimationFrame(() =>
      document
        .getElementById("production")
        ?.scrollIntoView({ behavior: "smooth" }),
    );
  }
  const metrics = [
    {
      label: "Directly linked",
      value: num(t.directUnits),
      suffix: t.directUnits === 1 ? "bottle" : "bottles",
      Icon: Boxes,
      color: "teal",
      click: () => focus("direct"),
    },
    {
      label: "Under review",
      value: num(t.indirectUnits),
      suffix: t.indirectUnits === 1 ? "bottle" : "bottles",
      Icon: ScanSearch,
      color: "warn",
      click: () => focus("indirect"),
    },
    {
      label: "Material gap",
      value: m.gapG === null ? "Unknown" : num(m.gapG / 1000),
      suffix: m.gapG === null ? "" : "kg",
      Icon: Scale,
      color: m.balanced ? "good" : "bad",
      click: () => go("mass"),
    },
    {
      label: "Verified recovery",
      value: percent(r.verified, r.shipped),
      suffix: num(r.verified) + " / " + num(r.shipped),
      Icon: PackageCheck,
      color: "blue",
      click: () => go("distribution"),
    },
  ];
  return (
    <div className="stack">
      <div className="metrics panel">
        {metrics.map(({ label, value, suffix, Icon, color, click }) => (
          <button key={label} onClick={click}>
            <i className={"metricIcon " + color}>
              <Icon size={21} />
            </i>
            <span>
              <small>{label}</small>
              <b>{value}</b> <em>{suffix}</em>
            </span>
            <ArrowUpRight size={14} />
          </button>
        ))}
      </div>
      {r.missing > 0 &&
        c.tasks.length > 0 &&
        c.tasks.every((task) => task.done && task.sync === "current") && (
          <button className="riskSummary" onClick={() => go("distribution")}>
            <CircleAlert size={18} />
            <span>
              {percent(c.tasks.filter((t) => t.done).length, c.tasks.length)}{" "}
              Jira completion{local ? " (sample)" : ""} · {kg(m.gapG)} material
              gap ·{" "}
              <strong>
                {num(r.missing)}{" "}
                {r.missing === 1 ? "bottle lacks" : "bottles lack"} distinct
                recovery evidence
              </strong>
            </span>
            <ArrowRight size={16} />
          </button>
        )}
      <div className="overviewGrid">
        <section className="panel mapPanel">
          <header className="panelHead">
            <h2>
              <FactoryIcon size={18} />
              Factory overview
            </h2>
            <button className="openFactory" onClick={() => go("factory")}>
              Open factory
              <Maximize2 size={14} />
            </button>
          </header>
          <div className="mapBox">
            <Factory {...p} compact />
          </div>
          <footer className="legend">
            <span>
              <i />
              Direct link
            </span>
            <span>
              <i />
              Potential exposure
            </span>
            <span>
              <i />
              Verified
            </span>
            <span>
              <i />
              Unknown
            </span>
          </footer>
        </section>
        <div className="sideStack">
          <section className="panel priorities">
            <header className="panelHead">
              <h2>
                Open findings <b className="counter">{fs.length}</b>
              </h2>
              <button className="textBtn" onClick={() => go("evidence")}>
                View all
                <ArrowRight size={14} />
              </button>
            </header>
            {fs.slice(0, 3).map((f) => (
              <FindingRow key={f.id} f={f} open={open} />
            ))}
            {!fs.length && (
              <Empty>
                <CheckCircle2 />
                No open findings
              </Empty>
            )}
          </section>
          <Readiness {...p} />
        </div>
      </div>
      <section className="panel" id="production">
        <header className="panelHead">
          <h2>
            Production runs <b className="counter">{runs.length}</b>
          </h2>
          <select
            aria-label="Filter production runs"
            value={filter}
            onChange={(e) => set(e.target.value)}
          >
            <option value="all">All tracked runs</option>
            <option value="direct">Directly linked</option>
            <option value="indirect">Under review</option>
          </select>
        </header>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Run",
                  "Product",
                  "Equipment",
                  "Production time · CAT",
                  "Output",
                  "Relationship",
                  "",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr
                  key={run.runId}
                  onClick={() => {
                    p.select(run.runId);
                    go("trace");
                  }}
                >
                  <td>
                    <button className="textBtn">Run {run.runId}</button>
                  </td>
                  <td>{run.product || run.outputLot}</td>
                  <td>{run.assetId.replace(/^T(\d+)$/, "Tank $1")}</td>
                  <td>
                    {time(run.start)} – {time(run.end)}
                  </td>
                  <td>
                    {num(run.outputUnits)}{" "}
                    {run.outputUnits === 1 ? "bottle" : "bottles"}
                  </td>
                  <td>
                    {t.direct.includes(run.runId) ? (
                      <span className="pill teal">Direct link</span>
                    ) : (
                      <span className="pill warn">Under review</span>
                    )}
                  </td>
                  <td>
                    <ChevronRight size={15} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!runs.length && <Empty>No matching runs</Empty>}
      </section>
      <section className="panel">
        <header className="panelHead">
          <h2>Investigation activity</h2>
          <button className="textBtn" onClick={() => expand(!expanded)}>
            {expanded ? "Latest only" : "All revisions"}
          </button>
        </header>
        {c.decisions
          .slice(expanded ? 0 : -4)
          .reverse()
          .map((d, i) => (
            <div className="line" key={i}>
              <Clock3 size={16} />
              <span>
                Rev {d.revision} · {d.action} <small>{d.reason}</small>
              </span>
              <small>
                {d.actor} · {time(d.time, true)} CAT
              </small>
            </div>
          ))}
      </section>
      <button className="textBtn" onClick={() => go("register")}>
        {p.cases.filter((item) => item.phase !== "Exercise closed").length}{" "}
        active investigations · Incident Register
        <ArrowRight size={15} />
      </button>
    </div>
  );
}
export function Mass(p: Props) {
  const {
    c,
    a: { mass: m },
    open,
  } = p;
  const [selected, set] = useState("Production");
  const segments = [
    ["Production", m.usedG, "#098978"],
    ["Inventory", m.stockG, "#507da6"],
    ["Waste", m.wasteG, "#8d99ab"],
    ["Unaccounted", m.gapG, "#cd5a4c"],
  ] as const;
  const total = segments.reduce((n, [, g]) => n + Math.max(0, g ?? 0), 0) || 1;
  let pos = 34;
  const rows = [
    ...c.inputs
      .filter((i) => i.lotId === c.rootLotId)
      .map((i) => ({
        id: i.inputId,
        title: "Run " + i.runId,
        g: i.massG,
        at: i.occurredAt,
        type: "Production",
      })),
    ...c.dispositions
      .filter((d) => d.lotId === c.rootLotId)
      .map((d) => ({
        id: d.id,
        title: d.location || d.kind,
        g: d.massG,
        at: d.asOf,
        type: d.kind === "stock" ? "Inventory" : "Waste",
      })),
  ];
  return (
    <div className="stack">
      <section className="panel">
        <header className="panelHead">
          <h2>Material flow · {c.rootLotId}</h2>
          <span className={"pill " + (m.balanced ? "good" : "bad")}>
            {m.balanced
              ? "Balanced"
              : m.gapG === null
                ? "Incomplete"
                : m.gapG < 0
                  ? "Over-allocated"
                  : "Discrepancy"}
          </span>
        </header>
        <div className="sankey">
          <button onClick={() => open("source", c.rootLotId)}>
            Received<strong>{kg(m.receivedG)}</strong>
          </button>
          <svg
            viewBox="0 0 500 300"
            preserveAspectRatio="none"
            aria-label="Allocation by mass"
          >
            {segments.map(([label, g, color], i) => {
              const size = (232 * Math.max(g ?? 0, 0)) / total,
                start = pos,
                end = pos + size,
                y = i * 75 + 37.5,
                thick = size * 0.22;
              pos = end;
              return (
                <g
                  key={label}
                  fill={color}
                  opacity={selected === label ? 1 : 0.64}
                  onClick={() => set(label)}
                >
                  <path
                    opacity=".35"
                    d={`M0 ${start} C220 ${start} 260 ${y - thick / 2} 500 ${y - thick / 2} v${thick} C260 ${y + thick / 2} 220 ${end} 0 ${end}Z`}
                  />
                  <rect x="0" y={start} width="6" height={size} />
                  <rect x="494" y={y - 25} width="6" height="50" rx="2" />
                </g>
              );
            })}
          </svg>
          <div>
            {segments.map(([label, g, color]) => (
              <button
                key={label}
                aria-pressed={selected === label}
                onClick={() => set(label)}
              >
                {label === "Unaccounted" && g !== null && g < 0
                  ? "Over-allocation"
                  : label}
                <strong style={{ color }}>{kg(g)}</strong>
              </button>
            ))}
          </div>
        </div>
        <div className="equation">
          {kg(m.receivedG)} − {kg(m.usedG)} − {kg(m.stockG)} − {kg(m.wasteG)} ={" "}
          <b>{kg(m.gapG)}</b>
        </div>
      </section>
      <section className="panel">
        <header className="panelHead">
          <h2>Source ledger</h2>
          <span>Tolerance ±{c.toleranceG} g</span>
        </header>
        <Info>
          Balance uses movements through the latest common inventory count.
          Older counts are retained for inspection. Select a source to inspect
          its capture time.
        </Info>
        {rows.map((row) => (
          <button
            key={row.id}
            className={"line " + (row.type === selected ? "tint" : "")}
            onClick={() => open("source", row.id)}
          >
            <code>{row.id}</code>
            <span>{row.title}</span>
            <small>{time(row.at, true)} CAT</small>
            <b>{kg(row.g)}</b>
            <ChevronRight size={15} />
          </button>
        ))}
        {selected === "Unaccounted" && (
          <div className="info">
            {m.balanced
              ? "Within tolerance"
              : p.a.findings.find((f) => f.rule === "mass")?.explanation}
          </div>
        )}
      </section>
    </div>
  );
}
export function Distribution(p: Props) {
  const {
    c,
    a: { recovery: r },
    open,
    go,
  } = p;
  const [filter, set] = useState("all");
  const rows = r.rows.filter(
    (row) =>
      filter === "all" ||
      (filter === "gap" ? row.missing : row.conflicts.length),
  );
  return (
    <div className="stack">
      <section className="panel">
        <header className="panelHead">
          <h2>Verified recovery</h2>
          <button
            disabled={
              !p.editable || !r.rows.length || p.actor.role === "reviewer"
            }
            className="btn"
            onClick={() => open("receipt")}
          >
            <Plus />
            Submit receipt
          </button>
        </header>
        <div className="pad">
          <h1>
            {num(r.verified)}{" "}
            <small>
              of {num(r.shipped)} {r.shipped === 1 ? "bottle" : "bottles"}
            </small>
          </h1>
          <Bar value={r.verified} max={r.shipped} />
          <p>
            {num(r.missing)} outstanding across{" "}
            {r.rows.filter((row) => row.missing).length}{" "}
            {r.rows.filter((row) => row.missing).length === 1
              ? "shipment"
              : "shipments"}
          </p>
        </div>
      </section>
      <section className="panel">
        <header className="panelHead">
          <h2>Shipment ledger</h2>
          <select
            aria-label="Filter shipments"
            value={filter}
            onChange={(e) => set(e.target.value)}
          >
            <option value="all">All shipments</option>
            <option value="gap">Outstanding</option>
            <option value="conflict">Conflicts</option>
          </select>
        </header>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Shipment",
                  "Destination",
                  "Dispatch",
                  "Verified",
                  "Outstanding",
                  "Evidence",
                  "",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ shipment: s, verified, missing, conflicts }) => (
                <tr key={s.shipmentId}>
                  <td>
                    <button
                      className="textBtn"
                      onClick={() => {
                        p.select(s.shipmentId);
                        go("trace");
                      }}
                    >
                      {s.shipmentId}
                      <ArrowUpRight size={14} />
                    </button>
                  </td>
                  <td>{s.destinationId}</td>
                  <td>{num(s.units)}</td>
                  <td>{num(verified)}</td>
                  <td>{num(missing)}</td>
                  <td>
                    <span
                      className={
                        "pill " +
                        (conflicts.length ? "bad" : missing ? "warn" : "good")
                      }
                    >
                      {conflicts.length
                        ? "Conflict"
                        : missing
                          ? "Incomplete"
                          : "Verified"}
                    </span>
                  </td>
                  <td>
                    <button
                      className="textBtn"
                      onClick={() => open("source", s.shipmentId)}
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <Empty>No matching shipments</Empty>}
      </section>
      {p.a.findings
        .filter((f) => f.rule === "duplicate" || f.rule === "over")
        .map((f) => (
          <section key={f.id} className="panel">
            <FindingRow f={f} open={open} />
            {f.rule === "duplicate" && (
              <div className="claims">
                {f.path
                  .flatMap((id) => c.receipts.filter((row) => row.id === id))
                  .map((row) => {
                    const e = c.evidence.find((ev) => ev.id === row.evidenceId);
                    const duplicate = row.id === f.subjectId;
                    return (
                      <button
                        key={row.id}
                        onClick={() => open("source", row.id)}
                      >
                        <strong>
                          {duplicate ? "Conflicting claim" : "Original receipt"}{" "}
                          · {row.id}
                        </strong>
                        <span>
                          {row.issuerId} / {row.reference} ·{" "}
                          {e?.state ?? "Unknown"}
                        </span>
                        <span>
                          {row.shipmentId} ·{" "}
                          {
                            c.shipments.find(
                              (s) => s.shipmentId === row.shipmentId,
                            )?.destinationId
                          }{" "}
                          · {num(row.units)}{" "}
                          {row.units === 1 ? "bottle" : "bottles"}
                        </span>
                        <small>
                          {duplicate && e?.state !== "rejected"
                            ? "No credit. This reference already supports another shipment. "
                            : ""}
                          {e?.reason}
                        </small>
                      </button>
                    );
                  })}
              </div>
            )}
          </section>
        ))}
      <section className="panel">
        <header className="panelHead">
          <h2>Receipt claims</h2>
        </header>
        {c.receipts.map((r) => (
          <button
            className="line"
            key={r.id}
            onClick={() => open("source", r.id)}
          >
            <code>{r.reference}</code>
            <span>
              {r.issuerId} → {r.shipmentId}
            </span>
            <b>
              {num(r.units)} {r.units === 1 ? "bottle" : "bottles"}
            </b>
            <small>
              {c.evidence.find((e) => e.id === r.evidenceId)?.state}
            </small>
            <ChevronRight size={15} />
          </button>
        ))}
        {!c.receipts.length && <Empty>No receipt evidence imported yet.</Empty>}
      </section>
    </div>
  );
}
export function Evidence(p: Props) {
  const { a, c, open } = p;
  const [filter, set] = useState("open");
  const fs =
    filter === "open"
      ? sorted(a.findings)
      : a.findings.filter((f) => f.resolved);
  return (
    <div className="stack">
      <div className="evidenceGrid">
        <section className="panel">
          <header className="panelHead">
            <h2>
              Investigation findings <b className="counter">{fs.length}</b>
            </h2>
            <select
              aria-label="Finding status"
              value={filter}
              onChange={(e) => set(e.target.value)}
            >
              <option value="open">Open</option>
              <option value="resolved">Resolved reasons</option>
            </select>
          </header>
          {fs.map((f) => (
            <FindingRow key={f.id} f={f} open={open} />
          ))}
          {!fs.length && <Empty>No matching findings</Empty>}
        </section>
        <div className="stack">
          <Readiness {...p} />
          <section className="panel pad">
            <h2>{a.eligible ? "Evidence checks passed" : "Requires review"}</h2>
            <p>
              Task completion and evidence verification are assessed
              independently. A quality reviewer retains final authority.
            </p>
            <button className="btn" onClick={() => open("review")}>
              Inspect checklist
              <ArrowRight />
            </button>
          </section>
        </div>
      </div>
      <section className="panel">
        <header className="panelHead">
          <h2>Evidence register</h2>
        </header>
        {c.evidence.map((e) => (
          <button
            className="line"
            key={e.id}
            onClick={() =>
              open(
                e.state === "pending" && p.actor.role === "reviewer"
                  ? "verify"
                  : "source",
                e.id,
              )
            }
          >
            <code>{e.id}</code>
            <span>
              {e.sourceId} · {e.reason}
            </span>
            <small>{e.verifiedBy || e.submittedBy}</small>
            <b
              className={
                "pill " +
                (e.state === "accepted"
                  ? "good"
                  : e.state === "pending"
                    ? "warn"
                    : "bad")
              }
            >
              {e.state}
            </b>
            <ChevronRight size={15} />
          </button>
        ))}
        {!c.evidence.length && (
          <Empty>
            Import receipts and verification records to inspect decisions.
          </Empty>
        )}
      </section>
    </div>
  );
}
export async function jira(path: string) {
  if (!local) (await import("@/adapters/forge")).openJira(path);
}
export function Tasks(p: Props) {
  const { a, c, open, run } = p;
  const available = sorted(a.findings).filter(
    (f) => f.rule !== "task" && !c.tasks.some((t) => t.findingId === f.id),
  );
  return (
    <div className="stack">
      <Info>
        {local
          ? "Local simulation · Status changes and follow-ups stay in this browser."
          : "Follow-ups are real Jira issues in this project. Refresh to read their current status."}{" "}
        Completing a task does not verify evidence.
      </Info>
      <section className="panel">
        <header className="panelHead">
          <h2>Linked tasks</h2>
          <button
            className="btn"
            disabled={!p.editable || p.busy}
            onClick={() => run({ type: "refresh" }, "Records refreshed")}
          >
            <RefreshCw />
            Refresh
          </button>
        </header>
        {c.tasks.map((t) => {
          const f = a.findings.find((f) => f.id === t.findingId && !f.resolved);
          return (
            <div className="line" key={t.key || t.findingId}>
              {t.url ? (
                <button className="textBtn" onClick={() => jira(t.url!)}>
                  {t.key}
                  <ExternalLink size={14} />
                </button>
              ) : (
                <code>{t.key || "Pending"}</code>
              )}
              <span>
                {t.summary}
                <small>
                  {f ? (
                    <button
                      className="textBtn"
                      onClick={() => open("finding", f.id)}
                    >
                      Evidence incomplete · {f.title}
                    </button>
                  ) : (
                    t.findingId
                  )}
                </small>
              </span>
              {t.sync !== "current" ? (
                <button
                  className="btn"
                  onClick={() => open("task", t.findingId)}
                >
                  {t.sync} · Relink
                </button>
              ) : local ? (
                <select
                  aria-label={"Status " + t.key}
                  value={t.done ? "Done" : "Open"}
                  disabled={!p.editable || p.actor.role !== "coordinator"}
                  onChange={() =>
                    run({ type: "status", key: t.key, done: !t.done })
                  }
                >
                  <option>Done</option>
                  <option>Open</option>
                </select>
              ) : (
                <b title={t.assignee ? "Assignee · " + t.assignee : undefined}>
                  {t.status ?? (t.done ? "Done" : "Open")}
                </b>
              )}
            </div>
          );
        })}
        {!c.tasks.length && <Empty>No linked tasks.</Empty>}
      </section>
      <section className="panel">
        <header className="panelHead">
          <h2>Unassigned findings</h2>
        </header>
        {available.map((f) => (
          <div className="line" key={f.id}>
            <Mark f={f} />
            <span>
              {f.title}
              <small>{f.action}</small>
            </span>
            <button
              disabled={!p.editable || p.actor.role !== "coordinator"}
              className="btn"
              onClick={() => open("task", f.id)}
            >
              Preview follow-up
            </button>
          </div>
        ))}
        {!available.length && <Empty>No unassigned findings.</Empty>}
      </section>
    </div>
  );
}
export function Register(p: Props) {
  return (
    <section className="panel">
      <header className="panelHead">
        <h2>All incidents</h2>
      </header>
      {p.cases.map((c) => {
        const a = analyze(c);
        return (
          <button className="line" key={c.id} onClick={() => p.switchCase(c)}>
            <code>{c.id}</code>
            <span>
              {c.title}
              <small>
                {c.rootLotId} · Rev {c.revision} · {sorted(a.findings).length}{" "}
                open {sorted(a.findings).length === 1 ? "finding" : "findings"}
              </small>
            </span>
            <b>
              {num(a.trace.directUnits + a.trace.indirectUnits)}{" "}
              {a.trace.directUnits + a.trace.indirectUnits === 1
                ? "bottle"
                : "bottles"}
            </b>
            <b className="pill teal">{c.phase}</b>
            <ChevronRight size={16} />
          </button>
        );
      })}
    </section>
  );
}
export function Settings(p: Props) {
  const { c, actor, open, run } = p;
  const [g, set] = useState(String(c.toleranceG));
  return (
    <div className="stack">
      <section className="panel pad">
        <h2>Sample data</h2>
        <p>
          Load a fresh case to reset the exercise. Previous cases, decisions and
          linked tasks remain in the Incident Register.
        </p>
        <div className="actions">
          <button
            className="btn primary"
            disabled={!p.editable || actor.role !== "coordinator"}
            onClick={() => open("sample")}
          >
            Load sample factory
          </button>
          {local && actor.role !== "observer" && (
            <a
              className="btn"
              download={c.id + "-revision-" + c.revision + ".json"}
              href={
                "data:application/json;charset=utf-8," +
                encodeURIComponent(JSON.stringify(c, null, 2))
              }
            >
              <ArrowDownToLine />
              Export snapshot
            </a>
          )}
        </div>
      </section>
      <section className="panel pad">
        <h2>Reconciliation tolerance</h2>
        <p>
          Default zero. A change creates a new revision and invalidates pending
          review.
        </p>
        <form
          className="actions"
          onSubmit={(e) => {
            e.preventDefault();
            run({ type: "tolerance", grams: Number(g) });
          }}
        >
          <input
            aria-label="Tolerance grams"
            type="number"
            min={0}
            step={1}
            required
            value={g}
            onChange={(e) => set(e.target.value)}
          />
          grams
          <button
            className="btn"
            disabled={
              !p.editable ||
              actor.role !== "coordinator" ||
              Number(g) === c.toleranceG
            }
          >
            Apply tolerance
          </button>
        </form>
      </section>
      {!local && <ProjectAccess service={p.service} />}
      {!local && <ArchiveCase {...p} />}
      <section className="panel pad">
        <h2>Data management</h2>
        <p>
          Use Import records to add or correct version 1 JSON. Mass values use
          integer grams. Source and capture times use ISO 8601 with an offset.
          All times are displayed in Harare time (UTC+2).
        </p>
        <button className="textBtn" onClick={() => open("role")}>
          View access and environment
          <ChevronRight size={16} />
        </button>
      </section>
    </div>
  );
}
export function Issue({
  ws,
  refresh,
  error,
}: {
  ws: Workspace;
  refresh: () => void;
  error: string;
}) {
  const c = ws.cases.find((item) =>
    item.tasks.some((t) => t.key === ws.issueKey),
  );
  const f =
    c &&
    analyze(c).findings.find(
      (f) => f.id === c.tasks.find((t) => t.key === ws.issueKey)?.findingId,
    );
  return (
    <div className="pad">
      <h2>RECALL · {ws.issueKey}</h2>
      <p>
        {c ? c.id + " · " + c.title : "No accessible linked investigation."}
      </p>
      {f && (
        <>
          <strong>{f.title}</strong>
          <p>{f.explanation}</p>
          <p>{f.action}</p>
          <code>{f.sources.join(" · ")}</code>
        </>
      )}
      <div className="actions">
        <button className="btn" onClick={refresh}>
          Refresh
        </button>
        {ws.projectUrl && (
          <button className="btn" onClick={() => jira(ws.projectUrl!)}>
            Open investigation
          </button>
        )}
      </div>
      {error}
    </div>
  );
}
