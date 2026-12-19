import { describe, expect, it } from "vitest";
import { assumptions, simulate } from "../src/core/scenario";
import { replay, moments, clock } from "../src/core/timeline";
import { explain } from "../src/core/atlas";
import { analyze } from "../src/core/analysis";
import {
  sample,
  merge,
  late,
  receipts,
  resolution,
  correction,
} from "../src/core/import";

const at = (time: string) => "2026-12-14T" + time + ":00+02:00";
const initial = sample(0);
const full = merge(initial, late, at("14:00"));
const claims = merge(full, receipts, at("14:50"));
const accepted = merge(claims, resolution, at("15:25"));
const corrected = merge(accepted, correction, at("16:00"));
describe("Scenario isolation", () => {
  it("computes dispatch hold independently from stopping production", () => {
    const baseline = structuredClone(full);
    const p = { ...assumptions(), detectionAt: at("09:10") };
    expect(simulate(full, p)).toMatchObject({
      destinations: ["Harare"],
      held: 5800,
      outstanding: 4000,
      units: 9800,
    });
    expect(simulate(full, { ...p, interruptionAt: at("09:10") })).toMatchObject(
      { units: 4000, held: 0 },
    );
    expect(simulate(full, { ...p, delayMinutes: 5 })).toMatchObject({
      unitsShipped: 0,
      held: 9800,
    });
    expect(full).toEqual(baseline);
  });
  it("models cleaning, consumption, recovery and cost without creating evidence", () => {
    const before = structuredClone(claims);
    const p = assumptions();
    expect(simulate(claims, { ...p, cleaning: "confirmed" })).toMatchObject({
      units: 7800,
      indirect: 0,
    });
    const estimate = simulate(claims, {
      ...p,
      additionalRecovery: 50,
      unitCents: 250,
      consumptionG: { I4: 90_000 },
    });
    expect(estimate).toMatchObject({
      outstanding: 400,
      cost: 1000,
      gapG: -10_000,
    });
    expect(simulate(claims, p)).toMatchObject({ outstanding: 800, gapG: 0 });
    expect(claims).toEqual(before);
  });
  it("treats material for prevented runs as retained stock, not a gap", () => {
    const model = simulate(full, { ...assumptions(), interruptionAt: at("10:30") });
    // Runs C (300 kg) and D (80 kg) never start; their sugar stays in the silo.
    expect(model).toMatchObject({ units: 6000, retainedG: 380_000, gapG: 0 });
    expect(simulate(full, assumptions())).toMatchObject({ retainedG: 0, gapG: 0 });
  });
  it("produces no financial figure unless a cost per unit is entered", () => {
    expect(simulate(claims, assumptions()).cost).toBeNull();
    expect(simulate(claims, { ...assumptions(), unitCents: 100 }).cost).toBe(800);
  });
  it("validates out-of-range estimates", () => {
    expect(() =>
      simulate(initial, { ...assumptions(), additionalRecovery: 101 }),
    ).toThrow();
    expect(() =>
      simulate(initial, { ...assumptions(), interruptionAt: "invalid" }),
    ).toThrow();
  });
});
describe("Occurrence and capture replay", () => {
  it("shows late D in reconstructed history and withholds it from capture until 14:00", () => {
    expect(analyze(replay(full, at("13:00"))).mass.gapG).toBe(0);
    expect(analyze(replay(full, at("13:00"), "captured")).mass.gapG).toBe(
      80000,
    );
    expect(analyze(replay(full, at("14:00"), "captured")).mass.gapG).toBe(0);
    const group = moments(full, "captured").find(
      (m) => clock(m.time) === "14:00",
    );
    expect(group?.events.map((x) => x.id)).toEqual(["D", "I4", "S4"]);
  });
  it("uses older records until their corrections arrive", () => {
    const history = [initial, full, claims, accepted];
    const snapshot = replay(corrected, at("14:59"), "captured", history);
    expect(snapshot.evidence.find((e) => e.id === "E1X")?.state).toBe(
      "pending",
    );
    expect(analyze(snapshot).mass.gapG).toEqual(0);
    expect(analyze(snapshot).recovery.missing).toEqual(800);
    expect(
      analyze(replay(corrected, at("23:00"), "captured", history)).mass.gapG,
    ).toEqual(-10000);
    expect(snapshot.stale).toBe(true);
    expect(snapshot.tasks).toEqual([]);
  });
  it("recomputes all stages for all sample lots and does not assume missing inventory", () => {
    for (let i = 0; i < 3; i++) {
      const c = sample(i);
      const events = moments(c);
      expect(analyze(replay(c, events[0].time)).mass.gapG).toBeNull();
      for (const m of events)
        expect(() => analyze(replay(c, m.time))).not.toThrow();
      expect(analyze(replay(c, events.at(-1)!.time)).trace.directUnits).toEqual(
        analyze(c).trace.directUnits,
      );
    }
  });
});
describe("ATLAS deterministic answers", () => {
  it("ties indirect exposure to equipment, time, evidence and shipment", () => {
    const answer = explain(full, "path/B");
    expect(answer.sources).toEqual(
      expect.arrayContaining(["A", "T1", "B", "S2"]),
    );
    expect(answer.text).toContain("Exposure is unconfirmed");
    expect(answer.text).toContain("09:15");
    expect(explain(full, "asset:B").questions.length).toBeGreaterThan(0);
  });
  it("computes review and revision summaries from current records", () => {
    expect(explain(claims, "review").text).toContain("blocked");
    expect(explain(accepted, "review").text).toContain("can proceed");
    expect(explain(accepted, "changes", claims).text).toContain("800 → 0");
    expect(explain(initial, "balance").text).toContain("80 kg");
  });
});
