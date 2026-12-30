import "./_localstorage-stub.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  transferPrimaryNuvioProfile,
  getPinCacheKey,
  markNuvioProfileUnlocked,
  clearNuvioSessionUnlocks,
} from "../src/lib/nuvio/nuvio-profiles";
import { getPlaybackItemsKey } from "../src/lib/nuvio/nuvio-playback";
import {
  getDismissedNextUpStorageKey,
  getNuvioAddonsCacheKey,
  getPendingSyncKey,
  getWatchProgressKey,
  getWatchedItemsKey,
  remapPendingChangesProfileId,
} from "../src/lib/nuvio/nuvio-sync";

(globalThis as any).StorageEvent ??= class StorageEvent {};

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const editorView = read("../src/components/profile-picker/editor-view.tsx");

const nuvioSnapshotFetch = (
  custom?: (url: string, opts?: any) => Response | null,
): ((url: any, opts?: any) => Promise<Response>) => {
  // The account begins with the profiles that this PC knows.
  let { profiles } = JSON.parse(localStorage.getItem("harbor.nuvio.state.v1")!);
  return async (url: any, opts?: any) => {
    const u = String(url);
    const handled = custom?.(u, opts);
    if (handled) return handled;
    if (u.includes("sync_push_profiles"))
      profiles = JSON.parse(opts.body).p_profiles.map((sent: any, i: number) => ({
        ...profiles[i],
        ...sent,
      }));
    if (u.includes("sync_pull_profiles")) return Response.json(profiles);
    if (u.includes("verify_profile_pin")) return Response.json({ unlocked: true });
    if (u.includes("sync_pull_watched_items") || u.includes("sync_pull_watch_progress")) {
      return new Response("[]", { status: 200 });
    }
    if (u.includes("/rest/v1/watched_items?") || u.includes("/rest/v1/watch_progress?")) {
      return new Response("[]", {
        status: 200,
        headers: new Headers({ "Content-Range": "*/0" }),
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
};

test("profile caches isolate accounts, slots and data kinds", () => {
  const keys = new Set<string>();
  for (const keyFor of [
    getDismissedNextUpStorageKey,
    getNuvioAddonsCacheKey,
    getPendingSyncKey,
    getWatchProgressKey,
    getWatchedItemsKey,
    getPlaybackItemsKey,
    getPinCacheKey,
  ]) {
    for (const account of ["one", "two"]) {
      for (const slot of [1, 2]) {
        const key = keyFor(slot, account);
        assert.equal(keyFor(slot, account), key);
        assert.ok(!keys.has(key), `cache key reused by ${keyFor.name} for ${account}/${slot}`);
        keys.add(key);
      }
    }
  }
});

test("transferPrimaryNuvioProfile execution rejects if credentials unavailable", async () => {
  clearNuvioSessionUnlocks();
  localStorage.clear();

  const mockState = {
    session: { access_token: "token-123", user: { id: "acc-test" } },
    profiles: [
      { profile_index: 1, name: "Profile 1", pin_enabled: true },
      { profile_index: 2, name: "Profile 2", pin_enabled: false },
    ],
    activeProfileIndex: 1,
  };
  localStorage.setItem("harbor.account-provider", "nuvio");
  localStorage.setItem("harbor.nuvio.state.v1", JSON.stringify(mockState));
  markNuvioProfileUnlocked(1);
  markNuvioProfileUnlocked(2);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = nuvioSnapshotFetch();
  try {
    const ok = await transferPrimaryNuvioProfile(2);
    assert.equal(
      ok,
      false,
      "must return false when slot 1 has pin_enabled but no plaintext PIN available",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("transferPrimaryNuvioProfile execution rolls back caches on server-side PIN rejection", async () => {
  clearNuvioSessionUnlocks();
  localStorage.clear();

  const mockState = {
    session: { access_token: "token-123", user: { id: "acc-test" } },
    profiles: [
      { profile_index: 1, name: "Profile 1", pin_enabled: true },
      { profile_index: 2, name: "Profile 2", pin_enabled: false },
    ],
    activeProfileIndex: 1,
  };
  localStorage.setItem("harbor.account-provider", "nuvio");
  localStorage.setItem("harbor.nuvio.state.v1", JSON.stringify(mockState));
  markNuvioProfileUnlocked(1);
  markNuvioProfileUnlocked(2);

  const initialItems1 = JSON.stringify([{ _id: "item-1" }]);
  const initialItems2 = JSON.stringify([{ _id: "item-2" }]);
  localStorage.setItem("harbor.nuvio.playback_items.v2.acc-test.slot.1", initialItems1);
  localStorage.setItem("harbor.nuvio.playback_items.v2.acc-test.slot.2", initialItems2);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = nuvioSnapshotFetch((u) => {
    if (u.includes("set_profile_pin")) {
      // Backend rejects PIN
      return new Response(JSON.stringify({ unlocked: false, message: "PIN rejected by server" }), {
        status: 200,
      });
    }
    return null;
  });

  try {
    const ok = await transferPrimaryNuvioProfile(2, { sourcePin: "1234" });
    assert.equal(ok, false, "transfer must fail when set_profile_pin returns unlocked: false");

    // Verify rollback restored initial items
    assert.equal(
      localStorage.getItem("harbor.nuvio.playback_items.v2.acc-test.slot.1"),
      initialItems1,
      "slot 1 playback items must be restored after rollback",
    );
    assert.equal(
      localStorage.getItem("harbor.nuvio.playback_items.v2.acc-test.slot.2"),
      initialItems2,
      "slot 2 playback items must be restored after rollback",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a PIN the cloud refuses leaves each history with its own profile", async () => {
  clearNuvioSessionUnlocks();
  localStorage.clear();
  localStorage.setItem("harbor.account-provider", "nuvio");
  const profiles = [
    { profile_index: 1, name: "Profile 1", pin_enabled: true },
    { profile_index: 2, name: "Profile 2", pin_enabled: false },
  ];
  const session = { access_token: "token-123", user: { id: "acc-test" } };
  const state = { session, profiles, activeProfileIndex: 1 };
  localStorage.setItem("harbor.nuvio.state.v1", JSON.stringify(state));
  markNuvioProfileUnlocked(1);

  const cloud: Record<number, string[]> = { 1: ["tt1"], 2: ["tt2"] };
  const film = (content_id: string) => ({ content_id, content_type: "movie", watched_at: 1 });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = nuvioSnapshotFetch((url, opts) => {
    if (url.includes("set_profile_pin")) return Response.json({ unlocked: false });
    const sent = typeof opts?.body === "string" ? JSON.parse(opts.body) : {};
    const table = /watched_items\?profile_id=eq\.(\d)/.exec(url);
    const place = Number(table?.[1] ?? sent.p_profile_id);
    if (url.includes("sync_push_watched_items")) {
      const pushed = sent.p_items.map((row: { content_id: string }) => row.content_id);
      cloud[place] = [...new Set([...cloud[place], ...pushed])];
    } else if (url.includes("sync_delete_watched_items")) {
      const gone = sent.p_keys.map((row: { content_id: string }) => row.content_id);
      cloud[place] = cloud[place].filter((id) => !gone.includes(id));
    } else if (table || url.includes("sync_pull_watched_items")) {
      const headers = { "Content-Range": `*/${cloud[place].length}` };
      return Response.json(cloud[place].map(film), { headers });
    }
    return null;
  });
  try {
    assert.equal(await transferPrimaryNuvioProfile(2, { sourcePin: "1234" }), false);
    assert.deepEqual(cloud, { 1: ["tt1"], 2: ["tt2"] });
    for (const place of [1, 2]) {
      const held = localStorage.getItem(`harbor.nuvio.watched_items.acc-test.slot.${place}`);
      assert.match(held ?? "", new RegExp(`"tt${place}"`));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("transferPrimaryNuvioProfile execution swaps account-scoped and legacy caches successfully", async () => {
  clearNuvioSessionUnlocks();
  localStorage.clear();

  const mockState = {
    session: { access_token: "token-123", user: { id: "acc-test" } },
    profiles: [
      { profile_index: 1, name: "Profile 1", pin_enabled: false },
      { profile_index: 2, name: "Profile 2", pin_enabled: false },
      { profile_index: 3, name: "Profile 3", pin_enabled: false },
    ],
    activeProfileIndex: 1,
  };
  localStorage.setItem("harbor.account-provider", "nuvio");
  localStorage.setItem("harbor.nuvio.state.v1", JSON.stringify(mockState));

  const items1 = JSON.stringify([{ _id: "slot1-cw" }]);
  const items2 = JSON.stringify([{ _id: "slot2-cw" }]);
  localStorage.setItem("harbor.nuvio.playback_items.v2.acc-test.slot.1", items1);
  localStorage.setItem("harbor.nuvio.playback_items.v2.acc-test.slot.2", items2);

  const legacy1 = JSON.stringify([{ _id: "legacy1" }]);
  const legacy2 = JSON.stringify([{ _id: "legacy2" }]);
  localStorage.setItem("harbor.nuvio.playback_items.slot.1", legacy1);
  localStorage.setItem("harbor.nuvio.playback_items.slot.2", legacy2);

  localStorage.setItem("harbor.search.recent.nuvio-2", '["heat"]');

  const originalFetch = globalThis.fetch;
  globalThis.fetch = nuvioSnapshotFetch();

  try {
    const ok = await transferPrimaryNuvioProfile(2);
    assert.equal(ok, true, "transfer must succeed when all cloud operations succeed");
    const saved = JSON.parse(localStorage.getItem("harbor.nuvio.state.v1")!);
    assert.deepEqual(
      saved.profiles.map((profile: { profile_index: number; name: string }) => [
        profile.profile_index,
        profile.name,
      ]),
      [
        [1, "Profile 2"],
        [2, "Profile 1"],
        [3, "Profile 3"],
      ],
    );
    assert.equal(localStorage.getItem("harbor.search.recent.nuvio-1"), '["heat"]');
    assert.equal(localStorage.getItem("harbor.search.recent.nuvio-2"), null);

    // Verify account-scoped playback items were swapped
    assert.equal(
      localStorage.getItem("harbor.nuvio.playback_items.v2.acc-test.slot.1"),
      items2,
      "slot 1 must now hold slot 2 items",
    );
    assert.equal(
      localStorage.getItem("harbor.nuvio.playback_items.v2.acc-test.slot.2"),
      items1,
      "slot 2 must now hold slot 1 items",
    );

    // Verify legacy playback items were swapped
    assert.equal(
      localStorage.getItem("harbor.nuvio.playback_items.slot.1"),
      legacy2,
      "legacy slot 1 must now hold legacy slot 2 items",
    );
    assert.equal(
      localStorage.getItem("harbor.nuvio.playback_items.slot.2"),
      legacy1,
      "legacy slot 2 must now hold legacy slot 1 items",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("multi-account isolation: transferring Account A leaves Account B caches completely untouched", async () => {
  clearNuvioSessionUnlocks();
  localStorage.clear();

  // Active session is Account A
  const mockState = {
    session: { access_token: "token-123", user: { id: "aaaaaaaa-1111-4111-8111-111111111111" } },
    profiles: [
      { profile_index: 1, name: "Profile 1", pin_enabled: false },
      { profile_index: 2, name: "Profile 2", pin_enabled: false },
    ],
    activeProfileIndex: 1,
  };
  localStorage.setItem("harbor.account-provider", "nuvio");
  localStorage.setItem("harbor.nuvio.state.v1", JSON.stringify(mockState));

  // Account A data
  localStorage.setItem(
    "harbor.nuvio.playback_items.v2.aaaaaaaa-1111-4111-8111-111111111111.slot.1",
    JSON.stringify([{ _id: "item-A1" }]),
  );
  localStorage.setItem(
    "harbor.nuvio.playback_items.v2.aaaaaaaa-1111-4111-8111-111111111111.slot.2",
    JSON.stringify([{ _id: "item-A2" }]),
  );

  // Account B data (must never be touched or swapped!)
  const accountB1 = JSON.stringify([{ _id: "item-B1-untouched" }]);
  const accountB2 = JSON.stringify([{ _id: "item-B2-untouched" }]);
  localStorage.setItem(
    "harbor.nuvio.playback_items.v2.bbbbbbbb-2222-4222-8222-222222222222.slot.1",
    accountB1,
  );
  localStorage.setItem(
    "harbor.nuvio.playback_items.v2.bbbbbbbb-2222-4222-8222-222222222222.slot.2",
    accountB2,
  );

  const originalFetch = globalThis.fetch;
  globalThis.fetch = nuvioSnapshotFetch();

  try {
    const ok = await transferPrimaryNuvioProfile(2);
    assert.equal(ok, true, "transfer for Account A must succeed");

    // Account A was swapped
    assert.equal(
      localStorage.getItem(
        "harbor.nuvio.playback_items.v2.aaaaaaaa-1111-4111-8111-111111111111.slot.1",
      ),
      JSON.stringify([{ _id: "item-A2" }]),
    );

    // Account B remains strictly UNCHANGED
    assert.equal(
      localStorage.getItem(
        "harbor.nuvio.playback_items.v2.bbbbbbbb-2222-4222-8222-222222222222.slot.1",
      ),
      accountB1,
      "Account B slot 1 data must not be touched by Account A transfer",
    );
    assert.equal(
      localStorage.getItem(
        "harbor.nuvio.playback_items.v2.bbbbbbbb-2222-4222-8222-222222222222.slot.2",
      ),
      accountB2,
      "Account B slot 2 data must not be touched by Account A transfer",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("moving a slot preserves pending coordinates, playback progress and deletions", () => {
  const progress = {
    token: "p",
    kind: "progress",
    deleted: false,
    row: {
      content_id: "tt123",
      profile_id: 1,
      season: 1,
      episode: 2,
      progress_key: "tt123_s1e2",
      progress_seconds: 15,
      duration_seconds: 60,
    },
  };
  const watched = {
    token: "w",
    kind: "watched",
    deleted: true,
    deletedAt: 123,
    row: { content_id: "tt456", profile_id: 1 },
  };
  const pending = { 'progress:["tt123",1,2]': progress, 'watched:["tt456",null,null]': watched };
  const remapped = remapPendingChangesProfileId(JSON.stringify(pending), 2);
  assert.ok(remapped);
  progress.row.profile_id = 2;
  watched.row.profile_id = 2;
  assert.deepEqual(JSON.parse(remapped), pending);
});

test("legacy pending mutation arrays also move to the new slot", () => {
  const pending = {
    mutations: [
      {
        id: "m-1",
        table: "watch_progress",
        op: "upsert",
        row: {
          content_id: "tt123",
          profile_id: 1,
          season: 1,
          episode: 1,
        },
      },
      {
        id: "m-2",
        table: "watched_items",
        op: "insert",
        row: {
          content_id: "tt456",
          profile_id: 1,
        },
      },
    ],
  };

  const remappedJson = remapPendingChangesProfileId(JSON.stringify(pending), 2);
  const remapped = JSON.parse(remappedJson);

  assert.equal(remapped.mutations[0].row.profile_id, 2, "mutation 1 profile_id must be 2");
  assert.equal(remapped.mutations[1].row.profile_id, 2, "mutation 2 profile_id must be 2");
});

test("transfer aborts before mutating state when a cloud snapshot is incomplete", async () => {
  clearNuvioSessionUnlocks();
  localStorage.clear();

  const mockState = {
    session: { access_token: "token-123", user: { id: "acc-test" } },
    profiles: [
      { profile_index: 1, name: "Profile 1", pin_enabled: false },
      { profile_index: 2, name: "Profile 2", pin_enabled: false },
    ],
    activeProfileIndex: 1,
  };
  localStorage.setItem("harbor.account-provider", "nuvio");
  localStorage.setItem("harbor.nuvio.state.v1", JSON.stringify(mockState));

  const items1 = JSON.stringify([{ _id: "slot1-cw" }]);
  const items2 = JSON.stringify([{ _id: "slot2-cw" }]);
  localStorage.setItem("harbor.nuvio.playback_items.v2.acc-test.slot.1", items1);
  localStorage.setItem("harbor.nuvio.playback_items.v2.acc-test.slot.2", items2);

  let profilePushes = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = nuvioSnapshotFetch((u) => {
    if (u.includes("sync_push_profiles")) profilePushes++;
    if (u.includes("sync_pull_watch_progress") || u.includes("/rest/v1/watch_progress?")) {
      return new Response("snapshot unavailable", { status: 500 });
    }
    return null;
  });

  try {
    const ok = await transferPrimaryNuvioProfile(2);
    assert.equal(ok, false, "transfer must abort when a snapshot cannot be read completely");
    assert.equal(profilePushes, 0, "must not mutate cloud profiles before a complete snapshot");
    assert.equal(
      localStorage.getItem("harbor.nuvio.playback_items.v2.acc-test.slot.1"),
      items1,
      "slot 1 cache must remain untouched after an aborted transfer",
    );
    assert.equal(
      localStorage.getItem("harbor.nuvio.playback_items.v2.acc-test.slot.2"),
      items2,
      "slot 2 cache must remain untouched after an aborted transfer",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("transfer verifies a supplied target PIN without a prior session unlock", async () => {
  clearNuvioSessionUnlocks();
  localStorage.clear();

  const mockState = {
    session: { access_token: "token-123", user: { id: "acc-test" } },
    profiles: [
      { profile_index: 1, name: "Profile 1", pin_enabled: false },
      { profile_index: 2, name: "Profile 2", pin_enabled: true },
    ],
    activeProfileIndex: 1,
  };
  localStorage.setItem("harbor.account-provider", "nuvio");
  localStorage.setItem("harbor.nuvio.state.v1", JSON.stringify(mockState));

  const items1 = JSON.stringify([{ _id: "slot1-cw" }]);
  const items2 = JSON.stringify([{ _id: "slot2-cw" }]);
  localStorage.setItem("harbor.nuvio.playback_items.v2.acc-test.slot.1", items1);
  localStorage.setItem("harbor.nuvio.playback_items.v2.acc-test.slot.2", items2);

  let verifyCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = nuvioSnapshotFetch((u) => {
    if (u.includes("verify_profile_pin")) {
      verifyCalls++;
      return new Response(JSON.stringify({ unlocked: true }), { status: 200 });
    }
    if (u.includes("set_profile_pin") || u.includes("clear_profile_pin")) {
      return new Response(JSON.stringify({ unlocked: true }), { status: 200 });
    }
    return null;
  });

  try {
    const ok = await transferPrimaryNuvioProfile(2, { targetPin: "4321" });
    assert.equal(ok, true, "a supplied target PIN must unlock the transfer path");
    assert.equal(verifyCalls, 1, "the supplied target PIN must be verified with the server");
    assert.equal(
      localStorage.getItem("harbor.nuvio.playback_items.v2.acc-test.slot.1"),
      items2,
      "slot 1 must receive slot 2 items after a PIN-verified transfer",
    );
    assert.equal(
      localStorage.getItem("harbor.nuvio.playback_items.v2.acc-test.slot.2"),
      items1,
      "slot 2 must receive slot 1 items after a PIN-verified transfer",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("editor-view surfaces transfer failures without closing editor dialog", () => {
  assert.match(
    editorView,
    /const \[transferError,\s*setTransferError\] = useState<string \| null>\(null\);/,
    "editor-view must manage transferError state",
  );
  assert.match(
    editorView,
    /const ok = await transferPrimaryNuvioProfile\(targetSlot, \{/,
    "editor-view must capture boolean return from transferPrimaryNuvioProfile",
  );
  assert.match(
    editorView,
    /if \(!ok\) \{\s*setTransferError\([\s\S]*?\);\s*setTransferBusy\(false\);\s*return;\s*\}/,
    "editor-view must set transferError and return early without closing dialog on failure",
  );
  assert.match(
    editorView,
    /\{transferError && \(\s*<p className="[^"]*text-red-400"[^>]*>\{transferError\}<\/p>\s*\)\}/,
    "editor-view must render transferError in red",
  );
});
