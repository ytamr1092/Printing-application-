import React, { useRef, useState } from "react";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Dimensions, Modal, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { TRANSFER_LABELS, type TransferTarget } from "@/shared/media-tools";

type Props = {
  targets: TransferTarget[];
  isArabic: boolean;
  onSelect: (target: TransferTarget) => void;
  colors: { primary: string; border: string; surface: string; foreground: string };
};

type Anchor = { x: number; width: number; bottom: number };

/**
 * One "Send to another tool" button. Its list of tools floats in a rounded box right above the button,
 * over the rest of the screen, and closes when you tap outside it.
 */
export function TransferMenu({ targets, isArabic, onSelect, colors }: Props) {
  const buttonRef = useRef<any>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  if (!targets.length) return null;

  const open = () => {
    const node = buttonRef.current;
    if (node?.measureInWindow) {
      node.measureInWindow((x: number, y: number, width: number) => {
        setAnchor({ x, width, bottom: Dimensions.get("window").height - y + 8 });
      });
    } else {
      setAnchor({ x: 16, width: Dimensions.get("window").width - 32, bottom: 120 });
    }
  };

  return (
    <View>
      <Pressable
        ref={buttonRef}
        collapsable={false}
        accessibilityRole="button"
        accessibilityState={{ expanded: !!anchor }}
        onPress={open}
        style={[styles.button, { borderColor: colors.primary }]}
      >
        <MaterialIcons name="expand-less" color={colors.primary} size={20} />
        <Text style={[styles.buttonText, { color: colors.primary }]}>{isArabic ? "مشاركة إلى أداة أخرى" : "Send to another tool"}</Text>
      </Pressable>
      {anchor ? (
        <Modal transparent animationType="fade" visible onRequestClose={() => setAnchor(null)}>
          <Pressable accessibilityRole="button" accessibilityLabel={isArabic ? "إغلاق" : "Close"} onPress={() => setAnchor(null)} style={styles.backdrop} />
          <View
            testID="transfer-menu"
            style={[styles.menu, { left: anchor.x, width: anchor.width, bottom: anchor.bottom, backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            {targets.map((target, index) => (
              <Pressable
                key={target}
                accessibilityRole="button"
                onPress={() => {
                  setAnchor(null);
                  onSelect(target);
                }}
                style={[styles.item, index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null]}
              >
                <Text style={[styles.itemText, { color: colors.foreground, textAlign: isArabic ? "right" : "left" }]}>{TRANSFER_LABELS[target][isArabic ? 0 : 1]}</Text>
                <MaterialIcons name={isArabic ? "chevron-left" : "chevron-right"} color={colors.primary} size={22} />
              </Pressable>
            ))}
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "#00000066" },
  menu: { position: "absolute", borderWidth: 1, borderRadius: 24, paddingVertical: 6, overflow: "hidden", elevation: 12 },
  item: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 15, gap: 10 },
  itemText: { flex: 1, fontSize: 17, fontWeight: "800" },
  button: { borderWidth: 1, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  buttonText: { fontSize: 14, fontWeight: "800" },
});
