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
