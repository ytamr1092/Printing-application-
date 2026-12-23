import React from "react";
import { View } from "react-native";
import { Icon } from "@/components/home/home-parts";
import { Button, SectionHeader, Tile, TileGrid } from "@/design-system/components";
import { useColors } from "@/hooks/use-colors";

type Labels = {
  startWithFile: string;
  quick: string;
  pdf: string;
  pdfHint: string;
  print: string;
  printHint: string;
  scan: string;
  scanHint: string;
  id: string;
  idHint: string;
  results: string;
  resultsHint: string;
  ai: string;
  aiHint: string;
};

type Props = {
  visible: boolean;
  colors: ReturnType<typeof useColors>;
  labels: Labels;
  onOpenPdf: () => void;
  onOpenPrint: () => void;
  onOpenScan: () => void;
  onOpenId: () => void;
  onOpenResults: () => void;
  onOpenAi: () => void;
  onStartWithFile: () => void;
};

/** Presents the home hero and quick actions; navigation remains owned by HomeScreen. */
export function HomeQuickActions({
  visible,
  colors,
  labels,
  onOpenPdf,
  onOpenPrint,
  onOpenScan,
  onOpenId,
  onOpenResults,
  onOpenAi,
  onStartWithFile,
}: Props) {

  return (
    <View style={visible ? undefined : { display: "none" }}>
      <View testID="start-with-file" style={{ marginBottom: 16 }}>
        <Button title={labels.startWithFile} onPress={onStartWithFile} icon={<Icon name="upload-file" color="#fff" size={20} />} />
      </View>
      <SectionHeader>{labels.quick}</SectionHeader>
      <TileGrid>
        <Tile
          icon={<Icon name="picture-as-pdf" color={colors.primary} size={23} />}
          title={labels.pdf}
          hint={labels.pdfHint}
          tint={colors.primary}
          onPress={onOpenPdf}
        />
        <Tile
          icon={<Icon name="print" color={colors.accent} size={23} />}
          title={labels.print}
          hint={labels.printHint}
          tint={colors.accent}
          onPress={onOpenPrint}
        />
        <Tile
          icon={<Icon name="document-scanner" color={colors.accentBright} size={23} />}
          title={labels.scan}
          hint={labels.scanHint}
          tint={colors.accentBright}
          onPress={onOpenScan}
        />
        <Tile
          icon={<Icon name="badge" color={colors.success} size={23} />}
          title={labels.id}
          hint={labels.idHint}
          tint={colors.success}
          onPress={onOpenId}
        />
        <Tile
          icon={<Icon name="folder-special" color={colors.primary} size={23} />}
          title={labels.results}
          hint={labels.resultsHint}
          tint={colors.primary}
          onPress={onOpenResults}
        />
        <Tile
          icon={<Icon name="auto-awesome" color={colors.accentBright} size={23} />}
          title={labels.ai}
          hint={labels.aiHint}
          tint={colors.accentBright}
          onPress={onOpenAi}
        />
      </TileGrid>
    </View>
  );
}
