// Shared mocked-integration harness. Each test file must hoist these mocks:
//
//   vi.mock("@forge/kvs", async () => (await import("./helpers/harness")).kvsModule());
//   vi.mock("@forge/api", async (orig) => (await import("./helpers/harness")).apiModule(await orig()));
//
// The real @forge/api `route` is kept, so URL escaping is exercised.
import { als, FakeJira, FakeKvs } from "./fakes";
import type { Case, Result, Workspace } from "../../src/contracts";

export const store = new FakeKvs();
export const jira = new FakeJira();

export function reset() {
  store.data.clear();
  store.failSet = null;
  store.sets = 0;
  Object.assign(jira, new FakeJira());
}

export const kvsModule = () => ({ kvs: store, default: store });
export function apiModule(real: Record<string, unknown>) {
  const asUser = () => ({
    requestJira: (r: unknown, i?: unknown) => jira.request(r as never, i as never),
  });
  return {
    ...real,
    default: { ...(real.default as object), asUser },
    asUser,
    getAppContext: () => ({
      appAri: { appId: "APP" },
      environmentAri: { environmentId: "ENV" },
    }),
  };
}

export interface Where {
  project?: string;
  issueKey?: string;
  cloudId?: string;
}
const keys: Record<string, string> = { "42": "QA", "43": "OPS" };

type Handler = (req: unknown, runtime: unknown) => Promise<unknown>;
let resolverHandler: Handler | undefined;
export function useHandler(h: Handler) {
  resolverHandler = h;
}

export async function invoke<T = Case>(
  user: string,
  functionKey: string,
  payload: unknown = {},
  where: Where = {},
): Promise<Result<T>> {
  const project = where.project ?? "42";
  const extension = {
    project: { id: project, key: keys[project] ?? "QA", type: "software" },
    ...(where.issueKey ? { issue: { key: where.issueKey } } : {}),
  };
  return als.run(user, async () =>
    (await resolverHandler!(
      {
        context: { cloudId: where.cloudId ?? "site-1", extension },
        call: { functionKey, payload },
      },
      { principal: { accountId: user } },
    )) as Result<T>,
  );
}

export function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.code + ": " + r.message);
  return r.data;
}

/** Initialises project 42 with roles and Jira writes enabled. */
export async function ready(opts: { writes?: boolean; project?: string; cloudId?: string } = {}) {
  const where = { project: opts.project, cloudId: opts.cloudId };
  let s = unwrap(await invoke<any>("admin", "initialiseProject", {}, where));
  s = unwrap(
    await invoke<any>(
      "admin",
      "configureProject",
      {
        version: s.config.version,
        members: { coord: "coordinator", qa: "reviewer", qa2: "reviewer", inv: "investigator" },
        ...(opts.writes === false ? {} : { jira: { writes: true, issueTypeId: "1001" } }),
      },
      where,
    ),
  );
  return s;
}

export const load = (user = "coord", where: Where = {}) =>
  invoke<Workspace>(user, "getCase", {}, where).then(unwrap);
export const sampleCase = (user = "coord", where: Where = {}) =>
  invoke(user, "loadSample", { sample: 0 }, where).then(unwrap);
export const ref = (c: Case) => ({ caseId: c.id, revision: c.revision });

/** Preview then commit an import as `user`. */
export async function importFile(c: Case, file: unknown, user = "coord", where: Where = {}) {
  const preview = unwrap(
    await invoke<{ previewId: string }>(user, "previewImport", { ...ref(c), file }, where),
  );
  return unwrap(
    await invoke(user, "commitImport", {
      ...ref(c),
      previewId: preview.previewId,
      operationId: crypto.randomUUID(),
    }, where),
  );
}

export async function command(user: string, name: string, c: Case, cmd: unknown, where: Where = {}) {
  return invoke<Case>(user, name, { ...ref(c), command: cmd }, where);
}

/** Runs a Forge function handler (event or action) as a user. */
export function asUser<T>(user: string, run: () => Promise<T>) {
  return als.run(user, run);
}
