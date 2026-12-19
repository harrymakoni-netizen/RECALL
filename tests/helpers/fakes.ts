// In-memory doubles for Forge KVS and Jira Cloud. These are MOCKED
// integration fixtures: they model documented semantics (FAIL_IF_EXISTS,
// BEGINS_WITH queries, permission checks, issue properties, JQL lookups by
// property) but are not Atlassian services. Live behaviour must still be
// verified on a real site (docs/INTEGRATION_TESTING.md).
import { AsyncLocalStorage } from "node:async_hooks";

// ---------------------------------------------------------------- KVS

export class FakeKvs {
  data = new Map<string, unknown>();
  /** Fault injection: return true to throw on that set. */
  failSet: ((key: string) => boolean) | null = null;
  sets = 0;
  async get<T>(key: string): Promise<T | undefined> {
    await tick();
    return structuredClone(this.data.get(key)) as T | undefined;
  }
  async set(key: string, value: unknown, options?: { keyPolicy?: string }) {
    await tick();
    this.sets++;
    if (this.failSet?.(key)) throw new Error("injected storage failure");
    if (options?.keyPolicy === "FAIL_IF_EXISTS" && this.data.has(key))
      throw Object.assign(new Error("key exists"), { code: "KEY_ALREADY_EXISTS" });
    this.data.set(key, structuredClone(value));
  }
  async delete(key: string) {
    await tick();
    this.data.delete(key);
  }
  query() {
    let prefix = "";
    let limit = 100;
    let cursor = 0;
    const builder = {
      where: (_p: string, c: { condition: string; values: [string] }) => {
        prefix = c.values[0];
        return builder;
      },
      limit: (n: number) => ((limit = n), builder),
      cursor: (c: string) => ((cursor = Number(c)), builder),
      getMany: async () => {
        await tick();
        const keys = [...this.data.keys()].filter((k) => k.startsWith(prefix)).sort();
        const page = keys.slice(cursor, cursor + limit);
        return {
          results: page.map((key) => ({ key, value: structuredClone(this.data.get(key)) })),
          nextCursor: cursor + limit < keys.length ? String(cursor + limit) : undefined,
        };
      },
    };
    return builder;
  }
  transact() {
    throw new Error("RECALL must not depend on KVS transactions for plain keys");
  }
}
const tick = () => new Promise<void>((r) => setImmediate(r));

// ---------------------------------------------------------------- Jira

type Perm = "BROWSE_PROJECTS" | "CREATE_ISSUES" | "ADMINISTER_PROJECTS" | "ASSIGN_ISSUES";
export interface FakeIssue {
  id: string;
  key: string;
  projectId: string;
  summary: string;
  status: "new" | "indeterminate" | "done";
  assignee?: string;
  properties: Record<string, unknown>;
  hiddenFrom: Set<string>;
  body?: unknown;
}

export const als = new AsyncLocalStorage<string>();

export class FakeJira {
  projects = [
    { id: "42", key: "QA" },
    { id: "43", key: "OPS" },
  ];
  users: Record<string, { name: string; perms: Record<string, Perm[]> }> = {};
  issues = new Map<string, FakeIssue>();
  nextId = 10050;
  posts: { user: string; body: any }[] = [];
  calls: string[] = [];
  /** POST behaviour: create then lose response, never create, reject, ok. */
  postMode: "ok" | "lostResponse" | "networkError" | "reject" | "server" = "ok";
  requiredFields: any[] = [];
  issueTypes = [
    { id: "1001", name: "Task", subtask: false },
    { id: "1002", name: "Sub-task", subtask: true },
    { id: "1003", name: "Investigation", subtask: false },
  ];
  constructor() {
    const all: Perm[] = ["BROWSE_PROJECTS", "CREATE_ISSUES", "ADMINISTER_PROJECTS", "ASSIGN_ISSUES"];
    const work: Perm[] = ["BROWSE_PROJECTS", "CREATE_ISSUES", "ASSIGN_ISSUES"];
    this.users = {
      admin: { name: "Ada Admin", perms: { "42": all, "43": all } },
      coord: { name: "Cole Coordinator", perms: { "42": work, "43": ["BROWSE_PROJECTS"] } },
      qa: { name: "Quinn Reviewer", perms: { "42": work } },
      qa2: { name: "Robin Reviewer", perms: { "42": work } },
      inv: { name: "Ivy Investigator", perms: { "42": work } },
      viewer: { name: "Vic Viewer", perms: { "42": ["BROWSE_PROJECTS"] } },
      outsider: { name: "Olly Outsider", perms: {} },
    };
  }
  user() {
    return als.getStore() ?? "anonymous";
  }
  has(user: string, projectId: string, perm: Perm) {
    return this.users[user]?.perms[projectId]?.includes(perm) ?? false;
  }
  visible(issue: FakeIssue, user = this.user()) {
    return this.has(user, issue.projectId, "BROWSE_PROJECTS") && !issue.hiddenFrom.has(user);
  }
  addIssue(projectId: string, summary: string, properties: Record<string, unknown> = {}) {
    const id = String(this.nextId++);
    const project = this.projects.find((p) => p.id === projectId)!;
    const issue: FakeIssue = {
      id,
      key: project.key + "-" + (Number(id) - 10000),
      projectId,
      summary,
      status: "new",
      properties,
      hiddenFrom: new Set(),
    };
    this.issues.set(id, issue);
    return issue;
  }
  byIdOrKey(idOrKey: string) {
    return this.issues.get(idOrKey) ?? [...this.issues.values()].find((i) => i.key === idOrKey);
  }
  json(issue: FakeIssue) {
    return {
      id: issue.id,
      key: issue.key,
      fields: {
        summary: issue.summary,
        project: { id: issue.projectId },
        status: {
          name: issue.status === "done" ? "Done" : issue.status === "new" ? "To Do" : "In Progress",
          statusCategory: { key: issue.status },
        },
        assignee: issue.assignee ? { displayName: this.users[issue.assignee]?.name ?? issue.assignee } : null,
      },
    };
  }

  async request(route: { value: string } | string, init?: { method?: string; body?: string }) {
    await tick();
    const path = typeof route === "string" ? route : route.value;
    const url = new URL("https://jira.test" + path);
    const q = url.searchParams;
    const user = this.user();
    const method = init?.method ?? "GET";
    this.calls.push(method + " " + url.pathname);
    const reply = (body: unknown, status = 200) => ({
      ok: status < 300,
      status,
      headers: { get: () => null },
      json: async () => structuredClone(body),
    });
    const p = url.pathname;
    if (p === "/rest/api/3/mypermissions") {
      const pid = q.get("projectId")!;
      const perms = (q.get("permissions") ?? "").split(",");
      return reply({
        permissions: Object.fromEntries(
          perms.map((k) => [k, { havePermission: this.has(user, pid, k as Perm) }]),
        ),
      });
    }
    let m = /^\/rest\/api\/3\/project\/([A-Z0-9_]+)$/.exec(p);
    if (m) {
      const project = this.projects.find((x) => x.key === m![1]);
      if (!project || !this.has(user, project.id, "BROWSE_PROJECTS")) return reply({}, 404);
      return reply(project);
    }
    m = /^\/rest\/api\/3\/issue\/createmeta\/(\d+)\/issuetypes(?:\/(\d+))?$/.exec(p);
    if (m) {
      if (!this.has(user, m[1], "CREATE_ISSUES")) return reply({}, 403);
      if (!m[2]) return reply({ issueTypes: this.issueTypes, total: this.issueTypes.length });
      const fields = [
        { fieldId: "summary", name: "Summary", required: true },
        { fieldId: "description", name: "Description", required: false },
        ...this.requiredFields,
      ];
      return reply({ fields, total: fields.length });
    }
    if (p === "/rest/api/3/search/jql") {
      const jql = q.get("jql") ?? "";
      const pm = /project = (\d+) AND issue\.property\[recall-link\]\.operationId = "([^"]+)"/.exec(jql);
      if (!pm) return reply({ errorMessages: ["unsupported jql"] }, 400);
      const issues = [...this.issues.values()].filter(
        (i) =>
          i.projectId === pm[1] &&
          (i.properties["recall-link"] as { operationId?: string })?.operationId === pm[2] &&
          this.visible(i),
      );
      return reply({ issues: issues.map((i) => this.json(i)) });
    }
    m = /^\/rest\/api\/3\/issue\/([A-Z0-9_-]+)\/properties\/([a-z-]+)$/.exec(p);
    if (m) {
      const issue = this.byIdOrKey(m[1]);
      if (!issue || !this.visible(issue)) return reply({}, 404);
      const value = issue.properties[m[2]];
      return value ? reply({ key: m[2], value }) : reply({}, 404);
    }
    m = /^\/rest\/api\/3\/issue\/([A-Z0-9_-]+)$/.exec(p);
    if (m && method === "GET") {
      const issue = this.byIdOrKey(m[1]);
      if (!issue || !this.visible(issue)) return reply({ errorMessages: ["not found"] }, 404);
      return reply(this.json(issue));
    }
    if (p === "/rest/api/3/issue" && method === "POST") {
      const body = JSON.parse(init!.body!);
      this.posts.push({ user, body });
      const pid = body.fields.project.id;
      if (!this.has(user, pid, "CREATE_ISSUES")) return reply({ errorMessages: ["No permission"] }, 403);
      if (this.postMode === "reject")
        return reply({ errors: { customfield_1: "Field is required" } }, 400);
      if (this.postMode === "networkError") throw new Error("socket hang up");
      if (this.postMode === "server") return reply({}, 503);
      const props = Object.fromEntries(
        (body.properties ?? []).map((x: { key: string; value: unknown }) => [x.key, x.value]),
      );
      const issue = this.addIssue(pid, body.fields.summary, props);
      issue.body = body;
      if (body.fields.assignee) issue.assignee = body.fields.assignee.accountId;
      if (this.postMode === "lostResponse") throw new Error("timeout after Jira committed");
      return reply({ id: issue.id, key: issue.key }, 201);
    }
    if (p === "/rest/api/3/user/permission/search") {
      const key = q.get("projectKey");
      const project = this.projects.find((x) => x.key === key)!;
      const only = q.get("accountId");
      const query = (q.get("query") ?? "").toLowerCase();
      const out = Object.entries(this.users)
        .filter(([id, u]) => this.has(id, project.id, "BROWSE_PROJECTS") && (!only || id === only))
        .filter(([, u]) => !query || u.name.toLowerCase().includes(query))
        .map(([accountId, u]) => ({ accountId, displayName: u.name, accountType: "atlassian", active: true }));
      return reply(out);
    }
    if (p === "/rest/api/3/user/assignable/search") {
      const project = this.projects.find((x) => x.key === q.get("project"))!;
      const id = q.get("accountId");
      if (!id) {
        const query = (q.get("query") ?? "").toLowerCase();
        return reply(
          Object.entries(this.users)
            .filter(([uid, u]) => this.has(uid, project.id, "ASSIGN_ISSUES") && u.name.toLowerCase().includes(query))
            .map(([accountId, u]) => ({ accountId, displayName: u.name })),
        );
      }
      return reply(
        this.has(id, project.id, "ASSIGN_ISSUES") || this.has(id, project.id, "CREATE_ISSUES")
          ? [{ accountId: id, displayName: this.users[id].name }]
          : [],
      );
    }
    if (p === "/rest/api/3/user/bulk") {
      const ids = q.getAll("accountId");
      return reply({
        values: ids.filter((id) => this.users[id]).map((id) => ({ accountId: id, displayName: this.users[id].name })),
      });
    }
    return reply({ errorMessages: ["unhandled " + method + " " + p] }, 404);
  }
}
