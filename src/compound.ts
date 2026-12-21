// Builds response documents from resources whose relationships hold the related resources themselves, so a handler
// writes one tree and gets linkage plus a de-duplicated `included`. No dependencies.

/** A resource to send. A related resource with `attributes` or `relationships` is included; one without is linkage. */
export interface ResourceNode {
  type: string;
  id: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, ResourceNode | ResourceNode[] | null>;
  links?: Record<string, unknown>;
  meta?: Record<string, unknown>;
}

/** A resource object as it is written to a document. */
export interface ResourceOutput {
  type: string;
  id: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, { data: { type: string; id: string } | { type: string; id: string }[] | null }>;
  links?: Record<string, unknown>;
  meta?: Record<string, unknown>;
}

const key = (r: { type: string; id: string }) => r.type + "\u0000" + r.id;
const full = (r: ResourceNode) => r.attributes !== undefined || r.relationships !== undefined;

type Linkage = { type: string; id: string };

/** Writes a resource object, turning each related node into linkage with `link`. */
function write(node: ResourceNode, link: (related: ResourceNode) => Linkage): ResourceOutput {
  const { type, id, attributes, relationships, links, meta } = node;
  const out: ResourceOutput = { type, id };
  if (attributes !== undefined) out.attributes = attributes;
  if (relationships !== undefined) {
    out.relationships = Object.fromEntries(Object.entries(relationships).map(([name, value]) =>
      [name, { data: Array.isArray(value) ? value.map(link) : value && link(value) }]));
  }
  if (links !== undefined) out.links = links;
  if (meta !== undefined) out.meta = meta;
  return out;
}

/** Adds the members of `source` to `target`, member by member. */
function merge(target: ResourceOutput, source: ResourceOutput) {
  for (const member of ["attributes", "relationships", "links", "meta"] as const) {
    if (source[member]) target[member] = { ...target[member], ...source[member] } as never;
  }
}

/**
 * `{ data, included? }` for one resource, a list, or null. Related resources that carry `attributes` or
 * `relationships` go to `included` once each, unless they are primary data. Several copies of one included resource
 * are merged, so each can carry the members it knows. `included` is left out when nothing is included.
 */
export function compoundDocument(data: ResourceNode | ResourceNode[] | null): { data: ResourceOutput | ResourceOutput[] | null; included?: ResourceOutput[] } {
  const primary = data === null ? [] : Array.isArray(data) ? data : [data];
  const primaryKeys = new Set(primary.map(key));
  const included = new Map<string, ResourceOutput>();
  const seen = new Set<ResourceNode>();

  function link(node: ResourceNode): Linkage {
    const k = key(node);
    // Each node object is written once, so resources that refer to each other terminate.
    if (full(node) && !primaryKeys.has(k) && !seen.has(node)) {
      seen.add(node);
      if (!included.has(k)) included.set(k, { type: node.type, id: node.id });
      merge(included.get(k)!, write(node, link));
    }
    return { type: node.type, id: node.id };
  }

  const out = data === null ? null : Array.isArray(data) ? data.map(node => write(node, link)) : write(data, link);
  return included.size ? { data: out, included: [...included.values()] } : { data: out };
}
