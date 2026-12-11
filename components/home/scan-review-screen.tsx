import { Pressable, View } from "react-native";
import { Text } from "@/components/app-text";
import { FONT_SIZE } from "@/constants/typography";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { PageGridEditor, type GridItem } from "@/components/page-grid-editor";
import { ScanPagePreview } from "@/components/scan-page-preview";
import { useColors } from "@/hooks/use-colors";
import type { ScanPage } from "@/shared/scan-pages";

type ScanReviewLabels = {
  dropBlank: string;
  fixSkew: string;
  skewPdfOnly: string;
  rotateJpgNote: string;
  preview: string;
  continue: string;
};

type Props = {
  title: string;
  items: GridItem[];
  selected: string[];
  pages: ScanPage[];
  isArabic: boolean;
  format: "pdf" | "jpg" | "png";
  blankCount: number;
  skewCount: number;
  removeBlankPages: boolean;
  deskew: boolean;
  labels: ScanReviewLabels;
  previewVisible: boolean;
  onToggle: (key: string) => void;
  onSelectAll: () => void;
  onClear: () => void;
  onMove: (from: number, to: number) => void;
  onRotateSelected?: () => void;
  onDeleteSelected: () => void;
  onToggleRemoveBlank: () => void;
  onToggleDeskew: () => void;
  onPreviewSelected: () => void;
  onConfirm: () => void;
  onClose: () => void;
  onClosePreview: () => void;
};

/** Keeps the scan-review UI separate while scan state and processing remain in HomeScreen. */
export function ScanReviewScreen({
  title,
  items,
  selected,
  pages,
  isArabic,
  format,
  blankCount,
  skewCount,
  removeBlankPages,
  deskew,
  labels,
  previewVisible,
  onToggle,
  onSelectAll,
  onClear,
  onMove,
  onRotateSelected,
  onDeleteSelected,
  onToggleRemoveBlank,
  onToggleDeskew,
  onPreviewSelected,
  onConfirm,
  onClose,
  onClosePreview,
}: Props) {
  const colors = useColors();

  return (
    <>
      <PageGridEditor
        title={title}
        items={items}
        selected={selected}
        isArabic={isArabic}
        onToggle={onToggle}
        onSelectAll={onSelectAll}
        onClear={onClear}
        onMove={onMove}
        onRotateSelected={onRotateSelected}
        onDeleteSelected={onDeleteSelected}
        onPreviewSelected={onPreviewSelected}
        previewLabel={labels.preview}
        onConfirm={onConfirm}
        confirmLabel={labels.continue}
        onClose={onClose}
        header={
          <View style={{ paddingHorizontal: 12, paddingVertical: 6, gap: 6 }}>
            {format !== "png" ? (
              <>
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: removeBlankPages }}
                  onPress={onToggleRemoveBlank}
                  style={{ flexDirection: isArabic ? "row-reverse" : "row", alignItems: "center", gap: 8 }}
                >
                  <MaterialIcons
                    name={removeBlankPages ? "check-circle" : "radio-button-unchecked"}
                    color={removeBlankPages ? colors.primary : colors.muted}
                    size={20}
                  />
                  <Text style={{ flex: 1, color: colors.foreground, fontWeight: "800", fontSize: FONT_SIZE.body, textAlign: isArabic ? "right" : "left" }}>
                    {labels.dropBlank} ({blankCount})
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: deskew }}
                  onPress={onToggleDeskew}
                  style={{ flexDirection: isArabic ? "row-reverse" : "row", alignItems: "center", gap: 8 }}
                >
                  <MaterialIcons
                    name={deskew ? "check-circle" : "radio-button-unchecked"}
                    color={deskew ? colors.primary : colors.muted}
                    size={20}
                  />
                  <Text style={{ flex: 1, color: colors.foreground, fontWeight: "800", fontSize: FONT_SIZE.body, textAlign: isArabic ? "right" : "left" }}>
                    {labels.fixSkew} ({skewCount})
                  </Text>
                </Pressable>
                {deskew && format !== "pdf" ? (
                  <Text style={{ color: colors.warning, fontSize: FONT_SIZE.label, textAlign: isArabic ? "right" : "left" }}>
                    {labels.skewPdfOnly}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text style={{ color: colors.muted, fontSize: FONT_SIZE.label, textAlign: isArabic ? "right" : "left" }}>
                {labels.rotateJpgNote}
              </Text>
            )}
          </View>
        }
      />
      <ScanPagePreview
        visible={previewVisible}
        pages={pages.filter((page) => selected.includes(page.id))}
        isArabic={isArabic}
        onClose={onClosePreview}
      />
    </>
  );
}
