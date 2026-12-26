import { isIncomingFileUri, offerIncomingFile } from "@/shared/incoming-file";

/**
 * Android hands "Open with" files to the app as content:// or file:// addresses, which are not routes.
 * Keep the address for the home screen and send the router to the home route instead.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  if (isIncomingFileUri(path)) {
    offerIncomingFile(path);
    return "/";
  }
  return path;
}
