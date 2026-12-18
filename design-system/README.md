# PrintPilot design tokens

Foundation only. No screen or component uses these yet; migration is done screen by
screen in later PRs, so the UI is unchanged by this layer.

## Three layers, one direction of dependency

`component → semantic → primitive` (colours: `semantic → shellColors() → palettes`)

| Layer | File | Holds | Naming |
|---|---|---|---|
| Primitive | `tokens/primitives.ts` | raw values that already exist in the app | the value itself: `space[9]`, `radius[17]`, `fontSize[19]` |
| Semantic | `tokens/semantic.ts` | what a value is for, theme and direction aware | purpose: `color.surface.raised`, `spacing.md`, `radii.card`, `type.body` |
| Component | `tokens/component.ts` | the dimensions/colours of one component | `component.<name>.<property>`, e.g. `component.button.minHeight` |

`createDesignTokens(paletteId, scheme, rtl)` (in `index.ts`) returns everything for one
palette, light/dark scheme and direction.

## Rules

1. Components read only their own `component.*` entry, plus `dir` for layout and `type` for text.
2. Components never import `primitives` and never contain number or colour literals.
3. Semantic tokens point at primitives or at `shellColors()`; no literals except in primitives.
4. Never round or merge a primitive. Changing how two values (say 9 and 10) are treated is a
   semantic-layer decision, made visibly, in its own PR.
5. Colours: use the semantic name that describes the role (`text.muted`), never the palette
   key (`primary`) unless the role is "the accent".
6. Direction: the layout base is LTR (`app/_layout.tsx`). Get row order, alignment and text
   alignment from `dir` (`dir.row`, `dir.alignStart`, `dir.textAlign`); do not write
   `isArabic ? ... : ...` in components.
7. Touch targets are at least `touch.min` (44).
8. Add a token only when a second place needs it. Prefer reusing one.

## Adding a component

1. Add `component.<name>` in `tokens/component.ts` from semantic tokens only.
2. Add a test next to `tests/design-tokens.test.ts` covering light/dark, the three palettes and RTL.
3. Build the component reading only that entry.

## Not covered yet

Interaction states (pressed, disabled, focus), motion, and the component playground are the
next stages. The literal colours still in screens are listed in `primitives.legacyColor`.
