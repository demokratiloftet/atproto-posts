import type { Post } from "./types.ts";

/**
 * Returns the posts the current user should see.
 *
 * A post with a missing or empty `audience` is shown to everyone. Otherwise it
 * is shown only if `hasRole` returns true for at least one of the roles in
 * `audience`.
 *
 * This decides what the app shows, not who can read the data: records in a PDS
 * repo can be read by anyone. The library does not know what the roles mean;
 * the app's `hasRole` decides whether the current user has a role.
 */
export function filterByAudience(
  posts: readonly Post[],
  hasRole: (role: string) => boolean,
): Post[] {
  return posts.filter(({ value: { audience } }) => {
    if (audience === undefined || audience.length === 0) return true;
    return audience.some(hasRole);
  });
}
