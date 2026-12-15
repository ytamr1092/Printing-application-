/**
 * The header avatar: the way into the settings screen.
 *
 * Placement is direction-driven, never `left:` / `right:`. The slot lays out from its
 * inline start, so the same component lands top-right in Arabic and top-left in
 * English. Render it as the first child of a header row (see INSTALL.md).
 *
 * Sizes: the circle is 40 by default and the touch area around it is at least 44,
 * per the platform touch-target guidance.
 */

import { useRef } from "react";
import {
  Animated,
  Image,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { router } from "expo-router";

import { Text } from "@/components/app-text";

import { useShellColors, useShellDirection } from "../theme/hooks";
import { useShellState } from "../theme/store";

const DEFAULT_CIRCLE = 40;
const MIN_TOUCH = 44;

export type HeaderAvatarProps = {
  /** Defaults to the name saved in the settings screen. */
  name?: string;
  /** Defaults to the photo saved in the settings screen. */
  photoUri?: string | null;
  /** Defaults to pushing /settings. */
  onPress?: () => void;
  /** Defaults to the shell language. */
  rtl?: boolean;
  /** Visible circle size. The touch target never goes below 44. */
  size?: number;
  /** Accessibility label. Defaults to the shell's "Settings" string. */
  label?: string;
  style?: StyleProp<ViewStyle>;
};

/** First visible character of the name, uppercased where the script has case. */
export function avatarInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "";
  const first = Array.from(trimmed)[0] ?? "";
  return first.toLocaleUpperCase();
}

export function HeaderAvatar({
  name,
  photoUri,
  onPress,
  rtl,
  size = DEFAULT_CIRCLE,
  label,
  style,
}: HeaderAvatarProps) {
  const colors = useShellColors();
  const direction = useShellDirection();
  const state = useShellState();

  const isRtl = rtl ?? direction.rtl;
  const displayName = name ?? state.name;
  const photo = photoUri === undefined ? state.photoUri : photoUri;
  const initial = avatarInitial(displayName);
  const touch = Math.max(MIN_TOUCH, size + 4);
  const scale = useRef(new Animated.Value(1)).current;

  const press = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      speed: 40,
      bounciness: 0,
    }).start();
  };

  const handlePress = () => {
    if (onPress) {
      onPress();
      return;
    }
    router.push("/settings");
  };

  return (
    <View style={[styles.slot, { direction: isRtl ? "rtl" : "ltr" }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={handlePress}
        onPressIn={() => press(0.92)}
        onPressOut={() => press(1)}
        style={[styles.touch, { width: touch, height: touch, borderRadius: touch / 2 }]}
      >
        <Animated.View
          style={[
            styles.circle,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: colors.primaryFill,
              transform: [{ scale }],
            },
          ]}
        >
          {photo ? (
            <Image source={{ uri: photo }} style={styles.photo} resizeMode="cover" />
          ) : initial ? (
            <Text
              style={[
                styles.initial,
                {
                  color: colors.onPrimaryFill,
                  fontSize: Math.round(size * 0.42),
                  lineHeight: size,
                  includeFontPadding: false,
                },
              ]}
            >
              {initial}
            </Text>
          ) : (
            <MaterialIcons name="person" size={Math.round(size * 0.55)} color={colors.onPrimaryFill} />
          )}
        </Animated.View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: {
    flexDirection: "row",
    alignItems: "center",
    // flex-start is the inline start: right in Arabic, left in English.
    justifyContent: "flex-start",
  },
  touch: {
    alignItems: "center",
    justifyContent: "center",
  },
  circle: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  photo: {
    width: "100%",
    height: "100%",
  },
  initial: {
    fontWeight: "700",
    textAlign: "center",
  },
});
