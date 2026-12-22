// A fetch-based JSON:API client for browsers and any runtime with `fetch`. It imports nothing from Hono or Zod,
// so `@8beets/jsonapi-hono/client` can ship in a web bundle on its own.

const mediaType = "application/vnd.api+json";

/** A JSON:API error object as a server may send it. Every member is optional. */
export interface ClientErrorObject {
  id?: string;
  status?: string;
  code?: string;
  title?: string;
  detail?: string;
  source?: { pointer?: string; parameter?: string; header?: string };
  links?: Record<string, unknown>;
  meta?: Record<string, unknown>;
}

/** A resource identifier: `{ type, id }`. */
export interface Identifier {
  type: string;
  id: string;
}

/** A resource object as it travels in a document. */
export interface ResourceObject {
  type: string;
  id?: string;
  lid?: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, { data?: Identifier | Identifier[] | null; links?: unknown; meta?: unknown }>;
  links?: Record<string, unknown>;
  meta?: Record<string, unknown>;
}

/** A top-level JSON:API document. */
export interface JsonApiDocument {
  data?: ResourceObject | ResourceObject[] | null;
  included?: ResourceObject[];
  errors?: ClientErrorObject[];
  meta?: Record<string, unknown>;
  links?: Record<string, string | { href: string } | null | undefined>;
  jsonapi?: Record<string, unknown>;
}

/**
 * A resource with its attributes and relationships as plain members: `{ type, id, ...attributes, author: {…} }`.
 * A related resource found in `included` (or in the primary data) is the flattened resource itself, otherwise its
 * identifier. Resources that refer to each other share objects, so a result can be cyclic.
 */
export type Flat = { type: string; id: string } & Record<string, unknown>;

/** A document with its resources flattened. `document` is the response as it came, for resource-level `meta`. */
export interface Result<T> {
  data: T;
  included: Flat[];
  meta: Record<string, unknown>;
  links: Record<string, string | null>;
  document: JsonApiDocument | null;
}

/** A failed response. `message` is the first error's title or detail; `errors` holds every error object. */
export class JsonApiError extends Error {
  constructor(public readonly status: number, public readonly errors: ClientErrorObject[] = [], message?: string) {
    super(message ?? errors[0]?.title ?? errors[0]?.detail ?? `HTTP ${status}`);
    this.name = "JsonApiError";
  }

  /** Whether any error in the response has this exact, case-sensitive code. */
  hasCode(code: string): boolean {
    return this.errors.some((error) => error.code === code);
  }

  /** All errors with this exact JSON Pointer, in response order. */
  errorsAt(pointer: string): ClientErrorObject[] {
    return this.errors.filter((error) => error.source?.pointer === pointer);
  }

  /** All errors for this exact query parameter name, in response order. */
  errorsForParameter(name: string): ClientErrorObject[] {
    return this.errors.filter((error) => error.source?.parameter === name);
  }

  /** All errors for this request header, in response order. Header names are case-insensitive. */
  errorsForHeader(name: string): ClientErrorObject[] {
    return this.errors.filter((error) => error.source?.header?.toLowerCase() === name.toLowerCase());
  }
}

const key = (r: { type: string; id?: string }) => r.type + "\u0000" + r.id;

const primaryOf = (data: JsonApiDocument["data"]) => data == null ? [] : Array.isArray(data) ? data : [data];

/** Sets each relationship that has `data` on `target`, as resolved resources. */
function relate(r: ResourceObject, target: Flat, resolve: (identifier: Identifier) => Flat) {
  for (const [name, rel] of Object.entries(r.relationships ?? {})) {
    if (rel.data === undefined) continue;
    target[name] = Array.isArray(rel.data) ? rel.data.map(resolve) : rel.data && resolve(rel.data);
  }
}

/** Top-level links as plain URLs: link objects give their `href`. */
const plainLinks = (links: JsonApiDocument["links"] = {}) => Object.fromEntries(Object.entries(links).map(([name, link]) =>
  [name, link == null ? null : typeof link === "string" ? link : link.href]));

/** Flattens a document's resources and resolves relationships against `included` and the primary data. */
export function deserialise<T = unknown>(document: JsonApiDocument | null): Result<T> {
  const doc = document ?? {};
  const included = doc.included ?? [];
  const resources = [...primaryOf(doc.data), ...included];
  const flat = new Map<string, Flat>(resources.map(r => [key(r), { type: r.type, id: r.id as string, ...r.attributes }]));
  const resolve = (identifier: Identifier) => flat.get(key(identifier)) ?? { type: identifier.type, id: identifier.id };
  for (const r of resources) relate(r, flat.get(key(r))!, resolve);
  const pick = (r: ResourceObject) => flat.get(key(r))!;
  const data = doc.data == null ? doc.data : Array.isArray(doc.data) ? doc.data.map(pick) : pick(doc.data);
  return { data: data as T, included: included.map(pick), meta: doc.meta ?? {}, links: plainLinks(doc.links), document };
}

/** The document for a resource create or update: `{ data: { type, id?, attributes? } }`. */
export function resourceDocument(type: string, attributes?: Record<string, unknown>, id?: string): JsonApiDocument {
  return { data: { type, ...(id !== undefined && { id }), ...(attributes !== undefined && { attributes }) } };
}

/** Per-request options, passed on to `fetch`. */
export interface RequestOptions {
  signal?: AbortSignal;
  keepalive?: boolean;
  headers?: Record<string, string>;
  /** A request body: a JSON:API document. */
  body?: JsonApiDocument;
}

export interface ClientOptions {
  /** Where the API lives, such as `https://example.com/api/v1` or `/api/v1` in a browser. */
  baseUrl: string;
  /** The `fetch` to call. Defaults to the global one, looked up on each request. */
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
  /** Headers sent with every request, such as `Authorization`. */
  headers?: Record<string, string>;
}

/** A JSON:API client bound to one API. Paths are relative to `baseUrl`: `"articles/1"` or `"/articles/1"`. */
export interface JsonApiClient {
  /** Sends a request and returns the flattened response. A response without a body (204) gives `data: undefined`. */
  request<T = unknown>(method: string, path: string, options?: RequestOptions): Promise<Result<T>>;
  get<T = unknown>(path: string, options?: Omit<RequestOptions, "body">): Promise<Result<T>>;
  /** POSTs a new resource. */
  create<T = unknown>(path: string, type: string, attributes?: Record<string, unknown>, options?: Omit<RequestOptions, "body">): Promise<Result<T>>;
  /** PATCHes a resource. JSON:API requires the id in the body. */
  update<T = unknown>(path: string, type: string, id: string, attributes: Record<string, unknown>, options?: Omit<RequestOptions, "body">): Promise<Result<T>>;
  delete(path: string, options?: RequestOptions): Promise<Result<unknown>>;
  /** POSTs identifiers to a to-many relationship endpoint. */
  addToRelationship(path: string, identifiers: Identifier[], options?: Omit<RequestOptions, "body">): Promise<Result<unknown>>;
  /** DELETEs identifiers from a to-many relationship endpoint. */
  removeFromRelationship(path: string, identifiers: Identifier[], options?: Omit<RequestOptions, "body">): Promise<Result<unknown>>;
  /** Yields every page of a collection, following `links.next` while it stays inside `baseUrl`. */
  pages<T = unknown>(path: string, options?: Omit<RequestOptions, "body">): AsyncGenerator<Result<T[]>, void, undefined>;
  /** The path, relative to `baseUrl`, that a link from the server names, or null for a link that leaves the API. */
  pathOf(link: string): string | null;
}

const origin = () => (globalThis as { location?: { href: string } }).location?.href;

/** Where a client's API lives: the base to prefix, and, for checking links, its URL when known and its path. */
interface Base {
  prefix: string;
  absolute: URL | null;
  path: string;
}

function baseOf(baseUrl: string): Base {
  const prefix = baseUrl.replace(/\/+$/, "");
  // A relative base resolves against the page; without one (a server-side test), links are matched on path alone.
  const absolute = URL.canParse(prefix) ? new URL(prefix) : origin() ? new URL(prefix, origin()) : null;
  return { prefix, absolute, path: absolute ? absolute.pathname.replace(/\/+$/, "") : prefix };
}

async function send<T>(options: ClientOptions, base: Base, method: string, path: string, { body, headers, ...init }: RequestOptions = {}): Promise<Result<T>> {
  const fetch = options.fetch ?? globalThis.fetch;
  const res = await fetch(base.prefix + (path.startsWith("/") ? path : "/" + path), {
    ...init, method,
    headers: { Accept: mediaType, ...(body !== undefined && { "Content-Type": mediaType }), ...options.headers, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = /\bjson\b/.test(res.headers.get("content-type") ?? "") && res.status !== 204;
  const doc = json ? await res.json() as JsonApiDocument : null;
  if (!res.ok) throw new JsonApiError(res.status, Array.isArray(doc?.errors) ? doc.errors : []);
  return deserialise<T>(doc);
}

function linkPath({ absolute, path }: Base, link: string): string | null {
  const target = new URL(link, absolute ?? "http://path.invalid" + path + "/");
  if (absolute && target.origin !== absolute.origin) return null;
  const rest = target.pathname.slice(path.length);
  if (!target.pathname.startsWith(path) || !/^\/(?!\/)/.test(rest)) return null;
  return rest + target.search;
}

async function* pagesOf<T>(get: (path: string) => Promise<Result<T[]>>, pathOf: (link: string) => string | null, path: string) {
  const seen = new Set<string>();
  let next: string | null = path;
  while (next !== null) {
    const page: Result<T[]> = await get(next);
    yield page;
    const link = page.links.next;
    if (!link) return;
    next = pathOf(link);
    if (next === null) throw new Error("Next link leaves the API: " + link);
    if (seen.has(next)) throw new Error("Repeated next link: " + link);
    seen.add(next);
  }
}

const identifiers = (list: Identifier[]) => ({ data: list.map(({ type, id }) => ({ type, id })) });

export function createClient(options: ClientOptions): JsonApiClient {
  const base = baseOf(options.baseUrl);
  const request = <T>(method: string, path: string, o?: RequestOptions) => send<T>(options, base, method, path, o);
  const pathOf = (link: string) => linkPath(base, link);
  return {
    request,
    pathOf,
    get: (path, o) => request("GET", path, o),
    create: (path, type, attributes, o) => request("POST", path, { ...o, body: resourceDocument(type, attributes) }),
    update: (path, type, id, attributes, o) => request("PATCH", path, { ...o, body: resourceDocument(type, attributes, id) }),
    delete: (path, o) => request("DELETE", path, o),
    addToRelationship: (path, list, o) => request("POST", path, { ...o, body: identifiers(list) }),
    removeFromRelationship: (path, list, o) => request("DELETE", path, { ...o, body: identifiers(list) }),
    pages: <T>(path: string, o?: Omit<RequestOptions, "body">) => pagesOf<T>(next => request<T[]>("GET", next, o), pathOf, path),
  };
}
