/** Phone-first layout rules for wider screens (tablets, landscape). */
export type ContentLayout = {
  /** Widest the home content may grow; undefined = use the full width (phones). */
  maxWidth: number | undefined;
  /** Columns in the tool-tile grids. */
  tileColumns: 2 | 3 | 4;
  /** Width of one tile as a percentage string, leaving room for the grid gap. */
  tileWidth: "47%" | "31%" | "23%";
};

export const TABLET_MIN_WIDTH = 600;
export const WIDE_MIN_WIDTH = 900;

export function contentLayout(windowWidth: number): ContentLayout {
  if (windowWidth >= WIDE_MIN_WIDTH) return { maxWidth: 960, tileColumns: 4, tileWidth: "23%" };
  if (windowWidth >= TABLET_MIN_WIDTH) return { maxWidth: 720, tileColumns: 3, tileWidth: "31%" };
  return { maxWidth: undefined, tileColumns: 2, tileWidth: "47%" };
}
