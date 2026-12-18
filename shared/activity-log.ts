export const MAX_ACTIVITY_ITEMS = 4;

/** Newest first, capped; returns a new array. */
export function pushActivity(current: readonly string[], label: string): string[] {
  return [label, ...current].slice(0, MAX_ACTIVITY_ITEMS);
}
