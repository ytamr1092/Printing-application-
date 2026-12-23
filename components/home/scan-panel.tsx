import React from "react";
import { View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Card, Field, Pill, SectionTitle, Segmented } from "@/design-system/components";
import { useColors } from "@/hooks/use-colors";
import type { WorkflowResult } from "@/components/tool-workflow-screen";
import { Icon } from "./home-parts";
import { TransferMenu } from "./transfer-menu";
import type { TransferTarget } from "@/shared/media-tools";
import { styles } from "./home-styles";

export type ScanPanelLabels = {
  diagnosisTitle: string;
  diagnosisReportShare: string;
  diagnosisReportCopy: string;
  diagnosisHistoryClear: string;
  importScans: string;
  advanced: string;
  scanSource: string;
  glass: string;
  adf: string;
  outputFormat: string;
  scanDuplex: string;
  deskew: string;
  removeBlanks: string;
  enabled: string;
  disabled: string;
  scannerSettings: string;
  dpi: string;
  colorMode: string;
  scanColor: string;
  scanBw: string;
  scanReviewOpen: string;
  startScan: string;
  fileNameLabel: string;
  saveToDevice: string;
  shareFile: string;
};

export type ScanFormat = "pdf" | "jpg" | "png";
export type ScanSource = "glass" | "adf";

type ScanPanelProps = {
  labels: ScanPanelLabels;
  isArabic: boolean;
  /** Scanner discovery list, rendered as given. */
  deviceSelector: React.ReactNode;
  /** The scan report card (or null); rendered between the start button and the result. */
  reportCard: React.ReactNode;
  discovering: boolean;
  onRunDiagnosis: () => void;
  hasDiagnosisReport: boolean;
  onShareDiagnosis: () => void;
  onCopyDiagnosis: () => void;
  onClearDiagnosisHistory: () => void;
  processing: boolean;
  onImportScans: () => void;
  source: ScanSource;
  onSelectSource: (value: ScanSource) => void;
  format: ScanFormat;
  onChangeFormat: (value: ScanFormat) => void;
  duplex: boolean;
  onToggleDuplex: () => void;
  deskew: boolean;
  onToggleDeskew: () => void;
  removeBlanks: boolean;
  onToggleRemoveBlanks: () => void;
  dpi: string;
  onChangeDpi: (value: string) => void;
  color: "color" | "bw";
  onChangeColor: (value: "color" | "bw") => void;
  adf: boolean;
  /** Pages already scanned; the review button shows while some exist and review is closed. */
  pageCount: number;
  reviewOpen: boolean;
  onOpenReview: () => void;
  hasTarget: boolean;
  onStartScan: () => void;
  result: WorkflowResult | null;
  /** Tools the finished scan can be sent to (empty hides the menu). */
  transferTargets?: TransferTarget[];
  onUseIn?: (target: TransferTarget) => void;
  fileName: string;
  onChangeFileName: (value: string) => void;
  onSave: () => void;
  onShare: () => void;
};

/** The "Scan" workspace: scanner list, diagnosis, import, scan options, summary, start and the finished result. */
export function ScanPanel({
  labels,
  isArabic,
  deviceSelector,
  reportCard,
  discovering,
  onRunDiagnosis,
  hasDiagnosisReport,
  onShareDiagnosis,
  onCopyDiagnosis,
  onClearDiagnosisHistory,
  processing,
  onImportScans,
  source,
  onSelectSource,
  format,
  onChangeFormat,
  duplex,
  onToggleDuplex,
  deskew,
  onToggleDeskew,
  removeBlanks,
  onToggleRemoveBlanks,
  dpi,
  onChangeDpi,
  color,
  onChangeColor,
  adf,
  pageCount,
  reviewOpen,
  onOpenReview,
  hasTarget,
  onStartScan,
  result,
  transferTargets = [],
  onUseIn,
  fileName,
  onChangeFileName,
  onSave,
  onShare,
}: ScanPanelProps) {
  const colors = useColors();
  const toggle = (label: string, on: boolean, onPress: () => void) => (
    <Pill label={`${label}: ${on ? labels.enabled : labels.disabled}`} selected={on} onPress={onPress} />
  );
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
    <View style={styles.workspacePanel} testID="scan-panel">
      {deviceSelector}
      <Button variant="quiet" title={labels.diagnosisTitle} disabled={discovering} onPress={onRunDiagnosis} icon={<Icon name="search" color={colors.foreground} size={18} />} />
      {hasDiagnosisReport && (
        <>
          <Button variant="quiet" title={labels.diagnosisReportShare} onPress={onShareDiagnosis} icon={<Icon name="share" color={colors.success} size={18} />} />
          <Button variant="quiet" title={labels.diagnosisReportCopy} onPress={onCopyDiagnosis} icon={<Icon name="content-copy" color={colors.foreground} size={18} />} />
          <Button variant="quiet" title={labels.diagnosisHistoryClear} onPress={onClearDiagnosisHistory} icon={<Icon name="delete-outline" color={colors.muted} size={18} />} />
        </>
      )}
      <Button variant="quiet" title={labels.importScans} disabled={processing} onPress={onImportScans} icon={<Icon name="search" color={colors.foreground} size={18} />} />
      <Card>
        <SectionTitle compact>{labels.advanced}</SectionTitle>
        {choice<ScanSource>(labels.scanSource, [
          { value: "glass", label: labels.glass },
          { value: "adf", label: labels.adf },
        ], source, onSelectSource)}
        {choice<ScanFormat>(labels.outputFormat, [
          { value: "pdf", label: "PDF" },
          { value: "jpg", label: "JPG" },
          { value: "png", label: "PNG" },
        ], format, onChangeFormat)}
        {choice(labels.dpi, [
          { value: "200", label: "200" },
          { value: "300", label: "300" },
          { value: "600", label: "600" },
        ], dpi, onChangeDpi)}
        {choice<"color" | "bw">(labels.colorMode, [
          { value: "color", label: labels.scanColor },
          { value: "bw", label: labels.scanBw },
        ], color, onChangeColor)}
        {toggle(labels.scanDuplex, duplex, onToggleDuplex)}
        {toggle(labels.deskew, deskew, onToggleDeskew)}
        {toggle(labels.removeBlanks, removeBlanks, onToggleRemoveBlanks)}
      </Card>
      <Card>
        <Icon name="document-scanner" color={colors.success} size={26} />
        <Text style={[styles.workspacePreviewTitle, { color: colors.foreground }]}>{labels.scannerSettings}</Text>
        <Text style={[styles.workspaceHint, { color: colors.muted }]}>
          {labels.dpi}: {dpi} · {color === "color" ? labels.scanColor : labels.scanBw} · {labels.adf}:{" "}
          {adf ? labels.enabled : labels.disabled}
        </Text>
      </Card>
      {pageCount > 0 && !reviewOpen ? (
        <Button variant="quiet" title={`${labels.scanReviewOpen} (${pageCount})`} onPress={onOpenReview} icon={<Icon name="grid-view" color={colors.primary} size={18} />} />
      ) : null}
      <Button title={labels.startScan} disabled={processing || !hasTarget} onPress={onStartScan} icon={<Icon name="document-scanner" color="#fff" size={18} />} />
      {reportCard}
      {result ? (
        <Card>
          <Text style={[styles.workspacePreviewTitle, { color: colors.success }]}>{result.title}</Text>
          {result.detail ? <Text style={[styles.workspaceHint, { color: colors.muted }]}>{result.detail}</Text> : null}
          <Field
            testID="scan-file-name"
            accessibilityLabel={labels.fileNameLabel}
            value={fileName}
            onChangeText={onChangeFileName}
            placeholder={labels.fileNameLabel}
            autoCorrect={false}
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button title={labels.saveToDevice} onPress={onSave} icon={<Icon name="save-alt" color="#fff" size={18} />} />
            </View>
            {(result.uris?.length ?? 0) > 1 ? null : (
              <View style={{ flex: 1 }}>
                <Button variant="quiet" title={labels.shareFile} onPress={onShare} icon={<Icon name="share" color={colors.primary} size={18} />} />
              </View>
            )}
          </View>
          {onUseIn ? <TransferMenu targets={transferTargets} isArabic={isArabic} onSelect={onUseIn} colors={colors} /> : null}
        </Card>
      ) : null}
    </View>
  );
}
