import type { DesignTokens } from "../index";

/** Pure style builders so every interaction state is testable without rendering. */
export type ButtonVariant = "primary" | "quiet";

export function buttonStyle(t: DesignTokens, variant: ButtonVariant, state: { pressed?: boolean; disabled?: boolean }) {
  const c = t.component.button;
  const colors = variant === "primary" ? c.primary : c.quiet;
  return {
    flexDirection: t.dir.row,
    alignItems: "center",
    justifyContent: "center",
    minHeight: c.minHeight,
    borderRadius: c.radius,
    paddingHorizontal: c.paddingHorizontal,
    gap: c.gap,
    backgroundColor: colors.background,
    borderWidth: variant === "quiet" ? 1 : 0,
    borderColor: variant === "quiet" ? (c.quiet.border) : "transparent",
    opacity: state.disabled ? 0.45 : state.pressed ? 0.85 : 1,
  } as const;
}

export function buttonTextStyle(t: DesignTokens, variant: ButtonVariant) {
  const c = t.component.button;
  return {
    color: (variant === "primary" ? c.primary : c.quiet).ink,
    fontFamily: t.fonts.strong,
    fontSize: c.text.fontSize,
    lineHeight: c.text.lineHeight,
    textAlign: "center",
  } as const;
}

export function cardStyle(t: DesignTokens, options: { elevated?: boolean } = {}) {
  const c = t.component.card;
  return {
    backgroundColor: c.background,
    borderColor: c.border,
    borderWidth: 1,
    borderRadius: c.radius,
    padding: c.padding,
    gap: c.gap,
    ...(options.elevated === false ? {} : c.shadow),
  } as const;
}

export function pillStyle(t: DesignTokens, selected: boolean, state: { pressed?: boolean }) {
  const c = t.component.pill;
  const colors = selected ? c.selected : c.idle;
  return {
    minHeight: c.minHeight,
    borderRadius: c.radius,
    paddingHorizontal: c.paddingHorizontal,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
    borderWidth: selected ? 0 : 1,
    borderColor: selected ? "transparent" : c.idle.border,
    opacity: state.pressed ? 0.85 : 1,
  } as const;
}

export function pillTextStyle(t: DesignTokens, selected: boolean) {
  const c = t.component.pill;
  return {
    color: (selected ? c.selected : c.idle).ink,
    fontFamily: t.fonts.strong,
    fontSize: c.text.fontSize,
    lineHeight: c.text.lineHeight,
  } as const;
}

export function sectionTitleStyle(t: DesignTokens, options: { compact?: boolean } = {}) {
  const c = t.component.sectionTitle;
  return {
    color: c.ink,
    fontFamily: t.fonts.strong,
    fontSize: c.text.fontSize,
    lineHeight: c.text.lineHeight,
    marginBottom: options.compact ? 0 : c.marginBottom,
    textAlign: t.dir.textAlign,
    writingDirection: t.dir.writingDirection,
  } as const;
}

export function fieldStyle(t: DesignTokens) {
  const c = t.component.field;
  return {
    minHeight: c.minHeight,
    borderRadius: c.radius,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.background,
    paddingHorizontal: c.paddingHorizontal,
    color: t.color.text.primary,
    fontSize: c.text.fontSize,
    textAlign: t.dir.textAlign,
    writingDirection: t.dir.writingDirection,
  } as const;
}

export function segmentedStyle(t: DesignTokens) {
  const c = t.component.segmented;
  return {
    flexDirection: t.dir.row,
    borderRadius: c.radius,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.background,
    padding: c.padding,
    gap: c.gap,
  } as const;
}

export function segmentStyle(t: DesignTokens, selected: boolean) {
  const c = t.component.segmented.segment;
  const colors = selected ? c.selected : c.idle;
  return {
    flex: 1,
    minHeight: c.minHeight,
    borderRadius: c.radius,
    paddingHorizontal: c.paddingHorizontal,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  } as const;
}

export function segmentTextStyle(t: DesignTokens, selected: boolean) {
  const c = t.component.segmented.segment;
  return {
    color: (selected ? c.selected : c.idle).ink,
    fontFamily: t.fonts.strong,
    fontSize: c.text.fontSize,
    lineHeight: c.text.lineHeight,
  } as const;
}

/** Adds an alpha channel to a #RRGGBB palette colour (alpha is two hex digits). */
export function withAlpha(color: string, alphaHex: string) {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? `${color}${alphaHex}` : color;
}

export function tileStyle(t: DesignTokens, tint: string, state: { pressed?: boolean }) {
  const c = t.component.tile;
  return {
    width: c.width,
    borderRadius: c.radius,
    padding: c.padding,
    alignItems: t.dir.alignStart,
    backgroundColor: withAlpha(tint, "14"),
    borderColor: withAlpha(tint, "36"),
    borderWidth: 1,
    transform: state.pressed ? [{ scale: 0.97 }] : [],
    opacity: state.pressed ? 0.88 : 1,
  } as const;
}

export function tileIconStyle(t: DesignTokens, tint: string) {
  const c = t.component.tile.iconBox;
  return {
    width: c.size,
    height: c.size,
    borderRadius: c.radius,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: c.gap,
    backgroundColor: withAlpha(tint, "22"),
  } as const;
}

export function tileTitleStyle(t: DesignTokens) {
  const c = t.component.tile;
  return {
    color: c.ink,
    fontFamily: t.fonts.strong,
    fontSize: c.title.fontSize,
    lineHeight: c.title.lineHeight,
    textAlign: t.dir.textAlign,
    alignSelf: "stretch",
  } as const;
}

export function tileHintStyle(t: DesignTokens) {
  const c = t.component.tile;
  return {
    color: c.mutedInk,
    fontSize: c.hint.fontSize,
    lineHeight: c.hint.lineHeight,
    marginTop: c.gap,
    textAlign: t.dir.textAlign,
    alignSelf: "stretch",
  } as const;
}

export function tileGridStyle(t: DesignTokens) {
  return {
    flexDirection: t.dir.row,
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: t.spacing.cozy,
    marginBottom: t.spacing.xl,
  } as const;
}

export function sectionHeaderRowStyle(t: DesignTokens) {
  const c = t.component.sectionHeader;
  return {
    flexDirection: t.dir.row,
    alignItems: "center",
    gap: c.rule.gap,
    marginBottom: c.marginBottom,
  } as const;
}

export function sectionHeaderTextStyle(t: DesignTokens) {
  const c = t.component.sectionHeader;
  return {
    color: c.ink,
    fontFamily: t.fonts.display,
    fontSize: c.text.fontSize,
    lineHeight: c.text.lineHeight,
    textAlign: t.dir.textAlign,
    writingDirection: t.dir.writingDirection,
  } as const;
}

export function sectionHeaderRuleStyle(t: DesignTokens) {
  const r = t.component.sectionHeader.rule;
  return { height: r.height, width: r.width, borderRadius: r.radius, backgroundColor: r.color } as const;
}

export function bottomNavStyle(t: DesignTokens, bottomInset: number) {
  return {
    flexDirection: t.dir.row,
    alignItems: "center",
    gap: 3,
    marginHorizontal: 10,
    marginBottom: 5,
    paddingTop: 6,
    paddingHorizontal: 6,
    paddingBottom: Math.max(bottomInset, 8),
    borderWidth: 1,
    borderRadius: 23,
    backgroundColor: t.color.surface.base,
    borderColor: t.color.border.default,
    ...t.elevations.raised,
  } as const;
}

export function bottomNavItemStyle(t: DesignTokens, selected: boolean, pressed: boolean) {
  return {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    borderRadius: 17,
    paddingHorizontal: 3,
    backgroundColor: selected ? t.color.nav.fill : "transparent",
    opacity: pressed ? 0.76 : 1,
  } as const;
}

export function bottomNavInk(t: DesignTokens, selected: boolean) {
  return selected ? t.color.nav.ink : t.color.text.muted;
}

export function backButtonStyle(t: DesignTokens, pressed: boolean) {
  return {
    flexDirection: t.dir.row,
    alignItems: "center",
    gap: 5,
    minHeight: t.touch.compact,
    borderRadius: t.radii.control,
    borderWidth: 1,
    borderColor: t.color.border.default,
    paddingHorizontal: 10,
    opacity: pressed ? 0.85 : 1,
  } as const;
}
