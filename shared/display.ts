import type { Profile } from "./profile.ts";

/**
 * Picks a human-readable name for a DID. Uses the profile's `displayName`
 * when present and non-empty; otherwise falls back to a shortened form of
 * the DID so a reader can see this is an unresolved identifier, not a real
 * name (e.g. `did:plc:abcd…wxyz`).
 *
 * Apps with a richer fallback (handle lookup, "Ukjent forfatter", etc.)
 * can skip this helper and build their own.
 */
export function displayNameFor(
  profile: Profile | undefined,
  did: string,
): string {
  const name = profile?.value.displayName;
  if (name !== undefined && name.length > 0) return name;
  return shortDid(did);
}

function shortDid(did: string): string {
  if (!did.startsWith("did:")) return did;
  const lastColon = did.lastIndexOf(":");
  const suffix = did.slice(lastColon + 1);
  if (suffix.length <= 10) return did;
  return `${did.slice(0, lastColon + 1)}${suffix.slice(0, 4)}…${suffix.slice(-4)}`;
}
