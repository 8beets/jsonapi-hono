# Changelog

## 0.2.0 (2026-12-21)

- `compoundDocument(data)` writes `{ data, included }` from resources whose relationships hold the related resources: linkage for every relationship, and each related resource with `attributes` or `relationships` included once.

## 0.1.0 (2026-12-21)

First version. Published as `@8beets/jsonapi-hono`: ES modules with type declarations in `dist/`.

- `jsonApi` middleware: 406/415 negotiation, plain error bodies rewritten into error documents, `Content-Type` with profiles.
- `validationHook` for `OpenAPIHono`, `errorHandler` for `onError`, `errorsSchema` for OpenAPI.
- Cursor Pagination profile errors behind `cursorPagination`.
- A failed response whose body is not JSON now becomes an error document instead of throwing.
- `errorResponse` has an explicit return type, `ErrorResponse<S>`.
- 204 No Content answers get no `Content-Type`, like 304s.
- `identifierSchema`, `toManySchema` and `toOneSchema` for resource identifiers and relationship request documents.
- Installs from GitHub as well as npm: `prepare` builds `dist/`.
- `@8beets/jsonapi-hono/client`: a fetch-based client (`createClient`, `deserialise`, `JsonApiError`) with no dependencies, for browsers and other runtimes. Hono and `@hono/zod-openapi` are now optional peers, so the client installs alone.
