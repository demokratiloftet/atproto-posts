import { test } from "node:test";
import assert from "node:assert/strict";
import {
  filterByAudience,
  POST_COLLECTION,
  type Post,
} from "../packages/posts/index.ts";

function post(title: string, audience?: string[]): Post {
  return {
    uri: `at://did:plc:example/${POST_COLLECTION}/${title}`,
    author: "did:plc:example",
    value: {
      $type: POST_COLLECTION,
      text: title,
      context: "example-event",
      createdAt: "2027-01-01T00:00:00.000Z",
      ...(audience === undefined ? {} : { audience }),
    },
  };
}

const posts = [
  post("missing"),
  post("empty", []),
  post("coach", ["trener"]),
  post("coach-or-player", ["trener", "spiller"]),
];

function texts(result: Post[]) {
  return result.map((p) => p.value.text);
}

function hasRoles(...roles: string[]) {
  return (role: string) => roles.includes(role);
}

test("posts with missing or empty audience are shown to everyone", () => {
  assert.deepEqual(texts(filterByAudience(posts, hasRoles())), [
    "missing",
    "empty",
  ]);
});

test("a post is shown when the user has one of its roles", () => {
  assert.deepEqual(texts(filterByAudience(posts, hasRoles("spiller"))), [
    "missing",
    "empty",
    "coach-or-player",
  ]);
});

test("a user with several roles sees each matching post once", () => {
  assert.deepEqual(
    texts(filterByAudience(posts, hasRoles("trener", "spiller"))),
    ["missing", "empty", "coach", "coach-or-player"],
  );
});

test("unknown roles see only posts meant for everyone", () => {
  assert.deepEqual(texts(filterByAudience(posts, hasRoles("publikum"))), [
    "missing",
    "empty",
  ]);
});

test("does not change the input", () => {
  const input = [...posts];
  filterByAudience(input, hasRoles());
  assert.deepEqual(input, posts);
});
