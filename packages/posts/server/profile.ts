import {
  PROFILE_COLLECTION,
  PROFILE_RKEY,
  parseProfile,
  type Profile,
} from "../shared/profile.ts";

/**
 * The slice of an AT Protocol RPC client that `resolveProfile` needs.
 * Kept structural so this package has no runtime dependency on any
 * specific client.
 */
export type ResolveProfileClient = {
  rpc(
    nsid: "com.atproto.repo.getRecord",
    params: GetRecordParams,
  ): Promise<GetRecordResponse>;
};

export type GetRecordParams = {
  repo: string;
  collection: string;
  rkey: string;
};

export type GetRecordResponse = {
  uri: string;
  cid?: string;
  value: Record<string, unknown>;
};

export type ResolveProfileOptions = {
  /** DID or handle of the repository whose profile to read. */
  repo: string;
  /**
   * Collection the profile lives in. Defaults to `app.bsky.actor.profile`
   * so civic apps interoperate with Bluesky profiles out of the box.
   */
  collection?: string;
  /** Record key. Defaults to `self`. */
  rkey?: string;
};

/**
 * Reads the profile record for a single DID. Returns `undefined` when the
 * record does not exist (the PDS raises a `RecordNotFound`-style error),
 * so consumers can fall back without a try/catch dance around every call.
 *
 * Other RPC errors (network failure, auth, etc.) are propagated unchanged.
 */
export async function resolveProfile(
  client: ResolveProfileClient,
  options: ResolveProfileOptions,
): Promise<Profile | undefined> {
  try {
    const response = await client.rpc("com.atproto.repo.getRecord", {
      repo: options.repo,
      collection: options.collection ?? PROFILE_COLLECTION,
      rkey: options.rkey ?? PROFILE_RKEY,
    });
    const value = parseProfile(response.value);
    if (value === undefined) return undefined;
    return { uri: response.uri, value };
  } catch (error) {
    if (isRecordNotFound(error)) return undefined;
    throw error;
  }
}

export type ResolveProfilesOptions = {
  repos: readonly string[];
  collection?: string;
  rkey?: string;
};

export type ResolveProfilesResult = {
  /**
   * Resolved profiles keyed by repo identifier. Repos without a profile
   * record (RecordNotFound) are omitted rather than mapped to undefined.
   */
  profiles: Record<string, Profile>;
  /**
   * Repos whose read failed with something other than RecordNotFound.
   * The caller decides whether to show a warning or drop the repo.
   */
  errors: ReadonlyArray<{ repo: string; error: unknown }>;
};

/**
 * Reads profiles for several DIDs in parallel. A failing repo lands in
 * `errors`; the rest return normally. Mirrors the `listPostsFromRepos`
 * pattern — a single missing profile does not break the feed.
 */
export async function resolveProfiles(
  client: ResolveProfileClient,
  options: ResolveProfilesOptions,
): Promise<ResolveProfilesResult> {
  const results = await Promise.allSettled(
    options.repos.map((repo) =>
      resolveProfile(client, {
        repo,
        ...(options.collection === undefined
          ? {}
          : { collection: options.collection }),
        ...(options.rkey === undefined ? {} : { rkey: options.rkey }),
      }),
    ),
  );

  const profiles: Record<string, Profile> = {};
  const errors: { repo: string; error: unknown }[] = [];

  results.forEach((result, index) => {
    const repo = options.repos[index]!;
    if (result.status === "rejected") {
      errors.push({ repo, error: result.reason });
      return;
    }
    if (result.value !== undefined) {
      profiles[repo] = result.value;
    }
  });

  return { profiles, errors };
}

/**
 * Detects the family of errors a PDS raises when a record does not exist.
 * AT Protocol surfaces this as an XRPCError with name "RecordNotFound"
 * (or an equivalent error message). Different clients wrap it differently,
 * so we match on both name and message for safety.
 */
function isRecordNotFound(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const e = error as { name?: unknown; message?: unknown; error?: unknown };
  return (
    e.name === "RecordNotFound" ||
    e.error === "RecordNotFound" ||
    (typeof e.message === "string" && e.message.includes("RecordNotFound"))
  );
}
