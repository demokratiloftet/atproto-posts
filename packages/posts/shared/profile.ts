import type { BlobRef } from "./types.ts";

/**
 * Collection the profile record lives in. Defaults to Bluesky's
 * `app.bsky.actor.profile` because that is the de-facto profile lexicon
 * across AT Proto — any user who has signed into a Bluesky client already
 * has one. Consumers that want a civic-specific profile shape can override
 * the collection and rkey on `resolveProfile`.
 */
export const PROFILE_COLLECTION = "app.bsky.actor.profile";

/** Record key for the single profile record per repo. */
export const PROFILE_RKEY = "self";

/**
 * The parts of a profile record `atproto-posts` reads. Mirrors the shape of
 * `app.bsky.actor.profile`. All fields are optional: a profile record may
 * exist without a display name or a bio.
 */
export type ProfileRecord = {
  displayName?: string;
  description?: string;
  avatar?: BlobRef;
};

/** A profile as returned to the app: the stored record plus its URI. */
export type Profile = {
  /** The record's at:// URI. */
  uri: string;
  value: ProfileRecord;
};

function isBlobRef(value: unknown): value is BlobRef {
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

/**
 * Parse an untrusted record value into a `ProfileRecord`. Optional fields
 * with invalid shapes are dropped; a record with no recognised fields
 * returns an empty object rather than `undefined`, since the profile record
 * is itself optional in the lexicon.
 */
export function parseProfile(value: unknown): ProfileRecord | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const v = value as Record<string, unknown>;

  const parsed: ProfileRecord = {};
  if (typeof v.displayName === "string" && v.displayName.length > 0) {
    parsed.displayName = v.displayName;
  }
  if (typeof v.description === "string") {
    parsed.description = v.description;
  }
  if (isBlobRef(v.avatar)) {
    parsed.avatar = v.avatar;
  }
  return parsed;
}
