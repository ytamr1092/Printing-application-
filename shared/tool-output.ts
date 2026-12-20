/**
 * Builds the path of a file the app writes: `<folder>/PrintPilot-<name>-<stamp>.<ext>`.
 * A folder given without a trailing slash gets one. With no folder (web) the result is a bare file name.
 */
export function toolOutputUri(
  folder: string | null | undefined,
  name: string,
  stamp: number,
  ext: string,
): string {
  const directory = !folder ? "" : folder.endsWith("/") ? folder : `${folder}/`;
  return `${directory}PrintPilot-${name}-${stamp}.${ext}`;
}
