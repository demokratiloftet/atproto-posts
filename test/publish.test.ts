import { test } from "node:test";
import assert from "node:assert/strict";
import {
  publishPost,
  type PublishPostClient,
  type Session,
  type CreateRecordResponse,
} from "../server/index.ts";
import { POST_COLLECTION, type BlobRef } from "../index.ts";

type UploadCall = {
  kind: "uploadBlob";
  bytes: Uint8Array;
  mimeType: string;
  session: Session;
};
type RpcCall = {
  kind: "rpc";
  method: string;
  data: Record<string, unknown>;
  session: Session;
};
type Call = UploadCall | RpcCall;

function fakeClient(
  responses: {
    uploadBlob?: BlobRef | Error;
    createRecord?: CreateRecordResponse | Error;
  } = {},
): { client: PublishPostClient; calls: Call[] } {
  const calls: Call[] = [];
  const client: PublishPostClient = {
    async uploadBlob(bytes, mimeType, session) {
      calls.push({ kind: "uploadBlob", bytes, mimeType, session });
      if (responses.uploadBlob instanceof Error) throw responses.uploadBlob;
      return (
        responses.uploadBlob ?? {
          $type: "blob" as const,
          ref: { $link: "bafkreiexample" },
          mimeType,
          size: bytes.length,
        }
      );
    },
    rpc: (async (
      method: string,
      data: Record<string, unknown>,
      session: Session,
    ) => {
      calls.push({ kind: "rpc", method, data, session });
      if (method === "com.atproto.repo.createRecord") {
        if (responses.createRecord instanceof Error)
          throw responses.createRecord;
        return (
          responses.createRecord ?? {
            uri: `at://${session.did}/${POST_COLLECTION}/abc123`,
            cid: "bafy-example",
          }
        );
      }
      throw new Error(`Unexpected rpc call: ${method}`);
    }) as PublishPostClient["rpc"],
  };
  return { client, calls };
}

const session: Session = { did: "did:plc:author", accessJwt: "test-token" };

test("writes a minimal record with a generated createdAt", async () => {
  const before = Date.now();
  const { client, calls } = fakeClient();
  const { uri, cid } = await publishPost(client, session, {
    text: "hei",
    context: "board",
  });
  const after = Date.now();

  assert.equal(uri, `at://${session.did}/${POST_COLLECTION}/abc123`);
  assert.equal(cid, "bafy-example");
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.kind, "rpc");
  const call = calls[0] as RpcCall;
  assert.equal(call.method, "com.atproto.repo.createRecord");
  assert.equal(call.data.collection, POST_COLLECTION);
  assert.equal(call.data.repo, session.did);
  assert.equal(call.session, session);
  const record = call.data.record as Record<string, unknown>;
  assert.equal(record.$type, POST_COLLECTION);
  assert.equal(record.text, "hei");
  assert.equal(record.context, "board");
  assert.equal("audience" in record, false);
  assert.equal("image" in record, false);
  assert.equal("rkey" in call.data, false);

  const createdAt = new Date(record.createdAt as string).getTime();
  assert.ok(createdAt >= before && createdAt <= after);
});

test("writes the record to session.did (not an options.repo field)", async () => {
  // Protects against a future regression where a caller-supplied `repo`
  // could override the DID the session is authenticated for.
  const { client, calls } = fakeClient();
  await publishPost(client, session, { text: "hei", context: "board" });
  const data = (calls[0] as RpcCall).data;
  assert.equal(data.repo, session.did);
});

test("forwards audience when non-empty", async () => {
  const { client, calls } = fakeClient();
  await publishPost(client, session, {
    text: "hei",
    context: "board",
    audience: ["trener", "spiller"],
  });
  const record = (calls[0] as RpcCall).data.record as Record<string, unknown>;
  assert.deepEqual(record.audience, ["trener", "spiller"]);
});

test("omits audience when empty", async () => {
  const { client, calls } = fakeClient();
  await publishPost(client, session, {
    text: "hei",
    context: "board",
    audience: [],
  });
  const record = (calls[0] as RpcCall).data.record as Record<string, unknown>;
  assert.equal("audience" in record, false);
});

test("uploads the blob and attaches it when an image is given", async () => {
  const blob: BlobRef = {
    $type: "blob",
    ref: { $link: "bafkreiuploaded" },
    mimeType: "image/png",
    size: 99,
  };
  const { client, calls } = fakeClient({ uploadBlob: blob });
  const bytes = new Uint8Array([1, 2, 3, 4]);

  await publishPost(client, session, {
    text: "hei",
    context: "board",
    image: { bytes, mimeType: "image/png", alt: "en illustrasjon" },
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.kind, "uploadBlob");
  const upload = calls[0] as UploadCall;
  assert.equal(upload.bytes, bytes);
  assert.equal(upload.mimeType, "image/png");
  assert.equal(upload.session, session);

  assert.equal(calls[1]?.kind, "rpc");
  const rpc = calls[1] as RpcCall;
  assert.equal(rpc.method, "com.atproto.repo.createRecord");
  const record = rpc.data.record as Record<string, unknown>;
  assert.deepEqual(record.image, { blob, alt: "en illustrasjon" });
});

test("uses the provided createdAt", async () => {
  const createdAt = "2027-01-15T10:00:00.000Z";
  const { client, calls } = fakeClient();
  await publishPost(client, session, {
    text: "hei",
    context: "board",
    createdAt,
  });
  const record = (calls[0] as RpcCall).data.record as Record<string, unknown>;
  assert.equal(record.createdAt, createdAt);
});

test("forwards rkey when provided", async () => {
  const { client, calls } = fakeClient();
  await publishPost(client, session, {
    text: "hei",
    context: "board",
    rkey: "stable-key-123",
  });
  assert.equal((calls[0] as RpcCall).data.rkey, "stable-key-123");
});

test("rejects empty text", async () => {
  const { client, calls } = fakeClient();
  await assert.rejects(
    () => publishPost(client, session, { text: "", context: "board" }),
    /text cannot be empty/,
  );
  assert.equal(calls.length, 0);
});

test("rejects empty context", async () => {
  const { client, calls } = fakeClient();
  await assert.rejects(
    () => publishPost(client, session, { text: "hei", context: "" }),
    /context cannot be empty/,
  );
  assert.equal(calls.length, 0);
});

test("does not call createRecord when uploadBlob fails", async () => {
  const { client, calls } = fakeClient({ uploadBlob: new Error("PDS down") });
  await assert.rejects(
    () =>
      publishPost(client, session, {
        text: "hei",
        context: "board",
        image: {
          bytes: new Uint8Array([0]),
          mimeType: "image/jpeg",
          alt: "x",
        },
      }),
    /PDS down/,
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.kind, "uploadBlob");
});

test("propagates createRecord errors", async () => {
  const { client } = fakeClient({
    createRecord: new Error("RecordAlreadyExists"),
  });
  await assert.rejects(
    () =>
      publishPost(client, session, {
        text: "hei",
        context: "board",
        rkey: "collision",
      }),
    /RecordAlreadyExists/,
  );
});

test("accepts a pre-uploaded BlobRef and skips the upload step", async () => {
  // Two-phase flow: caller already uploaded the blob and passes the ref.
  // publishPost must NOT call uploadBlob again — it should embed as-is.
  const blob: BlobRef = {
    $type: "blob",
    ref: { $link: "bafkreiprevupload" },
    mimeType: "image/webp",
    size: 42,
  };
  const { client, calls } = fakeClient();
  await publishPost(client, session, {
    text: "hei",
    context: "board",
    image: { blob, alt: "previously uploaded" },
  });

  // Exactly one call, and it's createRecord — no uploadBlob.
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.kind, "rpc");
  const rpc = calls[0] as RpcCall;
  assert.equal(rpc.method, "com.atproto.repo.createRecord");
  const record = rpc.data.record as Record<string, unknown>;
  assert.deepEqual(record.image, { blob, alt: "previously uploaded" });
});
