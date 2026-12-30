import assert from "node:assert/strict";
import test from "node:test";
import { resumeDefaultSeason } from "../src/lib/episode-progress";

const SEASONS = [
  { seasonNumber: 1, episodeCount: 10 },
  { seasonNumber: 2, episodeCount: 10 },
  { seasonNumber: 3, episodeCount: 10 },
];

test("a show nobody has watched opens on its first season", () => {
  assert.equal(resumeDefaultSeason("tt0000001", SEASONS, new Set()), 1);
});

test("a partially watched season stays selected", () => {
  assert.equal(resumeDefaultSeason("tt0000001", SEASONS, new Set(["2:1"])), 2);
});

test("a finished season advances to the next one, for this show only", () => {
  const own = new Set(Array.from({ length: 10 }, (_, i) => `1:${i + 1}`));
  assert.equal(resumeDefaultSeason("tt0000001", SEASONS, own), 2);
});
