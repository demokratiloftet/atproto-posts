import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isBlobRef,
  parsePost,
  POST_COLLECTION,
  type PostRecord,
} from "../packages/posts/index.ts";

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
