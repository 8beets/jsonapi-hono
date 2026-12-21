import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import {
  acceptsJsonApi, content, cursorProfile, errorHandler, errorsSchema, identifierSchema, isJsonApiType, jsonApi, mediaType, pointer, toManySchema, toOneSchema, validationHook,
} from "../src/index.ts";

const json = mediaType;
const errorsOf = async (res: Response) => (await res.json() as { errors: Record<string, unknown>[] }).errors;

function app(options: Parameters<typeof jsonApi>[0] = {}) {
  const app = new Hono();
  app.use("*", jsonApi(options));
  app.get("/ok", c => c.json({ data: null }));
  app.get("/missing", c => c.json({ error: "No such thing" }, 404));
  app.get("/coded", c => c.json({ error: "Slow down", code: "too_many" }, 429));
  app.get("/text", c => c.text("teapot", 418));
  app.get("/already", c => c.json({ errors: [{ status: "409", code: "TAKEN", title: "Taken" }] }, 409));
  app.get("/cached", c => c.body(null, 304));
  app.delete("/things/1", c => c.body(null, 204));
  app.get("/download", c => c.body("a,b", 200, { "content-disposition": "attachment", "content-type": "text/csv" }));
  app.post("/things", c => c.json({ data: null }, 201));
  return app;
}

describe("media type helpers", () => {
  it("accepts JSON:API with a profile and wildcards, and refuses q=0 and other parameters", () => {
    expect(acceptsJsonApi(json)).toBe(true);
    expect(acceptsJsonApi(`${json}; profile="${cursorProfile}"`)).toBe(true);
    expect(acceptsJsonApi("text/html, */*;q=0.1")).toBe(true);
    expect(acceptsJsonApi("application/*")).toBe(true);
    expect(acceptsJsonApi(`${json};q=0, text/html`)).toBe(false);
    expect(acceptsJsonApi(`${json};charset=utf-8`)).toBe(false);
    expect(acceptsJsonApi("text/csv", r => r === "text/csv")).toBe(true);
    expect(isJsonApiType(` ${json} `)).toBe(true);
    expect(isJsonApiType("application/json")).toBe(false);
  });

  it("escapes JSON Pointer tokens", () => {
    expect(pointer(["data", "attributes", "a/b~c", 0])).toBe("/data/attributes/a~1b~0c/0");
  });
});

describe("jsonApi middleware", () => {
  it("sets the media type with the profiles it follows", async () => {
    const res = await app({ cursorPagination: true, profiles: ["https://example.org/p"] }).request("/ok");
    expect(res.headers.get("content-type")).toBe(`${json};profile="${cursorProfile} https://example.org/p"`);
    expect((await app().request("/ok")).headers.get("content-type")).toBe(json);
  });

  it("answers 406 and 415 with error documents", async () => {
    const notAcceptable = await app().request("/ok", { headers: { accept: "text/html" } });
    expect(notAcceptable.status).toBe(406);
    expect(await errorsOf(notAcceptable)).toEqual([{ status: "406", code: "NOT_ACCEPTABLE", title: "Invalid request" }]);
    const unsupported = await app().request("/things", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(unsupported.status).toBe(415);
    expect((await errorsOf(unsupported))[0]).toMatchObject({ code: "UNSUPPORTED_MEDIA_TYPE" });
    expect((await app().request("/things", { method: "POST", headers: { "content-type": json }, body: "{}" })).status).toBe(201);
  });

  it("lets a route accept another format", async () => {
    const res = await app({ accept: (range, c) => range === "text/csv" && c.req.path === "/download" })
      .request("/download", { headers: { accept: "text/csv" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv");
  });

  it("rewrites plain error bodies and keeps JSON:API ones", async () => {
    const a = app({ title: (_c, kind) => kind });
    expect(await errorsOf(await a.request("/missing"))).toEqual([{ status: "404", code: "NOT_FOUND", title: "No such thing" }]);
    expect(await errorsOf(await a.request("/coded"))).toEqual([{ status: "429", code: "TOO_MANY", title: "Slow down" }]);
    expect(await errorsOf(await a.request("/text"))).toEqual([{ status: "418", title: "generic" }]);
    expect(await errorsOf(await a.request("/already"))).toEqual([{ status: "409", code: "TAKEN", title: "Taken" }]);
  });

  it("lets the app shape a plain error itself", async () => {
    const res = await app({
      plainError: (body, status) => status === 404 ? { status: "410", code: "GONE", title: String(body.error), meta: { why: 1 } } : undefined,
    }).request("/missing");
    expect(res.status).toBe(410);
    expect(await errorsOf(res)).toEqual([{ status: "410", code: "GONE", title: "No such thing", meta: { why: 1 } }]);
  });

  it("leaves 304s and 204s alone", async () => {
    const res = await app().request("/cached");
    expect(res.status).toBe(304);
    expect(res.headers.get("content-type")).toBeNull();
    const deleted = await app().request("/things/1", { method: "DELETE" });
    expect(deleted.status).toBe(204);
    expect(deleted.headers.get("content-type")).toBeNull();
  });

  it("refuses range pagination under the cursor profile", async () => {
    const res = await app({ cursorPagination: true }).request("/ok?page[before]=a&page[after]=b");
    expect(res.status).toBe(400);
    expect(await errorsOf(res)).toEqual([{ status: "400", code: "RANGE_PAGINATION_NOT_SUPPORTED", title: "Invalid request",
      links: { type: cursorProfile + "range-pagination-not-supported" }, source: { parameter: "page[before]" } }]);
    expect((await app().request("/ok?page[before]=a&page[after]=b")).status).toBe(200);
  });
});

describe("document schemas", () => {
  it("checks resource identifiers by type, with any non-empty id unless narrowed", () => {
    expect(identifierSchema("tags").parse({ type: "tags", id: "1" })).toEqual({ type: "tags", id: "1" });
    expect(identifierSchema("tags").safeParse({ type: "tags", id: "" }).success).toBe(false);
    expect(identifierSchema("tags").safeParse({ type: "people", id: "1" }).success).toBe(false);
    expect(identifierSchema("tags", z.uuid()).safeParse({ type: "tags", id: "1" }).success).toBe(false);
  });

  it("reads to-many and to-one relationship documents", () => {
    const tags = toManySchema("tags");
    expect(tags.parse({ data: [{ type: "tags", id: "1" }] }).data[0]!.id).toBe("1");
    expect(tags.parse({ data: [] })).toEqual({ data: [] });
    expect(tags.safeParse({ data: { type: "tags", id: "1" } }).success).toBe(false);
    const author = toOneSchema("people");
    expect(author.parse({ data: null })).toEqual({ data: null });
    expect(author.parse({ data: { type: "people", id: "2" } }).data?.id).toBe("2");
    expect(author.safeParse({ data: [] }).success).toBe(false);
  });
});

describe("validationHook", () => {
  const api = new OpenAPIHono({ defaultHook: validationHook({ cursorPagination: true, title: (_c, issue) => `bad ${issue.code}` }) });
  api.openapi(createRoute({
    method: "post", path: "/things",
    request: {
      query: z.object({ "page[size]": z.coerce.number().max(50).optional(), sort: z.enum(["name"]).optional() }),
      body: { content: content(z.object({ data: z.object({ attributes: z.object({ "a/b": z.string() }) }) })) },
    },
    responses: { 201: { description: "Created" }, default: { description: "Error", content: content(errorsSchema()) } },
  }), c => c.body(null, 201));
  const post = (query: string, body: unknown) =>
    api.request("/things" + query, { method: "POST", headers: { "content-type": json }, body: JSON.stringify(body) });

  it("points at each invalid body member", async () => {
    expect(await errorsOf(await post("", { data: { attributes: {} } }))).toEqual([
      { status: "400", code: "VALIDATION_FAILED", title: "bad invalid_type", source: { pointer: "/data/attributes/a~1b" } },
    ]);
  });

  it("adds cursor profile details to sort and page size errors", async () => {
    expect(await errorsOf(await post("?page[size]=99&sort=age", {}))).toEqual([
      { status: "400", code: "VALIDATION_FAILED", title: "bad too_big", source: { parameter: "page[size]" },
        links: { type: cursorProfile + "max-size-exceeded" }, meta: { page: { maxSize: 50 } } },
      { status: "400", code: "VALIDATION_FAILED", title: "bad invalid_value", source: { parameter: "sort" },
        links: { type: cursorProfile + "unsupported-sort" } },
    ]);
  });

  it("describes the error document in OpenAPI", () => {
    const doc = api.getOpenAPI31Document({ openapi: "3.1.0", info: { title: "t", version: "1" } });
    const response = doc.paths!["/things"]!.post!.responses!.default as { content: Record<string, { schema: { properties: object } }> };
    expect(Object.keys(response.content[json]!.schema.properties)).toEqual(["errors"]);
  });
});

describe("errorHandler", () => {
  it("keeps an HTTPException's status and hides other errors behind a 500", async () => {
    const log = vi.fn<(error: Error) => void>();
    const a = new Hono();
    a.onError(errorHandler({ log }));
    a.get("/denied", () => { throw new HTTPException(401); });
    a.get("/boom", () => { throw new Error("boom"); });
    expect(await errorsOf(await a.request("/denied"))).toEqual([{ status: "401", code: "UNAUTHENTICATED", title: "Invalid request" }]);
    const res = await a.request("/boom");
    expect(res.status).toBe(500);
    expect(await errorsOf(res)).toEqual([{ status: "500", code: "INTERNAL_ERROR", title: "Internal error" }]);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: "boom" }), expect.anything());
  });
});

describe("defaults", () => {
  it("uses the Zod message as the title and leaves other query parameters without profile details", async () => {
    const api = new OpenAPIHono({ defaultHook: validationHook({ cursorPagination: true }) });
    api.openapi(createRoute({
      method: "get", path: "/things",
      request: { query: z.object({ "filter[kind]": z.enum(["a"], { error: "Pick a kind" }).optional(), "page[size]": z.coerce.number().min(1).optional() }) },
      responses: { 200: { description: "OK" } },
    }), c => c.body(null, 200));
    expect(await errorsOf(await api.request("/things?filter[kind]=b&page[size]=0"))).toEqual([
      { status: "400", code: "VALIDATION_FAILED", title: "Pick a kind", source: { parameter: "filter[kind]" } },
      { status: "400", code: "VALIDATION_FAILED", title: expect.any(String), source: { parameter: "page[size]" } },
    ]);
  });

  it("describes error meta when given a schema", () => {
    const schema = errorsSchema(z.object({ retryAfter: z.number() }));
    expect(schema.safeParse({ errors: [{ status: "429", code: "RATE_LIMITED", title: "Slow", meta: { retryAfter: 3 } }] }).success).toBe(true);
    expect(schema.safeParse({ errors: [{ status: "429", code: "RATE_LIMITED", title: "Slow", meta: { retryAfter: "soon" } }] }).success).toBe(false);
  });

  it("logs unexpected errors to the console", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const a = new Hono();
    a.onError(errorHandler());
    a.get("/boom", () => { throw new Error("boom"); });
    expect((await a.request("/boom")).status).toBe(500);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ message: "boom" }));
    spy.mockRestore();
  });
});
