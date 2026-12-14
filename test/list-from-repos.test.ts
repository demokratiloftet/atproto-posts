import { test } from "node:test";
import assert from "node:assert/strict";
import {
  listPostsFromRepos,
  type AtprotoRpc,
  type ListRecordsResponse,
} from "../packages/posts/server/index.ts";
import { POST_COLLECTION } from "../packages/posts/index.ts";

type ListRecordsParams = {
  repo: string;
  collection: string;
  limit?: number;
  cursor?: string;
};

type ResponseOrError = ListRecordsResponse | Error;

/**
 * Client that dispatches listRecords by repo. Each repo maps to either a
 * response (returned) or an Error (thrown). Calls are recorded in order.
 */
function fakeClient(perRepo: Record<string, ResponseOrError>): {
  client: AtprotoRpc;
  calls: ListRecordsParams[];
} {
  const calls: ListRecordsParams[] = [];
  const client: AtprotoRpc = {
    rpc: (async (
      _nsid: "com.atproto.repo.listRecords",
      params: ListRecordsParams,
    ) => {
      calls.push(params);
      const response = perRepo[params.repo];
      if (response === undefined) {
        throw new Error(`No response configured for repo ${params.repo}`);
      }
      if (response instanceof Error) throw response;
      return response;
    }) as AtprotoRpc["rpc"],
  };
  return { client, calls };
}

function record(id: string, createdAt: string, context = "nm") {
  return {
    uri: `at://x/${id}`,
    cid: id,
    value: {
      $type: POST_COLLECTION,
      text: id,
      context,
      createdAt,
    },
  };
}

test("merges posts from all repos in chronological order", async () => {
  const { client } = fakeClient({
    "did:plc:a": {
      records: [
        record("a-old", "2027-01-15T08:00:00.000Z"),
        record("a-new", "2027-01-15T12:00:00.000Z"),
      ],
    },
    "did:plc:b": {
      records: [record("b-mid", "2027-01-15T10:00:00.000Z")],
    },
  });

  const { posts } = await listPostsFromRepos(client, {
    repos: ["did:plc:a", "did:plc:b"],
  });

  assert.deepEqual(
    posts.map((p) => p.value.text),
    ["a-new", "b-mid", "a-old"],
  );
});

test("preserves each post's author (the repo it came from)", async () => {
  const { client } = fakeClient({
    "did:plc:a": { records: [record("a", "2027-01-15T10:00:00.000Z")] },
    "did:plc:b": { records: [record("b", "2027-01-15T11:00:00.000Z")] },
  });

  const { posts } = await listPostsFromRepos(client, {
    repos: ["did:plc:a", "did:plc:b"],
  });

  const byAuthor = Object.fromEntries(
    posts.map((p) => [p.value.text, p.author]),
  );
  assert.deepEqual(byAuthor, { a: "did:plc:a", b: "did:plc:b" });
});

test("fetches repos in parallel (one rpc call per repo)", async () => {
  const { client, calls } = fakeClient({
    "did:plc:a": { records: [] },
    "did:plc:b": { records: [] },
    "did:plc:c": { records: [] },
  });

  await listPostsFromRepos(client, {
    repos: ["did:plc:a", "did:plc:b", "did:plc:c"],
  });

  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((c) => c.repo).sort(), [
    "did:plc:a",
    "did:plc:b",
    "did:plc:c",
  ]);
});

test("forwards the context filter to each listPosts call", async () => {
  const { client } = fakeClient({
    "did:plc:a": {
      records: [
        record("match", "2027-01-15T10:00:00.000Z", "knowledge-base"),
        record("skip", "2027-01-15T11:00:00.000Z", "board"),
      ],
    },
  });

  const { posts } = await listPostsFromRepos(client, {
    repos: ["did:plc:a"],
    context: "knowledge-base",
  });

  assert.deepEqual(
    posts.map((p) => p.value.text),
    ["match"],
  );
});

test("forwards per-repo cursors only when provided", async () => {
  const { client, calls } = fakeClient({
    "did:plc:a": { records: [] },
    "did:plc:b": { records: [] },
  });

  await listPostsFromRepos(client, {
    repos: ["did:plc:a", "did:plc:b"],
    cursors: { "did:plc:a": "page-two" },
  });

  const forA = calls.find((c) => c.repo === "did:plc:a");
  const forB = calls.find((c) => c.repo === "did:plc:b");
  assert.equal(forA?.cursor, "page-two");
  assert.equal("cursor" in forB!, false);
});

test("returns per-repo cursors only for repos with more pages", async () => {
  const { client } = fakeClient({
    "did:plc:a": { records: [], cursor: "next-a" },
    "did:plc:b": { records: [] },
  });

  const result = await listPostsFromRepos(client, {
    repos: ["did:plc:a", "did:plc:b"],
  });

  assert.deepEqual(result.cursors, { "did:plc:a": "next-a" });
});

test("a failing repo is reported in errors; successful repos still return posts", async () => {
  const { client } = fakeClient({
    "did:plc:a": { records: [record("a", "2027-01-15T10:00:00.000Z")] },
    "did:plc:b": new Error("PDS unreachable"),
  });

  const { posts, errors } = await listPostsFromRepos(client, {
    repos: ["did:plc:a", "did:plc:b"],
  });

  assert.deepEqual(
    posts.map((p) => p.value.text),
    ["a"],
  );
  assert.equal(errors.length, 1);
  assert.equal(errors[0]?.repo, "did:plc:b");
  assert.ok((errors[0]?.error as Error).message === "PDS unreachable");
});

test("empty repos array returns empty posts and no errors", async () => {
  const { client, calls } = fakeClient({});
  const result = await listPostsFromRepos(client, { repos: [] });
  assert.deepEqual(result.posts, []);
  assert.deepEqual(result.cursors, {});
  assert.deepEqual(result.errors, []);
  assert.equal(calls.length, 0);
});

test("all repos failing returns empty posts and all errors", async () => {
  const { client } = fakeClient({
    "did:plc:a": new Error("boom-a"),
    "did:plc:b": new Error("boom-b"),
  });

  const { posts, errors } = await listPostsFromRepos(client, {
    repos: ["did:plc:a", "did:plc:b"],
  });

  assert.deepEqual(posts, []);
  assert.equal(errors.length, 2);
  assert.deepEqual(errors.map((e) => e.repo).sort(), [
    "did:plc:a",
    "did:plc:b",
  ]);
});
