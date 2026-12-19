// Case operations for Forge. Every write is a compare-and-swap commit of the
// next immutable revision (see adapters/store.ts). There is no lease: a lost
// race returns STALE_REVISION and the user reloads.
import type { Case, Command, FollowUpPreview, Task } from "../contracts";
import { applyCommand } from "../core/commands";
import { followUpDraft, followUpMarker } from "../core/followup";
import type { Access } from "../adapters/access";
import {
  assignable,
  findByOperation,
  issueBody,
  issueInfo,
  issueProperty,
  issueKeyPattern,
  postIssue,
  taskMetadata,
  type IssueInfo,
} from "../adapters/jira";
import {
  commit,
  fail,
  forbidden,
  linkIssue,
  read,
  stale,
} from "../adapters/store";

export const now = () => new Date().toISOString();
/** An unconfirmed creation can be released only after this much time, so
 * that Jira's search index has caught up with any issue that was created. */
export const RELEASE_AFTER_MS = 120_000;

/** Reads linked issues as the current user. Never persists anything and never
 * returns details of issues the user cannot see. */
export async function inspectTasks(c: Case, a: Access): Promise<Case> {
  let changed = false;
  const tasks = await Promise.all(
    c.tasks.map(async (t): Promise<Task> => {
      if (t.sync === "unconfirmed") return t;
      const info = t.issueId || t.key
        ? await issueInfo(a.scope.projectId, t.issueId || t.key)
        : null;
      if (!info) {
        if (t.sync !== "missing") changed = true;
        return {
          findingId: t.findingId,
          key: "",
          summary: "Link unavailable",
          done: false,
          sync: "missing",
          ...(t.operationId ? { operationId: t.operationId } : {}),
        };
      }
      if (
        t.done !== info.done ||
        t.key !== info.key ||
        t.sync !== "current" ||
        t.status !== info.status ||
        t.assignee !== info.assignee
      )
        changed = true;
      return toTask(t.findingId, info, t.operationId);
    }),
  );
  return { ...c, tasks, stale: changed || c.stale };
}

function toTask(findingId: string, info: IssueInfo, operationId?: string): Task {
  return {
    findingId,
    key: info.key,
    issueId: info.id,
    summary: info.summary,
    done: info.done,
    status: info.status,
    ...(info.assignee ? { assignee: info.assignee } : {}),
    url: info.url,
    sync: "current",
    ...(operationId ? { operationId } : {}),
  };
}

export function history(
  c: Case,
  actor: string,
  tasks: Task[],
  action: string,
  reason: string,
): Case {
  const revision = c.revision + 1;
  const time = now();
  return {
    ...c,
    tasks,
    revision,
    lastSync: time,
    stale: false,
    phase: ["Exercise closed", "Reopened"].includes(c.phase)
      ? "Reopened"
      : "Investigating",
    decisions: [
      ...c.decisions,
      { actor, revision, previousRevision: c.revision, time, action, reason },
    ],
  };
}

/** Re-reads the latest revision and applies `change` to it, retrying a lost
 * race a bounded number of times. Used only for idempotent follow-ups such
 * as recording a Jira outcome after a reservation. */
async function commitLatest(
  a: Access,
  caseId: string,
  change: (c: Case) => Case | null,
): Promise<Case> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const latest = await read(a.scope, caseId);
    const next = change(latest);
    if (!next) return latest;
    try {
      return await commit(a.scope, latest, next);
    } catch (error) {
      if ((error as { code?: string }).code !== "STALE_REVISION") throw error;
    }
  }
  return stale();
}

function requireWrites(a: Access) {
  if (a.role !== "coordinator") forbidden();
  if (!a.config?.jira.writes || !a.config.jira.issueTypeId)
    fail(
      "NOT_CONFIGURED",
      "Jira follow-up creation is disabled for this project. A project administrator can enable it in RECALL settings.",
    );
  if (!a.permissions.create)
    fail("FORBIDDEN", "Jira does not allow you to create issues in this project.");
}

export async function previewFollowUp(
  c: Case,
  a: Access,
  findingId: string,
  operationId: string,
): Promise<FollowUpPreview> {
  const draft = followUpDraft(c, findingId);
  if (!draft) fail("INVALID_RECORD", "Select an open finding.");
  let blocked: string | undefined;
  let fields: FollowUpPreview["fields"] = [];
  let issueType: FollowUpPreview["issueType"] = null;
  try {
    requireWrites(a);
    const meta = await taskMetadata(
      a.scope.projectId,
      a.projectKey,
      a.config!.jira.issueTypeId!,
    );
    fields = meta.fields;
    issueType = { id: meta.issueTypeId, name: meta.issueTypeName };
  } catch (error) {
    blocked = (error as Error).message;
  }
  if (c.tasks.some((t) => t.findingId === findingId))
    blocked = "A follow-up already exists for this finding.";
  return {
    findingId,
    operationId,
    marker: draft.marker,
    summary: draft.summary,
    project: { id: a.scope.projectId, key: a.projectKey },
    issueType,
    sections: draft.sections,
    suggestedRole: draft.suggestedRole,
    fields,
    writesEnabled: !!a.config?.jira.writes,
    ...(blocked ? { blocked } : {}),
  };
}

export async function createFollowUp(
  c: Case,
  a: Access,
  cmd: Extract<Command, { type: "task" }>,
): Promise<Case> {
  requireWrites(a);
  if (!/^[0-9a-f-]{36}$/i.test(cmd.operationId))
    fail("INVALID_RECORD", "A fresh operation ID is required.");
  const draft = followUpDraft(c, cmd.findingId);
  if (!draft) fail("INVALID_RECORD", "Select an open finding.");
  if (c.tasks.some((t) => t.findingId === cmd.findingId))
    fail("INVALID_RECORD", "A follow-up already exists. Reconcile its link.");
  const meta = await taskMetadata(
    a.scope.projectId,
    a.projectKey,
    a.config!.jira.issueTypeId!,
  );
  if (cmd.assignee) {
    if (!a.permissions.assign)
      fail("FORBIDDEN", "Jira does not allow you to assign issues here.");
    if (!(await assignable(a.projectKey, cmd.assignee)))
      fail("INVALID_RECORD", "That user cannot be assigned issues in this project.");
  }
  const link = {
    caseId: c.id,
    findingId: cmd.findingId,
    operationId: cmd.operationId,
    projectId: a.scope.projectId,
  };
  // Validate every field before reserving, so a local error never leaves a
  // dangling reservation.
  const body = issueBody({
    draft,
    summary: cmd.summary,
    meta,
    values: cmd.fields,
    assignee: cmd.assignee,
    link,
  });
  const pending: Task = {
    findingId: cmd.findingId,
    key: "",
    summary: body.fields.summary,
    done: false,
    sync: "unconfirmed",
    operationId: cmd.operationId,
    reservedAt: now(),
  };
  // The reservation is a CAS commit: concurrent requests for the same
  // revision cannot both reserve, so at most one POST is issued.
  await commit(
    a.scope,
    c,
    history(c, a.actor.id, [...c.tasks, pending], "Jira submission pending", cmd.findingId),
  );
  const outcome = await postIssue(body); // UNCONFIRMED propagates; reservation stays.
  if ("rejected" in outcome) {
    await commitLatest(a, c.id, (latest) =>
      latest.tasks.some((t) => t.operationId === cmd.operationId)
        ? history(
            latest,
            a.actor.id,
            latest.tasks.filter((t) => t.operationId !== cmd.operationId),
            "Jira rejected request",
            cmd.findingId,
          )
        : null,
    );
    return fail("INVALID_RECORD", "Jira rejected creation · " + outcome.rejected);
  }
  return linkCreated(a, c.id, cmd.findingId, cmd.operationId, outcome.created.id);
}

async function linkCreated(
  a: Access,
  caseId: string,
  findingId: string,
  operationId: string | undefined,
  issueId: string,
  action = "Jira task linked",
) {
  const info = await issueInfo(a.scope.projectId, issueId);
  if (!info)
    fail(
      "UNCONFIRMED",
      "Jira created the issue but it is not yet readable. Use Reconcile in a moment.",
    );
  await linkIssue(a.scope, info.id, { projectId: a.scope.projectId, caseId, findingId });
  return commitLatest(a, caseId, (latest) => {
    const index = latest.tasks.findIndex(
      (t) =>
        t.findingId === findingId &&
        (t.sync !== "current" || (operationId && t.operationId === operationId)),
    );
    if (index === -1) return null;
    if (latest.tasks[index].sync === "current" && latest.tasks[index].issueId === info.id)
      return null;
    const tasks = latest.tasks.slice();
    tasks[index] = toTask(findingId, info, operationId);
    // Record the finding, never the issue key: decisions are visible to
    // users who may not be able to see the issue.
    return history(latest, a.actor.id, tasks, action, findingId);
  });
}

/** Finds an unconfirmed creation through its correlation property. */
export async function reconcile(c: Case, a: Access, findingId: string) {
  if (a.role !== "coordinator") forbidden();
  const task = c.tasks.find((t) => t.findingId === findingId && t.sync === "unconfirmed");
  if (!task?.operationId) fail("INVALID_RECORD", "No unconfirmed creation to reconcile.");
  const found = await findByOperation(a.scope.projectId, task.operationId);
  if (!found.length)
    fail(
      "INVALID_RECORD",
      "No Jira issue carries this request yet. Try again shortly. After two minutes you can release the reservation.",
    );
  const [first] = found.sort((x, y) => Number(x.id) - Number(y.id));
  return linkCreated(
    a,
    c.id,
    findingId,
    task.operationId,
    first.id,
    found.length > 1 ? "Jira task reconciled · duplicates found" : "Jira task reconciled",
  );
}

/** Releases a reservation only after Jira confirms no issue carries it. */
export async function release(c: Case, a: Access, findingId: string) {
  if (a.role !== "coordinator") forbidden();
  const task = c.tasks.find((t) => t.findingId === findingId && t.sync === "unconfirmed");
  if (!task?.operationId) fail("INVALID_RECORD", "No unconfirmed creation to release.");
  const age = Date.now() - Date.parse(task.reservedAt ?? "");
  if (!(age >= RELEASE_AFTER_MS))
    fail("INVALID_RECORD", "Wait two minutes after the request before releasing it.");
  if ((await findByOperation(a.scope.projectId, task.operationId)).length)
    fail("INVALID_RECORD", "Jira has this issue. Reconcile instead of releasing.");
  return commit(
    a.scope,
    c,
    history(
      c,
      a.actor.id,
      c.tasks.filter((t) => t !== task),
      "Jira reservation released",
      findingId + " · no issue found for " + task.operationId,
    ),
  );
}

/** Links an existing issue by key. It must sit in this project and carry the
 * finding's marker or correlation property. */
export async function relink(
  c: Case,
  inspected: Case,
  a: Access,
  findingId: string,
  key: string,
) {
  if (a.role !== "coordinator") forbidden();
  // "Missing" is judged from the user's live view; the repair is applied to
  // the stored tasks (same order) so no redacted placeholder is persisted.
  const index = inspected.tasks.findIndex(
    (t) => t.findingId === findingId && t.sync !== "current",
  );
  if (index === -1) fail("INVALID_RECORD", "No pending issue to relink.");
  const info = await issueInfo(a.scope.projectId, issueKeyPattern.parse(key));
  const property = info && (await issueProperty(info.id));
  const marked =
    !!info &&
    (info.summary.startsWith(followUpMarker(c, findingId)) ||
      (property?.caseId === c.id && property.findingId === findingId));
  if (!info || !marked)
    fail(
      "INVALID_RECORD",
      "No accessible Jira issue in this project with the required case and finding marker.",
    );
  if (c.tasks.some((t, i) => i !== index && t.issueId === info.id))
    fail("INVALID_RECORD", "That issue is already linked to another finding.");
  await linkIssue(a.scope, info.id, { projectId: a.scope.projectId, caseId: c.id, findingId });
  // Persist only the stored tasks plus this repair; never write redacted
  // placeholders for other inaccessible issues.
  const tasks = c.tasks.slice();
  tasks[index] = toTask(findingId, info, c.tasks[index].operationId);
  return commit(a.scope, c, history(c, a.actor.id, tasks, "Jira task relinked", findingId));
}

/** Applies a domain command through the pure engine and commits it. */
export async function apply(saved: Case, inspected: Case, a: Access, cmd: Command) {
  if (inspected.stale)
    fail("STALE_REVISION", "Refresh Jira links and resolve unavailable tasks first.");
  return commit(a.scope, saved, applyCommand(saved, cmd, a.actor, now()));
}

/** Persists the user's view of linked issue state as a new revision when it
 * changed. Missing links stay unresolved until relinked. */
export async function refresh(saved: Case, inspected: Case, a: Access) {
  if (!inspected.stale) return { ...inspected, lastSync: now() };
  if (inspected.tasks.some((t) => t.sync === "missing")) return inspected;
  const next = history(saved, a.actor.id, inspected.tasks, "Jira status refreshed", "User-scoped Jira refresh");
  const committed = await commit(a.scope, saved, next);
  for (const t of committed.tasks)
    if (t.issueId)
      await linkIssue(a.scope, t.issueId, {
        projectId: a.scope.projectId,
        caseId: committed.id,
        findingId: t.findingId,
      });
  return committed;
}
