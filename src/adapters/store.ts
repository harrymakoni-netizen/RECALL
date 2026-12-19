// Forge KVS persistence for small supervised exercises only.
import { kvs } from "@forge/kvs";
import { randomUUID } from "node:crypto";
import type { Actor, Case, ErrorCode, ImportFile } from "../contracts";

export function fail(code: ErrorCode, message: string): never {
  throw Object.assign(new Error(message), { code });
}
export const forbidden = (): never =>
  fail("FORBIDDEN", "No access to this project or record.");
export const stale = (): never =>
  fail("STALE_REVISION", "The revision changed. Reload and preview again.");

const prefix = (a: Actor) => "p:" + a.projectId;
const casePrefix = (a: Actor, id: string) => prefix(a) + ":c:" + id;
export async function cases(a: Actor) {
  return (await kvs.get<string[]>(prefix(a) + ":index")) ?? [];
}
export async function read(a: Actor, id: string) {
  const c = await kvs.get<Case>(casePrefix(a, id) + ":head");
  if (!c || c.projectId !== a.projectId || c.id !== id) return forbidden();
  return c;
}

export async function previous(a: Actor, c: Case) {
  if (c.revision <= 1) return undefined;
  const value = await kvs.get<Case>(
    casePrefix(a, c.id) + ":rev:" + (c.revision - 1),
  );
  if (
    value?.projectId === a.projectId &&
    value.id === c.id &&
    value.revision === c.revision - 1
  )
    return value;
}
export async function write(a: Actor, c: Case, index?: string[]) {
  if (c.projectId !== a.projectId) forbidden();
  if (Buffer.byteLength(JSON.stringify(c)) > 210_000)
    fail("INVALID_RECORD", "Case snapshot exceeds the 210 KB exercise limit.");
  const key = casePrefix(a, c.id);
  const tx = kvs
    .transact()
    .set(key + ":rev:" + c.revision, c)
    .set(key + ":head", c);
  if (index) tx.set(prefix(a) + ":index", index);
  await tx.execute();
  return c;
}

// Keep the temporary project lease longer than the 25 second synchronous invocation.
// A crashed invocation may prevent new writes until the lease expires.
export async function exclusive<T>(
  a: Actor,
  run: () => Promise<T>,
): Promise<T> {
  const key = prefix(a) + ":editing";
  try {
    await kvs.set(key, randomUUID(), {
      keyPolicy: "FAIL_IF_EXISTS",
      ttl: { unit: "SECONDS", value: 90 },
    });
  } catch {
    fail(
      "UNAVAILABLE",
      "Could not reserve this project for editing. Refresh before retrying.",
    );
  }
  try {
    return await run();
  } finally {
    await kvs.delete(key);
  }
}

type Preview = {
  actor: string;
  revision: number;
  file: ImportFile;
  expires: number;
};
export async function stage(a: Actor, c: Case, file: ImportFile) {
  const id = randomUUID();
  await kvs.set<Preview>(
    casePrefix(a, c.id) + ":preview:" + id,
    {
      actor: a.id,
      revision: c.revision,
      file,
      expires: Date.now() + 600_000,
    },
    { ttl: { unit: "MINUTES", value: 10 } },
  );
  return id;
}
export async function staged(a: Actor, c: Case, id: string) {
  const p = await kvs.get<Preview>(casePrefix(a, c.id) + ":preview:" + id);
  if (
    !p ||
    p.actor !== a.id ||
    p.revision !== c.revision ||
    p.expires <= Date.now()
  )
    return stale();
  return p.file;
}
