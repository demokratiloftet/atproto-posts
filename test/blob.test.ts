import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveBlobUrl } from "../packages/posts/index.ts";
import type { BlobRef } from "../packages/posts/index.ts";

const blob: BlobRef = {
  $type: "blob",
  ref: { $link: "bafkreiexample" },
  mimeType: "image/jpeg",
  size: 1024,
};
const did = "did:plc:abc123";
const pdsUrl = "https://pds.example";

test("builds a getBlob URL with did and cid as query params", () => {
  const url = resolveBlobUrl({ pdsUrl, did, blob });
  assert.equal(
    url,
    "https://pds.example/xrpc/com.atproto.sync.getBlob?did=did%3Aplc%3Aabc123&cid=bafkreiexample",
  );
});

test("works regardless of trailing slash on pdsUrl", () => {
  const withSlash = resolveBlobUrl({
    pdsUrl: "https://pds.example/",
    did,
    blob,
  });
  const withoutSlash = resolveBlobUrl({ pdsUrl, did, blob });
  assert.equal(withSlash, withoutSlash);
});

test("returns undefined for an unparseable pdsUrl", () => {
  assert.equal(resolveBlobUrl({ pdsUrl: "not a url", did, blob }), undefined);
});

test("returns undefined when did does not start with did:", () => {
  assert.equal(resolveBlobUrl({ pdsUrl, did: "plc:abc123", blob }), undefined);
});

test("returns undefined when did is empty", () => {
  assert.equal(resolveBlobUrl({ pdsUrl, did: "", blob }), undefined);
});

test("returns undefined when the CID is empty", () => {
  const emptyBlob: BlobRef = { ...blob, ref: { $link: "" } };
  assert.equal(resolveBlobUrl({ pdsUrl, did, blob: emptyBlob }), undefined);
});

test("URL-encodes DIDs and CIDs with special characters", () => {
  const specialBlob: BlobRef = { ...blob, ref: { $link: "has spaces" } };
  const url = resolveBlobUrl({
    pdsUrl,
    did: "did:plc:name with space",
    blob: specialBlob,
  });
  assert.ok(url !== undefined);
  // `+` is the application/x-www-form-urlencoded encoding of a space,
  // which URLSearchParams uses.
  assert.ok(
    url.includes("did=did%3Aplc%3Aname+with+space"),
    `did not encoded: ${url}`,
  );
  assert.ok(url.includes("cid=has+spaces"), `cid not encoded: ${url}`);
});

test("accepts a URL object as pdsUrl", () => {
  const url = resolveBlobUrl({
    pdsUrl: new URL("https://pds.example").toString(),
    did,
    blob,
  });
  assert.equal(
    url,
    "https://pds.example/xrpc/com.atproto.sync.getBlob?did=did%3Aplc%3Aabc123&cid=bafkreiexample",
  );
});
