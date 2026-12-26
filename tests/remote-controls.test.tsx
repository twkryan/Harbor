import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import * as React from "react";
import { renderElement, act } from "./helpers/picker-dom.tsx";
import { injectHostNav } from "../src/lib/remote/inject-host-nav.ts";
import { tvFocus, tvHover } from "../src/lib/keyboard-navigation.ts";
import { TouchpadSurface } from "../src/views/mobile/touchpad-surface.tsx";
import type { RemotePlaybackBinding } from "../src/lib/remote/session.ts";

// Isolate the mobile socket, sheets and library integrations from the real controls.
const hook = registerHooks({
  load(url, context, next) {
    if (url.endsWith("/components/harbor-loader.tsx"))
      return { format: "module", shortCircuit: true, source: "export const HarborLoader=()=>null" };
    if (url.endsWith("/player/cast-icon.tsx"))
      return { format: "module", shortCircuit: true, source: "export const CastIcon=()=>null" };
    const stubs: Record<string, string> = {
      "mobile-remote":
        "export const commands=[]; export const useMobileRemote=()=>({connected:true,snapshot:{playing:true,idle:false,target:{label:'test'}},sendCommand:cmd=>commands.push(cmd)})",
      "mobile-services": "export const MobileServices=()=>null",
      "renderer-sheet": "export const RendererSheet=()=>null",
      "remote-extras":
        "export const KeyboardOverlay=()=>null, SpeedSleepSheet=()=>null, SHEET_EXIT_CSS=''",
      "voice-search": "export const VoiceSearch=()=>null, getSpeechRecognition=()=>null",
    };
    for (const [name, source] of Object.entries(stubs)) {
      if (url.endsWith("/mobile/" + name + ".tsx"))
        return { format: "module", shortCircuit: true, source };
    }
    if (url.endsWith("/remote/music-session.ts"))
      return {
        format: "module",
        shortCircuit: true,
        source: "export const buildRemoteMusicState=()=>null, dispatchMusicCommand=()=>{}",
      };
    if (url.endsWith("/remote/library-commands.ts"))
      return {
        format: "module",
        shortCircuit: true,
        source: "export function runLibraryAction(){}",
      };
    return next(url, context);
  },
});
const { registerRemotePlayback, dispatchRemoteCommand } =
  await import("../src/lib/remote/session.ts");
const { DpadRemote } = await import("../src/views/mobile/dpad-remote.tsx");
const { commands } = (await import("../src/views/mobile/mobile-remote.tsx")) as unknown as {
  commands: Parameters<typeof dispatchRemoteCommand>[0][];
};
const { RemoteApp } = await import("../src/views/remote-app.tsx");
const { controlRemote, releaseRemote } = await import("../src/lib/devices/remote-host.ts");
hook.deregister();

Object.assign(globalThis, {
  HTMLInputElement: window.HTMLInputElement,
  HTMLTextAreaElement: window.HTMLTextAreaElement,
});
test("phone down shows focus and stops at the last visible row with TV keys off", () => {
  const rows = [0, 1, 2].map((i) => {
    const el = document.createElement("button");
    document.body.append(el);
    const rect = new window.DOMRect(20, 30 + i * 60, 90, 40);
    el.getBoundingClientRect = () => rect;
    el.getClientRects = () => [rect] as unknown as DOMRectList;
    el.scrollIntoView = () => {};
    return el;
  });
  try {
    rows[1].hidden = true;
    tvFocus(rows[0]);
    assert.equal(rows[0].hasAttribute("data-tv-focused"), false);
    injectHostNav("down");
    assert.equal(document.activeElement, rows[2]);
    assert.equal(rows[2].getAttribute("data-tv-focused"), "true");
    const clicks: number[] = [];
    rows.forEach(
      (row, i) =>
        (row.onclick = () => {
          clicks.push(i);
        }),
    );
    tvHover(rows[0]);
    injectHostNav("select");
    assert.deepEqual(clicks, [2]);
    injectHostNav("down");
    assert.equal(document.activeElement, rows[2]);
  } finally {
    rows.forEach((el) => el.remove());
  }
});

test("touchpad tracks the release position, cancellation and immediate taps", async () => {
  const gestures: unknown[] = [];
  const ui = await renderElement(
    <TouchpadSurface onPointerCommand={(cmd) => gestures.push(cmd)} />,
  );
  try {
    const pad = document.querySelector<HTMLElement>('[role="application"]')!;
    pad.setPointerCapture = () => {
      throw new Error("implicit capture only");
    };

    const send = (type: string, x = 0, y = 0, id = 1) =>
      act(() =>
        pad.dispatchEvent(
          Object.assign(new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y }), {
            pointerId: id,
          }),
        ),
      );
    await send("pointerdown");
    await send("pointercancel");
    assert.deepEqual(gestures, []);
    await send("pointerdown");
    await send("pointerup", 3, 26);
    await send("pointerdown");
    await send("pointerup", 2, 1);
    assert.deepEqual(gestures.splice(0), [
      { action: "pointer", phase: "move", dx: 3, dy: 26 },
      { action: "pointer", phase: "tap" },
    ]);
    await send("pointerdown");
    await send("pointermove", 0, -50, 2);
    await send("lostpointercapture");
    await send("pointerup", 0, -50);
    await send("pointerdown");
    await send("pointermove", 67, 4);
    await send("pointerup", 82, 2);
    await send("pointerdown");
    await send("pointerup", -44, 5);
    await send("pointerdown");
    await send("pointerup", 5, -42);
    await send("pointerdown");
    await send("pointerup", 18, 0);
    assert.deepEqual(gestures, [
      { action: "pointer", phase: "move", dx: 67, dy: 4 },
      { action: "pointer", phase: "move", dx: 15, dy: -2 },
      { action: "pointer", phase: "move", dx: -44, dy: 5 },
      { action: "pointer", phase: "move", dx: 5, dy: -42 },
      { action: "pointer", phase: "move", dx: 18, dy: 0 },
    ]);
  } finally {
    await ui.unmount();
  }
});

test("toggle honors the pause icon during loading and ready", async () => {
  const calls: string[] = [];
  try {
    for (const status of ["loading", "ready", "playing", "paused"]) {
      registerRemotePlayback({
        snap: { status },
        bridge: {
          pause: () => calls.push("pause"),
          play: async () => {
            calls.push("play");
          },
        },
      } as unknown as RemotePlaybackBinding);
      await dispatchRemoteCommand({ action: "togglePlayback" });
    }
    assert.deepEqual(calls, ["pause", "pause", "pause", "play"]);
    calls.length = 0;
    for (const castPlaying of [true, false]) {
      registerRemotePlayback({
        snap: { status: castPlaying ? "paused" : "playing" },
        castDevice: { id: "fixture", name: "test", kind: "chromecast" },
        castPlaying,
        pauseCast: async () => {
          calls.push("pauseCast");
        },
        playCast: async () => {
          calls.push("playCast");
        },
      } as unknown as RemotePlaybackBinding);
      await dispatchRemoteCommand({ action: "togglePlayback" });
    }
    assert.deepEqual(calls, ["pauseCast", "playCast"]);
  } finally {
    registerRemotePlayback(null);
  }
});

test("D-pad down and pause send the displayed actions to the player", async () => {
  const ui = await renderElement(<DpadRemote />);
  let pauses = 0;
  try {
    const down = document.querySelector<HTMLButtonElement>('button[style*="50% 53%"]');
    const pause = document.querySelector('img[src$="/pause.png"]')?.closest("button");
    assert.ok(down && pause);
    await act(() => down.click());
    await act(() => pause.click());
    assert.deepEqual(commands, [{ action: "nav", key: "down" }, { action: "pause" }]);
    registerRemotePlayback({
      snap: { status: "paused" },
      bridge: { pause: () => pauses++ },
    } as unknown as RemotePlaybackBinding);
    await dispatchRemoteCommand(commands[1]);
    assert.equal(pauses, 1);
  } finally {
    registerRemotePlayback(null);
    await ui.unmount();
  }
});

function visibleFixture<T extends HTMLElement>(el: T, x = 0, y = 0) {
  const rect = new window.DOMRect(x, y, 70, 40);
  el.getBoundingClientRect = () => rect;
  el.getClientRects = () => [rect] as unknown as DOMRectList;
  el.scrollIntoView = () => {};
  return el;
}

test("down scrolls the active main and skips parked layers", () => {
  const parked = document.createElement("main");
  parked.setAttribute("data-layer-inactive", "");
  const main = document.createElement("main");
  const button = visibleFixture(document.createElement("button"));
  main.append(button);
  document.body.append(parked, main);
  const scrolled: HTMLElement[] = [];
  for (const layer of [parked, main]) {
    Object.defineProperty(layer, "scrollHeight", { value: 1000 });
    layer.scrollBy = () => {
      scrolled.push(layer);
    };
  }
  try {
    button.focus();
    injectHostNav("down");
    assert.deepEqual(scrolled, [main]);
  } finally {
    parked.remove();
    main.remove();
  }
});

test("phone uses the visible Big Picture key handler and ignores a parked root", () => {
  const root = visibleFixture(document.createElement("div"));
  root.setAttribute("data-bp-root", "");
  document.body.append(root);
  const keys: string[] = [];
  const listen = (e: KeyboardEvent) => {
    keys.push(e.key);
    e.preventDefault();
  };
  window.addEventListener("keydown", listen, true);
  try {
    injectHostNav("down");
    injectHostNav("select");
    injectHostNav("back");
    root.setAttribute("aria-hidden", "true");
    injectHostNav("down");
    assert.deepEqual(keys, ["ArrowDown", "Enter", "Escape"]);
  } finally {
    window.removeEventListener("keydown", listen, true);
    root.remove();
  }
});

test("phone down from the hero stays on the next shelf even if a later shelf is aligned", () => {
  const hero = visibleFixture(document.createElement("button"), 10, 80);
  hero.setAttribute("data-tv-hero-zone", "");
  const first = visibleFixture(document.createElement("button"), 180, 160);
  const later = visibleFixture(document.createElement("button"), 10, 260);
  document.body.append(hero, first, later);
  try {
    hero.focus();
    injectHostNav("down");
    assert.equal(document.activeElement, first);
  } finally {
    hero.remove();
    first.remove();
    later.remove();
  }
});

test("active touchpad transport pauses through the shared mobile connection", async () => {
  commands.length = 0;
  const ui = await renderElement(<RemoteApp active onHome={() => {}} />);
  try {
    assert.deepEqual(commands.at(-1), { action: "pointer", phase: "show" });
    const button = document.querySelector<HTMLButtonElement>(
      "[data-remote-transport] [data-tv-initial-focus]",
    );
    assert.ok(button);
    assert.equal(document.activeElement, button);
    commands.length = 0;
    await act(() => button.click());
    assert.deepEqual(commands, [{ action: "pause" }]);
  } finally {
    await ui.unmount();
  }
  assert.deepEqual(commands.at(-1), { action: "pointer", phase: "hide" });
});

test("inactive touchpad tab never takes focus when playback starts", async () => {
  const ui = await renderElement(<RemoteApp active={false} onHome={() => {}} />);
  try {
    assert.ok(document.querySelector("[data-remote-transport]"));
    assert.equal(document.activeElement === document.body, true);
  } finally {
    await ui.unmount();
  }
});

test("select activates a navigation-only text field in one press", async () => {
  const field = visibleFixture(document.createElement("input"));
  field.setAttribute("data-search-nav-mode", "true");
  field.readOnly = true;
  document.body.append(field);
  try {
    field.focus();
    assert.equal(field.hasAttribute("data-remote-text-active"), false);
    await dispatchRemoteCommand({ action: "nav", key: "select" });
    assert.equal(field.readOnly, false);
    assert.equal(field.hasAttribute("data-remote-text-active"), true);
  } finally {
    field.remove();
  }
});

test("a paired app owns its pointer until that device is released", async () => {
  try {
    await controlRemote(-1, { action: "pointer", phase: "show" });
    releaseRemote(-2);
    assert.ok(document.querySelector("[data-remote-pointer]"));
    await controlRemote(-1, "release");
    assert.equal(document.querySelector("[data-remote-pointer]"), null);
  } finally {
    releaseRemote(-1);
  }
});

test("host pointer moves relative to the viewport and taps the hit target only", async () => {
  const button = document.createElement("button");
  document.body.append(button);
  let clicks = 0;
  let activity = 0;
  const wake = () => activity++;
  window.addEventListener("harbor:controller-activity", wake);
  button.onclick = () => {
    clicks++;
  };
  const hit = document.elementFromPoint;
  const points: number[][] = [];
  document.elementFromPoint = (x, y) => {
    points.push([x, y]);
    return button;
  };
  try {
    await dispatchRemoteCommand({ action: "pointer", phase: "show" }, 7);
    const cursor = document.querySelector<HTMLElement>("[data-remote-pointer]");
    assert.ok(cursor);
    const initialPosition = cursor.style.transform;
    assert.equal(cursor.style.pointerEvents, "none");
    await dispatchRemoteCommand({ action: "pointer", phase: "move", dx: 12, dy: -4 }, 7);
    assert.notEqual(cursor.style.transform, initialPosition);
    await dispatchRemoteCommand({ action: "pointer", phase: "hide" }, 8);
    await dispatchRemoteCommand({ action: "pointer", phase: "tap" }, 7);
    assert.deepEqual(points.at(-1), [window.innerWidth / 2 + 24, window.innerHeight / 2 - 8]);
    assert.equal(clicks, 1);
    assert.equal(activity, 2);
    await dispatchRemoteCommand({ action: "pause" });
    assert.equal(activity, 3);
    window.addEventListener("harbor:user-activity", (event) => event.preventDefault(), {
      once: true,
    });
    await dispatchRemoteCommand({ action: "pointer", phase: "tap" }, 7);
    assert.equal(clicks, 1);
    button.style.opacity = "0";
    await dispatchRemoteCommand({ action: "pointer", phase: "tap" }, 7);
    assert.equal(clicks, 1);
    button.style.opacity = "";
    button.disabled = true;
    await dispatchRemoteCommand({ action: "pointer", phase: "move", dx: -99999, dy: 99999 }, 7);
    await dispatchRemoteCommand({ action: "pointer", phase: "tap" }, 7);
    assert.deepEqual(points.at(-1), [0, window.innerHeight - 1]);
    assert.equal(clicks, 1);
    await dispatchRemoteCommand({ action: "pointer", phase: "hide" }, 7);
    assert.equal(cursor.isConnected, false);
  } finally {
    document.elementFromPoint = hit;
    window.removeEventListener("harbor:controller-activity", wake);
    button.remove();
  }
});
