import { useSyncExternalStore } from "react";
import { CircleCheck, Circle, ArrowRight, X } from "lucide-react";
import type { Case, Analysis } from "@/contracts";
import type { Popup } from "./common";

// Which screens this browser tab has opened. Navigation only; never case data.
const KEY = "recall.guide.v1";
const listeners = new Set<() => void>();
let cache: { seen: string[]; hidden: boolean } | null = null;
function read() {
  if (!cache) {
    try {
      cache = JSON.parse(sessionStorage.getItem(KEY) ?? "") as typeof cache;
    } catch {
      cache = null;
    }
    cache ??= { seen: [], hidden: false };
  }
  return cache;
}
function write(next: { seen: string[]; hidden: boolean }) {
  cache = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage may be unavailable in some embedded frames; keep it in memory.
  }
  listeners.forEach((l) => l());
}
export function markSeen(id: string) {
  const state = read();
  if (!state.seen.includes(id)) write({ ...state, seen: [...state.seen, id] });
}
export function setGuideHidden(hidden: boolean) {
  write({ ...read(), hidden });
}
export function useGuide() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    read,
  );
}

export interface Step {
  title: string;
  detail: string;
  done: boolean;
  act: () => void;
}
interface Nav {
  go: (page: string) => void;
  open: (name: Popup, id?: string) => void;
}
const units = (n: number, one: string) =>
  n.toLocaleString("en-GB") + " " + (n === 1 ? one : one + "s");

/** The judge's path through an investigation. Each step completes from real
 * case state or from the screen actually having been opened. */
export function steps(c: Case, a: Analysis, seen: string[], nav: Nav): Step[] {
  const has = (id: string) => seen.includes(id);
  const imported = c.decisions.some((d) => d.action === "Records imported");
  const late = c.runs.find((r) => (r.revision ?? 1) > 1);
  const lateShipment = late && c.shipments.find((s) => s.outputLot === late.outputLot);
  const asset = a.findings.find((f) => f.rule === "asset" || f.rule === "overlap");
  const duplicate = a.findings.find((f) => f.rule === "duplicate");
  const balanced = a.mass.balanced && imported;
  const receipts = c.receipts.length > 0;
  return [
    {
      title: "Install and initialise RECALL",
      detail: "Done when this workspace opens: the project is initialised and you hold a role.",
      done: true,
      act: () => nav.go("settings"),
    },
    {
      title: "Load a synthetic factory",
      detail: c.title + " · root lot " + c.rootLotId,
      done: true,
      act: () => nav.go("register"),
    },
    {
      title: "Investigate the material discrepancy",
      detail: a.mass.balanced
        ? "Material Balance shows how received, consumed, stock and waste reconcile."
        : "Material Balance shows " + ((a.mass.gapG ?? 0) / 1000).toLocaleString("en-GB") + " kg unaccounted for.",
      done: has("mass"),
      act: () => nav.go("mass"),
    },
    {
      title: "Import the late production record",
      detail: "Import records → Late production record. The gap should close.",
      done: balanced,
      act: () => nav.open("import"),
    },
    {
      title: late ? "Discover Run " + late.runId + (lateShipment ? " and shipment " + lateShipment.shipmentId : "") : "Discover the late run",
      detail: late
        ? "Traceability Graph: Run " + late.runId + " on " + late.assetId + (lateShipment ? " → " + lateShipment.shipmentId + " (" + lateShipment.destinationId + ", " + units(lateShipment.units, "bottle") + ")" : "")
        : "Appears in the Traceability Graph after the late record is imported.",
      done: !!late && has("trace"),
      act: () => nav.go("trace"),
    },
    {
      title: "Inspect the shared equipment relationship",
      detail: asset ? asset.title + " · " + asset.explanation : "Factory View shows runs that shared equipment.",
      done: has("factory") || (!!asset && has("finding:" + asset.id)),
      act: () => (asset ? nav.open("finding", asset.id) : nav.go("factory")),
    },
    {
      title: "Import recovery receipts",
      detail: "Import records → Recovery receipts.",
      done: receipts,
      act: () => nav.open("import"),
    },
    {
      title: duplicate ? "Discover " + duplicate.title.charAt(0).toLowerCase() + duplicate.title.slice(1) : "Check receipts for duplicates",
      detail: duplicate ? duplicate.explanation : "Distribution compares receipt claims side by side.",
      done: receipts && has("distribution"),
      act: () => nav.go("distribution"),
    },
    {
      title: a.recovery.missing ? "Identify the outstanding " + units(a.recovery.missing, "bottle") : "Confirm recovery is complete",
      detail: "Command Centre · Closure decision compares Jira completion, material balance and distinct recovery evidence.",
      done: receipts && has("decision"),
      act: () => {
        markSeen("decision");
        nav.go("overview");
      },
    },
    {
      title: "Inspect the review checklist",
      detail: a.eligible ? "All checks pass. A separate reviewer may sign." : "Shows each check that blocks independent review.",
      done: has("popup:review"),
      act: () => nav.open("review"),
    },
  ];
}

export function GuideList({ list, close }: { list: Step[]; close?: () => void }) {
  return (
    <ol className="guideList">
      {list.map((s, i) => (
        <li key={i} className={s.done ? "done" : ""}>
          {s.done ? <CircleCheck size={17} /> : <Circle size={17} />}
          <span>
            <b>{s.title}</b>
            <small>{s.detail}</small>
          </span>
          <button
            className="textBtn"
            onClick={() => {
              close?.();
              s.act();
            }}
          >
            {s.done ? "Revisit" : "Show me"}
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Slim progress strip for the Command Centre. */
export function GuideStrip({ list, open }: { list: Step[]; open: () => void }) {
  const { hidden } = useGuide();
  const next = list.find((s) => !s.done);
  if (hidden) return null;
  const n = list.filter((s) => s.done).length;
  return (
    <div className="guideStrip" role="region" aria-label="Guided evaluation">
      <b>Guided evaluation</b>
      <span className="guideBar" aria-hidden="true">
        {list.map((s, i) => (
          <i key={i} className={s.done ? "on" : ""} />
        ))}
      </span>
      <span>
        {n} of {list.length}
        {next ? " · Next: " + next.title : " · Complete"}
      </span>
      {next && (
        <button className="btn" onClick={next.act}>
          Show me <ArrowRight size={15} />
        </button>
      )}
      <button className="textBtn" onClick={open}>
        All steps
      </button>
      <button className="iconBtn" aria-label="Hide guided evaluation" onClick={() => setGuideHidden(true)}>
        <X size={15} />
      </button>
    </div>
  );
}
