import React from "react";
import { Pressable, View } from "react-native";
import { Text, TextInput } from "@/components/app-text";
import { useColors } from "@/hooks/use-colors";
import { Icon, SettingPills } from "./home-parts";
import { styles } from "./home-styles";

export type IdSize = "fit" | "actual";
export type IdQuality = "standard" | "high";

export type IdPanelLabels = {
  wizard: string;
  wizardHint: string;
  front: string;
  back: string;
  advanced: string;
  size: string;
  fit: string;
  actual: string;
  margin: string;
  copies: string;
  quality: string;
  standard: string;
  high: string;
  preview: string;
  makePdf: string;
};

type IdCardPanelProps = {
  labels: IdPanelLabels;
  size: IdSize;
  onChangeSize: (value: IdSize) => void;
  margin: string;
  onChangeMargin: (value: string) => void;
  copies: string;
  onChangeCopies: (value: string) => void;
  quality: IdQuality;
  onChangeQuality: (value: IdQuality) => void;
  frontUri: string | null;
  backUri: string | null;
  /** Opens the full-screen ID card tool; every button of this panel leads there. */
  onOpenTool: () => void;
};

/** The "ID card" workspace: intro, front/back entry points, options, and the two actions. */
export function IdCardPanel({
  labels,
  size,
  onChangeSize,
  margin,
  onChangeMargin,
  copies,
  onChangeCopies,
  quality,
  onChangeQuality,
  frontUri,
  backUri,
  onOpenTool,
}: IdCardPanelProps) {
  const colors = useColors();
  const bothSides = Boolean(frontUri && backUri);
  const sideButton = (label: string) => (
    <Pressable
      onPress={onOpenTool}
      style={[styles.workspacePrimary, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}
    >
      <Icon name="photo-library" color={colors.primary} size={18} />
      <Text style={[styles.backButtonText, { color: colors.foreground }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={styles.workspacePanel} testID="id-card-panel">
      <View style={[styles.workspacePreviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Icon name="badge" color={colors.warning} size={28} />
        <Text style={[styles.workspacePreviewTitle, { color: colors.foreground }]}>{labels.wizard}</Text>
        <Text style={[styles.workspaceHint, { color: colors.muted }]}>{labels.wizardHint}</Text>
      </View>
      <View style={styles.workspaceSegmentRow}>
        {sideButton(labels.front)}
        {sideButton(labels.back)}
      </View>
      <View style={[styles.advancedCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.advancedTitle, { color: colors.foreground }]}>{labels.advanced}</Text>
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.size}</Text>
        <SettingPills
          values={[
            { value: "fit", label: labels.fit },
            { value: "actual", label: labels.actual },
          ]}
          selected={size}
          colors={colors}
          onSelect={(value) => onChangeSize(value as IdSize)}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.margin}</Text>
        <TextInput
          value={margin}
          onChangeText={onChangeMargin}
          keyboardType="decimal-pad"
          placeholder={labels.margin}
          placeholderTextColor={colors.muted}
          style={[styles.workspaceInput, { color: colors.foreground, borderColor: colors.border }]}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.copies}</Text>
        <TextInput
          value={copies}
          onChangeText={(value) => onChangeCopies(value.replace(/\D/g, ""))}
          keyboardType="number-pad"
          placeholder={labels.copies}
          placeholderTextColor={colors.muted}
          style={[styles.workspaceInput, { color: colors.foreground, borderColor: colors.border }]}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.quality}</Text>
        <SettingPills
          values={[
            { value: "standard", label: labels.standard },
            { value: "high", label: labels.high },
          ]}
          selected={quality}
          colors={colors}
          onSelect={(value) => onChangeQuality(value as IdQuality)}
        />
      </View>
      <Pressable onPress={onOpenTool} style={[styles.workspacePrimary, { backgroundColor: colors.primaryFill }]}>
        <Icon name="visibility" color="#fff" size={18} />
        <Text style={styles.printButtonText}>{labels.preview}</Text>
      </Pressable>
      <Pressable
        onPress={onOpenTool}
        disabled={!bothSides}
        style={[styles.workspacePrimary, { backgroundColor: bothSides ? colors.primaryFill : colors.border }]}
      >
        <Icon name="picture-as-pdf" color="#fff" size={18} />
        <Text style={styles.printButtonText}>{labels.makePdf}</Text>
      </Pressable>
    </View>
  );
}
