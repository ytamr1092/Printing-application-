import { memo, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/app-text";
import { useColors } from "@/hooks/use-colors";
import { FONT_SIZE } from "@/constants/typography";
import type { PdfDocumentPreviewProps } from "./pdf-document-preview";

type NativePdfView = typeof import("@kishannareshpal/expo-pdf").PdfView;

type PageState = { index: number; count: number };
type PageBadgeHandle = { set: ((state: PageState) => void) | null };

// The page counter lives in its own component so that scrolling only re-renders
// this small label, never the native PDF view.
const PageBadge = memo(function PageBadge({ handle, isArabic }: { handle: PageBadgeHandle; isArabic: boolean }) {
  const colors = useColors();
  const [page, setPage] = useState<PageState>({ index: 0, count: 0 });
  useEffect(() => {
    handle.set = (next) => setPage((prev) => (prev.index === next.index && prev.count === next.count ? prev : next));
    return () => {
      handle.set = null;
    };
  }, [handle]);
  if (page.count <= 1) return null;
  return (
    <View style={{ alignItems: "center", paddingVertical: 4, backgroundColor: colors.surfaceRaised }}>
      <Text accessibilityRole="text" style={{ color: colors.muted, fontSize: FONT_SIZE.secondary, fontWeight: "700" }}>
        {isArabic ? `صفحة ${page.index + 1} من ${page.count}` : `Page ${page.index + 1} of ${page.count}`}
      </Text>
    </View>
  );
});

export function PdfDocumentPreview({ uri, style, onError, unavailableLabel, isArabic = false }: PdfDocumentPreviewProps) {
  const colors = useColors();
  const [PdfView, setPdfView] = useState<NativePdfView | null>(null);
  const badge = useRef<PageBadgeHandle>({ set: null }).current;
  const errorHandler = useRef(onError);

  useEffect(() => {
    errorHandler.current = onError;
  }, [onError]);

  useEffect(() => {
    void import("@kishannareshpal/expo-pdf")
      .then(({ PdfView }) => setPdfView(() => PdfView as NativePdfView))
      .catch(() => errorHandler.current?.());
  }, []);

  if (!PdfView) {
    return (
      <View style={[{ flex: 1, alignItems: "center", justifyContent: "center" }, style]}>
        <Text style={{ color: colors.muted, textAlign: "center", fontSize: FONT_SIZE.label }}>
          {unavailableLabel || "PDF viewer unavailable. Use the external open option."}
        </Text>
      </View>
    );
  }

  return (
    <View style={[{ flex: 1, minHeight: 0 }, style]}>
      <StablePdf PdfView={PdfView} uri={uri} badge={badge} errorHandler={errorHandler} />
      <PageBadge handle={badge} isArabic={isArabic} />
    </View>
  );
}

const StablePdf = memo(function StablePdf({
  PdfView,
  uri,
  badge,
  errorHandler,
}: {
  PdfView: NativePdfView;
  uri: string;
  badge: PageBadgeHandle;
  errorHandler: { current: (() => void) | undefined };
}) {
  return useMemo(
    () => (
      <PdfView
        uri={uri}
        style={{ flex: 1, minHeight: 0 }}
        fitMode="width"
        pagingEnabled={false}
        pageGap={8}
        doubleTapToZoom
        onLoadComplete={({ pageCount }) => badge.set?.({ index: 0, count: pageCount })}
        onPageChanged={({ pageIndex, pageCount }) => badge.set?.({ index: pageIndex, count: pageCount })}
        onError={() => errorHandler.current?.()}
      />
    ),
    [PdfView, uri, badge, errorHandler],
  );
});
