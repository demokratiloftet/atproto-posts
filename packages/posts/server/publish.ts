import { POST_COLLECTION } from "../shared/collection.ts";
import type { BlobRef, PostRecord } from "../shared/types.ts";

/**
 * The slice of an AT Protocol RPC client that `publishPost` needs. Any client
 * that exposes `com.atproto.repo.uploadBlob` and `com.atproto.repo.createRecord`
 * with these shapes works — including `atproto-client`. Kept structural so
 * this package has no runtime dependency on any specific client.
 *
 * The client is expected to add the author's authentication (DPoP, session)
 * itself; `publishPost` does not sign or manage sessions.
 */
export type PublishPostClient = {
  rpc(
    nsid: "com.atproto.repo.uploadBlob",
    params: UploadBlobParams,
  ): Promise<UploadBlobResponse>;
  rpc(
    nsid: "com.atproto.repo.createRecord",
    params: CreateRecordParams,
  ): Promise<CreateRecordResponse>;
};

export type UploadBlobParams = {
  body: Uint8Array;
  contentType: string;
};

export type UploadBlobResponse = {
  blob: BlobRef;
};

export type CreateRecordParams = {
  repo: string;
  collection: string;
  rkey?: string;
  record: Record<string, unknown>;
};

export type CreateRecordResponse = {
  uri: string;
  cid: string;
};

/** Bytes and metadata for an image attachment. */
export type PublishPostImage = {
  /** Raw image bytes. */
  bytes: Uint8Array;
  /**
   * Content type for the blob upload. The lexicon accepts `image/jpeg`,
   * `image/png` and `image/webp`; other types are rejected by the PDS.
   */
  mimeType: string;
  /** Alt text for accessibility. Required by the lexicon. */
  alt: string;
};

export type PublishPostOptions = {
  /** DID or handle of the repository the post is written to (the author). */
  repo: string;
  /** Post body. Must be non-empty. */
  text: string;
  /** Scope the post belongs to (e.g. `"board"`, `"knowledge-base"`). Non-empty. */
  context: string;
  /**
   * Roles the app should show the post to. Omit or pass an empty array for
   * "visible to everyone". This is not a privacy mechanism — records in a PDS
   * repo can be read by anyone.
   */
  audience?: string[];
  /** Optional single image attachment. */
  image?: PublishPostImage;
  /**
   * Optional record key. Omit to let the PDS assign a TID. Provide a stable
   * value (for example a hash of the input) to let the caller control
   * idempotency: the PDS rejects duplicates, so a repeated publish with the
   * same `rkey` propagates the error and the caller decides how to react.
   */
  rkey?: string;
  /** Timestamp the post should carry. Defaults to the current time (ISO 8601). */
  createdAt?: string;
};

export type PublishPostResult = {
  /** The record's at:// URI, assigned by the PDS. */
  uri: string;
  /** The record's CID, assigned by the PDS. */
  cid: string;
};

/**
 * Publishes a post to the author's PDS repo.
 *
 * If an image is given, it is uploaded first and the returned blob reference
 * is attached to the record. The record is then written with
 * `com.atproto.repo.createRecord`. The caller's client is responsible for
 * authentication; `publishPost` does not manage sessions.
 *
 * Validation mirrors what `parsePost` would reject: `text` and `context` must
 * be non-empty. The PDS enforces the rest (max lengths, image mime types,
 * blob size) via the lexicon.
 *
 * @throws any error the RPC client throws — network failures, auth errors,
 *   or lexicon validation failures are propagated unchanged.
 */
export async function publishPost(
  client: PublishPostClient,
  options: PublishPostOptions,
): Promise<PublishPostResult> {
  if (options.text.length === 0) throw new Error("Post text cannot be empty.");
  if (options.context.length === 0)
    throw new Error("Post context cannot be empty.");

  const record: PostRecord = {
    $type: POST_COLLECTION,
    text: options.text,
    context: options.context,
    createdAt: options.createdAt ?? new Date().toISOString(),
  };

  if (options.audience !== undefined && options.audience.length > 0) {
    record.audience = options.audience;
  }

  if (options.image !== undefined) {
    const { blob } = await client.rpc("com.atproto.repo.uploadBlob", {
      body: options.image.bytes,
      contentType: options.image.mimeType,
    });
    record.image = { blob, alt: options.image.alt };
  }

  const { uri, cid } = await client.rpc("com.atproto.repo.createRecord", {
    repo: options.repo,
    collection: POST_COLLECTION,
    ...(options.rkey === undefined ? {} : { rkey: options.rkey }),
    record,
  });

  return { uri, cid };
}
