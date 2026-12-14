import type { Post } from "./types.ts";

/**
 * Returns a new array of posts ordered by `createdAt`, newest first.
 *
 * `createdAt` is compared as an ISO 8601 string; same-timestamp posts fall
 * back to `uri` so the order is deterministic across calls.
 */
export function sortChronological(posts: readonly Post[]): Post[] {
  return [...posts].sort((a, b) => {
    const diff = b.value.createdAt.localeCompare(a.value.createdAt);
    return diff !== 0 ? diff : a.uri.localeCompare(b.uri);
  });
}
