// Jira product event handler (manifest trigger module).
//
// Events run as the app with no user, so this handler never writes case
// revisions and never copies issue details into storage. It only records a
// monotonic "something changed" signal for the linked case. The next
// workspace load re-reads the issue as the viewing user, which keeps access
// control, issue security and review recalculation on the user-scoped path.
//
// Idempotent and order-insensitive: signals keep only the newest event time,
// so duplicates and late deliveries are no-ops. The handler never calls Jira,
// so it cannot trigger further events (and the trigger also sets ignoreSelf).
import { z } from "zod";
import { issueLink, signal, type SyncSignal } from "../adapters/store";

const eventSchema = z.object({
  eventType: z.string(),
  issue: z.object({
    id: z.union([z.string(), z.number()]).transform(String),
    fields: z.object({ updated: z.string().optional() }).passthrough().optional(),
  }),
  timestamp: z.union([z.string(), z.number()]).optional(),
});

/** Extracts the site ID from the event's own context. */
export function cloudIdOf(event: unknown, context: unknown): string | null {
  const candidates: unknown[] = [
    (event as { context?: { cloudId?: unknown } })?.context?.cloudId,
    (context as { cloudId?: unknown })?.cloudId,
  ];
  const install = (context as { installContext?: unknown })?.installContext;
  if (typeof install === "string") {
    const match = /site\/([A-Za-z0-9-]+)/.exec(install);
    if (match) candidates.push(match[1]);
  }
  for (const c of candidates)
    if (typeof c === "string" && /^[A-Za-z0-9-]{1,64}$/.test(c)) return c;
  return null;
}

function kindOf(eventType: string): SyncSignal["kind"] | null {
  if (eventType === "avi:jira:deleted:issue") return "deleted";
  if (eventType === "avi:jira:assigned:issue") return "assigned";
  if (eventType === "avi:jira:updated:issue") return "updated";
  return null;
}

export async function events(event: unknown, context: unknown) {
  const parsed = eventSchema.safeParse(event);
  const cloudId = cloudIdOf(event, context);
  if (!parsed.success || !cloudId) return { handled: false, reason: "unrecognised" };
  const kind = kindOf(parsed.data.eventType);
  if (!kind) return { handled: false, reason: "ignored event type" };
  if (!/^\d+$/.test(parsed.data.issue.id)) return { handled: false, reason: "bad issue id" };
  const link = await issueLink(cloudId, parsed.data.issue.id);
  if (!link) return { handled: false, reason: "not linked" };
  const received = new Date().toISOString();
  const raw = parsed.data.timestamp ?? parsed.data.issue.fields?.updated;
 const stamp = typeof raw==='string' && /^\d{13}$/.test(raw)?Number(raw):raw;
  const at =
    stamp !== undefined && Number.isFinite(new Date(stamp).getTime())
      ? new Date(stamp).toISOString()
      : received;
  const changed = await signal(
    { cloudId, projectId: link.projectId },
    link.caseId,
    { at, issueId: parsed.data.issue.id, kind, received },
  );
  return { handled: true, changed };
}
