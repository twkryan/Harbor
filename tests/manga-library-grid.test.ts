// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import { readFileSync } from "node:fs";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { evaluateModule } from "./helpers/evaluate-module.ts";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const library = read("src/views/manga/manga-library.tsx");
const manga = read("src/views/manga.tsx");

test("poster buttons show a ring by default and allow the grid to opt out", () => {
  const { MemoPosterButton } = evaluateModule("src/views/manga/manga-poster-row.tsx", {
    "@/components/poster": {
      Poster: ({ className }: { className: string }) => createElement("div", { className }),
    },
    "@/components/row": {},
    "@/lib/use-manga-context": { useMangaContext: () => ({}) },
  });
  const props = {
    m: { id: "m1", title: "Fixture" },
    onOpen: () => {},
    award: false,
    releasePosters: true,
  };
  assert.match(renderToStaticMarkup(createElement(MemoPosterButton, props)), /harbor-card-ring/);
  assert.doesNotMatch(
    renderToStaticMarkup(createElement(MemoPosterButton, { ...props, ring: false })),
    /harbor-card-ring/,
  );
});

test("manga library anchors favorites and lists sections", () => {
  assert.match(library, /id="manga-favorites"/, "favorites section anchor missing");
  assert.match(library, /id="manga-lists"/, "lists section anchor missing");
});

test("manga library renders the poster grid with swap animation and jump highlight", () => {
  assert.match(library, /FavCell/, "lightweight grid cell missing");
  assert.match(library, /VirtualGrid/, "favorites grid must be virtualized");
  assert.match(library, /animate-media-swap/, "tray swap animation missing");
  assert.match(library, /hset-jumped/, "jump highlight missing");
  assert.match(library, /scrollRef/, "scroll ref wiring missing");
});

test("manga view wires the library scroll ref into the screen", () => {
  assert.match(manga, /libraryScrollRef/, "library scroll ref missing");
  assert.match(manga, /scrollRef=\{libraryScrollRef\}/, "scrollRef must be passed to MangaLibrary");
});

test("proxied covers request server-side thumbnails", () => {
  const proxy = read("src/lib/remote-image-proxy.ts");
  assert.match(proxy, /thumbWidthPx/, "proxy must request thumb_width_px");
  assert.match(proxy, /forceProxy/, "proxy must support forced thumbnailing");
  assert.match(proxy, /posterQuality/, "proxy must respect the poster quality setting");
  assert.match(proxy, /clearThumbCache/, "proxy must expose thumbnail cache clearing");
});

test("thumbnail disk cache persists resizes with age and size caps", () => {
  const disk = read("src-tauri/src/thumb_cache.rs");
  assert.match(disk, /MAX_AGE/, "disk cache must bound entry age");
  assert.match(disk, /MAX_BYTES/, "disk cache must bound total size");
  assert.match(disk, /clear_thumb_dir/, "disk cache must support clearing");
  assert.match(disk, /thumb_cache_size/, "disk cache must report usage");
  const lib = read("src-tauri/src/lib.rs");
  assert.match(lib, /clear_thumb_cache/, "clear command must be registered");
  assert.match(lib, /thumb_cache_size/, "size command must be registered");
  const panel = read("src/views/settings/storage-panel.tsx");
  assert.match(panel, /Poster thumbnails/, "caches tab must offer poster thumbnail clearing");
  assert.match(panel, /getThumbCacheSize/, "caches tab must read thumbnail usage");
});
