export const themeColors: {
  primary: { light: string; dark: string };
  primaryFill: { light: string; dark: string };
  accent: { light: string; dark: string };
  accentBright: { light: string; dark: string };
  background: { light: string; dark: string };
  surface: { light: string; dark: string };
  surfaceRaised: { light: string; dark: string };
  foreground: { light: string; dark: string };
  muted: { light: string; dark: string };
  border: { light: string; dark: string };
  success: { light: string; dark: string };
  warning: { light: string; dark: string };
  error: { light: string; dark: string };
  brandMint: { light: string; dark: string };
  brandCream: { light: string; dark: string };
  brandInk: { light: string; dark: string };
};

declare const themeConfig: {
  themeColors: typeof themeColors;
};

export default themeConfig;
