import { describe, expect, it } from "vitest";
import type { Actor, Case, Command } from "../src/contracts";
import { analyze } from "../src/core/analysis";
import { applyCommand } from "../src/core/commands";
import { late, receipts, resolution, sample } from "../src/core/import";

const now = "2026-12-19T08:00:00+02:00";
const coordinator: Actor = { projectId: "LOCAL", id: "coordinator", role: "coordinator" };
const reviewer: Actor = { ...coordinator, id: "reviewer", role: "reviewer" };
const investigator: Actor = { ...coordinator, id: "operator", role: "investigator" };
const act = (c: Case, cmd: Command, actor = coordinator) => applyCommand(c, cmd, actor, now);
const ready = () =>
  [late, receipts, resolution].reduce<Case>((c, file) => act(c, { type: "import", file }), sample(0));

const revoke = (evidenceId: string, reason = "Receipt photo belongs to another dock"): Command => ({
  type: "revokeEvidence",
  evidenceId,
  reason,
});

describe("Evidence and decision integrity", () => {
  it("lets a reviewer revoke an accepted item, invalidating readiness while keeping the trail", () => {
    const c = ready();
    expect(analyze(c).eligible).toBe(true);
    const verified = analyze(c);
    const next = act(c, revoke("E1"), reviewer);
    const e = next.evidence.find((x) => x.id === "E1")!;
    expect(e.state).toBe("pending");
    expect(e.verifiedBy).toBeUndefined();
    expect(analyze(next).eligible).toBe(false);
    expect(next.decisions.at(-1)).toMatchObject({
      action: "Evidence decision revoked",
      actor: "reviewer",
      revision: c.revision + 1,
    });
    expect(next.decisions.at(-1)!.reason).toContain("was accepted");
    // The earlier verdict remains in the trail; nothing is erased.
    expect(next.decisions.slice(0, -1)).toEqual(c.decisions);
    expect(verified).toEqual(analyze(c));
  });

  it("refuses revocation by non-reviewers, of pending items, or without a reason", () => {
    const c = ready();
    for (const actor of [coordinator, investigator])
      expect(() => act(c, revoke("E1"), actor)).toThrowError(
        expect.objectContaining({ code: "FORBIDDEN" }),
      );
    const pending = act(c, revoke("E1"), reviewer);
    expect(() => act(pending, revoke("E1"), reviewer)).toThrowError(
      expect.objectContaining({ code: "INVALID_RECORD" }),
    );
    expect(() => act(c, revoke("E1", "   "), reviewer)).toThrowError(
      expect.objectContaining({ code: "INVALID_RECORD" }),
    );
  });

  it("withdraws a pending review when evidence is revoked, and a closed exercise reopens", () => {
    const inReview = act(ready(), { type: "requestReview" });
    expect(inReview.phase).toBe("In review");
    const revoked = act(inReview, revoke("E2"), reviewer);
    expect(revoked.phase).toBe("Investigating");
    expect(() => act(revoked, { type: "sign", reason: "Signed" }, reviewer)).toThrow();

    const closed = act(inReview, { type: "sign", reason: "Reconciled" }, reviewer);
    expect(closed.phase).toBe("Exercise closed");
    const reopened = act(closed, revoke("E-B"), reviewer);
    expect(reopened.phase).toBe("Reopened");
    expect(reopened.decisions.map((d) => d.action)).toContain("Exercise closed");
  });

  it("re-accepting revoked evidence requires a reviewer other than the submitter and restores readiness", () => {
    const revoked = act(ready(), revoke("E1"), reviewer);
    const back = act(
      revoked,
      { type: "reviewEvidence", evidenceId: "E1", verdict: "accepted", reason: "Re-checked" },
      reviewer,
    );
    expect(analyze(back).eligible).toBe(true);
    expect(back.decisions.filter((d) => d.reason.startsWith("E1 "))).toHaveLength(2);
  });
});
