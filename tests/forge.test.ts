// The actual resolver is called with mocked Jira and KVS, without credentials.
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { Case, Result, Workspace } from "../src/contracts";
import { handler } from "../src";
import { late, receipts, resolution } from "../src/core/import";

const { requestJira, data } = vi.hoisted(() => ({
  requestJira: vi.fn(),
  data: new Map<string, unknown>(),
}));
vi.mock("@forge/api", () => ({
  default: { asUser: () => ({ requestJira }) },
  route: (parts: TemplateStringsArray, ...args: string[]) =>
    String.raw(parts, ...args),
  getAppContext: () => ({
    appAri: { appId: "APP" },
    environmentAri: { environmentId: "ENV" },
  }),
}));
vi.mock("@forge/kvs", () => ({
  kvs: {
    get: async (k: string) => structuredClone(data.get(k)),
    set: async (k: string, v: unknown, opts: { keyPolicy?: string }) => {
      if (opts.keyPolicy === "FAIL_IF_EXISTS" && data.has(k))
        throw Error("busy");
      data.set(k, structuredClone(v));
    },
    delete: async (k: string) => data.delete(k),
    transact() {
      const values = new Map<string, unknown>();
      return {
        set(k: string, v: unknown) {
          values.set(k, structuredClone(v));
          return this;
        },
        async execute() {
          values.forEach((v, k) => data.set(k, v));
        },
      };
    },
  },
}));
async function invoke<T = Case>(
  functionKey: string,
  payload: unknown = {},
  who = "user",
  project = "42",
  issueKey?: string,
) {
  const extension = {
    project: { id: project, key: "QA", type: "software" },
    issue: issueKey ? { key: issueKey } : undefined,
  };
  return (await handler(
    {
      context: { cloudId: "site-1", extension },
      call: { functionKey, payload },
    },
    { principal: { accountId: who } },
  )) as Result<T>;
}
const unwrap = <T>(result: Result<T>) => {
  if (!result.ok) throw new Error(result.message);
  return result.data;
};
const ref = { caseId: "RC-014", revision: 1 };
const create = () => invoke("loadSample", { sample: 0 }).then(unwrap);
const load = () => invoke<Workspace>("getCase").then(unwrap);
const task = {
  ...ref,
  command: {
    type: "task",
    findingId: "asset:B",
    operationId: "op-1",
    summary: "Check cleaning",
    fields: { priority: "2" },
  },
};
const reply = (body: unknown, status = 200) => ({
  ok: status < 300,
  status,
  json: async () => body,
});
let done = false,
  timeout = false,
  hidden = false,
  allowed = true,
  posts = 0,
  summary = "";
beforeEach(() => {
  done = timeout = hidden = false;
  allowed = true;
  posts = 0;
  data.clear();
  vi.stubEnv("RECALL_SITE_ID", "site-1");
  vi.stubEnv(
    "RECALL_ROLES",
    JSON.stringify({
      42: { user: "coordinator", judge: "observer", qa: "reviewer" },
    }),
  );
  vi.stubEnv("RECALL_JIRA_WRITES", "42");
  requestJira
    .mockReset()
    .mockImplementation(
      (path: string, options: { body: string; method: string }) => {
        if (path.includes("mypermissions"))
          return reply({
            permissions: {
              BROWSE_PROJECTS: { havePermission: allowed },
              CREATE_ISSUES: { havePermission: true },
            },
          });
        if (path.includes("issuetypes/"))
          return reply({
            total: 2,
            fields: [
              { fieldId: "description", name: "Description", required: false },
              {
                fieldId: "priority",
                name: "Priority",
                required: true,
                schema: { type: "priority" },
                allowedValues: [{ id: "2", name: "High" }],
              },
            ],
          });
        if (path.includes("createmeta"))
          return reply({
            total: 1,
            issueTypes: [{ id: "1001", name: "Task", subtask: false }],
          });
        if (options?.method === "POST") {
          posts++;
          const { fields } = JSON.parse(options.body);
          expect(fields).toMatchObject({
            priority: { id: "2" },
            project: { id: "42" },
            issuetype: { id: "1001" },
            description: { type: "doc", version: 1 },
          });
          summary = fields.summary;
          if (timeout) throw new Error("network timeout");
          return reply({ key: "QA-50" }, 201);
        }
        if (path.includes("issue/QA-51"))
          return reply({
            key: "QA-51",
            fields: {
              project: { id: "42" },
              summary,
              status: { statusCategory: { key: "new" } },
            },
          });
        if (path.includes("issue/QA-50"))
          return hidden
            ? reply({}, 404)
            : reply({
                key: "QA-50",
                fields: {
                  project: { id: "42" },
                  summary,
                  status: { statusCategory: { key: done ? "done" : "new" } },
                },
              });
        return reply({}, 404);
      },
    );
});
afterEach(() => vi.unstubAllEnvs());

describe("Forge resolver contracts against test doubles", () => {
  it("11 denies unknown projects, observers, missing permissions and forged browser identity", async () => {
    await create();
    expect(await invoke("loadSample", { sample: 1 }, "judge")).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    expect(await invoke("getCase", {}, "user", "44")).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    expect(
      await invoke("getCase", { accountId: "user" }, "unknown"),
    ).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    vi.stubEnv("RECALL_SITE_ID", "site-2");
    expect(await invoke("getCase")).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    vi.stubEnv("RECALL_SITE_ID", "site-1");
    allowed = false;
    expect(await invoke("getCase")).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    expect(data.size).toBe(3);
  });
  it("binds previews to actor and revision and exercises the full sample review", async () => {
    let c = await create();
    expect(c.tasks).toHaveLength(0);
    for (const file of [late, receipts, resolution]) {
      const r = { caseId: c.id, revision: c.revision };
      const { previewId } = unwrap(
        await invoke<{ previewId: string }>("previewImport", { ...r, file }),
      );
      expect((await load()).cases[0].revision).toBe(c.revision);
      const payload = { ...r, previewId, operationId: randomUUID() };
      expect(await invoke("commitImport", payload, "qa")).toMatchObject({
        ok: false,
        code: "STALE_REVISION",
      });
      c = unwrap(await invoke("commitImport", payload));
      expect(await invoke("commitImport", payload)).toMatchObject({
        ok: false,
        code: "STALE_REVISION",
      });
    }
    c = unwrap(
      await invoke("requestReview", {
        caseId: c.id,
        revision: c.revision,
        command: { type: "requestReview" },
      }),
    );
    expect(c.phase).toBe("In review");
    c = unwrap(
      await invoke(
        "signExercise",
        {
          caseId: c.id,
          revision: c.revision,
          command: { type: "sign", reason: "Exercise complete" },
        },
        "qa",
      ),
    );
    expect(c.phase).toBe("Exercise closed");
    expect(posts).toBe(0);
  });
  it("returns root-specific paths and grounded revision changes", async () => {
    await create();
    const r = unwrap(
      await invoke<{ paths: string[][] }>("trace", {
        ...ref,
        direction: "forward",
        nodeId: "SGR-0300",
      }),
    );
    expect(r.paths.flat()).toContain("B");
    expect(r.paths.flat()).not.toContain("A");
    const { previewId } = unwrap(
      await invoke<{ previewId: string }>("previewImport", {
        ...ref,
        file: late,
      }),
    );
    unwrap(
      await invoke("commitImport", {
        ...ref,
        previewId,
        operationId: randomUUID(),
      }),
    );
    const result = unwrap(
      await invoke<{ text: string }>("explainFinding", {
        ...ref,
        revision: 2,
        findingId: "changes",
      }),
    );
    expect(result.text).toContain("9,800");
  });
  it("12 leaves a timed out POST unconfirmed and relinks the marked task instead of retrying", async () => {
    await create();
    timeout = true;
    expect(await invoke("createFollowUp", task)).toMatchObject({
      ok: false,
      code: "UNCONFIRMED",
    });
    expect((await load()).cases[0].tasks[0].sync).toBe("unconfirmed");
    expect(await invoke("createFollowUp", task)).toMatchObject({
      ok: false,
      code: "STALE_REVISION",
    });
    expect(
      await invoke("createFollowUp", { ...task, revision: 2 }),
    ).toMatchObject({
      ok: false,
      code: "INVALID_RECORD",
    });
    const linked = unwrap(
      await invoke("relink", {
        ...ref,
        revision: 2,
        command: { type: "relink", findingId: "asset:B", key: "QA-50" },
      }),
    );
    expect(linked.tasks[0]).toMatchObject({ key: "QA-50", sync: "current" });
    expect(posts).toBe(1);
  });
  it("refreshes status and denies inaccessible issue details", async () => {
    await create();
    const c = unwrap(await invoke("createFollowUp", task));
    expect(c.tasks[0].done).toBe(false);
    done = true;
    const updated = unwrap(
      await invoke("refresh", {
        ...ref,
        revision: c.revision,
        command: { type: "refresh" },
      }),
    );
    expect(updated.tasks[0]).toMatchObject({
      done: true,
      url: "/browse/QA-50",
    });
    expect(
      unwrap(await invoke<Workspace>("getCase", {}, "judge", "42", "QA-50"))
        .cases,
    ).toHaveLength(1);
    hidden = true;
    const view = await load();
    expect(view.cases[0].stale).toBe(true);
    expect(JSON.stringify(view)).not.toContain("QA-50");
    expect(await invoke("getCase", {}, "judge", "42", "QA-50")).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
  });
  it("allows only an authorized coordinator to repair an inaccessible issue while stale", async () => {
    await create();
    const c = unwrap(await invoke("createFollowUp", task));
    hidden = true;
    const command = { type: "relink", findingId: "asset:B", key: "QA-51" };
    const payload = { ...ref, revision: c.revision, command };
    expect(await invoke("relink", payload, "judge")).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    expect(await invoke("relink", payload, "qa")).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    expect(
      await invoke("updateCase", {
        ...payload,
        command: { type: "tolerance", grams: 100 },
      }),
    ).toMatchObject({ ok: false, code: "STALE_REVISION" });
    const repaired = unwrap(await invoke("relink", payload));
    expect(repaired.stale).toBe(false);
    expect(repaired.tasks[0]).toMatchObject({ key: "QA-51", sync: "current" });
    expect(posts).toBe(1);
  });
  it("fails closed for disabled writes, invalid required options and client-supplied status", async () => {
    await create();
    expect(
      await invoke("updateCase", {
        ...ref,
        command: { type: "status", done: true, key: "QA-50" },
      }),
    ).toMatchObject({ ok: false });
    expect(
      await invoke("createFollowUp", {
        ...task,
        command: { ...task.command, fields: { priority: "0" } },
      }),
    ).toMatchObject({ ok: false });
    vi.stubEnv("RECALL_JIRA_WRITES", "");
    expect(await invoke("createFollowUp", task)).toMatchObject({
      ok: false,
      code: "UNAVAILABLE",
    });
    expect(posts).toBe(0);
  });
});
