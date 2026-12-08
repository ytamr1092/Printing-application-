import { MaterialIcons } from "@expo/vector-icons";
import type { StyleProp, ViewStyle } from "react-native";
import { View } from "react-native";
import { Text } from "@/components/app-text";
import { useColors } from "@/hooks/use-colors";
import { FONT_SIZE } from "@/constants/typography";

export type PdfDocumentPreviewProps = {
  uri: string;
  name: string;
  style?: StyleProp<ViewStyle>;
  isArabic?: boolean;
  onError?: () => void;
  unavailableLabel?: string;
};

export function PdfDocumentPreview({ style, unavailableLabel }: PdfDocumentPreviewProps) {
  const colors = useColors();
  return (
    <View style={[{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8 }, style]}>
      <MaterialIcons name="picture-as-pdf" color={colors.muted} size={34} />
      <Text style={{ color: colors.muted, textAlign: "center", fontSize: FONT_SIZE.label }}>
        {unavailableLabel || "عارض PDF المضمّن غير متاح على هذا النظام."}
      </Text>
    </View>
  );
}
