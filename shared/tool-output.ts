/** Builds the path of a file the app writes: `<folder>PrintPilot-<name>-<stamp>.<ext>`. */
export function toolOutputUri(
  folder: string | null | undefined,
  name: string,
  stamp: number,
  ext: string,
): string {
  return `${folder ?? ""}PrintPilot-${name}-${stamp}.${ext}`;
}
