import { it, expect, vi, afterEach } from "vitest";
import { observeJira } from "../static/recall/src/sync";
import { sample, merge, late, receipts } from "../src/core/import";
import { analyze } from "../src/core/analysis";
import { report } from "../static/recall/src/report";
import { PDFDocument } from "pdf-lib";
afterEach(() => {
  vi.useRealTimers();
});
function setup() {
  vi.useFakeTimers();
  const win = Object.assign(new EventTarget(), {
    setInterval,
    clearInterval,
  }) as unknown as Window;
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const refresh = vi.fn(async () => {});
  const stop = observeJira(win, doc as unknown as Document, refresh);
  return { refresh, win, doc, stop };
}
it("only polls visible frames and removes listeners on cleanup", async () => {
  const { doc, stop, refresh } = setup();
  doc.visibilityState = "hidden";
  await vi.advanceTimersByTimeAsync(120000);
  expect(refresh).not.toHaveBeenCalled();
  doc.visibilityState = "visible";
  doc.dispatchEvent(new Event("visibilitychange"));
  expect(refresh).toHaveBeenCalledTimes(1);
  stop();
  await vi.advanceTimersByTimeAsync(120000);
  expect(refresh).toHaveBeenCalledTimes(1);
});
it("coalesces focus and timer events while sync is pending", async () => {
  const { win, refresh, stop } = setup();
  refresh.mockImplementationOnce(() => new Promise<void>(() => {}));
  win.dispatchEvent(new Event("focus"));
  expect(refresh).not.toHaveBeenCalled();
  vi.advanceTimersByTime(21000);
  win.dispatchEvent(new Event("focus"));
  vi.advanceTimersByTime(120000);
  expect(refresh).toHaveBeenCalledTimes(1);
  stop();
});
it("refreshes on minute cadence with focus cooldown", async () => {
  const { win, refresh, stop } = setup();
  await vi.advanceTimersByTimeAsync(120000);
  win.dispatchEvent(new Event("focus"));
  expect(refresh).toHaveBeenCalledTimes(2);
  stop();
});
it("renders a paginated report without altering evidence", async () => {
  const date = new Date("2026-12-15T10:00:00Z");
  const c = merge(
    merge(sample(0), late, date.toISOString()),
    receipts,
    date.toISOString(),
  );
  const before = structuredClone(c);
  const doc = await PDFDocument.load(await report(c, analyze(c), date));
  expect(doc.getPageCount()).toBeGreaterThanOrEqual(2);
  expect(c).toEqual(before);
});
it("opens the same-app ATLAS agent in Rovo with project and case context only", async () => {
  const open = vi.fn();
  vi.doMock("@forge/bridge", () => ({ rovo: { open } }));
  try {
    const { launchAtlas } = await import("../static/recall/src/Rovo");
    await launchAtlas("RC-014", "RCL");
    expect(open).toHaveBeenCalledWith({
      type: "forge",
      agentName: "ATLAS",
      agentKey: "atlas",
      prompt: expect.stringContaining("Jira project RCL, investigation RC-014"),
    });
  } finally {
    vi.doUnmock("@forge/bridge");
  }
});
it("passes a specific question to ATLAS in Rovo without adding record data", async () => {
  const open = vi.fn();
  vi.doMock("@forge/bridge", () => ({ rovo: { open } }));
  try {
    const { launchAtlas } = await import("../static/recall/src/Rovo");
    await launchAtlas("RC-014", "RCL", "Which receipt was duplicated?");
    const prompt: string = open.mock.calls[0][0].prompt;
    expect(prompt.startsWith("Which receipt was duplicated?")).toBe(true);
    expect(prompt).toContain("investigation RC-014");
    expect(prompt).not.toMatch(/R1X|9,?800|Gweru/);
  } finally {
    vi.doUnmock("@forge/bridge");
  }
});
it("formats progress without overstating it and inflects counts", async () => {
  const { percent, plural } = await import("../static/recall/src/common");
  expect(percent(9000, 9800)).toBe("91.8%");
  expect(percent(2, 3)).toBe("66.6%");
  expect(percent(9799, 9800)).toBe("99.9%");
  expect(percent(1, 1)).toBe("100%");
  expect(percent(0, 0)).toBe("—");
  expect(plural(1, "shipment")).toBe("1 shipment");
  expect(plural(800, "bottle")).toBe("800 bottles");
  expect(plural(1, "active investigation")).toBe("1 active investigation");
});
