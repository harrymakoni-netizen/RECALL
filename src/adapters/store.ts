// Forge KVS persistence.
//
// Design (see docs/ARCHITECTURE.md § Persistence):
// - Every key is scoped by site (cloudId) and Jira project ID. Forge KVS is
//   already isolated per installation; the site prefix is defence in depth.
// - Versioned records (cases, project configuration) are an append-only log of
//   immutable revision keys. A writer commits revision N+1 with the KVS
//   FAIL_IF_EXISTS key policy, which makes the commit a compare-and-swap: of
//   two writers based on revision N exactly one succeeds, the other receives
//   STALE_REVISION. KVS transactions cannot express that condition for plain
//   keys (only for Custom Entities), so no transaction is used for commits.
// - The ":head" key is only a hint. Readers roll forward from the hint until a
//   revision key is missing, so a crash between the commit and the hint update
//   never loses or hides a committed revision, and an out-of-order hint update
//   cannot regress the visible state.
import { kvs } from "@forge/kvs";
import { randomUUID } from "node:crypto";
import type {
  Case,
  ErrorCode,
  ImportFile,
  ProjectConfig,
} from "../contracts";

export function fail(code: ErrorCode, message: string): never {
  throw Object.assign(new Error(message), { code });
}
export const forbidden = (): never =>
  fail("FORBIDDEN", "No access to this project or record.");
export const stale = (): never =>
  fail("STALE_REVISION", "The revision changed. Reload and preview again.");

/** Trusted storage scope. Never built from client payloads. */
export interface Scope {
  cloudId: string;
  projectId: string;
}

// KVS keys allow letters, digits, ':', '.', '_', '-', '#' and whitespace.
const safe = (part: string) => {
  if (!/^[A-Za-z0-9:._#-]{1,120}$/.test(part)) forbidden();
  return part;
};
const site = (s: Scope) => "s:" + safe(s.cloudId);
const project = (s: Scope) => site(s) + ":p:" + safe(s.projectId);
const caseBase = (s: Scope, id: string) => project(s) + ":c:" + safe(id);
const configBase = (s: Scope) => project(s) + ":config";

export const MAX_VALUE_BYTES = 230_000; // KVS limit is 240 KiB per value.
export const MAX_ACTIVE_CASES = 12;
export const MAX_ALL_CASES = 60;

async function exists(key: string) {
  return (await kvs.get(key)) !== undefined;
}

/** Latest committed version of a versioned record, rolling forward from the
 * head hint. Bounded so a corrupted hint cannot loop forever. */
async function latest<T>(
  base: string,
): Promise<{ version: number; value: T } | undefined> {
  const hint = (await kvs.get<number>(base + ":head")) ?? 0;
  let version = Number.isSafeInteger(hint) && hint > 0 ? hint : 0;
  let value =
    version > 0 ? await kvs.get<T>(base + ":rev:" + version) : undefined;
  if (version > 0 && value === undefined) {
    // A hint can only point at a committed revision; treat absence as corruption
    // and fall back to a scan from the start.
    version = 0;
  }
  let moved = false;
  for (let i = 0; i < 200; i++) {
    const next = await kvs.get<T>(base + ":rev:" + (version + 1));
    if (next === undefined) break;
    version++;
    value = next;
    moved = true;
  }
  if (version === 0 || value === undefined) return undefined;
  if (moved) await kvs.set(base + ":head", version).catch(() => undefined);
  return { version, value };
}

/** Compare-and-swap append of version `next` (previous must be next - 1). */
async function append<T>(base: string, next: number, value: T) {
  const size = Buffer.byteLength(JSON.stringify(value));
  if (size > MAX_VALUE_BYTES)
    fail(
      "INVALID_RECORD",
      "Snapshot exceeds the 230 KB storage limit for one revision.",
    );
  const key = base + ":rev:" + next;
  try {
    await kvs.set(key, value, { keyPolicy: "FAIL_IF_EXISTS" });
  } catch (error) {
    // Distinguish a lost race from an unavailable store by reading back.
    if (await exists(key).catch(() => false)) stale();
    fail("UNAVAILABLE", "Storage is temporarily unavailable. Retry shortly.");
  }
  await kvs.set(base + ":head", next).catch(() => undefined);
}

// ---------------------------------------------------------------- cases

export interface CaseEntry {
  id: string;
  title: string;
  createdAt: string;
  createdBy: string;
  archived?: { at: string; by: string };
}

export async function registry(s: Scope): Promise<CaseEntry[]> {
  const out: CaseEntry[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    let q = kvs
      .query()
      .where("key", {
        condition: "BEGINS_WITH",
        values: [project(s) + ":case:"],
      })
      .limit(100);
    if (cursor) q = q.cursor(cursor);
    const result = await q.getMany<CaseEntry>();
    out.push(...result.results.map((r) => r.value));
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function cases(s: Scope) {
  return (await registry(s)).filter((e) => !e.archived).map((e) => e.id);
}

export async function read(s: Scope, id: string): Promise<Case> {
  const found = await latest<Case>(caseBase(s, id));
  const c = found?.value;
  if (
    !c ||
    c.projectId !== s.projectId ||
    c.id !== id ||
    c.revision !== found.version
  )
    return forbidden();
  return c;
}

export async function revision(s: Scope, id: string, n: number) {
  if (!Number.isSafeInteger(n) || n < 1) return undefined;
  const value = await kvs.get<Case>(caseBase(s, id) + ":rev:" + n);
  return value?.projectId === s.projectId &&
    value.id === id &&
    value.revision === n
    ? value
    : undefined;
}

export const previous = (s: Scope, c: Case) =>
  revision(s, c.id, c.revision - 1);

/** Commits `next` as the revision after `base`. Fails with STALE_REVISION when
 * any other writer committed first. */
export async function commit(s: Scope, base: Case, next: Case): Promise<Case> {
  if (next.projectId !== s.projectId || next.id !== base.id) forbidden();
  if (next.revision === base.revision) return base;
  if (next.revision !== base.revision + 1)
    fail("INVALID_RECORD", "Revisions must advance one step at a time.");
  await append(caseBase(s, next.id), next.revision, next);
  return next;
}

/** Creates a case under a fresh, never-reused ID. */
export async function create(
  s: Scope,
  c: Case,
  actor: string,
  time: string,
): Promise<Case> {
  const all = await registry(s);
  if (all.filter((e) => !e.archived).length >= MAX_ACTIVE_CASES)
    fail(
      "INVALID_RECORD",
      `This project already has ${MAX_ACTIVE_CASES} active cases. Archive one in Settings first.`,
    );
  if (all.length >= MAX_ALL_CASES)
    fail("INVALID_RECORD", "This project reached its exercise case limit.");
  const taken = new Set(all.map((e) => e.id));
  for (let n = 1; n < MAX_ALL_CASES + 5; n++) {
    const id = n === 1 ? c.id : c.id + "-" + n;
    if (taken.has(id)) continue;
    const created = { ...c, id };
    // The immutable first revision reserves the ID. Registering afterwards
    // means an interrupted creation leaves an unlisted orphan, never a listed
    // case without data.
    try {
      await append(caseBase(s, id), created.revision, created);
    } catch (error) {
      if ((error as { code?: string }).code === "STALE_REVISION") continue;
      throw error;
    }
    const entry: CaseEntry = { id, title: c.title, createdAt: time, createdBy: actor };
    await kvs.set(project(s) + ":case:" + safe(id), entry);
    return created;
  }
  return fail("INVALID_RECORD", "No case identifier is available.");
}

export async function archive(s: Scope, id: string, by: string, at: string) {
  const key = project(s) + ":case:" + safe(id);
  const entry = await kvs.get<CaseEntry>(key);
  if (!entry || entry.archived) return forbidden();
  await kvs.set(key, { ...entry, archived: { at, by } });
}

// ---------------------------------------------------------------- previews

type Preview = {
  actor: string;
  revision: number;
  file: ImportFile;
  expires: number;
};
export async function stage(s: Scope, actor: string, c: Case, file: ImportFile) {
  const id = randomUUID();
  await kvs.set<Preview>(
    caseBase(s, c.id) + ":preview:" + id,
    { actor, revision: c.revision, file, expires: Date.now() + 600_000 },
    { ttl: { unit: "MINUTES", value: 10 } },
  );
  return id;
}
export async function staged(s: Scope, actor: string, c: Case, id: string) {
  const p = await kvs.get<Preview>(caseBase(s, c.id) + ":preview:" + id);
  if (
    !p ||
    p.actor !== actor ||
    p.revision !== c.revision ||
    p.expires <= Date.now()
  )
    return stale();
  return p.file;
}

// ---------------------------------------------------------------- operations

/** Operation ledger: remembers the outcome of an idempotent request so that a
 * retried request with the same operation ID returns the original outcome. */
export async function operation(s: Scope, id: string) {
  return kvs.get<{ caseId: string; revision: number; actor: string }>(
    project(s) + ":op:" + safe(id),
  );
}
export async function recordOperation(
  s: Scope,
  id: string,
  value: { caseId: string; revision: number; actor: string },
) {
  await kvs
    .set(project(s) + ":op:" + safe(id), value, {
      ttl: { unit: "DAYS", value: 7 },
    })
    .catch(() => undefined);
}

// ---------------------------------------------------------------- config

export async function readConfig(s: Scope) {
  return (await latest<ProjectConfig>(configBase(s)))?.value;
}
export async function writeConfig(s: Scope, next: ProjectConfig) {
  if (next.projectId !== s.projectId) forbidden();
  await append(configBase(s), next.version, next);
  return next;
}

// ---------------------------------------------------------------- audit

export interface AuditEntry {
  time: string;
  actor: string;
  action: string;
  detail: string;
}
export async function audit(s: Scope, entry: AuditEntry) {
  await kvs
    .set(project(s) + ":audit:" + entry.time + ":" + randomUUID(), entry)
    .catch(() => undefined);
}
export async function auditTrail(s: Scope, limit = 50) {
  const result = await kvs
    .query()
    .where("key", { condition: "BEGINS_WITH", values: [project(s) + ":audit:"] })
    .limit(100)
    .getMany<AuditEntry>();
  return result.results
    .map((r) => r.value)
    .sort((a, b) => b.time.localeCompare(a.time))
    .slice(0, limit);
}

// ---------------------------------------------------------------- Jira links

export interface IssueLink {
  projectId: string;
  caseId: string;
  findingId: string;
}
const issueKeyOf = (cloudId: string, issueId: string) =>
  "s:" + safe(cloudId) + ":issue:" + safe(issueId);
export async function linkIssue(s: Scope, issueId: string, link: IssueLink) {
  await kvs.set(issueKeyOf(s.cloudId, issueId), link);
}
export async function issueLink(cloudId: string, issueId: string) {
  return kvs.get<IssueLink>(issueKeyOf(cloudId, issueId));
}

/** Event signal: the newest Jira change seen for a linked case. Monotonic by
 * event time, so duplicate and out-of-order deliveries are harmless. */
export interface SyncSignal {
  at: string;
  issueId: string;
  kind: "updated" | "deleted" | "assigned";
  received: string;
}
export async function signal(s: Scope, caseId: string, next: SyncSignal) {
  const key = caseBase(s, caseId) + ":signal";
  const current = await kvs.get<SyncSignal>(key);
  if (current && current.at >= next.at) return false;
  await kvs.set(key, next);
  return true;
}
export async function readSignal(s: Scope, caseId: string) {
  return kvs.get<SyncSignal>(caseBase(s, caseId) + ":signal");
}
