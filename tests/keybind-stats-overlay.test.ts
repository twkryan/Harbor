import { readFileSync } from "node:fs";
import { evaluateModule, quietImports } from "./helpers/evaluate-module.ts";
import * as stats from "../src/lib/player/mpv-stats-format.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  validateInputConf,
  customScriptsMpvLines,
  customShadersMpvLines,
} from "../src/lib/player/mpv-tuning.ts";
import {
  parseString,
  pqEotf,
  formatCanvasResolution,
  tokenizeStatsLine,
} from "../src/lib/player/mpv-stats-format.ts";

test("parseString never returns [object Object]", () => {
  assert.equal(parseString({ current: "d3d11" }), "d3d11");
  assert.equal(parseString({ name: "d3d11va" }), "d3d11va");
  assert.equal(parseString({ other: "angle" }), "angle");
  assert.equal(parseString({}), "");
  assert.equal(parseString("[object Object]"), "");
  assert.equal(parseString({ current: "[object Object]" }), "");
});

test("pqEotf calculates accurate nits for ST 2084 HDR luminance", () => {
  // 59.42% PQ signal level should evaluate to ~230-231 cd/m² (matching Stranger Things screenshot)
  const nit59 = pqEotf(0.5942);
  assert.ok(Math.abs(nit59 - 230.95) < 0.5, `Expected ~230.95 cd/m², got ${nit59}`);

  // 25.82% PQ signal level should evaluate to ~5.78 cd/m²
  const nit25 = pqEotf(0.2582);
  assert.ok(Math.abs(nit25 - 5.78) < 0.2, `Expected ~5.78 cd/m², got ${nit25}`);
});

test("formatCanvasResolution generates aspect ratio name and crop rect", () => {
  const result = formatCanvasResolution({
    w: 1908,
    h: 1103,
    aspect: 1.73,
    "aspect-name": "Early 35mm Widescreen Ratio",
    "crop-x": -26,
    "crop-y": 0,
    "crop-w": 1961,
    "crop-h": 1103,
  });
  assert.equal(
    result,
    "1908 x 1103  1.73:1 (Early 35mm Widescreen Ratio)  [x: -26, y: 0, w: 1961, h: 1103]",
  );

  // Dynamic calculation from osd-dimensions matching user screenshot:
  const odResult = formatCanvasResolution(
    { pixelformat: "rgb10a2" },
    { w: 1920, h: 1113, ml: -29, mr: -29, mt: 0, mb: 0 },
  );
  assert.equal(
    odResult,
    "1920 x 1113  1.73:1 (Early 35mm Widescreen Ratio)  [x: -29, y: 0, w: 1978, h: 1113]",
  );
});

test("the overview uses filtered video parameters and reports peak only on HDR outputs", async () => {
  const file = "src/components/player/keybind-stats-overlay.tsx";
  const props: Record<string, unknown> = {
    "video-params": { pixelformat: "d3d11", colormatrix: "dolbyvision", gamma: "pq" },
    "video-out-params": { pixelformat: "p010", colormatrix: "bt.2020-ncl", gamma: "pq" },
    "display-peak": 300,
  };
  const { fetchPage1 } = evaluateModule(
    file,
    quietImports({
      "@tauri-apps/api/core": {
        invoke: async (_: string, { name }: { name: string }) => props[name] ?? null,
      },
      "@/lib/player/mpv-stats-format": stats,
    }),
    readFileSync(file, "utf8") + "\nexport { fetchPage1 };",
  );
  props["video-target-params"] = { gamma: "bt.1886" };
  const sdr = await fetchPage1();
  assert.match(sdr, /Format: p010/);
  assert.match(sdr, /Colormatrix: bt\.2020-ncl/);
  assert.doesNotMatch(sdr, /Dolby Vision:|HDR10: Display:/);
  props["video-target-params"] = { gamma: "pq" };
  assert.match(await fetchPage1(), /HDR10: Display: 0 \/ 300/);
});

test("tokenizeStatsLine correctly isolates parameter keys from values while preserving spacing", () => {
  // 1. Single key line
  const t1 = tokenizeStatsLine("File: 1080p.m3u8");
  assert.equal(t1.length, 2);
  assert.equal(t1[0].type, "key");
  assert.equal(t1[0].text, "File:");
  assert.equal(t1[1].text, " 1080p.m3u8");

  // 2. Multi-column keys on same line
  const t2 = tokenizeStatsLine("Colormatrix: bt.2020-ncl  Primaries: bt.2020  Transfer: pq");
  const keys2 = t2.filter((x) => x.type === "key").map((x) => x.text);
  assert.deepEqual(keys2, ["Colormatrix:", "Primaries:", "Transfer:"]);

  // 3. Nested HDR10 / PQ(Y) metadata keys
  const t3 = tokenizeStatsLine(
    "HDR10: Mastering display: 0.0001 / 1001 cd/m²  MaxCLL: 1177 cd/m²  MaxFALL: 246 cd/m²",
  );
  const keys3 = t3.filter((x) => x.type === "key").map((x) => x.text);
  assert.deepEqual(keys3, ["HDR10:", "Mastering display:", "MaxCLL:", "MaxFALL:"]);

  // 4. Indented lines (e.g. Page 5 track lines)
  const t4 = tokenizeStatsLine("  ID: 1  Demuxer ID: 1  FFmpeg Index: 0");
  assert.equal(t4[0].type, "val");
  assert.equal(t4[0].text, "  ");
  assert.equal(t4[1].type, "key");
  assert.equal(t4[1].text, "ID:");
});

test("Page 0 Internal Performance Info isolates perf-info passes and loaded scripts", () => {
  // Test tokenization of internal performance entries (e.g., "[1] lua/stats: 145 µs")
  const t1 = tokenizeStatsLine("  [1] lua/stats: 145 µs");
  assert.equal(t1[0].type, "val");
  assert.equal(t1[0].text, "  ");
  assert.equal(t1[1].type, "key");
  assert.equal(t1[1].text, "[1] lua/stats:");
  assert.equal(t1[2].type, "val");
  assert.equal(t1[2].text, " 145 µs");

  // Test tokenization of internal render passes
  const t2 = tokenizeStatsLine("  [2] vo/gpu-next/render: 8520 µs");
  assert.equal(t2[1].type, "key");
  assert.equal(t2[1].text, "[2] vo/gpu-next/render:");
});

test("validateInputConf accurately validates key bindings and skips invalid lines", () => {
  const conf = `
# Sample comment
SPACE cycle pause
RIGHT seek 5
LEFT seek -5
UP add volume 2 # inline comments supported

# Invalid lines:
justAKeyWithoutCommand
`;
  const result = validateInputConf(conf);
  assert.equal(result.valid, 4);
  assert.equal(result.skipped, 1);

  const empty = validateInputConf("");
  assert.equal(empty.valid, 0);
  assert.equal(empty.skipped, 0);
});

test("customScriptsMpvLines formats enabled scripts and ignores disabled ones", () => {
  const settings = {
    customMpvScripts: [
      { id: "1", name: "autoload", path: "C:\\scripts\\autoload.lua", enabled: true },
      { id: "2", name: "disabled_script", path: "C:\\scripts\\disabled.lua", enabled: false },
      { id: "3", name: "mpris", path: "/usr/share/scripts/mpris.js", enabled: true },
    ],
  } as any;

  const lines = customScriptsMpvLines(settings);
  assert.ok(lines.includes("load-scripts=yes"));
  assert.ok(lines.includes("load-script=C:/scripts/autoload.lua"));
  assert.ok(lines.includes("load-script=/usr/share/scripts/mpris.js"));
  assert.ok(!lines.includes("disabled.lua"));
});

test("enhanced validateInputConf checks key combinations and known mpv commands", () => {
  const conf = [
    "# Valid commands with various keys & modifiers",
    "Ctrl+Shift+s screenshot",
    "Alt+UP add volume 2",
    "Meta+q stop",
    "SPACE cycle pause",
    "[ multiply speed 0.9091",
    "] multiply speed 1.1",
    "Ctrl+v script-binding stats/display-stats-toggle",
    "RIGHT repeatable seek 5",
    "m cycle mute",
    "",
    "# Invalid command tokens or bad keys",
    "Ctrl+BADKEYNAME seek 5",
    "x not_a_real_mpv_command",
    "UP",
    "unknownCommandOnly",
  ].join("\n");

  const check = validateInputConf(conf);
  assert.equal(check.valid, 9);
  assert.equal(check.skipped, 4);
});

test("customShadersMpvLines formats enabled shaders into platform-separated chain", async () => {
  const { isWindowsDesktop } = await import("../src/lib/platform.ts");
  const sep = isWindowsDesktop() ? ";" : ":";
  const settings = {
    customGlslShaders: [
      { id: "s1", name: "FSRCNNX", path: "C:\\shaders\\fsrcnnx.glsl", enabled: true },
      { id: "s2", name: "disabled", path: "C:\\shaders\\disabled.glsl", enabled: false },
      { id: "s3", name: "Krig", path: "C:\\shaders\\krig.glsl", enabled: true },
    ],
  } as any;
  const lines = customShadersMpvLines(settings);
  assert.equal(lines, `glsl-shaders=C:/shaders/fsrcnnx.glsl${sep}C:/shaders/krig.glsl`);
});

test("fullShaderChain appends enabled custom shaders in both Smart picture and manual branches", async () => {
  const { fullShaderChain } = await import("../src/views/player/hooks/use-anime4k.ts");
  const settings = {
    customGlslShaders: [
      { id: "s1", name: "FSRCNNX", path: "C:\\shaders\\fsrcnnx.glsl", enabled: true },
      { id: "s2", name: "disabled", path: "C:\\shaders\\disabled.glsl", enabled: false },
    ],
    playerAnime4k: false,
    mpvShaders: [],
  } as any;
  const manualChain = fullShaderChain(settings, {} as any, "off", undefined, undefined, null);
  assert.ok(manualChain.includes("C:/shaders/fsrcnnx.glsl"));
  assert.ok(!manualChain.includes("C:/shaders/disabled.glsl"));

  const smartChain = fullShaderChain(settings, {} as any, "off", undefined, undefined, {
    chain: ["C:/smart/shader.glsl"],
    anime4k: null,
    props: {},
    label: "Smart",
    tier: "1080p",
  } as any);
  assert.ok(smartChain.includes("C:/smart/shader.glsl"));
  assert.ok(smartChain.includes("C:/shaders/fsrcnnx.glsl"));
  assert.ok(!smartChain.includes("C:/shaders/disabled.glsl"));
});

test("validateInputConf rejects run and accepts MBTN_LEFT_DBL, prefixes, vf, media keys, and non-Latin keys", () => {
  const res = validateInputConf(
    [
      "x run calc.exe",
      "MBTN_LEFT_DBL cycle fullscreen",
      "g no-osd vf toggle vflip",
      "PLAYPAUSE cycle pause",
      "ض show-text ok",
    ].join("\n"),
  );
  assert.equal(res.valid, 4);
  assert.equal(res.skipped, 1);
});

test("fullShaderChain production path appends enabled custom shaders", async () => {
  const { fullShaderChain } = await import("../src/views/player/hooks/use-anime4k.ts");
  const settings = {
    customGlslShaders: [
      { id: "s1", name: "FSRCNNX", path: "C:\\shaders\\fsrcnnx.glsl", enabled: true },
      { id: "s2", name: "disabled", path: "C:\\shaders\\disabled.glsl", enabled: false },
    ],
    playerAnime4k: false,
    mpvShaders: [],
  } as any;
  const chain = fullShaderChain(settings, {} as any, "off");
  assert.ok(chain.includes("C:/shaders/fsrcnnx.glsl"));
  assert.ok(!chain.includes("C:/shaders/disabled.glsl"));
});
