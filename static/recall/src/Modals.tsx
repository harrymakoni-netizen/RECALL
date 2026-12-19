import { ForgeTaskForm } from "./Admin";
import { useEffect, useState, type ReactNode } from "react";
import {
  Check,
  ChevronRight,
  CircleCheck,
  CircleAlert,
  FileJson,
  Upload,
  ArrowRight,
  ShieldCheck,
  Database,
} from "lucide-react";
import {
  late,
  receipts,
  resolution,
  correction,
  cleaning,
  base,
  parseImport,
} from "@/core/import";
import { analyze } from "@/core/analysis";
import type { Case, TaskMetadata, ImportFile } from "@/contracts";
import {
  type Props,
  type Popup,
  local,
  time,
  Dialog,
  Info,
  Mark,
  kg,
  num,
} from "./common";
import { sorted } from "./Views";
const packs = [
  [late, "Late production record", "Run D · 80 kg · Shipment S4 to Gweru"],
  [receipts, "Recovery receipts", "S1–S3 and a duplicate R1 claim for S4"],
  [
    resolution,
    "Reviewed evidence",
    "Distinct S4 receipt, duplicate rejection, scope and inventory decisions",
  ],
  [
    cleaning,
    "Tank 1 cleaning",
    "Alternative sample · Verified boundary from 09:02 to 09:12",
  ],
  [correction, "Consumption correction", "Change Run D consumption to 90 kg"],
] as const;
function Importer(p: Props & { receipt: boolean }) {
  const { c, a, run, busy, actor, receipt } = p;
  const [draft, setDraft] = useState(""),
    [err, error] = useState(""),
    [pending, wait] = useState(false);
  const [preview, show] = useState<{ file: ImportFile; next: Case }>();
  const [custom, edit] = useState(
    !c.imports[base.importId] || actor.role === "investigator",
  );
  async function check(file: ImportFile) {
    wait(true);
    error("");
    try {
      const next = await p.preview(file);
      show({ next, file });
    } catch (e) {
      error(e instanceof Error ? e.message : "Invalid file");
    } finally {
      wait(false);
    }
  }
  function parse() {
    try {
      if (new TextEncoder().encode(draft).length > 100000)
        throw new Error("Maximum upload size is 100 KB.");
      void check(parseImport(JSON.parse(draft)));
    } catch (e) {
      error(e instanceof Error ? e.message : "Invalid JSON");
    }
  }
  if (preview) {
    const { file, next } = preview,
      after = analyze(next),
      newFs = sorted(after.findings).filter(
        (f) => !a.findings.some((item) => item.id === f.id && !item.resolved),
      );
    return (
      <>
        <h3>Preview · {file.importId}</h3>
        <p>
          Revision {c.revision} → {next.revision} ·{" "}
          {file.correction ? "Correction" : "Import"}
        </p>
        <div className="facts">
          {[
            ["Production runs", c.runs.length, next.runs.length],
            ["Material gap", kg(a.mass.gapG), kg(after.mass.gapG)],
            [
              "Direct bottles",
              num(a.trace.directUnits),
              num(after.trace.directUnits),
            ],
            [
              "Under review",
              num(a.trace.indirectUnits),
              num(after.trace.indirectUnits),
            ],
            [
              "Verified bottles",
              num(a.recovery.verified),
              num(after.recovery.verified),
            ],
            [
              "Outstanding bottles",
              num(a.recovery.missing),
              num(after.recovery.missing),
            ],
            [
              "Open findings",
              sorted(a.findings).length,
              sorted(after.findings).length,
            ],
          ].map(([name, before, value]) => (
            <div key={name}>
              <span>{name}</span>
              {before}
              <ArrowRight size={15} />
              <b>{value}</b>
            </div>
          ))}
        </div>
        {newFs.length > 0 && (
          <Info>New findings · {newFs.map((f) => f.title).join(", ")}</Info>
        )}
        <details>
          <summary>Inspect source records</summary>
          <pre>{JSON.stringify(file, null, 2)}</pre>
        </details>
        <p>
          {c.revision === next.revision
            ? "Identical import already recorded."
            : "This creates a new revision and invalidates any pending sign-off. No Jira issues will be created."}
        </p>
        <div className="actions">
          <button className="btn" onClick={() => show(undefined)}>
            Back
          </button>
          <button
            className="btn primary"
            disabled={busy || !p.editable || c.revision === next.revision}
            onClick={() =>
              run(
                { type: "import", file },
                "Imported " + file.importId + " · Revision " + next.revision,
              )
            }
          >
            Confirm import
          </button>
        </div>
      </>
    );
  }
  return (
    <>
      {receipt ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const token = crypto.randomUUID().slice(0, 8),
              id = "R-" + token,
              evidenceId = "E-" + token;
            void check({
              schema: 1,
              plantId: c.plantId,
              importId: "CLAIM-" + token,
              receipts: [
                {
                  id,
                  shipmentId: String(data.get("shipment")),
                  issuerId: String(data.get("issuer")),
                  reference: String(data.get("ref")),
                  units: Number(data.get("units")),
                  evidenceId,
                },
              ],
              evidence: [
                {
                  id: evidenceId,
                  sourceId: id,
                  state: "pending",
                  reason: "Receipt awaiting independent verification",
                  submittedBy: actor.id,
                },
              ],
            });
          }}
        >
          <label>
            Shipment
            <select name="shipment">
              {a.recovery.rows.map(({ shipment: s }) => (
                <option key={s.shipmentId} value={s.shipmentId}>
                  {s.shipmentId} · {s.destinationId}
                </option>
              ))}
            </select>
          </label>
          <label>
            Issuer
            <input required name="issuer" placeholder="LOG-01" />
          </label>
          <label>
            Receipt reference
            <input required name="ref" />
          </label>
          <label>
            Bottles
            <input required name="units" type="number" min={1} step={1} />
          </label>
          <Info>
            Only independently accepted claims receive credit. Reused references
            will be checked across shipments.
          </Info>
          <button disabled={pending} className="btn primary">
            Preview receipt
          </button>
        </form>
      ) : (
        <>
          {c.imports[base.importId] && actor.role === "coordinator" && (
            <div className="tabs">
              <button
                aria-pressed={!custom}
                onClick={() => {
                  edit(false);
                  error("");
                }}
              >
                Sample records
              </button>
              <button
                aria-pressed={custom}
                onClick={() => {
                  edit(true);
                  error("");
                }}
              >
                Upload or edit JSON
              </button>
            </div>
          )}
          {custom ? (
            <>
              <label>
                Version 1 JSON · 100 KB maximum
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setDraft("");
                      if (f.size > 100000)
                        return error("Maximum upload size is 100 KB.");
                      setDraft(await f.text());
                      error("");
                    }
                  }}
                />
              </label>
              <label>
                Record editor
                <textarea
                  rows={10}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={
                    '{"schema":1,"plantId":"01","importId":"NEW-01", …}'
                  }
                />
              </label>
              <div className="actions">
                <button
                  className="btn"
                  onClick={() =>
                    setDraft(
                      JSON.stringify(
                        c.imports[late.importId] ? correction : late,
                        null,
                        2,
                      ),
                    )
                  }
                >
                  Insert example
                </button>
                <button
                  disabled={pending || !draft.trim()}
                  className="btn primary"
                  onClick={parse}
                >
                  Preview JSON
                </button>
              </div>
              <p>
                Use a new import ID and correction: true to replace records.
                Submit pending evidence as {actor.id}.
              </p>
            </>
          ) : (
            <>
              <p>
                Choose a synthetic file to preview changes to {c.id}. Load the
                first three in order for the guided exercise.
              </p>
              {packs.map(([file, label, hint], i) => {
                const loaded = !!c.imports[file.importId],
                  blocked =
                    ((i === 1 || i === 4) && !c.imports[late.importId]) ||
                    (i === 2 && !c.imports[receipts.importId]);
                return (
                  <button
                    className="line pick"
                    key={label}
                    disabled={blocked || loaded || pending}
                    onClick={() => check(file)}
                  >
                    {loaded ? <Check /> : <FileJson />}
                    <span>
                      {label}
                      <small>
                        {loaded ? "Imported · " : ""}
                        {hint}
                      </small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                );
              })}
            </>
          )}
        </>
      )}
      {err && (
        <div className="notice bad" role="alert">
          {err}
        </div>
      )}
    </>
  );
}
function TaskForm(p: Props) {
  if (!local) return <ForgeTaskForm {...p} />;
  return <LocalTaskForm {...p} />;
}
function LocalTaskForm(p: Props) {
  const { c, a, run, focusId, busy } = p;
  const f = a.findings.find((f) => f.id === focusId),
    existing = c.tasks.find((t) => t.findingId === focusId);
  const [summary, set] = useState(f?.action ?? ""),
    [meta, show] = useState<TaskMetadata>(),
    [err, error] = useState("");
  useEffect(() => {
    if (!existing)
      p.service
        .taskMetadata?.(c)
        .then(show)
        .catch((e) => error(e.message));
  }, []);
  if (existing)
    return (
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          run({ type: "relink", findingId: focusId, key: summary.trim() });
        }}
      >
        <Info>
          Search Jira for [RECALL {c.id} {focusId}] before attempting another
          write. Link the issue that already exists.
        </Info>
        <label>
          Issue key
          <input
            required
            onChange={(e) => set(e.target.value)}
            placeholder="PROJECT-123"
          />
        </label>
        <button
          disabled={
            (!p.editable &&
              !(
                existing.sync === "missing" &&
                p.c === p.live &&
                p.live.stale
              )) ||
            p.actor.role !== "coordinator" ||
            busy
          }
          className="btn primary"
        >
          Confirm link
        </button>
      </form>
    );
  return f ? (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = Object.fromEntries(
          Array.from(new FormData(e.currentTarget), ([k, v]) => [k, String(v)]),
        );
        run(
          {
            type: "task",
            findingId: f.id,
            operationId: crypto.randomUUID(),
            summary,
            fields,
          },
          local ? "Sample task created" : "Jira issue linked",
        );
      }}
    >
      <Info>
        {local
          ? "Local simulation · No Jira issue will be created."
          : "This will create an issue in Jira as the current user."}
      </Info>
      <b>
        {meta?.projectKey || c.projectId} /{" "}
        {meta?.issueTypeName || (local ? "Sample task" : "Loading issue type…")}
      </b>
      <label>
        Summary
        <input
          required
          maxLength={150}
          value={summary}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <code>
        [RECALL {c.id} {f.id}]
      </code>
      <p>
        {f.explanation}
        <br />
        Sources · {f.sources.join(", ")}
      </p>
      {meta?.fields.map((field) => (
        <label key={field.id}>
          {field.name}
          {field.options ? (
            <select name={field.id} required>
              {field.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.value}
                </option>
              ))}
            </select>
          ) : (
            <input name={field.id} required />
          )}
        </label>
      ))}
      {err && <div className="notice bad">{err}</div>}
      <button
        className="btn primary"
        disabled={!p.editable || busy || (!local && !meta)}
      >
        {local ? "Create sample task" : "Confirm Jira creation"}
      </button>
    </form>
  ) : null;
}
function Source(p: Props) {
  const { c, focusId: id } = p;
  const direct = [
    ...c.lots,
    ...c.inputs,
    ...c.runs,
    ...c.shipments,
    ...c.evidence,
    ...c.cleanings,
    ...c.dispositions,
    ...c.receipts,
    ...c.tasks,
  ].filter(
    (r) =>
      ("id" in r
        ? r.id
        : "inputId" in r
          ? r.inputId
          : "runId" in r
            ? r.runId
            : "lotId" in r
              ? r.lotId
              : "shipmentId" in r
                ? r.shipmentId
                : r.key) === id ||
      ("source" in r && r.source === id),
  );
  const related = [
    ...c.runs,
    ...c.lots,
    ...c.cleanings,
    ...c.shipments,
    ...c.receipts,
    ...c.evidence,
    ...c.inputs,
    ...c.dispositions,
  ].filter((r) => !direct.includes(r) && Object.values(r).includes(id));
  return (
    <>
      <h3>{id}</h3>
      {[...direct, ...related].map((record, i) => (
        <details key={i} open={i === 0}>
          <summary>
            {i < direct.length ? "Source" : "Related"} ·{" "}
            {Object.values(record)[0]}
          </summary>
          <div className="facts">
            {Object.entries(record).map(([k, v]) => (
              <div key={k}>
                <span>{k}</span>
                <b>{String(v)}</b>
              </div>
            ))}
          </div>
        </details>
      ))}
      {!direct.length && !related.length && (
        <Info>No matching source in this revision.</Info>
      )}
      <button
        className="btn"
        onClick={() => {
          p.select(id);
          p.go("trace");
        }}
      >
        Open in graph
        <ArrowRight />
      </button>
    </>
  );
}
const titles = {
  import: "Import records",
  receipt: "Submit receipt",
  task: "Preview follow-up",
  review: "Review checklist",
  help: "Exercise guide",
  role: "Workspace access",
  source: "Source records",
  finding: "Finding details",
  sample: "Load sample factory",
  verify: "Review evidence",
  lot: "Select source lot",
  sync: "Refresh",
};
export default function Modals(p: Props & { popup: Popup; error: string }) {
  const {
    popup,
    close,
    c,
    a,
    actor,
    open,
    run,
    editable,
    busy,
    focusId: id,
    go,
  } = p;
  const [reason, set] = useState("");
  const f = a.findings.find((f) => f.id === id),
    task = c.tasks.find((t) => t.findingId === id),
    ev = c.evidence.find((e) => e.id === id);
  let content: ReactNode;
  switch (popup) {
    case "import":
    case "receipt":
      content = <Importer {...p} receipt={popup === "receipt"} />;
      break;
    case "source":
      content = <Source {...p} />;
      break;
    case "task":
      content = <TaskForm {...p} />;
      break;
    case "review":
      content = (
        <>
          <Info>
            {c.phase === "Exercise closed"
              ? "Exercise signed"
              : c.phase === "In review"
                ? "Awaiting independent sign-off"
                : a.eligible
                  ? "Eligible for independent human review"
                  : "Requires review · Resolve outstanding checks first"}
          </Info>
          {a.checks.map((check) => (
            <div className="line" key={check.label}>
              {check.ok ? (
                <CircleCheck className="okText" />
              ) : (
                <CircleAlert className="amberText" />
              )}
              <span>
                {check.label}
                <small>{check.detail}</small>
              </span>
            </div>
          ))}
          <p>
            Applies to {c.id} · Revision {c.revision}. This exercise cannot
            certify product safety or authorize release.
          </p>
          {c.phase === "In review"
            ? actor.role === "reviewer" && (
                <>
                  <label>
                    Independent assessment
                    <textarea
                      required
                      value={reason}
                      onChange={(e) => set(e.target.value)}
                    />
                  </label>
                  <button
                    className="btn primary"
                    disabled={
                      !editable ||
                      !a.eligible ||
                      busy ||
                      !reason.trim() ||
                      c.decisions.at(-1)?.actor === actor.id
                    }
                    onClick={() => run({ type: "sign", reason })}
                  >
                    Sign exercise
                  </button>
                </>
              )
            : c.phase !== "Exercise closed" && (
                <button
                  className="btn primary"
                  disabled={
                    !a.eligible ||
                    busy ||
                    !editable ||
                    actor.role === "investigator"
                  }
                  onClick={() =>
                    run(
                      { type: "requestReview" },
                      "Submitted for independent review",
                    )
                  }
                >
                  <ShieldCheck />
                  Request human review
                </button>
              )}
        </>
      );
      break;
    case "verify":
      content = ev && (
        <>
          <p>
            {ev.id} · {ev.sourceId} · {ev.submittedBy}
          </p>
          <button
            className="textBtn"
            onClick={() => open("source", ev.sourceId)}
          >
            Inspect submission
          </button>
          <label>
            Decision reason
            <textarea value={reason} onChange={(e) => set(e.target.value)} />
          </label>
          <div className="actions">
            {ev.state !== "pending" && (
              <button
                className="btn"
                disabled={!editable || busy || actor.role !== "reviewer" || !reason.trim()}
                onClick={() =>
                  run({ type: "revokeEvidence", evidenceId: id, reason })
                }
              >
                Revoke {ev.state} decision
              </button>
            )}
            {ev.state === "pending" && (["accepted", "rejected"] as const).map((verdict) => (
              <button
                key={verdict}
                className="btn"
                disabled={
                  !editable ||
                  busy ||
                  ev.submittedBy === actor.id ||
                  !reason.trim()
                }
                onClick={() =>
                  run({
                    type: "reviewEvidence",
                    evidenceId: id,
                    verdict,
                    reason,
                  })
                }
              >
                {verdict === "accepted" ? "Accept" : "Reject"}
              </button>
            ))}
          </div>
        </>
      );
      break;
    case "finding":
      content = f && (
        <>
          <h2>
            <Mark f={f} />
            {f.title}
          </h2>
          <p>{f.explanation}</p>
          <Info>{f.action}</Info>
          <div className="facts">
            {[
              ["Classification", f.uncertainty],
              ["Owner", f.owner],
              ["Due", time(f.due, true) + " CAT"],
              ["Rule", f.id],
              ["Path", f.path.join(" → ")],
              [
                "Source times",
                f.timestamps.map((s) => time(s, true)).join(", ") + " CAT",
              ],
            ].map(([k, v]) => (
              <div key={k}>
                <span>{k}</span>
                <b>{v}</b>
              </div>
            ))}
          </div>
          <h3>Source records</h3>
          <div className="actions">
            {f.sources.map((s) => (
              <button key={s} className="btn" onClick={() => open("source", s)}>
                {s}
              </button>
            ))}
          </div>
          <div className="actions">
            <button
              className="btn"
              onClick={() => {
                p.select(f.subjectId);
                go(
                  ["mass", "stock", "waste"].includes(f.rule)
                    ? "mass"
                    : "trace",
                );
              }}
            >
              Investigate
              <ArrowRight />
            </button>
            {task || f.rule === "task" ? (
              <button className="btn" onClick={() => go("tasks")}>
                View {task?.key || "tasks"}
              </button>
            ) : (
              !f.resolved &&
              actor.role === "coordinator" && (
                <button
                  className="btn primary"
                  disabled={!editable}
                  onClick={() => open("task", id)}
                >
                  Preview follow-up
                </button>
              )
            )}
          </div>
        </>
      );
      break;
    case "lot":
      content = (
        <>
          <Info>
            Changing the investigation scope creates a revision and resets
            pending review.
          </Info>
          {c.lots.map((l) => (
            <button
              className="line pick"
              key={l.lotId}
              disabled={busy || c.rootLotId === l.lotId}
              onClick={() => run({ type: "root", lotId: l.lotId })}
            >
              <span>
                {l.lotId}
                <small>
                  {l.supplierId} · {kg(l.receivedG)}
                </small>
              </span>
              {c.rootLotId === l.lotId ? <Check /> : <ChevronRight />}
            </button>
          ))}
        </>
      );
      break;
    case "role":
      content = (
        <>
          <h2>
            {actor.role} · {actor.projectId}
          </h2>
          <p>
            {local
              ? "Local simulation. Cases are stored in this browser. Jira and Rovo are not connected."
              : "Forge workspace. Access is limited by project permissions and your configured role."}
          </p>
          <Info>
            Only a separate quality reviewer can verify a submission. Bundled
            decisions are synthetic examples. ATLAS provides deterministic
            explanations.
          </Info>
        </>
      );
      break;
    case "sample":
      content = (
        <>
          <p>
            Select a new synthetic case. This preserves every prior revision and
            linked issue.
          </p>
          {[
            "Sugar lot investigation",
            "Syrup cleaning verification",
            "Concentrate recovery audit",
          ].map((s, i) => (
            <button
              className="line pick"
              key={s}
              disabled={busy}
              onClick={() => p.create(i)}
            >
              <Database />
              <span>{s}</span>
              <ChevronRight />
            </button>
          ))}
        </>
      );
      break;
    case "help":
      content = (
        <>
          <h2>The missing 80 kilograms</h2>
          <p>Start with the sugar lot investigation. All data is synthetic.</p>
          <ol>
            {[
              "Inspect the gap in Material Balance. Import the late production record.",
              "Follow Run B in the graph. Check the Tank 1 interval.",
              "Import recovery receipts. Compare completed tasks with the outstanding bottles in Distribution.",
              "Import reviewed evidence. Inspect the checklist and request independent review.",
              "Import a consumption correction to test whether review remains valid.",
            ].map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <button
            className="btn primary"
            disabled={!editable}
            onClick={() => open("import")}
          >
            <Upload />
            Import records
          </button>
        </>
      );
      break;
  }
  return (
    <Dialog title={titles[popup]} close={close}>
      <div className="modalBody">
        {content}
        {p.error && (
          <div className="notice bad" role="alert">
            {p.error}
          </div>
        )}
      </div>
    </Dialog>
  );
}
