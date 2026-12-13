import { POST_COLLECTION } from "../shared/collection.ts";
import { parsePost, type Post } from "../shared/types.ts";

/**
 * The slice of an AT Protocol RPC client that `listPosts` needs. Any client
 * that exposes a `com.atproto.repo.listRecords` method with this shape works
 * — including `atproto-client`. Kept as a structural type so this package has
 * no runtime dependency on any specific client.
 */
export type AtprotoRpc = {
  rpc(
    nsid: "com.atproto.repo.listRecords",
    params: {
      repo: string;
      collection: string;
      limit?: number;
      cursor?: string;
    },
  ): Promise<ListRecordsResponse>;
};

export type ListRecordsResponse = {
  records: ReadonlyArray<{
    uri: string;
    cid: string;
    value: Record<string, unknown>;
  }>;
  cursor?: string;
};

export type ListPostsOptions = {
  /** DID or handle of the repository to read. */
  repo: string;
  /** PDS-side page size. The PDS caps this; 50 is a safe default. */
  limit?: number;
  /** Pagination cursor from a previous `listPosts` call. */
  cursor?: string;
  /**
   * Optional client-side filter: only posts whose `context` matches. The PDS
   * does not filter by lexicon fields, so this throws away records after the
   * fact. Returned `cursor` is still the PDS's — the caller may need more
   * pages to fill a target number of matches.
   */
  context?: string;
};

export type ListPostsResult = {
  posts: Post[];
  /** PDS pagination cursor. Present when there may be more records. */
  cursor?: string;
};

/**
 * Reads one page of posts from a single repository. Invalid or non-matching
 * records are dropped silently.
 *
 * The caller decides sorting — this returns posts in the order the PDS
 * returned them. Pair with `sortChronological` from the shared entry point.
 */
export async function listPosts(
  client: AtprotoRpc,
  { repo, limit = 50, cursor, context }: ListPostsOptions,
): Promise<ListPostsResult> {
  const page = await client.rpc("com.atproto.repo.listRecords", {
    repo,
    collection: POST_COLLECTION,
    limit,
    ...(cursor === undefined ? {} : { cursor }),
  });

  const posts = page.records.flatMap((record) => {
    const value = parsePost(record.value);
    if (value === undefined) return [];
    if (context !== undefined && value.context !== context) return [];
    return [{ uri: record.uri, author: repo, value }];
  });

  return {
    posts,
    ...(page.cursor === undefined ? {} : { cursor: page.cursor }),
  };
}
