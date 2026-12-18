/**
 * COMPONENT tokens: the dimensions and colours of one named component, built only from
 * semantic tokens. A reusable component reads its own entry here and nothing else, so a
 * palette, theme or direction change reaches it without the component knowing.
 */

import {
  accentRule,
  elevations,
  radii,
  semanticColors,
  spacing,
  touch,
  typeScale,
  type SemanticColors,
} from "./semantic";

export function componentTokens(colors: SemanticColors) {
  return {
    button: {
      minHeight: touch.min,
      radius: radii.control,
      paddingHorizontal: spacing.lg,
      gap: spacing.sm,
      text: typeScale.label,
      primary: { background: colors.action.fill, ink: colors.action.ink },
      quiet: { background: colors.surface.raised, ink: colors.text.primary, border: colors.border.default },
    },
    card: {
      radius: radii.card,
      padding: spacing.card,
      gap: spacing.md,
      background: colors.surface.base,
      border: colors.border.default,
      shadow: elevations.raised,
    },
    pill: {
      minHeight: touch.compact,
      radius: radii.pill,
      paddingHorizontal: spacing.md,
      text: typeScale.label,
      selected: { background: colors.action.fill, ink: colors.action.ink },
      idle: { background: colors.surface.raised, ink: colors.text.primary, border: colors.border.default },
    },
    field: {
      minHeight: touch.field,
      radius: radii.control,
      paddingHorizontal: spacing.md,
      text: typeScale.body,
      background: colors.surface.raised,
      border: colors.border.default,
      placeholder: colors.text.muted,
    },
    segmented: {
      radius: radii.chip,
      padding: spacing.xs,
      gap: spacing.xs,
      background: colors.surface.raised,
      border: colors.border.default,
      segment: {
        minHeight: touch.compact,
        radius: radii.control,
        paddingHorizontal: spacing.sm,
        text: typeScale.caption,
        selected: { background: colors.action.fill, ink: colors.action.ink },
        idle: { background: "transparent", ink: colors.text.muted },
      },
    },
    tile: {
      width: "48%",
      radius: radii.card,
      padding: spacing.card,
      gap: spacing.xs,
      iconBox: { size: touch.compact, radius: radii.control, gap: spacing.cozy },
      title: typeScale.body,
      hint: typeScale.secondary,
      ink: colors.text.primary,
      mutedInk: colors.text.muted,
    },
    sectionHeader: {
      text: typeScale.headline,
      ink: colors.text.primary,
      rule: { color: colors.action.fill, height: accentRule.height, width: accentRule.width, radius: accentRule.height, gap: spacing.sm },
      marginBottom: spacing.cozy,
    },
    sectionTitle: { text: typeScale.title, ink: colors.text.primary, marginBottom: spacing.md },
    nav: {
      radius: radii.pill,
      selected: { background: colors.nav.fill, ink: colors.nav.ink },
      idle: { ink: colors.text.muted },
    },
  } as const;
}

export type ComponentTokens = ReturnType<typeof componentTokens>;
export { semanticColors };
