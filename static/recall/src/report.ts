import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import type { Case, Analysis } from "@/contracts";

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
  let page: PDFPage,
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
      " / " +
      c.rootLotId +
      " / " +
      c.phase +
      ". " +
      done +
      " of " +
      c.tasks.length +
      " linked tasks complete. " +
      count(r.verified) +
      " of " +
      count(r.shipped) +
      " dispatched bottles verified. " +
      count(r.missing) +
      " outstanding. Review checks " +
      (a.eligible && !c.stale ? "passed" : "blocked") +
      ".",
  );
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
  start();
  section("04   Duplicate evidence");
  table(
    ["Claim", "Assessment", "State"],
    [107, 315, 101],
    a.findings
      .filter((f) => f.rule === "duplicate")
      .map((f) => [
        f.subjectId,
        f.explanation + " " + f.path.join(" / "),
        f.resolved ? "Resolved" : "Open",
      ]),
  );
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
  section("07   Human review");
  para(
    a.checks
      .map((v) => v.label + " - " + (v.ok ? "pass" : "blocked"))
      .join("   /   "),
  );
  para(
    "Snapshot of accessible exercise records only. Unverified or disputed claims cannot substitute for distinct recovery evidence. Task status reflects the last available Jira check. Independent quality review remains required.",
  );
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    text(i + 1 + " / " + pages.length, 522, 814, 9, gray);
  });
  return pdf.save();
}
