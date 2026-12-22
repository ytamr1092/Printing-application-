import React from "react";
import { Pressable, View } from "react-native";
import { Text, TextInput } from "@/components/app-text";
import { FONT_SIZE } from "@/constants/typography";
import { useColors } from "@/hooks/use-colors";
import type { WorkflowResult } from "@/components/tool-workflow-screen";
import { Icon, SettingPills } from "./home-parts";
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
  const outlined = [styles.workspacePrimary, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }];
  const toggle = (label: string, on: boolean, onPress: () => void) => (
    <Pressable onPress={onPress} style={[styles.settingToggle, { borderColor: colors.border }]}>
      <Text style={{ color: on ? colors.primary : colors.muted, fontWeight: "800", fontSize: FONT_SIZE.secondary }}>
        {label}: {on ? labels.enabled : labels.disabled}
      </Text>
    </Pressable>
  );
  return (
    <View style={styles.workspacePanel} testID="scan-panel">
      {deviceSelector}
      <Pressable
        accessibilityRole="button"
        disabled={discovering}
        onPress={onRunDiagnosis}
        style={[
          styles.workspacePrimary,
          { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, opacity: discovering ? 0.6 : 1 },
        ]}
      >
        <Icon name="search" color={colors.foreground} size={18} />
        <Text style={[styles.printButtonText, { color: colors.foreground }]}>{labels.diagnosisTitle}</Text>
      </Pressable>
      {hasDiagnosisReport && (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={onShareDiagnosis}
            style={[styles.workspacePrimary, { backgroundColor: colors.surface, borderColor: colors.success, borderWidth: 1 }]}
          >
            <Icon name="share" color={colors.success} size={18} />
            <Text style={[styles.printButtonText, { color: colors.success }]}>{labels.diagnosisReportShare}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onCopyDiagnosis} style={outlined}>
            <Icon name="content-copy" color={colors.foreground} size={18} />
            <Text style={[styles.printButtonText, { color: colors.foreground }]}>{labels.diagnosisReportCopy}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClearDiagnosisHistory} style={outlined}>
            <Icon name="delete-outline" color={colors.muted} size={18} />
            <Text style={[styles.printButtonText, { color: colors.muted }]}>{labels.diagnosisHistoryClear}</Text>
          </Pressable>
        </>
      )}
      <Pressable
        accessibilityRole="button"
        disabled={processing}
        onPress={onImportScans}
        style={[
          styles.workspacePrimary,
          { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, opacity: processing ? 0.6 : 1 },
        ]}
      >
        <Icon name="search" color={colors.foreground} size={18} />
        <Text style={[styles.printButtonText, { color: colors.foreground }]}>{labels.importScans}</Text>
      </Pressable>
      <View style={[styles.advancedCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.advancedTitle, { color: colors.foreground }]}>{labels.advanced}</Text>
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.scanSource}</Text>
        <SettingPills
          values={[
            { value: "glass", label: labels.glass },
            { value: "adf", label: labels.adf },
          ]}
          selected={source}
          colors={colors}
          onSelect={(value) => onSelectSource(value as ScanSource)}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.outputFormat}</Text>
        <SettingPills
          values={[
            { value: "pdf", label: "PDF" },
            { value: "jpg", label: "JPG" },
            { value: "png", label: "PNG" },
          ]}
          selected={format}
          colors={colors}
          onSelect={(value) => onChangeFormat(value as ScanFormat)}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.dpi}</Text>
        <SettingPills
          values={[
            { value: "200", label: "200" },
            { value: "300", label: "300" },
            { value: "600", label: "600" },
          ]}
          selected={dpi}
          colors={colors}
          onSelect={onChangeDpi}
        />
        <Text style={[styles.settingLabel, { color: colors.muted }]}>{labels.colorMode}</Text>
        <SettingPills
          values={[
            { value: "color", label: labels.scanColor },
            { value: "bw", label: labels.scanBw },
          ]}
          selected={color}
          colors={colors}
          onSelect={(value) => onChangeColor(value as "color" | "bw")}
        />
        {toggle(labels.scanDuplex, duplex, onToggleDuplex)}
        {toggle(labels.deskew, deskew, onToggleDeskew)}
        {toggle(labels.removeBlanks, removeBlanks, onToggleRemoveBlanks)}
      </View>
      <View style={[styles.workspacePreviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Icon name="document-scanner" color={colors.success} size={26} />
        <Text style={[styles.workspacePreviewTitle, { color: colors.foreground }]}>{labels.scannerSettings}</Text>
        <Text style={[styles.workspaceHint, { color: colors.muted }]}>
          {labels.dpi}: {dpi} · {color === "color" ? labels.scanColor : labels.scanBw} · {labels.adf}:{" "}
          {adf ? labels.enabled : labels.disabled}
        </Text>
      </View>
      {pageCount > 0 && !reviewOpen ? (
        <Pressable
          accessibilityRole="button"
          onPress={onOpenReview}
          style={[styles.workspacePrimary, { backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 1 }]}
        >
          <Icon name="grid-view" color={colors.primary} size={18} />
          <Text style={[styles.printButtonText, { color: colors.primary }]}>
            {labels.scanReviewOpen} ({pageCount})
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        disabled={processing || !hasTarget}
        onPress={onStartScan}
        style={[styles.workspacePrimary, { backgroundColor: colors.success, opacity: processing || !hasTarget ? 0.6 : 1 }]}
      >
        <Icon name="document-scanner" color="#fff" size={18} />
        <Text style={styles.printButtonText}>{labels.startScan}</Text>
      </Pressable>
      {reportCard}
      {result ? (
        <View style={[styles.advancedCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.workspacePreviewTitle, { color: colors.success }]}>{result.title}</Text>
          {result.detail ? <Text style={[styles.workspaceHint, { color: colors.muted }]}>{result.detail}</Text> : null}
          <TextInput
            testID="scan-file-name"
            accessibilityLabel={labels.fileNameLabel}
            value={fileName}
            onChangeText={onChangeFileName}
            placeholder={labels.fileNameLabel}
            placeholderTextColor={colors.muted}
            autoCorrect={false}
            style={[styles.workspaceInput, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]}
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              onPress={onSave}
              style={[styles.workspacePrimary, { flex: 1, backgroundColor: colors.primaryFill }]}
            >
              <Icon name="save-alt" color="#fff" size={18} />
              <Text style={styles.printButtonText}>{labels.saveToDevice}</Text>
            </Pressable>
            {(result.uris?.length ?? 0) > 1 ? null : (
              <Pressable
                accessibilityRole="button"
                onPress={onShare}
                style={[styles.workspacePrimary, { flex: 1, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}
              >
                <Icon name="share" color={colors.primary} size={18} />
                <Text style={[styles.printButtonText, { color: colors.primary }]}>{labels.shareFile}</Text>
              </Pressable>
            )}
          </View>
          {onUseIn ? <TransferMenu targets={transferTargets} isArabic={isArabic} onSelect={onUseIn} colors={colors} /> : null}
        </View>
      ) : null}
    </View>
  );
}
