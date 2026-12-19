import api, { type Route, getAppContext, route } from "@forge/api";
import { z } from "zod";
import type {
  Actor,
  Case,
  Task,
  TaskMetadata,
  Command,
  Finding,
} from "../contracts";
import { fail, forbidden } from "./store";

const key = z.string().regex(/^[A-Z][A-Z0-9_]*$/);
const issueKey = z.string().regex(/^[A-Z][A-Z0-9_]*-\d+$/);
const contextSchema = z.object({
  cloudId: z.string().min(1),
  accountId: z.string().min(1),
  extension: z.object({
    project: z.object({
      id: z.string().regex(/^\d+$/),
      key,
      type: z.string().optional(),
    }),
    issue: z.object({ key: issueKey }).optional(),
  }),
});
const roles = z.record(
  z.string(),
  z.record(
    z.string(),
    z.enum(["coordinator", "reviewer", "investigator", "observer"]),
  ),
);

async function get(path: Route, allowMissing = false): Promise<unknown> {
  const client = api.asUser();
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await client.requestJira(path);
    if (r.ok) return r.json();
    if (r.status === 404 && allowMissing) return null;
    if ([401, 403, 404].includes(r.status)) forbidden();
    if (r.status !== 429 && r.status < 500) break;
    const delay = Number(r.headers.get("Retry-After") ?? 0.25 * 2 ** attempt);
    if (!Number.isFinite(delay) || delay > 2 || attempt === 2) break;
    await new Promise((resolve) => setTimeout(resolve, delay * 1000));
  }
  return fail("UNAVAILABLE", "Jira read failed. Please refresh later.");
}
export async function authorize(context: unknown) {
  const parsed = contextSchema.safeParse(context);
  if (!parsed.success || parsed.data.cloudId !== process.env.RECALL_SITE_ID)
    return forbidden();
  const {
    accountId,
    extension: { project, issue },
  } = parsed.data;
  const mapping = roles.safeParse(JSON.parse(process.env.RECALL_ROLES ?? "{}"));
  const projectRoles = mapping.data?.[project.id];
  if (!projectRoles || !Object.hasOwn(projectRoles, accountId))
    return forbidden();
  const actor: Actor = {
    id: accountId,
    projectId: project.id,
    role: projectRoles[accountId],
  };
  const allowed = z.object({ havePermission: z.boolean() });
  const { permissions } = z
    .object({ permissions: z.record(z.string(), allowed) })
    .parse(
      await get(
        route`/rest/api/3/mypermissions?projectId=${project.id}&permissions=BROWSE_PROJECTS,CREATE_ISSUES`,
      ),
    );
  if (!permissions.BROWSE_PROJECTS?.havePermission) return forbidden();
  if (issue && !(await issueInfo(actor, issue.key))) return forbidden();
  const { appAri, environmentAri } = getAppContext();
  const projectType = ["software", "business", "service_desk"].includes(
    project.type ?? "",
  )
    ? project.type
    : "software";
  return {
    actor,
    projectKey: project.key,
    issueKey: issue?.key,
    projectUrl: `/jira/${projectType}/projects/${project.key}/apps/${appAri.appId}/${environmentAri.environmentId}`,
    mayCreate:
      permissions.CREATE_ISSUES?.havePermission === true &&
      actor.role === "coordinator",
  };
}
export type Access = Awaited<ReturnType<typeof authorize>>;

async function issueInfo(a: Actor, id: string) {
  const raw = await get(
    route`/rest/api/3/issue/${id}?fields=status,summary,project`,
    true,
  );
  if (!raw) return null;
  const issue = z
    .object({
      key: issueKey,
      fields: z.object({
        summary: z.string(),
        project: z.object({ id: z.string() }),
        status: z.object({ statusCategory: z.object({ key: z.string() }) }),
      }),
    })
    .parse(raw);
  if (issue.fields.project.id !== a.projectId) return forbidden();
  return {
    summary: issue.fields.summary,
    key: issue.key,
    done: issue.fields.status.statusCategory.key === "done",
    url: "/browse/" + issue.key,
  };
}
export async function inspectTasks(c: Case, a: Actor) {
  let changed = false;
  const tasks = await Promise.all(
    c.tasks.map(async (t): Promise<Task> => {
      if (t.sync === "unconfirmed") return t;
      const info = await issueInfo(a, t.key);
      if (!info) {
        changed = true;
        return {
          findingId: t.findingId,
          key: "",
          summary: "Link unavailable",
          done: false,
          sync: "missing",
        };
      }
      if (t.done !== info.done || t.key !== info.key || t.sync !== "current")
        changed = true;
      return { ...info, findingId: t.findingId, sync: "current" };
    }),
  );
  return { ...c, tasks, stale: changed || c.stale };
}
const marker = (c: Case, id: string) => `[RECALL ${c.id} ${id}] `;
export async function relink(
  c: Case,
  a: Actor,
  id: string,
  key: string,
): Promise<Task> {
  const info = await issueInfo(a, issueKey.parse(key));
  if (!info || !info.summary.startsWith(marker(c, id)))
    fail(
      "INVALID_RECORD",
      "No accessible Jira task with the required case and finding marker.",
    );
  return { ...info, findingId: id, sync: "current" };
}

const types = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    subtask: z.boolean().optional(),
  }),
);
const options = z.array(
  z.object({
    id: z.string(),
    name: z.string().optional(),
    value: z.string().optional(),
  }),
);
const metaFields = z.array(
  z.object({
    fieldId: z.string(),
    name: z.string(),
    required: z.boolean(),
    hasDefaultValue: z.boolean().optional(),
    schema: z
      .object({ type: z.string(), custom: z.string().optional() })
      .optional(),
    allowedValues: z.array(z.unknown()).optional(),
  }),
);
// Reject partial metadata rather than guessing about hidden required fields.
export async function taskMetadata(access: Access): Promise<TaskMetadata> {
  if (!access.mayCreate) forbidden();
  const projectId = access.actor.projectId;
  if (process.env.RECALL_JIRA_WRITES !== projectId)
    fail(
      "UNAVAILABLE",
      "The Jira write adapter is not enabled for this project.",
    );
  const page = z
    .object({ issueTypes: types, total: z.number() })
    .parse(
      await get(
        route`/rest/api/3/issue/createmeta/${projectId}/issuetypes?maxResults=100`,
      ),
    );
  const target = page.issueTypes.find(
    (t) =>
      !t.subtask &&
      (process.env.RECALL_ISSUE_TYPE_ID
        ? t.id === process.env.RECALL_ISSUE_TYPE_ID
        : t.name === "Task"),
  );
  if (!target)
    fail(
      "UNAVAILABLE",
      "No configured Task type in the first 100 accessible issue types.",
    );
  const { fields, total } = z
    .object({ fields: metaFields, total: z.number() })
    .parse(
      await get(
        route`/rest/api/3/issue/createmeta/${projectId}/issuetypes/${target.id}?maxResults=100`,
      ),
    );
  if (fields.length < total || !fields.some((f) => f.fieldId === "description"))
    fail(
      "UNAVAILABLE",
      "A complete create screen with description is required.",
    );
  const result: TaskMetadata = {
    projectId,
    projectKey: access.projectKey,
    issueTypeId: target.id,
    issueTypeName: target.name,
    fields: [],
  };
  for (const f of fields) {
    if (
      !f.required ||
      f.hasDefaultValue ||
      ["project", "issuetype", "summary", "description"].includes(f.fieldId)
    )
      continue;
    const id = f.fieldId,
      name = f.name;
    if (
      f.allowedValues?.length &&
      ["option", "priority"].includes(f.schema?.type ?? "")
    ) {
      result.fields.push({
        id,
        name,
        options: options
          .parse(f.allowedValues)
          .map((o) => ({ id: o.id, value: o.value ?? o.name ?? o.id })),
      });
    } else if (
      f.schema?.type === "string" &&
      f.schema.custom?.endsWith(":textfield")
    ) {
      result.fields.push({ id, name });
    } else {
      fail(
        "UNAVAILABLE",
        "Configure a default or adapter for the required Jira field " +
          name +
          ".",
      );
    }
  }
  return result;
}

export function issueFields(
  c: Case,
  f: Finding,
  cmd: Extract<Command, { type: "task" }>,
  meta: TaskMetadata,
) {
  const summary = marker(c, f.id) + cmd.summary.trim();
  if (summary.length > 255)
    fail("INVALID_RECORD", "Shorten the Jira summary to fit the case marker.");
  const fields: Record<string, unknown> & { summary: string } = {
    project: { id: meta.projectId },
    issuetype: { id: meta.issueTypeId },
    summary,
    description: {
      version: 1,
      type: "doc",
      content: [
        "RECALL synthetic exercise · revision " + c.revision,
        f.action,
        "References: " + f.sources.join(", "),
      ].map((text) => ({
        type: "paragraph",
        content: [{ type: "text", text }],
      })),
    },
  };
  for (const { id, options, name } of meta.fields) {
    const value = cmd.fields?.[id];
    if (
      typeof value !== "string" ||
      !value.trim() ||
      (options && !options.some((o) => o.id === value))
    )
      fail("INVALID_RECORD", "Provide a valid " + name + ".");
    fields[id] = options ? { id: value } : value;
  }
  return fields;
}

// No automatic retry on POST. The caller persists an unconfirmed record first.
export async function postIssue(fields: Record<string, unknown>) {
  const response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ fields }),
  });
  if ([400, 401, 403, 404, 422].includes(response.status)) return null;
  if (response.status !== 201)
    fail("UNCONFIRMED", "Confirm the Jira result before continuing.");
  return z.object({ key: issueKey }).parse(await response.json()).key;
}
