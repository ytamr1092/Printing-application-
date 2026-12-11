import { Pressable, View } from "react-native";
import { Text } from "@/components/app-text";
import { useColors } from "@/hooks/use-colors";
import { Icon } from "./home-parts";
import { styles } from "./home-styles";

type WorkspaceHeaderProps = {
  title: string;
  hint: string;
  backLabel: string;
  isArabic: boolean;
  onBack: () => void;
};

export function WorkspaceHeader({
  title,
  hint,
  backLabel,
  isArabic,
  onBack,
}: WorkspaceHeaderProps) {
  const colors = useColors();

  return (
    <View
      style={[
        styles.workspaceHeader,
        { flexDirection: isArabic ? "row-reverse" : "row" },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        onPress={onBack}
        style={[styles.backButton, { borderColor: colors.border }]}
      >
        <Icon
          name={isArabic ? "arrow-forward" : "arrow-back"}
          color={colors.foreground}
          size={19}
        />
        <Text style={[styles.backButtonText, { color: colors.foreground }]}>
          {backLabel}
        </Text>
      </Pressable>
      <View style={styles.workspaceHeading}>
        <Text style={[styles.workspaceTitle, { color: colors.foreground }]}>
          {title}
        </Text>
        <Text style={[styles.workspaceHint, { color: colors.muted }]}>
          {hint}
        </Text>
      </View>
    </View>
  );
}
