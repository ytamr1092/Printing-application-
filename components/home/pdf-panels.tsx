import React from "react";
import { Pressable, View } from "react-native";
import { Text, TextInput } from "@/components/app-text";
import { FONT_SIZE } from "@/constants/typography";
import { useColors } from "@/hooks/use-colors";
import type { NumberFont } from "@/shared/pdf-encoding";
import type { PreviewKind } from "@/shared/preview";
import type { MediaTool } from "./media-tools-screen";
import type { NumberNumerals, NumberPosition, NumberVertical, NumberWhich } from "./home-types";
import { Icon, SettingPills, WorkspaceTile } from "./home-parts";
import { styles } from "./home-styles";

export type PdfToolsLabels = {
  merge: string;
  mergeHint: string;
  images: string;
  imagesHint: string;
  extract: string;
  extractHint: string;
  numbering: string;
  numberingHint: string;
  pageEditor: string;
  pageEditorHint: string;
  advanced: string;
  imageFit: string;
  contain: string;
  fill: string;
  extractFormat: string;
};

type PdfToolsPanelProps = {
  labels: PdfToolsLabels;
  isArabic: boolean;
  onStartTool: (kind: PreviewKind) => void;
  onOpenMediaTool: (tool: MediaTool) => void;
  imageFit: "contain" | "fill";
  onChangeImageFit: (value: "contain" | "fill") => void;
  extractFormat: "jpg" | "png";
  onChangeExtractFormat: (value: "jpg" | "png") => void;
};

/** The "PDF" workspace: one tile per PDF tool, then the image-fit and extract-format defaults. */
export function PdfToolsPanel({
  labels,
  isArabic,
  onStartTool,
  onOpenMediaTool,
  imageFit,
  onChangeImageFit,
  extractFormat,
  onChangeExtractFormat,
}: PdfToolsPanelProps) {
  const colors = useColors();
  const tr = (ar: string, en: string) => (isArabic ? ar : en);
  return (
    <>
      <View style={styles.workspaceGrid} testID="pdf-tools-grid">
        <WorkspaceTile icon="merge-type" title={labels.merge} hint={labels.mergeHint} color={colors.primary} onPress={() => onStartTool("merge")} colors={colors} />
        <WorkspaceTile icon="photo-library" title={labels.images} hint={labels.imagesHint} color={colors.accent} onPress={() => onStartTool("images")} colors={colors} />
        <WorkspaceTile icon="photo-filter" title={labels.extract} hint={labels.extractHint} color={colors.warning} onPress={() => onStartTool("extract")} colors={colors} />
        <WorkspaceTile icon="format-list-numbered" title={labels.numbering} hint={labels.numberingHint} color={colors.accentBright} onPress={() => onStartTool("numbering")} colors={colors} />
        <WorkspaceTile icon="view-list" title={labels.pageEditor} hint={labels.pageEditorHint} color={colors.primary} onPress={() => onStartTool("pages")} colors={colors} />
        <WorkspaceTile
          icon="compress"
          title={tr("ضغط PDF", "Compress PDF")}
          hint={tr("تصغير حجم الملف", "Make the file smaller")}
          color={colors.warning}
          onPress={() => onOpenMediaTool("compress")}
          colors={colors}
        />
        <WorkspaceTile
          icon="transform"
          title={tr("تحويل الصور", "Convert images")}
          hint={tr("PNG و JPG وتصغير الأبعاد", "PNG, JPG and resizing")}
          color={colors.accent}
          onPress={() => onOpenMediaTool("convert")}
          colors={colors}
        />
        <WorkspaceTile
          icon="description"
          title={tr("PDF إلى Word", "PDF to Word")}
          hint={tr("ملف docx بنفس الشكل", "A .docx that looks the same")}
          color={colors.primary}
          onPress={() => onOpenMediaTool("toword")}
          colors={colors}
        />
        <WorkspaceTile
          icon="slideshow"
          title={tr("PDF إلى PowerPoint", "PDF to PowerPoint")}
          hint={tr("شريحة لكل صفحة", "One slide per page")}
          color={colors.accent}
          onPress={() => onOpenMediaTool("topptx")}
          colors={colors}
        />
      </View>
      <View style={[styles.advancedCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.advancedTitle, { color: colors.foreground }]}>{labels.advanced}</Text>
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.imageFit}</Text>
        <SettingPills
          values={[
            { value: "contain", label: labels.contain },
            { value: "fill", label: labels.fill },
          ]}
          selected={imageFit}
          colors={colors}
          onSelect={(value) => onChangeImageFit(value as "contain" | "fill")}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.extractFormat}</Text>
        <SettingPills
          values={[
            { value: "jpg", label: "JPG" },
            { value: "png", label: "PNG" },
          ]}
          selected={extractFormat}
          colors={colors}
          onSelect={(value) => onChangeExtractFormat(value as "jpg" | "png")}
        />
      </View>
    </>
  );
}

export type PdfNumberingLabels = {
  numberingSettings: string;
  numberLeft: string;
  numberCenter: string;
  numberRight: string;
  advanced: string;
  orientation: string;
  numberTop: string;
  numberMiddle: string;
  numberBottom: string;
  numberMargin: string;
  numberSize: string;
  numberFrom: string;
  numberTo: string;
  numberStart: string;
  numberWhich: string;
  numberAll: string;
  numberOdd: string;
  numberEven: string;
  numberNumerals: string;
  numberFont: string;
  numberBold: string;
  numberMirror: string;
  runNumbering: string;
};

export type PdfNumberingValues = {
  format: string;
  position: NumberPosition;
  vertical: NumberVertical;
  margin: string;
  size: string;
  from: string;
  to: string;
  start: string;
  which: NumberWhich;
  numerals: NumberNumerals;
  font: NumberFont;
  bold: boolean;
  mirror: boolean;
};

type PdfNumberingCardProps = {
  labels: PdfNumberingLabels;
  isArabic: boolean;
  file: { name: string; pages: number };
  values: PdfNumberingValues;
  onChange: (patch: Partial<PdfNumberingValues>) => void;
  onRun: () => void;
};

/** Numbering options for the PDF picked in the PDF workspace, with the run button. */
export function PdfNumberingCard({ labels, isArabic, file, values, onChange, onRun }: PdfNumberingCardProps) {
  const colors = useColors();
  const input = (
    key: keyof PdfNumberingValues,
    placeholder: string,
    keyboardType: "decimal-pad" | "number-pad",
    half = false,
  ) => (
    <TextInput
      value={String(values[key])}
      onChangeText={(text) => onChange({ [key]: text } as Partial<PdfNumberingValues>)}
      keyboardType={keyboardType}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      style={[
        styles.workspaceInput,
        half ? styles.settingsInputHalf : null,
        { color: colors.foreground, borderColor: colors.border },
      ]}
    />
  );
  const toggle = (label: string, on: boolean, onPress: () => void) => (
    <Pressable onPress={onPress} style={[styles.settingToggle, { borderColor: colors.border }]}>
      <Text style={{ color: on ? colors.primary : colors.muted, fontWeight: "800", fontSize: FONT_SIZE.secondary }}>
        {label}: {on ? "ON" : "OFF"}
      </Text>
    </Pressable>
  );
  const positionLabel = (value: NumberPosition) =>
    value === "left" ? labels.numberLeft : value === "center" ? labels.numberCenter : labels.numberRight;
  return (
    <View
      testID="pdf-numbering-card"
      style={[styles.workspacePreviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text style={[styles.workspacePreviewTitle, { color: colors.foreground }]}>{labels.numberingSettings}</Text>
      <Text style={[styles.workspaceHint, { color: colors.muted }]}>
        {file.name} · {file.pages} {isArabic ? "صفحة" : "pages"}
      </Text>
      <TextInput
        value={values.format}
        onChangeText={(text) => onChange({ format: text })}
        style={[
          styles.workspaceInput,
          { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border },
        ]}
      />
      <View style={styles.workspaceSegmentRow}>
        {(["left", "center", "right"] as NumberPosition[]).map((value) => (
          <Pressable
            key={value}
            onPress={() => onChange({ position: value })}
            style={[
              styles.workspaceSegment,
              {
                backgroundColor: values.position === value ? colors.primaryFill : colors.background,
                borderColor: colors.border,
              },
            ]}
          >
            <Text
              style={{
                color: values.position === value ? "#fff" : colors.foreground,
                fontSize: FONT_SIZE.secondary,
                fontWeight: "800",
              }}
            >
              {positionLabel(value)}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={[styles.advancedCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
        <Text style={[styles.advancedTitle, { color: colors.foreground }]}>{labels.advanced}</Text>
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.orientation}</Text>
        <SettingPills
          values={[
            { value: "top", label: labels.numberTop },
            { value: "middle", label: labels.numberMiddle },
            { value: "bottom", label: labels.numberBottom },
          ]}
          selected={values.vertical}
          colors={colors}
          onSelect={(value) => onChange({ vertical: value as NumberVertical })}
        />
        <View style={styles.settingsInputRow}>
          {input("margin", labels.numberMargin, "decimal-pad", true)}
          {input("size", labels.numberSize, "decimal-pad", true)}
        </View>
        <View style={styles.settingsInputRow}>
          {input("from", labels.numberFrom, "number-pad", true)}
          {input("to", labels.numberTo, "number-pad", true)}
        </View>
        {input("start", labels.numberStart, "number-pad")}
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.numberWhich}</Text>
        <SettingPills
          values={[
            { value: "all", label: labels.numberAll },
            { value: "odd", label: labels.numberOdd },
            { value: "even", label: labels.numberEven },
          ]}
          selected={values.which}
          colors={colors}
          onSelect={(value) => onChange({ which: value as NumberWhich })}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.numberNumerals}</Text>
        <SettingPills
          values={[
            { value: "latin", label: "123" },
            { value: "indic", label: "١٢٣" },
            { value: "roman-u", label: "I II" },
            { value: "roman-l", label: "i ii" },
          ]}
          selected={values.numerals}
          colors={colors}
          onSelect={(value) => onChange({ numerals: value as NumberNumerals })}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.numberFont}</Text>
        <SettingPills
          values={[
            { value: "helvetica", label: "Helvetica" },
            { value: "times", label: "Times" },
            { value: "courier", label: "Courier" },
          ]}
          selected={values.font}
          colors={colors}
          onSelect={(value) => onChange({ font: value as NumberFont })}
        />
        {toggle(labels.numberBold, values.bold, () => onChange({ bold: !values.bold }))}
        {toggle(labels.numberMirror, values.mirror, () => onChange({ mirror: !values.mirror }))}
      </View>
      <Pressable onPress={onRun} style={[styles.workspacePrimary, { backgroundColor: colors.primaryFill }]}>
        <Icon name="format-list-numbered" color="#fff" size={18} />
        <Text style={styles.printButtonText}>{labels.runNumbering}</Text>
      </Pressable>
    </View>
  );
}
