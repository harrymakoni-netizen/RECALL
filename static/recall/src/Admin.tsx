// Forge-only onboarding, project access and Jira follow-up surfaces. The
// local build never renders these. All authority is enforced server-side;
// these screens only present the resolver's decisions.
import { useEffect, useState } from "react";
import {
  Check,
  CircleHelp,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";
import type {
  ConfigChange,
  FollowUpPreview,
  Role,
  Service,
  SetupState,
  UserRef,
  Workspace,
} from "@/contracts";
import { Empty, Info, time, type Props } from "./common";
import "./admin.css";

const roles: Role[] = ["coordinator", "investigator", "reviewer", "observer"];
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Unable to complete operation.";

function Checks({ setup }: { setup: SetupState }) {
  return (
    <div className="checks">
      {setup.checks.map((c) => (
        <div className="line" key={c.label}>
          <span className={"mark " + (c.ok ? "good" : "warn")}>
            {c.ok ? <Check size={17} /> : <CircleHelp size={17} />}
          </span>
          <span>
            {c.label}
            <small>{c.detail}</small>
          </span>
        </div>
      ))}
    </div>
  );
}

/** First-open experience for an uninitialised project or a user without a role. */
export function Onboarding({
  ws,
  service,
  reload,
}: {
  ws: Workspace;
  service: Service;
  reload: () => void;
}) {
  const [setup, setSetup] = useState<SetupState | undefined>(ws.setup);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    service.setup?.().then(setSetup).catch((e) => setError(message(e)));
  }, []);
  if (!setup) return null;
  const admin = setup.user.canAdminister;
  async function initialise() {
    setBusy(true);
    setError("");
    try {
      await service.initialise!();
      reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="onboard">
      <section className="panel pad">
        <div className="row">
          <img src="./icon.svg" width={36} alt="" />
          <div>
            <h1>RECALL · {setup.project.key}</h1>
            <p className="muted">
              Industrial risk intelligence and evidence-based recall exercises
              for this Jira project. Synthetic data only.
            </p>
          </div>
        </div>
        {setup.status === "uninitialised" ? (
          admin ? (
            <>
              <p>
                Initialise RECALL for <b>{setup.project.key}</b>. You become
                its first coordinator. Everyone who can browse the project gets
                read-only access, which you can change in Settings. Jira issue
                creation stays off until you enable it.
              </p>
              <div className="actions">
                <button className="btn primary" disabled={busy} onClick={initialise}>
                  <ShieldCheck />
                  Initialise RECALL for {setup.project.key}
                </button>
              </div>
            </>
          ) : (
            <Info>
              RECALL has not been set up for this project yet. Ask a Jira
              project administrator for {setup.project.key} to open RECALL and
              initialise it.
            </Info>
          )
        ) : (
          <Info>
            You do not have a RECALL role in {setup.project.key}. Ask a project
            administrator to grant one in RECALL Settings.
          </Info>
        )}
        {error && (
          <div className="notice bad" role="alert">
            {error}
          </div>
        )}
      </section>
      <section className="panel">
        <header className="panelHead">
          <h2>Installation check</h2>
          <button className="btn" onClick={reload}>
            <RefreshCw />
            Recheck
          </button>
        </header>
        <Checks setup={setup} />
      </section>
    </div>
  );
}

/** Project access and Jira settings in Settings & Data (Forge only). */
export function ProjectAccess({ service }: { service: Service }) {
  const [setup, setSetup] = useState<SetupState>();
  const [draft, setDraft] = useState<ConfigChange>();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<UserRef[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  async function refresh() {
    try {
      const s = await service.setup!();
      setSetup(s);
      setNames(s.names ?? {});
      setDraft(s.config && { version: s.config.version, members: {}, defaultRole: s.config.defaultRole, jira: { ...s.config.jira } });
    } catch (e) {
      setError(message(e));
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  if (!setup) return error ? <div className="notice bad">{error}</div> : null;
  const config = setup.config;
  const admin = setup.user.canAdminister && !!config && !!draft;
  const members = { ...(config?.members ?? {}) } as Record<string, Role | null>;
  for (const [id, r] of Object.entries(draft?.members ?? {})) members[id] = r;
  async function save() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const jira = draft.jira?.writes || draft.jira?.issueTypeId ? draft.jira : { writes: false };
      await service.configure!({ ...draft, jira });
      setSaved("Settings saved");
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function search(e: React.FormEvent) {
    e.preventDefault();
    try {
      setFound(await service.searchUsers!(query));
    } catch (err) {
      setError(message(err));
    }
  }
  const setMember = (id: string, r: Role | null) =>
    setDraft((d) => d && { ...d, members: { ...d.members, [id]: r } });
  return (
    <>
      <section className="panel">
        <header className="panelHead">
          <h2>Project access · {setup.project.key}</h2>
          <span className="pill teal">
            <i />
            {setup.user.role ?? "no role"}
          </span>
        </header>
        <div className="pad stack">
          <p>
            Roles are stored for this Jira project only. Jira permissions are
            checked on every request: a RECALL role never grants access to a
            project or issue that Jira hides.
            {!setup.user.canAdminister &&
              " Only Jira project administrators can change these settings."}
          </p>
          {config && (
            <div className="memberList">
              {Object.entries(members)
                .filter(([, r]) => r !== null)
                .map(([id, r]) => (
                  <div className="line" key={id}>
                    <span>
                      {names[id] ?? id}
                      <small>
                        <code>{id}</code>
                      </small>
                    </span>
                    {admin ? (
                      <>
                        <select
                          aria-label={"Role for " + (names[id] ?? id)}
                          value={r ?? ""}
                          onChange={(e) => setMember(id, e.target.value as Role)}
                        >
                          {roles.map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                        <button className="iconBtn" aria-label={"Remove " + (names[id] ?? id)} onClick={() => setMember(id, null)}>
                          <X size={16} />
                        </button>
                      </>
                    ) : (
                      <b>{r}</b>
                    )}
                  </div>
                ))}
            </div>
          )}
          {admin && (
            <>
              <form className="actions" onSubmit={search}>
                <input
                  aria-label="Find project users"
                  placeholder="Find users who can browse this project"
                  value={query}
                  minLength={1}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button className="btn">Search</button>
              </form>
              {found.map((u) => (
                <div className="line" key={u.accountId}>
                  <span>{u.displayName}</span>
                  <button
                    className="btn"
                    disabled={!!members[u.accountId]}
                    onClick={() => {
                      setNames((n) => ({ ...n, [u.accountId]: u.displayName }));
                      setMember(u.accountId, "investigator");
                    }}
                  >
                    <UserPlus />
                    Add
                  </button>
                </div>
              ))}
              <label className="field">
                Everyone else who can browse {setup.project.key}
                <select
                  value={draft.defaultRole}
                  onChange={(e) => setDraft({ ...draft, defaultRole: e.target.value as "observer" | "none" })}
                >
                  <option value="observer">Read-only observer</option>
                  <option value="none">No access</option>
                </select>
              </label>
              <label className="field">
                Jira issue type for follow-ups
                <select
                  value={draft.jira?.issueTypeId ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, jira: { writes: !!e.target.value && !!draft.jira?.writes, issueTypeId: e.target.value || undefined } })
                  }
                >
                  <option value="">Select an issue type</option>
                  {setup.issueTypes?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={!!draft.jira?.writes}
                  disabled={!draft.jira?.issueTypeId}
                  onChange={(e) => setDraft({ ...draft, jira: { ...draft.jira!, writes: e.target.checked } })}
                />
                Allow coordinators to create Jira follow-up issues (each one is
                previewed and confirmed)
              </label>
              <div className="actions">
                <button className="btn primary" disabled={busy} onClick={save}>
                  Save settings
                </button>
                {saved && <span className="muted">{saved}</span>}
              </div>
            </>
          )}
          {error && (
            <div className="notice bad" role="alert">
              {error}
            </div>
          )}
        </div>
      </section>
      <section className="panel">
        <header className="panelHead">
          <h2>Installation check</h2>
        </header>
        <Checks setup={setup} />
      </section>
      {!!setup.audit?.length && (
        <section className="panel">
          <header className="panelHead">
            <h2>Settings history</h2>
          </header>
          {setup.audit.map((x, i) => (
            <div className="line" key={i}>
              <span>
                {x.action}
                <small>
                  {time(x.time, true)} CAT · {names[x.actor] ?? x.actor} · {x.detail}
                </small>
              </span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

/** Controlled synthetic dataset reset: archive the current case. */
export function ArchiveCase(p: Props) {
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  return (
    <section className="panel pad">
      <h2>Archive this case</h2>
      <p>
        Removes {p.live.id} from the Incident Register. Its revision history is
        retained. Linked Jira issues are never changed or deleted. Type{" "}
        <code>{p.live.id}</code> to confirm.
      </p>
      <form
        className="actions"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await p.service.archiveCase!(p.live, confirm);
            location.reload();
          } catch (err) {
            setError(message(err));
          }
        }}
      >
        <input aria-label="Confirm case ID" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <button className="btn" disabled={confirm !== p.live.id || p.busy || p.actor.role !== "coordinator"}>
          Archive case
        </button>
      </form>
      {error && <div className="notice bad">{error}</div>}
    </section>
  );
}

/** Jira follow-up preview, creation and recovery of uncertain outcomes. */
export function ForgeTaskForm(p: Props) {
  const { c, run, focusId, busy } = p;
  const existing = c.tasks.find((t) => t.findingId === focusId);
  const [preview, setPreview] = useState<FollowUpPreview>();
  const [summary, setSummary] = useState("");
  const [key, setKey] = useState("");
  const [assignee, setAssignee] = useState<UserRef | null>(null);
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<UserRef[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (existing) return;
    p.service
      .previewFollowUp?.(c, focusId)
      .then((x) => {
        setPreview(x);
        setSummary(x.summary);
      })
      .catch((e) => setError(message(e)));
  }, []);
  if (existing)
    return (
      <div className="stack">
        <Info>
          Jira did not confirm this request, or the linked issue is no longer
          visible. Do not resubmit. Reconcile finds the issue RECALL created
          through its correlation property. Release is possible only when Jira
          confirms that no issue exists, two minutes after the request.
        </Info>
        {existing.sync === "unconfirmed" && (
          <div className="actions">
            <button
              className="btn primary"
              disabled={busy || p.actor.role !== "coordinator"}
              onClick={() => run({ type: "reconcile", findingId: focusId }, "Jira issue reconciled")}
            >
              Reconcile with Jira
            </button>
            <button
              className="btn"
              disabled={busy || p.actor.role !== "coordinator"}
              onClick={() => run({ type: "release", findingId: focusId }, "Reservation released")}
            >
              Release reservation
            </button>
          </div>
        )}
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            run({ type: "relink", findingId: focusId, key: key.trim() });
          }}
        >
          <label>
            Link an existing issue by key · must carry [RECALL {c.id} {focusId}]
            <input required value={key} onChange={(e) => setKey(e.target.value)} placeholder="PROJECT-123" />
          </label>
          <button className="btn" disabled={busy || p.actor.role !== "coordinator"}>
            Confirm link
          </button>
        </form>
      </div>
    );
  if (!preview) return error ? <div className="notice bad">{error}</div> : <Empty>Preparing preview…</Empty>;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = Object.fromEntries(
          Array.from(new FormData(e.currentTarget))
            .filter(([k]) => preview.fields.some((f) => f.id === k))
            .map(([k, v]) => [k, String(v)]),
        );
        run(
          {
            type: "task",
            findingId: preview.findingId,
            operationId: preview.operationId,
            summary,
            fields,
            ...(assignee ? { assignee: assignee.accountId } : {}),
          },
          "Jira issue created and linked",
        );
      }}
    >
      <Info>
        Creates one Jira issue as you in {preview.project.key}
        {preview.issueType ? " · " + preview.issueType.name : ""}. Completing it
        does not verify evidence.
      </Info>
      {preview.blocked && <div className="notice bad">{preview.blocked}</div>}
      <label>
        Summary
        <input required maxLength={150} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </label>
      <code>{preview.marker}</code>
      {preview.sections.map((s) => (
        <div key={s.heading} className="previewSection">
          <b>{s.heading}</b>
          <ul>
            {s.lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      ))}
      {preview.fields.map((field) => (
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
      {!preview.blocked && p.service.searchAssignees && (
        <div className="stack">
          <b>Assignee · optional · suggested role {preview.suggestedRole}</b>
          {assignee ? (
            <div className="line">
              <span>{assignee.displayName}</span>
              <button type="button" className="iconBtn" aria-label="Clear assignee" onClick={() => setAssignee(null)}>
                <X size={16} />
              </button>
            </div>
          ) : (
            <div className="actions">
              <input aria-label="Find assignee" placeholder="Find an assignable user" value={query} onChange={(e) => setQuery(e.target.value)} />
              <button
                type="button"
                className="btn"
                disabled={!query.trim()}
                onClick={() => p.service.searchAssignees!(query).then(setPeople).catch((e) => setError(message(e)))}
              >
                Search
              </button>
            </div>
          )}
          {!assignee &&
            people.map((u) => (
              <button type="button" className="line pick" key={u.accountId} onClick={() => setAssignee(u)}>
                <span>{u.displayName}</span>
              </button>
            ))}
        </div>
      )}
      {error && <div className="notice bad">{error}</div>}
      <button className="btn primary" disabled={!p.editable || busy || !!preview.blocked}>
        <ExternalLink />
        Confirm Jira creation
      </button>
    </form>
  );
}
