import React from "react";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { TRANSFER_LABELS, workflowTransferTargets, type TransferTarget } from "@/shared/media-tools";

export type SheetFile = { uri: string; name: string; size?: number; mimeType?: string };

type Props = {
  file: SheetFile | null;
  isArabic: boolean;
  colors: { primary: string; border: string; surface: string; foreground: string; muted: string };
  onClose: () => void;
  onShare: (file: SheetFile) => void;
  onUseIn: (target: TransferTarget, file: SheetFile) => void;
  /** The starting point asks "what do you want to do with it?" and has no use for a share row. */
  mode?: "actions" | "start";
};

/** One place to act on any finished file: share it, or open it in any tool that can take it. */
export function FileActionsSheet({ file, isArabic, colors, onClose, onShare, onUseIn, mode = "actions" }: Props) {
  if (!file) return null;
  const targets = workflowTransferTargets("", { uri: file.uri, mimeType: file.mimeType });
  return (
    <View style={styles.overlay} pointerEvents="box-none" testID="file-actions-sheet">
      <Pressable accessibilityRole="button" accessibilityLabel={isArabic ? "إغلاق" : "Close"} onPress={onClose} style={styles.backdrop} />
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.header}>
          <Text numberOfLines={2} style={[styles.title, { color: colors.foreground, textAlign: isArabic ? "right" : "left" }]}>{file.name}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={isArabic ? "إغلاق" : "Close"} onPress={onClose} hitSlop={10}>
            <MaterialIcons name="close" color={colors.muted} size={22} />
          </Pressable>
        </View>
        {mode === "start" ? (
          <Text style={[styles.section, { color: colors.foreground, textAlign: isArabic ? "right" : "left" }]}>{isArabic ? "ماذا تريد أن تفعل بهذا الملف؟" : "What do you want to do with this file?"}</Text>
        ) : null}
        {mode === "start" ? null : <Pressable
          accessibilityRole="button"
          onPress={() => {
            onClose();
            onShare(file);
          }}
          style={[styles.row, { borderColor: colors.border }]}
        >
          <MaterialIcons name="share" color={colors.primary} size={20} />
          <Text style={[styles.rowText, { color: colors.foreground, textAlign: isArabic ? "right" : "left" }]}>{isArabic ? "مشاركة الملف" : "Share file"}</Text>
        </Pressable>}
        {targets.length && mode !== "start" ? <Text style={[styles.section, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>{isArabic ? "فتح في أداة" : "Open in a tool"}</Text> : null}
        {mode === "start" && !targets.length ? (
          <Text style={[styles.rowText, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>{isArabic ? "هذا النوع من الملفات غير مدعوم. اختر ملف PDF أو صورة JPG أو PNG." : "This file type is not supported. Choose a PDF, or a JPG or PNG image."}</Text>
        ) : null}
        {targets.map((target) => (
          <Pressable
            key={target}
            accessibilityRole="button"
            onPress={() => {
              onClose();
              onUseIn(target, file);
            }}
            style={[styles.row, { borderColor: colors.border }]}
          >
            <MaterialIcons name="arrow-forward" color={colors.primary} size={20} style={isArabic ? { transform: [{ scaleX: -1 }] } : undefined} />
            <Text style={[styles.rowText, { color: colors.foreground, textAlign: isArabic ? "right" : "left" }]}>{TRANSFER_LABELS[target][isArabic ? 0 : 1]}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 50, justifyContent: "center", padding: 20 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "#00000088" },
  card: { borderWidth: 1, borderRadius: 22, padding: 14, gap: 8 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { flex: 1, fontSize: 16, fontWeight: "800" },
  section: { fontSize: 13, fontWeight: "700", marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  rowText: { flex: 1, fontSize: 15, fontWeight: "700" },
});
