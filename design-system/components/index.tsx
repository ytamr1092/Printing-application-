import React from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "@/components/app-text";
import { useDesignTokens } from "../use-design-tokens";
import {
  buttonStyle,
  buttonTextStyle,
  cardStyle,
  pillStyle,
  pillTextStyle,
  sectionTitleStyle,
  type ButtonVariant,
} from "./styles";

export function Button({
  title,
  onPress,
  variant = "primary",
  disabled = false,
  icon,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  icon?: React.ReactNode;
}) {
  const t = useDesignTokens();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => buttonStyle(t, variant, { pressed, disabled })}
    >
      {icon}
      <Text style={buttonTextStyle(t, variant)}>{title}</Text>
    </Pressable>
  );
}

export function Card({
  children,
  style,
  elevated = true,
}: {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Cards that sit on a flat screen (Settings) turn the shadow off. */
  elevated?: boolean;
}) {
  const t = useDesignTokens();
  return <View style={[cardStyle(t, { elevated }), style]}>{children}</View>;
}

export function Pill({
  label,
  selected = false,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  const t = useDesignTokens();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => pillStyle(t, selected, { pressed })}
    >
      <Text style={pillTextStyle(t, selected)}>{label}</Text>
    </Pressable>
  );
}

export function SectionTitle({
  children,
  compact = false,
}: {
  children: React.ReactNode;
  /** Inside a Card the card's own gap spaces the title, so no extra bottom margin. */
  compact?: boolean;
}) {
  const t = useDesignTokens();
  return (
    <Text accessibilityRole="header" style={sectionTitleStyle(t, { compact })}>
      {children}
    </Text>
  );
}
