# atproto-posts

Authored text and image posts for AT Protocol apps. No likes, no comments, no reposts.

Backing primitive for noticeboards, announcement feeds and author channels in civic apps where moderation happens through authorship (verified roles) rather than through social interaction.

## Entry points

| Import                 | Runs                | Contains                                                                                                                                                           |
| ---------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `atproto-posts`        | anywhere            | Types, lexicon constant, `filterByAudience`, `sortChronological`, `parsePost`, `parsePostImage`, `parsePostUri`, `resolveBlobUrl`, `displayNameFor`, profile types |
| `atproto-posts/server` | server              | `listPosts`, `listPostsFromRepos`, `publishPost`, `deletePost`, `resolveProfile`, `resolveProfiles`                                                                |
| `atproto-posts/client` | browser, with React | `usePosts({ load })` — React hook with loading state                                                                                                               |

In the source these are `packages/posts/shared/`, `server/` and `client/`. Shared code must not import from `server/` or `client/`, and `server/` and `client/` must not import from each other. That keeps React out of the server and server-only code out of the browser.

## The record

Posts are one record each in the author's PDS repo, in the collection `POST_COLLECTION`:

```json
{
  "$type": "no.demokratiloftet.post.message",
  "text": "Kampstarten er flyttet til 10:30.",
  "context": "nm-volleyball-2027",
  "createdAt": "2027-01-15T07:45:00.000Z",
  "audience": ["trener", "spiller"]
}
```

A post with an image attaches a blob reference and alt text:

```json
{
  "$type": "no.demokratiloftet.post.message",
  "text": "Restitusjon handler om mer enn søvn — her er tre enkle grep.",
  "context": "nm-volleyball-2027-kunnskap",
  "image": {
    "blob": {
      "$type": "blob",
      "ref": { "$link": "bafkrei…" },
      "mimeType": "image/jpeg",
      "size": 184320
    },
    "alt": "Utøver som drikker vann etter trening."
  },
  "createdAt": "2027-01-16T19:12:00.000Z"
}
```

- `text` is the body. Always required.
- `context` scopes the post — an event, a group, whatever the app picks. Enables filtering so a single repo can hold posts for several contexts.
- `audience` controls what the app shows. Missing or empty means everyone. `audience` is not a privacy mechanism: records in a PDS repo are public.
- `image` is optional and single in v0.1. Multiple images may come later.

The collection name `no.demokratiloftet.post.message` is a placeholder until the project decides its Lexicon root. See `packages/posts/lexicons/` for the JSON schema.

## Publishing

```ts
import { publishPost } from "atproto-posts/server";

const { uri, cid } = await publishPost(client, session, {
  text: "Restitusjon starter før du dusjer…",
  context: "knowledge-base",
  audience: ["spiller", "trener"],
  image: {
    bytes: await file.arrayBuffer().then((b) => new Uint8Array(b)),
    mimeType: "image/jpeg",
    alt: "Frukt på et bord.",
  },
});
```

`client` is an `atproto-client` instance (or anything with the same shape — the `PublishPostClient` / `DeletePostClient` types are structural). `session` carries the author's DID and auth; the post is written to `session.did` — cross-repo writes are not supported because the PDS would reject them anyway.

`publishPost` uploads the blob (if an image is given), then writes the record via `com.atproto.repo.createRecord`. Pass an optional `rkey` to control idempotency (the PDS rejects duplicates; a repeated publish with the same `rkey` propagates the error for the caller to handle).

The `image` field also accepts a pre-uploaded `BlobRef` for apps that use a two-phase upload flow (preview before publish):

```ts
image: { blob, alt: "en illustrasjon" };  // blob is a BlobRef from a prior uploadBlob
```

When a `BlobRef` is given, `publishPost` skips the upload step and embeds the ref as-is.

To remove a post, `deletePost(client, session, { rkey })` calls `com.atproto.repo.deleteRecord` on the post collection. It always targets the post collection — a crafted `rkey` cannot reach records of another type. Deleting a missing record succeeds on the PDS side, so repeat calls are safe.

Two parse helpers in the root entry handle the HTTP-boundary validation apps used to write themselves:

- `parsePostImage(raw)` — turns an untrusted `{ blob, alt }` value into a validated image attachment. Returns `undefined` for missing, `"invalid"` for malformed, or the parsed value.
- `parsePostUri(raw)` — parses `at://<did>/<POST_COLLECTION>/<rkey>` into `{ did, rkey }`. Rejects URIs that target a different collection or use an unsupported DID method.

## Reading from many repos

A single feed often shows posts from several authors (coaches, dietitians, physiotherapists). `listPostsFromRepos` fetches each repo in parallel, merges the results and sorts them chronologically:

```ts
import { listPostsFromRepos } from "atproto-posts/server";

const { posts, cursors, errors } = await listPostsFromRepos(client, {
  repos: approvedRoleModels,
  context: "knowledge-base",
  cursors: previousCursors, // from the last call, keyed by repo
});
```

Each repo's PDS can fail independently — `listPostsFromRepos` reports failures in `errors` and still returns posts from the repos that succeeded. One missing author does not break the feed. The returned `cursors` map carries a page cursor only for repos that may have more records; pass it back to continue.

## Author display names

Posts carry only the author's DID. To show a human-readable name, resolve the profile record and fall back to a shortened DID when none exists:

```ts
import { resolveProfiles } from "atproto-posts/server";
import { displayNameFor } from "atproto-posts";

const { profiles } = await resolveProfiles(client, { repos: authorDids });

const name = displayNameFor(profiles[post.author], post.author);
// "Ingrid Lie"  — or "did:plc:abcd…mnop" when no profile exists.
```

`resolveProfile` and `resolveProfiles` read from `app.bsky.actor.profile/self` by default, so civic apps interoperate with Bluesky profiles out of the box. Override `collection` and `rkey` to read from a different profile shape. `RecordNotFound` is returned as `undefined` (profiles are optional per the lexicon) — other RPC errors propagate. In the batch version, failing repos land in `errors` while the rest return normally.

## Rendering images

Images are stored as PDS blobs. Build a URL the browser can render with `resolveBlobUrl`:

```ts
import { resolveBlobUrl } from "atproto-posts";

const src = post.value.image
  ? resolveBlobUrl({ pdsUrl, did: post.author, blob: post.value.image.blob })
  : undefined;
```

The returned URL points at `com.atproto.sync.getBlob` on the author's PDS. Allow that PDS origin in your Content-Security-Policy `img-src` before rendering. The helper returns `undefined` for malformed inputs (unparseable `pdsUrl`, non-DID author, empty CID), so consumers can fall back without a runtime throw.

## What's not here

- **No likes, reposts or reply records.** Posts are authored content, not conversations.
- **No moderation labels.** During the pilot, moderation happens via role-gated authorship — only verified role models write to the collection. Apps enforce this via `atproto-roles-client` (or an injected `hasRole` until that exists).
- **No feed generator.** Apps decide what to show. `listPosts` returns one page from one repo; `listPostsFromRepos` merges several, but neither implements algorithmic ranking.

## Related

- [atproto-info](../atproto-info/) — structured static facts (addresses, rules, schedule) with role-based visibility. Use `atproto-info` for facts and `atproto-posts` for authored updates.
- [atproto-client](../atproto-client/) — the AT Protocol RPC client that `listPosts` consumes. Any client exposing a `.rpc()` method with the `AtprotoRpc` shape works.
- [atproto-roles-client](../atproto-roles-client/) — the browser role check that `usePosts` consumers typically pair with. Not required by this package.
