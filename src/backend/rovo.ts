// Rovo action handler for the ATLAS agent (and the optional MCP server).
//
// All actions are read-only (actionVerb GET). Identity comes from the
// invocation's trusted principal; the project is resolved as the user through
// Jira, then the same authorisation as the project page applies (Browse
// Projects plus a RECALL role in that project's configuration). Numbers come
// from the deterministic engines via core/insights.ts.
import { z } from "zod";
import type { Case } from "../contracts";
import * as insights from "../core/insights";
import { authorize, type Access } from "../adapters/access";
import { projectByKey } from "../adapters/jira";
import { cases, issueLink, read, registry, revision } from "../adapters/store";
import { cloudIdOf } from "./events";
import { inspectTasks } from "./cases";
import { toResult } from "./errors";

const inputs = z.object({
  projectKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  caseId: z.string().regex(/^RC-\d+(-\d+)?$/).optional(),
  findingId: z.string().min(1).max(200).optional(),
  lotId: z.string().min(1).max(64).optional(),
  nodeId: z.string().min(1).max(100).optional(),
  direction: z.enum(["forward", "backward"]).optional(),
  assetId: z.string().min(1).max(64).optional(),
  shipmentId: z.string().min(1).max(64).optional(),
  fromRevision: z.coerce.number().int().positive().optional(),
});
type Inputs = z.infer<typeof inputs>;

const jiraContext = z
  .object({
    projectKey: z.string().optional(),
    issueId: z.union([z.string(), z.number()]).transform(String).optional(),
  })
  .partial();

export async function rovoAccess(payload: unknown, context: unknown) {
  const accountId = (context as { principal?: { accountId?: unknown } })?.principal?.accountId;
  const cloudId = cloudIdOf(payload, context);
  if (typeof accountId !== "string" || !cloudId)
    throw Object.assign(new Error("ATLAS needs a signed-in Atlassian user."), { code: "FORBIDDEN" });
  const parsed = inputs.parse(payload ?? {});
  const jira = jiraContext.safeParse((payload as { context?: { jira?: unknown } })?.context?.jira ?? {});
  const key = parsed.projectKey ?? (jira.success ? jira.data.projectKey : undefined);
  if (!key)
    throw Object.assign(
      new Error("Name the Jira project key, or open ATLAS from a Jira project or issue."),
      { code: "INVALID_RECORD" },
    );
  // The lookup runs as the user, so an invisible project is indistinguishable
  // from a missing one.
  const project = await projectByKey(key);
  if (!project)
    throw Object.assign(new Error("No accessible project with that key."), { code: "FORBIDDEN" });
  const access = await authorize(
    { cloudId, accountId, extension: { project: { id: project.id, key: project.key } } },
    true,
  );
  return { access, input: parsed, issueId: jira.success ? jira.data.issueId : undefined };
}

async function pickCase(a: Access, input: Inputs, issueId?: string): Promise<Case> {
  let caseId = input.caseId;
  if (!caseId && issueId) {
    const link = await issueLink(a.scope.cloudId, issueId);
    if (link?.projectId === a.scope.projectId) caseId = link.caseId;
  }
  if (!caseId) {
    const ids = await cases(a.scope);
    if (ids.length !== 1)
      throw Object.assign(
        new Error(
          ids.length
            ? "Several investigations exist. Name one: " + ids.join(", ")
            : "This project has no investigations yet.",
        ),
        { code: "INVALID_RECORD" },
      );
    caseId = ids[0];
  }
  // The same user-scoped issue inspection as the project page.
  return inspectTasks(await read(a.scope, caseId), a);
}

type Action = (a: Access, c: Case, input: Inputs) => Promise<insights.Insight> | insights.Insight;
export const actions: Record<string, Action> = {
  "get-investigation-summary": (_a, c) => insights.summary(c),
  "generate-management-briefing": (_a, c) => insights.briefing(c),
  "explain-finding": (_a, c, i) => insights.explainFinding(c, i.findingId),
  "trace-material-lot": (_a, c, i) => insights.traceLot(c, i.nodeId ?? i.lotId, i.direction),
  "inspect-equipment-history": (_a, c, i) => insights.equipment(c, i.assetId),
  "reconcile-material-balance": (_a, c) => insights.balance(c),
  "list-missing-evidence": (_a, c) => insights.missingEvidence(c),
  "inspect-recovery-status": (_a, c, i) => insights.recoveryStatus(c, i.shipmentId),
  "assess-review-readiness": (_a, c) => insights.readiness(c),
  "compare-investigation-revisions": async (a, c, i) => {
    const from = i.fromRevision ?? c.revision - 1;
    const earlier = from < c.revision ? await revision(a.scope, c.id, from) : undefined;
    return insights.compare(c, earlier ? await inspectTasks(earlier, a) : undefined);
  },
};

async function run(name: string, payload: unknown, context: unknown) {
  try {
    const { access, input, issueId } = await rovoAccess(payload, context);
    if (name === "list-investigations") {
      const entries = (await registry(access.scope)).filter((e) => !e.archived);
      return {
        source: "RECALL deterministic engine",
        project: access.projectKey,
        investigations: entries.map((e) => ({ caseId: e.id, title: insights.clean(e.title, 120) })),
        disclosures: ["Synthetic exercise data."],
      };
    }
    const c = await pickCase(access, input, issueId);
    const answer = await actions[name](access, c, input);
    return {
      ...answer,
      project: access.projectKey,
      jira: c.tasks
        .filter((t) => t.sync === "current" && t.key)
        .map((t) => ({ key: t.key, findingId: t.findingId, done: t.done, url: t.url })),
    };
  } catch (error) {
    const result = toResult(error);
    return result.ok
      ? { error: "UNAVAILABLE", message: "ATLAS could not read RECALL." }
      : { error: result.code, message: result.message };
  }
}

type Handler = (payload: unknown, context: unknown) => Promise<unknown>;
const bind = (name: string): Handler => (payload, context) => run(name, payload, context);

// One Forge function per action keeps the dispatch explicit and independent
// of which module key the platform reports in the invocation context.
export const atlasList = bind("list-investigations");
export const atlasSummary = bind("get-investigation-summary");
export const atlasBriefing = bind("generate-management-briefing");
export const atlasFinding = bind("explain-finding");
export const atlasTrace = bind("trace-material-lot");
export const atlasEquipment = bind("inspect-equipment-history");
export const atlasBalance = bind("reconcile-material-balance");
export const atlasEvidence = bind("list-missing-evidence");
export const atlasRecovery = bind("inspect-recovery-status");
export const atlasReadiness = bind("assess-review-readiness");
export const atlasCompare = bind("compare-investigation-revisions");
