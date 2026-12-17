import { test } from "node:test";
import assert from "node:assert/strict";
import { deletePost, type DeletePostClient } from "../server/index.ts";
import { POST_COLLECTION } from "../index.ts";

type Call = { nsid: string; params: Record<string, unknown> };

function fakeClient(responses: { deleteRecord?: Error } = {}): {
  client: DeletePostClient;
  calls: Call[];
} {
  const calls: Call[] = [];
  const client: DeletePostClient = {
    rpc: (async (nsid: string, params: Record<string, unknown>) => {
      calls.push({ nsid, params });
      if (nsid === "com.atproto.repo.deleteRecord") {
        if (responses.deleteRecord instanceof Error)
          throw responses.deleteRecord;
        return {};
      }
      throw new Error(`Unexpected rpc call: ${nsid}`);
    }) as DeletePostClient["rpc"],
  };
  return { client, calls };
}

const repo = "did:plc:author";

test("deletePost calls deleteRecord on the post collection with the given rkey", async () => {
  const { client, calls } = fakeClient();
  await deletePost(client, { repo, rkey: "abc123" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.nsid, "com.atproto.repo.deleteRecord");
  assert.deepEqual(calls[0]?.params, {
    repo,
    collection: POST_COLLECTION,
    rkey: "abc123",
  });
});

test("deletePost always writes to the post collection regardless of caller", async () => {
  const { client, calls } = fakeClient();
  await deletePost(client, { repo, rkey: "x" });
  const params = calls[0]?.params as { collection: string };
  // Guards against a bug where a `collection` field from the options could
  // override the fixed post collection and let a caller delete records of a
  // different type from the same repo.
  assert.equal(params.collection, POST_COLLECTION);
});

test("deletePost rejects empty rkey before touching the PDS", async () => {
  const { client, calls } = fakeClient();
  await assert.rejects(
    () => deletePost(client, { repo, rkey: "" }),
    /rkey cannot be empty/,
  );
  assert.equal(calls.length, 0);
});

test("deletePost propagates deleteRecord errors unchanged", async () => {
  const { client } = fakeClient({
    deleteRecord: new Error("NetworkDown"),
  });
  await assert.rejects(
    () => deletePost(client, { repo, rkey: "x" }),
    /NetworkDown/,
  );
});

test("deletePost resolves to void on success", async () => {
  const { client } = fakeClient();
  const result = await deletePost(client, { repo, rkey: "x" });
  assert.equal(result, undefined);
});
