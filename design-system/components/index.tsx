import React from "react";
import { Pressable, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import { Text, TextInput } from "@/components/app-text";
import { useContentLayout } from "@/hooks/use-content-layout";
import { useDesignTokens } from "../use-design-tokens";
import {
  buttonStyle,
  buttonTextStyle,
  cardStyle,
  pillStyle,
  pillTextStyle,
  fieldStyle,
  segmentStyle,
  segmentTextStyle,
  segmentedStyle,
  sectionHeaderRowStyle,
  sectionHeaderRuleStyle,
  sectionHeaderTextStyle,
  sectionTitleStyle,
  tileGridStyle,
  tileHintStyle,
  tileIconStyle,
  tileStyle,
  tileTitleStyle,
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
  testID,
}: {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Cards that sit on a flat screen (Settings) turn the shadow off. */
  elevated?: boolean;
}) {
  const t = useDesignTokens();
  return (
    <View testID={testID} style={[cardStyle(t, { elevated }), style]}>
      {children}
    </View>
  );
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

export function Field(props: TextInputProps) {
  const t = useDesignTokens();
  return (
    <TextInput
      placeholderTextColor={t.component.field.placeholder}
      {...props}
      style={[fieldStyle(t), props.style]}
    />
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  const t = useDesignTokens();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={segmentedStyle(t)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={segmentStyle(t, selected)}
          >
            <Text numberOfLines={1} style={segmentTextStyle(t, selected)}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Big home-screen heading with the short accent rule beside it. */
export function SectionHeader({ children }: { children: React.ReactNode }) {
  const t = useDesignTokens();
  return (
    <View style={sectionHeaderRowStyle(t)}>
      <Text accessibilityRole="header" style={sectionHeaderTextStyle(t)}>
        {children}
      </Text>
      <View style={sectionHeaderRuleStyle(t)} />
    </View>
  );
}

/** Wrapping two-column grid that starts at the reading start. */
export function TileGrid({ children }: { children: React.ReactNode }) {
  const t = useDesignTokens();
  return <View style={tileGridStyle(t)}>{children}</View>;
}

/** Quick-action tile: tinted card with an icon, a title and a one-line hint. */
export function Tile({
  title,
  hint,
  tint,
  icon,
  onPress,
}: {
  title: string;
  hint: string;
  /** A #RRGGBB palette colour; the card and icon box are soft tints of it. */
  tint: string;
  icon: React.ReactNode;
  onPress: () => void;
}) {
  const t = useDesignTokens();
  const { tileWidth } = useContentLayout();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${hint}`}
      onPress={onPress}
      style={({ pressed }) => ({ ...tileStyle(t, tint, { pressed }), width: tileWidth })}
    >
      <View style={tileIconStyle(t, tint)}>{icon}</View>
      <Text style={tileTitleStyle(t)}>{title}</Text>
      <Text numberOfLines={1} style={tileHintStyle(t)}>
        {hint}
      </Text>
    </Pressable>
  );
}
