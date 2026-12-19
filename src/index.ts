import Resolver from "@forge/resolver";
import { z } from "zod";
import type {
  Actor,
  Case,
  Command,
  ImportFile,
  Result,
  Task,
  Workspace,
} from "./contracts";
import { analyze, backward, forward } from "./core/analysis";
import { applyCommand } from "./core/commands";
import { explain } from "./core/atlas";
import { sample } from "./core/import";
import {
  authorize,
  inspectTasks,
  issueFields,
  postIssue,
  relink,
  taskMetadata,
  type Access,
} from "./adapters/jira";
import {
  cases,
  exclusive,
  fail,
  forbidden,
  read,
  previous,
  stage,
  staged,
  stale,
  write,
} from "./adapters/store";

const resolver = new Resolver();
const errors = z.object({
  code: z.enum([
    "FORBIDDEN",
    "INVALID_RECORD",
    "STALE_REVISION",
    "UNCONFIRMED",
    "UNAVAILABLE",
  ]),
  message: z.string(),
});
function define<T>(name: string, run: (a: Access, raw: unknown) => Promise<T>) {
  resolver.define<unknown, Result<T>>(name, async ({ context, payload }) => {
    try {
      const access = await authorize(context);
      if (access.issueKey && name !== "getCase") return forbidden();
      return { ok: true, data: await run(access, payload) };
    } catch (error) {
      const known = errors.safeParse(error);
      if (known.success) return { ok: false, ...known.data };
      if (error instanceof z.ZodError)
        return {
          ok: false,
          code: "INVALID_RECORD",
          message:
            "Unexpected data format at " + error.issues[0].path.join("."),
        };
      return {
        ok: false,
        code: "UNAVAILABLE",
        message:
          "Check Forge configuration and Jira availability, then reload.",
      };
    }
  });
}
const id = z.string().min(1).max(200);
const ref = {
  caseId: z.string().regex(/^RC-\d+(-\d+)?$/),
  revision: z.number().int().positive(),
};
const commandSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("task"),
    findingId: id,
    summary: z.string().trim().min(1).max(255),
    operationId: id,
    fields: z.record(id, z.string().max(1000)).optional(),
  }),
  z.strictObject({ type: z.literal("relink"), findingId: id, key: id }),
  z.strictObject({ type: z.literal("refresh") }),
  z.strictObject({
    type: z.literal("reviewEvidence"),
    evidenceId: id,
    verdict: z.enum(["accepted", "rejected"]),
    reason: z.string().max(500),
  }),
  z.strictObject({ type: z.literal("requestReview") }),
  z.strictObject({ type: z.literal("sign"), reason: z.string().max(500) }),
  z.strictObject({ type: z.literal("root"), lotId: id }),
  z.strictObject({
    type: z.literal("tolerance"),
    grams: z.number().int().nonnegative(),
  }),
]);
const now = () => new Date().toISOString();
async function current(a: Actor, r: { caseId: string; revision: number }) {
  const c = await read(a, r.caseId);
  if (c.revision !== r.revision) stale();
  return inspectTasks(c, a);
}
function requireFresh(c: Case) {
  if (c.stale)
    fail(
      "STALE_REVISION",
      "Refresh Jira links and resolve unavailable tasks first.",
    );
}
function history(
  c: Case,
  actor: Actor,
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
      {
        actor: actor.id,
        revision,
        previousRevision: c.revision,
        time,
        action,
        reason,
      },
    ],
  };
}

define<Workspace>("getCase", async ({ actor, issueKey, projectUrl }) => {
  const snapshots: Case[] = [];
  for (const caseId of await cases(actor)) {
    const saved = await read(actor, caseId);
    if (issueKey && !saved.tasks.some((t) => t.key === issueKey)) continue;
    snapshots.push(await inspectTasks(saved, actor));
  }
  return { actor, cases: snapshots, issueKey, projectUrl };
});
define("loadSample", async ({ actor }, raw) => {
  if (actor.role !== "coordinator") return forbidden();
  const data = sample(
    z.strictObject({ sample: z.number().int().min(0).max(2) }).parse(raw)
      .sample,
  );
  return exclusive(actor, async () => {
    const ids = await cases(actor);
    if (ids.length >= 12)
      fail(
        "INVALID_RECORD",
        "This exercise project already contains 12 cases.",
      );
    const id = ids.includes(data.id)
      ? data.id + "-" + (ids.length + 1)
      : data.id;
    const time = now();
    // Never materialize local demo issues on a live Jira installation.
    const c = {
      ...data,
      id,
      projectId: actor.projectId,
      tasks: [],
      lastSync: time,
      decisions: data.decisions.map((d) => ({ ...d, actor: actor.id, time })),
    };
    return write(actor, c, [id, ...ids]);
  });
});
define("previewImport", async ({ actor }, raw) => {
  const r = z
    .strictObject({
      ...ref,
      file: z.custom<ImportFile>((x) => !!x && typeof x === "object"),
    })
    .parse(raw);
  const c = await current(actor, r);
  requireFresh(c);
  const snapshot = applyCommand(
    c,
    { type: "import", file: r.file },
    actor,
    now(),
  );
  return { snapshot, previewId: await stage(actor, c, r.file) };
});
define("commitImport", async ({ actor }, raw) => {
  const r = z
    .strictObject({ ...ref, previewId: z.uuid(), operationId: z.uuid() })
    .parse(raw);
  return exclusive(actor, async () => {
    const c = await current(actor, r);
    requireFresh(c);
    const file = await staged(actor, c, r.previewId);
    const next = applyCommand(c, { type: "import", file }, actor, now());
    return next.revision === c.revision ? c : write(actor, next);
  });
});
define("taskMetadata", async (access, raw) => {
  const c = await current(access.actor, z.strictObject(ref).parse(raw));
  requireFresh(c);
  return taskMetadata(access);
});
define("explainFinding", async ({ actor }, raw) => {
  const r = z.strictObject({ ...ref, findingId: id }).parse(raw);
  const c = await current(actor, r);
  const old = r.findingId === "changes" && (await previous(actor, c));
  return explain(
    c,
    r.findingId,
    old ? await inspectTasks(old, actor) : undefined,
  );
});
define("trace", async ({ actor }, raw) => {
  const r = z
    .strictObject({
      ...ref,
      nodeId: id,
      direction: z.enum(["forward", "backward"]),
    })
    .parse(raw);
  const c = await current(actor, r);
  const trace = analyze(c).trace;
  const paths =
    r.direction === "forward" ? forward(c, r.nodeId) : backward(c, r.nodeId);
  const seen = new Set(paths.flat());
  const edges = trace.edges.filter(
    (e) =>
      seen.has(e.from) &&
      seen.has(e.to) &&
      (e.kind !== "context" || e.from === r.nodeId || e.to === r.nodeId),
  );
  const reasons = trace.findings.filter((f) => seen.has(f.subjectId));
  return {
    nodes: [...seen],
    edges,
    reasons,
    paths,
    sources: [...new Set(reasons.flatMap((f) => f.sources))],
  };
});

async function createFollowUp(
  c: Case,
  access: Access,
  cmd: Extract<Command, { type: "task" }>,
) {
  const { actor } = access;
  if (!access.mayCreate) return forbidden();
  const f = analyze(c).findings.find(
    (f) => !f.resolved && f.rule !== "task" && f.id === cmd.findingId,
  );
  if (!f) fail("INVALID_RECORD", "Select an open finding.");
  if (c.tasks.some((t) => t.findingId === f.id))
    fail("INVALID_RECORD", "A follow-up already exists. Reconcile its link.");
  const fields = issueFields(c, f, cmd, await taskMetadata(access));
  const pending: Task = {
    findingId: f.id,
    key: "",
    summary: fields.summary,
    done: false,
    sync: "unconfirmed",
  };
  const reserved = await write(
    actor,
    history(
      c,
      actor,
      [...c.tasks, pending],
      "Jira submission pending",
      cmd.operationId,
    ),
  );
  try {
    const key = await postIssue(fields);
    if (key !== null) {
      const task = await relink(c, actor, f.id, key);
      return await write(
        actor,
        history(reserved, actor, [...c.tasks, task], "Jira task linked", f.id),
      );
    }
  } catch {
    fail(
      "UNCONFIRMED",
      "Reload the workspace and relink an existing issue by its RECALL marker. Do not resubmit.",
    );
  }
  await write(
    actor,
    history(reserved, actor, c.tasks, "Jira rejected request", cmd.operationId),
  );
  return fail(
    "INVALID_RECORD",
    "Jira rejected creation. Reload and verify project fields and permissions.",
  );
}

const names = {
  task: "createFollowUp",
  relink: "relink",
  refresh: "refresh",
  reviewEvidence: "reviewEvidence",
  requestReview: "requestReview",
  sign: "signExercise",
  root: "updateCase",
  tolerance: "updateCase",
};
for (const name of new Set(Object.values(names))) {
  define(name, async (access, raw) => {
    const { actor } = access;
    const r = z.strictObject({ ...ref, command: commandSchema }).parse(raw);
    const cmd = r.command;
    if (names[cmd.type] !== name) return forbidden();
    if (actor.role === "observer") {
      if (cmd.type !== "refresh") return forbidden();
      return current(actor, r);
    }
    return exclusive(actor, async () => {
      const c = await current(actor, r);
      if (cmd.type === "refresh") {
        if (!c.stale) return { ...c, lastSync: now() };
        if (c.tasks.some((t) => t.sync === "missing")) return c;
        return write(
          actor,
          history(c, actor, c.tasks, "Jira status changed", "Manual refresh"),
        );
      }
      if (cmd.type === "relink") {
        if (actor.role !== "coordinator") return forbidden();
        const index = c.tasks.findIndex(
          (t) => t.findingId === cmd.findingId && t.sync !== "current",
        );
        if (index === -1) fail("INVALID_RECORD", "No pending issue to relink.");
        const linked = await relink(c, actor, cmd.findingId, cmd.key);
        // Never persist a redacted key for other inaccessible issues.
        const saved = await read(actor, r.caseId);
        const tasks = saved.tasks.slice();
        tasks[index] = linked;
        const next = await write(
          actor,
          history(c, actor, tasks, "Jira task relinked", cmd.findingId),
        );
        return inspectTasks(next, actor);
      }
      requireFresh(c);
      if (cmd.type === "task") return createFollowUp(c, access, cmd);
      return write(actor, applyCommand(c, cmd, actor, now()));
    });
  });
}
export const handler = resolver.getDefinitions();
