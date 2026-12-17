import { POST_COLLECTION } from "../shared/collection.ts";

/**
 * The slice of an AT Protocol RPC client that `deletePost` needs. Any client
 * that exposes `com.atproto.repo.deleteRecord` with this shape works — kept
 * structural so this package has no runtime dependency on any specific client.
 *
 * The client is expected to add the author's authentication (DPoP, session)
 * itself; `deletePost` does not sign or manage sessions.
 */
export type DeletePostClient = {
  rpc(
    nsid: "com.atproto.repo.deleteRecord",
    params: DeleteRecordParams,
  ): Promise<unknown>;
};

export type DeleteRecordParams = {
  repo: string;
  collection: string;
  rkey: string;
};

export type DeletePostOptions = {
  /** DID or handle of the repository the post is deleted from (the author). */
  repo: string;
  /** Record key of the post to delete. Must be non-empty. */
  rkey: string;
};

/**
 * Deletes a post from the author's PDS repo. Always writes to the
 * post collection — a crafted `rkey` cannot be used to delete records in
 * another collection.
 *
 * Deletion of an already-missing record is a success on the PDS side, so this
 * is safe to call again. The caller's client is responsible for authentication
 * and (if applicable) authorization; `deletePost` does not manage sessions.
 *
 * @throws any error the RPC client throws — network failures and auth errors
 *   are propagated unchanged.
 */
export async function deletePost(
  client: DeletePostClient,
  options: DeletePostOptions,
): Promise<void> {
  if (options.rkey.length === 0) throw new Error("Post rkey cannot be empty.");
  await client.rpc("com.atproto.repo.deleteRecord", {
    repo: options.repo,
    collection: POST_COLLECTION,
    rkey: options.rkey,
  });
}
