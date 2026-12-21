import { z } from "@hono/zod-openapi";

/** The JSON:API media type. */
export const mediaType = "application/vnd.api+json";

/** `application/vnd.api+json`, optionally with a `profile` parameter (the only one this package accepts). */
const jsonApiType = /^application\/vnd\.api\+json(?:\s*;\s*profile="[^"]*")?$/i;

/** True for a Content-Type header the server can read: JSON:API, with at most a `profile` parameter. */
export const isJsonApiType = (header: string) => jsonApiType.test(header.trim());

/**
 * True when an Accept header allows a JSON:API response. Ranges with `q=0` are refused, `*\/*` and
 * `application/*` are accepted, and `extra` can accept further ranges (a CSV download, say).
 */
export function acceptsJsonApi(header: string, extra?: (range: string) => boolean) {
  return header.split(",").some(part => {
    const [range = "", weight] = part.trim().split(/;\s*q=/i);
    if (Number(weight) === 0) return false;
    return /^(\*|application)\/\*$/.test(range) || jsonApiType.test(range) || (extra?.(range) ?? false);
  });
}

/** The `content` entry of an OpenAPI request body or response, for a JSON:API document schema. */
export const content = <T extends z.ZodType>(schema: T) => ({ [mediaType]: { schema } });

/** `application/vnd.api+json;profile="…"` for the given profile URIs, or the bare media type when none. */
export const contentType = (profiles: readonly string[]) =>
  profiles.length ? `${mediaType};profile="${profiles.join(" ")}"` : mediaType;
