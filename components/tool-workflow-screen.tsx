import { workflowTransferTargets, type TransferTarget } from "@/shared/media-tools";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { APP_FONT_BOLD_FAMILY, Text, TextInput } from "@/components/app-text";
import { LINE_HEIGHT, FONT_SIZE } from "@/constants/typography";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";

import { CropEditor } from "@/components/crop-editor";
import { TransferMenu } from "@/components/home/transfer-menu";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";
import { PinchZoom } from "@/components/pinch-zoom";
import { PdfDocumentPreview } from "@/components/pdf-document-preview";
import { useDragReorder } from "@/components/use-drag-reorder";
import { useColors } from "@/hooks/use-colors";
import { eachPageRanges, FULL_CROP_RECT, parsePageRanges, rangeLimitMessage, rangeProblem, type CropRect } from "@/shared/pdf-cut";
import { MAX_SPLIT_FILES, ONE_FILE_PER_PAGE_MAX_PAGES, oneFilePerPageAllowed } from "@/shared/file-limits";
import { fileBaseName } from "@/shared/file-name";
import { NUMBER_FORMAT_PRESETS } from "@/shared/numbering";
import { paperOptions } from "@/shared/print-options";
import type { PreviewKind } from "@/shared/preview";
import {
  normalizeRotation,
  pruneSelection,
  stepPreviewZoom,
  toggleSelected,
} from "@/shared/workflow-files";
import type { PdfPageEdit } from "@/shared/pdf-pages";

type WorkflowFile = {
  uri: string;
  name: string;
  size?: number;
  mimeType?: string;
  rotation?: number;
};

export type WorkflowResult = {
  title: string;
  detail?: string;
  uri?: string;
  /** All produced files when a tool outputs several (e.g. extracted images). */
  uris?: string[];
  mimeType?: string;
};

type Props = {
  kind: PreviewKind;
  title: string;
  isArabic: boolean;
  files: WorkflowFile[];
  previewFile: WorkflowFile | null;
  frontUri: string | null;
  backUri: string | null;
  frontRotation?: number;
  backRotation?: number;
  pageCount?: number;
  pageEdits?: PdfPageEdit[];
  selectedPageIndex?: number | null;
  settings: Record<string, string | boolean>;
  networkDevicePicker?: React.ReactNode;
  result: WorkflowResult | null;
  error: { title: string; hint: string } | null;
  processing: boolean;
  idBusy: boolean;
  canRun: boolean;
  onBack: () => void;
  onPickFiles: (source?: "gallery" | "files") => void;
  onPickIdFace: (side: "front" | "back", source?: "library" | "camera" | "files") => void;
  onRotateIdFace: (side: "front" | "back") => void;
  onScanIdFace: (side: "front" | "back") => void;
  onSelectPreviewFile: (file: WorkflowFile) => void;
  onMoveFile: (from: number, to: number) => void;
  onSelectPage?: (index: number) => void;
  onMovePage?: (sourcePage: number, direction: -1 | 1) => void;
  onRotatePage?: (sourcePage: number) => void;
  onTogglePageOrientation?: (sourcePage: number) => void;
  onDeletePage?: (sourcePage: number) => void;
  onRotateFile: (index: number) => void;
  onRotateAllFiles?: () => void;
  onRotateSelectedFiles?: (uris: string[]) => void;
  onRemoveFile: (index: number) => void;
  onSettingChange: (key: string, value: string | boolean) => void;
  onRun: () => void;
  cropRect?: CropRect;
  onCropRectChange?: (rect: CropRect) => void;
  /** Zero-based page shown in the crop editor. */
  cropPageIndex?: number;
  onCropPageChange?: (index: number) => void;
  cropPreview?: { uri: string | null; aspect: number } | null;
  /** Opens the full-window page grid where pages/images are edited by dragging. */
  onOpenPageGrid?: () => void;
  /** Show a light "Preview" card with a button instead of the heavy inline preview. */
  compactPreview?: boolean;
  /** Whether the full preview window is open (controlled by the parent). */
  previewOpen?: boolean;
  /** A generated PDF (for example the numbered pages) shown in place of the chosen file. */
  previewOverrideUri?: string | null;
  onPreviewOpenChange?: (open: boolean) => void;
  /** `name` is the file name the person typed (no extension; may be empty). */
  onSaveResult?: (name: string) => void;
  onShareResult: (name: string) => void;
  /** Opens another tool with this result already loaded. */
  onUseResultIn?: (target: TransferTarget) => void;
  /** Opens the share / open-in-tool sheet for one file of a multi-file result. */
  onOpenResultFile?: (uri: string) => void;
  onDismissError: () => void;
};

const tr = (isArabic: boolean, ar: string, en: string) =>
  isArabic ? ar : en;

const FILE_ROW_HEIGHT = 62;
const PAGE_ROW_HEIGHT = 58;

const liftedRowStyle = (offset: number, surface: string) => ({
  transform: [{ translateY: offset }],
  zIndex: 20,
  elevation: 6,
  backgroundColor: surface,
  borderRadius: 10,
  shadowColor: "#000",
  shadowOpacity: 0.18,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 3 },
});

type WorkflowFileRowProps = {
  file: WorkflowFile;
  index: number;
  total: number;
  isArabic: boolean;
  selected: boolean;
  canReorder: boolean;
  canRotate: boolean;
  selectable: boolean;
  checked: boolean;
  colors: ReturnType<typeof useColors>;
  direction: "row";
  onSelect: () => void;
  onToggleChecked: () => void;
  onMove: (from: number, to: number) => void;
  onRotate: () => void;
  onRemove: () => void;
};

function WorkflowFileRow({
  file,
  index,
  total,
  isArabic,
  selected,
  canReorder,
  canRotate,
  selectable,
  checked,
  colors,
  direction,
  onSelect,
  onToggleChecked,
  onMove,
  onRotate,
  onRemove,
}: WorkflowFileRowProps) {
  const { panHandlers, rowHandlers, dragging, offset } = useDragReorder({
    index,
    total,
    rowHeight: FILE_ROW_HEIGHT,
    onStep: onMove,
  });
  const isImage = Boolean(file.mimeType?.startsWith("image/"));
  const rotation = normalizeRotation(file.rotation);

  return (
    <View
      testID={`workflow-file-row-${index}`}
      {...(canReorder ? rowHandlers : {})}
      style={[
        styles.fileRow,
        {
          borderBottomColor: colors.border,
          flexDirection: direction,
          backgroundColor: checked ? `${colors.primary}0D` : "transparent",
        },
        dragging ? liftedRowStyle(offset, colors.surface) : null,
      ]}
    >
      {selectable ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={tr(isArabic, "تحديد الصورة", "Select image")}
          onPress={onToggleChecked}
          style={styles.checkButton}
        >
          <MaterialIcons
            name={checked ? "check-box" : "check-box-outline-blank"}
            color={checked ? colors.primary : colors.muted}
            size={22}
          />
        </Pressable>
      ) : null}
      <Pressable onPress={onSelect} style={[styles.fileMain, { flexDirection: direction }]}>
        {isImage ? (
          <View style={[styles.fileThumbBox, { borderColor: selected ? colors.primary : colors.border }]}>
            <Image resizeMethod="resize"
              source={{ uri: file.uri }}
              resizeMode="cover"
              style={[styles.fileThumb, rotation ? { transform: [{ rotate: `${rotation}deg` }] } : null]}
            />
          </View>
        ) : (
          <View style={[styles.fileIcon, { backgroundColor: `${colors.primary}12` }]}>
            <MaterialIcons name="picture-as-pdf" color={colors.primary} size={19} />
          </View>
        )}
        <View style={styles.fileCopy}>
          <Text numberOfLines={1} style={[styles.fileName, { color: selected ? colors.primary : colors.foreground, textAlign: isArabic ? "right" : "left" }]}>
            {file.name}
          </Text>
          <Text style={[styles.fileMeta, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
            {file.size
              ? file.size < 1024 * 1024
                ? `${Math.max(1, Math.round(file.size / 1024))} KB`
                : `${(file.size / (1024 * 1024)).toFixed(1)} MB`
              : file.mimeType || tr(isArabic, "اضغط لمعاينة الملف", "Tap to preview")}
            {rotation ? ` · ${rotation}°` : ""}
          </Text>
        </View>
      </Pressable>
      <View style={styles.fileActions}>
        {canRotate ? (
          <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "تدوير الصورة", "Rotate image")} onPress={onRotate} style={styles.iconButton}>
            <MaterialIcons name="rotate-90-degrees-ccw" color={colors.primary} size={18} />
          </Pressable>
        ) : null}
        {canReorder ? (
          <>
            <View
              {...panHandlers}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={tr(isArabic, "اسحب لتحريك الملف", "Drag to reorder file")}
              accessibilityActions={[
                { name: "decrement", label: tr(isArabic, "تحريك لأعلى", "Move up") },
                { name: "increment", label: tr(isArabic, "تحريك لأسفل", "Move down") },
              ]}
              onAccessibilityAction={(event: { nativeEvent: { actionName: string } }) => {
                if (event.nativeEvent.actionName === "decrement" && index > 0) onMove(index, index - 1);
                if (event.nativeEvent.actionName === "increment" && index < total - 1) onMove(index, index + 1);
              }}
              style={[styles.dragHandle, { backgroundColor: `${colors.primary}12` }]}
            >
              <MaterialIcons name="drag-indicator" color={colors.primary} size={22} />
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "إزالة الملف", "Remove file")} onPress={onRemove} style={styles.iconButton}>
              <MaterialIcons name="close" color={colors.error} size={18} />
            </Pressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

type WorkflowPageRowProps = {
  edit: PdfPageEdit;
  index: number;
  total: number;
  active: boolean;
  isArabic: boolean;
  direction: "row";
  colors: ReturnType<typeof useColors>;
  onSelect: () => void;
  onMove: (sourcePage: number, direction: -1 | 1) => void;
  onRotate: (sourcePage: number) => void;
  onToggleOrientation: (sourcePage: number) => void;
  onDelete: (sourcePage: number) => void;
};

function WorkflowPageRow({
  edit,
  index,
  total,
  active,
  isArabic,
  direction,
  colors,
  onSelect,
  onMove,
  onRotate,
  onToggleOrientation,
  onDelete,
}: WorkflowPageRowProps) {
  const { panHandlers, rowHandlers, dragging, offset } = useDragReorder({
    index,
    total,
    rowHeight: PAGE_ROW_HEIGHT,
    onStart: onSelect,
    onStep: (from, to) => onMove(edit.sourcePage, to > from ? 1 : -1),
  });

  return (
    <View
      testID={`workflow-page-row-${index}`}
      {...rowHandlers}
      style={[
        styles.pageEditRow,
        {
          flexDirection: direction,
          backgroundColor: active ? `${colors.primary}10` : colors.background,
          borderColor: active ? colors.primary : colors.border,
        },
        dragging ? liftedRowStyle(offset, colors.surface) : null,
      ]}
    >
      <View style={styles.pageEditCopy}>
        <Text style={[styles.pageEditTitle, { color: colors.foreground, textAlign: isArabic ? "right" : "left" }]}>
          {isArabic ? `الصفحة ${edit.sourcePage} · الترتيب ${index + 1}` : `Page ${edit.sourcePage} · Order ${index + 1}`}
        </Text>
        <Text style={[styles.pageEditMeta, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
          {edit.rotation}°
        </Text>
      </View>
      <View style={styles.pageEditActions}>
        <View
          {...panHandlers}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={tr(isArabic, "اسحب المقبض لتحريك الصفحة", "Drag this handle to move the page")}
          accessibilityActions={[
            { name: "decrement", label: tr(isArabic, "تحريك الصفحة لأعلى", "Move page up") },
            { name: "increment", label: tr(isArabic, "تحريك الصفحة لأسفل", "Move page down") },
          ]}
          onAccessibilityAction={(event: { nativeEvent: { actionName: string } }) => {
            if (event.nativeEvent.actionName === "decrement" && index > 0) onMove(edit.sourcePage, -1);
            if (event.nativeEvent.actionName === "increment" && index < total - 1) onMove(edit.sourcePage, 1);
          }}
          style={[styles.pageDragHandle, { backgroundColor: `${colors.primary}14` }]}
        >
          <MaterialIcons name="drag-indicator" color={colors.primary} size={22} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "تدوير الصفحة", "Rotate page")} onPress={() => onRotate(edit.sourcePage)} style={styles.pageActionButton}>
          <MaterialIcons name="rotate-90-degrees-ccw" color={colors.primary} size={17} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "تغيير اتجاه الصفحة", "Toggle page orientation")} onPress={() => onToggleOrientation(edit.sourcePage)} style={styles.pageActionButton}>
          <MaterialIcons name="screen-rotation" color={colors.primary} size={17} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "حذف الصفحة", "Delete page")} onPress={() => onDelete(edit.sourcePage)} style={styles.pageActionButton}>
          <MaterialIcons name="delete-outline" color={colors.error} size={18} />
        </Pressable>
      </View>
    </View>
  );
}

export function ToolWorkflowScreen({
  kind,
  title,
  isArabic,
  files,
  previewFile,
  frontUri,
  backUri,
  frontRotation = 0,
  backRotation = 0,
  pageCount,
  pageEdits = [],
  selectedPageIndex = null,
  settings,
  networkDevicePicker,
  result,
  error,
  processing,
  idBusy,
  canRun,
  onBack,
  onPickFiles,
  onPickIdFace,
  onRotateIdFace,
  onScanIdFace,
  onSelectPreviewFile,
  onMoveFile,
  onSelectPage,
  onMovePage,
  onRotatePage,
  onTogglePageOrientation,
  onDeletePage,
  onRotateFile,
  onRotateAllFiles,
  onRotateSelectedFiles,
  onRemoveFile,
  onSettingChange,
  onRun,
  cropRect = FULL_CROP_RECT,
  onCropRectChange,
  cropPageIndex = 0,
  onCropPageChange,
  cropPreview = null,
  onOpenPageGrid,
  compactPreview,
  previewOpen,
  previewOverrideUri,
  onPreviewOpenChange,
  onSaveResult,
  onShareResult,
  onUseResultIn,
  onOpenResultFile,
  onDismissError,
}: Props) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const isWideLayout = width >= 900;
  const [checkedUris, setCheckedUris] = useState<string[]>([]);
  const [zoom, setZoom] = useState(1);
  const [localPreviewOpen, setLocalPreviewOpen] = useState(false);
  const useWindow = Boolean(compactPreview) && kind !== "id";
  const windowOpen = useWindow && (previewOpen ?? localPreviewOpen);
  const setWindowOpen = (open: boolean) => {
    if (onPreviewOpenChange) onPreviewOpenChange(open);
    else setLocalPreviewOpen(open);
  };
  const [frameWidth, setFrameWidth] = useState(0);
  const fileUris = useMemo(() => files.map((file) => file.uri), [files]);
  const activeChecked = useMemo(
    () => pruneSelection(checkedUris, fileUris),
    [checkedUris, fileUris],
  );
  const allChecked = files.length > 0 && activeChecked.length === files.length;
  const zoomPercent = `${Math.round(zoom * 100)}%`;
  const frameHeight = isWideLayout ? 620 : 490;
  const baseWidth = frameWidth || Math.min(width, 900);
  // With a built result (images to PDF) the preview is that PDF, not the separate pictures.
  const showsResultPdf = kind === "images" && Boolean(previewOverrideUri);
  const previewIsImage = showsResultPdf ? false : kind === "images" ? files.length > 0 : Boolean(previewFile?.mimeType?.startsWith("image/"));
  const shownIndex = Math.max(0, previewFile ? files.findIndex((file) => file.uri === previewFile.uri) : 0);
  const previewIndex = previewFile ? files.findIndex((file) => file.uri === previewFile.uri) : -1;
  const direction = "row";
  const runLabel = useMemo(() => {
    const labels: Record<PreviewKind, [string, string]> = {
      merge: ["دمج الملفات", "Merge files"],
      images: ["تحويل الصور إلى PDF", "Convert images to PDF"],
      extract: ["استخراج الصور", "Extract images"],
      pageimages: ["تحويل الصفحات إلى صور", "Convert pages to images"],
      numbering: ["ترقيم الملف", "Number PDF"],
      pages: ["إنشاء الملف المعدّل", "Create edited PDF"],
      cut: ["قص الملف", "Cut the file"],
      id: ["إنشاء ملف بطاقة الهوية", "Create ID card PDF"],
      print: ["متابعة الطباعة", "Continue to print"],
    };
    return tr(isArabic, ...labels[kind]);
  }, [isArabic, kind]);

  const set = (key: string, value: string | boolean) =>
    onSettingChange(key, value);
  const value = (key: string, fallback = "") =>
    String(settings[key] ?? fallback);

  const pills = (
    key: string,
    options: { value: string; label: string }[],
  ) => (
    <View style={[styles.pillRow, { flexDirection: direction }]}>
      {options.map((option) => {
        const selected = value(key) === option.value;
        return (
          <Pressable
            key={`${key}-${option.value}`}
            onPress={() => set(key, option.value)}
            style={[
              styles.pill,
              {
                backgroundColor: selected ? colors.primaryFill : colors.background,
                borderColor: selected ? colors.primary : colors.border,
              },
            ]}
          >
            <Text style={[styles.pillText, { color: selected ? "#fff" : colors.foreground }]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const field = (
    key: string,
    label: string,
    placeholder = label,
    keyboardType: "default" | "number-pad" | "decimal-pad" | "numbers-and-punctuation" = "default",
  ) => (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
        {label}
      </Text>
      <TextInput
        value={value(key)}
        onChangeText={(text) => set(key, text)}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        keyboardType={keyboardType}
        style={[
          styles.input,
          {
            color: colors.foreground,
            backgroundColor: colors.background,
            borderColor: colors.border,
            textAlign: isArabic ? "right" : "left",
          },
        ]}
      />
    </View>
  );

  const toggle = (key: string, label: string) => {
    const active = Boolean(settings[key]);
    return (
      <Pressable
        onPress={() => set(key, !active)}
        style={[
          styles.toggle,
          {
            flexDirection: direction,
            borderColor: active ? colors.primary : colors.border,
            backgroundColor: active ? `${colors.primary}12` : colors.background,
          },
        ]}
      >
        <MaterialIcons name={active ? "check-circle" : "radio-button-unchecked"} color={active ? colors.primary : colors.muted} size={19} />
        <Text style={[styles.toggleText, { color: active ? colors.primary : colors.foreground }]}>{label}</Text>
      </Pressable>
    );
  };

  const sectionTitle = (label: string, icon: React.ComponentProps<typeof MaterialIcons>["name"]) => (
    <View style={[styles.sectionTitleRow, { flexDirection: direction }]}>
      <MaterialIcons name={icon} color={colors.primary} size={19} />
      <Text style={[styles.sectionTitle, { color: colors.foreground, textAlign: isArabic ? "right" : "left" }]}>{label}</Text>
    </View>
  );

  const numberingFields = () => (
    <>
          {pills("numberFormat", NUMBER_FORMAT_PRESETS.map((preset) => ({ value: preset.value, label: isArabic ? preset.ar : preset.en })))}
          {field("numberFormat", tr(isArabic, "صيغة الرقم ({n} الرقم، {t} الإجمالي)", "Number format ({n} number, {t} total)"))}
          <View style={[styles.fieldsRow, { flexDirection: direction }]}>
            {field("numberFrom", tr(isArabic, "من صفحة", "From page"), "1", "number-pad")}
            {field("numberTo", tr(isArabic, "إلى صفحة", "To page"), String(pageCount ?? ""), "number-pad")}
          </View>
          <View style={[styles.fieldsRow, { flexDirection: direction }]}>
            {field("numberStart", tr(isArabic, "بداية الرقم", "Starting number"), "1", "number-pad")}
            {field("numberSize", tr(isArabic, "الحجم (نقطة)", "Size (pt)"), "9", "decimal-pad")}
            {field("numberMargin", tr(isArabic, "الهامش (مم)", "Margin (mm)"), "10", "decimal-pad")}
          </View>
          <Text style={[styles.fieldLabel, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>{tr(isArabic, "الموضع الأفقي", "Horizontal position")}</Text>
          {pills("numberPosition", [
            { value: "left", label: tr(isArabic, "يسار", "Left") },
            { value: "center", label: tr(isArabic, "وسط", "Center") },
            { value: "right", label: tr(isArabic, "يمين", "Right") },
          ])}
          <Text style={[styles.fieldLabel, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>{tr(isArabic, "الموضع الرأسي", "Vertical position")}</Text>
          {pills("numberVertical", [
            { value: "top", label: tr(isArabic, "أعلى", "Top") },
            { value: "middle", label: tr(isArabic, "المنتصف", "Middle") },
            { value: "bottom", label: tr(isArabic, "أسفل", "Bottom") },
          ])}
          {field("numberExclude", tr(isArabic, "استثناء صفحات (اختياري)", "Skip pages (optional)"), "1, 5-6")}
          {pills("numberWhich", [
            { value: "all", label: tr(isArabic, "كل الصفحات", "All pages") },
            { value: "odd", label: tr(isArabic, "الفردية", "Odd") },
            { value: "even", label: tr(isArabic, "الزوجية", "Even") },
          ])}
          {pills("numberNumerals", [
            { value: "latin", label: "123" },
            { value: "indic", label: "١٢٣" },
            { value: "roman-u", label: "I II" },
            { value: "roman-l", label: "i ii" },
          ])}
          {pills("numberFont", [
            { value: "helvetica", label: "Helvetica" },
            { value: "times", label: "Times" },
            { value: "courier", label: "Courier" },
          ])}
          {toggle("numberBold", tr(isArabic, "خط غامق", "Bold"))}
          {toggle("numberMirror", tr(isArabic, "عكس الموضع في الصفحات الزوجية", "Mirror on even pages"))}
    </>
  );
  const renderOptions = () => {
    if (kind === "extract") {
      return (
        <>
          {sectionTitle(tr(isArabic, "الصور الموجودة داخل الملف", "Images inside the file"), "photo-filter")}
          <Text style={[styles.helper, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
            {tr(isArabic, "تُحفظ كل صورة مدمجة في الملف بحجمها الأصلي: صور JPEG كما هي، وغيرها بصيغة PNG. النصوص والرسومات لا تُستخرج.", "Every image embedded in the file is saved at its original size: JPEG images as they are, others as PNG. Text and drawings are not extracted.")}
          </Text>
        </>
      );
    }
    if (kind === "pageimages") {
      return (
        <>
          {sectionTitle(tr(isArabic, "تحويل الصفحات إلى صور", "Pages to images"), "collections")}
          <Text style={[styles.helper, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
            {tr(isArabic, `تُحفظ كل صفحة كصورة عالية الدقة. اترك النطاق فارغًا لكل الصفحات${pageCount ? ` (${pageCount})` : ""}.`, `Each page is saved as a high-resolution image. Leave the range empty for all pages${pageCount ? ` (${pageCount})` : ""}.`)}
          </Text>
          {field("extractPages", tr(isArabic, "نطاق الصفحات (اختياري)", "Page range (optional)"), "1-3, 5")}
          <Text style={[styles.fieldLabel, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>{tr(isArabic, "الصيغة", "Format")}</Text>
          {pills("pageImageFormat", [
            { value: "png", label: tr(isArabic, "PNG (أعلى جودة)", "PNG (best quality)") },
            { value: "jpeg", label: tr(isArabic, "JPG (حجم أصغر)", "JPG (smaller)") },
          ])}
          <Text style={[styles.fieldLabel, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>{tr(isArabic, "الدقة", "Resolution")}</Text>
          {pills("pageImageSize", [
            { value: "standard", label: tr(isArabic, "عادية", "Standard") },
            { value: "high", label: tr(isArabic, "عالية", "High") },
            { value: "max", label: tr(isArabic, "قصوى", "Maximum") },
          ])}
          {pageCount && rangeLimitMessage(value("extractPages"), pageCount, isArabic) ? (
            <Text testID="pageimages-limit" style={[styles.helper, { color: colors.error, textAlign: isArabic ? "right" : "left" }]}>
              {rangeLimitMessage(value("extractPages"), pageCount, isArabic)}
            </Text>
          ) : null}
        </>
      );
    }
    if (kind === "numbering") {
      return (
        <>
          {sectionTitle(tr(isArabic, "إعدادات الترقيم", "Numbering options"), "format-list-numbered")}
          {numberingFields()}
        </>
      );
    }
    if (kind === "cut") {
      const mode = value("cutMode", "keep");
      const total = pageCount ?? 0;
      const ranges = parsePageRanges(value("cutRanges"), total);
      const problem = ranges ? null : rangeProblem(value("cutRanges"), total);
      const tooManyFiles = mode === "split" && ranges ? ranges.length > MAX_SPLIT_FILES : false;
      const perPageAllowed = oneFilePerPageAllowed(total);
      return (
        <>
          {sectionTitle(tr(isArabic, "نوع القص", "Cut type"), "content-cut")}
          {pills("cutMode", [
            { value: "keep", label: tr(isArabic, "أخذ صفحات في ملف واحد", "Keep pages in one file") },
            { value: "split", label: tr(isArabic, "تقسيم إلى ملفات", "Split into files") },
            { value: "crop", label: tr(isArabic, "قص جزء من الصفحة", "Crop part of a page") },
          ])}
          {mode === "split" || mode === "keep" ? (
            <>
              <Text style={[styles.helper, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
                {mode === "keep" ? tr(
                  isArabic,
                  `اكتب الصفحات التي تريدها وتُجمع كلها في ملف PDF واحد. مثال: 1-3, 7, 10${total ? ` (عدد الصفحات: ${total})` : ""}`,
                  `The pages you list are kept together in one PDF. Example: 1-3, 7, 10${total ? ` (${total} pages)` : ""}`,
                ) : tr(
                  isArabic,
                  `كل نطاق يصبح ملف PDF مستقلًا. مثال: 1-3, 4-6, 9${total ? ` (عدد الصفحات: ${total})` : ""}`,
                  `Each range becomes its own PDF. Example: 1-3, 4-6, 9${total ? ` (${total} pages)` : ""}`,
                )}
              </Text>
              {field("cutRanges", tr(isArabic, "نطاقات الصفحات", "Page ranges"), "1-3, 4-6")}
              {mode === "split" ? (
              <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr(isArabic, "كل صفحة في ملف مستقل", "One file per page")}
                disabled={!perPageAllowed}
                onPress={() => set("cutRanges", eachPageRanges(total))}
                style={[styles.secondaryButton, { borderColor: colors.border, flexDirection: direction, opacity: perPageAllowed ? 1 : 0.45 }]}
              >
                <MaterialIcons name="splitscreen" color={perPageAllowed ? colors.primary : colors.muted} size={17} />
                <Text style={[styles.secondaryButtonText, { color: perPageAllowed ? colors.primary : colors.muted }]}>{tr(isArabic, "كل صفحة في ملف مستقل", "One file per page")}</Text>
              </Pressable>
              {perPageAllowed ? null : (
                <Text style={[styles.helper, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
                  {tr(
                    isArabic,
                    `غير متاح لأكثر من ${ONE_FILE_PER_PAGE_MAX_PAGES} صفحة، لأن كل صفحة تصبح ملفًا مستقلًا. اكتب نطاقات لتجميع الصفحات.`,
                    `Not available above ${ONE_FILE_PER_PAGE_MAX_PAGES} pages, because every page becomes its own file. Use ranges to group pages.`,
                  )}
                </Text>
              )}
              </>
              ) : null}
              <Text testID="cut-split-status" style={[styles.helper, { color: ranges && !tooManyFiles ? colors.success : colors.error, textAlign: isArabic ? "right" : "left" }]}>
                {tooManyFiles && ranges
                  ? tr(isArabic, `هذا التقسيم ينتج ${ranges.length} ملفًا، والحد الأقصى ${MAX_SPLIT_FILES} ملفًا. اجمع الصفحات في نطاقات أقل.`, `This split would write ${ranges.length} files; the limit is ${MAX_SPLIT_FILES}. Use fewer ranges.`)
                  : ranges
                    ? mode === "keep"
                      ? tr(isArabic, `سيتم أخذ ${ranges.reduce((sum, range) => sum + range.to - range.from + 1, 0)} صفحة في ملف واحد`, `${ranges.reduce((sum, range) => sum + range.to - range.from + 1, 0)} page(s) will go into one file`)
                      : tr(isArabic, `سيتم إنشاء ${ranges.length} ملف`, `${ranges.length} file(s) will be created`)
                    : problem?.kind === "beyond"
                      ? tr(isArabic, `الحد الأقصى ${problem.pageCount} صفحة، والصفحة ${problem.page} غير موجودة`, `The file has ${problem.pageCount} pages; page ${problem.page} does not exist`)
                      : tr(isArabic, "اكتب نطاقات صحيحة ضمن عدد الصفحات", "Enter valid ranges within the page count")}
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.helper, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
                {tr(
                  isArabic,
                  "اسحب من أي مكان داخل الإطار لتحريكه، واسحب الأركان أو الحواف لتغيير حجمه، أو ارسم إطارًا جديدًا بالسحب من أي مكان على الصفحة.",
                  "Drag from anywhere inside the frame to move it, drag corners or edges to resize it, or draw a new frame by dragging anywhere on the page.",
                )}
              </Text>
              <View style={[styles.cropPager, { flexDirection: direction }]}>
                <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "الصفحة السابقة", "Previous page")} disabled={cropPageIndex <= 0} onPress={() => onCropPageChange?.(Math.max(0, cropPageIndex - 1))} style={styles.zoomButton}>
                  <MaterialIcons name={isArabic ? "chevron-right" : "chevron-left"} color={cropPageIndex <= 0 ? colors.border : colors.primary} size={24} />
                </Pressable>
                <Text style={[styles.zoomValueText, { color: colors.foreground }]}>{tr(isArabic, `الصفحة ${cropPageIndex + 1} من ${Math.max(total, 1)}`, `Page ${cropPageIndex + 1} of ${Math.max(total, 1)}`)}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "الصفحة التالية", "Next page")} disabled={cropPageIndex >= total - 1} onPress={() => onCropPageChange?.(Math.min(total - 1, cropPageIndex + 1))} style={styles.zoomButton}>
                  <MaterialIcons name={isArabic ? "chevron-left" : "chevron-right"} color={cropPageIndex >= total - 1 ? colors.border : colors.primary} size={24} />
                </Pressable>
              </View>
              <CropEditor
                imageUri={cropPreview?.uri ?? null}
                aspect={cropPreview?.aspect ?? 0.7071}
                rect={cropRect}
                onChange={(next) => onCropRectChange?.(next)}
                primaryColor={colors.primary}
                surfaceColor="#FFFFFF"
                borderColor={colors.border}
                mutedColor={colors.muted}
                unavailableLabel={tr(isArabic, "تعذر عرض صورة الصفحة؛ حدّد الجزء على الورقة", "Page image unavailable; select the area on the sheet")}
                accessibilityLabel={tr(isArabic, "منطقة القص", "Crop area")}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr(isArabic, "تحديد الصفحة كلها", "Select whole page")}
                onPress={() => onCropRectChange?.(FULL_CROP_RECT)}
                style={[styles.secondaryButton, { borderColor: colors.border, flexDirection: direction }]}
              >
                <MaterialIcons name="crop-free" color={colors.primary} size={17} />
                <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>{tr(isArabic, "تحديد الصفحة كلها", "Select whole page")}</Text>
              </Pressable>
              {pills("cropScope", [
                { value: "page", label: tr(isArabic, "هذه الصفحة فقط", "This page only") },
                { value: "all", label: tr(isArabic, "كل الصفحات بنفس الإطار", "All pages, same frame") },
              ])}
              <Text style={[styles.helper, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
                {tr(
                  isArabic,
                  "تنبيه: القص يخفي الأجزاء الخارجية فقط، وتبقى داخل الملف تقنيًا؛ لا تعتمد عليه لإخفاء معلومات حساسة.",
                  "Note: cropping hides the outside area but it stays inside the file; do not rely on it to remove sensitive information.",
                )}
              </Text>
            </>
          )}
        </>
      );
    }
    if (kind === "pages") {
      return (
        <>
          {sectionTitle(tr(isArabic, "ترتيب الصفحات", "Page order"), "view-list")}
          <Text style={[styles.helper, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
            {tr(isArabic, `اكتب أرقام الصفحات بالترتيب المطلوب. الصفحات المحذوفة لن تظهر في الناتج. مثال: 3, 1, 2${pageCount ? ` (عدد الصفحات: ${pageCount})` : ""}`, `Enter page numbers in the desired order. Omitted pages will be removed. Example: 3, 1, 2${pageCount ? ` (${pageCount} pages)` : ""}`)}
          </Text>
          {field("pageOrder", tr(isArabic, "الأرقام بالترتيب", "Pages in order"), "1, 2, 3")}
        </>
      );
    }
    if (kind === "print") {
      const printIsPdf = Boolean(
        files[0] && (files[0].mimeType?.includes("pdf") || files[0].name.toLowerCase().endsWith(".pdf")),
      );
      return (
        <>
          {printIsPdf ? (
            <>
              {sectionTitle(tr(isArabic, "ترقيم الصفحات", "Page numbering"), "format-list-numbered")}
              {toggle("printNumbering", tr(isArabic, "ترقيم الصفحات عند الطباعة", "Number pages when printing"))}
              {settings.printNumbering ? numberingFields() : null}
            </>
          ) : null}
          {sectionTitle(tr(isArabic, "الطابعة", "Printer"), "print")}
          {field("printerIp", tr(isArabic, "عنوان الطابعة (IP) للطباعة المباشرة", "Printer address (IP) for direct printing"), "192.168.1.50", "numbers-and-punctuation")}
          <Text style={[styles.helper, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
            {tr(isArabic, "أدخل عنوان IP محليًا للطباعة المباشرة؛ سيتحقق PrintPilot من دعم IPP Print-Job والصيغة. أو اختر طابعة مكتشفة. إذا تركت الحقل فارغًا، سيطلب التطبيق تأكيدًا قبل فتح نافذة Android لاختيار الوجهة.", "Enter a local IP address for direct printing; PrintPilot verifies IPP Print-Job and the document format. Or choose a discovered printer. If left empty, PrintPilot asks before opening Android's print dialog, where you choose the destination.")}
          </Text>
          {networkDevicePicker ? <View style={{ marginTop: 12 }}>{networkDevicePicker}</View> : null}
          {sectionTitle(tr(isArabic, "الورق والطباعة", "Paper & print"), "tune")}
          {pills("selectedPaper", paperOptions.map((option) => ({ value: option.id, label: isArabic ? option.ar : option.en })))}
          {pills("selectedWeight", ["70 g/m²", "80 g/m²", "120 g/m²", "200 g/m²"].map((label) => ({ value: label, label })))}
          {pills("orientation", [
            { value: "portrait", label: tr(isArabic, "طولي", "Portrait") },
            { value: "landscape", label: tr(isArabic, "عرضي", "Landscape") },
          ])}
          {pills("colorMode", [
            { value: "color", label: tr(isArabic, "ملون", "Color") },
            { value: "bw", label: tr(isArabic, "أبيض وأسود", "Black & white") },
          ])}
          {pills("printScale", [
            { value: "fit", label: tr(isArabic, "ملاءمة", "Fit") },
            { value: "actual", label: tr(isArabic, "حجم فعلي", "Actual size") },
            { value: "fill", label: tr(isArabic, "ملء الصفحة", "Fill") },
          ])}
          <View style={[styles.fieldsRow, { flexDirection: direction }]}>
            {field("copies", tr(isArabic, "عدد النسخ", "Copies"), "1", "number-pad")}
            {field("printPages", tr(isArabic, "نطاق الصفحات", "Page range"), "1-3,5")}
            {field("printMargins", tr(isArabic, "الهوامش (مم)", "Margins (mm)"), "5", "decimal-pad")}
          </View>
          {printIsPdf ? (
            <>
              {sectionTitle(tr(isArabic, "تخطيط الصفحات", "Page layout"), "view-module")}
              <Text style={[styles.helper, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
                {tr(isArabic, "اطبع أكثر من صفحة في الورقة الواحدة لتوفير الورق، أو اعمل كتيّبًا يُطبع على الوجهين ويُطوى من المنتصف.", "Print several pages per sheet to save paper, or make a booklet: print double-sided and fold in half.")}
              </Text>
              {!settings.printBooklet ? pills("printPerSheet", [
                { value: "1", label: tr(isArabic, "صفحة واحدة", "1 per sheet") },
                { value: "2", label: tr(isArabic, "2 في الورقة", "2 per sheet") },
                { value: "4", label: tr(isArabic, "4 في الورقة", "4 per sheet") },
                { value: "6", label: tr(isArabic, "6 في الورقة", "6 per sheet") },
                { value: "9", label: tr(isArabic, "9 في الورقة", "9 per sheet") },
              ]) : null}
              {toggle("printBooklet", tr(isArabic, "كتيّب (طيّ من المنتصف)", "Booklet (fold in half)"))}
              {pills("printParity", [
                { value: "all", label: tr(isArabic, "كل الصفحات", "All pages") },
                { value: "odd", label: tr(isArabic, "الفردية فقط", "Odd only") },
                { value: "even", label: tr(isArabic, "الزوجية فقط", "Even only") },
              ])}
              {toggle("printReverse", tr(isArabic, "عكس الترتيب", "Reverse order"))}
            </>
          ) : null}
          {toggle("duplex", tr(isArabic, "طباعة على الوجهين", "Print both sides"))}
          {toggle("printCollate", tr(isArabic, "تجميع النسخ", "Collate copies"))}
          {settings.duplex ? pills("duplexEdge", [
            { value: "long", label: tr(isArabic, "الحافة الطويلة", "Long edge") },
            { value: "short", label: tr(isArabic, "الحافة القصيرة", "Short edge") },
          ]) : null}
        </>
      );
    }
    if (kind === "id") {
      return (
        <>
          {sectionTitle(tr(isArabic, "إعدادات بطاقة الهوية", "ID card options"), "badge")}
          {pills("idSize", [
            { value: "fit", label: tr(isArabic, "ملاءمة داخل الصفحة", "Fit to page") },
            { value: "actual", label: tr(isArabic, "الحجم الفعلي", "Actual size") },
          ])}
          <View style={[styles.fieldsRow, { flexDirection: direction }]}>
            {field("idCopies", tr(isArabic, "عدد النسخ", "Copies"), "1", "number-pad")}
            {field("idMargin", tr(isArabic, "الهامش (مم)", "Margin (mm)"), "12", "decimal-pad")}
          </View>
          {pills("idQuality", [
            { value: "standard", label: tr(isArabic, "قياسية", "Standard") },
            { value: "high", label: tr(isArabic, "عالية", "High") },
          ])}
        </>
      );
    }
    return null;
  };

  const face = (side: "front" | "back", uri: string | null) => {
    const label = side === "front" ? tr(isArabic, "الوجه الأمامي", "Front side") : tr(isArabic, "الوجه الخلفي", "Back side");
    return (
      <View key={side} style={[styles.faceCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
        <Text style={[styles.faceTitle, { color: colors.foreground }]}>{label}</Text>
        <Pressable onPress={() => onPickIdFace(side, "library")} style={[styles.secondaryButton, { borderColor: colors.primary, flexDirection: direction }]}>
          <MaterialIcons name="photo-library" color={colors.primary} size={17} />
          <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>{tr(isArabic, uri ? "تغيير الصورة" : "اختيار صورة", uri ? "Change image" : "Choose image")}</Text>
        </Pressable>
        <Pressable onPress={() => onPickIdFace(side, "files")} style={[styles.secondaryButton, { borderColor: colors.border, flexDirection: direction }]}>
          <MaterialIcons name="folder-open" color={colors.muted} size={17} />
          <Text style={[styles.secondaryButtonText, { color: colors.muted }]}>{tr(isArabic, "تصفح الملفات", "Browse files")}</Text>
        </Pressable>
        {uri ? (
          <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, `تدوير ${label}`, `Rotate ${label}`)} onPress={() => onRotateIdFace(side)} style={[styles.secondaryButton, { borderColor: colors.border, flexDirection: direction }]}>
            <MaterialIcons name="rotate-90-degrees-ccw" color={colors.primary} size={17} />
            <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>{tr(isArabic, "تدوير الصورة 90°", "Rotate image 90°")}</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={() => onPickIdFace(side, "camera")} style={[styles.secondaryButton, { borderColor: colors.border, flexDirection: direction }]}>
          <MaterialIcons name="photo-camera" color={colors.muted} size={17} />
          <Text style={[styles.secondaryButtonText, { color: colors.muted }]}>{tr(isArabic, "التقاط بالكاميرا", "Take photo")}</Text>
        </Pressable>
        <Pressable onPress={() => onScanIdFace(side)} style={[styles.secondaryButton, { borderColor: colors.border, flexDirection: direction }]}>
          <MaterialIcons name="document-scanner" color={colors.muted} size={17} />
          <Text style={[styles.secondaryButtonText, { color: colors.muted }]}>{tr(isArabic, "مسح عبر Kyocera", "Scan with Kyocera")}</Text>
        </Pressable>
      </View>
    );
  };

  const activeResult = result;
  const [saveName, setSaveName] = useState("");
  const resultUri = activeResult?.uri;
  useEffect(() => {
    setSaveName(resultUri ? fileBaseName(resultUri) : "");
  }, [resultUri]);
  const idPreviewFace = (side: "front" | "back", uri: string | null, rotation: number) => (
    <View key={side} style={[styles.idPreviewSide, { borderColor: colors.border, backgroundColor: colors.background }]}>
      <Text style={[styles.faceTitle, { color: colors.foreground }]}>
        {side === "front" ? tr(isArabic, "الوجه الأمامي", "Front side") : tr(isArabic, "الوجه الخلفي", "Back side")}
      </Text>
      {uri ? (
        <Image resizeMethod="resize"
          accessibilityLabel={side === "front" ? tr(isArabic, "معاينة الوجه الأمامي", "Front side preview") : tr(isArabic, "معاينة الوجه الخلفي", "Back side preview")}
          source={{ uri }}
          resizeMode="contain"
          style={[styles.idPreviewImage, normalizeRotation(rotation) ? { transform: [{ rotate: `${normalizeRotation(rotation)}deg` }] } : null]}
        />
      ) : (
        <MaterialIcons name="add-photo-alternate" color={colors.muted} size={30} />
      )}
    </View>
  );

  const editorPane = (
    <View testID="workflow-editor-pane" style={styles.editorPane}>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {sectionTitle(kind === "id" ? tr(isArabic, "اختر وجهي البطاقة", "Choose both card sides") : tr(isArabic, "اختيار الملفات", "Choose files"), "folder-open")}
        {kind === "id" ? (
          <View style={[styles.facesRow, { flexDirection: direction }]}>{face("front", frontUri)}{face("back", backUri)}</View>
        ) : (
          <>
            {kind === "images" ? (
              <View style={[styles.pickerOptionsRow, { flexDirection: direction }]}>
                <Pressable accessibilityRole="button" onPress={() => onPickFiles("gallery")} style={[styles.pickButton, styles.pickerOption, { backgroundColor: colors.primaryFill, flexDirection: direction }]}>
                  <MaterialIcons name="photo-library" color="#fff" size={18} />
                  <Text style={styles.pickButtonText}>{tr(isArabic, "اختيار من المعرض", "Choose from photos")}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => onPickFiles("files")} style={[styles.pickButton, styles.pickerOption, { backgroundColor: colors.primaryFill, flexDirection: direction }]}>
                  <MaterialIcons name="folder-open" color="#fff" size={18} />
                  <Text style={styles.pickButtonText}>{tr(isArabic, "تصفح الملفات", "Browse files")}</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable onPress={() => onPickFiles("files")} style={[styles.pickButton, { backgroundColor: colors.primaryFill, flexDirection: direction }]}>
                <MaterialIcons name="add" color="#fff" size={20} />
                <Text style={styles.pickButtonText}>{files.length ? tr(isArabic, "إضافة ملفات", "Add files") : tr(isArabic, "اختيار الملفات", "Choose files")}</Text>
              </Pressable>
            )}
            {files.length > 0 ? (
              <View style={[styles.fileList, { borderColor: colors.border, backgroundColor: colors.background }]}>
                {kind === "images" ? (
                  <View style={[styles.bulkBar, { borderBottomColor: colors.border, flexDirection: direction }]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={allChecked ? tr(isArabic, "إلغاء تحديد الكل", "Clear selection") : tr(isArabic, "تحديد كل الصور", "Select all images")}
                      onPress={() => setCheckedUris(allChecked ? [] : fileUris)}
                      style={[styles.bulkChip, { borderColor: colors.border, flexDirection: direction }]}
                    >
                      <MaterialIcons name={allChecked ? "check-box" : "check-box-outline-blank"} color={colors.primary} size={17} />
                      <Text style={[styles.bulkActionText, { color: colors.primary }]}>{allChecked ? tr(isArabic, "إلغاء التحديد", "Clear") : tr(isArabic, "تحديد الكل", "Select all")}</Text>
                    </Pressable>
                    {onRotateSelectedFiles ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tr(isArabic, "تدوير الصور المحددة", "Rotate selected images")}
                        accessibilityState={{ disabled: activeChecked.length === 0 }}
                        disabled={activeChecked.length === 0}
                        onPress={() => onRotateSelectedFiles(activeChecked)}
                        style={[styles.bulkChip, { borderColor: activeChecked.length ? colors.primary : colors.border, opacity: activeChecked.length ? 1 : 0.5, flexDirection: direction }]}
                      >
                        <MaterialIcons name="rotate-right" color={colors.primary} size={17} />
                        <Text style={[styles.bulkActionText, { color: colors.primary }]}>{tr(isArabic, `تدوير المحدد (${activeChecked.length})`, `Rotate selected (${activeChecked.length})`)}</Text>
                      </Pressable>
                    ) : null}
                    {onRotateAllFiles ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tr(isArabic, "تدوير كل الصور", "Rotate all images")}
                        onPress={onRotateAllFiles}
                        style={[styles.bulkChip, { borderColor: colors.border, flexDirection: direction }]}
                      >
                        <MaterialIcons name="rotate-right" color={colors.muted} size={17} />
                        <Text style={[styles.bulkActionText, { color: colors.muted }]}>{tr(isArabic, "تدوير الكل 90°", "Rotate all 90°")}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
                {files.map((file, index) => (
                  <WorkflowFileRow
                    key={file.uri}
                    file={file}
                    index={index}
                    total={files.length}
                    isArabic={isArabic}
                    selected={previewFile?.uri === file.uri}
                    canReorder={kind === "merge" || kind === "images"}
                    canRotate={kind === "images" && Boolean(file.mimeType?.startsWith("image/"))}
                    selectable={kind === "images"}
                    checked={activeChecked.includes(file.uri)}
                    colors={colors}
                    direction={direction}
                    onSelect={() => onSelectPreviewFile(file)}
                    onToggleChecked={() => setCheckedUris((current) => toggleSelected(pruneSelection(current, fileUris), file.uri))}
                    onMove={onMoveFile}
                    onRotate={() => onRotateFile(index)}
                    onRemove={() => onRemoveFile(index)}
                  />
                ))}
              </View>
            ) : (
              <View style={[styles.emptyFiles, { borderColor: colors.border, backgroundColor: colors.background }]}>
                <MaterialIcons name="description" color={colors.muted} size={27} />
                <Text style={[styles.emptyText, { color: colors.muted }]}>{tr(isArabic, "لم يتم اختيار ملف بعد", "No file selected yet")}</Text>
              </View>
            )}
          </>
        )}
      </View>


      {kind !== "id" && files.length > 0 ? (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {sectionTitle(tr(isArabic, "خيارات الأداة", "Tool options"), "tune")}
          {renderOptions()}
        </View>
      ) : null}
      {kind === "id" ? (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>{renderOptions()}</View>
      ) : null}

      {kind === "pages" && pageEdits.length > 0 ? (
        <View testID="workflow-page-editor" style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {sectionTitle(tr(isArabic, "ترتيب صفحات الملف", "Reorder document pages"), "view-list")}
          <ScrollView style={styles.pageEditList} contentContainerStyle={styles.pageEditRows} nestedScrollEnabled showsVerticalScrollIndicator>
            {pageEdits.map((edit, index) => (
              <WorkflowPageRow
                key={edit.sourcePage}
                edit={edit}
                index={index}
                total={pageEdits.length}
                active={selectedPageIndex === index}
                isArabic={isArabic}
                direction={direction}
                colors={colors}
                onSelect={() => onSelectPage?.(index)}
                onMove={(sourcePage, move) => onMovePage?.(sourcePage, move)}
                onRotate={(sourcePage) => onRotatePage?.(sourcePage)}
                onToggleOrientation={(sourcePage) => onTogglePageOrientation?.(sourcePage)}
                onDelete={(sourcePage) => onDeletePage?.(sourcePage)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );

  const firstIsPdf = Boolean(
    files[0] && (files[0].mimeType?.includes("pdf") || files[0].name.toLowerCase().endsWith(".pdf")),
  );
  const gridAvailable =
    kind === "pages"
      ? pageEdits.length > 0
      : kind === "images" || kind === "merge"
        ? files.length > 0
        : kind === "cut" || kind === "numbering" || kind === "extract" || kind === "pageimages" || kind === "print"
          ? files.length > 0 && firstIsPdf
          : false;
  const gridTitle =
    kind === "images"
      ? tr(isArabic, "عرض كل الصور وتعديلها", "View and edit all images")
      : kind === "merge"
        ? tr(isArabic, "عرض كل الملفات وترتيبها", "View and arrange all files")
        : kind === "pages"
          ? tr(isArabic, "عرض كل الصفحات وتعديلها", "View and edit all pages")
          : tr(isArabic, "عرض كل الصفحات", "View all pages");

  const previewPane = (
    <View testID="workflow-preview-pane" style={styles.previewPane}>
      <View style={[styles.card, styles.previewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {sectionTitle(tr(isArabic, "المعاينة", "Preview"), "visibility")}
        {!useWindow && onOpenPageGrid && gridAvailable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gridTitle}
            onPress={onOpenPageGrid}
            style={[styles.openGridButton, { borderColor: colors.primary, backgroundColor: `${colors.primary}12`, flexDirection: direction }]}
          >
            <MaterialIcons name="grid-view" color={colors.primary} size={20} />
            <View style={styles.openGridCopy}>
              <Text style={[styles.openGridTitle, { color: colors.primary, textAlign: isArabic ? "right" : "left" }]}>
                {gridTitle}
              </Text>
            </View>
            <MaterialIcons name={isArabic ? "chevron-left" : "chevron-right"} color={colors.primary} size={22} />
          </Pressable>
        ) : null}
        {kind === "merge" && files.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.previewFilePicker, { flexDirection: direction }]}>
            {files.map((file) => (
              <Pressable
                key={file.uri}
                accessibilityRole="button"
                accessibilityLabel={tr(isArabic, `معاينة ${file.name}`, `Preview ${file.name}`)}
                accessibilityState={{ selected: previewFile?.uri === file.uri }}
                onPress={() => onSelectPreviewFile(file)}
                style={[styles.previewFileChip, { backgroundColor: previewFile?.uri === file.uri ? colors.primaryFill : colors.background, borderColor: previewFile?.uri === file.uri ? colors.primary : colors.border }]}
              >
                <Text numberOfLines={1} style={[styles.previewFileChipText, { color: previewFile?.uri === file.uri ? "#fff" : colors.foreground }]}>{file.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {kind === "images" && files.length > 1 ? (
          <ScrollView testID="workflow-thumbnail-strip" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.thumbStrip, { flexDirection: direction }]}>
            {files.map((file, index) => {
              const active = previewFile?.uri === file.uri;
              const thumbRotation = normalizeRotation(file.rotation);
              return (
                <Pressable
                  key={file.uri}
                  accessibilityRole="button"
                  accessibilityLabel={tr(isArabic, `الانتقال إلى الصورة ${index + 1}`, `Go to image ${index + 1}`)}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    onSelectPreviewFile(file);
                  }}
                  style={[styles.stripThumb, { borderColor: active ? colors.primary : colors.border }]}
                >
                  <Image resizeMethod="resize" source={{ uri: file.uri }} resizeMode="cover" style={[styles.stripThumbImage, thumbRotation ? { transform: [{ rotate: `${thumbRotation}deg` }] } : null]} />
                  <Text style={[styles.stripThumbIndex, { backgroundColor: active ? colors.primaryFill : "#0008" }]}>{index + 1}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
        {previewIsImage ? (
          <View testID="workflow-zoom-bar" style={[styles.zoomBar, { borderColor: colors.border, backgroundColor: colors.background, flexDirection: direction }]}>
            {kind === "images" && files.length > 1 ? (
              <View style={[styles.imageNav, { flexDirection: direction }]}>
                <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "الصورة السابقة", "Previous image")} disabled={shownIndex <= 0} onPress={() => onSelectPreviewFile(files[shownIndex - 1])} style={[styles.zoomButton, shownIndex <= 0 ? { opacity: 0.35 } : null]}>
                  <MaterialIcons name={isArabic ? "chevron-right" : "chevron-left"} color={colors.primary} size={24} />
                </Pressable>
                <Text style={[styles.zoomCounter, { color: colors.muted }]}>{tr(isArabic, `صورة ${shownIndex + 1} من ${files.length}`, `Image ${shownIndex + 1} of ${files.length}`)}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "الصورة التالية", "Next image")} disabled={shownIndex >= files.length - 1} onPress={() => onSelectPreviewFile(files[shownIndex + 1])} style={[styles.zoomButton, shownIndex >= files.length - 1 ? { opacity: 0.35 } : null]}>
                  <MaterialIcons name={isArabic ? "chevron-left" : "chevron-right"} color={colors.primary} size={24} />
                </Pressable>
              </View>
            ) : <View style={styles.zoomSpacer} />}
            <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "تصغير", "Zoom out")} onPress={() => setZoom((current) => stepPreviewZoom(current, -1))} style={styles.zoomButton}>
              <MaterialIcons name="zoom-out" color={colors.primary} size={22} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "ملاءمة العرض", "Fit to width")} onPress={() => setZoom(1)} style={styles.zoomValue}>
              <Text style={[styles.zoomValueText, { color: colors.foreground }]}>{zoomPercent}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "تكبير", "Zoom in")} onPress={() => setZoom((current) => stepPreviewZoom(current, 1))} style={styles.zoomButton}>
              <MaterialIcons name="zoom-in" color={colors.primary} size={22} />
            </Pressable>
          </View>
        ) : null}
        {previewFile && kind !== "id" ? (
          <Text numberOfLines={1} style={[styles.fileMeta, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>{previewFile.name}</Text>
        ) : null}
        <View
          onLayout={(event: { nativeEvent: { layout: { width: number } } }) => setFrameWidth(event.nativeEvent.layout.width)}
          style={[styles.previewFrame, windowOpen ? { flex: 1 } : { height: frameHeight }, { backgroundColor: colors.background, borderColor: colors.border }]}
        >
          {kind === "id" ? (
            <View style={[styles.idPreviewContent, { flexDirection: direction }]}>
              {idPreviewFace("front", frontUri, frontRotation)}
              {idPreviewFace("back", backUri, backRotation)}
            </View>
          ) : showsResultPdf && previewOverrideUri ? (
            <PdfDocumentPreview key={previewOverrideUri} uri={previewOverrideUri} name={previewFile?.name ?? ""} isArabic={isArabic} style={styles.pdfPreview} unavailableLabel={tr(isArabic, "تعذرت المعاينة المضمنة لهذا الملف على هذا الجهاز.", "This file could not be previewed in the app on this device.")} />
          ) : kind === "images" && files.length > 0 ? (
            <PinchZoom zoom={zoom} onZoom={setZoom}>
            <ScrollView horizontal nestedScrollEnabled scrollEnabled={zoom > 1} showsHorizontalScrollIndicator={zoom > 1}>
              <ScrollView
                nestedScrollEnabled
                showsVerticalScrollIndicator
                style={{ width: baseWidth * zoom }}
                contentContainerStyle={styles.allImagesContent}
              >
                {(() => {
                  const file = files[shownIndex] ?? files[0];
                  const rotation = normalizeRotation(file.rotation);
                  return (
                    <View style={[styles.imagePreviewPage, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                      <Image resizeMethod="resize"
                        accessibilityLabel={tr(isArabic, `معاينة الصورة ${shownIndex + 1}: ${file.name}`, `Preview image ${shownIndex + 1}: ${file.name}`)}
                        source={{ uri: file.uri }}
                        resizeMode="contain"
                        style={[styles.previewImagePageImage, { height: (isWideLayout ? 470 : 340) * zoom }, rotation ? { transform: [{ rotate: `${rotation}deg` }] } : null]}
                      />
                    </View>
                  );
                })()}
              </ScrollView>
            </ScrollView>
            </PinchZoom>
          ) : previewFile ? (
            previewFile.mimeType?.startsWith("image/") ? (
              <PinchZoom zoom={zoom} onZoom={setZoom}>
              <ScrollView horizontal nestedScrollEnabled scrollEnabled={zoom > 1} showsHorizontalScrollIndicator={zoom > 1}>
                <ScrollView nestedScrollEnabled scrollEnabled={zoom > 1} style={{ width: baseWidth * zoom }} contentContainerStyle={{ minHeight: frameHeight * zoom }}>
                  <Image resizeMethod="resize"
                    accessibilityLabel={tr(isArabic, `معاينة ${previewFile.name}`, `Preview ${previewFile.name}`)}
                    source={{ uri: previewFile.uri }}
                    resizeMode="contain"
                    style={[{ width: baseWidth * zoom, height: frameHeight * zoom }, normalizeRotation(previewFile.rotation) ? { transform: [{ rotate: `${normalizeRotation(previewFile.rotation)}deg` }] } : null]}
                  />
                </ScrollView>
              </ScrollView>
              </PinchZoom>
            ) : (
              <PdfDocumentPreview key={previewOverrideUri ?? previewFile.uri} uri={previewOverrideUri ?? previewFile.uri} name={previewFile.name} isArabic={isArabic} style={styles.pdfPreview} unavailableLabel={tr(isArabic, "تعذرت المعاينة المضمنة لهذا الملف على هذا الجهاز.", "This file could not be previewed in the app on this device.")} />
            )
          ) : (
            <View style={styles.emptyFiles}>
              <MaterialIcons name="visibility" color={colors.muted} size={28} />
              <Text style={[styles.emptyText, { color: colors.muted }]}>{tr(isArabic, "اختر ملفًا", "Choose a file")}</Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );

  const previewCard = (
    <View testID="workflow-preview-card" style={styles.previewPane}>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {sectionTitle(tr(isArabic, "المعاينة", "Preview"), "visibility")}
        {previewFile ? (
          <Text numberOfLines={1} style={[styles.fileMeta, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
            {files.length > 1 ? `${files.length} ${tr(isArabic, "ملفات", "files")}` : previewFile.name}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr(isArabic, "فتح المعاينة", "Open preview")}
          accessibilityState={{ disabled: files.length === 0 }}
          disabled={files.length === 0}
          onPress={() => setWindowOpen(true)}
          style={[styles.openGridButton, { borderColor: colors.primary, backgroundColor: `${colors.primary}12`, flexDirection: direction, opacity: files.length === 0 ? 0.5 : 1 }]}
        >
          <MaterialIcons name="visibility" color={colors.primary} size={20} />
          <View style={styles.openGridCopy}>
            <Text style={[styles.openGridTitle, { color: colors.primary, textAlign: isArabic ? "right" : "left" }]}>{tr(isArabic, "معاينة", "Preview")}</Text>
            {files.length === 0 ? (
              <Text style={[styles.fileMeta, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>{tr(isArabic, "اختر ملفًا أولًا", "Choose a file first")}</Text>
            ) : null}
          </View>
          <MaterialIcons name={isArabic ? "chevron-left" : "chevron-right"} color={colors.primary} size={22} />
        </Pressable>
      </View>
    </View>
  );

  if (windowOpen) {
    return (
      <View testID="workflow-preview-window" style={[styles.screen, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { borderBottomColor: colors.border, flexDirection: direction }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "رجوع", "Back")} onPress={() => setWindowOpen(false)} style={[styles.backButton, { borderColor: colors.border, flexDirection: direction }]}>
            <MaterialIcons name={isArabic ? "arrow-forward" : "arrow-back"} color={colors.foreground} size={20} />
            <Text style={[styles.backText, { color: colors.foreground }]}>{tr(isArabic, "رجوع", "Back")}</Text>
          </Pressable>
          <View style={styles.headerCopy}>
            <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.foreground, textAlign: isArabic ? "right" : "left" }]}>{tr(isArabic, "المعاينة", "Preview")}</Text>
          </View>
          {gridAvailable && onOpenPageGrid ? (
            <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "التخطيط", "Layout")} onPress={onOpenPageGrid} style={[styles.layoutButton, { borderColor: colors.primary, backgroundColor: `${colors.primary}12`, flexDirection: direction }]}>
              <MaterialIcons name="grid-view" color={colors.primary} size={18} />
              <Text style={[styles.layoutButtonText, { color: colors.primary }]}>{tr(isArabic, "التخطيط", "Layout")}</Text>
            </Pressable>
          ) : null}
        </View>
        {/* No scroll view around the preview: a native PDF view inside one cannot be scrolled. */}
        <View style={[styles.workflowScroll, styles.content]}>{previewPane}</View>
      </View>
    );
  }

  return (
    <View testID="tool-workflow-screen" style={[styles.screen, { backgroundColor: colors.background }]}>
      <View testID="tool-workflow-header" style={[styles.header, { borderBottomColor: colors.border, flexDirection: direction }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "رجوع", "Back")} onPress={onBack} style={[styles.backButton, { borderColor: colors.border, flexDirection: direction }]}>
          <MaterialIcons name={isArabic ? "arrow-forward" : "arrow-back"} color={colors.foreground} size={20} />
          <Text style={[styles.backText, { color: colors.foreground }]}>{tr(isArabic, "رجوع", "Back")}</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text numberOfLines={1} style={[styles.headerTitle, { color: colors.foreground, textAlign: isArabic ? "right" : "left" }]}>{title}</Text>
        </View>
        <View style={[styles.headerIcon, { backgroundColor: `${colors.primary}14` }]}>
          <MaterialIcons name={kind === "print" ? "print" : kind === "id" ? "badge" : kind === "pages" ? "view-list" : kind === "cut" ? "content-cut" : kind === "numbering" ? "format-list-numbered" : kind === "extract" ? "photo-filter" : kind === "pageimages" ? "collections" : kind === "images" ? "photo-library" : "merge-type"} color={colors.primary} size={20} />
        </View>
      </View>

      {error ? (
        <View style={[styles.errorCard, { flexDirection: direction, borderColor: colors.error + "55", backgroundColor: colors.error + "14" }]}>
          <MaterialIcons name="error-outline" color={colors.error} size={21} />
          <View style={styles.errorCopy}>
            <Text style={[styles.errorTitle, { color: colors.error, textAlign: isArabic ? "right" : "left" }]}>{error.title}</Text>
            <Text style={[styles.errorHint, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>{error.hint}</Text>
          </View>
          <Pressable accessibilityLabel={tr(isArabic, "إغلاق التنبيه", "Dismiss error")} onPress={onDismissError}>
            <MaterialIcons name="close" color={colors.error} size={18} />
          </Pressable>
        </View>
      ) : null}

      <KeyboardScrollView style={styles.workflowScroll} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content, isWideLayout ? styles.contentWide : null]} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} automaticallyAdjustKeyboardInsets>
        <View
          testID="workflow-columns"
          style={[styles.workspaceColumns, { flexDirection: isWideLayout ? "row" : "column" }]}
        >
          {editorPane}
          {useWindow ? previewCard : previewPane}
        </View>
        {activeResult ? (
          <View style={[styles.resultCard, { backgroundColor: `${colors.success}12`, borderColor: `${colors.success}55` }]}>
            <View style={[styles.resultHeader, { flexDirection: direction }]}>
              <MaterialIcons name="check-circle" color={colors.success} size={23} />
              <Text style={[styles.resultTitle, { color: colors.success, textAlign: isArabic ? "right" : "left" }]}>{activeResult.title}</Text>
            </View>
            {activeResult.detail ? <Text style={[styles.helper, { color: colors.foreground, textAlign: isArabic ? "right" : "left" }]}>{activeResult.detail}</Text> : null}
            {activeResult.uri ? (
              <View>
                <Text style={[styles.fileMeta, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>
                  {(activeResult.uris?.length ?? 0) > 1 ? tr(isArabic, "اسم الملفات (يُضاف إليه رقم لكل ملف)", "File name (a number is added to each file)") : tr(isArabic, "اسم الملف", "File name")}
                </Text>
                <TextInput
                  testID="result-file-name"
                  accessibilityLabel={tr(isArabic, "اسم الملف", "File name")}
                  value={saveName}
                  onChangeText={setSaveName}
                  placeholder={tr(isArabic, "اكتب اسم الملف", "Type a file name")}
                  placeholderTextColor={colors.muted}
                  autoCorrect={false}
                  style={[styles.fileNameInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background, textAlign: isArabic ? "right" : "left" }]}
                />
              </View>
            ) : null}
            {activeResult.uri ? (
              <View style={[styles.resultActions, { flexDirection: direction }]}>
                {onSaveResult ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "حفظ على الجهاز", "Save to device")} onPress={() => onSaveResult(saveName)} style={[styles.secondaryButton, styles.resultAction, { borderColor: colors.primary, backgroundColor: `${colors.primary}12`, flexDirection: direction }]}>
                    <MaterialIcons name="save-alt" color={colors.primary} size={17} />
                    <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>{tr(isArabic, "حفظ على الجهاز", "Save to device")}</Text>
                  </Pressable>
                ) : null}
                {(activeResult.uris?.length ?? 0) > 1 ? null : <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "مشاركة", "Share")} onPress={() => onShareResult(saveName)} style={[styles.secondaryButton, styles.resultAction, { borderColor: colors.border, flexDirection: direction }]}>
                  <MaterialIcons name="share" color={colors.muted} size={17} />
                  <Text style={[styles.secondaryButtonText, { color: colors.muted }]}>{tr(isArabic, "مشاركة", "Share")}</Text>
                </Pressable>}
              </View>
            ) : null}
            {onUseResultIn ? (
              <TransferMenu targets={workflowTransferTargets(kind, activeResult)} isArabic={isArabic} onSelect={onUseResultIn} colors={colors} />
            ) : null}
            {(activeResult.uris?.length ?? 0) > 1 ? (
              <View style={{ gap: 6 }}>
                <Text style={[styles.helper, { color: colors.muted, textAlign: isArabic ? "right" : "left" }]}>{tr(isArabic, "اضغط على أي ملف لمشاركته أو فتحه في أداة أخرى. «حفظ على الجهاز» يحفظها كلها.", "Tap a file to share it or open it in another tool. “Save to device” saves them all.")}</Text>
                {activeResult.uris!.map((uri) => (
                  <Pressable
                    key={uri}
                    accessibilityRole="button"
                    onPress={() => onOpenResultFile?.(uri)}
                    style={[styles.secondaryButton, { borderColor: colors.border, flexDirection: direction, justifyContent: "flex-start" }]}
                  >
                    <MaterialIcons name={activeResult.mimeType?.startsWith("image/") ? "image" : "picture-as-pdf"} color={colors.primary} size={18} />
                    <Text numberOfLines={1} style={[styles.secondaryButtonText, { color: colors.foreground, flex: 1, textAlign: isArabic ? "right" : "left" }]}>{uri.split("/").pop()}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </KeyboardScrollView>

      <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        <Pressable disabled={!canRun || processing || idBusy} onPress={onRun} style={[styles.runButton, { backgroundColor: canRun && !processing && !idBusy ? colors.primaryFill : colors.border, flexDirection: direction }]}>
          {processing || idBusy ? <ActivityIndicator color="#fff" size="small" /> : <MaterialIcons name={kind === "print" ? "print" : kind === "id" ? "picture-as-pdf" : "play-arrow"} color="#fff" size={20} />}
          <Text style={styles.pickButtonText}>{processing || idBusy ? tr(isArabic, "جارٍ التنفيذ…", "Working…") : runLabel}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, minHeight: 0 },
  workflowScroll: { flex: 1, minHeight: 0 },
  header: { alignItems: "center", gap: 10, borderBottomWidth: 1, paddingHorizontal: 14, paddingVertical: 11 },
  backButton: { minHeight: 40, borderWidth: 1, borderRadius: 11, alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 9 },
  backText: { fontSize: FONT_SIZE.label, fontWeight: "800" },
  headerCopy: { flex: 1, minWidth: 0 },
  headerTitle: { fontFamily: APP_FONT_BOLD_FAMILY, fontSize: FONT_SIZE.subtitle, fontWeight: "900" },
  headerHint: { fontSize: FONT_SIZE.secondary, marginTop: 2 },
  headerIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  errorCard: { marginHorizontal: 14, marginTop: 10, padding: 10, borderWidth: 1, borderRadius: 11, alignItems: "center", gap: 8 },
  errorCopy: { flex: 1, gap: 2 },
  errorTitle: { fontFamily: APP_FONT_BOLD_FAMILY, fontSize: FONT_SIZE.secondary, fontWeight: "900" },
  errorHint: { fontSize: FONT_SIZE.secondary, lineHeight: LINE_HEIGHT.secondary },
  content: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14, gap: 11 },
  contentWide: { flexGrow: 1 },
  workspaceColumns: { gap: 12, alignItems: "stretch" },
  editorPane: { flex: 1, minWidth: 0, gap: 11 },
  previewPane: { flex: 1, minWidth: 0 },
  fileNameInput: { height: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: FONT_SIZE.body, marginTop: 4 },
  layoutButton: { height: 38, alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 },
  layoutButtonText: { fontSize: FONT_SIZE.body, fontWeight: "900" },
  card: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 10 },
  previewCard: { flex: 1, minWidth: 0 },
  sectionTitleRow: { alignItems: "center", gap: 7 },
  sectionTitle: { fontFamily: APP_FONT_BOLD_FAMILY, flex: 1, fontSize: FONT_SIZE.body, fontWeight: "900" },
  helper: { fontSize: FONT_SIZE.secondary, lineHeight: LINE_HEIGHT.secondary },
  pickButton: { minHeight: 43, alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 13, borderRadius: 12 },
  pickerOptionsRow: { gap: 7 },
  pickerOption: { flex: 1, minWidth: 0, paddingHorizontal: 6 },
  pickButtonText: { color: "#fff", fontSize: FONT_SIZE.label, fontWeight: "900" },
  fileList: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 8 },
  bulkBar: { flexWrap: "wrap", alignItems: "center", gap: 6, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  bulkChip: { minHeight: 34, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", gap: 5 },
  bulkActionText: { fontSize: FONT_SIZE.secondary, fontWeight: "900" },
  fileRow: { height: 62, alignItems: "center", gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 6 },
  checkButton: { width: 32, height: 40, alignItems: "center", justifyContent: "center" },
  fileThumbBox: { width: 42, height: 42, borderRadius: 8, borderWidth: 1.5, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  fileThumb: { width: 42, height: 42 },
  fileMain: { flex: 1, minWidth: 0, alignItems: "center", gap: 8 },
  fileIcon: { width: 36, height: 42, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  fileCopy: { flex: 1, minWidth: 0, gap: 3 },
  fileName: { fontSize: FONT_SIZE.secondary, fontWeight: "800" },
  fileMeta: { fontSize: FONT_SIZE.caption, lineHeight: LINE_HEIGHT.caption },
  fileActions: { flexDirection: "row", alignItems: "center", gap: 0 },
  iconButton: { width: 26, height: 30, alignItems: "center", justifyContent: "center" },
  dragHandle: { width: 54, height: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 1, borderRadius: 9 },
  fileDragLabel: { fontSize: FONT_SIZE.caption, fontWeight: "900" },
  emptyFiles: { minHeight: 86, borderWidth: 1, borderStyle: "dashed", borderRadius: 12, alignItems: "center", justifyContent: "center", gap: 6 },
  emptyText: { fontSize: FONT_SIZE.secondary, fontWeight: "700" },
  previewFrame: { minHeight: 320, borderWidth: 1, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  previewImage: { width: "100%", height: "100%" },
  thumbStrip: { gap: 6, paddingVertical: 2 },
  stripThumb: { width: 54, height: 54, borderRadius: 8, borderWidth: 2, overflow: "hidden" },
  stripThumbImage: { width: "100%", height: "100%" },
  stripThumbIndex: { position: "absolute", bottom: 0, left: 0, minWidth: 16, paddingHorizontal: 3, color: "#fff", fontSize: FONT_SIZE.caption, fontWeight: "900", textAlign: "center" },
  zoomBar: { minHeight: 40, borderWidth: 1, borderRadius: 10, alignItems: "center", justifyContent: "flex-end", gap: 2, paddingHorizontal: 6 },
  zoomCounter: { flex: 1, fontSize: FONT_SIZE.secondary, fontWeight: "800" },
  zoomSpacer: { flex: 1 },
  openGridButton: { minHeight: 56, borderWidth: 1.5, borderRadius: 12, alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  openGridCopy: { flex: 1, minWidth: 0, gap: 2 },
  openGridTitle: { fontFamily: APP_FONT_BOLD_FAMILY, fontSize: FONT_SIZE.label, fontWeight: "900" },
  cropPager: { alignItems: "center", justifyContent: "center", gap: 12 },
  zoomButton: { width: 38, height: 36, alignItems: "center", justifyContent: "center" },
  zoomValue: { minWidth: 52, height: 36, alignItems: "center", justifyContent: "center" },
  zoomValueText: { fontSize: FONT_SIZE.secondary, fontWeight: "900" },
  pdfPreview: { width: "100%", height: "100%" },
  previewFilePicker: { alignItems: "center", gap: 6, paddingVertical: 2 },
  previewFileChip: { minHeight: 32, maxWidth: 200, borderWidth: 1, borderRadius: 9, paddingHorizontal: 9, alignItems: "center", justifyContent: "center" },
  previewFileChipText: { fontSize: FONT_SIZE.secondary, fontWeight: "800" },
  imageNav: { flexDirection: "row", alignItems: "center", gap: 4 },
  allImagesContent: { gap: 8, padding: 7 },
  imagePreviewPage: { borderWidth: 1, borderRadius: 10, padding: 7, gap: 5 },
  previewImagePageImage: { width: "100%" },
  idPreviewContent: { flex: 1, width: "100%", minHeight: 0, alignItems: "stretch", gap: 8, padding: 8 },
  idPreviewSide: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 10, padding: 7, alignItems: "center", justifyContent: "center", gap: 7 },
  idPreviewImage: { width: "100%", height: "86%" },
  pageEditList: { maxHeight: 380 },
  pageEditRows: { gap: 6 },
  pageEditRow: { height: 52, borderWidth: 1, borderRadius: 10, paddingHorizontal: 5, paddingVertical: 4, alignItems: "center", gap: 4 },
  pageEditCopy: { flex: 1, minWidth: 0, gap: 2 },
  pageEditTitle: { fontFamily: APP_FONT_BOLD_FAMILY, fontSize: FONT_SIZE.secondary, fontWeight: "800" },
  pageEditMeta: { fontSize: FONT_SIZE.caption },
  pageEditActions: { flexDirection: "row", alignItems: "center", gap: 1 },
  pageDragHandle: { height: 32, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 1, borderRadius: 7, paddingHorizontal: 4 },
  pageDragLabel: { fontSize: FONT_SIZE.caption, fontWeight: "900" },
  pageActionButton: { width: 25, height: 32, alignItems: "center", justifyContent: "center" },
  notice: { alignItems: "center", gap: 7, borderWidth: 1, borderRadius: 11, padding: 9 },
  noticeText: { flex: 1, fontSize: FONT_SIZE.secondary, lineHeight: LINE_HEIGHT.secondary, fontWeight: "700" },
  pillRow: { flexWrap: "wrap", gap: 7 },
  pill: { minHeight: 34, alignItems: "center", justifyContent: "center", paddingHorizontal: 10, borderRadius: 10, borderWidth: 1 },
  pillText: { fontSize: FONT_SIZE.secondary, fontWeight: "800" },
  field: { flex: 1, minWidth: 72, gap: 5 },
  fieldLabel: { fontSize: FONT_SIZE.label, fontWeight: "700" },
  fieldsRow: { gap: 8 },
  input: { minHeight: 39, borderWidth: 1, borderRadius: 10, paddingHorizontal: 9, fontSize: FONT_SIZE.secondary, fontWeight: "700" },
  toggle: { minHeight: 38, borderWidth: 1, borderRadius: 10, paddingHorizontal: 9, alignItems: "center", gap: 7 },
  toggleText: { flex: 1, fontSize: FONT_SIZE.secondary, fontWeight: "800" },
  facesRow: { gap: 9 },
  faceCard: { flex: 1, borderWidth: 1, borderRadius: 12, padding: 8, alignItems: "stretch", gap: 6 },
  faceTitle: { fontFamily: APP_FONT_BOLD_FAMILY, fontSize: FONT_SIZE.secondary, fontWeight: "800", textAlign: "center" },
  secondaryButton: { minHeight: 36, borderWidth: 1, borderRadius: 10, alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 8 },
  secondaryButtonText: { fontSize: FONT_SIZE.secondary, fontWeight: "800" },
  resultCard: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  resultActions: { gap: 8 },
  resultAction: { flex: 1 },
  resultHeader: { alignItems: "center", gap: 7 },
  resultTitle: { fontFamily: APP_FONT_BOLD_FAMILY, flex: 1, fontSize: FONT_SIZE.label, fontWeight: "900" },
  footer: { borderTopWidth: 1, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 10 },
  runButton: { minHeight: 46, borderRadius: 13, alignItems: "center", justifyContent: "center", gap: 7 },
});
