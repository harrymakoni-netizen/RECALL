// Installation onboarding, role management and tenant/project isolation
// (mocked integration tests against in-memory Jira and KVS).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupState, Workspace } from "../src/contracts";
import { handler } from "../src";
import {
  invoke,
  jira,
  load,
  ready,
  reset,
  sampleCase,
  store,
  unwrap,
  useHandler,
} from "./helpers/harness";

vi.mock("@forge/kvs", async () => (await import("./helpers/harness")).kvsModule());
vi.mock("@forge/api", async (orig) =>
  (await import("./helpers/harness")).apiModule(await orig()),
);
useHandler(handler as never);
beforeEach(reset);

const setup = (user: string, where = {}) =>
  invoke<SetupState>(user, "getSetup", {}, where).then(unwrap);

describe("first-install onboarding", () => {
  it("shows an uninitialised project to every user who can browse it, without cases", async () => {
    for (const user of ["admin", "coord", "viewer"]) {
      const ws = unwrap(await invoke<Workspace>(user, "getCase"));
      expect(ws.cases).toEqual([]);
      expect(ws.setup).toMatchObject({ status: "uninitialised", project: { id: "42", key: "QA" } });
    }
    expect((await setup("admin")).user.canAdminister).toBe(true);
    expect((await setup("viewer")).user).toMatchObject({ canAdminister: false, role: null });
    expect(await invoke("outsider", "getSetup")).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("lets only a Jira project administrator initialise, assigning them coordinator", async () => {
    expect(await invoke("coord", "initialiseProject")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    const s = unwrap(await invoke<SetupState>("admin", "initialiseProject"));
    expect(s.status).toBe("ready");
    expect(s.config).toMatchObject({ version: 1, defaultRole: "observer", members: { admin: "coordinator" } });
    expect(s.config!.jira.writes).toBe(false);
    expect(s.issueTypes!.map((t) => t.name)).toEqual(["Task", "Investigation"]);
    expect(s.audit![0]).toMatchObject({ action: "Initialised RECALL", actor: "admin" });
    // Idempotent: a second initialisation returns the same configuration.
    expect(unwrap(await invoke<SetupState>("admin", "initialiseProject")).config!.version).toBe(1);
    // A user without an explicit role gets read-only evaluation access.
    expect((await load("viewer")).actor.role).toBe("observer");
  });

  it("resolves concurrent initialisation by two administrators to one configuration", async () => {
    jira.users.admin2 = { name: "Second Admin", perms: { "42": [...jira.users.admin.perms["42"]] } };
    const [a, b] = await Promise.all([
      invoke<SetupState>("admin", "initialiseProject"),
      invoke<SetupState>("admin2", "initialiseProject"),
    ]);
    const configs = [unwrap(a).config!, unwrap(b).config!];
    expect(configs[0]).toEqual(configs[1]);
    expect(Object.keys(configs[0].members)).toHaveLength(1);
  });

  it("lets a judge load a sample factory and explore without editing source or variables", async () => {
    unwrap(await invoke("admin", "initialiseProject"));
    const c = unwrap(await invoke("admin", "loadSample", { sample: 0 }));
    expect(c).toMatchObject({ id: "RC-014", projectId: "42", tasks: [] });
    const ws = await load("viewer");
    expect(ws.cases).toHaveLength(1);
    expect(await invoke("viewer", "loadSample", { sample: 1 })).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });
});

describe("role administration", () => {
  it("prevents ordinary users from granting themselves privileges", async () => {
    const s = await ready();
    for (const user of ["coord", "qa", "viewer"])
      expect(
        await invoke(user, "configureProject", { version: s.config!.version, members: { [user]: "coordinator", viewer: "coordinator" } }),
      ).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await invoke("viewer", "searchUsers", { query: "a" })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect((await load("viewer")).actor.role).toBe("observer");
  });

  it("versions every change, rejects stale edits and keeps an audit trail", async () => {
    const s = await ready();
    expect(
      await invoke("admin", "configureProject", { version: 1, defaultRole: "none" }),
    ).toMatchObject({ ok: false, code: "STALE_REVISION" });
    const next = unwrap(
      await invoke<SetupState>("admin", "configureProject", { version: s.config!.version, defaultRole: "none" }),
    );
    expect(next.config!.version).toBe(s.config!.version + 1);
    expect(next.audit!.map((x) => x.detail).join(" ")).toContain("Default access · none");
    // With default access off, users without a role are denied case data.
    const ws = unwrap(await invoke<Workspace>("viewer", "getCase"));
    expect(ws.cases).toEqual([]);
    expect(ws.setup!.user.role).toBeNull();
    expect(await invoke("viewer", "explainFinding", { caseId: "RC-014", revision: 1, findingId: "brief" })).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("only assigns roles to users who can browse the project and keeps a coordinator", async () => {
    const s = await ready();
    const v = s.config!.version;
    expect(await invoke("admin", "configureProject", { version: v, members: { outsider: "reviewer" } })).toMatchObject({ ok: false, code: "INVALID_RECORD" });
    expect(
      await invoke("admin", "configureProject", { version: v, members: { coord: null, admin: "reviewer" } }),
    ).toMatchObject({ ok: false, code: "INVALID_RECORD" });
    expect(await invoke("admin", "configureProject", { version: v, members: { coord: "superuser" } })).toMatchObject({ ok: false, code: "INVALID_RECORD" });
    const users = unwrap(await invoke<{ accountId: string }[]>("admin", "searchUsers", { query: "re" }));
    expect(users.map((u) => u.accountId)).toEqual(expect.arrayContaining(["qa", "qa2"]));
    expect(users.map((u) => u.accountId)).not.toContain("outsider");
  });

  it("requires a valid issue type before enabling Jira writes", async () => {
    const s = unwrap(await invoke<SetupState>("admin", "initialiseProject"));
    expect(await invoke("admin", "configureProject", { version: 1, jira: { writes: true } })).toMatchObject({ ok: false, code: "INVALID_RECORD" });
    expect(await invoke("admin", "configureProject", { version: 1, jira: { writes: true, issueTypeId: "1002" } })).toMatchObject({ ok: false, code: "INVALID_RECORD" });
    const ok = unwrap(await invoke<SetupState>("admin", "configureProject", { version: s.config!.version, jira: { writes: true, issueTypeId: "1003" } }));
    expect(ok.config!.jira).toEqual({ writes: true, issueTypeId: "1003", issueTypeName: "Investigation" });
    expect(ok.checks.find((c) => c.label === "Jira follow-up creation")).toMatchObject({ ok: true });
  });

  it("revokes access immediately when Jira permissions are withdrawn", async () => {
    await ready();
    await sampleCase();
    jira.users.coord.perms["42"] = [];
    expect(await invoke("coord", "getCase")).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });
});

describe("tenant and project isolation", () => {
  it("keeps two sites with the same numeric project ID apart", async () => {
    await ready({ cloudId: "site-1" });
    await sampleCase("coord", { cloudId: "site-1" });
    const other = unwrap(await invoke<Workspace>("coord", "getCase", {}, { cloudId: "site-2" }));
    expect(other.setup!.status).toBe("uninitialised");
    expect(other.cases).toEqual([]);
    expect([...store.data.keys()].every((k) => k.startsWith("s:site-1:"))).toBe(true);
  });

  it("keeps projects on one site apart, including issue panels", async () => {
    await ready();
    let c = await sampleCase();
    c = unwrap(
      await invoke("coord", "createFollowUp", {
        caseId: c.id,
        revision: c.revision,
        command: { type: "task", findingId: "asset:B", summary: "Check", operationId: crypto.randomUUID() },
      }),
    );
    // Project 43 is not initialised and cannot read project 42's case.
    expect(unwrap(await invoke<Workspace>("admin", "getCase", {}, { project: "43" })).cases).toEqual([]);
    expect(
      await invoke("admin", "explainFinding", { caseId: c.id, revision: c.revision, findingId: "brief" }, { project: "43" }),
    ).toMatchObject({ ok: false });
    // An issue panel in another project cannot open a QA issue.
    expect(await invoke("admin", "getCase", {}, { project: "43", issueKey: "QA-50" })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    // The issue panel is read-only.
    expect(
      await invoke("coord", "updateCase", { caseId: c.id, revision: c.revision, command: { type: "tolerance", grams: 1 } }, { issueKey: "QA-50" }),
    ).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("rejects malformed or missing trusted context", async () => {
    const run = handler as unknown as (r: unknown, x: unknown) => Promise<unknown>;
    expect(
      await run({ context: { cloudId: "site-1", extension: {} }, call: { functionKey: "getCase", payload: {} } }, { principal: { accountId: "coord" } }),
    ).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(
      await run({ context: { cloudId: "../x", extension: { project: { id: "42", key: "QA" } } }, call: { functionKey: "getCase", payload: {} } }, { principal: { accountId: "coord" } }),
    ).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });
});
