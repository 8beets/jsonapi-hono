## [0.5.0](https://github.com/8beets/jsonapi-hono/compare/v0.4.0...v0.5.0) (2026-12-22)

### Features

* **client:** find validation errors by JSON Pointer ([2c32e5b](https://github.com/8beets/jsonapi-hono/commit/2c32e5b1c1ee814faf77701f485b7cfce0019317))

## [0.4.0](https://github.com/8beets/jsonapi-hono/compare/v0.3.1...v0.4.0) (2026-12-22)

### Features

* **client:** add hasCode helper to JsonApiError ([4a4f4cf](https://github.com/8beets/jsonapi-hono/commit/4a4f4cf058b96cdc7c2c64028d996d3ad3e77864))

# Changelog

## 0.3.1 (2026-12-21)

- Merge pull request #10 from 8beets/codex/manual-release (c72f919)
- Merge pull request #9 from 8beets/codex/shared-quality (a99144f)
- Merge pull request #8 from 8beets/codex/quality-action-1-1 (b9e4ed0)
- Merge pull request #7 from 8beets/codex/quality-report (2529a40)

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
