import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Box,
  Boxes,
  Building2,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  Cylinder,
  Factory,
  FlaskConical,
  GitFork,
  List,
  Maximize,
  Minus,
  Network,
  Plus,
  ReceiptText,
  Scale,
  Search,
  Truck,
  Warehouse,
  X,
  type LucideIcon,
} from "lucide-react";
import type { Meta, Run } from "@/contracts";
import { backward, forward } from "@/core/analysis";
import type { ViewProps } from "@/ui";
import "./graph.css";

const count = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 3 });
const kg = (n: number) => count(n / 1000) + " kg";
const assetName = (id: string) => id.replace(/^T(\d+)$/, "Tank $1");
const cat = (s?: string, full = false) =>
  s && Number.isFinite(Date.parse(s))
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Harare",
        hour: "2-digit",
        minute: "2-digit",
        ...(full ? { day: "numeric", month: "short", year: "numeric" } : {}),
      }).format(new Date(s))
    : "Unknown";

type Details = [string, string][];
type Node = {
  id: string;
  kind: string;
  title: string;
  icon: LucideIcon;
  data: Details;
  meta?: Meta;
  run?: Run;
};
type Props = ViewProps & { open?: (name: "finding", id: string) => void };
type GraphData = Pick<ViewProps, "c" | "a">;

// The overview collapses the input and recovery edges. Keep every source addressable
// in the inspector and in search, including evidence that was rejected.
function catalog({ c, a }: GraphData) {
  const nodes = new Map<string, Node>();
  function add(
    id: string,
    kind: string,
    title: string,
    icon: LucideIcon,
    data: Details,
    meta?: Meta,
    run?: Run,
  ) {
    nodes.set(id, { id, kind, title, icon, data, meta, run });
  }
  for (const l of c.lots) {
    add(l.supplierId, "Supplier", l.supplierId, Building2, [
      [
        "Material lots",
        c.lots
          .filter((x) => x.supplierId === l.supplierId)
          .map((x) => x.lotId)
          .join(", "),
      ],
    ]);
    add(
      l.lotId,
      "Material lot",
      l.lotId,
      Boxes,
      [
        ["Supplier", l.supplierId],
        ["Received", kg(l.receivedG)],
      ],
      { ...l, occurredAt: l.receivedAt },
    );
  }
  for (const r of c.runs) {
    add(r.assetId, "Equipment", assetName(r.assetId), Cylinder, [
      [
        "Runs",
        c.runs
          .filter((x) => x.assetId === r.assetId)
          .map((x) => x.runId)
          .join(", "),
      ],
      [
        "Cleaning records",
        String(c.cleanings.filter((x) => x.assetId === r.assetId).length),
      ],
    ]);
    add(
      r.runId,
      "Production",
      "Run " + r.runId,
      Factory,
      [
        ["Equipment", assetName(r.assetId)],
        ["Interval", cat(r.start) + " – " + cat(r.end)],
        ["Output", count(r.outputUnits) + (r.outputUnits === 1 ? " bottle" : " bottles")],
        [
          "Ingredients",
          c.inputs
            .filter((x) => x.runId === r.runId)
            .map((i) => i.lotId + " · " + kg(i.massG))
            .join(", ") || "Unknown",
        ],
      ],
      { ...r, occurredAt: r.start },
      r,
    );
    add(
      r.outputLot,
      "Finished lot",
      r.outputLot,
      Box,
      [
        ["Product", r.product || "Unspecified"],
        ["Output", count(r.outputUnits) + (r.outputUnits === 1 ? " bottle" : " bottles")],
        ["From run", r.runId],
      ],
      { ...r, occurredAt: r.end },
      r,
    );
  }
  for (const i of c.inputs)
    add(
      i.inputId,
      "Input record",
      i.inputId,
      Scale,
      [
        ["Material lot", i.lotId],
        ["Consumption", kg(i.massG)],
        ["Run", i.runId],
      ],
      i,
      c.runs.find((r) => r.runId === i.runId),
    );
  for (const s of c.shipments) {
    const row = a.recovery.rows.find(
      (x) => x.shipment.shipmentId === s.shipmentId,
    );
    add(
      s.shipmentId,
      "Shipment",
      s.shipmentId,
      Truck,
      [
        ["Destination", s.destinationId],
        ["Dispatched", count(s.units) + (s.units === 1 ? " bottle" : " bottles")],
        [
          "Distinct recovery",
          row ? count(row.verified) + (row.verified === 1 ? " bottle" : " bottles") : "Outside scope",
        ],
      ],
      s,
      c.runs.find((r) => r.outputLot === s.outputLot),
    );
    add(s.destinationId, "Destination", s.destinationId, Building2, [
      [
        "Shipments",
        c.shipments
          .filter((x) => x.destinationId === s.destinationId)
          .map((x) => x.shipmentId)
          .join(", "),
      ],
    ]);
  }
  const wh = "Plant " + c.plantId + " warehouse";
  add(wh, "Warehouse", wh, Warehouse, [
    ["Finished lots", c.runs.map((x) => x.outputLot).join(", ") || "None"],
  ]);
  for (const r of c.receipts)
    add(
      r.id,
      "Receipt",
      r.reference,
      ReceiptText,
      [
        ["Issuer", r.issuerId],
        ["Shipment", r.shipmentId],
        ["Claimed", count(r.units) + (r.units === 1 ? " bottle" : " bottles")],
        ["Evidence", r.evidenceId],
      ],
      r,
    );
  for (const e of c.evidence)
    add(
      e.id,
      "Evidence",
      e.id,
      ClipboardCheck,
      [
        ["For", e.sourceId],
        ["State", e.state],
        ["Reviewer", e.verifiedBy || "Unverified"],
        ["Reason", e.reason || "Unspecified"],
      ],
      e,
    );
  for (const d of c.dispositions)
    add(
      d.id,
      d.kind === "waste" ? "Waste" : "Inventory",
      d.id,
      Scale,
      [
        ["Material lot", d.lotId],
        ["Quantity", kg(d.massG)],
      ],
      { ...d, occurredAt: d.asOf },
    );
  for (const l of c.cleanings)
    add(
      l.id,
      "Cleaning",
      l.id,
      FlaskConical,
      [
        ["Equipment", assetName(l.assetId)],
        ["Interval", cat(l.start) + " – " + cat(l.end)],
        ["Evidence", l.evidenceId],
      ],
      { ...l, occurredAt: l.start },
    );
  return nodes;
}

const WIDTH = 768;
const ROW = 118;
const HEADER = 48;
const H = 64;
const columns = [
  { x: 20, w: 156, label: "Material lot" },
  { x: 274, w: 144, label: "Production" },
  { x: 462, w: 116, label: "Output lot" },
  { x: 622, w: 126, label: "Dispatch" },
];
type Lane = {
  run: Run;
  y: number;
  review: boolean;
  dispatch: { id: string; y: number }[];
};

function lanes({ c, a }: GraphData): Lane[] {
  const runs = c.runs
    .filter(
      (r) =>
        a.trace.direct.includes(r.runId) || a.trace.indirect.includes(r.runId),
    )
    .sort(
      (x, y) =>
        Date.parse(x.start) - Date.parse(y.start) ||
        x.runId.localeCompare(y.runId),
    );
  let index = 0;
  const rows = runs.map((run) => {
    const shipments = c.shipments.filter((s) => s.outputLot === run.outputLot);
    const n = Math.max(shipments.length, 1);
    const y = HEADER + (index + n / 2) * ROW;
    const dispatch = shipments.map((s, i) => ({
      id: s.shipmentId,
      y: HEADER + (index + i + 0.5) * ROW,
    }));
    index += n;
    return { run, y, dispatch, review: a.trace.indirect.includes(run.runId) };
  });
  const pad = (Math.max(0, 3 - index) * ROW) / 2;
  for (const row of rows) {
    row.y += pad;
    for (const s of row.dispatch) s.y += pad;
  }
  return rows;
}

function Inspector({
  c,
  a,
  node,
  nodes,
  select,
  go,
  open,
}: Props & { node: Node; nodes: Map<string, Node> }) {
  const { id, icon: Icon, meta } = node;
  const [down, setDown] = useState(
    node.kind === "Material lot" || node.kind === "Supplier",
  );
  const [all, setAll] = useState(false);
  const routes = (down ? forward(c, id) : backward(c, id)).filter(
    (p) => p.length > 1,
  );
  const links = new Set<string>();
  for (const e of a.trace.edges) {
    if (e.from === id) links.add(e.to);
    if (e.to === id) links.add(e.from);
    if (e.via === id) {
      links.add(e.from);
      links.add(e.to);
    }
  }
  for (const e of c.evidence) if (e.sourceId === id) links.add(e.id);
  const finding =
    a.findings.find(
      (f) => f.rule === "duplicate" && f.sources.includes(id) && !f.resolved,
    ) ||
    a.findings.find((f) => f.subjectId === id && !f.resolved) ||
    a.findings.find(
      (f) =>
        f.subjectId === node.run?.runId &&
        ["asset", "overlap"].includes(f.rule),
    ) ||
    a.findings.find((f) => !f.resolved && f.sources.includes(id));
  const data: Details = [...node.data];
  for (const ref of finding?.sources ?? [])
    if (ref !== id && nodes.has(ref)) links.add(ref);
  const stamps = [
    ...new Set(routes.slice(0, all ? undefined : 3).flat()),
  ].flatMap((ref) => {
    const event = nodes.get(ref)?.meta;
    return event?.occurredAt ? [{ ref, time: event.occurredAt }] : [];
  });
  if (meta?.source && meta.source !== node.title)
    data.push(["Source", meta.source]);
  if (meta)
    data.push(
      ["Occurred", cat(meta.occurredAt, true)],
      ["Captured", cat(meta.capturedAt, true)],
    );
  function chip(key: string, i: number) {
    const target = nodes.get(key);
    const label =
      target?.kind === "Production" || target?.kind === "Equipment"
        ? target.title
        : key;
    return target && key !== id ? (
      <button
        key={i}
        title={
          target.kind +
          " · " +
          key +
          (target.meta?.occurredAt
            ? " · " + cat(target.meta.occurredAt, true) + " CAT"
            : "")
        }
        onClick={() => select(key)}
      >
        {label}
      </button>
    ) : (
      <span key={i}>{label}</span>
    );
  }
  return (
    <aside className="rg-inspect" aria-label="Record inspector">
      <div className="rg-header">
        <span className="rg-symbol">
          <Icon size={20} />
        </span>
        <div>
          <small>{node.kind}</small>
          <h3>{node.title}</h3>
        </div>
      </div>
      <dl>
        {data.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {finding && (
        <div className={"rg-finding " + (finding.resolved ? "is-closed" : "")}>
          <strong>
            {finding.resolved ? "Resolved · " : ""}
            {finding.title}
          </strong>
          <p>{finding.explanation}</p>
          {!finding.resolved && <p>{finding.action}</p>}
          <span>{finding.owner}</span>
          <button
            onClick={() =>
              open
                ? open("finding", finding.id)
                : go(
                    finding.rule === "mass"
                      ? "mass"
                      : finding.rule === "receipt"
                        ? "distribution"
                        : "evidence",
                  )
            }
          >
            Open records <ArrowUpRight size={14} />
          </button>
        </div>
      )}
      <div className="rg-group rg-directions" aria-label="Trace direction">
        <button
          onClick={() => {
            setDown(false);
            setAll(false);
          }}
          aria-pressed={!down}
        >
          <ArrowUp />
          Upstream
        </button>
        <button
          onClick={() => {
            setDown(true);
            setAll(false);
          }}
          aria-pressed={down}
        >
          <ArrowDown />
          Downstream
        </button>
      </div>
      {routes.slice(0, all ? undefined : 3).map((p, i) => (
        <div className="rg-path" key={i}>
          {p.map((n, j) => (
            <div key={j}>
              {j !== 0 && <ArrowRight size={12} />}
              {chip(n, j)}
            </div>
          ))}
        </div>
      ))}
      {routes.length === 0 && (
        <p className="rg-empty">
          No further {down ? "dispatch" : "source"} paths in this trace.
        </p>
      )}
      {routes.length > 3 && (
        <button className="rg-toggle" onClick={() => setAll(!all)}>
          {all ? "Show fewer paths" : "Show all " + routes.length + " paths"}
        </button>
      )}
      {stamps.length > 0 && (
        <details className="rg-times">
          <summary>Source times · CAT</summary>
          <dl>
            {stamps.map(({ ref, time }) => (
              <div key={ref}>
                <dt>{ref}</dt>
                <dd>{cat(time, true)}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {links.size > 0 && (
        <>
          <small>Linked records</small>
          <div className="rg-links">{[...links].map(chip)}</div>
        </>
      )}
    </aside>
  );
}

function Canvas({
  c,
  a,
  rows,
  nodes,
  active,
  select,
}: GraphData & {
  rows: Lane[];
  nodes: Map<string, Node>;
  active: string;
  select: ViewProps["select"];
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [width, setWidth] = useState(WIDTH);
  const [paneHeight, setPaneHeight] = useState(0);
  const [zoom, setZoom] = useState(1);
  const height =
    HEADER +
    Math.max(
      3,
      rows.reduce((n, r) => n + Math.max(1, r.dispatch.length), 0),
    ) *
      ROW +
    10;
  // Fit both dimensions so every production run, including late-discovered
  // ones, is visible without scrolling at the default zoom.
  const fit = Math.min(width / WIDTH, paneHeight ? paneHeight / height : 1);
  const scale = Math.min(1.25, Math.max(0.68, fit)) * zoom;
  const origin = HEADER + (height - HEADER - 10) / 2;
  const [lot, run, out, dest] = columns;

  useLayoutEffect(() => {
    const el = viewport.current!;
    const observer = new ResizeObserver(() => {
      setWidth(el.clientWidth);
      setPaneHeight(el.clientHeight);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = viewport.current!;
    const selected = el.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!selected) return;
    const n = selected.getBoundingClientRect(),
      v = el.getBoundingClientRect();
    if (n.top < v.top || n.bottom > v.bottom)
      el.scrollTop += n.top - v.top - (v.height - n.height) / 2;
    if (n.left < v.left || n.right > v.right)
      el.scrollLeft += n.left - v.left - (v.width - n.width) / 2;
  }, [active, scale]);
  const routes = Object.values(a.trace.paths).flat();
  const focus = routes.some((p) => p.includes(active))
    ? active
    : (nodes.get(active)?.run?.runId ?? active);
  const related = new Set(routes.filter((p) => p.includes(focus)).flat());
  const emphasis = (id: string) =>
    related.size > 0 && !related.has(id) ? "is-dim" : "";
  const cell = (
    id: string,
    y: number,
    col: typeof lot,
    top: string,
    sub: string,
    review = false,
    verified = false,
  ) => {
    const n = nodes.get(id);
    if (!n) return null;
    const Icon = n.icon;
    return (
      <button
        key={id}
        className={["rg-node", review ? "is-review" : "", emphasis(id)].join(
          " ",
        )}
        aria-pressed={id === active}
        aria-label={n.kind + " " + n.title + " · " + sub}
        title={n.kind + " · " + top + " · " + sub}
        style={{ left: col.x, top: y - H / 2, width: col.w, height: H }}
        onClick={() => select(id)}
      >
        <span className="rg-symbol">
          <Icon size={18} strokeWidth={1.8} />
        </span>
        <span>
          <strong>{top}</strong>
          <small>{sub}</small>
        </span>
        {col === dest && (
          <i
            className={verified ? "is-confirmed" : ""}
            title={
              verified ? "Recovery verified" : "Recovery evidence incomplete"
            }
          >
            {verified ? <CheckCircle2 size={14} /> : <CircleDashed size={14} />}
          </i>
        )}
      </button>
    );
  };
  function wire(
    x: number,
    y: number,
    x2: number,
    y2: number,
    id: string,
    review: boolean,
  ) {
    const bend = (x + x2) / 2;
    const curve =
      x === lot.x + lot.w
        ? `M${x} ${y} C${x + 34} ${y},${x + 4} ${y2},${x + 42} ${y2} H${x2 - 10}`
        : `M${x} ${y} C${bend} ${y},${bend} ${y2},${x2 - 10} ${y2}`;
    return (
      <g className={(review ? "rg-review " : "") + emphasis(id)}>
        <path d={curve} />
        <polygon
          points={`${x2 - 12},${y2 - 4} ${x2 - 5},${y2} ${x2 - 12},${y2 + 4}`}
        />
      </g>
    );
  }
  // A bypass between production rows denotes an inferred asset connection, never
  // an ingredient transfer. Multiple asset routes retain separate directed edges.
  const transfers = c.inputs.flatMap((i) => {
    const start = rows.find((r) => r.run.outputLot === i.lotId),
      end = rows.find((r) => r.run.runId === i.runId);
    return start && end ? [{ start, end, id: i.inputId }] : [];
  });
  const shared = a.trace.edges.flatMap((e) => {
    if (e.kind !== "asset") return [];
    const start = rows.find((r) => r.run.runId === e.from),
      end = rows.find((r) => r.run.runId === e.to);
    if (!start || !end) return [];
    return [{ start, end, id: e.via || start.run.assetId }];
  });
  return (
    <>
      <div
        className="rg-pane"
        ref={viewport}
        tabIndex={0}
        aria-label="Trace map. Drag the background to pan or use the arrow keys."
        onPointerDown={(e) => {
          const el = e.currentTarget;
          if ((e.target as HTMLElement).closest("button") || e.button !== 0)
            return;
          el.setPointerCapture(e.pointerId);
          drag.current = {
            x: e.clientX + el.scrollLeft,
            y: e.clientY + el.scrollTop,
          };
        }}
        onPointerMove={(e) => {
          if (drag.current) {
            e.currentTarget.scrollLeft = drag.current.x - e.clientX;
            e.currentTarget.scrollTop = drag.current.y - e.clientY;
          }
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <div
          className="rg-bounds"
          style={{ width: WIDTH * scale, height: height * scale }}
        >
          <div
            className="rg-stage"
            style={{ width: WIDTH, height, transform: "scale(" + scale + ")" }}
          >
            {columns.map((col) => (
              <div
                className="rg-col"
                key={col.label}
                style={{ left: col.x, width: col.w }}
              >
                {col.label}
              </div>
            ))}
            <svg width={WIDTH} height={height} aria-hidden="true">
              {rows.map((r) => (
                <g key={r.run.runId}>
                  {c.inputs.some(
                    (i) => i.runId === r.run.runId && i.lotId === c.rootLotId,
                  ) &&
                    wire(lot.x + lot.w, origin, run.x, r.y, r.run.runId, false)}
                  {wire(
                    run.x + run.w,
                    r.y,
                    out.x,
                    r.y,
                    r.run.outputLot,
                    r.review,
                  )}
                  {r.dispatch.map((s) => (
                    <g key={s.id}>
                      {wire(out.x + out.w, r.y, dest.x, s.y, s.id, r.review)}
                    </g>
                  ))}
                </g>
              ))}
              {transfers.map(({ start, end, id }) => {
                const x = out.x + out.w / 2,
                  y = start.y + H / 2,
                  y2 = end.y - H / 2,
                  target = run.x + 36;
                return (
                  <g
                    key={id}
                    className={
                      (start.review ? "rg-review " : "") + emphasis(id)
                    }
                  >
                    <path
                      d={`M${x} ${y} v14 q0 8 -8 8 H460 q-8 0 -8 8 V${y2 - 21} q0 8 -8 8 H${target + 8} q-8 0 -8 8`}
                    />
                    <polygon
                      points={`${target - 4},${y2 - 10} ${target},${y2 - 3} ${target + 4},${y2 - 10}`}
                    />
                  </g>
                );
              })}
              {shared.map(({ start, end }, i) => {
                const x = run.x + run.w / 2,
                  y = start.y + H / 2,
                  y2 = end.y - H / 2;
                const rail = run.x + run.w + 16;
                return (
                  <g key={i} className={"rg-review " + emphasis(end.run.runId)}>
                    <path
                      d={
                        y2 - y <= ROW - H
                          ? `M${x} ${y} V${y2 - 10}`
                          : `M${x} ${y} v10 Q${x} ${y + 20},${x + 10} ${y + 20} H${rail - 10} q10 0 10 10 V${y2 - 30} q0 10 -10 10 H${x + 10} q-10 0 -10 10 V${y2 - 10}`
                      }
                    />
                    <polygon
                      points={`${x - 4},${y2 - 12} ${x},${y2 - 5} ${x + 4},${y2 - 12}`}
                    />
                  </g>
                );
              })}
            </svg>
            {cell(
              c.rootLotId,
              origin,
              lot,
              c.rootLotId,
              a.mass.receivedG == null ? "Unknown" : kg(a.mass.receivedG),
            )}
            {rows.map(({ run: r, y, review, dispatch }) => {
              const inputs = c.inputs.filter(
                (i) => i.lotId === c.rootLotId && i.runId === r.runId,
              );
              const common = shared.find((s) => s.end.run.runId === r.runId);
              return (
                <div key={r.runId}>
                  {inputs.length > 0 && (
                    <button
                      className={"rg-weight " + emphasis(r.runId)}
                      style={{ top: y - 27, left: run.x - 65 }}
                      title={inputs.map((i) => i.inputId).join(", ")}
                      onClick={() =>
                        select(
                          inputs.length === 1 ? inputs[0].inputId : r.runId,
                        )
                      }
                    >
                      {kg(inputs.reduce((sum, i) => sum + i.massG, 0))}
                    </button>
                  )}
                  {common && (
                    <button
                      className={"rg-gap " + emphasis(r.runId)}
                      style={{
                        top: y - H / 2 - 38,
                        left: run.x + run.w / 2 + 10,
                      }}
                      onClick={() => select(common.id)}
                    >
                      <GitFork size={12} />
                      Shared
                    </button>
                  )}
                  {cell(
                    r.runId,
                    y,
                    run,
                    "Run " + r.runId,
                    assetName(r.assetId) + " · " + cat(r.start),
                    review,
                  )}
                  {cell(
                    r.outputLot,
                    y,
                    out,
                    r.outputLot,
                    count(r.outputUnits) + " btl",
                    review,
                  )}
                  {dispatch.map((s) => {
                    const row = a.recovery.rows.find(
                      (x) => x.shipment.shipmentId === s.id,
                    );
                    return cell(
                      s.id,
                      s.y,
                      dest,
                      s.id,
                      c.shipments.find((x) => x.shipmentId === s.id)!
                        .destinationId,
                      review,
                      !!row &&
                        !row.missing &&
                        !row.conflicts.length &&
                        !a.recovery.findings.some(
                          (f) => f.subjectId === s.id && !f.resolved,
                        ),
                    );
                  })}
                  {!dispatch.length && (
                    <div
                      style={{ top: y - 10, left: dest.x }}
                      className="rg-unknown"
                    >
                      {transfers.some((t) => t.start.run === r)
                        ? "Intermediate"
                        : "No shipment"}
                    </div>
                  )}
                </div>
              );
            })}
            {!rows.length && (
              <div className="rg-none">
                No production runs linked to this lot.
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="rg-foot">
        <div className="rg-key">
          <span>
            <i />
            Direct
          </span>
          <span>
            <i />
            Shared equipment
          </span>
          <span>
            <CheckCircle2 size={14} />
            Recovered
          </span>
          <span>
            <CircleDashed size={14} />
            Evidence gap
          </span>
        </div>
        <div className="rg-camera">
          <button
            disabled={zoom <= 0.6}
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.6, z - 0.2))}
          >
            <Minus size={15} />
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button
            disabled={zoom >= 2}
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(2, z + 0.2))}
          >
            <Plus size={15} />
          </button>
          <button
            title="Reset view"
            aria-label="Reset view"
            onClick={() => {
              setZoom(1);
              viewport.current?.scrollTo(0, 0);
            }}
          >
            <Maximize size={15} />
          </button>
        </div>
      </div>
    </>
  );
}

type GridProps = GraphData & {
  rows: Lane[];
  active: string;
  select: ViewProps["select"];
};

function RecordTable({ c, a, rows, active, select }: GridProps) {
  const link = (id: string, label = id) => (
    <button key={id} aria-pressed={active === id} onClick={() => select(id)}>
      {label}
    </button>
  );
  return (
    <div className="rg-table">
      <table>
        <thead>
          <tr>
            <th>Run / input</th>
            <th>Production · CAT</th>
            <th>Output</th>
            <th>Shipments</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ run: r, dispatch, review }) => (
            <tr key={r.runId} className={review ? "is-review" : ""}>
              <td>
                {link(r.runId, "Run " + r.runId)}
                <small>{review ? "Shared equipment" : "Direct link"}</small>
                {c.inputs
                  .filter((i) => i.runId === r.runId)
                  .map((i) => (
                    <div key={i.inputId}>
                      {link(i.inputId, i.inputId + " · " + kg(i.massG))}{" "}
                      {link(i.lotId)}
                    </div>
                  ))}
              </td>
              <td>
                {link(r.assetId, assetName(r.assetId))}
                <small>
                  {cat(r.start)} – {cat(r.end)}
                </small>
                {r.product}
              </td>
              <td>
                {link(r.outputLot)}
                <small>{count(r.outputUnits)} {r.outputUnits===1?"bottle":"bottles"}</small>
              </td>
              <td>
                {dispatch.length === 0 && "None"}
                {dispatch.map(({ id }) => {
                  const row = a.recovery.rows.find(
                    (x) => x.shipment.shipmentId === id,
                  );
                  return (
                    <div key={id}>
                      {link(id, id + " · " + row?.shipment.destinationId)}
                      {row && (
                        <small>
                          {count(row.verified)} / {count(row.shipment.units)}{" "}
                          verified
                        </small>
                      )}
                    </div>
                  );
                })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && (
        <p className="rg-none">No production runs linked to this lot.</p>
      )}
    </div>
  );
}

function Finder({
  nodes,
  select,
}: {
  nodes: Map<string, Node>;
  select: ViewProps["select"];
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const needle = q.trim().toLowerCase();
  const matches = needle
    ? [...nodes.values()]
        .filter((n) =>
          [
            n.id,
            n.kind,
            n.title,
            n.run?.product,
            n.meta?.source,
            ...n.data.map((row) => row[1]),
          ].some((x) => x?.toLowerCase().includes(needle)),
        )
        .sort(
          (a, b) =>
            Number(b.id.toLowerCase() === needle) -
            Number(a.id.toLowerCase() === needle),
        )
    : [];
  function pick(id: string) {
    select(id);
    setOpen(false);
    setQ("");
  }
  return (
    <div
      className="rg-search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <Search size={16} />
      <input
        type="text"
        aria-label="Search trace records"
        placeholder="Search shipment, run or lot"
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.currentTarget.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && matches[0]) pick(matches[0].id);
        }}
      />
      {q && (
        <button aria-label="Clear search" onClick={() => setQ("")}>
          <X size={15} />
        </button>
      )}
      {needle && open && (
        <div className="rg-menu">
          {matches.length ? (
            matches.map((n) => (
              <button key={n.id} onClick={() => pick(n.id)}>
                <n.icon size={15} />
                <span>{n.title}</span> <small>{n.kind}</small>
              </button>
            ))
          ) : (
            <p>No matching records</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function Graph(props: Props) {
  const [table, setTable] = useState(false);
  const { c, a, selected, select } = props;
  const rows = lanes(props);
  const nodes = catalog(props);
  const node = nodes.get(selected) || nodes.get(c.rootLotId);
  if (!node)
    return (
      <div className="panel rg-none">
        The selected lot has no record at this time.
      </div>
    );
  const common = { rows, active: node.id, c, a, select };
  return (
    <div className="panel rg-wrap">
      <div className="rg-toolbar">
        <Finder nodes={nodes} select={select} />
        <div className="rg-stats" aria-label="Bottles by relationship">
          <span>
            <strong>{count(a.trace.directUnits)}</strong> direct
          </span>
          <span>
            <strong>{count(a.trace.indirectUnits)}</strong> under review
          </span>
        </div>
        <div className="rg-group" aria-label="Trace display">
          <button aria-pressed={!table} onClick={() => setTable(false)}>
            <Network />
            Graph
          </button>
          <button aria-pressed={table} onClick={() => setTable(true)}>
            <List />
            Table
          </button>
        </div>
      </div>
      <div className="rg-grid">
        <div className="rg-main">
          {table ? (
            <RecordTable {...common} />
          ) : (
            <Canvas key={c.id + c.rootLotId} nodes={nodes} {...common} />
          )}
        </div>
        <Inspector
          key={c.id + c.rootLotId + node.id}
          {...props}
          node={node}
          nodes={nodes}
        />
      </div>
    </div>
  );
}
