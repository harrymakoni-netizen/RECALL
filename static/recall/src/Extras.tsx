import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  BookOpenText,
  Boxes,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  Clock3,
  FileCheck2,
  FlaskConical,
  GitFork,
  History,
  ListChecks,
  Network,
  Pause,
  Play,
  ReceiptText,
  RotateCcw,
  Scale,
  ShieldCheck,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  TimerReset,
  Truck,
  Waves,
  Copy,
} from "lucide-react";
import type { AtlasAnswer, Case } from "@/contracts";
import type { ViewProps } from "@/ui";
import { assumptions, simulate, type Assumptions } from "@/core/scenario";
import {
  moments,
  replay,
  calendar,
  localTime,
  clock,
  type Basis,
  type ReplayCase,
} from "@/core/timeline";
import { explain, topics } from "@/core/atlas";
import { kg, num, type Props } from "./common";
import "./extras.css";

type PageProps = ViewProps & Pick<Partial<Props>, "open">;
const icons = {
  lots: Boxes,
  inputs: Scale,
  shipments: Truck,
  runs: Activity,
  receipts: ReceiptText,
  evidence: FileCheck2,
  cleanings: Waves,
  dispositions: Scale,
};
export function Timeline({
  c,
  a,
  live,
  go,
  open,
  history,
  setReplay,
}: PageProps & { setReplay: (snapshot: Case | null) => void }) {
  const replaying = (c as Partial<ReplayCase>).replay;
  const [basis, setBasis] = useState<Basis>(replaying?.basis ?? "occurred");
  const [playing, play] = useState(false);
  const selectedRow = useRef<HTMLButtonElement>(null);
  const groups = useMemo(
    () => moments(live, basis, history),
    [live, basis, history],
  );
  const last = groups.length - 1;
  const idx = replaying
    ? Math.max(
        groups.findIndex((m) => m.time === replaying.time),
        0,
      )
    : last;
  const active = groups[idx];
  const jump = (n: number, continuePlay = false) => {
    play(continuePlay);
    if (groups[n]) setReplay(replay(live, groups[n].time, basis, history));
  };
  useEffect(() => {
    if (!playing) return;
    if (idx >= last) {
      play(false);
      return;
    }
    const timer = setTimeout(() => jump(idx + 1, true), 1600);
    return () => clearTimeout(timer);
  }, [playing, idx, last, live, basis]);
  useEffect(() => {
    const row = selectedRow.current,
      parent = row?.parentElement;
    if (!row || !parent) return;
    if (!replaying) {
      parent.scrollTop = 0;
      return;
    }
    if (
      row.offsetTop < parent.scrollTop ||
      row.offsetTop + row.offsetHeight > parent.clientHeight + parent.scrollTop
    ) {
      parent.scrollTop =
        row.offsetTop - (parent.clientHeight - row.offsetHeight) / 2;
    }
  }, [idx, basis, replaying]);
  useEffect(() => {
    if (!replaying) play(false);
  }, [replaying]);
  if (!active)
    return (
      <div className="panel rx-body">No dated events in this revision.</div>
    );
  const openItems = a.findings.filter((x) => !x.resolved);
  const total = a.trace.directUnits + a.trace.indirectUnits;
  const summary = [
    ["Production runs", num(c.runs.length), "factory"],
    ["Material consumed", kg(a.mass.usedG), "mass"],
    ["Material gap", kg(a.mass.gapG), "mass"],
    ["Dispatched units", num(a.recovery.shipped), "distribution"],
    ["Verified recovery", num(a.recovery.verified), "distribution"],
    ["Evidence records", num(c.evidence.length), "evidence"],
  ];
  const toggle = (next: Basis) => {
    play(false);
    setBasis(next);
    if (replaying) {
      const options = moments(live, next, history);
      const nearest =
        options.findLast((x) => x.time <= active.time) ?? options[0];
      if (nearest) setReplay(replay(live, nearest.time, next, history));
    }
  };
  return (
    <div className="rx">
      <section className="panel rx-controls">
        <div className="rx-head">
          <div className="rx-switch">
            <button
              aria-pressed={basis === "occurred"}
              onClick={() => toggle("occurred")}
            >
              Occurred
            </button>
            <button
              aria-pressed={basis === "captured"}
              onClick={() => toggle("captured")}
            >
              Captured
            </button>
          </div>
          <span>
            {basis === "occurred"
              ? "Reconstructed from this revision, including late entries"
              : "Records available by entry time"}
          </span>
          <button
            className="btn"
            disabled={!replaying}
            onClick={() => {
              play(false);
              setReplay(null);
            }}
          >
            <TimerReset size={16} />
            Current revision
          </button>
        </div>
        <div className="rx-playback">
          <div className="rx-keys">
            <button
              className="btn"
              title="Previous event"
              aria-label="Previous event"
              disabled={!idx}
              onClick={() => jump(idx - 1)}
            >
              <SkipBack size={16} />
            </button>
            <button
              className="btn primary"
              aria-label={playing ? "Pause replay" : "Play replay"}
              onClick={() =>
                playing
                  ? play(false)
                  : idx === last
                    ? jump(0, true)
                    : play(true)
              }
            >
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button
              className="btn"
              title="Next event"
              aria-label="Next event"
              disabled={idx === last}
              onClick={() => jump(idx + 1)}
            >
              <SkipForward size={16} />
            </button>
          </div>
          <input
            type="range"
            min="0"
            max={last}
            value={idx}
            aria-label="Replay position"
            aria-valuetext={calendar(active.time) + " " + clock(active.time)}
            onChange={(e) => jump(+e.target.value)}
          />
          <strong>
            {calendar(active.time)} · {clock(active.time)} CAT
          </strong>
        </div>
      </section>
      <div className="rx-columns rx-history">
        <section className="panel rx-events">
          <div className="rx-head">
            <h2>Event log</h2>
            <span>
              {idx + 1} of {groups.length} timestamps
            </span>
          </div>
          <div className="rx-log">
            {groups.map((group, n) => {
              const Icon = icons[group.events[0].kind];
              return (
                <button
                  key={group.time}
                  ref={idx === n ? selectedRow : undefined}
                  onClick={() => jump(n)}
                  aria-current={idx === n ? "step" : undefined}
                  className={"rx-event" + (n > idx ? " rx-future" : "")}
                >
                  <time>
                    <b>{clock(group.time)}</b>
                    {calendar(group.time).slice(0, 6)}
                  </time>
                  <span className="rx-disc">
                    <Icon size={16} />
                  </span>
                  <span>
                    {group.events.map((e) => (
                      <span key={e.kind + e.id} className="rx-record">
                        <span>
                          <code>{e.id}</code> {e.label}
                        </span>
                        <small>
                          {basis === "occurred" ? "Captured" : "Occurred"}{" "}
                          {calendar(e.occurred) !== calendar(e.captured)
                            ? calendar(
                                basis === "occurred" ? e.captured : e.occurred,
                              )
                            : ""}{" "}
                          {clock(
                            basis === "occurred" ? e.captured : e.occurred,
                          )}{" "}
                          · Rev {e.revision}
                        </small>
                      </span>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
        <section className="panel">
          <div className="rx-head">
            <h2>{replaying ? "Replay state" : "Current state"}</h2>
            <code>{c.rootLotId}</code>
          </div>
          <div className="rx-body">
            <div className="rx-unit">
              <strong>{num(total)}</strong> tracked units
            </div>
            <div className="rx-bar">
              {total > 0 && (
                <>
                  <i
                    style={{ width: (100 * a.trace.directUnits) / total + "%" }}
                  />
                  <i
                    style={{
                      width: (100 * a.trace.indirectUnits) / total + "%",
                    }}
                  />
                </>
              )}
            </div>
            <div className="rx-legend">
              <span>{num(a.trace.directUnits)} direct</span>
              <span>{num(a.trace.indirectUnits)} under review</span>
            </div>
          </div>
          {summary.map(([label, value, page]) => (
            <button key={label} className="rx-row" onClick={() => go(page)}>
              {label}
              <b>{value}</b>
              <ChevronRight size={14} />
            </button>
          ))}
          <div className="rx-head">
            <h2>Open findings</h2>
            <span>{openItems.length}</span>
          </div>
          {openItems.map((f) => (
            <button
              key={f.id}
              className="rx-row"
              onClick={() => (open ? open("finding", f.id) : go("evidence"))}
            >
              <CircleHelp size={15} />
              {f.title}
              <ChevronRight size={14} />
            </button>
          ))}
          {!openItems.length && (
            <div className="rx-body">No open findings in this snapshot.</div>
          )}
          {replaying && (
            <p className="rx-note">
              Historical Jira status is unavailable. Replay is read-only.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

type Model = ReturnType<typeof simulate>;
const usd = (value: number) =>
  value.toLocaleString("en-US", { style: "currency", currency: "USD" });
function intervention(c: Case): Assumptions {
  const first = c.runs
    .filter((r) =>
      c.inputs.some((i) => i.runId === r.runId && i.lotId === c.rootLotId),
    )
    .sort((a, b) => Date.parse(a.end) - Date.parse(b.end))[0];
  const hold = first
    ? new Date(Date.parse(first.end) + 90 * 60_000).toISOString()
    : null;
  return { ...assumptions(), detectionAt: hold, interruptionAt: hold };
}

function Comparison({ base, model }: { base: Model; model: Model }) {
  const peak = Math.max(1, base.units, model.units);
  const rows = [
    ["Direct links", base.direct, model.direct],
    ["Under review", base.indirect, model.indirect],
    ["Tracked units", base.units, model.units],
    ["Dispatched", base.unitsShipped, model.unitsShipped],
    ["Undispatched", base.held, model.held],
    ["Outstanding", base.outstanding, model.outstanding],
    ["Destinations", base.destinations.length, model.destinations.length],
    ["Investigation actions", base.actions.length, model.actions.length],
  ] as const;
  return (
    <div className="rx-results">
      <section className="panel">
        <div className="rx-head">
          <h2>Impact comparison</h2>
          <span>Hypothetical · not recorded evidence</span>
        </div>
        <div className="rx-bars">
          {[base, model].map((x, n) => (
            <div key={n}>
              <span>{n ? "Scenario" : "Baseline"}</span>
              <div className="rx-bar">
                <i style={{ width: (x.direct / peak) * 100 + "%" }} />
                <i style={{ width: (x.indirect / peak) * 100 + "%" }} />
              </div>
              <b>{num(x.units)}</b>
            </div>
          ))}
          <div className="rx-legend">
            <span>Direct links</span>
            <span>Under review</span>
          </div>
        </div>
        <div className="rx-table">
          <table>
            <thead>
              <tr>
                <th>Measure</th>
                <th>Baseline</th>
                <th>Scenario</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, old, value]) => {
                const fmt = num;
                return (
                  <tr key={name}>
                    <td>{name}</td>
                    <td>{fmt(old)}</td>
                    <td>{fmt(value)}</td>
                    <td>
                      {old === value
                        ? "—"
                        : (value > old ? "+" : "") + fmt(value - old)}
                    </td>
                  </tr>
                );
              })}
              <tr>
                <td>Material gap</td>
                <td>{kg(base.gapG)}</td>
                <td>{kg(model.gapG)}</td>
                <td>
                  {model.gapG === base.gapG
                    ? "—"
                    : model.gapG === null || base.gapG === null
                      ? "Unknown"
                      : kg(model.gapG - base.gapG)}
                </td>
              </tr>
              {model.retainedG > 0 && (
                <tr>
                  <td>Retained in stock</td>
                  <td>{kg(base.retainedG)}</td>
                  <td>{kg(model.retainedG)}</td>
                  <td>+{kg(model.retainedG - base.retainedG)}</td>
                </tr>
              )}
              <tr>
                <td>Estimated exposure · USD</td>
                <td>{base.cost === null ? "Not estimated" : usd(base.cost)}</td>
                <td>{model.cost === null ? "Not estimated" : usd(model.cost)}</td>
                <td>
                  {base.cost === null || model.cost === null
                    ? "—"
                    : base.cost === model.cost
                      ? "—"
                      : (model.cost > base.cost ? "+" : "") + usd(model.cost - base.cost)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="rx-note">
          Scenario values are counterfactual and never change the
          investigation. Material from prevented runs is treated as retained
          stock. Exposure is estimated only when you enter a cost per unit:
          outstanding dispatched units × that cost. Recovery estimates never
          verify receipts.
        </p>
      </section>
      <section className="panel">
        <div className="rx-head">
          <h2>Distribution changes</h2>
          <Truck size={17} />
        </div>
        {Array.from(
          new Set([...base.routes, ...model.routes].map((x) => x.id)),
        ).map((id) => {
          const before = base.routes.find((x) => x.id === id),
            after = model.routes.find((x) => x.id === id);
          return (
            <div key={id} className="rx-route">
              <code>{id}</code>
              <span>{before?.destination ?? after?.destination}</span>
              <span>
                {before?.time ? clock(before.time) : "—"} →{" "}
                {after?.time
                  ? (before?.time &&
                    calendar(after.time) !== calendar(before.time)
                      ? calendar(after.time).slice(0, 6) + " "
                      : "") + clock(after.time)
                  : "Excluded"}
              </span>
              <b>{num(after?.missing ?? 0)} outstanding</b>
            </div>
          );
        })}
        {!model.routes.length && !base.routes.length && (
          <p className="rx-note">No dispatches in either scope.</p>
        )}
        <details className="rx-details">
          <summary>Scenario actions ({model.actions.length})</summary>
          {model.actions.length ? (
            <ul>
              {model.actions.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : (
            <p>No additional investigation actions identified.</p>
          )}
        </details>
      </section>
    </div>
  );
}
function ModelEditor({ c }: { c: Case }) {
  const [p, set] = useState(() => intervention(c));
  const edit = (patch: Partial<Assumptions>) =>
    set((prev) => ({ ...prev, ...patch }));
  const result = useMemo(() => {
    try {
      const base = simulate(c, { ...assumptions(), unitCents: p.unitCents });
      return { base, model: simulate(c, p) };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Check the assumptions.",
      };
    }
  }, [p, c]);
  const entries = c.inputs.filter((i) => i.lotId === c.rootLotId);
  const field = (key: "detectionAt" | "interruptionAt", label: string) => (
    <label>
      {label}
      <input
        type="datetime-local"
        value={p[key] ? localTime(p[key]) : ""}
        onChange={(e) =>
          edit({ [key]: e.target.value ? e.target.value + ":00+02:00" : null })
        }
      />
    </label>
  );
  return (
    <div className="rx">
      <div className="rx-intro">
        <FlaskConical size={18} />
        <span>
          <strong>Isolated simulation</strong> · Changes stay in this view.
          Start with a hold 90 minutes after the first linked run, or reset to
          recorded activity.
        </span>
      </div>
      <div className="rx-columns rx-sim">
        <section className="panel">
          <div className="rx-head">
            <h2>
              <SlidersHorizontal size={16} />
              Assumptions
            </h2>
            <button className="btn" onClick={() => set(assumptions())}>
              <RotateCcw size={14} />
              Reset
            </button>
          </div>
          <div className="rx-fields">
            <div className="rx-group">
              <button className="btn" onClick={() => set(intervention(c))}>
                <Clock3 size={15} />
                Apply 90-minute response
              </button>
              {field("detectionAt", "Incident detection · CAT")}
              {field("interruptionAt", "Production interruption · CAT")}
              <small>
                Detection stops new dispatches. Interruption prevents new runs.
                Blank times apply no hold. Dispatch delays shift receipt times
                by the same interval.
              </small>
              <label>
                Dispatch delay · minutes
                <input
                  type="number"
                  min={0}
                  max={1440}
                  value={Number.isFinite(p.delayMinutes) ? p.delayMinutes : ""}
                  onChange={(e) =>
                    edit({ delayMinutes: e.target.valueAsNumber })
                  }
                />
              </label>
            </div>
            <div className="rx-group">
              <label>
                Cleaning evidence
                <select
                  value={p.cleaning}
                  onChange={(e) =>
                    edit({
                      cleaning: e.target.value as Assumptions["cleaning"],
                    })
                  }
                >
                  <option value="recorded">As recorded</option>
                  <option value="confirmed">
                    Verified in each available gap
                  </option>
                  <option value="unverified">No verified cleaning</option>
                </select>
              </label>
              {!!entries.length && (
                <>
                  <b>{c.rootLotId} consumption · kg</b>
                  <div className="rx-inputs">
                    {entries.map((i) => {
                      const value = p.consumptionG[i.inputId] ?? i.massG;
                      return (
                        <label key={i.inputId}>
                          Run {i.runId}
                          <input
                            type="number"
                            min={0.001}
                            step={0.001}
                            value={Number.isFinite(value) ? value / 1000 : ""}
                            disabled={
                              !!p.interruptionAt &&
                              c.runs.some(
                                (r) =>
                                  r.runId === i.runId &&
                                  Date.parse(r.start) >=
                                    Date.parse(p.interruptionAt!),
                              )
                            }
                            onChange={(e) =>
                              edit({
                                consumptionG: {
                                  ...p.consumptionG,
                                  [i.inputId]: Math.round(
                                    e.target.valueAsNumber * 1000,
                                  ),
                                },
                              })
                            }
                          />
                        </label>
                      );
                    })}
                  </div>
                  <small>
                    Output per run, stock and waste stay fixed. Recount stock
                    after a production change.
                  </small>
                </>
              )}
            </div>
            <div className="rx-group">
              <label>
                <span>
                  Additional recovery <b>{p.additionalRecovery}%</b>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={p.additionalRecovery}
                  onChange={(e) =>
                    edit({ additionalRecovery: +e.target.value })
                  }
                />
              </label>
              <small>
                Applies to outstanding units per shipment, rounded down.
              </small>
              <label>
                Cost per unit · USD{" "}
                <input
                  type="number"
                  step={0.01}
                  min="0"
                  max={1000}
                  placeholder="Optional"
                  value={p.unitCents ? p.unitCents / 100 : ""}
                  onChange={(e) =>
                    edit({
                      unitCents: Number.isFinite(e.target.valueAsNumber)
                        ? Math.round(e.target.valueAsNumber * 100)
                        : 0,
                    })
                  }
                />
              </label>
            </div>
          </div>
        </section>
        {result.model ? (
          <Comparison base={result.base} model={result.model} />
        ) : (
          <div className="panel rx-body" role="alert">
            {result.error}
          </div>
        )}
      </div>
    </div>
  );
}
export function Scenarios({ c }: ViewProps) {
  return (
    <ModelEditor
      key={
        c.id +
        c.revision +
        c.rootLotId +
        (c as Partial<ReplayCase>).replay?.time
      }
      c={c}
    />
  );
}

const topicIcons = {
  brief: BookOpenText,
  path: GitFork,
  equipment: Network,
  evidence: FileCheck2,
  balance: Scale,
  review: ShieldCheck,
  changes: History,
};
const topicKeys = Object.keys(topics) as (keyof typeof topics)[];
const links = {
  brief: "overview",
  path: "trace",
  equipment: "factory",
  evidence: "evidence",
  balance: "mass",
  review: "evidence",
  changes: "timeline",
};
type Topic = keyof typeof topics | "finding";
import { Rovo } from "./Rovo";
function AtlasPanel({
  projectKey,
  live,
  a,
  c,
  go,
  selected,
  select,
  history,
  open,
  service,
}: PageProps) {
  const [topic, choose] = useState<Topic>("brief");
  const [run, setRun] = useState(
    () =>
      c.runs.find((x) => x.runId === selected)?.runId ??
      a.trace.indirect[0] ??
      a.trace.direct[0] ??
      c.runs[0]?.runId ??
      "",
  );
  const [finding, setFinding] = useState(
    () =>
      a.findings.find((f) => f.id === selected)?.id ??
      a.findings.find((f) => !f.resolved)?.id ??
      a.findings[0]?.id ??
      "",
  );
  const [response, setResponse] = useState<{
    id: string;
    answer?: AtlasAnswer;
    error?: string;
  }>();
  const replaying = !!(c as Partial<ReplayCase>).replay;
  const currentFinding = a.findings.find((x) => x.id === finding);
  useEffect(() => {
    if (topic !== "finding" || !currentFinding || replaying) return;
    let active = true;
    setResponse(undefined);
    service
      .explain(c, finding)
      .then((answer) => {
        if (answer.revision !== c.revision)
          throw new Error("A newer revision is available.");
        if (active) setResponse({ id: finding, answer });
      })
      .catch((err) => {
        if (active)
          setResponse({
            id: finding,
            error:
              err instanceof Error ? err.message : "Explanation unavailable.",
          });
      });
    return () => {
      active = false;
    };
  }, [service, c, topic, finding, replaying]);
  const prior = !replaying
    ? history?.find((x) => x.revision === c.revision - 1)
    : undefined;
  const result: { answer?: AtlasAnswer; error?: string } | undefined =
    topic === "finding" && !replaying
      ? response?.id === finding
        ? response
        : undefined
      : {
          answer: explain(
            c,
            topic === "path"
              ? "path/" + run
              : topic === "finding"
                ? finding
                : topic,
            prior,
          ),
        };
  const answer = result?.answer;
  const target = topic === "finding" ? "evidence" : links[topic];
  // Ask the investigation's own question, phrased from calculated values.
  const gap = a.mass.gapG;
  const ask = (id: keyof typeof topics) =>
    id === "path"
      ? a.trace.indirect.includes(run)
        ? "Why is Run " + run + " under review?"
        : "Why is Run " + run + " in scope?"
      : id === "balance"
        ? gap && gap > 0
          ? "Where did the missing " + (gap / 1000).toLocaleString("en-GB") + " kg go?"
          : "How does the material balance close?"
        : id === "evidence"
          ? a.recovery.missing
            ? "Why are " +
              a.recovery.missing.toLocaleString("en-GB") +
              (a.recovery.missing === 1 ? " bottle" : " bottles") +
              " still outstanding?"
            : "What evidence is missing?"
          : id === "review"
            ? a.eligible
              ? "Can review proceed?"
              : "Why is review blocked?"
            : id === "changes"
              ? "What changed between revisions?"
              : id === "brief"
                ? "Generate an executive briefing"
                : topics[id];
  const duplicate = a.findings.find((f) => f.rule === "duplicate" && !f.resolved);
  const property =
    topic === "finding"
      ? duplicate && finding === duplicate.id
        ? "Which receipt was duplicated?"
        : "Finding detail"
      : ask(topic);
  return (
    <div className="rx">
      <div className="rx-intro">
        <ShieldCheck size={18} />
        <span>
          <strong>Read-only · Deterministic explanations</strong> · Based on
          accessible records. No AI-generated answers in this panel.
        </span>
      </div>
      {import.meta.env.MODE === "forge" && live === c && (
        <Rovo
          project={projectKey}
          id={c.id}
          questions={[
            ask("review"),
            ...(duplicate ? ["Which receipt was duplicated?"] : []),
            ask("evidence"),
            ask("brief"),
          ]}
        />
      )}
      <div className="rx-columns rx-atlas">
        <section className="panel">
          <div className="rx-head">
            <h2>Investigation questions</h2>
          </div>
          <div className="rx-topics">
            {topicKeys.map((id) => {
              const Icon = topicIcons[id];
              return (
                <button
                  key={id}
                  aria-pressed={topic === id}
                  onClick={() => choose(id)}
                >
                  <Icon size={16} />
                  {ask(id)}
                </button>
              );
            })}
            {duplicate && (
              <button
                aria-pressed={topic === "finding" && finding === duplicate.id}
                onClick={() => {
                  setFinding(duplicate.id);
                  choose("finding");
                }}
              >
                <Copy size={16} />
                Which receipt was duplicated?
              </button>
            )}
            {!!a.findings.length && (
              <button
                aria-pressed={topic === "finding"}
                onClick={() => choose("finding")}
              >
                <ListChecks size={16} />
                Explain a finding
              </button>
            )}
          </div>
        </section>
        <section className="panel">
          <div className="rx-head">
            <h2>{property}</h2>
            <code>
              {c.id} · Rev {c.revision}
            </code>
          </div>
          <div className="rx-answer">
            {topic === "path" && (
              <label>
                Production run
                <select value={run} onChange={(e) => setRun(e.target.value)}>
                  {c.runs.map((r) => (
                    <option key={r.runId} value={r.runId}>
                      Run {r.runId} · {r.product ?? r.outputLot}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {topic === "finding" && (
              <label>
                Finding
                <select
                  value={finding}
                  onChange={(e) => setFinding(e.target.value)}
                >
                  {a.findings.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.title} · {f.subjectId}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {result?.error && <p role="alert">{result.error}</p>}
            {!result && <p role="status">Retrieving finding…</p>}
            {answer && (
              <>
                <div className="rx-copy">{answer.text}</div>
                {answer.questions.length > 0 && (
                  <div className="rx-next">
                    <h3>
                      <CircleCheck size={16} />
                      Follow-up
                    </h3>
                    <ul>
                      {answer.questions.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {answer.sources.length > 0 && (
                  <div className="rx-sources">
                    <h3>Sources · {answer.sources.length}</h3>
                    <div>
                      {answer.sources.map((id) =>
                        id === c.id || !open ? (
                          <code key={id}>{id}</code>
                        ) : (
                          <button key={id} onClick={() => open("source", id)}>
                            <code>{id}</code>
                            <ArrowUpRight size={13} />
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
            <button
              className="btn"
              onClick={() => {
                if (topic === "path") select(run);
                go(target);
              }}
            >
              Open{" "}
              {
                (
                  {
                    trace: "traceability",
                    overview: "investigation",
                    factory: "factory",
                    evidence: "evidence",
                    mass: "material ledger",
                    timeline: "timeline",
                  } as Record<string, string>
                )[target]
              }
              <ArrowUpRight size={15} />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
export function Atlas(props: PageProps) {
  return (
    <AtlasPanel
      key={
        props.c.id +
        props.c.revision +
        (props.c as Partial<ReplayCase>).replay?.time
      }
      {...props}
    />
  );
}
