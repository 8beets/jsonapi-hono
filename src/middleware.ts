import type { Context, Env, ErrorHandler, MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { acceptsJsonApi, contentType, isJsonApiType } from "./media.ts";
import { defaultTitle, errorResponse, type ErrorObject, type Title } from "./errors.ts";
import { cursorProfile, rangePaginationError } from "./cursor-pagination.ts";

/** A plain error body that a handler returned, `{ error: "message", code: "CODE", … }`, read before it is rewritten. */
export type PlainError = { error?: string; code?: string } & Record<string, unknown>;

export interface JsonApiOptions<E extends Env> {
  /** Titles for the errors the middleware writes itself (406, 415, range pagination, untitled failures). */
  title?: Title<Context<E>>;
  /** Profile URIs to name in every response's Content-Type. */
  profiles?: readonly string[];
  /** Follow the Cursor Pagination profile: name it, and refuse `page[before]` with `page[after]`. */
  cursorPagination?: boolean;
  /** Accept another Accept range for this request, such as `text/csv` on a download route. */
  accept?: (range: string, c: Context<E>) => boolean;
  /**
   * Turn a plain error body into a JSON:API error object, for bodies that need more than
   * `{ status, code, title }`. Return undefined for the default rewrite.
   */
  plainError?: (body: PlainError, status: number, c: Context<E>) => ErrorObject | undefined;
}

/**
 * JSON:API content negotiation and error documents for a group of routes:
 *
 * - answers 406 when Accept allows no JSON:API response, and 415 for a Content-Type other than JSON:API;
 * - rewrites failed responses whose body is not already a JSON:API error document, such as
 *   `{ error: "Not found" }`, into one;
 * - sets the JSON:API Content-Type on every response, except 304s and downloads (Content-Disposition).
 */
export function jsonApi<E extends Env>(options: JsonApiOptions<E> = {}): MiddlewareHandler<E> {
  const title = options.title ?? defaultTitle;
  const profiles = [...(options.cursorPagination ? [cursorProfile] : []), ...(options.profiles ?? [])];
  const header = contentType(profiles);
  return async (c, next) => {
    const refused = refusal(c, options, title);
    if (refused) {
      c.res = refused;
    } else {
      await next();
      // Bodyless answers keep their headers as they are.
      if (c.res.status === 304 || c.res.status === 204) return;
      if (!c.res.ok) c.res = await rewrite(c, c.res, title, options.plainError) ?? c.res;
    }
    if (c.res.headers.has("content-disposition")) return;
    c.header("Content-Type", header);
  };
}

/** The answer to a request the middleware refuses before the route runs: a range page, 406 or 415. */
function refusal<E extends Env>(c: Context<E>, options: JsonApiOptions<E>, title: Title<Context<E>>) {
  const accept = c.req.header("accept");
  const type = c.req.header("content-type");
  const range = options.cursorPagination && rangePaginationError(c, title(c, "invalid"));
  if (range) return c.json({ errors: [range] }, 400);
  if (accept && !acceptsJsonApi(accept, r => options.accept?.(r, c) ?? false)) return errorResponse(c, 406, title(c, "invalid"));
  if (type && !isJsonApiType(type)) return errorResponse(c, 415, title(c, "invalid"));
}

async function rewrite<E extends Env>(c: Context<E>, res: Response, title: Title<Context<E>>, plainError: JsonApiOptions<E>["plainError"]) {
  const body = await res.clone().json().catch(() => ({})) as PlainError & { errors?: unknown };
  if (body.errors) return;
  const custom = plainError?.(body, res.status, c);
  if (custom) return c.json({ errors: [custom] }, Number(custom.status) as ContentfulStatusCode);
  return errorResponse(c, res.status as ContentfulStatusCode, body.error ?? title(c, "generic"), body.code?.toUpperCase());
}

export interface ErrorHandlerOptions<E extends Env> {
  title?: Title<Context<E>>;
  /** Called with errors that are not an HTTPException, before the 500. Defaults to console.error. */
  log?: (error: Error, c: Context<E>) => void;
}

/** An `onError` handler: an HTTPException keeps its status, anything else is logged and becomes a 500. */
export function errorHandler<E extends Env>(options: ErrorHandlerOptions<E> = {}): ErrorHandler<E> {
  const title = options.title ?? defaultTitle;
  const log = options.log ?? (error => console.error(error));
  return (error, c) => {
    if (error instanceof HTTPException) return errorResponse(c, error.status, title(c, "invalid"));
    log(error, c);
    return errorResponse(c, 500, title(c, "generic"));
  };
}
