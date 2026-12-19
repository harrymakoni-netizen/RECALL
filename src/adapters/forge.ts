// Imported by the forge build only. No local state is a source of authority
// here: every call goes through Forge Bridge to the resolver, which derives
// identity, site and project from the trusted invocation context.
import { invoke, router } from "@forge/bridge";
import type {
  AtlasAnswer,
  Case,
  Command,
  ConfigChange,
  FollowUpPreview,
  ImportFile,
  Result,
  Service,
  SetupState,
  TaskMetadata,
  UserRef,
  Workspace,
} from "../contracts";

async function call<T>(
  name: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  let response: unknown;
  try {
    response = await invoke<Result<T>>(name, payload);
  } catch {
    // Never fall back to local behaviour in Forge: surface a recoverable error.
    throw Object.assign(
      new Error("RECALL's Forge backend could not be reached. Reload to retry."),
      { code: "UNAVAILABLE" },
    );
  }
  const result = (
    response && typeof response === "object" && "body" in response
      ? response.body
      : response
  ) as Result<T> | undefined;
  if (!result || typeof result !== "object" || !("ok" in result))
    throw Object.assign(new Error("Unexpected response from RECALL."), {
      code: "UNAVAILABLE",
    });
  if (!result.ok)
    throw Object.assign(new Error(result.message), {
      code: result.code,
      field: result.field,
    });
  return result.data;
}
const ref = (c: Case) => ({ caseId: c.id, revision: c.revision });
const identity = (c: Case, file: ImportFile) => JSON.stringify([ref(c), file]);
let preview:
  | { key: string; previewId: string; operationId: string }
  | undefined;

const resolvers: Record<Exclude<Command["type"], "import">, string> = {
  task: "createFollowUp",
  status: "updateCase",
  refresh: "refresh",
  relink: "relink",
  reconcile: "reconcileFollowUp",
  release: "releaseFollowUp",
  reviewEvidence: "reviewEvidence",
  revokeEvidence: "reviewEvidence",
  requestReview: "requestReview",
  sign: "signExercise",
  reopen: "reopenCase",
  root: "updateCase",
  tolerance: "updateCase",
};

export const service: Service = {
  load: () => call<Workspace>("getCase"),
  create: (sample) => call<Case>("loadSample", { sample }),
  taskMetadata: (c) => call<TaskMetadata>("taskMetadata", ref(c)),
  previewFollowUp: (c, findingId) =>
    call<FollowUpPreview>("previewFollowUp", {
      ...ref(c),
      findingId,
      operationId: crypto.randomUUID(),
    }),
  setup: () => call<SetupState>("getSetup"),
  initialise: () => call<SetupState>("initialiseProject"),
  configure: (change: ConfigChange) =>
    call<SetupState>("configureProject", { ...change }),
  searchUsers: (query) => call<UserRef[]>("searchUsers", { query }),
  searchAssignees: (query) => call<UserRef[]>("searchAssignees", { query }),
  archiveCase: async (c, confirm) => {
    await call("archiveCase", { ...ref(c), confirm });
  },
  explain: (c, findingId) =>
    call<AtlasAnswer>("explainFinding", { ...ref(c), findingId }),
  async preview(c, file) {
    const result = await call<{ snapshot: Case; previewId: string }>(
      "previewImport",
      { ...ref(c), file },
    );
    preview = {
      key: identity(c, file),
      previewId: result.previewId,
      operationId: crypto.randomUUID(),
    };
    return result.snapshot;
  },
  async execute(c, command) {
    if (command.type === "import") {
      if (!preview || preview.key !== identity(c, command.file))
        throw new Error(
          "Preview these records against the current revision first.",
        );
      const { previewId, operationId } = preview;
      return call<Case>("commitImport", { ...ref(c), previewId, operationId });
    }
    return call<Case>(resolvers[command.type], { ...ref(c), command });
  },
};

export async function openJira(path: string) {
  if (!/^\/(?:browse|jira)\/[A-Za-z0-9_/-]+$/.test(path))
    throw new Error("Expected a Jira issue or project path.");
  return router.open(path);
}
