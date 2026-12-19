// Installation-aware authorisation.
//
// Identity, site and project come only from the trusted Forge invocation
// context; nothing in a client payload can change them. Every request then
// checks the user's live Jira permissions (as the user) and the RECALL role
// stored in this installation's project configuration. Project administration
// in Jira (ADMINISTER_PROJECTS) is the only route to initialise RECALL or to
// change roles, so ordinary users cannot grant themselves privileges.
import { getAppContext } from "@forge/api";
import { z } from "zod";
import type { Actor, ProjectConfig, Role } from "../contracts";
import { issueInfo, myPermissions, type Permissions } from "./jira";
import { fail, forbidden, readConfig, type Scope } from "./store";

const projectKey = z.string().regex(/^[A-Z][A-Z0-9_]*$/);
export const contextSchema = z.object({
  cloudId: z.string().regex(/^[A-Za-z0-9-]{1,64}$/),
  accountId: z.string().regex(/^[A-Za-z0-9:_-]{1,128}$/),
  extension: z.object({
    project: z.object({
      id: z.string().regex(/^\d+$/),
      key: projectKey,
      type: z.string().optional(),
    }),
    issue: z
      .object({
        id: z.union([z.string(), z.number()]).optional(),
        key: z.string().regex(/^[A-Z][A-Z0-9_]*-\d+$/),
      })
      .optional(),
  }),
});

export interface Access {
  actor: Actor;
  scope: Scope;
  projectKey: string;
  issueKey?: string;
  projectUrl: string;
  permissions: Permissions;
  config?: ProjectConfig;
  /** The user's RECALL role, or null when they have none. */
  role: Role | null;
  /** True only when Jira writes are enabled and the user may create issues. */
  mayCreate: boolean;
}

export function roleFor(
  config: ProjectConfig | undefined,
  accountId: string,
): Role | null {
  if (!config) return null;
  if (Object.hasOwn(config.members, accountId)) return config.members[accountId];
  return config.defaultRole === "observer" ? "observer" : null;
}

function projectUrl(type: string | undefined, key: string) {
  try {
    const { appAri, environmentAri } = getAppContext();
    const kind = ["software", "business", "service_desk"].includes(type ?? "")
      ? type
      : "software";
    return `/jira/${kind}/projects/${key}/apps/${appAri.appId}/${environmentAri.environmentId}`;
  } catch {
    return "";
  }
}

/** Resolves trusted identity and live permissions. With `requireRole` the
 * user must hold a RECALL role in an initialised project. */
export async function authorize(
  context: unknown,
  requireRole = true,
): Promise<Access> {
  const parsed = contextSchema.safeParse(context);
  if (!parsed.success) return forbidden();
  const {
    cloudId,
    accountId,
    extension: { project, issue },
  } = parsed.data;
  const scope: Scope = { cloudId, projectId: project.id };
  const permissions = await myPermissions(project.id);
  if (!permissions.browse) return forbidden();
  const config = await readConfig(scope);
  const role = roleFor(config, accountId);
  if (requireRole) {
    if (!config)
      fail(
        "NOT_CONFIGURED",
        "RECALL has not been initialised for this project. A Jira project administrator can initialise it.",
      );
    if (!role)
      fail(
        "FORBIDDEN",
        "You do not have a RECALL role in this project. Ask a project administrator.",
      );
  }
  // An issue panel only serves issues this user can see in this project.
  if (issue && !(await issueInfo(project.id, issue.key))) return forbidden();
  const actor: Actor = { id: accountId, projectId: project.id, role: role ?? "observer" };
  return {
    actor,
    scope,
    projectKey: project.key,
    issueKey: issue?.key,
    projectUrl: projectUrl(project.type, project.key),
    permissions,
    config,
    role,
    mayCreate:
      role === "coordinator" &&
      permissions.create &&
      !!config?.jira.writes &&
      !!config.jira.issueTypeId,
  };
}
