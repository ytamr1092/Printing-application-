import "@/global.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import { I18nManager, Keyboard, KeyboardAvoidingView, Platform, View } from "react-native";
import "@/lib/_core/nativewind-pressable";
import { ThemeProvider } from "@/lib/theme-provider";
import {
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  initialWindowMetrics,
} from "react-native-safe-area-context";
import type { EdgeInsets, Metrics, Rect } from "react-native-safe-area-context";

import { trpc, createTRPCClient } from "@/lib/trpc";
import {
  initManusRuntime,
  subscribeSafeAreaInsets,
} from "@/lib/_core/manus-runtime";
import { AnimatedSplash } from "@/components/animated-splash";
import { useShellLanguage } from "@/components/printpilot-shell/theme/hooks";
import {
  APP_FONT_FAMILY,
  APP_FONT_BOLD_FAMILY,
  DISPLAY_FONT_FAMILY,
} from "@/components/app-text";

const DEFAULT_WEB_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const DEFAULT_WEB_FRAME: Rect = { x: 0, y: 0, width: 0, height: 0 };

// Keep the native launch screen (same dark colour as the animation) up until the
// font is ready and the animated greeting is mounted, so the writing starts the
// instant the app opens instead of after a blank gap.
SplashScreen.preventAutoHideAsync().catch(() => {});

// The layout direction comes from the language chosen inside the app (see RootLayout), not
// from the phone's system language, so rows, start/end and wrapping flip by themselves
// when the language changes. Screens must NOT flip rows by hand. allowRTL(false) keeps the
// phone's own locale from also mirroring the layout natively.
try {
  I18nManager.allowRTL(false);
  I18nManager.forceRTL(false);
} catch {}

export const unstable_settings = {
  anchor: "(tabs)",
};

/** Leaves a little room between the focused field and the keyboard so the field is easy to see. */
export const KEYBOARD_GAP = 20;
function KeyboardGap({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setShown(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return <View style={{ flex: 1, paddingBottom: shown ? KEYBOARD_GAP : 0 }}>{children}</View>;
}

export default function RootLayout() {
  const { language } = useShellLanguage();
  const [fontsLoaded, fontError] = useFonts({
    [APP_FONT_FAMILY]: require("../assets/fonts/dg-tebian-regular.ttf"),
    [APP_FONT_BOLD_FAMILY]: require("../assets/fonts/dg-gareeb-bold.ttf"),
    [DISPLAY_FONT_FAMILY]: require("../assets/fonts/monaco-kufi.otf"),
  });
  const initialInsets = initialWindowMetrics?.insets ?? DEFAULT_WEB_INSETS;
  const initialFrame = initialWindowMetrics?.frame ?? DEFAULT_WEB_FRAME;

  const [insets, setInsets] = useState<EdgeInsets>(initialInsets);
  const [frame, setFrame] = useState<Rect>(initialFrame);

  // Initialize Manus runtime for cookie injection from parent container
  useEffect(() => {
    initManusRuntime();
  }, []);

  const handleSafeAreaUpdate = useCallback((metrics: Metrics) => {
    setInsets(metrics.insets);
    setFrame(metrics.frame);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const unsubscribe = subscribeSafeAreaInsets(handleSafeAreaUpdate);
    return () => unsubscribe();
  }, [handleSafeAreaUpdate]);

  // Create clients once and reuse them
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Disable automatic refetching on window focus for mobile
            refetchOnWindowFocus: false,
            // Retry failed requests once
            retry: 1,
          },
        },
      }),
  );
  const [trpcClient] = useState(() => createTRPCClient());

  // Ensure minimum 8px padding for top and bottom on mobile
  const providerInitialMetrics = useMemo(() => {
    const metrics = initialWindowMetrics ?? {
      insets: initialInsets,
      frame: initialFrame,
    };
    return {
      ...metrics,
      insets: {
        ...metrics.insets,
        top: Math.max(metrics.insets.top, 16),
        bottom: Math.max(metrics.insets.bottom, 12),
      },
    };
  }, [initialInsets, initialFrame]);

  const appReady = fontsLoaded || Boolean(fontError);
  useEffect(() => {
    if (!appReady) return;
    // Let the first frame with the animation draw, then reveal it.
    const id = requestAnimationFrame(() => {
      SplashScreen.hideAsync().catch(() => {});
    });
    return () => cancelAnimationFrame(id);
  }, [appReady]);

  // Wait for the app font so no screen flashes in the system font first.
  // If it fails to load, carry on with the system font rather than blocking the app.
  if (!fontsLoaded && !fontError) return null;

  const content = (
    <GestureHandlerRootView style={{ flex: 1, direction: language === "ar" ? "rtl" : "ltr" }}>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        <QueryClientProvider client={queryClient}>
          {/* Default to hiding native headers so raw route segments don't appear (e.g. "(tabs)", "products/[id]"). */}
          {/* If a screen needs the native header, explicitly enable it and set a human title via Stack.Screen options. */}
          {/* in order for ios apps tab switching to work properly, use presentation: "fullScreenModal" for login page, whenever you decide to use presentation: "modal*/}
          {/* Edge-to-edge Android no longer resizes the window for the keyboard, so lift the whole
              app by the keyboard's height; the focused field then stays above it everywhere. */}
          <KeyboardAvoidingView testID="app-keyboard-avoider" style={{ flex: 1 }} behavior="padding">
            <KeyboardGap>
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="oauth/callback" />
                <Stack.Screen name="settings" />
              </Stack>
            </KeyboardGap>
          </KeyboardAvoidingView>
          <StatusBar style="auto" />
          <AnimatedSplash />
        </QueryClientProvider>
      </trpc.Provider>
    </GestureHandlerRootView>
  );

  const shouldOverrideSafeArea = Platform.OS === "web";

  if (shouldOverrideSafeArea) {
    return (
      <ThemeProvider>
        <SafeAreaProvider initialMetrics={providerInitialMetrics}>
          <SafeAreaFrameContext.Provider value={frame}>
            <SafeAreaInsetsContext.Provider value={insets}>
              {content}
            </SafeAreaInsetsContext.Provider>
          </SafeAreaFrameContext.Provider>
        </SafeAreaProvider>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <SafeAreaProvider initialMetrics={providerInitialMetrics}>
        {content}
      </SafeAreaProvider>
    </ThemeProvider>
  );
}
