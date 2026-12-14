import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "@/components/app-text";

type Palette = { id: string; name: string; description: string; background: string; surface: string; raised: string; primary: string; accent: string; text: string; muted: string; border: string; };
const PALETTES: Palette[] = [
  { id: "cyan", name: "Black & Cyan", description: "أسود عميق مع سماوي واضح", background: "#05080B", surface: "#0E1A24", raised: "#172B39", primary: "#00B4F0", accent: "#FFFFFF", text: "#FFFFFF", muted: "#A9BBC8", border: "#293B49" },
  { id: "violet", name: "Violet Dusk", description: "بنفسجي هادئ مع وردي وبيج", background: "#211629", surface: "#502D55", raised: "#633B63", primary: "#935073", accent: "#F6DBC0", text: "#F8F4E9", muted: "#D2BECE", border: "#765B76" },
  { id: "banking", name: "Dark Banking", description: "فحمي مع مرجاني متوهج", background: "#151B23", surface: "#202A35", raised: "#2B3743", primary: "#FF746D", accent: "#F6A39C", text: "#F5F7FA", muted: "#AAB4C0", border: "#3A4652" },
];
const TOKENS = [{ id: "background", label: "الخلفية" }, { id: "surface", label: "البطاقات" }, { id: "primary", label: "اللون الأساسي" }, { id: "accent", label: "لون مساعد" }] as const;
type Token = typeof TOKENS[number]["id"];
const HEX = /^#[0-9A-Fa-f]{6}$/;

export default function ThemePlaygroundScreen() {
  const router = useRouter();
  const [paletteId, setPaletteId] = useState("cyan");
  const [mode, setMode] = useState<"dark" | "light">("dark");
  const [custom, setCustom] = useState<Palette | null>(null);
  const [assignTo, setAssignTo] = useState<Token>("primary");
  const [hexInput, setHexInput] = useState("#00B4F0");
  const base = PALETTES.find((p) => p.id === paletteId) ?? PALETTES[0];
  const palette = custom ?? base;
  const c = useMemo(() => mode === "dark" ? palette : ({
    ...palette,
    background: "#F4F7FA",
    surface: "#FFFFFF",
    raised: "#E9F0F5",
    text: "#17212B",
    muted: "#5C6B78",
    border: "#D5DEE6",
  }), [palette, mode]);
  const updateToken = (token: Token, value: string) => {
    if (!HEX.test(value)) return;
    setCustom({ ...(custom ?? base), [token]: value.toUpperCase() });
  };
  const choosePalette = (id: string) => {
    setPaletteId(id);
    setCustom(null);
    const selected = PALETTES.find((p) => p.id === id) ?? PALETTES[0];
    setHexInput(selected[assignTo]);
  };
  const copyPalette = () => {
    const value = TOKENS.map((t) => `${t.label}: ${palette[t.id]}`).join("\n");
    Alert.alert("لوحة الألوان", value);
  };

  return (
    <SafeAreaView style={[s.safe, { backgroundColor: c.background }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.top}>
          <Pressable onPress={() => router.back()} style={[s.back, { borderColor: c.border, backgroundColor: c.surface }]}>
            <Text style={{ color: c.text, fontSize: 15 }}>رجوع</Text>
          </Pressable>
          <View style={{ flex: 1, alignItems: "flex-end" }}>
            <Text style={[s.kicker, { color: c.primary }]}>PRINTPILOT · DESIGN LAB</Text>
            <Text style={[s.heading, { color: c.text }]}>مختبر الألوان</Text>
            <Text style={[s.subheading, { color: c.muted }]}>جرّب شكل التطبيق قبل اعتماد الهوية</Text>
          </View>
        </View>

        <Text style={[s.sectionTitle, { color: c.text }]}>اختر لوحة الألوان</Text>
        <View style={s.paletteList}>
          {PALETTES.map((p) => (
            <Pressable key={p.id} onPress={() => choosePalette(p.id)} style={[s.paletteChoice, { backgroundColor: c.surface, borderColor: paletteId === p.id ? c.primary : c.border, borderWidth: paletteId === p.id ? 2 : 1 }]}>
              <View style={s.swatches}>
                {[p.background, p.surface, p.primary, p.accent].map((color) => <View key={color} style={[s.swatch, { backgroundColor: color, borderColor: c.border }]} />)}
              </View>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                <Text style={[s.choiceName, { color: c.text }]}>{p.name}</Text>
                <Text style={[s.small, { color: c.muted }]}>{p.description}</Text>
              </View>
              {paletteId === p.id ? <Text style={{ color: c.primary, fontWeight: "900" }}>✓</Text> : null}
            </Pressable>
          ))}
        </View>

        <View style={s.rowBetween}>
          <Text style={[s.sectionTitle, { color: c.text }]}>معاينة التطبيق</Text>
          <View style={[s.modeSwitch, { backgroundColor: c.surface, borderColor: c.border }]}>
            {(["dark", "light"] as const).map((m) => <Pressable key={m} onPress={() => setMode(m)} style={[s.modeButton, mode === m && { backgroundColor: c.primary }]}><Text style={{ color: mode === m ? (mode === "dark" ? "#071018" : "#FFFFFF") : c.muted, fontWeight: "800" }}>{m === "dark" ? "داكن" : "فاتح"}</Text></Pressable>)}
          </View>
        </View>

        <View style={[s.phone, { backgroundColor: c.background, borderColor: c.border }]}>
          <View style={[s.appHeader, { borderBottomColor: c.border }]}>
            <View style={[s.avatar, { backgroundColor: c.primary }]}><Text style={{ color: "#071018", fontWeight: "900" }}>P</Text></View>
            <View style={{ flex: 1, alignItems: "flex-end" }}>
              <Text style={[s.appName, { color: c.text }]}>PrintPilot</Text>
              <Text style={[s.small, { color: c.muted }]}>مساحة المستندات الذكية</Text>
            </View>
            <View style={[s.statusDot, { backgroundColor: "#35C98A" }]} />
          </View>
          <View style={[s.hero, { backgroundColor: c.primary }]}>
            <Text style={[s.heroKicker, { color: "#071018" }]}>مساحة عملك جاهزة</Text>
            <Text style={[s.heroTitle, { color: "#071018" }]}>أنجز مستندك بثقة</Text>
            <Text style={[s.heroBody, { color: "#10222B" }]}>طباعة، مسح ضوئي، وتنظيم — في مكان واحد.</Text>
            <View style={[s.heroAction, { backgroundColor: c.background }]}><Text style={{ color: c.text, fontWeight: "900" }}>ابدأ الآن ←</Text></View>
          </View>
          <View style={s.rowBetween}>
            <Text style={[s.small, { color: c.primary, fontWeight: "800" }]}>عرض الكل</Text>
            <Text style={[s.cardTitle, { color: c.text }]}>أدوات سريعة</Text>
          </View>
          <View style={s.tiles}>
            {[["▤", "ملفات PDF", "دمج وتعديل"], ["▣", "الطباعة", "إعدادات متقدمة"], ["⌁", "الماسح الضوئي", "مسح المستندات"], ["▧", "صور إلى PDF", "إنشاء ملف"]].map(([icon, title, hint]) => (
              <View key={title} style={[s.tile, { backgroundColor: c.surface, borderColor: c.border }]}>
                <View style={[s.tileIcon, { backgroundColor: c.primary + "24" }]}><Text style={{ color: c.primary, fontSize: 21 }}>{icon}</Text></View>
                <Text style={[s.tileTitle, { color: c.text }]}>{title}</Text>
                <Text style={[s.small, { color: c.muted }]}>{hint}</Text>
              </View>
            ))}
          </View>
          <View style={[s.fileCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={s.rowBetween}><Text style={[s.small, { color: c.primary }]}>PDF · 2.4 MB</Text><Text style={[s.cardTitle, { color: c.text }]}>آخر ملف</Text></View>
            <Text style={[s.small, { color: c.muted, textAlign: "right" }]}>محاضرة علم الأدوية.pdf</Text>
            <View style={[s.progress, { backgroundColor: c.raised }]}><View style={[s.progressFill, { backgroundColor: c.primary }]} /></View>
          </View>
          <View style={[s.bottomBar, { backgroundColor: c.surface, borderColor: c.border }]}>
            {["الرئيسية", "طباعة", "مسح", "PDF"].map((label, i) => <View key={label} style={[s.navItem, i === 0 && { backgroundColor: c.primary + "25" }]}><Text style={{ color: i === 0 ? c.primary : c.muted, fontSize: 12, fontWeight: "800" }}>{["⌂", "▣", "⌁", "▤"][i]}</Text><Text style={{ color: i === 0 ? c.primary : c.muted, fontSize: 10 }}>{label}</Text></View>)}
          </View>
        </View>

        <View style={[s.editor, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={[s.sectionTitle, { color: c.text }]}>امزج الألوان بنفسك</Text>
          <Text style={[s.small, { color: c.muted, textAlign: "right" }]}>اختر عنصرًا من التطبيق، ثم أدخل كود اللون أو اختر لونًا من لوحة أخرى لتجربته.</Text>
          <View style={s.tokenGrid}>
            {TOKENS.map((t) => <Pressable key={t.id} onPress={() => { setAssignTo(t.id); setHexInput(palette[t.id]); }} style={[s.token, { borderColor: assignTo === t.id ? c.primary : c.border, backgroundColor: c.background }]}><View style={[s.tokenColor, { backgroundColor: palette[t.id] }]} /><Text style={{ color: c.text, fontWeight: "800" }}>{t.label}</Text><Text style={[s.small, { color: c.muted }]}>{palette[t.id]}</Text></Pressable>)}
          </View>
          <View style={s.inputRow}>
            <TextInput value={hexInput} onChangeText={setHexInput} autoCapitalize="characters" maxLength={7} placeholder="#RRGGBB" placeholderTextColor={c.muted} style={[s.hexInput, { color: c.text, borderColor: c.border, backgroundColor: c.background }]} />
            <Pressable onPress={() => updateToken(assignTo, hexInput)} style={[s.applyButton, { backgroundColor: c.primary }]}><Text style={{ color: "#071018", fontWeight: "900" }}>تطبيق اللون</Text></Pressable>
          </View>
          <View style={s.swatches}>
            {PALETTES.flatMap((p) => [p.primary, p.accent, p.surface, p.background]).map((color, i) => <Pressable key={color + i} onPress={() => { setHexInput(color); updateToken(assignTo, color); }} style={[s.swatch, { backgroundColor: color, borderColor: c.border }]} />)}
          </View>
          <Pressable onPress={() => setCustom(null)} style={[s.resetButton, { borderColor: c.border }]}><Text style={{ color: c.text, fontWeight: "800" }}>إعادة ألوان اللوحة الأصلية</Text></Pressable>
          <Pressable onPress={copyPalette} style={[s.copyButton, { backgroundColor: c.primary }]}><Text style={{ color: "#071018", fontWeight: "900" }}>عرض أكواد اللوحة الحالية</Text></Pressable>
        </View>
        <Text style={[s.footer, { color: c.muted }]}>هذه معاينة مستقلة؛ لا تغيّر ألوان التطبيق الفعلية ولا تؤثر في الطباعة أو المسح.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 18, paddingBottom: 42, gap: 14 },
  top: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 6 },
  back: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10 },
  kicker: { fontSize: 10, fontWeight: "900", letterSpacing: 1.5 },
  heading: { fontSize: 27, fontWeight: "900", textAlign: "right" },
  subheading: { fontSize: 13, textAlign: "right" },
  sectionTitle: { fontSize: 18, fontWeight: "900", textAlign: "right" },
  paletteList: { gap: 8 },
  paletteChoice: { borderRadius: 15, padding: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  swatches: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  swatch: { width: 25, height: 25, borderRadius: 20, borderWidth: 1 },
  choiceName: { fontSize: 15, fontWeight: "900" },
  small: { fontSize: 12 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  modeSwitch: { flexDirection: "row", borderWidth: 1, borderRadius: 10, padding: 3, gap: 3 },
  modeButton: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 7 },
  phone: { borderWidth: 1, borderRadius: 25, padding: 13, gap: 13 },
  appHeader: { flexDirection: "row", alignItems: "center", gap: 9, borderBottomWidth: 1, paddingBottom: 11 },
  avatar: { width: 36, height: 36, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  appName: { fontSize: 18, fontWeight: "900" },
  statusDot: { width: 8, height: 8, borderRadius: 8 },
  hero: { borderRadius: 19, padding: 16, gap: 5, alignItems: "flex-end" },
  heroKicker: { fontSize: 11, fontWeight: "800" },
  heroTitle: { fontSize: 21, fontWeight: "900" },
  heroBody: { fontSize: 12, textAlign: "right" },
  heroAction: { marginTop: 7, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 10 },
  cardTitle: { fontSize: 15, fontWeight: "900" },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { width: "48%", minHeight: 108, borderRadius: 15, borderWidth: 1, padding: 10, alignItems: "flex-end", gap: 5 },
  tileIcon: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", alignSelf: "flex-end" },
  tileTitle: { fontSize: 14, fontWeight: "900" },
  fileCard: { borderRadius: 15, borderWidth: 1, padding: 13, gap: 9 },
  progress: { height: 5, borderRadius: 8, overflow: "hidden" },
  progressFill: { height: 5, width: "68%", borderRadius: 8 },
  bottomBar: { flexDirection: "row", justifyContent: "space-around", borderWidth: 1, borderRadius: 14, padding: 7 },
  navItem: { alignItems: "center", gap: 3, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 9 },
  editor: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 12 },
  tokenGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  token: { width: "48%", borderWidth: 1, borderRadius: 12, padding: 9, gap: 4, alignItems: "flex-end" },
  tokenColor: { width: 28, height: 28, borderRadius: 9 },
  inputRow: { flexDirection: "row", gap: 8 },
  hexInput: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, minHeight: 43, textAlign: "center" },
  applyButton: { borderRadius: 10, paddingHorizontal: 12, justifyContent: "center" },
  resetButton: { borderWidth: 1, borderRadius: 10, padding: 11, alignItems: "center" },
  copyButton: { borderRadius: 10, padding: 13, alignItems: "center" },
  footer: { fontSize: 11, textAlign: "center", lineHeight: 18 },
});
