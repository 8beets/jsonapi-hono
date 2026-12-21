# Changelog

## 0.1.0 (unreleased)

First version, extracted from Feednation's `/api/v1` layer with the same behaviour. Published as
`@8beets/jsonapi-hono`: ES modules with type declarations in `dist/`.

- `jsonApi` middleware: 406/415 negotiation, plain error bodies rewritten into error documents, `Content-Type` with profiles.
- `validationHook` for `OpenAPIHono`, `errorHandler` for `onError`, `errorsSchema` for OpenAPI.
- Cursor Pagination profile errors behind `cursorPagination`.
- A failed response whose body is not JSON now becomes an error document instead of throwing.
- `errorResponse` has an explicit return type, `ErrorResponse<S>`.
- Installs from GitHub as well as npm: `prepare` builds `dist/`.
