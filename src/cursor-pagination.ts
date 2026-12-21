// The JSON:API Cursor Pagination profile: https://jsonapi.org/profiles/ethanresnick/cursor-pagination/
import type { Context } from "hono";
import type { z } from "@hono/zod-openapi";
import type { ErrorObject } from "./errors.ts";

export const cursorProfile = "https://jsonapi.org/profiles/ethanresnick/cursor-pagination/";

/** The profile's error `type` links, such as `max-size-exceeded`. */
export const cursorErrorType = (name: "range-pagination-not-supported" | "unsupported-sort" | "max-size-exceeded") =>
  cursorProfile + name;

/** The error for a request that sends both `page[before]` and `page[after]`, which the profile lets servers refuse. */
export function rangePaginationError(c: Context, title: string): ErrorObject | undefined {
  if (c.req.query("page[before]") === undefined || c.req.query("page[after]") === undefined) return;
  return { status: "400", code: "RANGE_PAGINATION_NOT_SUPPORTED", title,
    links: { type: cursorErrorType("range-pagination-not-supported") }, source: { parameter: "page[before]" } };
}

/** The profile's `links.type` and `meta` for an invalid `sort` or `page[size]` query parameter. */
export function cursorIssueDetails(parameter: string, issue: z.core.$ZodIssue): Partial<ErrorObject> {
  if (parameter === "sort") return { links: { type: cursorErrorType("unsupported-sort") } };
  if (parameter === "page[size]" && issue.code === "too_big") {
    return { links: { type: cursorErrorType("max-size-exceeded") }, meta: { page: { maxSize: Number(issue.maximum) } } };
  }
  return {};
}
