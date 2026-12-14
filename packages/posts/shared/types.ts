import { POST_COLLECTION } from "./collection.ts";

/** AT Protocol blob reference, as returned by `com.atproto.repo.uploadBlob`. */
export type BlobRef = {
  $type: "blob";
  ref: { $link: string };
  mimeType: string;
  size: number;
};

/** An image attachment on a post. One per post in v0.1. */
export type PostImage = {
  blob: BlobRef;
  /** Alt text for accessibility. Required so posts without one are flagged. */
  alt: string;
};

/** A post as stored in the author's PDS repo. */
export type PostRecord = {
  /** Always the collection name. Every AT Protocol record carries its type. */
  $type: typeof POST_COLLECTION;

  /** Body text. Required. */
  text: string;

  /**
   * Scope the post belongs to — an event, a group, or any identifier the app
   * picks. Lets a single repo hold posts for several contexts (e.g. an arrangør
   * who posts both to a general oppslagstavle and to a knowledge-base feed).
   */
  context: string;

  /** Optional image attachment. Single image in v0.1. */
  image?: PostImage;

  /**
   * Who the post is shown to. Missing or empty means everyone; otherwise only
   * users with at least one of these roles.
   *
   * This only controls what the app shows. Records in a PDS repo can be read
   * by anyone, so do not put private information in a post.
   */
  audience?: string[];

  /** ISO 8601 timestamp of when the post was created. */
  createdAt: string;
};

/** A post as returned to the app: the stored record plus its address and author. */
export type Post = {
  /** The record's at:// URI, assigned by the PDS. */
  uri: string;
  /** The DID of the author's repository. */
  author: string;
  value: PostRecord;
};

/**
 * Type guard for `BlobRef`. Exported so consumers parsing their own records
 * (e.g. profile avatars, other image-bearing lexicons) can reuse it without
 * reimplementing the shape check.
 */
export function isBlobRef(value: unknown): value is BlobRef {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  const ref = v.ref;
  if (ref === null || typeof ref !== "object") return false;
  return (
    v.$type === "blob" &&
    typeof (ref as { $link?: unknown }).$link === "string" &&
    typeof v.mimeType === "string" &&
    typeof v.size === "number"
  );
}

function isPostImage(value: unknown): value is PostImage {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return isBlobRef(v.blob) && typeof v.alt === "string";
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

/**
 * Parse an untrusted record value into a `PostRecord`, or return `undefined`
 * if required fields are missing or wrongly typed. Optional fields are only
 * included when present and valid; an invalid optional field is dropped.
 *
 * Use this when reading records returned by a PDS: the server can (and will)
 * return anything that happens to be in the collection.
 */
export function parsePost(value: unknown): PostRecord | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;

  if (v.$type !== POST_COLLECTION) return undefined;
  if (typeof v.text !== "string" || v.text.length === 0) return undefined;
  if (typeof v.context !== "string" || v.context.length === 0) return undefined;
  if (typeof v.createdAt !== "string") return undefined;

  const parsed: PostRecord = {
    $type: POST_COLLECTION,
    text: v.text,
    context: v.context,
    createdAt: v.createdAt,
  };

  if (isPostImage(v.image)) parsed.image = v.image;
  if (isStringArray(v.audience)) parsed.audience = v.audience;

  return parsed;
}
