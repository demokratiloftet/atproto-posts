import { listPosts, type AtprotoRpc } from "./list.ts";
import { sortChronological } from "../shared/sort.ts";
import type { Post } from "../shared/types.ts";

export type ListPostsFromReposOptions = {
  /** DIDs or handles of the repositories to read. */
  repos: readonly string[];
  /** PDS-side page size, per repo. Defaults to 50 (`listPosts`'s default). */
  limit?: number;
  /**
   * Per-repo pagination cursors from a previous call. Maps repo identifier
   * to the cursor returned by that repo's previous page. A missing entry
   * means "start at the beginning of that repo".
   */
  cursors?: Readonly<Record<string, string>>;
  /** Optional client-side filter: only posts whose `context` matches. */
  context?: string;
};

export type ListPostsFromReposResult = {
  /** Merged posts from all repos, sorted newest first by `createdAt`. */
  posts: Post[];
  /**
   * Cursors to pass back on the next call for repos that may have more
   * records. Repos without a returned cursor are omitted.
   */
  cursors: Record<string, string>;
  /**
   * Repos whose read failed. Each entry carries the repo identifier and the
   * error the RPC threw. Successful repos are not listed. The caller decides
   * whether to show a warning, retry, or drop the repo from future reads.
   */
  errors: ReadonlyArray<{ repo: string; error: unknown }>;
};

/**
 * Reads one page of posts from each repo in parallel and merges the results
 * into a single chronological feed. Repos that fail are returned in `errors`
 * — a single bad author does not break the feed.
 *
 * Pagination is per-repo: the returned `cursors` map carries one entry for
 * each repo that may have more records. Pass them back on the next call to
 * continue where each repo left off. Callers that need a target number of
 * matches may need to combine several pages, since the client-side `context`
 * filter drops records after fetching.
 */
export async function listPostsFromRepos(
  client: AtprotoRpc,
  { repos, limit, cursors, context }: ListPostsFromReposOptions,
): Promise<ListPostsFromReposResult> {
  const results = await Promise.allSettled(
    repos.map((repo) =>
      listPosts(client, {
        repo,
        ...(limit === undefined ? {} : { limit }),
        ...(cursors?.[repo] === undefined ? {} : { cursor: cursors[repo] }),
        ...(context === undefined ? {} : { context }),
      }),
    ),
  );

  const posts: Post[] = [];
  const nextCursors: Record<string, string> = {};
  const errors: { repo: string; error: unknown }[] = [];

  results.forEach((result, index) => {
    const repo = repos[index]!;
    if (result.status === "rejected") {
      errors.push({ repo, error: result.reason });
      return;
    }
    posts.push(...result.value.posts);
    if (result.value.cursor !== undefined) {
      nextCursors[repo] = result.value.cursor;
    }
  });

  return {
    posts: sortChronological(posts),
    cursors: nextCursors,
    errors,
  };
}
