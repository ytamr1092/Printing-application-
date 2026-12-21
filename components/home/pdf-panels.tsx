import React from "react";
import { View } from "react-native";
import { Text } from "@/components/app-text";
import { useColors } from "@/hooks/use-colors";
import { Button, Card, Field, Pill, SectionTitle, Segmented } from "@/design-system/components";
import type { NumberFont } from "@/shared/pdf-encoding";
import type { PreviewKind } from "@/shared/preview";
import type { MediaTool } from "./media-tools-screen";
import type { NumberNumerals, NumberPosition, NumberVertical, NumberWhich } from "./home-types";
import { Icon, WorkspaceTile } from "./home-parts";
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
      <Card elevated={false}>
        <SectionTitle compact>{labels.advanced}</SectionTitle>
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.imageFit}</Text>
        <Segmented
          label={labels.imageFit}
          value={imageFit}
          onChange={onChangeImageFit}
          options={[
            { value: "contain", label: labels.contain },
            { value: "fill", label: labels.fill },
          ]}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.extractFormat}</Text>
        <Segmented
          label={labels.extractFormat}
          value={extractFormat}
          onChange={onChangeExtractFormat}
          options={[
            { value: "jpg", label: "JPG" },
            { value: "png", label: "PNG" },
          ]}
        />
      </Card>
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
    <Field
      value={String(values[key])}
      onChangeText={(text) => onChange({ [key]: text } as Partial<PdfNumberingValues>)}
      keyboardType={keyboardType}
      placeholder={placeholder}
      accessibilityLabel={placeholder}
      style={half ? styles.settingsInputHalf : undefined}
    />
  );
  const toggle = (label: string, on: boolean, onPress: () => void) => (
    <Pill label={`${label}: ${on ? "ON" : "OFF"}`} selected={on} onPress={onPress} />
  );
  return (
    <Card elevated={false} testID="pdf-numbering-card">
      <SectionTitle compact>{labels.numberingSettings}</SectionTitle>
      <Text style={[styles.workspaceHint, { color: colors.muted }]}>
        {file.name} · {file.pages} {isArabic ? "صفحة" : "pages"}
      </Text>
      <Field value={values.format} onChangeText={(text) => onChange({ format: text })} accessibilityLabel={labels.numberingSettings} />
      <Segmented
        label={labels.numberingSettings}
        value={values.position}
        onChange={(position) => onChange({ position })}
        options={[
          { value: "left", label: labels.numberLeft },
          { value: "center", label: labels.numberCenter },
          { value: "right", label: labels.numberRight },
        ]}
      />
      <Card elevated={false}>
        <SectionTitle compact>{labels.advanced}</SectionTitle>
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.orientation}</Text>
        <Segmented
          label={labels.orientation}
          value={values.vertical}
          onChange={(vertical) => onChange({ vertical })}
          options={[
            { value: "top", label: labels.numberTop },
            { value: "middle", label: labels.numberMiddle },
            { value: "bottom", label: labels.numberBottom },
          ]}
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
        <Segmented
          label={labels.numberWhich}
          value={values.which}
          onChange={(which) => onChange({ which })}
          options={[
            { value: "all", label: labels.numberAll },
            { value: "odd", label: labels.numberOdd },
            { value: "even", label: labels.numberEven },
          ]}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.numberNumerals}</Text>
        <Segmented
          label={labels.numberNumerals}
          value={values.numerals}
          onChange={(numerals) => onChange({ numerals })}
          options={[
            { value: "latin", label: "123" },
            { value: "indic", label: "١٢٣" },
            { value: "roman-u", label: "I II" },
            { value: "roman-l", label: "i ii" },
          ]}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.numberFont}</Text>
        <Segmented
          label={labels.numberFont}
          value={values.font}
          onChange={(font) => onChange({ font })}
          options={[
            { value: "helvetica", label: "Helvetica" },
            { value: "times", label: "Times" },
            { value: "courier", label: "Courier" },
          ]}
        />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {toggle(labels.numberBold, values.bold, () => onChange({ bold: !values.bold }))}
          {toggle(labels.numberMirror, values.mirror, () => onChange({ mirror: !values.mirror }))}
        </View>
      </Card>
      <Button title={labels.runNumbering} onPress={onRun} icon={<Icon name="format-list-numbered" color="#fff" size={18} />} />
    </Card>
  );
}
