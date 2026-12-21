import { describe, expect, it } from "vitest";
import { compoundDocument, type ResourceNode } from "../src/index.ts";
import { deserialise } from "../src/client.ts";

describe("compoundDocument", () => {
  it("writes linkage for every relationship and includes related resources that carry members", () => {
    const ada: ResourceNode = { type: "people", id: "p", attributes: { name: "Ada" } };
    const doc = compoundDocument([
      {
        type: "items", id: "1", attributes: { unread: true }, meta: { page: { cursor: "c1" } }, links: { self: "/items/1" },
        relationships: {
          article: { type: "articles", id: "a", attributes: { title: "Hello" } },
          shares: [{ type: "shares", id: "s", attributes: { note: "Look" }, relationships: { author: ada } }, { type: "shares", id: "t" }],
          folder: null,
        },
      },
      { type: "items", id: "2", relationships: { article: { type: "articles", id: "a" }, next: { type: "items", id: "1", attributes: { ignored: true } } } },
    ]);
    expect(doc).toEqual({
      data: [
        {
          type: "items", id: "1", attributes: { unread: true }, meta: { page: { cursor: "c1" } }, links: { self: "/items/1" },
          relationships: {
            article: { data: { type: "articles", id: "a" } },
            shares: { data: [{ type: "shares", id: "s" }, { type: "shares", id: "t" }] },
            folder: { data: null },
          },
        },
        { type: "items", id: "2", relationships: { article: { data: { type: "articles", id: "a" } }, next: { data: { type: "items", id: "1" } } } },
      ],
      included: [
        { type: "articles", id: "a", attributes: { title: "Hello" } },
        { type: "shares", id: "s", attributes: { note: "Look" }, relationships: { author: { data: { type: "people", id: "p" } } } },
        { type: "people", id: "p", attributes: { name: "Ada" } },
      ],
    });
    // The client reads back the same tree.
    expect(deserialise<any[]>(doc).data[0].shares[0].author.name).toBe("Ada");
  });

  it("merges copies of one included resource and stops on cycles", () => {
    const a: ResourceNode = { type: "people", id: "a", attributes: { name: "A" }, links: { self: "/a" } };
    const b: ResourceNode = { type: "people", id: "b", attributes: { name: "B" }, relationships: { friend: a } };
    a.relationships = { friend: b };
    const doc = compoundDocument({
      type: "groups", id: "g",
      relationships: {
        owner: { type: "people", id: "a", attributes: { avatar: "x" }, meta: { role: "owner" } },
        members: [a, b, { type: "people", id: "b", meta: { since: 1 } }, { type: "people", id: "c", relationships: { friend: a } }],
      },
    });
    expect(doc.data).toEqual({ type: "groups", id: "g", relationships: {
      owner: { data: { type: "people", id: "a" } },
      members: { data: [{ type: "people", id: "a" }, { type: "people", id: "b" }, { type: "people", id: "b" }, { type: "people", id: "c" }] },
    } });
    expect(doc.included).toEqual([
      { type: "people", id: "a", attributes: { avatar: "x", name: "A" }, meta: { role: "owner" }, links: { self: "/a" },
        relationships: { friend: { data: { type: "people", id: "b" } } } },
      { type: "people", id: "b", attributes: { name: "B" }, relationships: { friend: { data: { type: "people", id: "a" } } } },
      { type: "people", id: "c", relationships: { friend: { data: { type: "people", id: "a" } } } },
    ]);
  });

  it("writes single and null primary data without included", () => {
    expect(compoundDocument({ type: "people", id: "p", attributes: {} })).toEqual({ data: { type: "people", id: "p", attributes: {} } });
    expect(compoundDocument(null)).toEqual({ data: null });
    expect(compoundDocument([])).toEqual({ data: [] });
  });
});
