import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Text, TextInput } from "@/components/app-text";
import { FONT_SIZE } from "@/constants/typography";
import type { ThemeColorPalette } from "@/constants/theme";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { copy } from "@/shared/copy";
import type { ScanAttemptInput, ScanUserObservations, ScanVerdict } from "@/shared/scan-diagnostics";

/**
 * The scan attempt as the person sees it: what happened in one line, the one next
 * step, three questions only they can answer, and the buttons that get the whole
 * report off the phone in one tap. It is shown after a failure and after a
 * success, because a success is worth recording too.
 */
export type ScanReportState = {
  input: ScanAttemptInput;
  verdict: ScanVerdict;
  text: string;
};

export function ScanReportCard({
  report,
  observations,
  onObservationsChange,
  onCopy,
  onShare,
  colors,
  isArabic,
}: {
  report: ScanReportState;
  observations: ScanUserObservations;
  onObservationsChange: (next: ScanUserObservations) => void;
  onCopy: () => void;
  onShare: () => void;
  colors: ThemeColorPalette;
  isArabic: boolean;
}) {
  const text = copy[isArabic ? "ar" : "en"];
  const [showDetails, setShowDetails] = useState(false);
  const { verdict } = report;
  const tone =
    verdict.severity === "success" ? colors.success : verdict.severity === "partial" ? colors.warning : colors.error;
  const headline = isArabic ? verdict.headline.ar : verdict.headline.en;
  const nextStep = isArabic ? verdict.nextStep.ar : verdict.nextStep.en;
  const rowDirection = isArabic ? "row-reverse" : "row";
  const align = isArabic ? "right" : "left";

  const toggles: { key: keyof ScanUserObservations; label: string }[] = [
    { key: "paperPulled", label: text.scanReportQPaperPulled },
    { key: "panelChangedByItself", label: text.scanReportQPanelChanged },
    { key: "startedFromPanel", label: text.scanReportQStartedFromPanel },
  ];

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: tone,
        borderWidth: 1,
        borderRadius: 14,
        padding: 14,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: rowDirection, alignItems: "center", gap: 8 }}>
        <MaterialIcons
          name={verdict.severity === "success" ? "check-circle" : verdict.severity === "partial" ? "error-outline" : "report"}
          color={tone}
          size={20}
        />
        <Text style={{ color: tone, fontSize: FONT_SIZE.body, fontWeight: "600", flex: 1, textAlign: align }}>
          {text.scanReportTitle} · {headline}
        </Text>
      </View>
      <Text style={{ color: colors.foreground, fontSize: FONT_SIZE.caption, textAlign: align, lineHeight: 20 }}>
        {nextStep}
      </Text>
      <Text style={{ color: colors.muted, fontSize: FONT_SIZE.caption, textAlign: align }}>
        {verdict.outcome} · {report.input.pages.length} {isArabic ? "صفحة" : "page(s)"} · {report.input.durationMs}ms
      </Text>

      <View style={{ gap: 6 }}>
        <Text style={{ color: colors.muted, fontSize: FONT_SIZE.caption, textAlign: align }}>{text.scanReportHelp}</Text>
        {toggles.map((toggle) => {
          const checked = observations[toggle.key] === true;
          return (
            <Pressable
              key={toggle.key}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              onPress={() => onObservationsChange({ ...observations, [toggle.key]: !checked })}
              style={{ flexDirection: rowDirection, alignItems: "center", gap: 8, paddingVertical: 4 }}
            >
              <MaterialIcons
                name={checked ? "check-box" : "check-box-outline-blank"}
                color={checked ? colors.success : colors.muted}
                size={20}
              />
              <Text style={{ color: colors.foreground, fontSize: FONT_SIZE.caption, flex: 1, textAlign: align }}>
                {toggle.label}
              </Text>
            </Pressable>
          );
        })}
        <TextInput
          value={observations.note ?? ""}
          onChangeText={(note: string) => onObservationsChange({ ...observations, note })}
          placeholder={text.scanReportNotePlaceholder}
          placeholderTextColor={colors.muted}
          multiline
          style={{
            color: colors.foreground,
            backgroundColor: colors.background,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: 10,
            paddingHorizontal: 10,
            paddingVertical: 8,
            minHeight: 44,
            textAlign: align,
            fontSize: FONT_SIZE.caption,
          }}
        />
      </View>

      <View style={{ flexDirection: rowDirection, gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          onPress={onCopy}
          style={{
            flex: 1,
            flexDirection: rowDirection,
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            backgroundColor: colors.primaryFill,
            borderRadius: 10,
            paddingVertical: 10,
          }}
        >
          <MaterialIcons name="content-copy" color="#fff" size={18} />
          <Text style={{ color: "#fff", fontSize: FONT_SIZE.caption, fontWeight: "600" }}>{text.scanReportCopy}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onShare}
          style={{
            flex: 1,
            flexDirection: rowDirection,
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: 10,
            paddingVertical: 10,
          }}
        >
          <MaterialIcons name="share" color={colors.foreground} size={18} />
          <Text style={{ color: colors.foreground, fontSize: FONT_SIZE.caption, fontWeight: "600" }}>{text.scanReportShare}</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => setShowDetails((current) => !current)}
        style={{ flexDirection: rowDirection, alignItems: "center", gap: 6, paddingVertical: 2 }}
      >
        <MaterialIcons name={showDetails ? "expand-less" : "expand-more"} color={colors.muted} size={18} />
        <Text style={{ color: colors.muted, fontSize: FONT_SIZE.caption }}>
          {showDetails ? text.scanReportHideDetails : text.scanReportDetails}
        </Text>
      </Pressable>
      {showDetails ? (
        <Text
          selectable
          style={{
            color: colors.muted,
            fontSize: FONT_SIZE.caption - 1,
            lineHeight: 16,
            textAlign: "left",
            writingDirection: "ltr",
          }}
        >
          {report.text}
        </Text>
      ) : null}
    </View>
  );
}
