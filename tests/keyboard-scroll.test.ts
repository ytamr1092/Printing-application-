import { describe, expect, it } from "vitest";
import { keyboardInset, scrollOverflow } from "../shared/keyboard-scroll";

// A 800px-high window: the scroll area runs from y=100 to y=800 and the keyboard opens
// at y=500 (300px tall), so the bottom 300px of the scroll area sit under the keyboard.
const viewport = { y: 100, height: 700 };

describe("keyboardInset", () => {
  it("returns how far the keyboard reaches into the scroll area", () => {
    expect(keyboardInset(viewport, 500)).toBe(300);
  });

  it("returns zero when the system already resized the window above the keyboard", () => {
    expect(keyboardInset({ y: 100, height: 400 }, 500)).toBe(0);
    expect(keyboardInset({ y: 100, height: 400 }, 600)).toBe(0);
  });

  it("returns zero for unusable measurements", () => {
    expect(keyboardInset({ y: 0, height: 0 }, 500)).toBe(0);
    expect(keyboardInset(viewport, Number.NaN)).toBe(0);
  });
});

describe("scrollOverflow", () => {
  it("scrolls a field hidden under the keyboard up above it, with a gap", () => {
    // Field spans 600-650, the keyboard starts at 500: it must move up 650 + 16 - 500.
    expect(scrollOverflow({ viewport, keyboardTop: 500, field: { y: 600, height: 50 } })).toBe(166);
  });

  it("does nothing when the field is already above the keyboard with room to spare", () => {
    expect(scrollOverflow({ viewport, keyboardTop: 500, field: { y: 200, height: 50 } })).toBe(0);
  });

  it("scrolls when the field is above the keyboard but closer than the gap", () => {
    expect(scrollOverflow({ viewport, keyboardTop: 500, field: { y: 440, height: 50 } })).toBe(6);
  });

  it("ignores a field that is not inside the scroll area", () => {
    expect(scrollOverflow({ viewport, keyboardTop: 500, field: { y: 900, height: 50 } })).toBe(0);
    expect(scrollOverflow({ viewport, keyboardTop: 500, field: { y: 10, height: 50 } })).toBe(0);
  });

  it("never scrolls so far that the top of a tall field leaves the scroll area", () => {
    // A 600px-tall field starting at y=150 can only move up by 50 before its top is cut.
    expect(scrollOverflow({ viewport, keyboardTop: 500, field: { y: 150, height: 600 } })).toBe(50);
  });

  it("uses the shrunken area when the window was resized above the keyboard", () => {
    expect(scrollOverflow({ viewport: { y: 100, height: 400 }, keyboardTop: 500, field: { y: 460, height: 50 } })).toBe(26);
  });

  it("returns zero for unusable measurements", () => {
    expect(scrollOverflow({ viewport: { y: 0, height: 0 }, keyboardTop: 500, field: { y: 600, height: 50 } })).toBe(0);
  });
});
