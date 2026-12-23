import React from "react";
import { ScrollView, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Card, Field, Pill, SectionTitle, Segmented } from "@/design-system/components";
import { useColors } from "@/hooks/use-colors";
import type { PrintScale } from "@/shared/advanced-settings";
import type { PaperOption } from "@/shared/print-options";
import { Icon, WorkspaceTile } from "./home-parts";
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
  const choice = <T extends string>(
    label: string,
    options: { value: T; label: string }[],
    value: T,
    onChange: (value: T) => void,
  ) => (
    <>
      <Text style={[styles.settingLabel, { color: colors.muted }]}>{label}</Text>
      <Segmented label={label} options={options} value={value} onChange={onChange} />
    </>
  );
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
      <SectionTitle>{labels.paper}</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
        {paperOptions.map((option) => (
          <Pill
            key={option.id}
            label={isArabic ? option.ar : option.en}
            selected={selectedPaper === option.id}
            onPress={() => onSelectPaper(option.id)}
          />
        ))}
      </ScrollView>
      <Segmented label={labels.paper} options={weights.map((value) => ({ value, label: value }))} value={selectedWeight} onChange={onSelectWeight} />
      <Segmented<"portrait" | "landscape">
        label={`${labels.portrait} / ${labels.landscape}`}
        options={[
          { value: "portrait", label: labels.portrait },
          { value: "landscape", label: labels.landscape },
        ]}
        value={orientation}
        onChange={onSelectOrientation}
      />
      <Pill label={duplex ? labels.duplex : labels.oneSided} selected={duplex} onPress={onToggleDuplex} />
      <Card>
        <SectionTitle compact>{labels.advanced}</SectionTitle>
        <Field value={copies} onChangeText={onChangeCopies} keyboardType="number-pad" placeholder={labels.copies} />
        <Field value={pages} onChangeText={onChangePages} placeholder={`${labels.pageRange} — 1-3,5`} />
        {choice<"color" | "bw">(labels.colorMode, [
          { value: "color", label: labels.color },
          { value: "bw", label: labels.bw },
        ], colorMode, onChangeColorMode)}
        {choice<PrintScale>(labels.scale, [
          { value: "fit", label: labels.fitPage },
          { value: "actual", label: labels.actualSize },
          { value: "fill", label: labels.fillPage },
        ], scale, onChangeScale)}
        {choice<"long" | "short">(labels.duplexEdge, [
          { value: "long", label: labels.longEdge },
          { value: "short", label: labels.shortEdge },
        ], duplexEdge, onChangeDuplexEdge)}
        <Field value={margins} onChangeText={onChangeMargins} keyboardType="decimal-pad" placeholder={labels.margins} />
        <Pill label={`${labels.collate}: ${collate ? "ON" : "OFF"}`} selected={collate} onPress={onToggleCollate} />
      </Card>
      <Card>
        <Icon name="visibility" color={colors.primary} size={24} />
        <Text style={[styles.workspacePreviewTitle, { color: colors.foreground }]}>{labels.previewPrint}</Text>
        <Text style={[styles.workspaceHint, { color: colors.muted }]}>
          {paperName} · {selectedWeight} · {colorMode === "color" ? labels.color : labels.bw} ·{" "}
          {duplex ? labels.duplex : labels.oneSided}
        </Text>
        <Button title={labels.previewPrint} onPress={onOpenTool} />
      </Card>
    </View>
  );
}
