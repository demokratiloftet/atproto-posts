import type { BlobRef } from "./types.ts";

export type ResolveBlobUrlOptions = {
  /** The PDS where the blob is stored. An origin like `https://pds.example`. */
  pdsUrl: string;
  /** The DID of the repository that owns the blob (the post's author). */
  did: string;
  /** The blob reference, as stored on a `PostImage` or returned by `uploadBlob`. */
  blob: BlobRef;
};

/**
 * Builds the URL for a PDS-hosted blob using `com.atproto.sync.getBlob`.
 *
 * Returns `undefined` when the inputs cannot form a valid URL — an
 * unparseable `pdsUrl`, a DID that does not start with `did:`, or an empty
 * CID. This mirrors the defensive-parsing pattern used across the package:
 * consumers get a safe optional back rather than a runtime throw.
 *
 * The URL can be used as the `src` of an `<img>` or passed to `fetch`.
 * Consumer apps should allow the PDS origin in the Content-Security-Policy
 * `img-src` directive before rendering it.
 */
export function resolveBlobUrl(
  options: ResolveBlobUrlOptions,
): string | undefined {
  if (!options.did.startsWith("did:")) return undefined;

  const cid = options.blob.ref.$link;
  if (cid.length === 0) return undefined;

  let url: URL;
  try {
    url = new URL("/xrpc/com.atproto.sync.getBlob", options.pdsUrl);
  } catch {
    return undefined;
  }
  url.searchParams.set("did", options.did);
  url.searchParams.set("cid", cid);
  return url.toString();
}
