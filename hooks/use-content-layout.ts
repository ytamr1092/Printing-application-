import { useWindowDimensions } from "react-native";
import { contentLayout, type ContentLayout } from "@/shared/layout";

/** Layout for the current window; re-evaluates when the device rotates or the window is resized. */
export function useContentLayout(): ContentLayout {
  const { width } = useWindowDimensions();
  return contentLayout(width);
}
