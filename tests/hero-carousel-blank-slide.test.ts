// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import { readFileSync } from "node:fs";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";

const at = (p: string) => new URL(`../${p}`, import.meta.url);
const carousel = readFileSync(at("src/components/hero-carousel.tsx"), "utf8");
const hero = readFileSync(at("src/components/hero.tsx"), "utf8");

test("hero uses the meta backdrop before waiting on async resolution", () => {
  assert.match(hero, /meta\.background \?\? \(bgResolved \? meta\.poster : undefined\)/);
  assert.doesNotMatch(
    hero,
    /const bg = bgUrl \? upsizeTmdb\(bgUrl, fullQuality\) : bgResolved \? meta\.poster : undefined;/,
    "the old form left the slide pure black until resolution finished",
  );
});

test("the carousel can never point at a slide that does not exist", () => {
  assert.match(
    carousel,
    /const safeActive = slides\.length > 0 \? Math\.min\(Math\.max\(active, 0\), slides\.length - 1\) : 0;/,
  );
  for (const use of [
    /\$\{-safeActive \* 100\}% \+ \$\{offset - safeActive \* SLIDE_GAP_PX\}px/,
    /const isActive = i === safeActive;/,
    /const distance = Math\.abs\(i - safeActive\);/,
    /i === safeActive \? "w-12 bg-ink"/,
  ]) {
    assert.match(carousel, use);
  }
});
