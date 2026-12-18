/**
 * Authenticated session a server-side helper uses to sign PDS requests.
 * Structurally identical to `atproto-client`'s `Session` type — pass the
 * same object through, no conversion needed.
 *
 * Provide either `accessJwt` (Bearer) or `fetchHandler` (OAuth-bound,
 * typically from atproto-identity's AuthService). When both are set the
 * `fetchHandler` wins; `accessJwt` is ignored.
 *
 * Kept as a local structural type so this package has no runtime dependency
 * on atproto-client.
 */
export type Session = {
  did: string;
  accessJwt?: string;
  fetchHandler?: (path: string, init?: RequestInit) => Promise<Response>;
};
