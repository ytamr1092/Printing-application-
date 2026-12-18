import { effectiveScheme, useShellState } from "@/components/printpilot-shell/theme/store";
import { createDesignTokens, type DesignTokens } from "./index";

const cache = new Map<string, DesignTokens>();

/** Tokens for the palette, scheme and language currently chosen in Settings. */
export function useDesignTokens(): DesignTokens {
  const state = useShellState();
  const scheme = effectiveScheme(state);
  const rtl = state.language === "ar";
  const key = `${state.paletteId}:${scheme}:${rtl}`;
  let tokens = cache.get(key);
  if (!tokens) {
    tokens = createDesignTokens(state.paletteId, scheme, rtl);
    cache.set(key, tokens);
  }
  return tokens;
}
