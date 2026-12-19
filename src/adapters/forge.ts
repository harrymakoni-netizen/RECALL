// Imported by the forge build only. No local state is a source of authority here.
import { invoke, router } from "@forge/bridge";
import type {
  AtlasAnswer,
  Case,
  ImportFile,
  Result,
  Service,
  TaskMetadata,
  Workspace,
} from "../contracts";

async function call<T>(
  name: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const response = await invoke<Result<T>>(name, payload);
  const result = "body" in response ? response.body : response;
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
  { key: string; previewId: string; operationId: string } | undefined;

export const service: Service = {
  load: () => call<Workspace>("getCase"),
  create: (sample) => call<Case>("loadSample", { sample }),
  taskMetadata: (c) => call<TaskMetadata>("taskMetadata", ref(c)),
  explain: (c, findingId) =>
    call<AtlasAnswer>("explainFinding", { ...ref(c), findingId }),
  async preview(c, file) {
    const result = await call<{ snapshot: Case; previewId: string }>(
      "previewImport",
      {
        ...ref(c),
        file,
      },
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
    const op = {
      task: "createFollowUp",
      status: "updateCase",
      refresh: "refresh",
      relink: "relink",
      reviewEvidence: "reviewEvidence",
      requestReview: "requestReview",
      sign: "signExercise",
      root: "updateCase",
      tolerance: "updateCase",
    }[command.type];
    return call<Case>(op, { ...ref(c), command });
  },
};

export async function openJira(path: string) {
  if (!/^\/(?:browse|jira)\/[A-Za-z0-9_/-]+$/.test(path))
    throw new Error("Expected a Jira issue or project path.");
  return router.open(path);
}
