import { POST_COLLECTION } from "../shared/collection.ts";
import type { Session } from "./session.ts";

/**
 * The slice of an AT Protocol client that `deletePost` needs — matches
 * `atproto-client`'s shape. Pass an `AtprotoClient` instance directly; no
 * adapter needed. Kept structural so there is no runtime dependency on
 * atproto-client and custom test doubles stay trivial.
 */
export type DeletePostClient = {
  rpc(
    method: "com.atproto.repo.deleteRecord",
    data: Record<string, unknown>,
    session: Session,
  ): Promise<unknown>;
};

export type DeletePostOptions = {
  /** Record key of the post to delete. Must be non-empty. */
  rkey: string;
};

/**
 * Deletes a post from the authenticated user's PDS repo. Always writes to
 * the post collection — a crafted `rkey` cannot reach records of another
 * type. The post is always deleted from the user's own repo
 * (`session.did`); cross-repo deletes are rejected by the PDS anyway.
 *
 * Deletion of an already-missing record is a success on the PDS side, so
 * this is safe to call again.
 *
 * @throws any error the RPC client throws — network failures and auth
 *   errors propagate unchanged.
 */
export async function deletePost(
  client: DeletePostClient,
  session: Session,
  options: DeletePostOptions,
): Promise<void> {
  if (options.rkey.length === 0) throw new Error("Post rkey cannot be empty.");
  await client.rpc(
    "com.atproto.repo.deleteRecord",
    {
      repo: session.did,
      collection: POST_COLLECTION,
      rkey: options.rkey,
    },
    session,
  );
}
