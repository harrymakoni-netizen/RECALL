import type { Actor, Case, Command, ErrorCode } from "../contracts";
import { analyze } from "./analysis";
import { merge, authorizeImport } from "./import";
function fail(code: ErrorCode, message: string): never {
  throw Object.assign(new Error(message), { code });
}
function requireValue(value: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 500)
    fail(
      "INVALID_RECORD",
      "Enter a reason or summary of up to 500 characters.",
    );
  return value.trim();
}

export function applyCommand(
  c: Case,
  command: Command,
  actor: Actor,
  now: string,
): Case {
  const reviewer = actor.role === "reviewer";
  const coordinator = actor.role === "coordinator";
  const local = c.projectId === "LOCAL";
  function allow(condition: boolean) {
    if (!condition)
      fail(
        "FORBIDDEN",
        "This operation requires additional project permissions.",
      );
  }
  allow(
    !!actor.id &&
      c.projectId === actor.projectId &&
      ["reviewer", "coordinator", "investigator"].includes(actor.role),
  );
  let next = structuredClone(c);
  let action = "",
    reason = "";
  const revision = c.revision + 1;
  switch (command.type) {
    case "import": {
      allow(coordinator || actor.role === "investigator");
      try {
        const file = authorizeImport(command.file, actor.id, c);
        if (!coordinator)
          allow(
            Object.keys(file).every((k) =>
              [
                "plantId",
                "schema",
                "importId",
                "evidence",
                "receipts",
              ].includes(k),
            ),
          );
        next = merge(c, file, now);
        if (next.revision === c.revision) return c;
        action = file.correction ? "Records corrected" : "Records imported";
        reason = file.importId;
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === "FORBIDDEN"
        )
          throw error;
        fail(
          "INVALID_RECORD",
          error instanceof Error ? error.message : "Invalid records",
        );
      }
      break;
    }
    case "root":
      allow(coordinator);
      if (!c.lots.some((l) => l.lotId === command.lotId))
        fail("INVALID_RECORD", "Unknown lot");
      if (c.rootLotId === command.lotId) return c;
      next.rootLotId = command.lotId;
      action = "Source lot changed";
      reason = command.lotId;
      break;
    case "tolerance":
      allow(coordinator);
      if (!Number.isSafeInteger(command.grams) || command.grams < 0)
        fail("INVALID_RECORD", "Use a non-negative whole number of grams.");
      if (c.toleranceG === command.grams) return c;
      next.toleranceG = command.grams;
      action = "Tolerance changed";
      reason = command.grams + " g";
      break;
    case "task": {
      allow(coordinator && local);
      const f = analyze(c).findings.find(
        (f) => f.id === command.findingId && !f.resolved,
      );
      if (!f || f.rule === "task")
        fail("INVALID_RECORD", "Choose an open finding.");
      if (c.tasks.some((t) => t.findingId === f.id)) return c;
      next.tasks.push({
        key: "SIM-" + c.id.slice(3) + "-" + (c.tasks.length + 1),
        summary: requireValue(command.summary),
        findingId: f.id,
        done: false,
        sync: "current",
      });
      action = "Sample follow-up added";
      reason = command.summary;
      break;
    }
    case "status": {
      allow(local && coordinator);
      const task = next.tasks.find((t) => t.key === command.key);
      if (!task || task.sync !== "current" || typeof command.done !== "boolean")
        fail("INVALID_RECORD", "Task unavailable");
      if (task.done === command.done) return c;
      task.done = command.done;
      action = task.done ? "Sample task completed" : "Sample task reopened";
      reason = task.key;
      break;
    }
    case "relink": {
      allow(local && coordinator);
      const task = next.tasks.find(
        (t) => t.findingId === command.findingId && t.sync !== "current",
      );
      if (
        !task ||
        !/^SIM-[\w-]+$/.test(command.key) ||
        next.tasks.some((t) => t !== task && t.key === command.key)
      )
        fail("INVALID_RECORD", "Cannot link this sample key.");
      task.key = command.key;
      task.sync = "current";
      task.done = false;
      action = "Sample task relinked";
      reason = task.key;
      break;
    }
    case "refresh":
      allow(local);
      return { ...c, lastSync: now, stale: false };
    case "reviewEvidence": {
      allow(reviewer);
      const e = next.evidence.find((e) => e.id === command.evidenceId);
      if (
        !e ||
        e.state !== "pending" ||
        !["accepted", "rejected"].includes(command.verdict)
      )
        fail("INVALID_RECORD", "Select pending evidence.");
      allow(actor.id !== e.submittedBy);
      e.state = command.verdict;
      e.reason = requireValue(command.reason);
      e.verifiedBy = actor.id;
      e.revision = revision;
      e.capturedAt = now;
      action = "Evidence " + command.verdict;
      reason = e.id + " · " + e.reason;
      break;
    }
    case "revokeEvidence": {
      // A decision can be withdrawn but never erased: the earlier verdict
      // stays in the decision trail and any pending review is invalidated.
      allow(reviewer);
      const e = next.evidence.find((e) => e.id === command.evidenceId);
      if (!e || e.state === "pending")
        fail("INVALID_RECORD", "Select reviewed evidence.");
      const previous = e.state;
      e.state = "pending";
      e.reason = requireValue(command.reason);
      delete e.verifiedBy;
      e.revision = revision;
      e.capturedAt = now;
      action = "Evidence decision revoked";
      reason = e.id + " · was " + previous + " · " + e.reason;
      break;
    }
    case "requestReview":
      allow(coordinator || reviewer);
      if (
        c.phase === "In review" ||
        c.phase === "Exercise closed" ||
        c.stale ||
        !analyze(c).eligible
      )
        fail("INVALID_RECORD", "Resolve outstanding checks before review.");
      next.phase = "In review";
      action = "Independent review requested";
      reason = "Revision " + c.revision;
      break;
    case "sign":
      allow(
        reviewer &&
          !c.evidence.some((e) => e.submittedBy === actor.id) &&
          c.decisions.at(-1)?.actor !== actor.id,
      );
      if (
        c.decisions.at(-1)?.revision !== c.revision ||
        c.decisions.at(-1)?.action !== "Independent review requested" ||
        c.phase !== "In review" ||
        c.stale ||
        !analyze(c).eligible
      )
        fail("INVALID_RECORD", "No current review available.");
      action = "Exercise closed";
      reason = requireValue(command.reason);
      next.phase = "Exercise closed";
      break;
    case "reopen":
      // Withdraws a pending review or revokes a closed exercise. The signed
      // decision stays in the trail; only the phase and a new revision change.
      allow(coordinator || reviewer);
      if (c.phase !== "In review" && c.phase !== "Exercise closed")
        fail("INVALID_RECORD", "Only a review or closed exercise can reopen.");
      action =
        c.phase === "In review" ? "Review withdrawn" : "Exercise reopened";
      reason = requireValue(command.reason);
      next.phase = "Reopened";
      break;
    default:
      fail("INVALID_RECORD", "Unknown operation");
  }
  if (!["requestReview", "sign", "reopen"].includes(command.type))
    next.phase =
      c.phase === "Exercise closed" || c.phase === "Reopened"
        ? "Reopened"
        : "Investigating";
  next.revision = revision;
  next.decisions = [
    ...c.decisions,
    {
      actor: actor.id,
      revision,
      previousRevision: c.revision,
      action,
      reason,
      time: now,
    },
  ];
  return next;
}
