import { test } from "node:test";
import assert from "node:assert/strict";
import {
  POST_COLLECTION,
  sortChronological,
  type Post,
} from "../packages/posts/index.ts";

function post(id: string, createdAt: string): Post {
  return {
    uri: `at://did:plc:example/${POST_COLLECTION}/${id}`,
    author: "did:plc:example",
    value: {
      $type: POST_COLLECTION,
      text: id,
      context: "example",
      createdAt,
    },
  };
}

test("returns posts newest first", () => {
  const posts = [
    post("a", "2027-01-15T10:00:00.000Z"),
    post("b", "2027-01-15T12:00:00.000Z"),
    post("c", "2027-01-15T08:00:00.000Z"),
  ];
  assert.deepEqual(
    sortChronological(posts).map((p) => p.value.text),
    ["b", "a", "c"],
  );
});

test("falls back to uri when timestamps match", () => {
  const posts = [
    post("z", "2027-01-15T10:00:00.000Z"),
    post("a", "2027-01-15T10:00:00.000Z"),
    post("m", "2027-01-15T10:00:00.000Z"),
  ];
  assert.deepEqual(
    sortChronological(posts).map((p) => p.value.text),
    ["a", "m", "z"],
  );
});

test("does not change the input", () => {
  const posts = [
    post("a", "2027-01-15T10:00:00.000Z"),
    post("b", "2027-01-15T12:00:00.000Z"),
  ];
  const snapshot = [...posts];
  sortChronological(posts);
  assert.deepEqual(posts, snapshot);
});

test("returns a new array even when already sorted", () => {
  const posts = [
    post("b", "2027-01-15T12:00:00.000Z"),
    post("a", "2027-01-15T10:00:00.000Z"),
  ];
  const result = sortChronological(posts);
  assert.notEqual(result, posts);
});
