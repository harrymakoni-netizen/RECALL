import { z } from "zod";
import type { Result } from "../contracts";

const known = z.object({
  code: z.enum([
    "FORBIDDEN",
    "INVALID_RECORD",
    "STALE_REVISION",
    "UNCONFIRMED",
    "UNAVAILABLE",
    "NOT_CONFIGURED",
  ]),
  message: z.string(),
});

/** Maps thrown errors to safe, typed results. Unknown errors never leak
 * stack traces, payloads or Jira responses. */
export function toResult<T>(error: unknown): Result<T> {
  const parsed = known.safeParse(error);
  if (parsed.success) return { ok: false, ...parsed.data };
  if (error instanceof z.ZodError)
    return {
      ok: false,
      code: "INVALID_RECORD",
      message:
        "Unexpected data format at " +
        (error.issues[0]?.path.join(".") || "request"),
    };
  return {
    ok: false,
    code: "UNAVAILABLE",
    message: "RECALL could not complete the request. Reload and try again.",
  };
}
