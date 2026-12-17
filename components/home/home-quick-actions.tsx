import { View } from "react-native";
import { Text } from "@/components/app-text";
import { Icon, ActionCard, SectionTitle } from "@/components/home/home-parts";
import { useColors } from "@/hooks/use-colors";
import { styles } from "@/components/home/home-styles";

type Labels = {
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
  isArabic: boolean;
  colors: ReturnType<typeof useColors>;
  readableText: string;
  readableMuted: string;
  labels: Labels;
  onOpenPdf: () => void;
  onOpenPrint: () => void;
  onOpenScan: () => void;
  onOpenId: () => void;
  onOpenResults: () => void;
  onOpenAi: () => void;
};

/** Presents the home hero and quick actions; navigation remains owned by HomeScreen. */
export function HomeQuickActions({
  visible,
  isArabic,
  colors,
  readableText,
  readableMuted,
  labels,
  onOpenPdf,
  onOpenPrint,
  onOpenScan,
  onOpenId,
  onOpenResults,
  onOpenAi,
}: Props) {

  return (
    <View style={visible ? undefined : { display: "none" }}>
      <SectionTitle title={labels.quick} colors={colors} />
      <View style={styles.actionsGrid}>
        <ActionCard
          icon="picture-as-pdf"
          title={labels.pdf}
          hint={labels.pdfHint}
          color={colors.primary}
          textColor={readableText}
          mutedColor={readableMuted}
          onPress={onOpenPdf}
        />
        <ActionCard
          icon="print"
          title={labels.print}
          hint={labels.printHint}
          color={colors.accent}
          textColor={readableText}
          mutedColor={readableMuted}
          onPress={onOpenPrint}
        />
        <ActionCard
          icon="document-scanner"
          title={labels.scan}
          hint={labels.scanHint}
          color={colors.accentBright}
          textColor={readableText}
          mutedColor={readableMuted}
          onPress={onOpenScan}
        />
        <ActionCard
          icon="badge"
          title={labels.id}
          hint={labels.idHint}
          color={colors.success}
          textColor={readableText}
          mutedColor={readableMuted}
          onPress={onOpenId}
        />
        <ActionCard
          icon="folder-special"
          title={labels.results}
          hint={labels.resultsHint}
          color={colors.primary}
          textColor={readableText}
          mutedColor={readableMuted}
          onPress={onOpenResults}
        />
        <ActionCard
          icon="auto-awesome"
          title={labels.ai}
          hint={labels.aiHint}
          color={colors.accentBright}
          textColor={readableText}
          mutedColor={readableMuted}
          onPress={onOpenAi}
        />
      </View>
    </View>
  );
}
