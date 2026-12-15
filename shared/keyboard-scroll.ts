/**
 * Pure geometry for keeping the focused text field above the on-screen keyboard.
 *
 * With edge-to-edge Android the window is not resized when the keyboard opens, so the
 * keyboard simply paints over the bottom of the screen. Two numbers fix that:
 *
 * - `keyboardInset`: how far the keyboard reaches into the scroll area. It becomes extra
 *   bottom padding inside the scroll content, so the last field can be scrolled up.
 * - `scrollOverflow`: how far the content must scroll so the focused field ends above
 *   the keyboard with a small gap.
 *
 * All values are in window coordinates (what `measureInWindow` reports).
 */

export type VerticalRect = { y: number; height: number };

/** Gap kept between the bottom of a focused field and the top of the keyboard. */
export const KEYBOARD_FIELD_MARGIN = 16;

/**
 * Pixels of the scroll area that sit under the keyboard. Zero when the window was
 * resized by the system (the area already ends above the keyboard) or when the
 * measurements are not usable yet.
 */
export function keyboardInset(viewport: VerticalRect, keyboardTop: number): number {
  if (!(viewport.height > 0) || !Number.isFinite(keyboardTop)) return 0;
  const bottom = viewport.y + viewport.height;
  return Math.max(0, Math.round(bottom - keyboardTop));
}

/**
 * Pixels to scroll down so the field is fully above the keyboard. Zero when it already
 * is, and zero for a field that is not inside the scroll area (for example a field in
 * a bar outside it), so unrelated inputs never move the page.
 */
export function scrollOverflow(args: {
  viewport: VerticalRect;
  keyboardTop: number;
  field: VerticalRect;
  margin?: number;
}): number {
  const { viewport, keyboardTop, field } = args;
  const margin = args.margin ?? KEYBOARD_FIELD_MARGIN;
  if (!(viewport.height > 0) || !Number.isFinite(keyboardTop)) return 0;
  const viewportBottom = viewport.y + viewport.height;
  const fieldTop = field.y;
  const fieldBottom = field.y + field.height;
  // Not inside this scroll area: leave it alone.
  if (fieldBottom < viewport.y || fieldTop > viewportBottom) return 0;
  const visibleBottom = Math.min(viewportBottom, keyboardTop);
  const overflow = fieldBottom + margin - visibleBottom;
  if (overflow <= 0) return 0;
  // Never scroll so far that the top of a tall field leaves the screen.
  const room = Math.max(0, fieldTop - viewport.y);
  return Math.round(Math.min(overflow, room));
}
