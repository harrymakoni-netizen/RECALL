export interface Meta {
  occurredAt?: string;
  capturedAt?: string;
  source?: string;
  revision?: number;
}
export interface Lot extends Meta {
  lotId: string;
  supplierId: string;
  receivedG: number;
  receivedAt: string;
}
export interface Run extends Meta {
  runId: string;
  assetId: string;
  start: string;
  end: string;
  outputLot: string;
  outputUnits: number;
  product?: string;
}
export interface Input extends Meta {
  inputId: string;
  lotId: string;
  runId: string;
  massG: number;
}
export interface Cleaning extends Meta {
  id: string;
  assetId: string;
  start: string;
  end: string;
  evidenceId: string;
  approved: boolean;
}
export interface Disposition extends Meta {
  id: string;
  lotId: string;
  kind: "stock" | "waste";
  massG: number;
  asOf: string;
  location?: string;
}
export interface Shipment extends Meta {
  shipmentId: string;
  outputLot: string;
  destinationId: string;
  units: number;
}
export interface Receipt extends Meta {
  id: string;
  issuerId: string;
  reference: string;
  shipmentId: string;
  units: number;
  evidenceId: string;
}
export interface Evidence extends Meta {
  id: string;
  sourceId: string;
  submittedBy: string;
  verifiedBy?: string;
  state: "pending" | "accepted" | "rejected";
  reason: string;
}
export interface Records {
  lots: Lot[];
  runs: Run[];
  inputs: Input[];
  cleanings: Cleaning[];
  dispositions: Disposition[];
  shipments: Shipment[];
  receipts: Receipt[];
  evidence: Evidence[];
}
export type ImportFile = Partial<Records> & {
  schema: 1;
  plantId: string;
  importId: string;
  correction?: boolean;
};
export type Role = "coordinator" | "investigator" | "reviewer" | "observer";
export interface Task {
  findingId: string;
  key: string;
  summary: string;
  done: boolean;
  sync: "current" | "unconfirmed" | "missing";
  url?: string;
  /** Forge only. Stable Jira issue ID; keys can change when issues move. */
  issueId?: string;
  /** Forge only. Correlation ID written to the issue's recall-link property. */
  operationId?: string;
  /** Forge only. Time the creation request was reserved, for reconciliation. */
  reservedAt?: string;
  /** Forge only. Jira status name read as the current user at last refresh. */
  status?: string;
  /** Forge only. Assignee display name read as the current user. */
  assignee?: string;
}
export interface Decision {
  actor: string;
  revision: number;
  action: string;
  reason: string;
  time: string;
  previousRevision: number;
}
export interface Case extends Records {
  id: string;
  projectId: string;
  plantId: string;
  title: string;
  rootLotId: string;
  revision: number;
  phase: "Investigating" | "In review" | "Exercise closed" | "Reopened";
  mode: "sample";
  toleranceG: number;
  tasks: Task[];
  decisions: Decision[];
  imports: Record<string, string>;
  lastSync: string;
  stale: boolean;
}
export type Rule =
  | "mass"
  | "asset"
  | "overlap"
  | "stock"
  | "waste"
  | "duplicate"
  | "over"
  | "receipt"
  | "dispatch"
  | "input"
  | "task"
  | "conflict"
  | "approval";
export interface Finding {
  id: string;
  rule: Rule;
  subjectId: string;
  title: string;
  explanation: string;
  path: string[];
  sources: string[];
  timestamps: string[];
  uncertainty: "recorded" | "potential" | "unknown";
  action: string;
  owner: string;
  due: string;
  resolved: boolean;
}
export interface Edge {
  from: string;
  to: string;
  kind: "record" | "asset" | "context";
  via?: string;
}
export interface Trace {
  direct: string[];
  indirect: string[];
  directUnits: number;
  indirectUnits: number;
  edges: Edge[];
  paths: Record<string, string[][]>;
  findings: Finding[];
}
export interface Mass {
  receivedG: number | null;
  usedG: number;
  stockG: number | null;
  wasteG: number | null;
  gapG: number | null;
  balanced: boolean;
}
export interface Recovery {
  rows: {
    shipment: Shipment;
    verified: number;
    missing: number;
    conflicts: string[];
  }[];
  shipped: number;
  verified: number;
  missing: number;
  findings: Finding[];
}
export interface Analysis {
  trace: Trace;
  mass: Mass;
  recovery: Recovery;
  findings: Finding[];
  checks: { label: string; ok: boolean; detail: string }[];
  eligible: boolean;
}
export interface Actor {
  id: string;
  role: Role;
  projectId: string;
}
export type Command =
  | { type: "import"; file: ImportFile }
  | { type: "root"; lotId: string }
  | { type: "tolerance"; grams: number }
  | {
      type: "task";
      findingId: string;
      summary: string;
      operationId: string;
      fields?: Record<string, unknown>;
      /** Forge only. Jira account ID validated against assignable users. */
      assignee?: string;
    }
  | { type: "status"; key: string; done: boolean }
  | { type: "refresh" }
  | { type: "relink"; findingId: string; key: string }
  | {
      type: "reviewEvidence";
      evidenceId: string;
      verdict: "accepted" | "rejected";
      reason: string;
    }
  /** Returns an accepted or rejected item to pending, with a reason. */
  | { type: "revokeEvidence"; evidenceId: string; reason: string }
  | { type: "requestReview" }
  | { type: "sign"; reason: string }
  /** Withdraws a pending review or reopens a closed exercise with a reason. */
  | { type: "reopen"; reason: string }
  /** Forge only. Searches Jira for an unconfirmed creation by correlation ID. */
  | { type: "reconcile"; findingId: string }
  /** Forge only. Releases an unconfirmed reservation after a confirmed absence. */
  | { type: "release"; findingId: string };
export interface AtlasAnswer {
  text: string;
  sources: string[];
  revision: number;
  questions: string[];
}
export interface Workspace {
  cases: Case[];
  actor: Actor;
  issueKey?: string;
  projectUrl?: string;
  /** Forge only. Installation and project onboarding state. */
  setup?: SetupState;
}
export interface Service {
  taskMetadata?(c: Case): Promise<TaskMetadata>;
  /** Forge only. Server-built Jira follow-up preview for an open finding. */
  previewFollowUp?(c: Case, findingId: string): Promise<FollowUpPreview>;
  /** Forge only. Onboarding and administration. */
  setup?(): Promise<SetupState>;
  initialise?(): Promise<SetupState>;
  configure?(change: ConfigChange): Promise<SetupState>;
  searchUsers?(query: string): Promise<UserRef[]>;
  searchAssignees?(query: string): Promise<UserRef[]>;
  archiveCase?(c: Case, confirm: string): Promise<void>;
  load(): Promise<Workspace>;
  create(sample: number): Promise<Case>;
  preview(c: Case, file: ImportFile): Promise<Case>;
  execute(c: Case, command: Command): Promise<Case>;
  explain(c: Case, findingId: string): Promise<AtlasAnswer>;
}
export type ErrorCode =
  | "FORBIDDEN"
  | "STALE_REVISION"
  | "INVALID_RECORD"
  | "UNCONFIRMED"
  | "UNAVAILABLE"
  | "NOT_CONFIGURED";
export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; code: ErrorCode; message: string; field?: string };
export interface TaskMetadata {
  projectId: string;
  projectKey: string;
  issueTypeId: string;
  issueTypeName: string;
  fields: {
    id: string;
    name: string;
    options?: { id: string; value: string }[];
  }[];
}

/** Installation onboarding and project configuration (Forge only). */
export interface UserRef {
  accountId: string;
  displayName: string;
}
export interface ProjectConfig {
  schema: 1;
  projectId: string;
  projectKey: string;
  version: number;
  initialisedBy: string;
  initialisedAt: string;
  updatedBy: string;
  updatedAt: string;
  /** Role for users with Browse Projects but no explicit membership. */
  defaultRole: "observer" | "none";
  members: Record<string, Role>;
  jira: { writes: boolean; issueTypeId?: string; issueTypeName?: string };
}
export interface ConfigChange {
  version: number;
  defaultRole?: "observer" | "none";
  members?: Record<string, Role | null>;
  jira?: { writes: boolean; issueTypeId?: string };
}
export interface SetupCheck {
  label: string;
  ok: boolean;
  detail: string;
}
export interface SetupState {
  status: "uninitialised" | "ready";
  project: { id: string; key: string };
  user: {
    accountId: string;
    role: Role | null;
    canBrowse: boolean;
    canCreateIssues: boolean;
    canAdminister: boolean;
  };
  checks: SetupCheck[];
  /** Present for project administrators only. */
  config?: ProjectConfig;
  issueTypes?: { id: string; name: string }[];
  names?: Record<string, string>;
  audit?: { time: string; actor: string; action: string; detail: string }[];
  /** Case ID → time a Jira event for a linked issue arrived after the last refresh. */
  events?: Record<string, string>;
}
export interface FollowUpPreview {
  findingId: string;
  operationId: string;
  marker: string;
  summary: string;
  project: { id: string; key: string };
  issueType: { id: string; name: string } | null;
  sections: { heading: string; lines: string[] }[];
  suggestedRole: string;
  fields: TaskMetadata["fields"];
  writesEnabled: boolean;
  blocked?: string;
}
