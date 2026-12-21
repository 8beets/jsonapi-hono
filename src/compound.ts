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

  function write(node: ResourceNode): ResourceOutput {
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

  function link(node: ResourceNode) {
    const k = key(node);
    // Each node object is written once, so resources that refer to each other terminate.
    if (full(node) && !primaryKeys.has(k) && !seen.has(node)) {
      seen.add(node);
      if (!included.has(k)) included.set(k, { type: node.type, id: node.id });
      const written = write(node);
      const target = included.get(k)!;
      if (written.attributes) target.attributes = { ...target.attributes, ...written.attributes };
      if (written.relationships) target.relationships = { ...target.relationships, ...written.relationships };
      if (written.links) target.links = { ...target.links, ...written.links };
      if (written.meta) target.meta = { ...target.meta, ...written.meta };
    }
    return { type: node.type, id: node.id };
  }

  const out = data === null ? null : Array.isArray(data) ? data.map(write) : write(data);
  return included.size ? { data: out, included: [...included.values()] } : { data: out };
}
