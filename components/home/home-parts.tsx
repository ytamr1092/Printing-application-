import { useEffect, useRef } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Text } from "@/components/app-text";
import { FONT_SIZE } from "@/constants/typography";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { useColors } from "@/hooks/use-colors";
import { useContentLayout } from "@/hooks/use-content-layout";
import { devicesForTask, scanTargetKey, type NetworkPrinterDevice } from "@/shared/network-devices";
import { copy } from "@/shared/copy";
import { useShellLanguage } from "@/components/printpilot-shell/theme/hooks";
import { styles } from "./home-styles";
import type { OperationProgress } from "./home-types";

export function Icon({
  name,
  color,
  size = 22,
}: {
  name: React.ComponentProps<typeof MaterialIcons>["name"];
  color: string;
  size?: number;
}) {
  return <MaterialIcons name={name} color={color} size={size} />;
}

export function FileRow({
  name,
  time,
  icon,
  colors,
  onPress,
}: {
  name: string;
  time: string;
  icon: React.ComponentProps<typeof MaterialIcons>["name"];
  colors: ReturnType<typeof useColors>;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.fileRow,
        { borderBottomColor: colors.border },
        pressed && styles.rowPressed,
      ]}
    >
      <View
        style={[styles.fileIcon, { backgroundColor: colors.primary + "16" }]}
      >
        <Icon name={icon} color={colors.primary} size={21} />
      </View>
      <View style={styles.fileInfo}>
        <Text
          style={[styles.fileName, { color: colors.foreground }]}
          numberOfLines={1}
        >
          {name}
        </Text>
        <Text style={[styles.fileTime, { color: colors.muted }]}>{time}</Text>
      </View>
      <Icon name="more-vert" color={colors.muted} size={21} />
    </Pressable>
  );
}

/** Progress of a running operation: a rounded card over the screen with a spinner, the step and the percentage. */
export function OperationProgressBanner({
  progress,
  colors,
  isArabic,
  dismissLabel,
  hint,
  cancelLabel,
  onDismiss,
  onCancel,
}: {
  progress: OperationProgress;
  colors: ReturnType<typeof useColors>;
  isArabic: boolean;
  hint: string;
  dismissLabel: string;
  cancelLabel?: string;
  onDismiss: () => void;
  /** Present only while the running work can be stopped. */
  onCancel?: () => void;
}) {
  const failed = progress.deviceState === "failed" || progress.deviceState === "canceled";
  const waiting = progress.deviceState === "awaiting-confirmation";
  const done = progress.complete || progress.deviceState === "completed";
  const settled = done || failed || waiting;
  const statusColor = failed ? colors.error : waiting ? colors.muted : colors.primary;
  // A finished operation closes its card right away; failures and "waiting" notices stay until dismissed.
  const autoClose = done && !failed && !waiting;
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    if (!autoClose) return undefined;
    dismissRef.current();
    return undefined;
  }, [autoClose]);
  const percent = progress.complete
    ? 100
    : typeof progress.percent === "number"
      ? Math.max(0, Math.min(99, Math.round(progress.percent)))
      : Math.round((Math.max(0, progress.stage - 1) / 3) * 100) + 10;
  return (
    // While working the dimmed backdrop blocks taps; once settled the card stays but lets taps through.
    <View
      pointerEvents={settled ? "box-none" : "auto"}
      style={[styles.progressOverlay, { backgroundColor: settled ? "transparent" : "#00000055" }]}
    >
      <View
        accessibilityLiveRegion="polite"
        style={[styles.progressDialog, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        {failed ? (
          <Icon name="error-outline" color={colors.error} size={40} />
        ) : waiting ? (
          <Icon name="schedule" color={colors.muted} size={40} />
        ) : done ? (
          <Icon name="check-circle" color={colors.primary} size={40} />
        ) : (
          <ActivityIndicator color={colors.primary} size="large" />
        )}
        <Text style={[styles.progressLabel, { color: statusColor, textAlign: "center" }]} numberOfLines={3}>
          {progress.label}
        </Text>
        {!progress.deviceTask ? (
          <Text accessibilityRole="text" style={[styles.progressPercent, { color: colors.foreground }]}>
            {percent}%
          </Text>
        ) : (
          <Text style={[styles.progressHint, { color: colors.muted, textAlign: "center" }]}>{hint}</Text>
        )}
        {!settled && onCancel ? (
          <Pressable
            onPress={onCancel}
            accessibilityRole="button"
            accessibilityLabel={cancelLabel ?? "Cancel"}
            testID="progress-cancel"
            style={[styles.progressCancel, { borderColor: colors.border }]}
          >
            <Text style={[styles.progressCancelText, { color: colors.error }]}>{cancelLabel ?? "Cancel"}</Text>
          </Pressable>
        ) : null}
        {settled ? (
          <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel={dismissLabel} style={[styles.progressClose, { borderColor: colors.border }]}>
            <Icon name="close" color={colors.muted} size={20} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function SettingPills({
  values,
  selected,
  colors,
  onSelect,
}: {
  values: { value: string; label: string }[];
  selected: string;
  colors: ReturnType<typeof useColors>;
  onSelect: (value: string) => void;
}) {
  return (
    <View style={styles.settingPills}>
      {values.map((item) => (
        <Pressable
          key={item.value}
          onPress={() => onSelect(item.value)}
          style={[
            styles.settingPill,
            {
              backgroundColor:
                selected === item.value ? colors.primaryFill : colors.background,
              borderColor:
                selected === item.value ? colors.primary : colors.border,
            },
          ]}
        >
          <Text
            style={{
              color: selected === item.value ? "#fff" : colors.foreground,
              fontSize: FONT_SIZE.secondary,
              fontWeight: "800",
            }}
          >
            {item.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function NetworkDeviceSelector({
  devices,
  mode,
  selectedPrintAddress,
  selectedScanKey,
  discovering,
  searched,
  error,
  colors,
  isArabic,
  onDiscover,
  onSelectPrint,
  onSelectScan,
}: {
  devices: NetworkPrinterDevice[];
  mode: "print" | "scan";
  selectedPrintAddress: string | null;
  selectedScanKey: string | null;
  discovering: boolean;
  searched: boolean;
  error: string | null;
  colors: ReturnType<typeof useColors>;
  isArabic: boolean;
  onDiscover: () => void;
  onSelectPrint: (device: NetworkPrinterDevice) => void;
  onSelectScan: (device: NetworkPrinterDevice) => void;
}) {
  const text = copy[isArabic ? "ar" : "en"];
  const taskDevices = devicesForTask(devices, mode);
  const selected = mode === "print" ? Boolean(selectedPrintAddress) : Boolean(selectedScanKey);
  const searchLabel = mode === "print" ? text.printDeviceSearch : text.scanDeviceSearch;
  const searchingLabel = mode === "print" ? text.printDeviceSearching : text.scanDeviceSearching;
  const searchPrompt = mode === "print" ? text.printDeviceSearchPrompt : text.scanDeviceSearchPrompt;
  const searchEmpty = mode === "print" ? text.printDeviceSearchNone : text.scanDeviceSearchNone;
  return (
    <View style={{ gap: 9, marginVertical: 8 }}>
      <Pressable
        accessibilityRole="button"
        disabled={discovering}
        onPress={onDiscover}
        style={({ pressed }) => [
          styles.outlineAction,
          { borderColor: colors.primary, opacity: discovering ? 0.6 : 1 },
          pressed && styles.pressed,
        ]}
      >
        {discovering ? <ActivityIndicator color={colors.primary} size="small" /> : <Icon name="search" color={colors.primary} size={18} />}
        <Text style={[styles.outlineActionText, { color: colors.primary }]}>
          {discovering ? searchingLabel : searchLabel}
        </Text>
      </Pressable>
      {discovering ? (
        <Text style={{ color: colors.muted, textAlign: isArabic ? "right" : "left" }}>{searchingLabel}</Text>
      ) : error ? (
        <Text style={{ color: colors.error, textAlign: isArabic ? "right" : "left" }}>{error}</Text>
      ) : searched && taskDevices.length === 0 ? (
        <Text style={{ color: colors.muted, textAlign: isArabic ? "right" : "left" }}>{searchEmpty}</Text>
      ) : !searched ? (
        <Text style={{ color: colors.muted, textAlign: isArabic ? "right" : "left" }}>{searchPrompt}</Text>
      ) : null}
      {taskDevices.map((device) => {
        const selectedPrint = device.address === selectedPrintAddress;
        const selectedScan = scanTargetKey(device) === selectedScanKey;
        const selectedForTask = mode === "print" ? selectedPrint : selectedScan;
        const printFormats = (device.supportedFormats ?? [])
          .filter((format) => format === "application/pdf" || format === "image/jpeg")
          .map((format) => format === "application/pdf" ? "PDF" : "JPEG");
        return (
          <View
            key={scanTargetKey(device) ?? `ipp:${device.address}`}
            style={[
              styles.advancedCard,
              {
                backgroundColor: colors.surface,
                borderColor: selectedForTask ? colors.primary : colors.border,
                borderWidth: 1,
                padding: 12,
              },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: colors.foreground, fontWeight: "800", textAlign: isArabic ? "right" : "left" }}>
                  {device.name || device.model || text.deviceNameUnknown}
                </Text>
                {device.model && device.model !== device.name ? (
                  <Text style={{ color: colors.muted, textAlign: isArabic ? "right" : "left" }}>{device.model}</Text>
                ) : null}
                <Text style={{ color: colors.muted, textAlign: isArabic ? "right" : "left" }}>{text.scannerAddress}: {device.address}</Text>
                {mode === "print" ? (
                  <Text style={{ color: colors.success, textAlign: isArabic ? "right" : "left" }}>
                    {`${text.printConfirmed}: ${printFormats.join(", ")}`}
                  </Text>
                ) : (
                  <Text style={{ color: colors.success, textAlign: isArabic ? "right" : "left" }}>
                    {device.esclUrl ? text.scanEsclConfirmed : text.scanWsdConfirmed}
                  </Text>
                )}
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              {mode === "print" ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedPrint }}
                  onPress={() => onSelectPrint(device)}
                  style={[styles.settingPill, { flex: 1, borderColor: selectedPrint ? colors.primary : colors.border, backgroundColor: selectedPrint ? colors.primaryFill : colors.background }]}
                >
                  <Text style={{ color: selectedPrint ? "#fff" : colors.foreground, fontWeight: "800", textAlign: "center" }}>
                    {selectedPrint ? text.printSelected : text.printAction}
                  </Text>
                </Pressable>
              ) : null}
              {mode === "scan" ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedScan }}
                  onPress={() => onSelectScan(device)}
                  style={[styles.settingPill, { flex: 1, borderColor: selectedScan ? colors.primary : colors.border, backgroundColor: selectedScan ? colors.primaryFill : colors.background }]}
                >
                  <Text style={{ color: selectedScan ? "#fff" : colors.foreground, fontWeight: "800", textAlign: "center" }}>
                    {selectedScan ? text.scanSelected : text.scanAction}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}
      <Text style={{ color: selected ? colors.success : colors.muted, textAlign: isArabic ? "right" : "left" }}>
        {selected ? text.deviceSelected : mode === "print" ? text.printChooseDevice : text.scanChooseDevice}
      </Text>
      <Text style={{ color: colors.muted, textAlign: isArabic ? "right" : "left" }}>
        {mode === "print" ? text.printUnconfirmedHidden : text.scanUnconfirmedHidden}
      </Text>
    </View>
  );
}


export function SettingLabel({
  title,
  value,
  colors,
}: {
  title: string;
  value: string;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View style={styles.settingLabel}>
      <Text style={[styles.smallLabel, { color: colors.muted }]}>{title}</Text>
      <Text style={[styles.settingValue, { color: colors.foreground }]}>
        {value}
      </Text>
    </View>
  );
}

export function WorkspaceTile({
  icon,
  title,
  hint,
  color,
  onPress,
  colors,
}: {
  icon: React.ComponentProps<typeof MaterialIcons>["name"];
  title: string;
  hint: string;
  color: string;
  onPress: () => void;
  colors: ReturnType<typeof useColors>;
}) {
  const { rtl } = useShellLanguage();
  const { tileWidth } = useContentLayout();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.workspaceTile,
        { width: tileWidth },
        { backgroundColor: color + "16", borderColor: color + "35" },
        pressed && styles.pressed,
      ]}
    >
      <View
        style={[styles.workspaceTileIcon, { backgroundColor: color + "22" }]}
      >
        <Icon name={icon} color={color} size={22} />
      </View>
      <Text style={[styles.workspaceTileTitle, { color: colors.foreground }]}>
        {title}
      </Text>
      <Text
        style={[styles.workspaceTileHint, { color: colors.muted }]}
        numberOfLines={2}
      >
        {hint}
      </Text>
      <Icon name={rtl ? "chevron-left" : "chevron-right"} color={colors.muted} size={18} />
    </Pressable>
  );
}

export function PrivacyRow({
  icon,
  title,
  hint,
  colors,
  onPress,
}: {
  icon: React.ComponentProps<typeof MaterialIcons>["name"];
  title: string;
  hint: string;
  colors: ReturnType<typeof useColors>;
  onPress: () => void;
}) {
  const { rtl } = useShellLanguage();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.privacyRow,
        { borderTopColor: colors.border },
        pressed && styles.rowPressed,
      ]}
    >
      <Icon name={icon} color={colors.success} size={19} />
      <View style={styles.privacyCopy}>
        <Text style={[styles.deviceName, { color: colors.foreground }]}>
          {title}
        </Text>
        <Text style={[styles.deviceState, { color: colors.muted }]}>
          {hint}
        </Text>
      </View>
      <Icon name={rtl ? "chevron-left" : "chevron-right"} color={colors.muted} size={18} />
    </Pressable>
  );
}
