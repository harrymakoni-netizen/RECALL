import { Download } from "./Download";
import { observeJira } from "./sync";
import { markSeen } from "./Guide";
import React, { useState, useEffect, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Files,
  Factory as Plant,
  Network,
  Scale,
  Truck,
  ShieldCheck,
  History,
  GitFork,
  Settings2,
  ListChecks,
  PanelLeft,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  RefreshCw,
  Upload,
  FlaskConical,
  CalendarDays,
  Layers3,
  Database,
  Box,
  BookOpen,
  ArrowLeft,
  Menu,
  Check,
  X,
  Orbit,
  TriangleAlert,
} from "lucide-react";
import type { Case, Workspace, Service, Command } from "@/contracts";
import { analyze } from "@/core/analysis";
import { local, time, type Popup, type Props } from "./common";
import {
  Overview,
  Mass,
  Distribution,
  Evidence,
  Tasks,
  Register,
  Settings,
  Issue,
} from "./Views";
import Modals from "./Modals";
import Factory from "./Factory";
import Graph from "./Graph";
import { Timeline, Scenarios, Atlas } from "./Extras";
import { Onboarding } from "./Admin";
import "./style.css";

const nav = [
  ["overview", "Command Centre", LayoutDashboard],
  ["register", "Incident Register", Files],
  ["factory", "Factory View", Plant],
  ["trace", "Traceability Graph", Network],
  ["mass", "Material Balance", Scale],
  ["distribution", "Distribution", Truck],
  ["evidence", "Evidence Centre", ShieldCheck],
  ["tasks", "Jira Tasks", ListChecks],
  ["timeline", "Timeline", History],
  ["scenarios", "Scenarios", GitFork],
  ["settings", "Settings & Data", Settings2],
  ["atlas", "ATLAS", Orbit],
] as const;
const pages: Record<string, React.ComponentType<Props>> = {
  overview: Overview,
  register: Register,
  trace: Graph,
  factory: Factory,
  mass: Mass,
  distribution: Distribution,
  evidence: Evidence,
  tasks: Tasks,
  scenarios: Scenarios,
  settings: Settings,
  atlas: Atlas,
};
let service: Service;
let historyFor: ((c: Case) => Case[]) | undefined;
function Main() {
  const [ws, setWs] = useState<Workspace>(),
    [id, setId] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [stale, setStale] = useState(false);
  const [page, setPage] = useState("overview"),
    [selected, select] = useState(""),
    [replay, setReplay] = useState<Case | null>(null);
  const [menu, setMenu] = useState(false),
    [collapsed, setCollapsed] = useState(false),
    [toast, say] = useState(""),
    [switcher, setSwitcher] = useState(false);
  const [popup, modal] = useState<Popup | null>(null),
    [focusId, focus] = useState("");
  // Re-render every 30 s so the freshness label stays truthful.
  const [clock, tick] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const live = ws?.cases.find((c) => c.id === id) ?? ws?.cases[0];
  const c = replay ?? live;
  const a = useMemo(() => c && analyze(c), [c]);
  const history = useMemo(() => live && historyFor?.(live), [live]);
  function go(key: string) {
    markSeen(key);
    setPage(key);
    setMenu(false);
    setSwitcher(false);
    modal(null);
    setError("");
    window.scrollTo(0, 0);
  }
  function switchCase(next: Case) {
    setId(next.id);
    select("");
    setReplay(null);
    go("overview");
    if (local) localStorage.setItem("recall.active", next.id);
  }
  function open(name: Popup, id = "") {
    markSeen("popup:" + name);
    if (id) markSeen(name + ":" + id);
    setError("");
    setSwitcher(false);
    focus(id);
    modal(name);
  }
  function close() {
    modal(null);
    setError("");
  }
  async function load() {
    setBusy(true);
    setError("");
    try {
      // Build-time branch: the Forge bundle never contains the local adapter,
      // so production cannot fall back to browser storage or simulated Jira.
      if (import.meta.env.MODE !== "forge") {
        const adapter = await import("@/adapters/local");
        service = adapter.service;
        historyFor = adapter.historyFor;
        setId(localStorage.getItem("recall.active") || "");
      } else service = (await import("@/adapters/forge")).service;
      setWs(await service.load());
      setStale(false);
      setReplay(null);
      select("");
    } catch (e) {
      handle(e);
    } finally {
      setBusy(false);
    }
  }
  function handle(e: unknown) {
    const code = e instanceof Error && "code" in e ? e.code : "";
    if (code === "FORBIDDEN") {
      setWs(undefined);
      modal(null);
      setReplay(null);
    } else if (code === "UNCONFIRMED" || code === "STALE_REVISION") {
      setStale(true);
      modal(null);
    }
    setError(e instanceof Error ? e.message : "Unable to complete operation.");
  }
  useEffect(() => {
    void load();
    // Cross-tab staleness only applies to the local browser-storage build.
    if (import.meta.env.MODE === "forge") return;
    const changed = (e: StorageEvent) => {
      if (e.key === "recall.workspace.v1") setStale(true);
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => say(""), 4200);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        setSwitcher(false);
      }
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, []);
  async function create(index: number) {
    if (!ws || busy) return;
    setBusy(true);
    try {
      const item = await service.create(index);
      setWs({ ...ws, cases: [...ws.cases, item] });
      switchCase(item);
      say("Loaded " + item.id + " · Synthetic records");
    } catch (e) {
      handle(e);
    } finally {
      setBusy(false);
    }
  }
  async function run(cmd: Command, msg?: string) {
    if (!live || !ws || busy || replay) return;
    setBusy(true);
    setError("");
    try {
      if (cmd.type === "refresh" && stale) {
        await load();
        return;
      }
      const updated = await service.execute(live, cmd);
      setWs({
        ...ws,
        cases: ws.cases.map((item) =>
          item.id === updated.id ? updated : item,
        ),
      });
      if (cmd.type === "root") select("");
      setStale(false);
      close();
      say(
        msg ??
          (updated.revision === live.revision
            ? "No changes · Already recorded"
            : "Saved revision " + updated.revision),
      );
    } catch (e) {
      if (cmd.type === "refresh") setStale(true);
      handle(e);
    } finally {
      setBusy(false);
    }
  }
  const background = React.useRef<() => Promise<void> | undefined>(
    () => undefined,
  );
  useEffect(() => {
    background.current = () => {
      if (
        !live ||
        !ws ||
        ws.issueKey ||
        !live.tasks.length ||
        busy ||
        popup ||
        replay ||
        stale ||
        page === "register" ||
        page === "settings"
      )
        return;
      setBusy(true);
      return service
        .execute(live, { type: "refresh" })
        .then((next) => {
          setWs((prev) =>
            prev === ws
              ? {
                  ...ws,
                  cases: ws.cases.map((item) =>
                    item.id === live.id ? next : item,
                  ),
                }
              : prev,
          );
          if (next.revision !== live.revision)
            say("Jira status updated · Revision " + next.revision);
        })
        .catch((e) => {
          setStale(true);
          handle(e);
        })
        .finally(() => setBusy(false));
    };
  });
  useEffect(() => {
    if (import.meta.env.MODE === "forge")
      return observeJira(window, document, () => background.current());
  }, []);
  if (!ws)
    return (
      <div className="splash">
        <img src="./icon.svg" width={44} />
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="btn" onClick={load}>
              Retry
            </button>
          </>
        ) : (
          "Loading investigation…"
        )}
      </div>
    );
  if (ws.issueKey) return <Issue ws={ws} refresh={load} error={error} />;
  if (ws.setup && (ws.setup.status !== "ready" || !ws.setup.user.role))
    return <Onboarding ws={ws} service={service} reload={load} />;
  if (!live || !c || !a)
    return (
      <div className="splash">
        <img src="./icon.svg" width={44} />
        <h1>RECALL</h1>
        <p>No investigations available in this project.</p>
        {ws.actor.role === "coordinator" && (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => create(0)}
          >
            Load sample factory
          </button>
        )}
        {error}
      </div>
    );
  const readOnly = ws.actor.role === "observer";
  const p: Props = {
    service,
    actor: ws.actor,
    cases: ws.cases,
    a,
    c,
    live,
    projectKey: ws.setup?.project.key,
    history,
    select,
    selected,
    go,
    focusId,
    switchCase,
    open,
    close,
    run,
    create,
    busy,
    editable: !replay && !readOnly && !stale && !live.stale,
    preview: (file) => service.preview(live, file),
  };
  const count = a.findings.filter((f) => !f.resolved).length;
  const Page = pages[page];
  const title =
    page === "overview" ? c.title : nav.find((n) => n[0] === page)?.[1];
  const lot = c.lots.find((l) => l.lotId === c.rootLotId);
  const isStale = stale || live.stale;
  const watching = !local && live.tasks.length > 0 && !ws.issueKey;
  const age = Math.max(0, Math.round((clock - Date.parse(live.lastSync)) / 60000));
  const freshness = isStale
    ? live.stale && !stale
      ? "Jira changed"
      : "Stale"
    : watching
      ? "Jira checked " + (age < 1 ? "just now" : age === 1 ? "1 min ago" : age < 60 ? age + " min ago" : time(live.lastSync) + " CAT")
      : "Updated " + time(live.lastSync) + " CAT";
  const replayMeta = (
    replay as (Case & { replay?: { time: string; basis: string } }) | null
  )?.replay;
  const links = (start: number, end: number) =>
    nav.slice(start, end).map(([key, label, Icon]) => (
      <button
        key={key}
        title={label}
        aria-label={label}
        aria-current={page === key ? "page" : undefined}
        onClick={() => go(key)}
      >
        <Icon size={18} />
        <span>{label}</span>
        {key === "evidence" && count > 0 && <b>{count}</b>}
      </button>
    ));
  return (
    <div
      className={
        "shell" + (collapsed ? " folded" : "") + (menu ? " shown" : "")
      }
    >
      {menu && (
        <button
          className="shade mobile"
          aria-label="Close menu"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className="sidebar">
        <button
          className="logo"
          aria-label="RECALL home"
          onClick={() => go("overview")}
        >
          <img src="./icon.svg" width={32} /> <span>RECALL</span>
        </button>
        <nav>
          <label>Workspace</label>
          {links(0, 2)}
          <label>Investigation</label>
          {links(2, 8)}
          <label>Analysis</label>
          {links(8, 10)}
        </nav>
        <nav className="bottom">
          {links(10, 11)}
          <button
            title="Exercise guide"
            aria-label="Exercise guide"
            onClick={() => {
              setMenu(false);
              open("help");
            }}
          >
            <BookOpen size={18} />
            <span>Exercise guide</span>
          </button>
        </nav>
        <button
          className="profile"
          title="Access and environment"
          onClick={() => {
            setMenu(false);
            open("role");
          }}
        >
          <i>{ws.actor.role.slice(0, 2).toUpperCase()}</i>
          <span>
            {ws.actor.role}
            <small>{local ? "Local workspace" : "Jira project"}</small>
          </span>
          <ChevronsUpDown size={15} />
        </button>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <button
            aria-label="Toggle navigation"
            className="iconBtn"
            onClick={() =>
              matchMedia("(max-width:1050px)").matches
                ? setMenu(!menu)
                : setCollapsed(!collapsed)
            }
          >
            <PanelLeft size={18} className="desktop" />
            <Menu size={20} className="mobile" />
          </button>
          <i className="sep" />
          <button className="crumb" onClick={() => go("register")}>
            <Plant size={16} />
            Plant {c.plantId}
          </button>
          <ChevronRight size={14} className="crumb" />
          <div className="switcher">
            <button
              onClick={() => setSwitcher(!switcher)}
              aria-expanded={switcher}
            >
              <b>{c.id}</b>
              <ChevronDown size={14} />
            </button>
            {switcher && (
              <>
                <button
                  className="shade"
                  aria-label="Dismiss"
                  onClick={() => setSwitcher(false)}
                />
                <div className="pop panel">
                  {ws.cases.map((item) => (
                    <button key={item.id} onClick={() => switchCase(item)}>
                      {item.id} · {item.title}
                      {item.id === c.id && <Check size={15} />}
                    </button>
                  ))}
                  <button onClick={() => go("register")}>
                    <Files size={15} />
                    Incident Register
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="spacer" />
          <span className="sampleTag">
            <FlaskConical size={14} />
            <span>Synthetic data</span>
          </span>
          <i className="sep" />
          <button
            className={"refresh" + (isStale ? " is-stale" : watching ? " is-live" : "")}
            aria-label={"Refresh investigation · " + freshness}
            title={
              "Last refresh " +
              time(live.lastSync, true) +
              " CAT" +
              (!local && live.tasks.length
                ? " · Checks linked issues every minute while visible"
                : "")
            }
            disabled={busy || !!replay}
            onClick={() =>
              readOnly
                ? load()
                : run(
                    { type: "refresh" },
                    local
                      ? "Local records refreshed"
                      : "Jira refresh completed",
                  )
            }
          >
            <RefreshCw size={15} className={busy ? "spin" : ""} />
            <span>{freshness}</span>
          </button>
          <button className="atlasBtn" onClick={() => go("atlas")}>
            <Orbit size={17} />
            ATLAS
          </button>
        </header>
        <main className="content">
          {replay && (
            <div className="notice">
              <History size={16} />
              Replay · {replayMeta?.basis} {time(replayMeta?.time, true)} CAT ·
              Read only
              <button onClick={() => setReplay(null)}>Return to current</button>
            </div>
          )}
          {isStale && (
            <div className="notice">
              {live.stale && !stale
                ? "A linked Jira issue changed after the last refresh · Edits paused until RECALL re-reads Jira"
                : "Stale view · Changes paused"}
              {live.stale && !stale && !readOnly ? (
                <button
                  disabled={busy}
                  onClick={() => run({ type: "refresh" }, "Jira refresh completed")}
                >
                  Refresh from Jira
                </button>
              ) : (
                <button onClick={load}>Reload records</button>
              )}
            </div>
          )}
          {error && !popup && (
            <div role="alert" className="notice bad">
              {error}
              <button onClick={() => setError("")}>
                <X size={16} />
              </button>
            </div>
          )}
          <div className="pageHead">
            <div>
              <div className="row">
                <h1>{title}</h1>
                {page !== "register" && (
                  <span
                    className={
                      "pill " + (c.phase === "Investigating" ? "teal" : "warn")
                    }
                  >
                    <i />
                    {c.phase}
                  </span>
                )}
              </div>
              {page !== "register" ? (
                <div className="meta">
                  <button
                    disabled={!p.editable || ws.actor.role !== "coordinator"}
                    onClick={() => open("lot")}
                  >
                    <Box size={15} />
                    {c.rootLotId}
                    <ChevronDown size={13} />
                  </button>
                  <i />
                  <span>
                    <CalendarDays size={14} />
                    {new Date(
                      lot?.receivedAt ?? live.lots[0].receivedAt,
                    ).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      timeZone: "Africa/Harare",
                    })}
                  </span>
                  <i />
                  <span>
                    <Layers3 size={14} />
                    Rev {String(c.revision).padStart(2, "0")}
                  </span>
                </div>
              ) : (
                <p className="meta">
                  {
                    ws.cases.filter((item) => item.phase !== "Exercise closed")
                      .length
                  }{" "}
                  active{" "}
                  {ws.cases.filter((item) => item.phase !== "Exercise closed")
                    .length === 1
                    ? "investigation"
                    : "investigations"}
                </p>
              )}
            </div>
            <div className="actions">
              {page === "register" ? (
                ws.actor.role === "coordinator" && (
                  <button
                    className="btn primary"
                    onClick={() => open("sample")}
                  >
                    <Database />
                    Load sample factory
                  </button>
                )
              ) : (
                <>
                  {page === "overview" && p.editable && <Download {...p} />}
                  <button className="btn" onClick={() => open("review")}>
                    <ShieldCheck />
                    Review checklist
                  </button>
                  {!readOnly && (
                    <button
                      className="btn primary"
                      disabled={!p.editable || busy}
                      onClick={() => open("import")}
                    >
                      <Upload />
                      Import records
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
          {page === "timeline" ? (
            <Timeline {...p} setReplay={setReplay} />
          ) : (
            <Page {...p} />
          )}
        </main>
      </div>
      {popup && (
        <Modals key={popup + focusId} {...p} popup={popup} error={error} />
      )}
      {toast && (
        <div role="status" className="toast">
          <Check size={17} />
          {toast}
        </div>
      )}
    </div>
  );
}
class Boundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="splash">
        <TriangleAlert />
        Unable to display this revision.
        <button className="btn" onClick={() => location.reload()}>
          Reload workspace
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById("root")!).render(
  <Boundary>
    <Main />
  </Boundary>,
);
