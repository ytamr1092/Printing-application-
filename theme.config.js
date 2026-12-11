/** @type {const} */
// Acrobat-style palette: neutral grey surfaces, Acrobat blue for actions and Acrobat red as the accent.
// Light and dark both pass WCAG AA (4.5:1) for text, and white on primaryFill.
const themeColors = {
  primary: { light: '#0F62C9', dark: '#5AA9FA' },
  // Solid blue behind white text (buttons, hero, selected chips).
  primaryFill: { light: '#1473E6', dark: '#1473E6' },
  // Acrobat red: kickers, highlights and secondary actions. accentBright is for small text.
  accent: { light: '#C8130F', dark: '#FF8A82' },
  accentBright: { light: '#A80F0B', dark: '#FFB0AA' },
  background: { light: '#F8F8F8', dark: '#1D1D1D' },
  surface: { light: '#FFFFFF', dark: '#2C2C2C' },
  surfaceRaised: { light: '#F1F1F1', dark: '#383838' },
  foreground: { light: '#2C2C2C', dark: '#F8F8F8' },
  muted: { light: '#6B6B6B', dark: '#B5B5B5' },
  border: { light: '#E1E1E1', dark: '#4B4B4B' },
  success: { light: '#0F7B55', dark: '#4CC38A' },
  warning: { light: '#8F4A00', dark: '#F0B04A' },
  error: { light: '#C9252D', dark: '#FF8A80' },
};

module.exports = { themeColors };
