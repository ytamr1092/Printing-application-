import { Pressable, View } from "react-native";
import { Text } from "@/components/app-text";
import { Icon } from "@/components/home/home-parts";
import { styles } from "@/components/home/home-styles";
import { useColors } from "@/hooks/use-colors";

export type MainDestination = "home" | "print" | "scan" | "pdf";

type Props = {
  active: MainDestination;
  isArabic: boolean;
  bottomInset: number;
  onSelect: (destination: MainDestination) => void;
};

const destinations: {
  id: MainDestination;
  icon: "home" | "print" | "document-scanner" | "picture-as-pdf";
  label: { ar: string; en: string };
}[] = [
  { id: "home", icon: "home", label: { ar: "الرئيسية", en: "Home" } },
  { id: "print", icon: "print", label: { ar: "طباعة", en: "Print" } },
  { id: "scan", icon: "document-scanner", label: { ar: "مسح", en: "Scan" } },
  { id: "pdf", icon: "picture-as-pdf", label: { ar: "PDF", en: "PDF" } },
];

export function HomeBottomNav({
  active,
  isArabic,
  bottomInset,
  onSelect,
}: Props) {
  const colors = useColors();

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bottomNav,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          paddingBottom: Math.max(bottomInset, 8),
        },
      ]}
    >
      {destinations.map((destination) => {
        const selected = active === destination.id;
        const label = destination.label[isArabic ? "ar" : "en"];
        return (
          <Pressable
            key={destination.id}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            onPress={() => onSelect(destination.id)}
            style={({ pressed }) => [
              styles.bottomNavItem,
              selected && { backgroundColor: colors.brandMint },
              pressed && { opacity: 0.76 },
            ]}
          >
            <Icon
              name={destination.icon}
              color={selected ? colors.brandInk : colors.muted}
              size={20}
            />
            <Text
              style={[
                styles.bottomNavLabel,
                { color: selected ? colors.brandInk : colors.muted },
              ]}
              numberOfLines={1}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
