/** @type {const} */
// Ink & Paper: cream paper, navy ink and one teal accent. Light and dark both pass WCAG AA (4.5:1)
// for text, and white on primaryFill.
const themeColors = {
  primary: { light: '#14406E', dark: '#9DBBDD' },
  // Solid navy behind white text (buttons, hero, selected chips). Primary is lighter in dark mode so
  // it reads as text and icons on near-black, which is too light for white text.
  primaryFill: { light: '#14406E', dark: '#1B4E82' },
  // Teal accent: kickers, highlights and secondary actions. accentBright is for small text.
  accent: { light: '#0F6B63', dark: '#6FC3B4' },
  accentBright: { light: '#0B5A54', dark: '#9AD9CC' },
  background: { light: '#F7F3EA', dark: '#14130F' },
  surface: { light: '#FFFDF8', dark: '#1D1C17' },
  surfaceRaised: { light: '#FBF5EA', dark: '#27241C' },
  foreground: { light: '#15181B', dark: '#F4F0E6' },
  muted: { light: '#6A6156', dark: '#B4AC9C' },
  border: { light: '#E2D7C4', dark: '#3B372E' },
  success: { light: '#1D6B3A', dark: '#6FCB8F' },
  warning: { light: '#8A4A0B', dark: '#E8B45E' },
  error: { light: '#A32B22', dark: '#F08C82' },
};

module.exports = { themeColors };
