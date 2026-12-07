import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/app-text";
import { useColors } from "@/hooks/use-colors";
import { FONT_SIZE } from "@/constants/typography";
import type { PdfDocumentPreviewProps } from "./pdf-document-preview";

type NativePdfView = typeof import("@kishannareshpal/expo-pdf").PdfView;

export function PdfDocumentPreview({ uri, style, onError, unavailableLabel, isArabic = false }: PdfDocumentPreviewProps) {
  const colors = useColors();
  const [PdfView, setPdfView] = useState<NativePdfView | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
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
      <PdfView
        uri={uri}
        style={{ flex: 1, minHeight: 0 }}
        fitMode="width"
        pagingEnabled={false}
        pageGap={8}
        doubleTapToZoom
        onLoadComplete={({ pageCount: count }) => {
          setPageCount(count);
          setPageIndex(0);
        }}
        onPageChanged={({ pageIndex: current, pageCount: count }) => {
          setPageIndex(current);
          setPageCount(count);
        }}
        onError={() => onError?.()}
      />
      {pageCount > 1 ? (
        <View style={{ alignItems: "center", paddingVertical: 4, backgroundColor: colors.surfaceRaised }}>
          <Text accessibilityRole="text" style={{ color: colors.muted, fontSize: FONT_SIZE.secondary, fontWeight: "700" }}>
            {isArabic ? `صفحة ${pageIndex + 1} من ${pageCount}` : `Page ${pageIndex + 1} of ${pageCount}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
