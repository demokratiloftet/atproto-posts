# atproto-posts

Instructions for AI agents and human contributors working in this repository.

## Scope

- Own the posts primitive here: lexicon, type guards, read helpers, React hook.
- Posts are authored text (and optionally an image) with no social interactions — no likes, reposts or reply records live in this package.
- Keep app UI, routing and copy out. If you catch yourself writing volleyball, school or church logic, stop and move it to the consuming app.
- Static facts belong in [atproto-info](../atproto-info/), not here. If it is not _authored at a point in time_, it is not a post.

## Git and release

- Use the configured user Git identity. No co-author trailers, no push unless requested.
- Do not amend commits on `main`. Create new commits.
- Never force-push. Never skip hooks.
- Release only when requested; cut a release tag only after README checks pass.

## Code style

- TypeScript, strict mode.
- ES modules (`"type": "module"` in package.json).
- Prettier for format (`pnpm run format:check` in CI).
- Minimal API surface — expose only what consumers need.
- No `any` without a comment explaining why.
- Shared code must not import from `server/` or `client/`. `server/` and `client/` must not import from each other.

## Testing

- Unit tests with `node --test` (no external test framework).
- Synthetic fixtures only. No real credentials or personal data.
- Integration tests against [atproto-sandbox](../atproto-sandbox/) if sandbox behavior is required.

## Security

- Never commit secrets, credentials, private keys or personal data.
- Environment files, signing keys and databases stay out of Git.
- CI runs `.github/scripts/scan-secrets.sh` on every push — scans full Git history.
- Report suspected vulnerabilities per [SECURITY.md](SECURITY.md).

## What belongs elsewhere

- Login / sessions → `atproto-identity`
- PDS transport → `atproto-client`
- Signed statements (claims about accounts) → `atproto-attestations`
- Role checks (`hasRole`) → `atproto-roles-client`
- Group policies → `atproto-groups`
- App UX → the consuming app
- Deployment → `server-infrastructure`

## When in doubt

- Minimal change. One concern per PR.
- Ship small. A v0.1 that works beats a v1.0 that doesn't exist.
- If you catch yourself writing app-specific code, stop and move it.
