/**
 * Settings screen for the shell: theme mode, palette, language, and the avatar photo.
 *
 * Self-contained: it paints itself from the module's own tokens, so it looks right even
 * before the app's palette file is pointed at the charcoal values (INSTALL.md, step 4).
 * Direction comes from the language switch: everything here is laid out with start/end,
 * so the whole screen mirrors when the person picks English or Arabic.
 */

import { useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";

import { Text, TextInput } from "@/components/app-text";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";

import { HeaderAvatar } from "./header-avatar";
import { shellStrings } from "../i18n/strings";
import { useShellColors, useShellDirection } from "../theme/hooks";
import { paletteIds, palettes, paletteSwatch } from "../theme/tokens";
import { getShellState, setLanguage, setPaletteId, setProfile, setThemeMode, useShellState } from "../theme/store";
import type { PaletteId, ThemeMode } from "../theme/types";
import type { ShellColors } from "../theme/tokens";

/**
 * Copies the picked image out of the picker's cache so the avatar survives a cache
 * purge. Falls back to the picker URI when file access is unavailable.
 */
async function keepPhoto(uri: string): Promise<string> {
  try {
    const FileSystem = await import("expo-file-system/legacy");
    const directory = FileSystem.documentDirectory;
    if (!directory) return uri;
    const target = `${directory}printpilot-avatar-${Date.now()}.jpg`;
    await FileSystem.copyAsync({ from: uri, to: target });
    return target;
  } catch {
    return uri;
  }
}

/** Removes an avatar copy this module made earlier; anything else is left alone. */
async function discardPhoto(uri: string | null): Promise<void> {
  if (!uri || !uri.includes("printpilot-avatar-")) return;
  try {
    const FileSystem = await import("expo-file-system/legacy");
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // A leftover file is harmless.
  }
}

type SegmentOption<T extends string> = { value: T; label: string };

function Segmented<T extends string>({
  options,
  value,
  onChange,
  colors,
  row,
  label,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  colors: ShellColors;
  row: "row" | "row-reverse";
  label: string;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[
        styles.segmented,
        { flexDirection: row, backgroundColor: colors.surfaceRaised, borderColor: colors.border },
      ]}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[
              styles.segment,
              {
                backgroundColor: selected ? colors.primaryFill : "transparent",
                borderColor: selected ? colors.primaryFill : "transparent",
              },
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                { color: selected ? colors.onPrimaryFill : colors.muted },
              ]}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Card({
  children,
  colors,
  style,
}: {
  children: React.ReactNode;
  colors: ShellColors;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}

function SectionLabel({
  children,
  colors,
  textAlign,
}: {
  children: React.ReactNode;
  colors: ShellColors;
  textAlign: "right" | "left";
}) {
  return (
    <Text style={[styles.sectionLabel, { color: colors.foreground, textAlign }]}>
      {children}
    </Text>
  );
}

function Hint({
  children,
  colors,
  textAlign,
  tone = "muted",
}: {
  children: React.ReactNode;
  colors: ShellColors;
  textAlign: "right" | "left";
  tone?: "muted" | "warning";
}) {
  return (
    <Text
      style={[
        styles.hint,
        { color: tone === "warning" ? colors.warning : colors.muted, textAlign },
      ]}
    >
      {children}
    </Text>
  );
}

export function SettingsScreen() {
  const state = useShellState();
  const colors = useShellColors();
  const direction = useShellDirection();
  const insets = useSafeAreaInsets();
  const t = shellStrings(state.language);
  const [notice, setNotice] = useState<string | null>(null);

  const scheme = state.mode === "system" ? state.systemScheme : state.mode;

  const modeOptions = useMemo<SegmentOption<ThemeMode>[]>(
    () => [
      { value: "system", label: t.modeSystem },
      { value: "light", label: t.modeLight },
      { value: "dark", label: t.modeDark },
    ],
    [t],
  );

  const languageOptions = useMemo<SegmentOption<"ar" | "en">[]>(
    () => [
      { value: "ar", label: t.languageArabic },
      { value: "en", label: t.languageEnglish },
    ],
    [t],
  );

  const tokenRows: { name: string; value: string }[] = useMemo(
    () => [
      { name: "background", value: colors.background },
      { name: "surface", value: colors.surface },
      { name: "surfaceRaised", value: colors.surfaceRaised },
      { name: "foreground", value: colors.foreground },
      { name: "muted", value: colors.muted },
      { name: "border", value: colors.border },
      { name: "primary", value: colors.primary },
      { name: "primaryFill", value: colors.primaryFill },
      { name: "success", value: colors.success },
      { name: "warning", value: colors.warning },
      { name: "error", value: colors.error },
    ],
    [colors],
  );

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  const storePhoto = async (picked: string | undefined) => {
    if (!picked) return;
    const previous = getShellState().photoUri;
    const kept = await keepPhoto(picked);
    setProfile({ photoUri: kept });
    if (previous !== kept) await discardPhoto(previous);
    setNotice(null);
  };

  const pickPhotoFromGallery = async () => {
    try {
      const ImagePicker = await import("expo-image-picker");
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setNotice(t.pickerDenied);
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled) return;
      await storePhoto(result.assets?.[0]?.uri);
    } catch {
      // expo-image-picker not installed in this build: keep the initials.
      setNotice(t.pickerUnavailable);
    }
  };

  // Files app / Documents: works for images that are not in the gallery (Downloads,
  // Drive, WhatsApp documents...) and needs no media-library permission.
  const pickPhotoFromFiles = async () => {
    try {
      const DocumentPicker = await import("expo-document-picker");
      const result = await DocumentPicker.getDocumentAsync({
        type: "image/*",
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      await storePhoto(result.assets?.[0]?.uri);
    } catch {
      setNotice(t.pickerFailed);
    }
  };

  const pickPhoto = () => {
    Alert.alert(t.choosePhoto, undefined, [
      {
        text: t.photoFromGallery,
        onPress: () => {
          void pickPhotoFromGallery();
        },
      },
      {
        text: t.photoFromFiles,
        onPress: () => {
          void pickPhotoFromFiles();
        },
      },
      { text: t.back, style: "cancel" },
    ]);
  };

  const clearPhoto = () => {
    Alert.alert(t.removePhoto, undefined, [
      { text: t.back, style: "cancel" },
      {
        text: t.removePhoto,
        style: "destructive",
        onPress: () => {
          const previous = getShellState().photoUri;
          setProfile({ photoUri: null });
          void discardPhoto(previous);
        },
      },
    ]);
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, direction: direction.dir }]}>
      <KeyboardScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.header, { flexDirection: direction.row }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.back}
            onPress={goBack}
            style={({ pressed }) => [
              styles.backButton,
              {
                borderColor: colors.border,
                backgroundColor: colors.surface,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <MaterialIcons
              name={direction.rtl ? "arrow-forward" : "arrow-back"}
              size={19}
              color={colors.foreground}
            />
            <Text style={[styles.backText, { color: colors.foreground }]}>{t.back}</Text>
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={[styles.title, { color: colors.foreground, textAlign: direction.textAlign }]}>
              {t.title}
            </Text>
            <Text style={[styles.subtitle, { color: colors.muted, textAlign: direction.textAlign }]}>
              {t.hint}
            </Text>
          </View>
        </View>

        {/* Appearance */}
        <Card colors={colors}>
          <SectionLabel colors={colors} textAlign={direction.textAlign}>
            {t.appearanceSection}
          </SectionLabel>

          <Text style={[styles.fieldLabel, { color: colors.muted, textAlign: direction.textAlign }]}>
            {t.themeModeLabel}
          </Text>
          <Segmented
            options={modeOptions}
            value={state.mode}
            onChange={setThemeMode}
            colors={colors}
            row={direction.row}
            label={t.themeModeLabel}
          />
          <Hint colors={colors} textAlign={direction.textAlign}>
            {state.mode === "system"
              ? `${t.modeSystemHint} · ${scheme === "dark" ? t.modeDark : t.modeLight}`
              : scheme === "dark"
                ? t.modeDark
                : t.modeLight}
          </Hint>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <Text style={[styles.fieldLabel, { color: colors.muted, textAlign: direction.textAlign }]}>
            {t.paletteLabel}
          </Text>
          {paletteIds.map((id: PaletteId) => {
            const definition = palettes[id];
            const selected = state.paletteId === id;
            const swatches = paletteSwatch(definition.schemes[scheme]);
            return (
              <Pressable
                key={id}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={definition.label[state.language]}
                onPress={() => setPaletteId(id)}
                style={({ pressed }) => [
                  styles.paletteCard,
                  {
                    borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected ? colors.surfaceRaised : colors.background,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <View style={[styles.paletteTop, { flexDirection: direction.row }]}>
                  <View style={[styles.swatches, { flexDirection: direction.row }]}>
                    {swatches.map((value, index) => (
                      <View
                        key={`${id}-${index}`}
                        style={[
                          styles.swatch,
                          { backgroundColor: value, borderColor: colors.border },
                        ]}
                      />
                    ))}
                  </View>
                  <Text style={[styles.paletteName, { color: colors.foreground }]} numberOfLines={1}>
                    {definition.label[state.language]}
                  </Text>
                  <View
                    style={[
                      styles.badge,
                      {
                        borderColor: selected ? colors.primary : colors.border,
                        backgroundColor: selected ? colors.primary : "transparent",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        { color: selected ? colors.onPrimaryFill : colors.muted },
                      ]}
                    >
                      {definition.isDefault ? t.paletteDefault : t.palettePreset}
                    </Text>
                  </View>
                </View>
                <Text
                  style={[styles.paletteNote, { color: colors.muted, textAlign: direction.textAlign }]}
                >
                  {definition.note[state.language]}
                </Text>
              </Pressable>
            );
          })}

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <Text style={[styles.fieldLabel, { color: colors.muted, textAlign: direction.textAlign }]}>
            {t.tokensLabel}
          </Text>
          <View style={styles.tokenGrid}>
            {tokenRows.map((row) => (
              <View key={row.name} style={styles.tokenRow}>
                <View style={[styles.tokenChip, { backgroundColor: row.value, borderColor: colors.border }]} />
                <Text style={[styles.tokenName, { color: colors.muted }]} numberOfLines={1}>
                  {row.name}
                </Text>
                <Text style={[styles.tokenValue, { color: colors.foreground }]} numberOfLines={1}>
                  {row.value}
                </Text>
              </View>
            ))}
          </View>
        </Card>

        {/* Language */}
        <Card colors={colors}>
          <SectionLabel colors={colors} textAlign={direction.textAlign}>
            {t.languageSection}
          </SectionLabel>
          <Text style={[styles.fieldLabel, { color: colors.muted, textAlign: direction.textAlign }]}>
            {t.languageLabel}
          </Text>
          <Segmented
            options={languageOptions}
            value={state.language}
            onChange={setLanguage}
            colors={colors}
            row={direction.row}
            label={t.languageLabel}
          />
          <Hint colors={colors} textAlign={direction.textAlign}>
            {t.languageHint}
          </Hint>
        </Card>

        {/* Profile */}
        <Card colors={colors}>
          <SectionLabel colors={colors} textAlign={direction.textAlign}>
            {t.profileSection}
          </SectionLabel>
          <View style={[styles.profileRow, { flexDirection: direction.row }]}>
            <HeaderAvatar size={64} />
            <View style={styles.profileFields}>
              <Text style={[styles.fieldLabel, { color: colors.muted, textAlign: direction.textAlign }]}>
                {t.nameLabel}
              </Text>
              <TextInput
                value={state.name}
                onChangeText={(value) => setProfile({ name: value })}
                placeholder={t.namePlaceholder}
                placeholderTextColor={colors.muted}
                returnKeyType="done"
                style={[
                  styles.input,
                  {
                    color: colors.foreground,
                    backgroundColor: colors.surfaceRaised,
                    borderColor: colors.border,
                    textAlign: direction.textAlign,
                    writingDirection: direction.writingDirection,
                  },
                ]}
              />
            </View>
          </View>

          <View style={[styles.photoActions, { flexDirection: direction.row }]}>
            <Pressable
              accessibilityRole="button"
              onPress={pickPhoto}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: colors.primaryFill, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <MaterialIcons name="photo-camera" size={18} color={colors.onPrimaryFill} />
              <Text style={[styles.primaryButtonText, { color: colors.onPrimaryFill }]}>
                {t.choosePhoto}
              </Text>
            </Pressable>
            {state.photoUri ? (
              <Pressable
                accessibilityRole="button"
                onPress={clearPhoto}
                style={({ pressed }) => [
                  styles.outlineButton,
                  { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text style={[styles.outlineButtonText, { color: colors.foreground }]}>
                  {t.removePhoto}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Hint colors={colors} textAlign={direction.textAlign}>
            {t.photoHint}
          </Hint>
          {notice ? (
            <Hint colors={colors} textAlign={direction.textAlign} tone="warning">
              {notice}
            </Hint>
          ) : null}
        </Card>
      </KeyboardScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 18, gap: 14 },
  header: { alignItems: "center", gap: 12, marginBottom: 2 },
  headerCopy: { flex: 1, gap: 2 },
  backButton: {
    minHeight: 40,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  backText: { fontSize: 14, fontWeight: "700" },
  title: { fontSize: 22, fontWeight: "700" },
  subtitle: { fontSize: 13 },
  card: { borderRadius: 17, borderWidth: 1, padding: 14, gap: 9 },
  sectionLabel: { fontSize: 19, fontWeight: "700" },
  fieldLabel: { fontSize: 13, fontWeight: "600" },
  hint: { fontSize: 13, lineHeight: 19 },
  divider: { height: 1, marginVertical: 4 },
  segmented: { borderRadius: 12, borderWidth: 1, padding: 3, gap: 3 },
  segment: {
    flex: 1,
    minHeight: 36,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  segmentText: { fontSize: 13, fontWeight: "700" },
  paletteCard: { borderRadius: 13, borderWidth: 1.5, padding: 11, gap: 6 },
  paletteTop: { alignItems: "center", gap: 8 },
  swatches: { gap: 4 },
  swatch: { width: 16, height: 16, borderRadius: 5, borderWidth: 1 },
  paletteName: { flex: 1, fontSize: 15, fontWeight: "700" },
  badge: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: "700" },
  paletteNote: { fontSize: 12, lineHeight: 17 },
  tokenGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tokenRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    width: "48%",
    minHeight: 26,
    // Token names and hex values are code: read them left to right in both languages.
    direction: "ltr",
  },
  tokenChip: { width: 16, height: 16, borderRadius: 5, borderWidth: 1 },
  tokenName: { fontSize: 11, flexShrink: 1 },
  tokenValue: { fontSize: 11, marginStart: "auto" },
  profileRow: { alignItems: "center", gap: 12 },
  profileFields: { flex: 1, gap: 5 },
  input: {
    minHeight: 44,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  photoActions: { gap: 8, alignItems: "center" },
  primaryButton: {
    minHeight: 44,
    borderRadius: 11,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  primaryButtonText: { fontSize: 14, fontWeight: "700" },
  outlineButton: {
    minHeight: 44,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  outlineButtonText: { fontSize: 14, fontWeight: "700" },
});
