# jsonapi-hono

[![Release](https://github.com/8beets/jsonapi-hono/actions/workflows/release.yml/badge.svg)](https://github.com/8beets/jsonapi-hono/actions/workflows/release.yml)
[![npm](https://img.shields.io/npm/v/@8beets/jsonapi-hono)](https://www.npmjs.com/package/@8beets/jsonapi-hono)

[JSON:API 1.1](https://jsonapi.org/format/1.1/) plumbing for [Hono](https://hono.dev) and
[`@hono/zod-openapi`](https://github.com/honojs/middleware/tree/main/packages/zod-openapi): content
negotiation, error documents and validation errors, so your routes only describe their resources.

It pairs with the Kotlin Multiplatform client in [jsonapi-kotlin](https://github.com/8beets/jsonapi-kotlin), and runs anywhere Hono runs
(Cloudflare Workers, Deno, Bun, Node).

- `406 Not Acceptable` and `415 Unsupported Media Type` as the specification asks
- Failed responses rewritten into JSON:API error documents, so handlers can return `{ error: "Not found" }`
- A `defaultHook` that turns every Zod issue into an error with `source.pointer` or `source.parameter`
- An `onError` handler that keeps `HTTPException` statuses and hides everything else behind a 500
- The [Cursor Pagination profile](https://jsonapi.org/profiles/ethanresnick/cursor-pagination/)'s error types, as an option
- Titles from a function you pass, so they can be translated

It does not resolve `include` or parse sparse fieldsets: describe those with Zod. `compoundDocument` writes the
response document once you know what to include (see [Response documents](#response-documents)).

For the other end, `@8beets/jsonapi-hono/client` is a small fetch-based client with no dependencies, for browsers and
any runtime with `fetch` (see [Client](#client)).

## Install

```sh
npm install @8beets/jsonapi-hono hono @hono/zod-openapi zod
```

ES modules only, with TypeScript types. Needs Hono 5 and `@hono/zod-openapi` 1.6 or newer. For the client alone,
`npm install @8beets/jsonapi-hono` is enough: the Hono packages are optional peers.

## Quick start

```ts
import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { content, errorHandler, errorResponse, errorsSchema, jsonApi, validationHook } from "@8beets/jsonapi-hono";

const errors = errorsSchema().openapi("Errors");
const api = new OpenAPIHono({ defaultHook: validationHook() });
api.use("*", jsonApi());
api.onError(errorHandler());

// Routes outside OpenAPIHono, or written before it, can return plain bodies; the middleware rewrites them.
api.get("/legacy", (c) => c.json({ error: "Gone", code: "gone" }, 410)); // { errors: [{ status: "410", code: "GONE", title: "Gone" }] }

api.openapi(createRoute({
  method: "get", path: "/articles/{id}",
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: { description: "An article", content: content(z.object({ data: z.object({ type: z.literal("articles"), id: z.string() }) })) },
    default: { description: "Error", content: content(errors) },
  },
}), (c) => {
  const { id } = c.req.valid("param");
  if (id !== "1") return errorResponse(c, 404, "No such article"); // { errors: [{ status: "404", code: "NOT_FOUND", title: … }] }
  return c.json({ data: { type: "articles" as const, id } }, 200);
});
```

## Options

### `jsonApi(options)`

| Option | Default | |
| --- | --- | --- |
| `title(c, kind)` | English | Title of the errors the middleware writes itself; `kind` is `"invalid"` (the client's fault) or `"generic"` |
| `profiles` | `[]` | Profile URIs named in every response's `Content-Type` |
| `cursorPagination` | `false` | Name the Cursor Pagination profile and answer `page[before]` with `page[after]` with `RANGE_PAGINATION_NOT_SUPPORTED` |
| `accept(range, c)` | none | Accept another Accept range for a request, for downloads such as CSV or OPML |
| `plainError(body, status, c)` | none | Shape a plain `{ error, … }` body yourself, for errors that carry `meta` |

Plain error bodies are `{ error?: string, code?: string }`. `code` is upper-cased; without one, the code comes
from `statusCodes` (`404` → `NOT_FOUND`). Bodies that already have `errors` are left alone. Responses with
`Content-Disposition` keep their own `Content-Type`, and `304`s are passed through untouched.

### `validationHook(options)`

`title(c, issue)` gives each issue's title (the Zod message by default). `cursorPagination: true` adds the profile's
`unsupported-sort` and `max-size-exceeded` links, with `meta.page.maxSize`, to `sort` and `page[size]` errors.

### `errorHandler(options)`

`title(c, kind)` as above, and `log(error, c)` for unexpected errors (`console.error` by default).

### Helpers

`mediaType`, `content(schema)`, `contentType(profiles)`, `acceptsJsonApi(header, extra?)`, `isJsonApiType(header)`,
`errorsSchema(meta?)`, `errorResponse(c, status, title, code?)` (typed as `ErrorResponse<S>`), `pointer(path)`, `statusCodes`, `cursorProfile`,
`cursorErrorType(name)`, `rangePaginationError(c, title)`, `cursorIssueDetails(parameter, issue)`.

### Request document schemas

`identifierSchema(type, id?)`, `toManySchema(type, id?)` and `toOneSchema(type, id?)` describe resource identifiers and
the bodies of relationship endpoints. `id` defaults to any non-empty string; pass `z.uuid()` to narrow it.

```ts
api.openapi(createRoute({
  method: "post", path: "/articles/{id}/relationships/tags",
  request: { body: { required: true, content: content(toManySchema("tags", z.uuid())) } },
  responses: { 204: { description: "Added" }, default: { description: "Error", content: content(errorsSchema()) } },
}), c => { /* c.req.valid("json").data is [{ type: "tags", id }] */ });
```

## Response documents

`compoundDocument(data)` takes one resource, a list or `null`, where each relationship holds the related resource
itself, and writes `{ data, included }`:

```ts
import { compoundDocument } from "@8beets/jsonapi-hono";

const author = { type: "people", id: "7", attributes: { name: "Ada" } };
return c.json(compoundDocument({
  type: "articles", id: "1", attributes: { title: "Hello" },
  relationships: {
    author: wantsAuthor ? author : { type: "people", id: "7" },   // a bare identifier is linkage only
    tags: [], editor: null,
  },
}), 200);
// { data: { type: "articles", id: "1", attributes: {…}, relationships: { author: { data: { type: "people", id: "7" } }, … } },
//   included: [{ type: "people", id: "7", attributes: { name: "Ada" } }] }
```

Every relationship becomes linkage. A related resource with `attributes` or `relationships` goes to `included` once,
however often it appears, unless it is already primary data; copies of it are merged, and resources that refer to
each other are fine. `links` and `meta` on a resource are kept. `included` is left out when nothing is included, so
add `included: []` yourself when the request named an `include`. The client's `deserialise` reads the result back
into the same tree.

## Client

```ts
import { createClient, JsonApiError } from "@8beets/jsonapi-hono/client";

const api = createClient({ baseUrl: "/api/v1", headers: { Authorization: `Bearer ${token}` } });

const { data: article } = await api.get<Article>("articles/1?include=author");
article.author.name;                       // relationships resolved from `included`

await api.create("articles", "articles", { title: "Hello" });
await api.update("articles/1", "articles", "1", { title: "Hello again" });
await api.addToRelationship("articles/1/relationships/tags", [{ type: "tags", id: "7" }]);
await api.delete("articles/1");

for await (const page of api.pages<Article>("articles?page[size]=50")) render(page.data);

try { await api.get("articles/404"); }
catch (e) {
  if (!(e instanceof JsonApiError && e.hasCode("NOT_FOUND"))) throw e;
  console.log("Article not found");
}
```

| Option | Default | |
| --- | --- | --- |
| `baseUrl` | required | Absolute, or relative to the page in a browser (`/api/v1`) |
| `fetch(input, init)` | global `fetch` | Wrap it to add retries, logging or a version check |
| `headers` | none | Sent with every request |

Every method takes `{ signal, keepalive, headers }` and returns `{ data, included, meta, links, document }`.
Resources come back flat: `{ type, id, ...attributes, ...relationships }`, with each related resource replaced by
its flattened copy from `included` (or the primary data) when the response has it, and by its identifier otherwise.
Resources that refer to each other share objects, so a result can be cyclic. Resource-level `meta` and `links` stay
in `document`. A 204 gives `data: undefined`.

`request(method, path, { body })` sends any document, `resourceDocument(type, attributes?, id?)` builds one, and
`deserialise(document)` flattens one you fetched yourself. `pages()` follows `links.next` only while it stays inside
`baseUrl` (same origin when it is known), and stops on a link it has already followed. `pathOf(link)` gives the
`baseUrl`-relative path of a server link, or `null` for one that leaves the API.

A failed response throws `JsonApiError` with `status`, every error object in `errors`, and the first one's `title`
(or `detail`) as `message`. Use `hasCode(code)` for an exact, case-sensitive match across all errors.
Use `error.errorsAt("/data/attributes/title")` to get all errors for that exact JSON Pointer
in response order. For query parameters, use `error.errorsForParameter("page[size]")`
to match the exact name in `source.parameter`, and for request headers `error.errorsForHeader("Accept")`,
which ignores case. All three return an empty array when nothing matches.

## Translated titles

```ts
const title = (c, kind) => c.var.t(kind === "invalid" ? "errors.invalid" : "errors.generic");
app.use("/api/*", jsonApi({ title }));
api.onError(errorHandler({ title }));
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems as described in [SECURITY.md](SECURITY.md).

## Licence

[Apache 2.0](LICENSE), like the Kotlin client.
