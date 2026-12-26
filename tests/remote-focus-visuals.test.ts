import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/picker-dom.tsx";
import { moveFocus } from "../src/lib/keyboard-navigation.ts";

test("phone focus preserves hero positioning and highlights artwork and accent actions", () => {
  Object.assign(globalThis, {
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    HTMLInputElement: window.HTMLInputElement,
  });
  const row = document.createElement("div");
  row.innerHTML = `
    <style>.arrow { position: absolute; }</style>
    <button></button>
    <button class="arrow"></button>
    <button data-continue-card-trigger><div class="harbor-poster"></div></button>
    <button data-media-card><div><div class="harbor-poster"></div></div></button>
    <div data-harbor-player><button class="bg-accent"></button></div>`;
  document.body.append(row);
  const buttons = Array.from(row.querySelectorAll("button"));
  for (const [i, el] of buttons.entries()) {
    const rect = new window.DOMRect(i * 130, 50, 100, 60);
    el.getBoundingClientRect = () => rect;
    el.getClientRects = () => [rect] as unknown as DOMRectList;
    el.scrollIntoView = () => {};
  }
  try {
    buttons[0].focus();
    for (const button of buttons.slice(1)) {
      moveFocus("right", false, true);
      assert.equal(document.activeElement, button);
      assert.equal(button.dataset.tvFocused, "true");
      const poster = button.querySelector(".harbor-poster");
      if (poster) {
        assert.match(getComputedStyle(poster).outline, /solid.*var\(--color-accent\)/);
      } else if (button.classList.contains("arrow")) {
        assert.equal(getComputedStyle(button).position, "absolute");
      } else {
        assert.match(getComputedStyle(button).boxShadow, /var\(--color-canvas\)/);
      }
    }
    document.documentElement.dataset.inputModality = "pointer";
    assert.equal(getComputedStyle(buttons[4]).boxShadow, "none");
  } finally {
    row.remove();
    delete document.documentElement.dataset.inputModality;
  }
});
