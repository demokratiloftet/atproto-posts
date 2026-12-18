import { POST_COLLECTION } from "../shared/collection.ts";
import type { BlobRef, PostRecord } from "../shared/types.ts";
import type { Session } from "./session.ts";

/**
 * The slice of an AT Protocol client that `publishPost` needs — matches
 * `atproto-client`'s shape exactly. Pass an `AtprotoClient` instance
 * directly; no adapter needed.
 *
 * Kept structural so this package has no runtime dependency on atproto-client
 * and so custom test doubles are trivial to write.
 *
 * The caller passes `session` per call rather than the client being pre-bound
 * to one account. That matches atproto-client's own API and keeps one client
 * instance reusable across many users on the same PDS.
 */
export type PublishPostClient = {
  uploadBlob(
    bytes: Uint8Array,
    mimeType: string,
    session: Session,
  ): Promise<BlobRef>;
  rpc(
    method: "com.atproto.repo.createRecord",
    data: Record<string, unknown>,
    session: Session,
  ): Promise<CreateRecordResponse>;
};

export type CreateRecordResponse = {
  uri: string;
  cid: string;
};

/**
 * Image attachment for a post. Two variants so the caller can pick the
 * upload model that fits:
 *
 *   - `{ bytes, mimeType, alt }` — one-phase: publishPost uploads the blob
 *     and writes the record atomically. Simplest when the user flow
 *     commits both in one action.
 *   - `{ blob, alt }` — two-phase: caller has already uploaded the blob
 *     (e.g. for a preview-before-publish UX) and passes the resulting
 *     BlobRef. publishPost skips the upload step and embeds as-is.
 */
export type PublishPostImage =
  | {
      /** Raw image bytes. */
      bytes: Uint8Array;
      /**
       * Content type for the blob upload. The lexicon accepts `image/jpeg`,
       * `image/png` and `image/webp`; other types are rejected by the PDS.
       */
      mimeType: string;
      /** Alt text for accessibility. Required by the lexicon. */
      alt: string;
    }
  | {
      /** Previously uploaded blob reference (from a prior uploadBlob call). */
      blob: BlobRef;
      /** Alt text for accessibility. Required by the lexicon. */
      alt: string;
    };

export type PublishPostOptions = {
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
 * Publishes a post to the authenticated user's PDS repo. The post is always
 * written to the user's own repo — `session.did` is the author.
 *
 * If an image is given, it is uploaded first and the returned blob reference
 * is attached to the record. The record is then written with
 * `com.atproto.repo.createRecord`.
 *
 * Validation mirrors what `parsePost` would reject: `text` and `context`
 * must be non-empty. The PDS enforces the rest (max lengths, image mime
 * types, blob size) via the lexicon.
 *
 * @throws any error the RPC client throws — network failures, auth errors
 *   or lexicon validation failures propagate unchanged.
 */
export async function publishPost(
  client: PublishPostClient,
  session: Session,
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
    const blob =
      "blob" in options.image
        ? options.image.blob
        : await client.uploadBlob(
            options.image.bytes,
            options.image.mimeType,
            session,
          );
    record.image = { blob, alt: options.image.alt };
  }

  const { uri, cid } = await client.rpc(
    "com.atproto.repo.createRecord",
    {
      repo: session.did,
      collection: POST_COLLECTION,
      ...(options.rkey === undefined ? {} : { rkey: options.rkey }),
      record,
    },
    session,
  );

  return { uri, cid };
}
