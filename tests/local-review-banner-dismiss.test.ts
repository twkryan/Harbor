// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import { readFileSync } from "node:fs";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const tab = read("src/views/library/local-tab.tsx");
const types = read("src/lib/settings/types.ts");
const defaults = read("src/lib/settings/defaults.ts");
const load = read("src/lib/settings/load.ts");

test("the dismissal is a persisted setting, not component state", () => {
  assert.match(types, /localReviewDismissedCount: number;/);
  assert.match(defaults, /localReviewDismissedCount: 0,/);
  assert.match(load, /typeof parsed\.localReviewDismissedCount === "number"/);
});

test("the banner records the count it was dismissed at", () => {
  assert.match(tab, /update\(\{ localReviewDismissedCount: reviewCount \}\)/);
  assert.match(tab, /reviewCount > settings\.localReviewDismissedCount/);
});

test("Review and Dismiss are siblings, not buttons nested in a button", () => {
  // The banner was one big <button>; a dismiss inside it would be invalid markup.
  assert.match(tab, /: reviewShown \? \(\s*<div/, "the banner shell must be a div");
  assert.match(tab, /aria-label=\{t\("Dismiss"\)\}/);
});
