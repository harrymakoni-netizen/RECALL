import { useEffect, useRef, type ReactNode } from "react";
import {
  X,
  AlertTriangle,
  Check,
  CircleHelp,
  ChevronRight,
  ArrowUpRight,
} from "lucide-react";
import type { Case, Finding, Actor, Command, ImportFile } from "@/contracts";
import type { ViewProps } from "@/ui";
export const local = import.meta.env.MODE !== "forge";
export const num = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 3 });
export const kg = (g: number | null) =>
  g === null ? "Unknown" : num(g / 1000) + " kg";
export const time = (s?: string, withDate = false) =>
  s
    ? new Date(s).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Africa/Harare",
        ...(withDate ? { day: "numeric", month: "short" } : {}),
      })
    : "—";
export type Popup =
  | "import"
  | "review"
  | "sample"
  | "role"
  | "receipt"
  | "task"
  | "finding"
  | "source"
  | "help"
  | "verify"
  | "lot"
  | "sync";
export interface Props extends ViewProps {
  actor: Actor;
  cases: Case[];
  editable: boolean;
  busy: boolean;
  open: (name: Popup, id?: string) => void;
  close: () => void;
  run: (cmd: Command, msg?: string) => Promise<void>;
  switchCase: (c: Case) => void;
  create: (i: number) => void;
  preview: (file: ImportFile) => Promise<Case>;
  focusId: string;
}
export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modalWrap">
        <header className="panelHead">
          <h2>{title}</h2>
          <button className="iconBtn" aria-label="Close dialog" onClick={close}>
            <X size={19} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function tag(f: Finding) {
  return f.resolved
    ? "good"
    : ["duplicate", "over", "conflict", "mass"].includes(f.rule)
      ? "bad"
      : "warn";
}
export function Mark({ f }: { f: Finding }) {
  const Icon = f.resolved
    ? Check
    : tag(f) === "bad"
      ? AlertTriangle
      : CircleHelp;
  return (
    <span className={"mark " + tag(f)}>
      <Icon size={17} />
    </span>
  );
}
export function FindingRow({ f, open }: { f: Finding; open: Props["open"] }) {
  return (
    <button className="findingRow" onClick={() => open("finding", f.id)}>
      <Mark f={f} />
      <span>
        <strong>{f.title}</strong>
        <small>
          {f.subjectId} · {f.owner}
        </small>
      </span>
      <ChevronRight size={16} />
    </button>
  );
}
export function LinkBtn({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button className="textBtn" onClick={onClick}>
      {children}
      <ArrowUpRight size={15} />
    </button>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Info({ children }: { children: ReactNode }) {
  return <div className="info">{children}</div>;
}
export function Bar({ value, max }: { value: number; max: number }) {
  return (
    <div className="bar">
      <i
        style={{ width: (max ? Math.min(100, (100 * value) / max) : 0) + "%" }}
      />
    </div>
  );
}
/** One decimal, truncated, so progress is never overstated (9,000 / 9,800
 * shows 91.8%, 2 / 3 shows 66.6%, and only a complete set shows 100%). */
export const percent = (value: number, max: number) =>
  max === 0
    ? "—"
    : (Math.floor((1000 * value) / max) / 10).toLocaleString("en-GB", {
        maximumFractionDigits: 1,
      }) + "%";
/** Count with a correctly inflected noun: plural(1, "bottle") → "1 bottle". */
export const plural = (n: number, one: string, many = one + "s") =>
  n.toLocaleString("en-GB") + " " + (n === 1 ? one : many);
