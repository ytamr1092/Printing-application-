import React, { useRef } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { pinchedZoom } from "@/shared/workflow-files";

/**
 * Two-finger pinch over a preview changes its zoom (the same zoom the +/- bar sets); the preview's own
 * scroll views then pan it. A double tap toggles between fit and a closer look.
 */
export function PinchZoom({
  zoom,
  onZoom,
  children,
}: {
  zoom: number;
  onZoom: (zoom: number) => void;
  children: React.ReactNode;
}) {
  const start = useRef(1);
  const latest = useRef(zoom);
  latest.current = zoom;
  const pinch = Gesture.Pinch()
    .runOnJS(true)
    .onBegin(() => {
      start.current = latest.current;
    })
    .onUpdate((event) => onZoom(pinchedZoom(start.current, event.scale)));
  const doubleTap = Gesture.Tap()
    .runOnJS(true)
    .numberOfTaps(2)
    .onEnd((_event, success) => {
      if (success) onZoom(latest.current > 1 ? 1 : 2);
    });
  return (
    <GestureDetector gesture={Gesture.Race(pinch, doubleTap)}>
      <View collapsable={false}>{children}</View>
    </GestureDetector>
  );
}
