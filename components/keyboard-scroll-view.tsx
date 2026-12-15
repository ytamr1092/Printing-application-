import React, {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import {
  Dimensions,
  Keyboard,
  Platform,
  ScrollView,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from "react-native";

import { keyboardInset, scrollOverflow, type VerticalRect } from "@/shared/keyboard-scroll";

/**
 * A ScrollView that keeps the focused text field above the on-screen keyboard.
 *
 * Why it exists: with edge-to-edge Android the window is not resized when the keyboard
 * opens, so the keyboard paints over the bottom of the screen and nothing scrolls the
 * focused field into view. This component, without any per-field ref or native module:
 *
 * 1. measures how far the keyboard reaches into the scroll area and adds that much empty
 *    space at the end of the content, so even the last field can be scrolled up;
 * 2. scrolls the focused field above the keyboard, measured a few times because the
 *    layout settles a moment after the keyboard opens;
 * 3. does the same when focus moves to another field while the keyboard stays open.
 *
 * If the system did resize the window, the measured inset is zero and nothing is added.
 * On iOS and web the plain ScrollView is used (iOS handles this itself through
 * `automaticallyAdjustKeyboardInsets`, which callers keep passing).
 */

type Measurable = {
  measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void;
};

function measure(target: unknown): Promise<VerticalRect | null> {
  return new Promise((resolve) => {
    const node = target as Measurable | null | undefined;
    if (!node || typeof node.measureInWindow !== "function") {
      resolve(null);
      return;
    }
    node.measureInWindow((_x, y, _width, height) => resolve({ y, height }));
  });
}

function focusedInput(): unknown {
  const state = (TextInput as unknown as { State?: { currentlyFocusedInput?: () => unknown } }).State;
  return state?.currentlyFocusedInput?.() ?? null;
}

const SETTLE_DELAYS_MS = [30, 200, 450];
const FOCUS_WATCH_MS = 300;

export const KeyboardScrollView = forwardRef<ScrollView, ScrollViewProps>(function KeyboardScrollView(
  { children, onScroll, scrollEventThrottle, ...rest },
  forwardedRef,
) {
  const inner = useRef<ScrollView | null>(null);
  const offset = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const lastFocused = useRef<unknown>(null);
  const [inset, setInset] = useState(0);

  const setRefs = useCallback(
    (node: ScrollView | null) => {
      inner.current = node;
      if (typeof forwardedRef === "function") forwardedRef(node);
      else if (forwardedRef) (forwardedRef as MutableRefObject<ScrollView | null>).current = node;
    },
    [forwardedRef],
  );

  const settle = useCallback(async () => {
    const top = keyboardTop.current;
    if (top === null) return;
    const focused = focusedInput();
    lastFocused.current = focused;
    const scroller = inner.current as unknown as { getNativeScrollRef?: () => unknown } | null;
    const viewport = await measure(scroller?.getNativeScrollRef?.() ?? scroller);
    if (!viewport || keyboardTop.current === null) return;
    setInset(keyboardInset(viewport, top));
    if (!focused) return;
    const field = await measure(focused);
    if (!field || keyboardTop.current === null) return;
    const overflow = scrollOverflow({ viewport, keyboardTop: top, field });
    if (overflow > 0) {
      inner.current?.scrollTo({ y: Math.max(0, offset.current + overflow), animated: true });
    }
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return undefined;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const clearTimers = () => {
      timers.splice(0).forEach((timer) => clearTimeout(timer));
    };
    const showSubscription = Keyboard.addListener("keyboardDidShow", (event) => {
      const height = event?.endCoordinates?.height ?? 0;
      if (height <= 0) return;
      const screenY = event?.endCoordinates?.screenY ?? 0;
      keyboardTop.current = screenY > 0 ? screenY : Dimensions.get("window").height - height;
      clearTimers();
      SETTLE_DELAYS_MS.forEach((delay) => {
        timers.push(
          setTimeout(() => {
            void settle();
          }, delay),
        );
      });
    });
    const hideSubscription = Keyboard.addListener("keyboardDidHide", () => {
      keyboardTop.current = null;
      lastFocused.current = null;
      clearTimers();
      setInset(0);
    });
    // Focus can move to another field without the keyboard closing and opening again.
    const watch = setInterval(() => {
      if (keyboardTop.current === null) return;
      if (focusedInput() !== lastFocused.current) void settle();
    }, FOCUS_WATCH_MS);
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
      clearInterval(watch);
      clearTimers();
    };
  }, [settle]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = event.nativeEvent.contentOffset.y;
      onScroll?.(event);
    },
    [onScroll],
  );

  if (Platform.OS !== "android") {
    return (
      <ScrollView ref={setRefs} onScroll={onScroll} scrollEventThrottle={scrollEventThrottle} {...rest}>
        {children}
      </ScrollView>
    );
  }

  return (
    <ScrollView
      ref={setRefs}
      onScroll={handleScroll}
      scrollEventThrottle={scrollEventThrottle ?? 16}
      {...rest}
    >
      {children}
      {inset > 0 ? <View style={{ height: inset }} /> : null}
    </ScrollView>
  );
});
