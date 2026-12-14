import { test } from "node:test";
import assert from "node:assert/strict";
import {
  displayNameFor,
  parseProfile,
  PROFILE_COLLECTION,
  PROFILE_RKEY,
  type Profile,
} from "../packages/posts/index.ts";
import {
  resolveProfile,
  resolveProfiles,
  type GetRecordResponse,
  type ResolveProfileClient,
} from "../packages/posts/server/index.ts";

type Call = { nsid: string; params: Record<string, unknown> };

function fakeClient(perRepo: Record<string, GetRecordResponse | Error>): {
  client: ResolveProfileClient;
  calls: Call[];
} {
  const calls: Call[] = [];
  const client: ResolveProfileClient = {
    rpc: (async (nsid: string, params: Record<string, unknown>) => {
      calls.push({ nsid, params });
      const result = perRepo[params.repo as string];
      if (result === undefined) {
        throw Object.assign(new Error("Not configured"), {
          name: "RecordNotFound",
        });
      }
      if (result instanceof Error) throw result;
      return result;
    }) as ResolveProfileClient["rpc"],
  };
  return { client, calls };
}

// --- parseProfile ---------------------------------------------------------

test("parseProfile picks up displayName, description and avatar", () => {
  const parsed = parseProfile({
    displayName: "Ingrid Lie",
    description: "Ernæringsfysiolog",
    avatar: {
      $type: "blob",
      ref: { $link: "bafkreiexample" },
      mimeType: "image/jpeg",
      size: 2048,
    },
  });
  assert.equal(parsed?.displayName, "Ingrid Lie");
  assert.equal(parsed?.description, "Ernæringsfysiolog");
  assert.equal(parsed?.avatar?.ref.$link, "bafkreiexample");
});

test("parseProfile drops empty displayName", () => {
  const parsed = parseProfile({ displayName: "", description: "en ting" });
  assert.equal(parsed?.displayName, undefined);
  assert.equal(parsed?.description, "en ting");
});

test("parseProfile drops empty description", () => {
  const parsed = parseProfile({ displayName: "Ingrid", description: "" });
  assert.equal(parsed?.displayName, "Ingrid");
  assert.equal(parsed?.description, undefined);
});

test("parseProfile drops invalid avatar but keeps the rest", () => {
  const parsed = parseProfile({
    displayName: "Ingrid",
    avatar: { bogus: true },
  });
  assert.equal(parsed?.avatar, undefined);
  assert.equal(parsed?.displayName, "Ingrid");
});

test("parseProfile returns an empty object for a record with no fields", () => {
  assert.deepEqual(parseProfile({}), {});
});

test("parseProfile rejects non-object values", () => {
  assert.equal(parseProfile(null), undefined);
  assert.equal(parseProfile("string"), undefined);
});

// --- resolveProfile -------------------------------------------------------

test("resolveProfile reads from app.bsky.actor.profile/self by default", async () => {
  const { client, calls } = fakeClient({
    "did:plc:ingrid": {
      uri: "at://did:plc:ingrid/app.bsky.actor.profile/self",
      value: { displayName: "Ingrid Lie" },
    },
  });

  const profile = await resolveProfile(client, { repo: "did:plc:ingrid" });

  assert.equal(profile?.value.displayName, "Ingrid Lie");
  assert.deepEqual(calls[0]?.params, {
    repo: "did:plc:ingrid",
    collection: PROFILE_COLLECTION,
    rkey: PROFILE_RKEY,
  });
});

test("resolveProfile forwards custom collection and rkey", async () => {
  const { client, calls } = fakeClient({
    "did:plc:ingrid": {
      uri: "at://did:plc:ingrid/no.demokratiloftet.profile/custom",
      value: { displayName: "Ingrid" },
    },
  });

  await resolveProfile(client, {
    repo: "did:plc:ingrid",
    collection: "no.demokratiloftet.profile",
    rkey: "custom",
  });

  assert.equal(calls[0]?.params.collection, "no.demokratiloftet.profile");
  assert.equal(calls[0]?.params.rkey, "custom");
});

test("resolveProfile returns undefined for RecordNotFound errors", async () => {
  const { client } = fakeClient({});
  const profile = await resolveProfile(client, { repo: "did:plc:missing" });
  assert.equal(profile, undefined);
});

test("resolveProfile detects RecordNotFound in the error message", async () => {
  const { client } = fakeClient({
    "did:plc:ingrid": new Error("RecordNotFound: no profile for this repo"),
  });
  const profile = await resolveProfile(client, { repo: "did:plc:ingrid" });
  assert.equal(profile, undefined);
});

test("resolveProfile propagates non-NotFound errors", async () => {
  const { client } = fakeClient({
    "did:plc:ingrid": new Error("PDS unreachable"),
  });
  await assert.rejects(
    () => resolveProfile(client, { repo: "did:plc:ingrid" }),
    /PDS unreachable/,
  );
});

// --- resolveProfiles ------------------------------------------------------

test("resolveProfiles returns one entry per repo with a profile", async () => {
  const { client } = fakeClient({
    "did:plc:ingrid": {
      uri: "at://did:plc:ingrid/app.bsky.actor.profile/self",
      value: { displayName: "Ingrid Lie" },
    },
    "did:plc:morten": {
      uri: "at://did:plc:morten/app.bsky.actor.profile/self",
      value: { displayName: "Morten Strand" },
    },
  });

  const { profiles, errors } = await resolveProfiles(client, {
    repos: ["did:plc:ingrid", "did:plc:morten"],
  });

  assert.equal(profiles["did:plc:ingrid"]?.value.displayName, "Ingrid Lie");
  assert.equal(profiles["did:plc:morten"]?.value.displayName, "Morten Strand");
  assert.equal(errors.length, 0);
});

test("resolveProfiles omits repos without a profile (not errors)", async () => {
  const { client } = fakeClient({
    "did:plc:ingrid": {
      uri: "at://did:plc:ingrid/app.bsky.actor.profile/self",
      value: { displayName: "Ingrid" },
    },
    // "did:plc:newbie" intentionally missing → RecordNotFound → omitted
  });

  const { profiles, errors } = await resolveProfiles(client, {
    repos: ["did:plc:ingrid", "did:plc:newbie"],
  });

  assert.deepEqual(Object.keys(profiles), ["did:plc:ingrid"]);
  assert.equal(errors.length, 0);
});

test("resolveProfiles collects non-NotFound errors separately", async () => {
  const { client } = fakeClient({
    "did:plc:ingrid": {
      uri: "at://did:plc:ingrid/app.bsky.actor.profile/self",
      value: { displayName: "Ingrid" },
    },
    "did:plc:broken": new Error("Internal server error"),
  });

  const { profiles, errors } = await resolveProfiles(client, {
    repos: ["did:plc:ingrid", "did:plc:broken"],
  });

  assert.equal(Object.keys(profiles).length, 1);
  assert.equal(errors.length, 1);
  assert.equal(errors[0]?.repo, "did:plc:broken");
});

// --- displayNameFor -------------------------------------------------------

test("displayNameFor uses the profile's displayName when present", () => {
  const profile: Profile = {
    uri: "at://x",
    value: { displayName: "Ingrid Lie" },
  };
  assert.equal(displayNameFor(profile, "did:plc:x"), "Ingrid Lie");
});

test("displayNameFor shortens the DID when no profile is given", () => {
  assert.equal(
    displayNameFor(undefined, "did:plc:abcdefghijklmnop"),
    "did:plc:abcd…mnop",
  );
});

test("displayNameFor returns the DID unchanged when it is already short", () => {
  assert.equal(displayNameFor(undefined, "did:plc:short"), "did:plc:short");
});

test("displayNameFor returns the input when it does not look like a DID", () => {
  assert.equal(
    displayNameFor(undefined, "alice.bsky.social"),
    "alice.bsky.social",
  );
});

test("displayNameFor falls back to the shortened DID when displayName is empty", () => {
  const profile: Profile = {
    uri: "at://x",
    value: { displayName: "" },
  };
  assert.equal(
    displayNameFor(profile, "did:plc:abcdefghijklmnop"),
    "did:plc:abcd…mnop",
  );
});
