import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createDesignTokens, primitives } from "@/design-system";
import { componentTokens } from "@/design-system/tokens/component";
import { direction, semanticColors } from "@/design-system/tokens/semantic";
import { paletteIds, shellColors } from "@/components/printpilot-shell/theme/tokens";
import { FONT_SIZE } from "@/constants/typography";

const root = path.resolve(__dirname, "..");

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "design-system") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) sources(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

const code = ["app", "components", "constants"]
  .flatMap((d) => sources(path.join(root, d)))
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");

// Once a screen is migrated its literal disappears from the screens, so a primitive is also
// justified when the semantic layer references it by key (e.g. `fontSize[32]`).
const semanticSource = readFileSync(path.join(root, "design-system/tokens/semantic.ts"), "utf8");
const referenced = new Set([...semanticSource.matchAll(/\w+\[(\d+)\]/g)].map((m) => Number(m[1])));

function usedValues(props: string[]): Set<number> {
  const found = new Set<number>(referenced);
  const re = new RegExp(`\\b(?:${props.join("|")}): (\\d+(?:\\.\\d+)?)`, "g");
  for (const m of code.matchAll(re)) found.add(Number(m[1]));
  return found;
}

const spaceProps = [
  "padding", "paddingHorizontal", "paddingVertical", "paddingTop", "paddingBottom",
  "margin", "marginTop", "marginBottom", "marginHorizontal", "marginVertical",
  "gap", "rowGap", "columnGap",
];

describe("primitive tokens only hold values that already exist in the app", () => {
  it.each([
    ["space", primitives.space, spaceProps, [0]],
    ["radius", primitives.radius, ["borderRadius"], []],
    ["fontSize", primitives.fontSize, ["fontSize"], Object.values(FONT_SIZE)],
    ["lineHeight", primitives.lineHeight, ["lineHeight"], []],
    ["size", primitives.size, ["height", "minHeight", "width"], []],
    ["elevation", primitives.elevation, ["elevation"], []],
  ] as const)("%s", (_name, scale, props, extra) => {
    const used = usedValues([...props]);
    for (const value of Object.values(scale)) {
      if (value === 999) continue;
      expect(used.has(value) || (extra as readonly number[]).includes(value), `${value} not used anywhere`).toBe(true);
    }
  });

  it("keys equal values so a primitive can be traced by number", () => {
    for (const scale of [primitives.space, primitives.fontSize, primitives.lineHeight, primitives.size]) {
      for (const [key, value] of Object.entries(scale)) expect(Number(key)).toBe(value);
    }
  });

  it("font family names match the registered fonts", () => {
    const text = readFileSync(path.join(root, "components/app-text.tsx"), "utf8");
    expect(text).toContain(`APP_FONT_FAMILY = "${primitives.fontFamily.body}"`);
    expect(text).toContain(`APP_FONT_BOLD_FAMILY = "${primitives.fontFamily.heading}"`);
    expect(text).toContain(`DISPLAY_FONT_FAMILY = "${primitives.fontFamily.display}"`);
  });

  it("does not round values the app uses (9, 10, 11 and 17 are still there)", () => {
    for (const v of [9, 10, 11]) expect(primitives.space[v as 9]).toBe(v);
    expect(primitives.radius[17]).toBe(17);
    expect(primitives.radius[9]).toBe(9);
  });
});

describe("semantic colours follow every palette and scheme", () => {
  for (const id of paletteIds) {
    for (const scheme of ["light", "dark"] as const) {
      it(`${id} / ${scheme}`, () => {
        const s = semanticColors(id, scheme);
        const c = shellColors(id, scheme);
        expect(s.surface).toEqual({ page: c.background, base: c.surface, raised: c.surfaceRaised });
        expect(s.text.primary).toBe(c.foreground);
        expect(s.text.muted).toBe(c.muted);
        expect(s.action.fill).toBe(c.primaryFill);
        expect(s.action.ink).toBe(c.onPrimaryFill);
        expect(s.status.error).toBe(c.error);
        expect(s.nav.fill).toBe(c.navBg);
      });
    }
  }

  it("light and dark differ", () => {
    expect(semanticColors("gymrise", "light").surface.page).not.toBe(semanticColors("gymrise", "dark").surface.page);
  });
});

describe("direction", () => {
  it("English reads left to right", () => {
    const d = direction(false);
    expect([d.row, d.alignStart, d.textAlign, d.writingDirection, d.startSide]).toEqual([
      "row", "flex-start", "left", "ltr", "left",
    ]);
  });
  it("Arabic only changes text alignment, writing direction and the physical sides (the root direction flips rows and start/end)", () => {
    const d = direction(true);
    expect([d.row, d.alignStart, d.alignEnd, d.textAlign, d.writingDirection, d.startSide, d.endSide]).toEqual([
      "row", "flex-start", "flex-end", "right", "rtl", "right", "left",
    ]);
  });
});

describe("component tokens", () => {
  it("are built from semantic tokens", () => {
    const t = createDesignTokens("charcoal", "dark", true);
    expect(t.component.button.radius).toBe(t.radii.control);
    expect(t.component.card.radius).toBe(t.radii.card);
    expect(t.component.card.background).toBe(t.color.surface.base);
    expect(t.component.button.primary.background).toBe(t.color.action.fill);
    expect(t.component.field.minHeight).toBe(t.touch.field);
  });

  it("keep touch targets at least 44 for buttons and fields", () => {
    const t = componentTokens(semanticColors("violet", "light"));
    expect(t.button.minHeight).toBeGreaterThanOrEqual(44);
    expect(t.field.minHeight).toBeGreaterThanOrEqual(44);
  });

  it("change colours with the palette, not dimensions", () => {
    const a = createDesignTokens("charcoal", "dark", false);
    const b = createDesignTokens("gymrise", "light", false);
    expect(a.component.button.minHeight).toBe(b.component.button.minHeight);
    expect(a.component.card.background).not.toBe(b.component.card.background);
  });

  it("direction flows through without changing sizes", () => {
    expect(createDesignTokens("charcoal", "dark", true).dir.row).toBe("row");
    expect(createDesignTokens("charcoal", "dark", false).dir.row).toBe("row");
  });
});

describe("layer rules", () => {
  const read = (f: string) => readFileSync(path.join(root, "design-system", f), "utf8");
  it("never import react-native (pure data, testable anywhere)", () => {
    for (const f of ["tokens/primitives.ts", "tokens/semantic.ts", "tokens/component.ts", "index.ts"]) {
      expect(read(f)).not.toMatch(/from "react-native/);
    }
  });
  it("component tokens do not read primitives", () => {
    expect(read("tokens/component.ts")).not.toMatch(/primitives/);
  });
  it("semantic tokens have no colour literals", () => {
    expect(read("tokens/semantic.ts")).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });
});
