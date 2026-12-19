// Jira Cloud REST v3 through Forge. Every call runs as the current user
// (api.asUser) so Jira enforces that user's permissions and issue security.
import api, { type Route, route } from "@forge/api";
import { z } from "zod";
import type { TaskMetadata } from "../contracts";
import type { FollowUpDraft } from "../core/followup";
import { fail, forbidden } from "./store";

export const issueKeyPattern = z.string().regex(/^[A-Z][A-Z0-9_]*-\d+$/);
export const PROPERTY = "recall-link";

type Response = Awaited<ReturnType<ReturnType<typeof api.asUser>["requestJira"]>>;

async function request(path: Route, init?: Parameters<ReturnType<typeof api.asUser>["requestJira"]>[1]) {
  try {
    return await api.asUser().requestJira(path, init);
  } catch {
    return fail("UNAVAILABLE", "Jira could not be reached. Retry shortly.");
  }
}

/** GET with a short, bounded retry for 429 and 5xx only. */
async function get(path: Route, allowMissing = false): Promise<unknown> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r: Response = await request(path);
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

// ---------------------------------------------------------------- permissions

export interface Permissions {
  browse: boolean;
  create: boolean;
  administer: boolean;
  assign: boolean;
}
export async function myPermissions(projectId: string): Promise<Permissions> {
  const allowed = z.object({ havePermission: z.boolean() });
  const { permissions } = z
    .object({ permissions: z.record(z.string(), allowed) })
    .parse(
      await get(
        route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=BROWSE_PROJECTS,CREATE_ISSUES,ADMINISTER_PROJECTS,ASSIGN_ISSUES`,
      ),
    );
  const has = (k: string) => permissions[k]?.havePermission === true;
  return {
    browse: has("BROWSE_PROJECTS"),
    create: has("CREATE_ISSUES"),
    administer: has("ADMINISTER_PROJECTS"),
    assign: has("ASSIGN_ISSUES"),
  };
}

export async function projectByKey(key: string) {
  const raw = await get(route`/rest/api/3/project/${key}`, true);
  if (!raw) return null;
  return z.object({ id: z.string().regex(/^\d+$/), key: z.string() }).parse(raw);
}

// ---------------------------------------------------------------- issues

const issueSchema = z.object({
  id: z.string(),
  key: issueKeyPattern,
  fields: z.object({
    summary: z.string(),
    project: z.object({ id: z.string() }),
    status: z.object({
      name: z.string().optional(),
      statusCategory: z.object({ key: z.string() }),
    }),
    assignee: z.object({ displayName: z.string() }).nullish(),
  }),
});
export interface IssueInfo {
  id: string;
  key: string;
  summary: string;
  done: boolean;
  status: string;
  assignee?: string;
  url: string;
}
function toInfo(issue: z.infer<typeof issueSchema>): IssueInfo {
  return {
    id: issue.id,
    key: issue.key,
    summary: issue.fields.summary,
    done: issue.fields.status.statusCategory.key === "done",
    status: issue.fields.status.name ?? issue.fields.status.statusCategory.key,
    assignee: issue.fields.assignee?.displayName,
    url: "/browse/" + issue.key,
  };
}

/** Reads an issue the current user can see in the expected project. Returns
 * null when it is deleted, moved elsewhere or no longer visible. */
export async function issueInfo(
  projectId: string,
  idOrKey: string,
): Promise<IssueInfo | null> {
  if (!/^(\d+|[A-Z][A-Z0-9_]*-\d+)$/.test(idOrKey)) return null;
  let raw: unknown;
  try {
    raw = await get(
      route`/rest/api/3/issue/${idOrKey}?fields=status,summary,project,assignee`,
      true,
    );
  } catch (error) {
    if ((error as { code?: string }).code === "FORBIDDEN") return null;
    throw error;
  }
  if (!raw) return null;
  const issue = issueSchema.parse(raw);
  if (issue.fields.project.id !== projectId) return null;
  return toInfo(issue);
}

/** Reads the recall-link correlation property of an issue. */
export async function issueProperty(idOrKey: string) {
  const raw = await get(
    route`/rest/api/3/issue/${idOrKey}/properties/${PROPERTY}`,
    true,
  ).catch(() => null);
  const parsed = z
    .object({
      value: z.object({
        caseId: z.string(),
        findingId: z.string(),
        operationId: z.string(),
        projectId: z.string(),
      }),
    })
    .safeParse(raw);
  return parsed.success ? parsed.data.value : null;
}

/** Finds issues created for an operation through the indexed recall-link
 * property. Requires the jira:entityProperty module in the manifest. */
export async function findByOperation(projectId: string, operationId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(operationId)) return [];
  const jql = `project = ${projectId} AND issue.property[${PROPERTY}].operationId = "${operationId}"`;
  const raw = await get(
    route`/rest/api/3/search/jql?jql=${jql}&fields=status,summary,project,assignee&maxResults=5`,
  );
  const { issues } = z.object({ issues: z.array(issueSchema) }).parse(raw);
  return issues.filter((i) => i.fields.project.id === projectId).map(toInfo);
}

// ---------------------------------------------------------------- metadata

const types = z.array(
  z.object({ id: z.string(), name: z.string(), subtask: z.boolean().optional() }),
);
const options = z.array(
  z.object({ id: z.string(), name: z.string().optional(), value: z.string().optional() }),
);
const metaFields = z.array(
  z.object({
    fieldId: z.string(),
    name: z.string(),
    required: z.boolean(),
    hasDefaultValue: z.boolean().optional(),
    schema: z.object({ type: z.string(), custom: z.string().optional() }).optional(),
    allowedValues: z.array(z.unknown()).optional(),
  }),
);

export async function issueTypes(projectId: string) {
  const page = z
    .object({ issueTypes: types })
    .parse(
      await get(
        route`/rest/api/3/issue/createmeta/${projectId}/issuetypes?maxResults=100`,
      ),
    );
  return page.issueTypes
    .filter((t) => !t.subtask)
    .map(({ id, name }) => ({ id, name }));
}

// Reject partial metadata rather than guessing about hidden required fields.
export async function taskMetadata(
  projectId: string,
  projectKey: string,
  issueTypeId: string,
): Promise<TaskMetadata> {
  const target = (await issueTypes(projectId)).find((t) => t.id === issueTypeId);
  if (!target)
    fail(
      "NOT_CONFIGURED",
      "The configured issue type is no longer available. A project administrator must choose another in RECALL settings.",
    );
  const { fields, total } = z
    .object({ fields: metaFields, total: z.number() })
    .parse(
      await get(
        route`/rest/api/3/issue/createmeta/${projectId}/issuetypes/${issueTypeId}?maxResults=200`,
      ),
    );
  if (fields.length < total || !fields.some((f) => f.fieldId === "description"))
    fail(
      "UNAVAILABLE",
      "The selected issue type needs a create screen with a description field.",
    );
  const result: TaskMetadata = {
    projectId,
    projectKey,
    issueTypeId: target.id,
    issueTypeName: target.name,
    fields: [],
  };
  for (const f of fields) {
    if (
      !f.required ||
      f.hasDefaultValue ||
      ["project", "issuetype", "summary", "description", "reporter"].includes(
        f.fieldId,
      )
    )
      continue;
    const { fieldId: id, name } = f;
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
        "Jira requires the field " +
          name +
          ", which RECALL cannot fill. Give it a default or choose another issue type.",
      );
    }
  }
  return result;
}

// ---------------------------------------------------------------- users

const user = z.object({
  accountId: z.string(),
  displayName: z.string(),
  accountType: z.string().optional(),
  active: z.boolean().optional(),
});

/** Users who can browse the project, for the role editor. */
export async function searchUsers(projectKey: string, query: string) {
  const raw = await get(
    route`/rest/api/3/user/permission/search?permissions=BROWSE_PROJECTS&projectKey=${projectKey}&query=${query}&maxResults=20`,
  );
  return z
    .array(user)
    .parse(raw)
    .filter((u) => u.accountType !== "app" && u.active !== false)
    .map(({ accountId, displayName }) => ({ accountId, displayName }));
}

/** Whether a specific user can browse the project. Only such users may
 * receive a RECALL role. */
export async function canBrowse(projectKey: string, accountId: string) {
  const raw = await get(
    route`/rest/api/3/user/permission/search?permissions=BROWSE_PROJECTS&projectKey=${projectKey}&accountId=${accountId}&maxResults=5`,
  );
  return z.array(user).parse(raw).some((u) => u.accountId === accountId);
}

export async function displayNames(ids: string[]) {
  const names: Record<string, string> = {};
  for (let i = 0; i < ids.length && i < 200; i += 50) {
    const batch = ids.slice(i, i + 50);
    // route`` passes URLSearchParams through as an encoded query string.
    const query = new URLSearchParams(batch.map((id) => ["accountId", id]));
    const raw = await get(
      route`/rest/api/3/user/bulk?maxResults=50&${query}`,
      true,
    ).catch(() => null);
    const parsed = z.object({ values: z.array(user) }).safeParse(raw);
    for (const u of parsed.success ? parsed.data.values : [])
      names[u.accountId] = u.displayName;
  }
  return names;
}

/** Users Jira would accept as assignee in the project, for the preview. */
export async function assignableUsers(projectKey: string, query: string) {
  const raw = await get(
    route`/rest/api/3/user/assignable/search?project=${projectKey}&query=${query}&maxResults=20`,
  );
  return z
    .array(user)
    .parse(raw)
    .filter((u) => u.accountType !== "app" && u.active !== false)
    .map(({ accountId, displayName }) => ({ accountId, displayName }));
}

export async function assignable(projectKey: string, accountId: string) {
  const raw = await get(
    route`/rest/api/3/user/assignable/search?project=${projectKey}&accountId=${accountId}`,
  );
  return z.array(user).parse(raw).some((u) => u.accountId === accountId);
}

// ---------------------------------------------------------------- create

function adf(draft: FollowUpDraft) {
  const text = (t: string) => ({ type: "text", text: t.slice(0, 1000) });
  return {
    version: 1,
    type: "doc",
    content: draft.sections.flatMap((s) => [
      { type: "heading", attrs: { level: 3 }, content: [text(s.heading)] },
      {
        type: "bulletList",
        content: s.lines.map((line) => ({
          type: "listItem",
          content: [{ type: "paragraph", content: [text(line)] }],
        })),
      },
    ]),
  };
}

export interface CreateRequest {
  draft: FollowUpDraft;
  summary: string;
  meta: TaskMetadata;
  values?: Record<string, unknown>;
  assignee?: string;
  link: { caseId: string; findingId: string; operationId: string; projectId: string };
}

export function issueBody(req: CreateRequest) {
  const summary = req.draft.marker + " " + req.summary.trim();
  if (summary.length > 255)
    fail("INVALID_RECORD", "Shorten the Jira summary to fit the case marker.");
  const fields: Record<string, unknown> & { summary: string } = {
    project: { id: req.meta.projectId },
    issuetype: { id: req.meta.issueTypeId },
    summary,
    description: adf(req.draft),
  };
  if (req.assignee) fields.assignee = { accountId: req.assignee };
  for (const { id, options: opts, name } of req.meta.fields) {
    const value = req.values?.[id];
    if (
      typeof value !== "string" ||
      !value.trim() ||
      (opts && !opts.some((o) => o.id === value))
    )
      fail("INVALID_RECORD", "Provide a valid " + name + ".");
    fields[id] = opts ? { id: value } : value;
  }
  return { fields, properties: [{ key: PROPERTY, value: req.link }] };
}

export type CreateOutcome =
  | { created: { id: string; key: string } }
  | { rejected: string };

/** One POST, never retried. Unknown outcomes throw UNCONFIRMED so the caller
 * keeps its reservation and reconciles through the correlation property. */
export async function postIssue(body: ReturnType<typeof issueBody>): Promise<CreateOutcome> {
  let response: Response;
  try {
    response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return fail("UNCONFIRMED", "Jira did not confirm the request.");
  }
  if ([400, 401, 403, 404, 422].includes(response.status)) {
    const detail = z
      .object({
        errorMessages: z.array(z.string()).optional(),
        errors: z.record(z.string(), z.string()).optional(),
      })
      .safeParse(await response.json().catch(() => ({})));
    const messages = detail.success
      ? [
          ...(detail.data.errorMessages ?? []),
          ...Object.entries(detail.data.errors ?? {}).map(([k, v]) => k + ": " + v),
        ]
      : [];
    return {
      rejected:
        messages.join(" · ").slice(0, 300) ||
        "Jira rejected the request (HTTP " + response.status + ").",
    };
  }
  if (response.status !== 201)
    return fail("UNCONFIRMED", "Jira did not confirm the request.");
  const parsed = z
    .object({ id: z.string(), key: issueKeyPattern })
    .safeParse(await response.json().catch(() => null));
  if (!parsed.success) return fail("UNCONFIRMED", "Jira did not confirm the request.");
  return { created: parsed.data };
}
