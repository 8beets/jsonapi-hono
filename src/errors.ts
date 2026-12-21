import type { Context, TypedResponse } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "@hono/zod-openapi";

/** The `code` given to an error that names none, by HTTP status. */
export const statusCodes: Readonly<Record<number, string>> = {
  400: "VALIDATION_FAILED", 401: "UNAUTHENTICATED", 403: "FORBIDDEN", 404: "NOT_FOUND",
  406: "NOT_ACCEPTABLE", 409: "CONFLICT", 413: "PAYLOAD_TOO_LARGE", 415: "UNSUPPORTED_MEDIA_TYPE",
  422: "UNPROCESSABLE_ENTITY", 429: "RATE_LIMITED", 500: "INTERNAL_ERROR",
};

/** A JSON:API error object, with the members this package writes. */
export interface ErrorObject {
  status: string;
  code?: string;
  title: string;
  links?: { type: string };
  source?: { pointer?: string; parameter?: string };
  meta?: unknown;
}

/** What kind of message a title is for: the client sent something refused, or the server failed. */
export type TitleKind = "invalid" | "generic";

/** Gives the human-readable `title` of an error the package writes itself, such as a 406 or a 500. */
export type Title<C extends Context = Context> = (c: C, kind: TitleKind) => string;

export const defaultTitle = (_c: unknown, kind: TitleKind) => kind === "invalid" ? "Invalid request" : "Internal error";

/**
 * The schema of a JSON:API error document, for OpenAPI responses. `meta` describes what your errors
 * put in their `meta` member; leave it out when they put nothing. Name it with `.openapi("Errors")`.
 */
export const errorsSchema = <M extends z.ZodType>(meta?: M) => z.object({ errors: z.array(z.object({
  status: z.string(), code: z.string(), title: z.string(),
  links: z.object({ type: z.string() }).optional(),
  ...(meta ? { meta: meta.optional() } : {}),
  source: z.object({ pointer: z.string().optional(), parameter: z.string().optional() }).optional(),
})) });

/** The response `errorResponse` returns, typed so `OpenAPIHono` routes can check it against `errorsSchema`. */
export type ErrorResponse<S extends ContentfulStatusCode> =
  Response & TypedResponse<{ errors: { status: string; code: string; title: string }[] }, S, "json">;

/** A JSON:API error document with one error; `code` defaults to the one in `statusCodes`. */
export const errorResponse = <S extends ContentfulStatusCode>(c: Context, status: S, title: string, code: string = statusCodes[status]): ErrorResponse<S> =>
  c.json({ errors: [{ status: String(status), code, title }] }, status);

/** A JSON Pointer (RFC 6901) to a member of the request body, from a validation issue's path. */
export const pointer = (path: readonly PropertyKey[]) =>
  path.map(part => "/" + String(part).replaceAll("~", "~0").replaceAll("/", "~1")).join("");
