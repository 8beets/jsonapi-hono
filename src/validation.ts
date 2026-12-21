import type { Context, Env } from "hono";
import type { Hook, z } from "@hono/zod-openapi";
import { pointer } from "./errors.ts";
import { cursorIssueDetails } from "./cursor-pagination.ts";

export interface ValidationHookOptions<E extends Env> {
  /** The `title` of the error for one issue. Defaults to the issue's own message. */
  title?: (c: Context<E>, issue: z.core.$ZodIssue) => string;
  /** Add the Cursor Pagination profile's error links for invalid `sort` and `page[size]`. */
  cursorPagination?: boolean;
}

/**
 * A `defaultHook` for `OpenAPIHono` that answers a failed request validation with a 400 and one
 * JSON:API error per issue: `source.pointer` for the body, `source.parameter` for other targets.
 */
export function validationHook<E extends Env>(options: ValidationHookOptions<E> = {}): Hook<unknown, E, string, unknown> {
  const title = options.title ?? ((_c, issue) => issue.message);
  return (result, c) => {
    if (result.success) return;
    return c.json({ errors: result.error.issues.map((issue) => ({
      status: "400", code: "VALIDATION_FAILED",
      ...(options.cursorPagination && result.target === "query" && cursorIssueDetails(String(issue.path[0]), issue)),
      title: title(c, issue),
      source: result.target === "json" ? { pointer: pointer(issue.path) } : { parameter: String(issue.path[0]) },
    })) }, 400);
  };
}
