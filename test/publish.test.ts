import { test } from "node:test";
import assert from "node:assert/strict";
import {
  publishPost,
  type PublishPostClient,
  type UploadBlobResponse,
  type CreateRecordResponse,
} from "../packages/posts/server/index.ts";
import { POST_COLLECTION } from "../packages/posts/index.ts";

type Call = { nsid: string; params: Record<string, unknown> };

function fakeClient(responses: {
  uploadBlob?: UploadBlobResponse | Error;
  createRecord?: CreateRecordResponse | Error;
}): { client: PublishPostClient; calls: Call[] } {
  const calls: Call[] = [];
  const client: PublishPostClient = {
    rpc: (async (nsid: string, params: Record<string, unknown>) => {
      calls.push({ nsid, params });
      if (nsid === "com.atproto.repo.uploadBlob") {
        if (responses.uploadBlob instanceof Error) throw responses.uploadBlob;
        return (
          responses.uploadBlob ?? {
            blob: {
              $type: "blob" as const,
              ref: { $link: "bafkreiexample" },
              mimeType: "image/jpeg",
              size: 1234,
            },
          }
        );
      }
      if (nsid === "com.atproto.repo.createRecord") {
        if (responses.createRecord instanceof Error)
          throw responses.createRecord;
        return (
          responses.createRecord ?? {
            uri: "at://did:plc:author/no.demokratiloftet.post.message/abc123",
            cid: "bafy-example",
          }
        );
      }
      throw new Error(`Unexpected rpc call: ${nsid}`);
    }) as PublishPostClient["rpc"],
  };
  return { client, calls };
}

const repo = "did:plc:author";

test("writes a minimal record with a generated createdAt", async () => {
  const before = Date.now();
  const { client, calls } = fakeClient({});
  const { uri, cid } = await publishPost(client, {
    repo,
    text: "hei",
    context: "board",
  });
  const after = Date.now();

  assert.equal(
    uri,
    "at://did:plc:author/no.demokratiloftet.post.message/abc123",
  );
  assert.equal(cid, "bafy-example");
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.nsid, "com.atproto.repo.createRecord");

  const params = calls[0]?.params as {
    collection: string;
    record: Record<string, unknown>;
  };
  assert.equal(params.collection, POST_COLLECTION);
  const record = params.record;
  assert.equal(record.$type, POST_COLLECTION);
  assert.equal(record.text, "hei");
  assert.equal(record.context, "board");
  assert.equal("audience" in record, false);
  assert.equal("image" in record, false);
  assert.equal("rkey" in params, false);

  const createdAt = new Date(record.createdAt as string).getTime();
  assert.ok(createdAt >= before && createdAt <= after);
});

test("forwards audience when non-empty", async () => {
  const { client, calls } = fakeClient({});
  await publishPost(client, {
    repo,
    text: "hei",
    context: "board",
    audience: ["trener", "spiller"],
  });
  const record = (calls[0]?.params as { record: Record<string, unknown> })
    .record;
  assert.deepEqual(record.audience, ["trener", "spiller"]);
});

test("omits audience when empty", async () => {
  const { client, calls } = fakeClient({});
  await publishPost(client, {
    repo,
    text: "hei",
    context: "board",
    audience: [],
  });
  const record = (calls[0]?.params as { record: Record<string, unknown> })
    .record;
  assert.equal("audience" in record, false);
});

test("uploads the blob and attaches it when an image is given", async () => {
  const blob = {
    $type: "blob" as const,
    ref: { $link: "bafkreiuploaded" },
    mimeType: "image/png",
    size: 99,
  };
  const { client, calls } = fakeClient({ uploadBlob: { blob } });
  const bytes = new Uint8Array([1, 2, 3, 4]);

  await publishPost(client, {
    repo,
    text: "hei",
    context: "board",
    image: { bytes, mimeType: "image/png", alt: "en illustrasjon" },
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.nsid, "com.atproto.repo.uploadBlob");
  assert.deepEqual(calls[0]?.params, { body: bytes, contentType: "image/png" });

  assert.equal(calls[1]?.nsid, "com.atproto.repo.createRecord");
  const record = (calls[1]?.params as { record: Record<string, unknown> })
    .record;
  assert.deepEqual(record.image, { blob, alt: "en illustrasjon" });
});

test("uses the provided createdAt", async () => {
  const createdAt = "2027-01-15T10:00:00.000Z";
  const { client, calls } = fakeClient({});
  await publishPost(client, {
    repo,
    text: "hei",
    context: "board",
    createdAt,
  });
  const record = (calls[0]?.params as { record: Record<string, unknown> })
    .record;
  assert.equal(record.createdAt, createdAt);
});

test("forwards rkey when provided", async () => {
  const { client, calls } = fakeClient({});
  await publishPost(client, {
    repo,
    text: "hei",
    context: "board",
    rkey: "stable-key-123",
  });
  const params = calls[0]?.params as { rkey?: string };
  assert.equal(params.rkey, "stable-key-123");
});

test("rejects empty text", async () => {
  const { client, calls } = fakeClient({});
  await assert.rejects(
    () => publishPost(client, { repo, text: "", context: "board" }),
    /text cannot be empty/,
  );
  assert.equal(calls.length, 0);
});

test("rejects empty context", async () => {
  const { client, calls } = fakeClient({});
  await assert.rejects(
    () => publishPost(client, { repo, text: "hei", context: "" }),
    /context cannot be empty/,
  );
  assert.equal(calls.length, 0);
});

test("does not call createRecord when uploadBlob fails", async () => {
  const { client, calls } = fakeClient({
    uploadBlob: new Error("PDS down"),
  });
  await assert.rejects(
    () =>
      publishPost(client, {
        repo,
        text: "hei",
        context: "board",
        image: { bytes: new Uint8Array([0]), mimeType: "image/jpeg", alt: "x" },
      }),
    /PDS down/,
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.nsid, "com.atproto.repo.uploadBlob");
});

test("propagates createRecord errors", async () => {
  const { client } = fakeClient({
    createRecord: new Error("RecordAlreadyExists"),
  });
  await assert.rejects(
    () =>
      publishPost(client, {
        repo,
        text: "hei",
        context: "board",
        rkey: "collision",
      }),
    /RecordAlreadyExists/,
  );
});
