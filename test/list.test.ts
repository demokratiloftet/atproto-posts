import { test } from "node:test";
import assert from "node:assert/strict";
import {
  listPosts,
  type AtprotoRpc,
  type ListRecordsResponse,
} from "../packages/posts/server/index.ts";
import { POST_COLLECTION } from "../packages/posts/index.ts";

function rpcReturning(
  response: ListRecordsResponse,
  calls: Array<Record<string, unknown>> = [],
): { client: AtprotoRpc; calls: typeof calls } {
  return {
    client: {
      rpc: async (_nsid, params) => {
        calls.push(params);
        return response;
      },
    },
    calls,
  };
}

const repo = "did:plc:example";
const base = {
  $type: POST_COLLECTION,
  text: "hello",
  context: "nm",
  createdAt: "2027-01-15T10:00:00.000Z",
};

test("passes the collection and defaults to limit 50", async () => {
  const { client, calls } = rpcReturning({ records: [] });
  await listPosts(client, { repo });
  assert.deepEqual(calls, [{ repo, collection: POST_COLLECTION, limit: 50 }]);
});

test("forwards cursor only when provided", async () => {
  const { client, calls } = rpcReturning({ records: [] });
  await listPosts(client, { repo, cursor: "abc" });
  assert.equal(calls[0]?.cursor, "abc");

  const next = rpcReturning({ records: [] });
  await listPosts(next.client, { repo });
  assert.equal("cursor" in next.calls[0]!, false);
});

test("drops records whose value does not parse as a post", async () => {
  const { client } = rpcReturning({
    records: [
      { uri: "at://x/1", cid: "c1", value: { ...base } },
      { uri: "at://x/2", cid: "c2", value: { nonsense: true } },
    ],
  });
  const { posts } = await listPosts(client, { repo });
  assert.equal(posts.length, 1);
  assert.equal(posts[0]?.uri, "at://x/1");
  assert.equal(posts[0]?.author, repo);
});

test("filters by context when the option is set", async () => {
  const { client } = rpcReturning({
    records: [
      { uri: "at://x/1", cid: "c1", value: { ...base, context: "a" } },
      { uri: "at://x/2", cid: "c2", value: { ...base, context: "b" } },
    ],
  });
  const { posts } = await listPosts(client, { repo, context: "b" });
  assert.deepEqual(
    posts.map((p) => p.uri),
    ["at://x/2"],
  );
});

test("returns the response cursor when present", async () => {
  const { client } = rpcReturning({ records: [], cursor: "next" });
  const result = await listPosts(client, { repo });
  assert.equal(result.cursor, "next");
});

test("omits cursor when the PDS did not return one", async () => {
  const { client } = rpcReturning({ records: [] });
  const result = await listPosts(client, { repo });
  assert.equal("cursor" in result, false);
});
