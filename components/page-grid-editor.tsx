import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Text } from "@/components/app-text";
import { FONT_SIZE } from "@/constants/typography";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";

import { useGridDragReorder } from "@/components/use-grid-drag-reorder";
import { useColors } from "@/hooks/use-colors";
import { edgeScrollSpeed, normalizeRotation } from "@/shared/workflow-files";

export type GridItem = {
  key: string;
  /** Order number shown under the page. */
  label: string;
  thumbUri: string | null;
  rotation: number;
};

type Props = {
  title: string;
  items: GridItem[];
  selected: string[];
  isArabic: boolean;
  onToggle: (key: string) => void;
  onSelectAll: () => void;
  onClear: () => void;
  /** Present only where reordering makes sense; otherwise the grid is select-only. */
  onMove?: (from: number, to: number) => void;
  onRotateSelected?: () => void;
  onDeleteSelected?: () => void;
  /** Main action on the selection (extract, print selected, use as range...). */
  onExtractSelected?: () => void;
  extractLabel?: string;
  /** Extra content under the top bar (e.g. correction switches). */
  header?: React.ReactNode;
  /** Always-enabled main button above the action bar (e.g. "Continue"). */
  onConfirm?: () => void;
  confirmLabel?: string;
  /** Opens a large preview of the selected pages. */
  onPreviewSelected?: () => void;
  previewLabel?: string;
  extractIcon?: React.ComponentProps<typeof MaterialIcons>["name"];
  onClose: () => void;
};

const noopMove = () => {};

// Cells re-render only when what they show changes (not when a sibling's
// thumbnail arrives or the parent re-renders). Callbacks are stable wrappers.
function areCellPropsEqual(a: CellProps, b: CellProps) {
  return (
    a.item.key === b.item.key &&
    a.item.label === b.item.label &&
    a.item.thumbUri === b.item.thumbUri &&
    a.item.rotation === b.item.rotation &&
    a.index === b.index &&
    a.total === b.total &&
    a.cols === b.cols &&
    a.cellWidth === b.cellWidth &&
    a.cellHeight === b.cellHeight &&
    a.checked === b.checked &&
    a.isArabic === b.isArabic &&
    a.scrollY === b.scrollY &&
    Boolean(a.onMove) === Boolean(b.onMove) &&
    a.colors.primary === b.colors.primary &&
    a.colors.border === b.colors.border &&
    a.colors.muted === b.colors.muted
  );
}
const tr = (isArabic: boolean, ar: string, en: string) => (isArabic ? ar : en);
const PAGE_ASPECT = 0.7071;
const LABEL_HEIGHT = 30;
const CELL_PADDING = 8;

type CellProps = {
  item: GridItem;
  index: number;
  total: number;
  cols: number;
  cellWidth: number;
  cellHeight: number;
  checked: boolean;
  isArabic: boolean;
  colors: ReturnType<typeof useColors>;
  onToggle: (key: string) => void;
  onMove?: (from: number, to: number) => void;
  scrollY: number;
  getScrollY: () => number;
  onDragStart: () => void;
  onDragPoint: (fingerY: number) => void;
  onDragEnd: () => void;
};

const GridCell = memo(function GridCell({
  item,
  index,
  total,
  cols,
  cellWidth,
  cellHeight,
  checked,
  isArabic,
  colors,
  onToggle,
  onMove,
  scrollY,
  getScrollY,
  onDragStart,
  onDragPoint,
  onDragEnd,
}: CellProps) {
  const { handlers, dragging, offsetX, offsetY } = useGridDragReorder({
    index,
    total,
    cols,
    cellWidth,
    cellHeight,
    mirror: isArabic,
    onMove: onMove ?? noopMove,
    scrollY,
    getScrollY,
    onDragStart,
    onDragPoint,
    onDragEnd,
  });
  const rotation = normalizeRotation(item.rotation);
  const sideways = rotation === 90 || rotation === 270;
  const boxWidth = cellWidth - CELL_PADDING * 2;
  const boxHeight = cellHeight - CELL_PADDING * 2 - LABEL_HEIGHT;
  // A sideways page must shrink to stay inside the same box once rotated.
  const fit = sideways ? Math.min(boxWidth / boxHeight, boxHeight / boxWidth) : 1;

  return (
    <View
      testID={`grid-cell-${index}`}
      {...(onMove ? handlers : {})}
      style={[
        styles.cell,
        { width: cellWidth, height: cellHeight },
        dragging
          ? {
              zIndex: 30,
              elevation: 8,
              transform: [{ translateX: offsetX }, { translateY: offsetY }, { scale: 1.04 }],
            }
          : null,
      ]}
    >
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={tr(isArabic, `الصفحة ${item.label}`, `Page ${item.label}`)}
        onPress={() => onToggle(item.key)}
        style={styles.cellPressable}
      >
        <View
          style={[
            styles.sheet,
            {
              width: boxWidth,
              height: boxHeight,
              borderColor: checked ? colors.primary : colors.border,
              borderWidth: checked ? 2.5 : 1,
              backgroundColor: "#FFFFFF",
            },
          ]}
        >
          {item.thumbUri ? (
            <Image resizeMethod="resize"
              source={{ uri: item.thumbUri }}
              resizeMode="contain"
              style={[
                { width: boxWidth, height: boxHeight },
                rotation ? { transform: [{ rotate: `${rotation}deg` }, { scale: fit }] } : null,
              ]}
            />
          ) : (
            <Text style={[styles.placeholderNumber, { color: colors.muted }]}>{item.label}</Text>
          )}
          <View style={[styles.check, { left: 8, backgroundColor: checked ? colors.primaryFill : "rgba(255,255,255,0.9)", borderColor: checked ? colors.primary : colors.muted }]}>
            {checked ? <MaterialIcons name="check" color="#fff" size={16} /> : null}
          </View>
        </View>
        <Text style={[styles.pageLabel, { color: colors.muted }]}>{item.label}</Text>
      </Pressable>
    </View>
  );
}, areCellPropsEqual);

/**
 * Full-window page manager (like a document app's "all pages" view): a grid of
 * thumbnails. Tap selects, press-and-hold then drag reorders, and the bottom
 * bar rotates, deletes or extracts the selected pages.
 */
/** Cells mounted when the grid opens, and added per step afterwards. */
const FIRST_CELLS = 24;
const MORE_CELLS = 36;

export function PageGridEditor({
  title,
  items,
  selected,
  isArabic,
  onToggle,
  onSelectAll,
  onClear,
  onMove,
  onRotateSelected,
  onDeleteSelected,
  onExtractSelected,
  extractLabel,
  extractIcon,
  header,
  onConfirm,
  confirmLabel,
  onPreviewSelected,
  previewLabel,
  onClose,
}: Props) {
  const colors = useColors();
  const { width: windowWidth } = useWindowDimensions();
  const [measured, setMeasured] = useState(0);
  const [scrollY, setScrollY] = useState(0);
  // Cells are mounted a screenful at a time: opening a long document shows the first pages at once
  // and the app keeps answering touches while the rest are added in the background.
  const [mounted, setMounted] = useState(() => Math.min(items.length, FIRST_CELLS));
  useEffect(() => {
    if (mounted >= items.length) return undefined;
    const timer = setTimeout(() => setMounted((count) => Math.min(items.length, count + MORE_CELLS)), 30);
    return () => clearTimeout(timer);
  }, [mounted, items.length]);
  const scrollRef = useRef<ScrollView | null>(null);
  const viewportRef = useRef<View | null>(null);
  const scrollYRef = useRef(0);
  const draggingRef = useRef(false);
  const fingerY = useRef<number | null>(null);
  const viewport = useRef({ top: 0, height: 0 });
  const contentHeight = useRef(0);
  const scrollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopAutoScroll = useCallback(() => {
    draggingRef.current = false;
    fingerY.current = null;
    if (scrollTimer.current) clearInterval(scrollTimer.current);
    scrollTimer.current = null;
  }, []);
  const callbacks = useRef({ onMove, onToggle });
  callbacks.current = { onMove, onToggle };
  const stableMove = useCallback((from: number, to: number) => callbacks.current.onMove?.(from, to), []);
  const stableToggle = useCallback((key: string) => callbacks.current.onToggle(key), []);
  const getScrollY = useCallback(() => scrollYRef.current, []);
  const onDragPoint = useCallback((y: number) => {
    fingerY.current = y;
  }, []);
  // While a page is being dragged, scroll the grid when the finger nears an edge.
  const startAutoScroll = useCallback(() => {
    stopAutoScroll();
    draggingRef.current = true;
    viewportRef.current?.measureInWindow?.((_x: number, y: number, _w: number, height: number) => {
      viewport.current = { top: y, height };
    });
    scrollTimer.current = setInterval(() => {
      const y = fingerY.current;
      if (y === null || viewport.current.height <= 0) return;
      const speed = edgeScrollSpeed(y, viewport.current.top, viewport.current.height);
      if (!speed) return;
      const max = Math.max(0, contentHeight.current - viewport.current.height);
      const next = Math.min(Math.max(scrollYRef.current + speed, 0), max);
      if (next !== scrollYRef.current) scrollRef.current?.scrollTo?.({ y: next, animated: false });
    }, 16);
  }, [stopAutoScroll]);
  useEffect(() => stopAutoScroll, [stopAutoScroll]);
  const available = measured || windowWidth;
  const cols = available >= 900 ? 4 : available >= 600 ? 3 : 2;
  const cellWidth = Math.floor(available / cols);
  const cellHeight = Math.round((cellWidth - CELL_PADDING * 2) / PAGE_ASPECT) + CELL_PADDING * 2 + LABEL_HEIGHT;
  const direction = "row";
  const allSelected = items.length > 0 && selected.length === items.length;
  const none = selected.length === 0;

  const action = (
    label: string,
    icon: React.ComponentProps<typeof MaterialIcons>["name"],
    onPress: () => void,
    tint: string,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: none }}
      disabled={none}
      onPress={onPress}
      style={[styles.action, { opacity: none ? 0.4 : 1 }]}
    >
      <MaterialIcons name={icon} color={tint} size={26} />
      <Text style={[styles.actionLabel, { color: colors.foreground }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View testID="page-grid-editor" style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={[styles.topBar, { borderBottomColor: colors.border, flexDirection: direction }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={allSelected ? tr(isArabic, "إلغاء تحديد الكل", "Clear selection") : tr(isArabic, "تحديد الكل", "Select all")}
          onPress={allSelected ? onClear : onSelectAll}
          style={styles.topButton}
        >
          <Text style={[styles.topButtonText, { color: colors.primary }]}>{allSelected ? tr(isArabic, "إلغاء التحديد", "Clear") : tr(isArabic, "تحديد الكل", "Select all")}</Text>
        </Pressable>
        <View style={styles.topTitle}>
          <Text numberOfLines={1} style={[styles.titleText, { color: colors.foreground }]}>
            {tr(isArabic, `تم تحديد ${selected.length} من ${items.length} من الصفحات`, `${selected.length} of ${items.length} selected`)}
          </Text>
          <Text numberOfLines={1} style={[styles.hintText, { color: colors.muted }]}>{title}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={tr(isArabic, "إغلاق نافذة الصفحات", "Close pages window")} onPress={onClose} style={styles.topButton}>
          <MaterialIcons name={isArabic ? "chevron-left" : "chevron-right"} color={colors.foreground} size={30} />
        </Pressable>
      </View>
      {header}
      <Text style={[styles.hint, { color: colors.muted }]}>
        {onMove ? tr(isArabic, "اضغط للتحديد، واضغط مطولًا ثم اسحب لإعادة الترتيب", "Tap to select, press and hold then drag to reorder") : tr(isArabic, "اضغط للتحديد", "Tap to select")}
      </Text>
      <View ref={viewportRef} collapsable={false} style={styles.scroll}>
      <ScrollView
        testID="page-grid-scroll"
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.gridContent}
        scrollEventThrottle={16}
        onContentSizeChange={(_w: number, h: number) => {
          contentHeight.current = h;
        }}
        onScroll={(event: { nativeEvent: { contentOffset: { y: number } } }) => {
          scrollYRef.current = event.nativeEvent.contentOffset.y;
          if (draggingRef.current) setScrollY(scrollYRef.current);
        }}
        onLayout={(event: { nativeEvent: { layout: { width: number } } }) => setMeasured(event.nativeEvent.layout.width)}
      >
        <View testID="page-grid" style={[styles.grid, { flexDirection: direction }]}>
          {items.slice(0, Math.max(mounted, Math.min(items.length, FIRST_CELLS))).map((item, index) => (
            <GridCell
              key={item.key}
              item={item}
              index={index}
              total={items.length}
              cols={cols}
              cellWidth={cellWidth}
              cellHeight={cellHeight}
              checked={selected.includes(item.key)}
              isArabic={isArabic}
              colors={colors}
              onToggle={stableToggle}
              onMove={onMove ? stableMove : undefined}
              scrollY={scrollY}
              getScrollY={getScrollY}
              onDragStart={startAutoScroll}
              onDragPoint={onDragPoint}
              onDragEnd={stopAutoScroll}
            />
          ))}
        </View>
      </ScrollView>
      </View>
      {onConfirm ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={confirmLabel}
          onPress={onConfirm}
          style={[styles.confirm, { backgroundColor: colors.primaryFill }]}
        >
          <MaterialIcons name="check" color="#fff" size={20} />
          <Text style={styles.confirmText}>{confirmLabel}</Text>
        </Pressable>
      ) : null}
      {onDeleteSelected || onRotateSelected || onExtractSelected || onPreviewSelected ? (
        <View style={[styles.bottomBar, { borderTopColor: colors.border, backgroundColor: colors.surface, flexDirection: direction }]}>
          {onPreviewSelected ? action(previewLabel ?? tr(isArabic, "معاينة", "Preview"), "visibility", onPreviewSelected, colors.primary) : null}
          {onDeleteSelected ? action(tr(isArabic, "حذف", "Delete"), "delete-outline", onDeleteSelected, colors.error) : null}
          {onRotateSelected ? action(tr(isArabic, "تدوير", "Rotate"), "rotate-right", onRotateSelected, colors.primary) : null}
          {onExtractSelected ? action(extractLabel ?? tr(isArabic, "استخراج", "Extract"), extractIcon ?? "file-upload", onExtractSelected, colors.primary) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  confirm: { height: 48, marginHorizontal: 12, marginVertical: 8, borderRadius: 12, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
  confirmText: { color: "#fff", fontSize: FONT_SIZE.body, fontWeight: "900" },
  topBar: { minHeight: 58, alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 6 },
  topButton: { minWidth: 64, height: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  topButtonText: { fontSize: FONT_SIZE.body, fontWeight: "900" },
  topTitle: { flex: 1, alignItems: "center", paddingHorizontal: 4 },
  titleText: { fontSize: FONT_SIZE.body, fontWeight: "900" },
  hintText: { fontSize: FONT_SIZE.secondary, marginTop: 1 },
  hint: { fontSize: FONT_SIZE.secondary, textAlign: "center", paddingVertical: 8, fontWeight: "700" },
  scroll: { flex: 1, minHeight: 0 },
  gridContent: { paddingBottom: 24 },
  grid: { flexWrap: "wrap" },
  cell: { padding: 0 },
  cellPressable: { flex: 1, alignItems: "center", paddingTop: CELL_PADDING },
  sheet: { borderRadius: 6, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  placeholderNumber: { fontSize: 38, fontWeight: "900" },
  check: { position: "absolute", top: 8, width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  pageLabel: { height: LABEL_HEIGHT, fontSize: FONT_SIZE.body, fontWeight: "700", textAlignVertical: "center", paddingTop: 4 },
  bottomBar: { minHeight: 66, borderTopWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "space-around", paddingHorizontal: 10 },
  action: { minWidth: 70, alignItems: "center", gap: 2, paddingVertical: 6 },
  actionLabel: { fontSize: FONT_SIZE.secondary, fontWeight: "800" },
});
