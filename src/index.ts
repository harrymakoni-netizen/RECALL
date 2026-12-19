// Forge resolver for the Jira project page and issue panel.
//
// Every handler returns {ok:true,data} or {ok:false,code,message}. Identity,
// site and project come from the trusted invocation context only; payloads
// carry case references, commands and form values, never authority.
import Resolver from "@forge/resolver";
import { z } from "zod";
import type {
  Case,
  Command,
  ImportFile,
  Result,
  Workspace,
} from "./contracts";
import { analyze, backward, forward } from "./core/analysis";
import { applyCommand } from "./core/commands";
import { explain } from "./core/atlas";
import { sample } from "./core/import";
import { authorize, type Access } from "./adapters/access";
import { assignableUsers, taskMetadata } from "./adapters/jira";
import {
  archive,
  audit,
  cases,
  create,
  commit,
  fail,
  forbidden,
  operation,
  previous,
  read,
  readSignal,
  recordOperation,
  stage,
  staged,
  stale,
} from "./adapters/store";
import {
  apply,
  createFollowUp,
  inspectTasks,
  now,
  previewFollowUp,
  reconcile,
  refresh,
  release,
  relink,
} from "./backend/cases";
import { configure, findUsers, initialise, setupState } from "./backend/setup";

import { toResult } from "./backend/errors";

export * from "./backend/rovo";
export { events } from "./backend/events";

const resolver = new Resolver();
type Options = { requireRole?: boolean; panel?: boolean };
function define<T>(
  name: string,
  run: (a: Access, raw: unknown) => Promise<T>,
  { requireRole = true, panel = false }: Options = {},
) {
  resolver.define<unknown, Result<T>>(name, async ({ context, payload }) => {
    try {
      const access = await authorize(context, requireRole);
      // The issue panel is read-only.
      if (access.issueKey && !panel) return forbidden();
      return { ok: true, data: await run(access, payload) };
    } catch (error) {
      return toResult<T>(error);
    }
  });
}

const id = z.string().min(1).max(200);
const uuid = z.string().regex(/^[0-9a-f-]{36}$/i);
const ref = {
  caseId: z.string().regex(/^RC-\d+(-\d+)?$/),
  revision: z.number().int().positive(),
};
const commandSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("task"),
    findingId: id,
    summary: z.string().trim().min(1).max(200),
    operationId: uuid,
    fields: z.record(id, z.string().max(1000)).optional(),
    assignee: z.string().regex(/^[A-Za-z0-9:_-]{1,128}$/).optional(),
  }),
  z.strictObject({ type: z.literal("relink"), findingId: id, key: id }),
  z.strictObject({ type: z.literal("reconcile"), findingId: id }),
  z.strictObject({ type: z.literal("release"), findingId: id }),
  z.strictObject({ type: z.literal("refresh") }),
  z.strictObject({
    type: z.literal("reviewEvidence"),
    evidenceId: id,
    verdict: z.enum(["accepted", "rejected"]),
    reason: z.string().max(500),
  }),
  z.strictObject({
    type: z.literal("revokeEvidence"),
    evidenceId: id,
    reason: z.string().max(500),
  }),
  z.strictObject({ type: z.literal("requestReview") }),
  z.strictObject({ type: z.literal("sign"), reason: z.string().max(500) }),
  z.strictObject({ type: z.literal("reopen"), reason: z.string().max(500) }),
  z.strictObject({ type: z.literal("root"), lotId: id }),
  z.strictObject({
    type: z.literal("tolerance"),
    grams: z.number().int().nonnegative().max(1e9),
  }),
]);

/** Loads the stored case at the expected revision, plus the user's live view. */
async function current(a: Access, r: { caseId: string; revision: number }) {
  const saved = await read(a.scope, r.caseId);
  if (saved.revision !== r.revision) stale();
  return { saved, inspected: await inspectTasks(saved, a) };
}

// ---------------------------------------------------------------- setup

define("getSetup", (a) => setupState(a), { requireRole: false, panel: true });
define("initialiseProject", (a) => initialise(a, now()), { requireRole: false });
define("configureProject", (a, raw) => configure(a, raw, now()), { requireRole: false });
define("searchUsers", (a, raw) => findUsers(a, raw), { requireRole: false });

// ---------------------------------------------------------------- reads

define<Workspace>(
  "getCase",
  async (a) => {
    const setup = await setupState(a, false);
    // Uninitialised project or no role: return onboarding state, no cases.
    if (!a.config || !a.role)
      return { actor: a.actor, cases: [], setup, projectUrl: a.projectUrl, issueKey: a.issueKey };
    const snapshots: Case[] = [];
    const sync: Record<string, string> = {};
    for (const caseId of await cases(a.scope)) {
      let saved: Case;
      try {
        saved = await read(a.scope, caseId);
      } catch {
        continue; // An interrupted creation leaves nothing readable.
      }
      if (a.issueKey && !saved.tasks.some((t) => t.key === a.issueKey)) continue;
      const view = await inspectTasks(saved, a);
      const signal = await readSignal(a.scope, caseId);
      // A Jira change that happened after the last refresh marks the view stale.
      if (signal && Date.parse(signal.at) > Date.parse(saved.lastSync)) {
        view.stale = true;
        sync[caseId] = signal.received;
      }
      snapshots.push(view);
    }
    return {
      actor: a.actor,
      cases: snapshots,
      issueKey: a.issueKey,
      projectUrl: a.projectUrl,
      setup: { ...setup, ...(Object.keys(sync).length ? { events: sync } : {}) },
    };
  },
  { requireRole: false, panel: true },
);

define("explainFinding", async (a, raw) => {
  const r = z.strictObject({ ...ref, findingId: id }).parse(raw);
  const { inspected } = await current(a, r);
  const old = r.findingId === "changes" ? await previous(a.scope, inspected) : undefined;
  return explain(inspected, r.findingId, old ? await inspectTasks(old, a) : undefined);
});

define("trace", async (a, raw) => {
  const r = z
    .strictObject({ ...ref, nodeId: id, direction: z.enum(["forward", "backward"]) })
    .parse(raw);
  const { inspected: c } = await current(a, r);
  const t = analyze(c).trace;
  const paths = r.direction === "forward" ? forward(c, r.nodeId) : backward(c, r.nodeId);
  const seen = new Set(paths.flat());
  const edges = t.edges.filter(
    (e) =>
      seen.has(e.from) &&
      seen.has(e.to) &&
      (e.kind !== "context" || e.from === r.nodeId || e.to === r.nodeId),
  );
  const reasons = t.findings.filter((f) => seen.has(f.subjectId));
  return {
    nodes: [...seen],
    edges,
    reasons,
    paths,
    sources: [...new Set(reasons.flatMap((f) => f.sources))],
  };
});

define("taskMetadata", async (a, raw) => {
  const { inspected } = await current(a, z.strictObject(ref).parse(raw));
  if (inspected.stale) stale();
  if (!a.config?.jira.issueTypeId)
    fail("NOT_CONFIGURED", "Jira follow-up creation is disabled for this project.");
  return taskMetadata(a.scope.projectId, a.projectKey, a.config.jira.issueTypeId);
});

define("previewFollowUp", async (a, raw) => {
  const r = z.strictObject({ ...ref, findingId: id, operationId: uuid }).parse(raw);
  const { saved } = await current(a, r);
  return previewFollowUp(saved, a, r.findingId, r.operationId);
});

define("searchAssignees", async (a, raw) => {
  if (a.role !== "coordinator" || !a.permissions.assign) return forbidden();
  const { query } = z.strictObject({ query: z.string().trim().min(1).max(60) }).parse(raw);
  return assignableUsers(a.projectKey, query);
});

// ---------------------------------------------------------------- writes

define("loadSample", async (a, raw) => {
  if (a.role !== "coordinator") return forbidden();
  const data = sample(
    z.strictObject({ sample: z.number().int().min(0).max(2) }).parse(raw).sample,
  );
  const time = now();
  // Never materialise the local demo issues on a live Jira installation.
  return create(
    a.scope,
    {
      ...data,
      projectId: a.scope.projectId,
      tasks: [],
      lastSync: time,
      decisions: data.decisions.map((d) => ({ ...d, actor: a.actor.id, time })),
    },
    a.actor.id,
    time,
  );
});

define("archiveCase", async (a, raw) => {
  const r = z.strictObject({ ...ref, confirm: z.string() }).parse(raw);
  if (a.role !== "coordinator" && !a.permissions.administer) return forbidden();
  const { saved } = await current(a, r);
  if (r.confirm !== saved.id)
    fail("INVALID_RECORD", "Type the case ID to confirm archiving.");
  const time = now();
  await archive(a.scope, saved.id, a.actor.id, time);
  await audit(a.scope, {
    time,
    actor: a.actor.id,
    action: "Archived case",
    detail: saved.id + " at revision " + saved.revision + ". Linked Jira issues are untouched.",
  });
  return { archived: saved.id };
});

define("previewImport", async (a, raw) => {
  const r = z
    .strictObject({ ...ref, file: z.custom<ImportFile>((x) => !!x && typeof x === "object") })
    .parse(raw);
  const { saved, inspected } = await current(a, r);
  if (inspected.stale) stale();
  const snapshot = applyCommand(saved, { type: "import", file: r.file }, a.actor, now());
  return { snapshot, previewId: await stage(a.scope, a.actor.id, saved, r.file) };
});

define("commitImport", async (a, raw) => {
  const r = z.strictObject({ ...ref, previewId: uuid, operationId: uuid }).parse(raw);
  // A retried commit with the same operation returns the original result.
  const done = await operation(a.scope, r.operationId);
  if (done) {
    if (done.actor !== a.actor.id || done.caseId !== r.caseId) forbidden();
    return read(a.scope, r.caseId);
  }
  const { saved, inspected } = await current(a, r);
  if (inspected.stale) stale();
  const file = await staged(a.scope, a.actor.id, saved, r.previewId);
  const next = applyCommand(saved, { type: "import", file }, a.actor, now());
  const result = await commit(a.scope, saved, next);
  await recordOperation(a.scope, r.operationId, {
    caseId: result.id,
    revision: result.revision,
    actor: a.actor.id,
  });
  return result;
});

const names: Record<Command["type"], string> = {
  task: "createFollowUp",
  relink: "relink",
  reconcile: "reconcileFollowUp",
  release: "releaseFollowUp",
  refresh: "refresh",
  reviewEvidence: "reviewEvidence",
  revokeEvidence: "reviewEvidence",
  requestReview: "requestReview",
  sign: "signExercise",
  reopen: "reopenCase",
  root: "updateCase",
  tolerance: "updateCase",
  status: "updateCase",
  import: "commitImport",
};
for (const name of new Set(Object.values(names))) {
  if (name === "commitImport") continue;
  define(name, async (a, raw) => {
    const r = z.strictObject({ ...ref, command: commandSchema }).parse(raw);
    const cmd = r.command;
    if (names[cmd.type] !== name) return forbidden();
    const { saved, inspected } = await current(a, r);
    if (cmd.type === "refresh")
      return a.role === "observer" ? inspected : refresh(saved, inspected, a);
    if (a.role === "observer") return forbidden();
    switch (cmd.type) {
      // These may run while another linked issue is hidden from this user, so
      // return the user's redacted view rather than the stored snapshot.
      case "relink":
        return inspectTasks(await relink(saved, inspected, a, cmd.findingId, cmd.key), a);
      case "reconcile":
        return inspectTasks(await reconcile(saved, a, cmd.findingId), a);
      case "release":
        return inspectTasks(await release(saved, a, cmd.findingId), a);
      case "task":
        if (inspected.stale) stale();
        return createFollowUp(saved, a, cmd);
      default:
        return apply(saved, inspected, a, cmd);
    }
  });
}

export const handler = resolver.getDefinitions();
