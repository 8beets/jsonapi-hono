import { z } from "@hono/zod-openapi";

/**
 * The schema of a resource identifier object: `type` must be the given type, and `id` defaults to
 * any non-empty string. Pass `z.uuid()` or similar to narrow it.
 */
export const identifierSchema = <T extends string, I extends z.ZodType = z.ZodString>(type: T, id?: I) =>
  z.object({ type: z.literal(type), id: (id ?? z.string().min(1)) as I });

/**
 * The schema of a request document for a to-many relationship endpoint, such as
 * `POST /articles/1/relationships/tags`: `{ data: [identifier, …] }`.
 */
export const toManySchema = <T extends string, I extends z.ZodType = z.ZodString>(type: T, id?: I) =>
  z.object({ data: z.array(identifierSchema(type, id)) });

/** The schema of a request document for a to-one relationship endpoint: `{ data: identifier | null }`. */
export const toOneSchema = <T extends string, I extends z.ZodType = z.ZodString>(type: T, id?: I) =>
  z.object({ data: identifierSchema(type, id).nullable() });
