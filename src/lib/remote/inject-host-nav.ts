import { dispatchTvNav } from "@/lib/keyboard-navigation";
import { flushSync } from "react-dom";
import type { RemoteNavKey } from "./protocol";

export function pressBigPictureKey(code: string): void {
  const target = document.activeElement ?? window;
  for (const type of ["keydown", "keyup"]) {
    target.dispatchEvent(
      new KeyboardEvent(type, { key: code, code, bubbles: true, cancelable: true }),
    );
  }
}

/** Reveal the player before measuring its controls for directional navigation. */
export function injectHostNav(key: RemoteNavKey): void {
  if (typeof window === "undefined") return;
  const html = document.documentElement;
  if (html.hasAttribute("data-player-chrome-mounted")) {
    const hidden = !html.hasAttribute("data-player-chrome-visible");
    const wake = () => window.dispatchEvent(new Event("harbor:controller-activity"));
    if (hidden) flushSync(wake);
    else wake();
    // Never click a stale, invisible transport button on the first press.
    if (
      hidden &&
      key === "select" &&
      document.querySelector('[data-harbor-player]:not([data-docked="true"]):not([inert])') &&
      !document.activeElement?.closest(
        "[data-player-autosync], [role=dialog], [data-tv-focus-scope]",
      )
    )
      return;
  }
  dispatchTvNav(key, false, "phone");
}
