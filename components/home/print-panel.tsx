import React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "@/components/app-text";
import { FONT_SIZE } from "@/constants/typography";
import { useColors } from "@/hooks/use-colors";
import type { PrintScale } from "@/shared/advanced-settings";
import type { PaperOption } from "@/shared/print-options";
import { Icon, SettingPills, WorkspaceTile } from "./home-parts";
import { styles } from "./home-styles";

export type PrintPanelLabels = {
  chooseFile: string;
  printHint: string;
  paper: string;
  portrait: string;
  landscape: string;
  duplex: string;
  oneSided: string;
  advanced: string;
  copies: string;
  pageRange: string;
  colorMode: string;
  color: string;
  bw: string;
  scale: string;
  fitPage: string;
  actualSize: string;
  fillPage: string;
  duplexEdge: string;
  longEdge: string;
  shortEdge: string;
  margins: string;
  collate: string;
  previewPrint: string;
};

type PrintPanelProps = {
  labels: PrintPanelLabels;
  isArabic: boolean;
  /** Printer discovery list; rendered as given so the panel stays independent of the network code. */
  deviceSelector: React.ReactNode;
  paperOptions: PaperOption[];
  selectedPaper: string;
  onSelectPaper: (id: string) => void;
  /** Name of the chosen paper shown in the summary line under "Preview". */
  paperName: string;
  weights: readonly string[];
  selectedWeight: string;
  onSelectWeight: (value: string) => void;
  orientation: "portrait" | "landscape";
  onSelectOrientation: (value: "portrait" | "landscape") => void;
  duplex: boolean;
  onToggleDuplex: () => void;
  duplexEdge: "long" | "short";
  onChangeDuplexEdge: (value: "long" | "short") => void;
  copies: string;
  onChangeCopies: (value: string) => void;
  pages: string;
  onChangePages: (value: string) => void;
  colorMode: "color" | "bw";
  onChangeColorMode: (value: "color" | "bw") => void;
  scale: PrintScale;
  onChangeScale: (value: PrintScale) => void;
  margins: string;
  onChangeMargins: (value: string) => void;
  collate: boolean;
  onToggleCollate: () => void;
  /** Opens the full-screen print tool; the file tile and the preview button lead there. */
  onOpenTool: () => void;
};

/** The "Print" workspace: file entry, printers, paper and layout choices, and the preview card. */
export function PrintPanel({
  labels,
  isArabic,
  deviceSelector,
  paperOptions,
  selectedPaper,
  onSelectPaper,
  paperName,
  weights,
  selectedWeight,
  onSelectWeight,
  orientation,
  onSelectOrientation,
  duplex,
  onToggleDuplex,
  duplexEdge,
  onChangeDuplexEdge,
  copies,
  onChangeCopies,
  pages,
  onChangePages,
  colorMode,
  onChangeColorMode,
  scale,
  onChangeScale,
  margins,
  onChangeMargins,
  collate,
  onToggleCollate,
  onOpenTool,
}: PrintPanelProps) {
  const colors = useColors();
  const segment = (active: boolean) => [
    styles.workspaceSegment,
    { backgroundColor: active ? colors.primaryFill : colors.surface, borderColor: colors.border },
  ];
  const segmentText = (active: boolean, extra?: object) => ({
    color: active ? "#fff" : colors.foreground,
    fontSize: FONT_SIZE.secondary,
    fontWeight: "800" as const,
    ...extra,
  });
  return (
    <View style={styles.workspacePanel} testID="print-panel">
      <WorkspaceTile
        icon="folder-open"
        title={labels.chooseFile}
        hint={labels.printHint}
        color={colors.primary}
        onPress={onOpenTool}
        colors={colors}
      />
      {deviceSelector}
      <Text style={[styles.workspacePreviewTitle, { color: colors.foreground }]}>{labels.paper}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
        {paperOptions.map((option) => (
          <Pressable key={option.id} onPress={() => onSelectPaper(option.id)} style={segment(selectedPaper === option.id)}>
            <Text style={segmentText(selectedPaper === option.id)}>{isArabic ? option.ar : option.en}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.workspaceSegmentRow}>
        {weights.map((value) => (
          <Pressable key={value} onPress={() => onSelectWeight(value)} style={segment(selectedWeight === value)}>
            <Text style={segmentText(selectedWeight === value)}>{value}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.workspaceSegmentRow}>
        {(["portrait", "landscape"] as const).map((value) => (
          <Pressable key={value} onPress={() => onSelectOrientation(value)} style={segment(orientation === value)}>
            <Text style={segmentText(orientation === value)}>
              {value === "portrait" ? labels.portrait : labels.landscape}
            </Text>
          </Pressable>
        ))}
      </View>
      <Pressable onPress={onToggleDuplex} style={segment(duplex)}>
        <Text style={segmentText(duplex, { textAlign: "center" })}>{duplex ? labels.duplex : labels.oneSided}</Text>
      </Pressable>
      <View style={[styles.advancedCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
        <Text style={[styles.advancedTitle, { color: colors.foreground }]}>{labels.advanced}</Text>
        <TextInput
          value={copies}
          onChangeText={onChangeCopies}
          keyboardType="number-pad"
          placeholder={labels.copies}
          placeholderTextColor={colors.muted}
          style={[styles.workspaceInput, { color: colors.foreground, borderColor: colors.border }]}
        />
        <TextInput
          value={pages}
          onChangeText={onChangePages}
          placeholder={`${labels.pageRange} — 1-3,5`}
          placeholderTextColor={colors.muted}
          style={[styles.workspaceInput, { color: colors.foreground, borderColor: colors.border }]}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.colorMode}</Text>
        <SettingPills
          values={[
            { value: "color", label: labels.color },
            { value: "bw", label: labels.bw },
          ]}
          selected={colorMode}
          colors={colors}
          onSelect={(value) => onChangeColorMode(value as "color" | "bw")}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.scale}</Text>
        <SettingPills
          values={[
            { value: "fit", label: labels.fitPage },
            { value: "actual", label: labels.actualSize },
            { value: "fill", label: labels.fillPage },
          ]}
          selected={scale}
          colors={colors}
          onSelect={(value) => onChangeScale(value as PrintScale)}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.duplexEdge}</Text>
        <SettingPills
          values={[
            { value: "long", label: labels.longEdge },
            { value: "short", label: labels.shortEdge },
          ]}
          selected={duplexEdge}
          colors={colors}
          onSelect={(value) => onChangeDuplexEdge(value as "long" | "short")}
        />
        <TextInput
          value={margins}
          onChangeText={onChangeMargins}
          keyboardType="decimal-pad"
          placeholder={labels.margins}
          placeholderTextColor={colors.muted}
          style={[styles.workspaceInput, { color: colors.foreground, borderColor: colors.border }]}
        />
        <Pressable onPress={onToggleCollate} style={[styles.settingToggle, { borderColor: colors.border }]}>
          <Text style={{ color: collate ? colors.primary : colors.muted, fontWeight: "800", fontSize: FONT_SIZE.secondary }}>
            {labels.collate}: {collate ? "ON" : "OFF"}
          </Text>
        </Pressable>
      </View>
      <View style={[styles.workspacePreviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Icon name="visibility" color={colors.primary} size={24} />
        <Text style={[styles.workspacePreviewTitle, { color: colors.foreground }]}>{labels.previewPrint}</Text>
        <Text style={[styles.workspaceHint, { color: colors.muted }]}>
          {paperName} · {selectedWeight} · {colorMode === "color" ? labels.color : labels.bw} ·{" "}
          {duplex ? labels.duplex : labels.oneSided}
        </Text>
        <Pressable onPress={onOpenTool} style={[styles.workspacePrimary, { backgroundColor: colors.primaryFill }]}>
          <Text style={styles.printButtonText}>{labels.previewPrint}</Text>
        </Pressable>
      </View>
    </View>
  );
}
