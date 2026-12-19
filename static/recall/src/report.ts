import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import type { Case, Analysis } from "@/contracts";
import { accepted } from "@/core/findings";

export async function report(c: Case, a: Analysis, generated: Date) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.08, 0.15, 0.22),
    teal = rgb(0, 0.45, 0.39),
    gray = rgb(0.33, 0.39, 0.45),
    light = rgb(0.94, 0.96, 0.97),
    white = rgb(1, 1, 1);
  const chars = new Set(regular.getCharacterSet());
  const clean = (s: string) =>
    Array.from(s.replace(/\s+/g, " "), (ch) =>
      chars.has(ch.codePointAt(0)!) ? ch : "?",
    ).join("");
  const count = (n: number) => n.toLocaleString("en-US"),
    kg = (v: number | null) =>
      v === null ? "unknown" : count(v / 1000) + " kg";
  const pct = (v: number, max: number) =>
    max === 0 ? "-" : Math.floor((1000 * v) / max) / 10 + "%";
  const many = (n: number, one: string) => count(n) + " " + (n === 1 ? one : one + "s");
  let page!: PDFPage,
    y = 0;
  const text = (
    value: string,
    x: number,
    top: number,
    size = 10,
    color = ink,
    font = regular,
  ) => page.drawText(clean(value), { x, y: 842 - top, size, font, color });
  function start() {
    page = pdf.addPage([595, 842]);
    page.drawRectangle({ x: 0, y: 775, width: 595, height: 67, color: ink });
    text("RECALL   /   INVESTIGATION REPORT", 36, 30, 12, white, bold);
    text(
      c.id + "   /   REV " + c.revision + "   /   PLANT " + c.plantId,
      36,
      50,
      9,
      white,
    );
    text(
      generated.toISOString().replace("T", " ").slice(0, 19) + " UTC",
      435,
      30,
      9,
      white,
    );
    text("SYNTHETIC EXERCISE DATA", 435, 50, 8, rgb(0.6, 0.86, 0.8), bold);
    text(
      "SYNTHETIC EXERCISE     /     No safety certification or release authority",
      36,
      814,
      9,
      gray,
    );
    y = 87;
  }
  function section(label: string) {
    if (y > 700) start();
    y += 16;
    text(label, 36, y, 14, teal, bold);
    y += 13;
  }
  function wrap(s: string, width: number) {
    const lines: string[] = [];
    let line = "";
    for (const word of clean(s).split(" ")) {
      if (regular.widthOfTextAtSize(line + " " + word, 10) > width && line) {
        lines.push(line);
        line = "";
      }
      if (line) line += " ";
      for (const ch of word) {
        if (regular.widthOfTextAtSize(line + ch, 10) > width) {
          lines.push(line);
          line = "";
        }
        line += ch;
      }
    }
    return [...lines, line];
  }
  function table(labels: string[], widths: number[], rows: string[][]) {
    function header() {
      let x = 43;
      page.drawRectangle({
        x: 36,
        y: 842 - y - 22,
        width: 523,
        height: 22,
        color: light,
      });
      labels.forEach((s, i) => {
        text(s, x, y + 15, 9, gray, bold);
        x += widths[i];
      });
      y += 22;
    }
    if (!rows.length) rows = [["None recorded"]];
    header();
    for (const row of rows) {
      const cells = row.map((s, i) => wrap(s, widths[i] - 16));
      let n = Math.max(...cells.map((v) => v.length));
      while (n) {
        if (y + Math.min(655, n * 13 + 12) > 787) {
          start();
          header();
        }
        const chunk = Math.min(n, Math.floor((787 - y - 12) / 13));
        let x = 43;
        cells.forEach((lines, i) => {
          lines.splice(0, chunk).forEach((s, j) => text(s, x, y + 15 + j * 13));
          x += widths[i];
        });
        y += chunk * 13 + 12;
        n -= chunk;
        page.drawLine({
          start: { x: 36, y: 842 - y },
          end: { x: 559, y: 842 - y },
          color: light,
          thickness: 1,
        });
      }
    }
    y += 10;
  }
  function para(s: string) {
    for (const line of wrap(s, 520)) {
      if (y > 765) start();
      y += 14;
      text(line, 36, y);
    }
    y += 12;
  }
  const { mass: m, recovery: r, trace: t } = a;
  const open = a.findings.filter((f) => !f.resolved);
  const done = c.tasks.filter((t) => t.done && t.sync === "current").length;
  start();
  text("Executive summary", 36, y + 17, 21, ink, bold);
  y += 26;
  para(
    c.title +
      " / root lot " +
      c.rootLotId +
      " / phase " +
      c.phase +
      " / revision " +
      c.revision +
      ".",
  );
  // Closure decision callout: the three facts a reviewer weighs together.
  {
    const tasksOk = c.tasks.length > 0 && done === c.tasks.length && !c.stale;
    const blocked = !(a.eligible && !c.stale);
    const red = rgb(0.7, 0.23, 0.16);
    const top = y;
    page.drawRectangle({
      x: 36,
      y: 842 - top - 118,
      width: 523,
      height: 118,
      borderColor: blocked ? red : teal,
      borderWidth: 1.2,
      color: blocked ? rgb(0.99, 0.97, 0.96) : rgb(0.95, 0.98, 0.97),
    });
    text("CLOSURE DECISION", 48, top + 20, 9, gray, bold);
    text(blocked ? "BLOCKED" : "READY FOR HUMAN REVIEW", 150, top + 20, 9, blocked ? red : teal, bold);
    const facts: [string, string, string, boolean][] = [
      [
        "Jira follow-ups",
        c.tasks.length ? pct(done, c.tasks.length) : "None",
        c.tasks.length ? done + " of " + many(c.tasks.length, "task") + " done" : "No linked tasks",
        tasksOk,
      ],
      ["Material balance", kg(m.gapG), m.balanced ? "unaccounted, within tolerance" : "unaccounted", m.balanced],
      [
        "Distinct recovery evidence",
        r.missing ? many(r.missing, "bottle") : pct(r.verified, r.shipped),
        count(r.verified) + " of " + count(r.shipped) + " verified (" + pct(r.verified, r.shipped) + ")",
        r.missing === 0,
      ],
    ];
    facts.forEach(([label, value, detail, ok], i) => {
      const x = 48 + i * 172;
      text(label, x, top + 42, 8.5, gray, bold);
      text(value, x, top + 64, 17, ok ? ink : red, bold);
      text(detail, x, top + 80, 8.5, gray);
    });
    const headline = !blocked
      ? "Evidence supports a request for independent human review. RECALL cannot certify safety."
      : tasksOk && m.balanced && r.missing > 0
        ? "Every Jira task is done and every kilogram is accounted for, yet " +
          many(r.missing, "bottle") +
          " still lack distinct recovery evidence."
        : "Blocked by: " + a.checks.filter((v) => !v.ok).map((v) => v.label.toLowerCase()).join(", ") + ".";
    wrap(headline, 430).slice(0, 2).forEach((line, j) => text(line, 48, top + 100 + j * 12, 10, ink, bold));
    y = top + 130;
  }
  section("01   Material reconciliation");
  table(
    ["Received", "Consumption", "Stock", "Waste", "Gap"],
    [103, 115, 100, 95, 110],
    [[m.receivedG, m.usedG, m.stockG, m.wasteG, m.gapG].map(kg)],
  );
  para(
    "Gap = received - consumption - stock - waste. Tolerance: " +
      c.toleranceG +
      " g. Missing measurements remain unknown.",
  );
  section("02   Exposure by production run");
  para(
    count(t.directUnits) +
      " bottles directly linked. " +
      count(t.indirectUnits) +
      " more under review. A shared asset alone does not establish contamination.",
  );
  table(
    ["Run", "Asset", "Output lot", "Link", "Bottles"],
    [82, 92, 117, 134, 98],
    c.runs
      .filter((v) => t.direct.includes(v.runId) || t.indirect.includes(v.runId))
      .map((v) => [
        v.runId,
        v.assetId,
        v.outputLot,
        t.direct.includes(v.runId) ? "Direct" : "Potential",
        count(v.outputUnits),
      ]),
  );
  const assets = a.findings.filter((f) => f.rule === "asset" || f.rule === "overlap");
  if (assets.length) {
    para("Production and equipment relationships");
    table(
      ["Relationship", "Basis", "State"],
      [150, 290, 83],
      assets.map((f) => [f.title, f.explanation, f.resolved ? "Resolved" : "Open"]),
    );
  }
  section("03   Distribution and recovery");
  table(
    ["Shipment", "Destination", "Sent", "Verified", "Outstanding"],
    [93, 150, 85, 90, 105],
    r.rows.map((v) => [
      v.shipment.shipmentId,
      v.shipment.destinationId,
      count(v.shipment.units),
      count(v.verified),
      count(v.missing),
    ]),
  );
  para(
    "Verified recovery: " +
      count(r.verified) +
      " of " +
      count(r.shipped) +
      " dispatched bottles (" +
      pct(r.verified, r.shipped) +
      ", truncated). Credit requires distinct, independently reviewed receipts and is capped at dispatch.",
  );
  section("04   Evidence conflicts");
  const duplicates = a.findings.filter((f) => f.rule === "duplicate");
  if (!duplicates.length) para("No duplicate or conflicting receipt claims.");
  for (const f of duplicates) {
    para(f.title + " / " + (f.resolved ? "resolved" : "open") + ". " + f.explanation + " Required action: " + f.action);
    const [, ownerId, otherId] = f.path;
    table(
      ["Receipt", "Issuer / reference", "Shipment", "Destination", "Claimed", "Review", "Credit"],
      [58, 92, 62, 82, 75, 77, 77],
      [ownerId, otherId]
        .map((id) => c.receipts.find((v) => v.id === id))
        .filter((v): v is NonNullable<typeof v> => !!v)
        .map((v, i) => {
          const s = c.shipments.find((x) => x.shipmentId === v.shipmentId);
          const e = c.evidence.find((x) => x.id === v.evidenceId);
          const credit = i === 0 && accepted(c, v.id, v.evidenceId) ? Math.min(v.units, s?.units ?? v.units) : 0;
          return [v.id, v.issuerId + " / " + v.reference, v.shipmentId, s?.destinationId ?? "unknown", count(v.units), e?.state ?? "none", count(credit)];
        }),
    );
  }
  section("05   Outstanding findings");
  table(
    ["Finding", "Owner", "Required action"],
    [175, 125, 223],
    open.map((f) => [f.title, f.owner, f.action]),
  );
  section("06   Jira task references");
  table(
    ["Issue", "Summary", "Status"],
    [105, 310, 108],
    c.tasks.map((v) => [
      v.key || "Unavailable",
      v.summary,
      v.sync !== "current" ? v.sync : v.done ? "Done" : "Open",
    ]),
  );
  section("07   Review restrictions");
  table(
    ["Check", "State", "Detail"],
    [140, 70, 313],
    a.checks.map((v) => [v.label, v.ok ? "Pass" : "Blocked", v.detail]),
  );
  para(
    "Snapshot of accessible exercise records only. Unverified or disputed claims cannot substitute for distinct recovery evidence. Task status reflects the last available Jira check. Independent quality review remains required.",
  );
  section("08   Source references");
  const all = [
    ...c.lots.map((v) => [v.lotId, "Lot", v] as const),
    ...c.inputs.map((v) => [v.inputId, "Input", v] as const),
    ...c.runs.map((v) => [v.runId, "Production run", v] as const),
    ...c.cleanings.map((v) => [v.id, "Cleaning", v] as const),
    ...c.dispositions.map((v) => [v.id, "Stock / waste", v] as const),
    ...c.shipments.map((v) => [v.shipmentId, "Shipment", v] as const),
    ...c.receipts.map((v) => [v.id, "Receipt", v] as const),
    ...c.evidence.map((v) => [v.id, "Evidence", v] as const),
  ];
  const cited = new Set(open.flatMap((f) => [...f.sources, ...f.path]));
  const stamp = (v?: string) => (v ? v.replace("T", " ").slice(0, 16) : "-");
  table(
    ["Record", "Type", "Occurred", "Captured", "Rev", "Cited by"],
    [64, 80, 88, 88, 32, 171],
    all
      .filter(([id]) => cited.has(id))
      .map(([id, type, v]) => [
        id,
        type,
        stamp(v.occurredAt),
        stamp(v.capturedAt),
        String(v.revision ?? "-"),
        open
          .filter((f) => f.sources.includes(id) || f.path.includes(id))
          .map((f) => f.title)
          .join("; "),
      ]),
  );
  para(
    "Records cited by open findings, with the import revision that introduced them. Times are local plant time as recorded in the source files.",
  );
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    text(i + 1 + " / " + pages.length, 522, 814, 9, gray);
  });
  return pdf.save();
}
