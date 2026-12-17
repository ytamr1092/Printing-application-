import { useColors } from "@/hooks/use-colors";
import { useShellState } from "@/components/printpilot-shell/theme/store";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, StyleSheet, useWindowDimensions } from "react-native";

import { APP_FONT_FAMILY } from "@/components/app-text";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const ICON_SIZE = 132;
const GLIDE_MS = 1000;

/**
 * The opening screen: the app icon is drawn up from below the middle of the screen into the
 * centre, then the subtitle fades in and the whole overlay fades away.
 */
export function AnimatedSplash() {
  const colors = useColors();
  const arabic = useShellState().language === "ar";
  const { height } = useWindowDimensions();
  const [visible, setVisible] = useState(true);
  const glide = useRef(new Animated.Value(0)).current;
  const subtitleOpacity = useRef(new Animated.Value(0)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
    const sequence = Animated.sequence([
      Animated.timing(glide, { toValue: 1, duration: GLIDE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(subtitleOpacity, { toValue: 1, duration: 260, useNativeDriver: true }),
      Animated.delay(700),
      Animated.timing(overlayOpacity, { toValue: 0, duration: 320, useNativeDriver: true }),
    ]);
    let cancelled = false;
    sequence.start(({ finished }) => {
      if (finished && !cancelled) setVisible(false);
    });
    return () => {
      cancelled = true;
      sequence.stop();
    };
  }, [glide, overlayOpacity, subtitleOpacity]);

  if (!visible) return null;

  const iconStyle = {
    opacity: glide.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }),
    transform: [
      { translateY: glide.interpolate({ inputRange: [0, 1], outputRange: [height * 0.3, 0] }) },
      { scale: glide.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) },
    ],
  };

  return (
    <Animated.View style={[styles.overlay, { opacity: overlayOpacity, backgroundColor: colors.background }]} pointerEvents="none">
      <Animated.View style={[styles.icon, { backgroundColor: colors.surface }, iconStyle]} accessible accessibilityLabel="PrintPilot Smart">
        <Image source={require("../assets/images/icon.png")} style={styles.iconImage} resizeMode="cover" />
      </Animated.View>
      <Animated.Text style={[styles.subtitle, { opacity: subtitleOpacity, color: colors.muted }]}>
        {arabic ? "مركزك الذكي للطباعة والمستندات" : "Your smart hub for printing and documents"}
      </Animated.Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  icon: { width: ICON_SIZE, height: ICON_SIZE, borderRadius: 30, overflow: "hidden" },
  iconImage: { width: "100%", height: "100%" },
  subtitle: { fontSize: 13, marginTop: 22, fontFamily: APP_FONT_FAMILY },
});
