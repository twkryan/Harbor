// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import { readFileSync } from "node:fs";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";

test("the panel builder claims each matched episode exactly once", () => {
  const src = readFileSync(
    new URL("../src/views/detail/anime-episodes/use-anime-tvdb-panel.ts", import.meta.url),
    "utf8",
  );
  assert.match(src, /const claimed = new Set<number>\(\);/);
  const matcher = readFileSync(
    new URL("../src/views/detail/anime-episodes/anime-slot-match.ts", import.meta.url),
    "utf8",
  );
  assert.match(src, /resolveAnimeSlotMatch\([\s\S]*?claimed,/);
  assert.match(matcher, /claimed\.has\(tvdbMatch\.id\)/);
  assert.match(matcher, /claimed\.has\(pairMatch\.id\)/);
  assert.match(matcher, /claimed\.has\(absMatch\.id\)/);
  assert.match(src, /if \(match\) claimed\.add\(match\.id\);/);
  const claimIdx = src.indexOf("if (match) claimed.add(match.id);");
  const pushIdx = src.indexOf("eps.push({");
  assert.ok(claimIdx > 0 && claimIdx < pushIdx, "a slot must be claimed before it is kept");
});
