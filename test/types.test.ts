import { test } from "node:test";
import assert from "node:assert/strict";
import {
  didFromUri,
  isBlobRef,
  parsePost,
  parsePostImage,
  parsePostUri,
  POST_COLLECTION,
  type PostRecord,
} from "../index.ts";

const validBlob = {
  $type: "blob" as const,
  ref: { $link: "bafkreiexample" },
  mimeType: "image/jpeg",
  size: 1024,
};

const validRecord: PostRecord = {
  $type: POST_COLLECTION,
  text: "Kampen starter 10:30.",
  context: "nm-volleyball-2027",
  createdAt: "2027-01-15T07:45:00.000Z",
};

test("parses a minimal valid record", () => {
  assert.deepEqual(parsePost({ ...validRecord }), validRecord);
});

test("parses a record with audience and image", () => {
  const record = {
    ...validRecord,
    audience: ["trener", "spiller"],
    image: {
      blob: {
        $type: "blob",
        ref: { $link: "bafkreiexample" },
        mimeType: "image/jpeg",
        size: 1024,
      },
      alt: "En kampplan.",
    },
  };
  const parsed = parsePost(record);
  assert.deepEqual(parsed, record);
});

test("rejects records with the wrong $type", () => {
  assert.equal(
    parsePost({ ...validRecord, $type: "app.bsky.feed.post" }),
    undefined,
  );
});

test("rejects records missing text", () => {
  const { text: _text, ...rest } = validRecord;
  assert.equal(parsePost(rest), undefined);
});

test("rejects records with empty text", () => {
  assert.equal(parsePost({ ...validRecord, text: "" }), undefined);
});

test("rejects records with empty context", () => {
  assert.equal(parsePost({ ...validRecord, context: "" }), undefined);
});

test("isBlobRef accepts a well-formed blob", () => {
  assert.equal(
    isBlobRef({
      $type: "blob",
      ref: { $link: "bafkreiexample" },
      mimeType: "image/jpeg",
      size: 1024,
    }),
    true,
  );
});

test("isBlobRef rejects non-blob shapes", () => {
  assert.equal(isBlobRef(null), false);
  assert.equal(isBlobRef({ $type: "other" }), false);
  assert.equal(isBlobRef({ $type: "blob", ref: null }), false);
  assert.equal(isBlobRef({ $type: "blob", ref: { $link: 1 } }), false);
  assert.equal(
    isBlobRef({
      $type: "blob",
      ref: { $link: "x" },
      mimeType: 1,
      size: 1,
    }),
    false,
  );
});

test("rejects records missing context", () => {
  const { context: _context, ...rest } = validRecord;
  assert.equal(parsePost(rest), undefined);
});

test("rejects records missing createdAt", () => {
  const { createdAt: _createdAt, ...rest } = validRecord;
  assert.equal(parsePost(rest), undefined);
});

test("drops invalid audience but keeps the record", () => {
  const parsed = parsePost({ ...validRecord, audience: [1, 2, 3] });
  assert.equal(parsed?.audience, undefined);
  assert.equal(parsed?.text, validRecord.text);
});

test("drops invalid image but keeps the record", () => {
  const parsed = parsePost({ ...validRecord, image: { alt: "no blob" } });
  assert.equal(parsed?.image, undefined);
  assert.equal(parsed?.text, validRecord.text);
});

test("rejects non-object values", () => {
  assert.equal(parsePost(null), undefined);
  assert.equal(parsePost("string"), undefined);
  assert.equal(parsePost(42), undefined);
});

test("parsePostImage returns undefined for missing or null attachment", () => {
  assert.equal(parsePostImage(undefined), undefined);
  assert.equal(parsePostImage(null), undefined);
});

test("parsePostImage accepts a well-formed image", () => {
  const parsed = parsePostImage({ blob: validBlob, alt: "en illustrasjon" });
  assert.deepEqual(parsed, { blob: validBlob, alt: "en illustrasjon" });
});

test("parsePostImage rejects non-object input as invalid", () => {
  assert.equal(parsePostImage("string"), "invalid");
  assert.equal(parsePostImage(42), "invalid");
  assert.equal(parsePostImage(true), "invalid");
});

test("parsePostImage rejects missing, empty, oversized or non-string alt", () => {
  assert.equal(parsePostImage({ blob: validBlob }), "invalid");
  assert.equal(parsePostImage({ blob: validBlob, alt: "" }), "invalid");
  assert.equal(parsePostImage({ blob: validBlob, alt: 42 }), "invalid");
  assert.equal(
    parsePostImage({ blob: validBlob, alt: "x".repeat(1001) }),
    "invalid",
  );
});

test("parsePostImage rejects malformed blob", () => {
  assert.equal(parsePostImage({ blob: null, alt: "x" }), "invalid");
  assert.equal(parsePostImage({ blob: "not-a-blob", alt: "x" }), "invalid");
  assert.equal(parsePostImage({ alt: "x" }), "invalid");
  // Blob with wrong $type is rejected via isBlobRef.
  assert.equal(
    parsePostImage({
      blob: { ...validBlob, $type: "something-else" },
      alt: "x",
    }),
    "invalid",
  );
});

test("parsePostUri parses a well-formed did:plc post URI", () => {
  assert.deepEqual(
    parsePostUri(`at://did:plc:abc123/${POST_COLLECTION}/3jzfcijpj2z2a`),
    { did: "did:plc:abc123", rkey: "3jzfcijpj2z2a" },
  );
});

test("parsePostUri accepts did:web", () => {
  assert.deepEqual(
    parsePostUri(`at://did:web:example.com/${POST_COLLECTION}/key1`),
    { did: "did:web:example.com", rkey: "key1" },
  );
});

test("parsePostUri rejects URIs with a different collection", () => {
  // Protects against a crafted URI targeting the wrong record type.
  assert.equal(
    parsePostUri("at://did:plc:abc/com.atproto.repo.other/rkey"),
    undefined,
  );
});

test("parsePostUri accepts any DID method, not just plc/web", () => {
  // Toolkit must stay generic — new DID methods can emerge; we don't want
  // to reject them just because we didn't predict the alphabet.
  assert.deepEqual(
    parsePostUri(`at://did:key:z6Mkhaw/${POST_COLLECTION}/rkey1`),
    { did: "did:key:z6Mkhaw", rkey: "rkey1" },
  );
});

test("parsePostUri rejects non-string, malformed or non-AT URIs", () => {
  assert.equal(parsePostUri(undefined), undefined);
  assert.equal(parsePostUri(null), undefined);
  assert.equal(parsePostUri(42), undefined);
  assert.equal(parsePostUri(""), undefined);
  assert.equal(parsePostUri("not a uri"), undefined);
  assert.equal(parsePostUri("https://example.com"), undefined);
  // Missing rkey or empty rkey
  assert.equal(parsePostUri(`at://did:plc:abc/${POST_COLLECTION}/`), undefined);
  // Missing DID method prefix
  assert.equal(parsePostUri(`at://not-a-did/${POST_COLLECTION}/x`), undefined);
});

test("parsePostUri rejects rkey with characters outside the allowed set", () => {
  // AT Protocol record keys use a restricted alphabet; a slash or space in
  // the "rkey" position would mean the URI is malformed.
  assert.equal(
    parsePostUri(`at://did:plc:abc/${POST_COLLECTION}/bad key`),
    undefined,
  );
  assert.equal(
    parsePostUri(`at://did:plc:abc/${POST_COLLECTION}/bad/key`),
    undefined,
  );
});

test("didFromUri extracts the DID from any AT URI", () => {
  assert.equal(
    didFromUri("at://did:plc:abc123/com.atproto.repo.strongRef/rkey"),
    "did:plc:abc123",
  );
  assert.equal(
    didFromUri("at://did:web:example.com/com.atproto.actor.profile/self"),
    "did:web:example.com",
  );
  // Works on URIs without a collection suffix.
  assert.equal(didFromUri("at://did:plc:abc"), "did:plc:abc");
  // Matches any DID method, not just plc/web.
  assert.equal(didFromUri("at://did:key:z6Mkhaw/anything"), "did:key:z6Mkhaw");
});

test("didFromUri returns undefined for non-AT URIs or non-DID authority", () => {
  assert.equal(didFromUri(undefined), undefined);
  assert.equal(didFromUri(null), undefined);
  assert.equal(didFromUri(42), undefined);
  assert.equal(didFromUri(""), undefined);
  assert.equal(didFromUri("https://example.com"), undefined);
  // Handle (not a DID) in the authority position — rejected.
  assert.equal(didFromUri("at://alice.test/collection/rkey"), undefined);
});
