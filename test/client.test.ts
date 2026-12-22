import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { createClient, deserialise, JsonApiError, resourceDocument, type JsonApiDocument } from "../src/client.ts";

const media = "application/vnd.api+json";
const json = (body: unknown, status = 200, type = media) => new Response(JSON.stringify(body), { status, headers: { "content-type": type } });

function fake(...responses: Response[]) {
  const fetch = vi.fn(async (_input: string, _init: RequestInit) => responses.shift()!);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("deserialise", () => {
  it("flattens attributes and resolves relationships from included and primary data", () => {
    const doc: JsonApiDocument = {
      data: [
        { type: "items", id: "1", attributes: { title: "One" }, meta: { cursor: "c1" },
          relationships: { article: { data: { type: "articles", id: "a" } }, shares: { data: [{ type: "shares", id: "s" }] },
            next: { data: { type: "items", id: "2" } }, missing: { data: { type: "people", id: "nobody" } },
            empty: { data: null }, linksOnly: { links: { related: "/x" } } } },
        { type: "items", id: "2", attributes: { title: "Two" } },
      ],
      included: [
        { type: "articles", id: "a", attributes: { url: "https://example.com" } },
        { type: "shares", id: "s", relationships: { author: { data: { type: "people", id: "p" } } } },
        { type: "people", id: "p", attributes: { name: "Ada" } },
      ],
      meta: { total: 2 },
      links: { next: "https://api.test/items?page[after]=2", prev: null, self: { href: "https://api.test/items" } },
    };
    const result = deserialise<any[]>(doc);
    const [one, two] = result.data;
    expect(one).toEqual({
      type: "items", id: "1", title: "One",
      article: { type: "articles", id: "a", url: "https://example.com" },
      shares: [{ type: "shares", id: "s", author: { type: "people", id: "p", name: "Ada" } }],
      next: two, missing: { type: "people", id: "nobody" }, empty: null,
    });
    expect(one).not.toHaveProperty("linksOnly");
    expect(result.included.map(r => r.id)).toEqual(["a", "s", "p"]);
    expect(result.meta).toEqual({ total: 2 });
    expect(result.links).toEqual({ next: "https://api.test/items?page[after]=2", prev: null, self: "https://api.test/items" });
    expect(result.document).toBe(doc);
  });

  it("keeps single, null and absent primary data", () => {
    expect(deserialise({ data: { type: "people", id: "p" } }).data).toEqual({ type: "people", id: "p" });
    expect(deserialise({ data: null }).data).toBeNull();
    expect(deserialise({ meta: { ok: true } })).toEqual({ data: undefined, included: [], meta: { ok: true }, links: {}, document: { meta: { ok: true } } });
    expect(deserialise(null)).toEqual({ data: undefined, included: [], meta: {}, links: {}, document: null });
  });
});

it("builds resource documents with only the members given", () => {
  expect(resourceDocument("refreshes")).toEqual({ data: { type: "refreshes" } });
  expect(resourceDocument("people", { name: "Ada" }, "p")).toEqual({ data: { type: "people", id: "p", attributes: { name: "Ada" } } });
});

describe("createClient", () => {
  it("negotiates JSON:API and sends documents for each kind of write", async () => {
    const fetch = fake(
      json({ data: { type: "people", id: "p", attributes: { name: "Ada" } } }),
      json({ data: { type: "people", id: "p", attributes: { name: "Ada" } } }, 201),
      json({ data: { type: "people", id: "p", attributes: { name: "Bea" } } }),
      new Response(null, { status: 204 }),
      new Response(null, { status: 204, headers: { "content-type": media } }),
      new Response(null, { status: 204 }),
    );
    const api = createClient({ baseUrl: "https://api.test/v1/", fetch, headers: { Authorization: "Bearer t" } });
    const controller = new AbortController();
    expect((await api.get<{ name: string }>("people/p", { signal: controller.signal, headers: { "X-Trace": "1" } })).data.name).toBe("Ada");
    expect((await api.create("/people", "people", { name: "Ada" }, { keepalive: true })).data).toMatchObject({ id: "p" });
    expect((await api.update("people/p", "people", "p", { name: "Bea" })).data).toMatchObject({ name: "Bea" });
    expect((await api.delete("people/p")).data).toBeUndefined();
    await api.addToRelationship("me/relationships/following", [{ type: "people", id: "p", name: "dropped" } as never]);
    await api.removeFromRelationship("me/relationships/following", [{ type: "people", id: "p" }]);

    const calls = fetch.mock.calls.map(([url, init]) => [url, init.method, init.body && JSON.parse(String(init.body))]);
    expect(calls).toEqual([
      ["https://api.test/v1/people/p", "GET", undefined],
      ["https://api.test/v1/people", "POST", { data: { type: "people", attributes: { name: "Ada" } } }],
      ["https://api.test/v1/people/p", "PATCH", { data: { type: "people", id: "p", attributes: { name: "Bea" } } }],
      ["https://api.test/v1/people/p", "DELETE", undefined],
      ["https://api.test/v1/me/relationships/following", "POST", { data: [{ type: "people", id: "p" }] }],
      ["https://api.test/v1/me/relationships/following", "DELETE", { data: [{ type: "people", id: "p" }] }],
    ]);
    const [, get] = fetch.mock.calls[0];
    expect(get.headers).toEqual({ Accept: media, Authorization: "Bearer t", "X-Trace": "1" });
    expect(get.signal).toBe(controller.signal);
    const [, post] = fetch.mock.calls[1];
    expect(post.headers).toEqual({ Accept: media, "Content-Type": media, Authorization: "Bearer t" });
    expect(post.keepalive).toBe(true);
  });

  it("throws JsonApiError with every error object, or the status when there are none", async () => {
    const errors = [{ status: "409", code: "CONFLICT", title: "Taken", meta: { id: "x" } }, { detail: "Second" }];
    const api = createClient({
      baseUrl: "/api",
      fetch: fake(json({ errors }, 409), json({ errors: [{ detail: "Only detail" }] }, 422), new Response("<html>", { status: 502 }), json({ error: "plain" }, 400, "application/json")),
    });
    const conflict = await api.get("x").catch((e: unknown) => e);
    expect(conflict).toBeInstanceOf(JsonApiError);
    expect(conflict).toMatchObject({ name: "JsonApiError", status: 409, errors, message: "Taken" });
    await expect(api.get("x")).rejects.toMatchObject({ status: 422, message: "Only detail" });
    await expect(api.get("x")).rejects.toMatchObject({ status: 502, errors: [], message: "HTTP 502" });
    await expect(api.get("x")).rejects.toMatchObject({ status: 400, errors: [], message: "HTTP 400" });
    expect(new JsonApiError(500, undefined, "Custom").message).toBe("Custom");
  });

  it("matches exact codes anywhere in a failed response", async () => {
    const errors = [{ detail: "Invalid request" }, { code: "INVALID_CURSOR" }];
    const api = createClient({ baseUrl: "/api", fetch: fake(json({ errors }, 400)) });
    const error = await api.get("articles").catch((e: unknown) => e);
    assert.instanceOf(error, JsonApiError);
    expect(error.hasCode("INVALID_CURSOR")).toBe(true);
    expect(error.hasCode("invalid_cursor")).toBe(false);
    expect(error.hasCode("INVALID")).toBe(false);
    expect(new JsonApiError(502).hasCode("BAD_GATEWAY")).toBe(false);
  });

  it("finds all errors at an exact JSON Pointer in response order", () => {
    const pointer = "/data/attributes/title";
    const first = { source: { pointer }, detail: "Required" };
    const second = { source: { pointer }, detail: "Too short" };
    const root = { source: { pointer: "" } };
    const error = new JsonApiError(422, [
      first, { title: "Invalid" }, { source: { parameter: pointer } }, root, second,
    ]);
    expect(error.errorsAt(pointer)).toEqual([first, second]);
    expect(error.errorsAt("/data/attributes")).toEqual([]);
    expect(error.errorsAt("")).toEqual([root]);
    expect(new JsonApiError(502).errorsAt(pointer)).toEqual([]);
  });

  it("matches query parameter names exactly and preserves response order", () => {
    const parameter = "page[size]";
    const first = { source: { parameter }, detail: "Expected an integer" };
    const second = { source: { parameter }, detail: "Maximum is 100" };
    const error = new JsonApiError(400, [
      first,
      { title: "Invalid request" },
      { source: { pointer: parameter } },
      { source: { parameter: "page[number]" } },
      second,
    ]);
    expect(error.errorsForParameter(parameter)).toEqual([first, second]);
    expect(error.errorsForParameter("page")).toEqual([]);
    expect(error.errorsForParameter("page[Size]")).toEqual([]);
  });

  it("finds errors by request header, whatever its case", () => {
    const first = { title: "Unknown extension", source: { header: "Accept" } };
    const second = { source: { header: "accept" } };
    const error = new JsonApiError(406, [first, {}, { source: { parameter: "Accept" } }, { source: { header: "Accept-Language" } }, second]);
    expect(error.errorsForHeader("ACCEPT")).toEqual([first, second]);
    expect(error.errorsForHeader("Content-Type")).toEqual([]);
  });

  it("uses the global fetch when none is given", async () => {
    const fetch = fake(json({ data: [] }));
    vi.stubGlobal("fetch", fetch);
    await createClient({ baseUrl: "/api/v1" }).get("items");
    expect(fetch.mock.calls[0][0]).toBe("/api/v1/items");
  });

  it("follows next links within the API and stops on links that leave it or repeat", async () => {
    const page = (ids: string[], next?: string | null) => json({ data: ids.map(id => ({ type: "items", id })), links: { next } });
    const fetch = fake(page(["1"], "https://api.test/v1/items?page[after]=1"), page(["2"], "/v1/items?page[after]=2"), page(["3"]));
    const api = createClient({ baseUrl: "https://api.test/v1", fetch });
    const ids: string[] = [];
    for await (const p of api.pages<{ id: string }>("items?page[size]=1")) ids.push(...p.data.map(i => i.id));
    expect(ids).toEqual(["1", "2", "3"]);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "https://api.test/v1/items?page[size]=1", "https://api.test/v1/items?page[after]=1", "https://api.test/v1/items?page[after]=2",
    ]);

    const drain = async (next: string, again?: string) => {
      const pages = createClient({ baseUrl: "https://api.test/v1", fetch: fake(page(["1"], next), page(["2"], again ?? next)) }).pages("items");
      for await (const _ of pages);
    };
    await expect(drain("https://evil.test/v1/items")).rejects.toThrow("Next link leaves the API");
    await expect(drain("https://api.test/v2/items")).rejects.toThrow("Next link leaves the API");
    await expect(drain("https://api.test/v1//evil.test/items")).rejects.toThrow("Next link leaves the API");
    await expect(drain("https://api.test/v1")).rejects.toThrow("Next link leaves the API");
    await expect(drain("https://api.test/v1/items?page=2")).rejects.toThrow("Repeated next link");
  });

  it("resolves a relative base against the page, or matches links by path without one", () => {
    expect(createClient({ baseUrl: "/api/v1" }).pathOf("https://anywhere.test/api/v1/items?x=1")).toBe("/items?x=1");
    expect(createClient({ baseUrl: "/api/v1" }).pathOf("/api/v2/items")).toBeNull();
    vi.stubGlobal("location", { href: "https://app.test/reader" });
    const api = createClient({ baseUrl: "/api/v1" });
    expect(api.pathOf("https://app.test/api/v1/items")).toBe("/items");
    expect(api.pathOf("/api/v1/items?page[after]=2")).toBe("/items?page[after]=2");
    expect(api.pathOf("https://evil.test/api/v1/items")).toBeNull();
  });
});
