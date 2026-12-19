import { it, expect, vi } from "vitest";
import { steps } from "../static/recall/src/Guide";
import { sample, late, receipts } from "../src/core/import";
import { applyCommand } from "../src/core/commands";
import { analyze } from "../src/core/analysis";
import type { Actor, Case, ImportFile } from "../src/contracts";

const actor: Actor = { projectId: "LOCAL", id: "coord", role: "coordinator" };
const add = (c: Case, file: ImportFile) =>
  applyCommand(c, { type: "import", file }, actor, "2026-12-15T08:00:00+02:00");
const nav = { go: vi.fn(), open: vi.fn() };
const done = (c: Case, seen: string[]) =>
  steps(c, analyze(c), seen, nav).map((s) => s.done);

it("completes guide steps only from real case state and opened screens", () => {
  const base = sample(0);
  expect(done(base, []).filter(Boolean)).toHaveLength(2);
  // Opening Material Balance alone does not import anything.
  expect(done(base, ["mass"])).toEqual([true, true, true, false, false, false, false, false, false, false]);
  const withLate = add(base, late);
  const list = steps(withLate, analyze(withLate), ["mass", "trace"], nav);
  expect(list[3].done).toBe(true);
  expect(list[4]).toMatchObject({ title: "Discover Run D and shipment S4", done: true });
  const withReceipts = add(withLate, receipts);
  const final = steps(withReceipts, analyze(withReceipts), ["mass", "trace", "factory", "distribution", "decision", "popup:review"], nav);
  expect(final.every((s) => s.done)).toBe(true);
  expect(final[7].title).toBe("Discover duplicate receipt · R1");
  expect(final[8].title).toBe("Identify the outstanding 800 bottles");
});

it("routes each step to a real screen", () => {
  const c = sample(0);
  for (const s of steps(c, analyze(c), [], nav)) s.act();
  expect(nav.go).toHaveBeenCalledWith("mass");
  expect(nav.open).toHaveBeenCalledWith("import");
  expect(nav.open).toHaveBeenCalledWith("review");
});
