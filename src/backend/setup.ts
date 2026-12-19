// Project onboarding and administration. Only Jira project administrators
// (ADMINISTER_PROJECTS, verified live as the user) can initialise RECALL or
// change its configuration. Every change is versioned and audited.
import { z } from "zod";
import type {
  ConfigChange,
  ProjectConfig,
  Role,
  SetupCheck,
  SetupState,
} from "../contracts";
import type { Access } from "../adapters/access";
import {
  canBrowse,
  displayNames,
  issueTypes,
  searchUsers,
  taskMetadata,
} from "../adapters/jira";
import {
  audit,
  auditTrail,
  fail,
  readConfig,
  stale,
  writeConfig,
} from "../adapters/store";

const role = z.enum(["coordinator", "investigator", "reviewer", "observer"]);
const account = z.string().regex(/^[A-Za-z0-9:_-]{1,128}$/);
export const changeSchema = z.strictObject({
  version: z.number().int().positive(),
  defaultRole: z.enum(["observer", "none"]).optional(),
  members: z.record(account, role.nullable()).optional(),
  jira: z
    .strictObject({
      writes: z.boolean(),
      issueTypeId: z.string().regex(/^\d+$/).optional(),
    })
    .optional(),
});
export const MAX_MEMBERS = 100;

const requireAdmin = (a: Access) => {
  if (!a.permissions.administer)
    fail(
      "FORBIDDEN",
      "Only a Jira project administrator can change RECALL settings.",
    );
};

async function checks(a: Access, detailed: boolean): Promise<SetupCheck[]> {
  const out: SetupCheck[] = [
    {
      label: "Trusted site context",
      ok: true,
      detail: "Site and account come from the Forge invocation context.",
    },
    {
      label: "Browse project",
      ok: a.permissions.browse,
      detail: a.permissions.browse ? "Granted by Jira." : "Missing.",
    },
    {
      label: "RECALL initialised",
      ok: !!a.config,
      detail: a.config
        ? `Configuration version ${a.config.version}.`
        : "Not yet initialised for this project.",
    },
    {
      label: "Your RECALL role",
      ok: !!a.role,
      detail: a.role ?? "No role. Ask a project administrator.",
    },
    {
      label: "Create issues",
      ok: a.permissions.create,
      detail: a.permissions.create
        ? "Granted by Jira."
        : "Missing. Jira follow-ups cannot be created by you.",
    },
  ];
  if (a.config) {
    const writes = a.config.jira;
    let detail = writes.writes
      ? `Enabled · ${writes.issueTypeName ?? "issue type"}`
      : "Disabled. Follow-ups can be previewed but not created.";
    let ok = writes.writes && !!writes.issueTypeId;
    if (ok && detailed && a.permissions.administer) {
      try {
        const meta = await taskMetadata(
          a.scope.projectId,
          a.projectKey,
          writes.issueTypeId!,
        );
        detail += ` · ${meta.fields.length} additional required field(s) supported.`;
      } catch (error) {
        ok = false;
        detail = (error as Error).message;
      }
    }
    out.push({ label: "Jira follow-up creation", ok, detail });
  }
  return out;
}

/** Detailed state (metadata probe, issue types, names, audit) is only built
 * for the onboarding and settings screens, never on every workspace load. */
export async function setupState(a: Access, detailed = true): Promise<SetupState> {
  const state: SetupState = {
    status: a.config ? "ready" : "uninitialised",
    project: { id: a.scope.projectId, key: a.projectKey },
    user: {
      accountId: a.actor.id,
      role: a.role,
      canBrowse: a.permissions.browse,
      canCreateIssues: a.permissions.create,
      canAdminister: a.permissions.administer,
    },
    checks: await checks(a, detailed),
  };
  if (detailed && a.permissions.administer) {
    state.issueTypes = await issueTypes(a.scope.projectId).catch(() => []);
    if (a.config) {
      state.config = a.config;
      state.names = await displayNames(Object.keys(a.config.members)).catch(
        () => ({}),
      );
      state.audit = await auditTrail(a.scope, 20).catch(() => []);
    }
  }
  return state;
}

export async function initialise(a: Access, now: string): Promise<SetupState> {
  requireAdmin(a);
  if (a.config) return setupState(a);
  const config: ProjectConfig = {
    schema: 1,
    projectId: a.scope.projectId,
    projectKey: a.projectKey,
    version: 1,
    initialisedBy: a.actor.id,
    initialisedAt: now,
    updatedBy: a.actor.id,
    updatedAt: now,
    // Default read-only access for everyone who can browse the project keeps
    // the evaluation experience available without granting edit rights.
    defaultRole: "observer",
    members: { [a.actor.id]: "coordinator" },
    jira: { writes: false },
  };
  try {
    await writeConfig(a.scope, config);
  } catch (error) {
    // Another administrator initialised concurrently; show their result.
    if ((error as { code?: string }).code !== "STALE_REVISION") throw error;
  }
  const saved = (await readConfig(a.scope))!;
  if (saved.version === 1 && saved.initialisedBy === a.actor.id)
    await audit(a.scope, {
      time: now,
      actor: a.actor.id,
      action: "Initialised RECALL",
      detail: "Initialiser assigned coordinator. Others default to observer.",
    });
  return setupState({
    ...a,
    config: saved,
    role: saved.members[a.actor.id] ?? "observer",
  });
}


export async function configure(
  a: Access,
  raw: unknown,
  now: string,
): Promise<SetupState> {
  requireAdmin(a);
  if (!a.config) fail("NOT_CONFIGURED", "Initialise RECALL first.");
  const change: ConfigChange = changeSchema.parse(raw);
  const current = a.config;
  if (change.version !== current.version) stale();
  const next: ProjectConfig = structuredClone(current);
  const details: string[] = [];
  if (change.defaultRole && change.defaultRole !== current.defaultRole) {
    next.defaultRole = change.defaultRole;
    details.push("Default access · " + change.defaultRole);
  }
  for (const [id, value] of Object.entries(change.members ?? {})) {
    if (value === null) {
      if (Object.hasOwn(next.members, id)) {
        delete next.members[id];
        details.push("Removed " + id);
      }
      continue;
    }
    if (next.members[id] === value) continue;
    if (!Object.hasOwn(next.members, id) && !(await canBrowse(a.projectKey, id)))
      fail(
        "INVALID_RECORD",
        "That user cannot browse this Jira project, so cannot receive a RECALL role.",
      );
    next.members[id] = value as Role;
    details.push(id + " → " + value);
  }
  if (Object.keys(next.members).length > MAX_MEMBERS)
    fail("INVALID_RECORD", `At most ${MAX_MEMBERS} explicit members.`);
  if (!Object.values(next.members).includes("coordinator"))
    fail("INVALID_RECORD", "Keep at least one coordinator.");
  if (change.jira) {
    if (change.jira.writes && !change.jira.issueTypeId)
      fail("INVALID_RECORD", "Choose an issue type before enabling Jira writes.");
    if (change.jira.issueTypeId) {
      const type = (await issueTypes(a.scope.projectId)).find(
        (t) => t.id === change.jira!.issueTypeId,
      );
      if (!type) fail("INVALID_RECORD", "Unknown or unavailable issue type.");
      next.jira = { writes: change.jira.writes, issueTypeId: type.id, issueTypeName: type.name };
    } else next.jira = { writes: false };
    if (JSON.stringify(next.jira) !== JSON.stringify(current.jira))
      details.push(
        "Jira writes · " +
          (next.jira.writes ? "enabled (" + next.jira.issueTypeName + ")" : "disabled"),
      );
  }
  if (!details.length) return setupState(a);
  next.version = current.version + 1;
  next.updatedAt = now;
  next.updatedBy = a.actor.id;
  await writeConfig(a.scope, next);
  await audit(a.scope, {
    time: now,
    actor: a.actor.id,
    action: "Changed RECALL settings",
    detail: details.join(" · ").slice(0, 500),
  });
  return setupState({ ...a, config: next, role: next.members[a.actor.id] ?? (next.defaultRole === "observer" ? "observer" : null) });
}

export async function findUsers(a: Access, raw: unknown) {
  requireAdmin(a);
  const { query } = z
    .strictObject({ query: z.string().trim().min(1).max(60) })
    .parse(raw);
  return searchUsers(a.projectKey, query);
}
