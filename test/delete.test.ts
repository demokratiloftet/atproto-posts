import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deletePost,
  type DeletePostClient,
  type Session,
} from "../server/index.ts";
import { POST_COLLECTION } from "../index.ts";

type Call = {
  method: string;
  data: Record<string, unknown>;
  session: Session;
};

function fakeClient(responses: { deleteRecord?: Error } = {}): {
  client: DeletePostClient;
  calls: Call[];
} {
  const calls: Call[] = [];
  const client: DeletePostClient = {
    rpc: (async (
      method: string,
      data: Record<string, unknown>,
      session: Session,
    ) => {
      calls.push({ method, data, session });
      if (method === "com.atproto.repo.deleteRecord") {
        if (responses.deleteRecord instanceof Error)
          throw responses.deleteRecord;
        return {};
      }
      throw new Error(`Unexpected rpc call: ${method}`);
    }) as DeletePostClient["rpc"],
  };
  return { client, calls };
}

const session: Session = { did: "did:plc:author", accessJwt: "test-token" };

test("deletePost calls deleteRecord on the post collection with the given rkey", async () => {
  const { client, calls } = fakeClient();
  await deletePost(client, session, { rkey: "abc123" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.method, "com.atproto.repo.deleteRecord");
  assert.deepEqual(calls[0]?.data, {
    repo: session.did,
    collection: POST_COLLECTION,
    rkey: "abc123",
  });
  assert.equal(calls[0]?.session, session);
});

test("deletePost always targets the user's own repo via session.did", async () => {
  // Protects against a future regression where a caller-supplied repo
  // override could reach records in another author's repo.
  const { client, calls } = fakeClient();
  await deletePost(client, session, { rkey: "x" });
  assert.equal(calls[0]?.data.repo, session.did);
});

test("deletePost always writes to the post collection", async () => {
  // Guards against a bug where a `collection` field from options could
  // override the fixed post collection and let a caller delete records of a
  // different type from the same repo.
  const { client, calls } = fakeClient();
  await deletePost(client, session, { rkey: "x" });
  assert.equal(calls[0]?.data.collection, POST_COLLECTION);
});

test("deletePost rejects empty rkey before touching the PDS", async () => {
  const { client, calls } = fakeClient();
  await assert.rejects(
    () => deletePost(client, session, { rkey: "" }),
    /rkey cannot be empty/,
  );
  assert.equal(calls.length, 0);
});

test("deletePost propagates deleteRecord errors unchanged", async () => {
  const { client } = fakeClient({ deleteRecord: new Error("NetworkDown") });
  await assert.rejects(
    () => deletePost(client, session, { rkey: "x" }),
    /NetworkDown/,
  );
});

test("deletePost resolves to void on success", async () => {
  const { client } = fakeClient();
  const result = await deletePost(client, session, { rkey: "x" });
  assert.equal(result, undefined);
});
