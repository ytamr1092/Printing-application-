import React, { useState } from "react";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { TRANSFER_LABELS, type TransferTarget } from "@/shared/media-tools";

type Props = {
  targets: TransferTarget[];
  isArabic: boolean;
  onSelect: (target: TransferTarget) => void;
  colors: { primary: string; border: string; surface: string; foreground: string };
};

/** One "Send to another tool" button; its rounded list of tools opens right above it. */
export function TransferMenu({ targets, isArabic, onSelect, colors }: Props) {
  const [open, setOpen] = useState(false);
  if (!targets.length) return null;
  return (
    <View style={styles.wrap}>
      {open ? (
        <View testID="transfer-menu" style={[styles.menu, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {targets.map((target) => (
            <Pressable
              key={target}
              accessibilityRole="button"
              onPress={() => {
                setOpen(false);
                onSelect(target);
              }}
              style={styles.item}
            >
              <Text style={[styles.itemText, { color: colors.foreground, textAlign: isArabic ? "right" : "left" }]}>{TRANSFER_LABELS[target][isArabic ? 0 : 1]}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={[styles.button, { borderColor: colors.primary }]}
      >
        <MaterialIcons name={open ? "expand-more" : "expand-less"} color={colors.primary} size={20} />
        <Text style={[styles.buttonText, { color: colors.primary }]}>{isArabic ? "مشاركة إلى أداة أخرى" : "Send to another tool"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  menu: { borderWidth: 1, borderRadius: 16, paddingVertical: 4, overflow: "hidden" },
  item: { paddingHorizontal: 16, paddingVertical: 12 },
  itemText: { fontSize: 15, fontWeight: "700" },
  button: { borderWidth: 1, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  buttonText: { fontSize: 14, fontWeight: "800" },
});
