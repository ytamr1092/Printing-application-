import React, { forwardRef, type ComponentRef } from "react";
import {
  Text as NativeText,
  TextInput as NativeTextInput,
  type TextInputProps,
  type TextProps,
} from "react-native";

import { defaultTextDirection, getUiLanguage } from "@/shared/ui-language";

/**
 * App-wide body font: DG Tebian (regular) for Arabic and English, registered once in
 * app/_layout.tsx. Headings use DG Gareeb Bold; the largest headings use Monaco Kufi.
 */
export const APP_FONT_FAMILY = "DGTebian";
/** DG Gareeb Bold: headings only (styles that name it explicitly). Body text uses DG Tebian. */
export const APP_FONT_BOLD_FAMILY = "DGGareebBold";

/** Monaco Kufi, used for large headings only. */
export const DISPLAY_FONT_FAMILY = "MonacoKufi";

function flattenStyle(style: unknown): Record<string, unknown> {
  const merged: Record<string, unknown> = {};
  const walk = (value: unknown) => {
    if (!value) return;
    if (Array.isArray(value)) value.forEach(walk);
    else if (typeof value === "object") Object.assign(merged, value);
  };
  walk(style);
  return merged;
}

/**
 * Applies the app font on top of whatever style a screen passes in.
 * - An explicit fontFamily (an icon font, the display font) still wins.
 * - Weights are ignored: everything uses the regular file (no bold).
 * - letterSpacing is reset because spacing breaks Arabic letters apart.
 */
export function withAppFont(style: unknown, options: { logicalAlign?: boolean } = {}) {
  const flat = flattenStyle(style);
  // The root view already runs right-to-left in Arabic, and on Android a physical
  // "left"/"right" is resolved against the paragraph direction, so an Arabic "right" can
  // end up on the left. Arabic text therefore aligns to the reading start ("auto"), which is
  // the right edge, instead of naming a physical side.
  if (options.logicalAlign && getUiLanguage() === "ar" && (flat.textAlign === "left" || flat.textAlign === "right")) {
    flat.textAlign = "auto";
  }
  // Body text uses DG Tebian Regular; heading styles name DG Gareeb Bold explicitly.
  // fontWeight is reset so Android adds no second, synthetic bold.
  const base = defaultTextDirection();
  return {
    // Arabic reads from the right, English from the left; an explicit style still wins.
    ...(options.logicalAlign && getUiLanguage() === "ar" ? { ...base, textAlign: "auto" } : base),
    ...flat,
    fontFamily: flat.fontFamily ?? APP_FONT_FAMILY,
    fontWeight: "normal",
    letterSpacing: 0,
  };
}

export const Text = forwardRef<ComponentRef<typeof NativeText>, TextProps>(
  function Text({ style, ...props }, ref) {
    return <NativeText {...props} ref={ref} style={withAppFont(style, { logicalAlign: true }) as TextProps["style"]} />;
  },
);

/** A one-line field keeps its text still: centred in the box, no extra font padding to scroll into. */
const SINGLE_LINE_FIELD = { textAlignVertical: "center", includeFontPadding: false, paddingVertical: 0 } as const;

export const TextInput = forwardRef<ComponentRef<typeof NativeTextInput>, TextInputProps>(
  function TextInput({ style, ...props }, ref) {
    const merged = props.multiline ? withAppFont(style) : withAppFont([SINGLE_LINE_FIELD, style]);
    return <NativeTextInput ref={ref} {...props} style={merged as TextInputProps["style"]} />;
  },
);
