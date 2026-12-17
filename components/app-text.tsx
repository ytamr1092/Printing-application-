import React, { forwardRef, type ComponentRef } from "react";
import {
  Text as NativeText,
  TextInput as NativeTextInput,
  type TextInputProps,
  type TextProps,
} from "react-native";

import { defaultTextDirection } from "@/shared/ui-language";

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
export function withAppFont(style: unknown) {
  const flat = flattenStyle(style);
  // Body text uses DG Tebian Regular; heading styles name DG Gareeb Bold explicitly.
  // fontWeight is reset so Android adds no second, synthetic bold.
  return {
    // Arabic reads from the right, English from the left; an explicit style still wins.
    ...defaultTextDirection(),
    ...flat,
    fontFamily: flat.fontFamily ?? APP_FONT_FAMILY,
    fontWeight: "normal",
    letterSpacing: 0,
  };
}

export const Text = forwardRef<ComponentRef<typeof NativeText>, TextProps>(
  function Text({ style, ...props }, ref) {
    return <NativeText {...props} ref={ref} style={withAppFont(style) as TextProps["style"]} />;
  },
);

export const TextInput = forwardRef<ComponentRef<typeof NativeTextInput>, TextInputProps>(
  function TextInput({ style, ...props }, ref) {
    return <NativeTextInput ref={ref} {...props} style={withAppFont(style) as TextInputProps["style"]} />;
  },
);
