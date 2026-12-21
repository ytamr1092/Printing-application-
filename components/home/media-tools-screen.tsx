import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Text } from "@/components/app-text";
import { FONT_SIZE } from "@/constants/typography";
import { useColors } from "@/hooks/use-colors";
import type { WorkflowResult } from "@/components/tool-workflow-screen";
import {
  COMPRESS_PRESETS,
  IMAGE_SIZE_LIMITS,
  compressPdf,
  OFFICE_MIME,
  pdfToOffice,
  convertedFileName,
  formatBytes,
  getMediaToolsBridge,
  savedPercent,
  TRANSFER_LABELS,
  transferTargets,
  type TransferTarget,
  worthKeeping,
  type CompressLevel,
  type ImageOutputFormat,
  type ImageSizeLimit,
} from "@/shared/media-tools";
import { base64ToBytes, bytesToBase64 } from "@/shared/pdf-encoding";
import { optimizePdf } from "@/shared/pdf-optimize";
import { Icon, SettingPills } from "./home-parts";
import { styles } from "./home-styles";

export type MediaTool = "convert" | "compress" | "toword" | "topptx";

type Picked = { uri: string; name: string; size?: number; mimeType?: string };
type Outcome = {
  files: { uri: string; name: string; before?: number; after: number }[];
  message: string;
  mimeType: string;
};

type Props = {
  tool: MediaTool;
  isArabic: boolean;
  onClose: () => void;
  onSave: (result: WorkflowResult) => void;
  onShare: (result: WorkflowResult) => void;
  /** Opens another tool with these finished files already loaded. */
  onUseIn: (target: TransferTarget, files: Picked[]) => void;
};


const tr = (isArabic: boolean, ar: string, en: string) => (isArabic ? ar : en);

export function MediaToolsScreen({ tool, isArabic, onClose, onSave, onShare, onUseIn }: Props) {
  const colors = useColors();
  const [picked, setPicked] = useState<Picked[]>([]);
  const [format, setFormat] = useState<ImageOutputFormat>("jpeg");
  const [quality, setQuality] = useState("80");
  const [sizeLimit, setSizeLimit] = useState<string>("0");
  const [level, setLevel] = useState<CompressLevel>("medium");
  const [compressMode, setCompressMode] = useState<"keep" | "flatten">("keep");
  const [officeQuality, setOfficeQuality] = useState<"normal" | "high">("normal");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const cancelled = useRef(false);

  const title =
    tool === "convert"
      ? tr(isArabic, "تحويل الصور", "Convert images")
      : tool === "compress"
        ? tr(isArabic, "ضغط PDF", "Compress PDF")
        : tool === "toword"
          ? tr(isArabic, "PDF إلى Word", "PDF to Word")
          : tr(isArabic, "PDF إلى PowerPoint", "PDF to PowerPoint");
  const isOffice = tool === "toword" || tool === "topptx";

  const pick = async () => {
    setError("");
    setOutcome(null);
    const result = await DocumentPicker.getDocumentAsync({
      type: tool === "convert" ? "image/*" : "application/pdf",
      multiple: tool === "convert",
      copyToCacheDirectory: true,
    });
    if (result.canceled) return;
    setPicked(
      result.assets.map((asset) => ({ uri: asset.uri, name: asset.name, size: asset.size ?? undefined })),
    );
  };

  const sizeOf = async (uri: string, fallback?: number) => {
    try {
      const info = await FileSystem.getInfoAsync(uri);
      return info.exists && "size" in info ? (info.size as number) : fallback;
    } catch {
      return fallback;
    }
  };

  const run = async () => {
    if (!picked.length || busy) return;
    setBusy(true);
    setError("");
    setOutcome(null);
    cancelled.current = false;
    try {
      const bridge = await getMediaToolsBridge();
      if (!bridge) {
        throw new Error(
          tr(isArabic, "هذه الأداة تعمل على أندرويد فقط.", "This tool is only available on Android."),
        );
      }
      const directory = FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? "";
      if (tool === "convert") {
        const files: Outcome["files"] = [];
        for (const [index, file] of picked.entries()) {
          setStatus(`${index + 1} / ${picked.length}`);
          const converted = await bridge.convertImage(file.uri, format, Number(quality), Number(sizeLimit));
          const name = convertedFileName(file.name, format);
          const target = `${directory}PrintPilot-${Date.now()}-${index + 1}-${name}`;
          try {
            await FileSystem.copyAsync({ from: converted.uri, to: target });
            files.push({ uri: target, name, before: file.size, after: converted.bytes });
          } finally {
            await FileSystem.deleteAsync(converted.uri, { idempotent: true }).catch(() => undefined);
          }
        }
        setOutcome({
          files,
          mimeType: format === "jpeg" ? "image/jpeg" : "image/png",
          message: tr(
            isArabic,
            `تم تحويل ${files.length} صورة إلى ${format === "jpeg" ? "JPG" : "PNG"}.`,
            `Converted ${files.length} image(s) to ${format === "jpeg" ? "JPG" : "PNG"}.`,
          ),
        });
      } else if (isOffice) {
        const source = picked[0];
        const kind = tool === "toword" ? "docx" : "pptx";
        const name = source.name.replace(/\.pdf$/i, "") + `.${kind}`;
        const result = await pdfToOffice({
          bridge,
          uri: source.uri,
          kind,
          quality: officeQuality,
          outputName: name,
          isCancelled: () => cancelled.current,
          onProgress: (done, total) =>
            setStatus(tr(isArabic, `الصفحة ${Math.min(done + 1, total)} من ${total}`, `Page ${Math.min(done + 1, total)} of ${total}`)),
          io: {
            readBytes: async (uri) => {
              try {
                return base64ToBytes(
                  await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 }),
                );
              } finally {
                await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
              }
            },
            writeBytes: async (fileName, bytes) => {
              const target = `${directory}PrintPilot-${Date.now()}-${fileName}`;
              await FileSystem.writeAsStringAsync(target, bytesToBase64(bytes), {
                encoding: FileSystem.EncodingType.Base64,
              });
              return target;
            },
          },
        });
        setOutcome({
          files: [{ uri: result.uri, name, before: source.size, after: result.bytes }],
          mimeType: OFFICE_MIME[kind],
          message: tr(
            isArabic,
            `تم التحويل: ${result.pages} صفحة. كل صفحة وُضعت كصورة كاملة، فتظهر كما هي تمامًا لكن النص غير قابل للتعديل.`,
            `Done: ${result.pages} page(s). Each page is a full-page picture, so it looks identical but the text is not editable.`,
          ),
        });
      } else {
        const source = picked[0];
        const before = (await sizeOf(source.uri, source.size)) ?? 0;
        // @ts-ignore pdf-lib does not publish declarations for this bundled entry.
        const pdfLib: any = await import("pdf-lib/dist/pdf-lib.esm.js");
        const name = source.name.replace(/\.pdf$/i, "") + "-compressed.pdf";
        if (compressMode === "keep") {
          const optimized = await optimizePdf({
            lib: pdfLib,
            bridge,
            pdfBytes: base64ToBytes(await FileSystem.readAsStringAsync(source.uri, { encoding: FileSystem.EncodingType.Base64 })),
            level,
            isCancelled: () => cancelled.current,
            onProgress: (done, total) =>
              setStatus(total ? tr(isArabic, `الصورة ${Math.min(done + 1, total)} من ${total}`, `Image ${Math.min(done + 1, total)} of ${total}`) : ""),
            io: {
              writeTemp: async (bytes, extension) => {
                const target = `${FileSystem.cacheDirectory}PrintPilot-compress-${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
                await FileSystem.writeAsStringAsync(target, bytesToBase64(bytes), { encoding: FileSystem.EncodingType.Base64 });
                return target;
              },
              readBytes: async (uri) => {
                try {
                  return base64ToBytes(await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 }));
                } finally {
                  await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
                }
              },
              remove: (uri) => FileSystem.deleteAsync(uri, { idempotent: true }),
            },
          });
          if (!worthKeeping(before, optimized.bytes.length)) {
            setOutcome({
              files: [],
              mimeType: "application/pdf",
              message: optimized.imagesTotal
                ? tr(
                    isArabic,
                    `الملف مضغوط جيدًا بالفعل: أفضل نتيجة (${formatBytes(optimized.bytes.length)}) ليست أصغر بوضوح من الأصل (${formatBytes(before)}). جرّب مستوى أقوى أو «أقصى ضغط». الملف الأصلي كما هو.`,
                    `This file is already well compressed: the best result (${formatBytes(optimized.bytes.length)}) is not clearly smaller than the original (${formatBytes(before)}). Try a stronger level or "Maximum". Your original is unchanged.`,
                  )
                : tr(
                    isArabic,
                    "لا توجد صور داخل الملف يمكن تصغيرها (محتواه نص ورسومات). جرّب «أقصى ضغط» إن أردت تصغيره أكثر. الملف الأصلي كما هو.",
                    "This file has no images to shrink (it is text and drawings). Try \"Maximum\" for more. Your original is unchanged.",
                  ),
            });
          } else {
            const target = `${directory}PrintPilot-${Date.now()}-${name}`;
            await FileSystem.writeAsStringAsync(target, bytesToBase64(optimized.bytes), { encoding: FileSystem.EncodingType.Base64 });
            setOutcome({
              files: [{ uri: target, name, before, after: optimized.bytes.length }],
              mimeType: "application/pdf",
              message: tr(
                isArabic,
                `تم الضغط: وُفّر ${savedPercent(before, optimized.bytes.length)}٪ مع بقاء النص قابلًا للتحديد والنسخ (${optimized.imagesReduced} من ${optimized.imagesTotal} صورة صُغّرت).`,
                `Compressed: saved ${savedPercent(before, optimized.bytes.length)}% and the text is still selectable (${optimized.imagesReduced} of ${optimized.imagesTotal} images shrunk).`,
              ),
            });
          }
          setStatus("");
          return;
        }
        const result = await compressPdf({
          bridge,
          pdfLib,
          uri: source.uri,
          level,
          outputName: name,
          isCancelled: () => cancelled.current,
          onProgress: (done, total) =>
            setStatus(tr(isArabic, `الصفحة ${Math.min(done + 1, total)} من ${total}`, `Page ${Math.min(done + 1, total)} of ${total}`)),
          io: {
            readBytes: async (uri) => {
              try {
                return base64ToBytes(
                  await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 }),
                );
              } finally {
                await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
              }
            },
            writeBytes: async (fileName, bytes) => {
              const target = `${directory}PrintPilot-${Date.now()}-${fileName}`;
              await FileSystem.writeAsStringAsync(target, bytesToBase64(bytes), {
                encoding: FileSystem.EncodingType.Base64,
              });
              return target;
            },
          },
        });
        if (!worthKeeping(before, result.bytes)) {
          // The result is written before its size can be compared; avoid leaving
          // an unused PDF in the app's document directory.
          await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => undefined);
          setOutcome({
            files: [],
            mimeType: "application/pdf",
            message: tr(
              isArabic,
              `النتيجة (${formatBytes(result.bytes)}) ليست أصغر بوضوح من الأصل (${formatBytes(before)})، فلم أحفظها. جرّب مستوى أقوى. الملف الأصلي كما هو.`,
              `The result (${formatBytes(result.bytes)}) is not clearly smaller than the original (${formatBytes(before)}), so it was not kept. Try a stronger level. Your original is unchanged.`,
            ),
          });
        } else {
          setOutcome({
            files: [{ uri: result.uri, name, before, after: result.bytes }],
            mimeType: "application/pdf",
            message: tr(
              isArabic,
              `تم الضغط: وُفّر ${savedPercent(before, result.bytes)}٪. كل صفحة صارت صورة، فلن يمكن تحديد النص أو نسخه.`,
              `Compressed: saved ${savedPercent(before, result.bytes)}%. Every page is now an image, so text can no longer be selected or copied.`,
            ),
          });
        }
      }
      setStatus("");
    } catch (failure) {
      setStatus("");
      const message = failure instanceof Error ? failure.message : String(failure);
      setError(
        message === "Cancelled"
          ? tr(isArabic, "تم الإيقاف.", "Stopped.")
          : message === "ENCRYPTED"
            ? tr(isArabic, "الملف محمي بكلمة مرور، أزل الحماية أولاً ثم أعد المحاولة.", "The file is password protected: remove the protection first, then try again.")
            : message,
      );
    } finally {
      setBusy(false);
    }
  };

  const align = isArabic ? "right" : "left";
  const label = (text: string) => (
    <Text style={{ color: colors.muted, fontSize: FONT_SIZE.secondary, textAlign: align, marginTop: 6 }}>{text}</Text>
  );
  const resultFor = (file: Outcome["files"][number], mimeType: string): WorkflowResult => ({
    title,
    uri: file.uri,
    mimeType,
  });

  return (
    <ScrollView
      style={styles.homeScrollView}
      contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.workspaceHeader, { flexDirection: "row" }]}>
        <Pressable onPress={onClose} style={[styles.backButton, { borderColor: colors.border }]}>
          <Icon name={isArabic ? "arrow-forward" : "arrow-back"} color={colors.foreground} size={19} />
          <Text style={[styles.backButtonText, { color: colors.foreground }]}>
            {tr(isArabic, "رجوع", "Back")}
          </Text>
        </Pressable>
        <View style={styles.workspaceHeading}>
          <Text style={[styles.workspaceTitle, { color: colors.foreground }]}>{title}</Text>
        </View>
      </View>

      <Pressable
        onPress={pick}
        disabled={busy}
        style={[styles.advancedCard, { backgroundColor: colors.surface, borderColor: colors.border, alignItems: "center" }]}
      >
        <Icon name={tool === "convert" ? "photo-library" : "picture-as-pdf"} color={colors.primary} size={26} />
        <Text style={{ color: colors.foreground, fontSize: FONT_SIZE.body, fontWeight: "800" }}>
          {tool === "convert"
            ? tr(isArabic, "اختر الصور", "Choose images")
            : tr(isArabic, "اختر ملف PDF", "Choose a PDF")}
        </Text>
        {picked.length ? (
          <Text style={{ color: colors.muted, fontSize: FONT_SIZE.secondary, textAlign: "center" }}>
            {picked.length === 1
              ? `${picked[0].name}${picked[0].size ? ` — ${formatBytes(picked[0].size)}` : ""}`
              : tr(isArabic, `${picked.length} صور محددة`, `${picked.length} images selected`)}
          </Text>
        ) : null}
      </Pressable>

      {tool === "convert" ? (
        <View style={[styles.advancedCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {label(tr(isArabic, "الصيغة الناتجة", "Output format"))}
          <SettingPills
            values={[
              { value: "jpeg", label: "JPG" },
              { value: "png", label: "PNG" },
            ]}
            selected={format}
            colors={colors}
            onSelect={(value) => setFormat(value as ImageOutputFormat)}
          />
          {format === "jpeg" ? (
            <>
              {label(tr(isArabic, "الجودة", "Quality"))}
              <SettingPills
                values={[
                  { value: "92", label: tr(isArabic, "عالية", "High") },
                  { value: "80", label: tr(isArabic, "متوسطة", "Medium") },
                  { value: "60", label: tr(isArabic, "منخفضة", "Low") },
                ]}
                selected={quality}
                colors={colors}
                onSelect={setQuality}
              />
            </>
          ) : null}
          {label(tr(isArabic, "تصغير الأبعاد (أطول ضلع بالبكسل)", "Resize (longest side, px)"))}
          <SettingPills
            values={IMAGE_SIZE_LIMITS.map((limit: ImageSizeLimit) => ({
              value: String(limit),
              label: limit === 0 ? tr(isArabic, "الأصلي", "Original") : String(limit),
            }))}
            selected={sizeLimit}
            colors={colors}
            onSelect={setSizeLimit}
          />
          {format === "jpeg" ? (
            <Text style={{ color: colors.muted, fontSize: FONT_SIZE.label, textAlign: align }}>
              {tr(isArabic, "الشفافية تتحول إلى خلفية بيضاء في JPG.", "Transparency becomes a white background in JPG.")}
            </Text>
          ) : null}
        </View>
      ) : isOffice ? (
        <View style={[styles.advancedCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {label(tr(isArabic, "جودة الصفحات", "Page quality"))}
          <SettingPills
            values={[
              { value: "normal", label: tr(isArabic, "عادية", "Normal") },
              { value: "high", label: tr(isArabic, "عالية (ملف أكبر)", "High (larger file)") },
            ]}
            selected={officeQuality}
            colors={colors}
            onSelect={(value) => setOfficeQuality(value as "normal" | "high")}
          />
          <Text style={{ color: colors.muted, fontSize: FONT_SIZE.label, textAlign: align }}>
            {tr(
              isArabic,
              "كل صفحة تظهر في الملف كصورة كاملة، فالشكل يطابق الأصل تمامًا بما فيه العربي، لكن لا يمكن تعديل النص.",
              "Each page becomes a full-page picture, so the look (including Arabic) matches the original exactly, but the text cannot be edited.",
            )}
          </Text>
        </View>
      ) : (
        <View style={[styles.advancedCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {label(tr(isArabic, "طريقة الضغط", "Method"))}
          <SettingPills
            values={[
              { value: "keep", label: tr(isArabic, "الحفاظ على النص", "Keep text") },
              { value: "flatten", label: tr(isArabic, "أقصى ضغط", "Maximum") },
            ]}
            selected={compressMode}
            colors={colors}
            onSelect={(value) => setCompressMode(value as "keep" | "flatten")}
          />
          {label(tr(isArabic, "مستوى الضغط", "Compression level"))}
          <SettingPills
            values={(["light", "medium", "strong"] as CompressLevel[]).map((value) => ({
              value,
              label:
                value === "light"
                  ? tr(isArabic, "خفيف", "Light")
                  : value === "medium"
                    ? tr(isArabic, "متوسط", "Medium")
                    : tr(isArabic, "قوي", "Strong"),
            }))}
            selected={level}
            colors={colors}
            onSelect={(value) => setLevel(value as CompressLevel)}
          />
          <Text style={{ color: colors.muted, fontSize: FONT_SIZE.label, textAlign: align }}>
            {compressMode === "keep"
              ? tr(
                  isArabic,
                  "تُصغَّر الصور الكبيرة داخل الملف فقط، ويبقى النص والروابط كما هي قابلة للتحديد والبحث.",
                  "Only the large images inside the file are shrunk. Text and links stay selectable and searchable.",
                )
              : tr(
                  isArabic,
                  `تُعاد كل صفحة كصورة JPEG بجودة ${COMPRESS_PRESETS[level].quality}٪. يصغر الملف كثيرًا لكن النص لا يعود قابلًا للتحديد.`,
                  `Each page is re-saved as a JPEG at ${COMPRESS_PRESETS[level].quality}% quality. The file gets much smaller but text is no longer selectable.`,
                )}
          </Text>
        </View>
      )}

      <Pressable
        onPress={busy ? () => { cancelled.current = true; } : run}
        disabled={!busy && !picked.length}
        style={[
          styles.advancedCard,
          {
            backgroundColor: picked.length || busy ? colors.primaryFill : colors.surface,
            borderColor: colors.border,
            alignItems: "center",
            flexDirection: "row",
            justifyContent: "center",
            gap: 10,
          },
        ]}
      >
        {busy ? <ActivityIndicator color="#fff" size="small" /> : null}
        <Text style={{ color: picked.length || busy ? "#fff" : colors.muted, fontSize: FONT_SIZE.body, fontWeight: "800" }}>
          {busy
            ? `${status ? status + " — " : ""}${tr(isArabic, "اضغط للإيقاف", "Tap to stop")}`
            : tool === "compress"
              ? tr(isArabic, "اضغط الملف", "Compress")
              : tr(isArabic, "حوّل", "Convert")}
        </Text>
      </Pressable>

      {error ? (
        <Text style={{ color: colors.error, fontSize: FONT_SIZE.secondary, textAlign: align }}>{error}</Text>
      ) : null}

      {outcome ? (
        <View style={[styles.advancedCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={{ color: colors.foreground, fontSize: FONT_SIZE.secondary, textAlign: align }}>{outcome.message}</Text>
          {outcome.files.map((file) => (
            <View key={file.uri} style={{ gap: 6 }}>
              <Text style={{ color: colors.foreground, fontSize: FONT_SIZE.secondary, textAlign: align }}>
                {file.name} — {file.before ? `${formatBytes(file.before)} → ` : ""}
                {formatBytes(file.after)}
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable
                  onPress={() => onSave(resultFor(file, outcome.mimeType))}
                  style={[styles.backButton, { borderColor: colors.border }]}
                >
                  <Text style={{ color: colors.foreground, fontSize: FONT_SIZE.secondary }}>
                    {tr(isArabic, "حفظ", "Save")}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => onShare(resultFor(file, outcome.mimeType))}
                  style={[styles.backButton, { borderColor: colors.border }]}
                >
                  <Text style={{ color: colors.foreground, fontSize: FONT_SIZE.secondary }}>
                    {tr(isArabic, "مشاركة", "Share")}
                  </Text>
                </Pressable>
              </View>
            </View>
          ))}
          {transferTargets(tool, outcome.files.length).length ? (
            <View style={{ gap: 6 }}>
              {label(tr(isArabic, "استخدام النتيجة في أداة أخرى", "Use the result in another tool"))}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {transferTargets(tool, outcome.files.length).map((target) => (
                  <Pressable
                    key={target}
                    onPress={() =>
                      onUseIn(
                        target,
                        outcome.files.map((file) => ({
                          uri: file.uri,
                          name: file.name,
                          size: file.after,
                          mimeType: outcome.mimeType,
                        })),
                      )
                    }
                    style={[styles.backButton, { borderColor: colors.primary }]}
                  >
                    <Text style={{ color: colors.primary, fontSize: FONT_SIZE.secondary, fontWeight: "800" }}>
                      {TRANSFER_LABELS[target][isArabic ? 0 : 1]}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
          {outcome.files.length > 1 ? (
            <Pressable
              onPress={() =>
                onSave({
                  title,
                  uri: outcome.files[0].uri,
                  uris: outcome.files.map((file) => file.uri),
                  mimeType: outcome.mimeType,
                })
              }
              style={[styles.backButton, { borderColor: colors.primary }]}
            >
              <Text style={{ color: colors.primary, fontSize: FONT_SIZE.secondary, fontWeight: "800" }}>
                {tr(isArabic, "حفظ الكل في مجلد", "Save all to a folder")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}
