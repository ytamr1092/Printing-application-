import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Card, Pill, SectionTitle } from "@/design-system/components";
import { useDesignTokens } from "@/design-system/use-design-tokens";

/**
 * Component playground (development only, like theme-lab). Shows each design-system
 * component in its states. Palette, theme and language are changed in Settings and
 * apply here immediately.
 */
export default function ComponentsLab() {
  const t = useDesignTokens();
  const [dpi, setDpi] = useState("300");
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.color.surface.page }} contentContainerStyle={{ padding: t.spacing.lg, gap: t.spacing.lg }}>
      <SectionTitle>Buttons</SectionTitle>
      <Card>
        <Button title="Primary" />
        <Button title="Quiet" variant="quiet" />
        <Button title="Disabled" disabled />
      </Card>
      <SectionTitle>Pills</SectionTitle>
      <Card>
        <View style={{ flexDirection: t.dir.row, gap: t.spacing.sm }}>
          {["200", "300", "600"].map((v) => (
            <Pill key={v} label={v} selected={dpi === v} onPress={() => setDpi(v)} />
          ))}
        </View>
      </Card>
      <SectionTitle>Type scale</SectionTitle>
      <Card>
        {Object.entries(t.type).map(([name, style]) => (
          <Text key={name} style={{ ...style, color: t.color.text.primary, textAlign: t.dir.textAlign }}>
            {name} · {style.fontSize}px
          </Text>
        ))}
      </Card>
    </ScrollView>
  );
}
