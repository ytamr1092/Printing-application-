import { InlineGreeting } from "@/components/inline-greeting";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigation } from "expo-router";
import { Alert, BackHandler, Image, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Switch, ToastAndroid, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, TextInput } from "@/components/app-text";
import { FONT_SIZE } from "@/constants/typography";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import Constants from "expo-constants";
import * as Clipboard from "expo-clipboard";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { ToolWorkflowScreen, type WorkflowResult } from "@/components/tool-workflow-screen";
import { ScreenContainer } from "@/components/screen-container";
import { useColors } from "@/hooks/use-colors";
import { useThemeContext } from "@/lib/theme-provider";
import { canMergePdfs, findJpegByteRanges, findPngByteRanges, hasAtLeastFiles } from "@/shared/file-operations";
import { paperOptions, paperPresetById } from "@/shared/print-options";
import { printProfiles, printProfileById } from "@/shared/print-profiles";
import { hasBothIdFaces, isValidIpv4 } from "@/shared/device-operations";
import { moveWorkflowItem, normalizeRotation, rotateSelectedFiles, rotateWorkflowFile, toggleSelected } from "@/shared/workflow-files";
import { formatNumberValue, getNumberingPages, parsePageList } from "@/shared/numbering";
import { layoutLabel } from "@/shared/pdf-label";
import {
  imposePdf,
  needsImposition,
  PER_SHEET_OPTIONS,
  selectPrintPages,
  type PerSheet,
  type PrintParity,
} from "@/shared/pdf-impose";
import { canApplyPageOrder, createPageEdits, deleteSelectedPages, keepSelectedPages, movePage, rotatePage, rotateSelectedPages, synchronizePageOrder, togglePageOrientation, type PdfPageEdit } from "@/shared/pdf-pages";
import { ESCL_MIME, esclPageExtension } from "@/shared/escl";
import { classifyScanAttempt, createScanTrace, formatScanReport, scanReportFileName, type ScanAttemptInput, type ScanEnvironment, type ScanSaveResult, type ScanTrace } from "@/shared/scan-diagnostics";
import { ScanReportCard, type ScanReportState } from "@/components/scan-report-card";
import { buildDiagnosticReport, clearEvents, getEvents, hydrateEvents, logEvent } from "@/shared/diagnostic-log";
import { decodeJpegDc } from "@/shared/jpeg-dc";
import { withJpegRotation } from "@/shared/jpeg-orientation";
import { estimateSkew, isBlankPage } from "@/shared/scan-analysis";
import { pagesForOutput, scanPageGeometry, type ScanPage } from "@/shared/scan-pages";
import { ScanFailure, diagnoseDevice, deviceFromRemembered, deviceRowFromLan, discoverDevices, discoverNetworkDevices, mergeDeviceRows, readIppPrinterDevice, readLanDevice, recallDevice, rememberDevice, scanNetworkDevice, scanTargetFromDevice, scanTargetKey, sendIppPrintJobToDevice, monitorIppPrintJob, requiresDestinationChangeConfirmation, printFailureStatus, runSingleFlight, retainExplicitSelection, type IppPrintMonitorUpdate, type NetworkPrinterDevice, type ScanDeviceTarget } from "@/shared/network-devices";
import { scanFailureStatus, type WsdScanTaskUpdate } from "@/shared/wsd-scanner";
import { fileBaseName, fileExtension, numberedFileName, sanitizeFileName } from "@/shared/file-name";
import { previewKinds, type PreviewKind } from "@/shared/preview";
import { displayRectToPdfBox, displayedAspect, isValidCropRect, pagesToRanges, parsePageRanges, rangePageIndexes, type CropRect } from "@/shared/pdf-cut";
import { generatePdfPageThumbnail } from "@/shared/pdf-thumbnail";
import { PageGridEditor, type GridItem } from "@/components/page-grid-editor";
import { ScanReviewScreen } from "@/components/home/scan-review-screen";
import { createIdCardLayout, normalizeIdCopies } from "@/shared/id-card";
import { advancedSettingsStorageKey, normalizeAdvancedSettings, type AdvancedSettings } from "@/shared/advanced-settings";
import { copy } from "@/shared/copy";
import { base64ToBytes, bytesToBase64, getNumberFont, type NumberFont } from "@/shared/pdf-encoding";
import { type Language, type NumberPosition, type NumberVertical, type NumberWhich, type NumberNumerals, type Workspace, type PickedAsset, type DeviceTaskStatus, type OperationProgress, type CutFile, INITIAL_CROP_RECT } from "@/components/home/home-types";
import { Icon, FileRow, OperationProgressBanner, SettingPills, NetworkDeviceSelector, SettingLabel, WorkspaceTile, PrivacyRow } from "@/components/home/home-parts";
import { styles } from "@/components/home/home-styles";
import { MediaToolsScreen, type MediaTool } from "@/components/home/media-tools-screen";
import { WorkspaceHeader } from "@/components/home/workspace-header";
import { HomeQuickActions } from "@/components/home/home-quick-actions";
import { HomeBottomNav } from "@/components/home/home-bottom-nav";

// Load the PDF engine only when a PDF action is requested.
// @ts-ignore pdf-lib does not publish declarations for this bundled entry.
const loadPdfLib = () => import("pdf-lib/dist/pdf-lib.esm.js") as Promise<any>;
const loadImagePicker = () => import("expo-image-picker");
const loadNetwork = () => import("expo-network");

export default function HomeScreen() {
  const navigation = useNavigation();
  const safeAreaInsets = useSafeAreaInsets();
  const [language, setLanguage] = useState<Language>("ar");
  const [selectedPaper, setSelectedPaper] = useState("certificate");
  const [selectedWeight, setSelectedWeight] = useState("200 g/m²");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">(
    "portrait",
  );
  const [copies, setCopies] = useState("1");
  const [printPages, setPrintPages] = useState("");
  const [printScale, setPrintScale] = useState<"fit" | "actual" | "fill">(
    "fit",
  );
  const [printMargins, setPrintMargins] = useState("5");
  const [printCollate, setPrintCollate] = useState(true);
  const [printNumbering, setPrintNumbering] = useState(false);
  const [printPerSheet, setPrintPerSheet] = useState("1");
  const [printBooklet, setPrintBooklet] = useState(false);
  const [printParity, setPrintParity] = useState<PrintParity>("all");
  const [printReverse, setPrintReverse] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [wsdDiscovering, setWsdDiscovering] = useState(false);
  const [wsdHasSearched, setWsdHasSearched] = useState(false);
  const [wsdDiscoveryError, setWsdDiscoveryError] = useState<string | null>(null);
  const [networkDevices, setNetworkDevices] = useState<NetworkPrinterDevice[]>([]);
  const networkDiscoveryPromise = useRef<Promise<void> | null>(null);
  const [selectedScanTarget, setSelectedScanTarget] = useState<ScanDeviceTarget | null>(null);
  // Which transport produced the pages shown in review (eSCL or the WSD fallback).
  const [scanProtocol, setScanProtocol] = useState<"eSCL" | "WSD" | null>(null);
  const [scanReport, setScanReport] = useState<ScanReportState | null>(null);
  const [selectedPrintDevice, setSelectedPrintDevice] = useState<NetworkPrinterDevice | null>(null);
  const [diagnosisReportUri, setDiagnosisReportUri] = useState<string | null>(null);
  const [diagnosisReportText, setDiagnosisReportText] = useState("");
  const [scanResult, setScanResult] = useState<WorkflowResult | null>(null);
  const [scanName, setScanName] = useState("");
  // Pages just scanned, waiting for the person to review them before saving.
  const [scanPages, setScanPages] = useState<ScanPage[]>([]);
  const [scanReviewOpen, setScanReviewOpen] = useState(false);
  const [scanPreviewOpen, setScanPreviewOpen] = useState(false);
  const [scanSelected, setScanSelected] = useState<string[]>([]);
  const [selectedProfile, setSelectedProfile] = useState("certificate");
  const [colorMode, setColorMode] = useState<"color" | "bw">("color");
  const [duplex, setDuplex] = useState(false);
  const [duplexEdge, setDuplexEdge] = useState<"long" | "short">("long");
  const [aiEnabled, setAiEnabled] = useState(false);
  const [command, setCommand] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [pendingAssets, setPendingAssets] = useState<PickedAsset[]>([]);
  const [processing, setProcessing] = useState(false);
  const [operationProgress, setOperationProgress] =
    useState<OperationProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<{
    title: string;
    hint: string;
  } | null>(null);
  const [deviceChecked, setDeviceChecked] = useState(false);
  const [deviceMessage, setDeviceMessage] = useState<
    "unknown" | "not-found" | "connected"
  >("unknown");
  const [printerIp, setPrinterIp] = useState("");
  const [scannerDpi, setScannerDpi] = useState("300");
  const [scannerColor, setScannerColor] = useState<"color" | "bw">("color");
  const [scannerAdf, setScannerAdf] = useState(true);
  const [scannerSource, setScannerSource] = useState<"glass" | "adf">("adf");
  const [scannerDuplex, setScannerDuplex] = useState(false);
  const [scannerFormat, setScannerFormat] = useState<"pdf" | "jpg" | "png">(
    "pdf",
  );
  const [scannerDeskew, setScannerDeskew] = useState(false);
  const [scannerBlankPages, setScannerBlankPages] = useState(false);
  const [idFrontUri, setIdFrontUri] = useState<string | null>(null);
  const [idBackUri, setIdBackUri] = useState<string | null>(null);
  const [idFrontMimeType, setIdFrontMimeType] = useState("image/jpeg");
  const [idBackMimeType, setIdBackMimeType] = useState("image/jpeg");
  const [idFrontRotation, setIdFrontRotation] = useState(0);
  const [idBackRotation, setIdBackRotation] = useState(0);
  const [idBusy, setIdBusy] = useState(false);
  const [idSize, setIdSize] = useState<"fit" | "actual">("fit");
  const [idMargin, setIdMargin] = useState("12");
  const [idQuality, setIdQuality] = useState<"standard" | "high">("high");
  const [idCopies, setIdCopies] = useState("1");
  const [numberingFile, setNumberingFile] = useState<{
    uri: string;
    name: string;
    pages: number;
  } | null>(null);
  const [numberPosition, setNumberPosition] =
    useState<NumberPosition>("center");
  const [numberVertical, setNumberVertical] =
    useState<NumberVertical>("bottom");
  const [numberMargin, setNumberMargin] = useState("10");
  const [numberFrom, setNumberFrom] = useState("1");
  const [numberTo, setNumberTo] = useState("");
  const [numberStart, setNumberStart] = useState("1");
  const [numberWhich, setNumberWhich] = useState<NumberWhich>("all");
  const [numberFormat, setNumberFormat] = useState("{n} / {t}");
  const [numberNumerals, setNumberNumerals] = useState<NumberNumerals>("latin");
  const [numberSize, setNumberSize] = useState("9");
  const [numberColor, setNumberColor] = useState("#6B6B6B");
  const [numberFont, setNumberFont] = useState<NumberFont>("helvetica");
  const [numberBold, setNumberBold] = useState(false);
  const [previewKind, setPreviewKind] = useState<PreviewKind | null>(null);
  const [toolResults, setToolResults] = useState<
    Partial<Record<PreviewKind, WorkflowResult>>
  >({});
  const [printUri, setPrintUri] = useState<string | null>(null);
  const [printAsset, setPrintAsset] = useState<PickedAsset | null>(null);
  const [previewAsset, setPreviewAsset] = useState<{
    uri: string;
    name: string;
    size?: number;
    mimeType?: string;
  } | null>(null);
  const [pageEditorFile, setPageEditorFile] = useState<{
    uri: string;
    name: string;
    pages: number;
  } | null>(null);
  const [pageOrder, setPageOrder] = useState("");
  const [pageGridOpen, setPageGridOpen] = useState(false);
  const [previewWindowOpen, setPreviewWindowOpen] = useState(false);
  // PDF whose page count was read when the grid opened (print / extract tools).
  const [loadedGridPdf, setLoadedGridPdf] = useState<{ uri: string; pages: number } | null>(null);
  // First-page thumbnails of PDF files in the merge list, by file uri.
  const [fileThumbs, setFileThumbs] = useState<Record<string, string>>({});
  const [gridSelected, setGridSelected] = useState<string[]>([]);
  const [pageThumbs, setPageThumbs] = useState<Record<number, string>>({});
  const [cutFile, setCutFile] = useState<CutFile | null>(null);
  const [cutMode, setCutMode] = useState<"split" | "crop">("split");
  const [cutRanges, setCutRanges] = useState("");
  const [cropScope, setCropScope] = useState<"page" | "all">("page");
  const [cropRect, setCropRect] = useState<CropRect>(INITIAL_CROP_RECT);
  const [cropPageIndex, setCropPageIndex] = useState(0);
  const [cropPreview, setCropPreview] = useState<{ uri: string | null; aspect: number } | null>(null);
  const [pageEdits, setPageEdits] = useState<PdfPageEdit[]>([]);
  const [selectedPageIndex, setSelectedPageIndex] = useState<number | null>(
    null,
  );
  const [numberMirror, setNumberMirror] = useState(false);
  const [numberExclude, setNumberExclude] = useState("");
  const [imageFit, setImageFit] = useState<"contain" | "fill">("contain");
  const [extractFormat, setExtractFormat] = useState<"jpg" | "png">("jpg");
  const [extractMode, setExtractMode] = useState<"embedded" | "pages">("embedded");
  const [extractPages, setExtractPages] = useState("");
  const [extractFile, setExtractFile] = useState<PickedAsset | null>(null);
  const [mediaTool, setMediaTool] = useState<MediaTool | null>(null);
  const [tasks, setTasks] = useState<string[]>([]);
  const [historyReady, setHistoryReady] = useState(false);
  const [workspace, setWorkspace] = useState<Workspace>("home");
  const [keyboardShown, setKeyboardShown] = useState(false);
  const { colorScheme, setColorScheme } = useThemeContext();
  const colors = useColors();
  const isArabic = language === "ar";
  const t = copy[language];
  useEffect(() => {
    (navigation as any).setOptions({
      tabBarStyle: previewKind ? { display: "none" } : undefined,
    });
  }, [navigation, previewKind]);
  useEffect(() => {
    void hydrateEvents();
  }, []);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboardShown(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const lastBackPress = useRef(0);
  // Every tool starts clean and leaves nothing behind: files, previews and
  // results belong to the tool that created them.
  const closeTool = () => {
    setPreviewKind(null);
    setPendingAssets([]);
    setSelectedFiles([]);
    setPreviewAsset(null);
    setExtractFile(null);
    setNumberingFile(null);
    setPageEditorFile(null);
    setPageEdits([]);
    setPageOrder("");
    setSelectedPageIndex(null);
    setPreviewWindowOpen(false);
    setPageGridOpen(false);
    setGridSelected([]);
    setPageThumbs({});
    setLoadedGridPdf(null);
    setFileThumbs({});
    setCutFile(null);
    setCutRanges("");
    setCutMode("split");
    setCropScope("page");
    setCropRect(INITIAL_CROP_RECT);
    setCropPageIndex(0);
    setCropPreview(null);
    setPrintAsset(null);
    setPrintUri(null);
    setPrintNumbering(false);
    setIdFrontUri(null);
    setIdBackUri(null);
    setIdFrontRotation(0);
    setIdBackRotation(0);
    setToolResults({});
    setErrorMessage(null);
    setOperationProgress(null);
  };
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (keyboardShown) {
          Keyboard.dismiss();
          return true;
        }
        if (pageGridOpen) {
          setPageGridOpen(false);
          setGridSelected([]);
          return true;
        }
        if (scanPreviewOpen) {
          setScanPreviewOpen(false);
          return true;
        }
        if (scanReviewOpen) {
          setScanReviewOpen(false);
          return true;
        }
        if (previewWindowOpen) {
          setPreviewWindowOpen(false);
          return true;
        }
        if (mediaTool) {
          setMediaTool(null);
          return true;
        }
        if (previewKind) {
          closeTool();
          return true;
        }
        if (workspace !== "home") {
          setWorkspace("home");
          return true;
        }
        // On the home screen, back only exits after a second press.
        const now = Date.now();
        if (now - lastBackPress.current < 2000) return false;
        lastBackPress.current = now;
        if (Platform.OS === "android") ToastAndroid.show(t.pressBackAgain, ToastAndroid.SHORT);
        return true;
      },
    );
    return () => subscription.remove();
  }, [keyboardShown, previewKind, mediaTool, workspace, pageGridOpen, previewWindowOpen, scanReviewOpen, scanPreviewOpen, t]);
  const updateProgress = (label: string, stage: 1 | 2 | 3) =>
    setOperationProgress({ label, stage });
  const updateDeviceTask = (label: string, deviceState: DeviceTaskStatus, hint: string) =>
    setOperationProgress({ label, stage: deviceState === "connecting" ? 1 : deviceState === "in-progress" ? 2 : 3, deviceState, deviceTask: true, hint });
  const updateScanTask = (update: WsdScanTaskUpdate) => {
    const labels = {
      connecting: t.scanConnecting,
      "in-progress": t.scanJobRunning,
      completed: t.scanDeviceFinished,
      failed: t.deviceTaskFailed,
      "awaiting-confirmation": t.awaitingReliableConfirmation,
    } satisfies Record<WsdScanTaskUpdate["state"], string>;
    const label = update.failureKind === "result-delivery" ? t.scanResultReadFailed : labels[update.state];
    updateDeviceTask(label, update.state, t.scanStatusHint);
  };
  const completeProgress = () =>
    setOperationProgress({ label: t.progressDone, stage: 3, complete: true });
  const readableText = colors.foreground;
  const readableMuted = colors.muted;
  const paper = useMemo(() => paperPresetById(selectedPaper), [selectedPaper]);
  const advancedSettings = useMemo<AdvancedSettings>(
    () => ({
      printPages,
      printScale,
      printMargins,
      printCollate,
      scannerSource,
      scannerDuplex,
      scannerFormat,
      scannerDeskew,
      scannerBlankPages,
      idSize,
      idMargin,
      idQuality,
      idCopies,
      numberPosition,
      numberVertical,
      numberMargin,
      numberFrom,
      numberTo,
      numberStart,
      numberWhich,
      numberFormat,
      numberNumerals,
      numberSize,
      numberColor,
      numberFont,
      numberBold,
      numberMirror,
      imageFit,
      extractFormat,
    }),
    [
      printPages,
      printScale,
      printMargins,
      printCollate,
      scannerSource,
      scannerDuplex,
      scannerFormat,
      scannerDeskew,
      scannerBlankPages,
      idSize,
      idMargin,
      idQuality,
      idCopies,
      numberPosition,
      numberVertical,
      numberMargin,
      numberFrom,
      numberTo,
      numberStart,
      numberWhich,
      numberFormat,
      numberNumerals,
      numberSize,
      numberColor,
      numberFont,
      numberBold,
      numberMirror,
      imageFit,
      extractFormat,
    ],
  );

  useEffect(() => {
    AsyncStorage.getItem("printpilot.activity.v1")
      .then((stored) => {
        if (stored) setTasks(JSON.parse(stored) as string[]);
        setHistoryReady(true);
      })
      .catch(() => setHistoryReady(true));
  }, []);

  useEffect(() => {
    if (historyReady)
      AsyncStorage.setItem(
        "printpilot.activity.v1",
        JSON.stringify(tasks),
      ).catch(() => undefined);
  }, [historyReady, tasks]);

  useEffect(() => {
    AsyncStorage.getItem("printpilot.settings.v1")
      .then((stored) => {
        if (!stored) return;
        const settings = JSON.parse(stored) as Partial<{
          selectedPaper: string;
          selectedWeight: string;
          orientation: "portrait" | "landscape";
          copies: string;
          selectedProfile: string;
          colorMode: "color" | "bw";
          duplex: boolean;
          duplexEdge: "long" | "short";
        }>;
        if (settings.selectedPaper) setSelectedPaper(settings.selectedPaper);
        if (settings.selectedWeight) setSelectedWeight(settings.selectedWeight);
        if (settings.orientation) setOrientation(settings.orientation);
        if (settings.copies) setCopies(settings.copies);
        if (settings.selectedProfile)
          setSelectedProfile(settings.selectedProfile);
        if (settings.colorMode) setColorMode(settings.colorMode);
        if (typeof settings.duplex === "boolean") setDuplex(settings.duplex);
        if (settings.duplexEdge) setDuplexEdge(settings.duplexEdge);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(advancedSettingsStorageKey)
      .then((stored) => {
        if (!stored) return;
        const settings = normalizeAdvancedSettings(JSON.parse(stored));
        setPrintPages(settings.printPages);
        setPrintScale(settings.printScale);
        setPrintMargins(settings.printMargins);
        setPrintCollate(settings.printCollate);
        setScannerSource(settings.scannerSource);
        setScannerAdf(settings.scannerSource === "adf");
        setScannerDuplex(settings.scannerDuplex);
        setScannerFormat(settings.scannerFormat);
        setScannerDeskew(settings.scannerDeskew);
        setScannerBlankPages(settings.scannerBlankPages);
        setIdSize(settings.idSize);
        setIdMargin(settings.idMargin);
        setIdQuality(settings.idQuality);
        setIdCopies(settings.idCopies);
        setNumberPosition(settings.numberPosition);
        setNumberVertical(settings.numberVertical);
        setNumberMargin(settings.numberMargin);
        setNumberFrom(settings.numberFrom);
        setNumberTo(settings.numberTo);
        setNumberStart(settings.numberStart);
        setNumberWhich(settings.numberWhich);
        setNumberFormat(settings.numberFormat);
        setNumberNumerals(settings.numberNumerals);
        setNumberSize(settings.numberSize);
        setNumberColor(settings.numberColor);
        setNumberFont(settings.numberFont);
        setNumberBold(settings.numberBold);
        setNumberMirror(settings.numberMirror);
        setImageFit(settings.imageFit);
        setExtractFormat(settings.extractFormat);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(
      "printpilot.settings.v1",
      JSON.stringify({
        selectedPaper,
        selectedWeight,
        orientation,
        copies,
        selectedProfile,
        colorMode,
        duplex,
        duplexEdge,
      }),
    ).catch(() => undefined);
  }, [
    selectedPaper,
    selectedWeight,
    orientation,
    copies,
    selectedProfile,
    colorMode,
    duplex,
    duplexEdge,
  ]);

  useEffect(() => {
    AsyncStorage.setItem(
      advancedSettingsStorageKey,
      JSON.stringify(advancedSettings),
    ).catch(() => undefined);
  }, [advancedSettings]);

  useEffect(() => {
    setPageOrder(pageEdits.map((page) => String(page.sourcePage)).join(", "));
  }, [pageEdits]);

  const showError = (title: string, hint: string) =>
    setErrorMessage({ title, hint });

  const applyProfile = (profileId: string) => {
    const profile = printProfileById(profileId);
    setSelectedProfile(profileId);
    setSelectedPaper(profile.paperId);
    setSelectedWeight(profile.weight);
    setOrientation(profile.orientation);
    setCopies(profile.copies);
    setColorMode(profile.colorMode);
    setDuplex(profile.duplex);
    setDuplexEdge("long");
    setTasks((current) =>
      [
        `${t.profileApplied}: ${isArabic ? profile.ar : profile.en}`,
        ...current,
      ].slice(0, 4),
    );
    setErrorMessage(null);
  };

  const cancelAllTasks = () => {
    setTasks([]);
    setErrorMessage({ title: t.tasksCancelled, hint: t.noTasks });
  };

  const createLocalBackup = () => {
    Alert.alert(t.backup, t.backupConfirm, [
      { text: t.dismiss, style: "cancel" },
      {
        text: t.continueAction,
        onPress: async () => {
          try {
            const backup = {
              version: 2,
              createdAt: new Date().toISOString(),
              settings: {
                selectedPaper,
                selectedWeight,
                orientation,
                copies,
                selectedProfile,
                colorMode,
                duplex,
                duplexEdge,
                advanced: advancedSettings,
              },
              activity: tasks,
            };
            const uri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory}PrintPilot-Backup-${Date.now()}.json`;
            await FileSystem.writeAsStringAsync(
              uri,
              JSON.stringify(backup, null, 2),
              { encoding: FileSystem.EncodingType.UTF8 },
            );
            setTasks((current) =>
              [`${t.backupSuccess}: ${uri.split("/").pop()}`, ...current].slice(
                0,
                4,
              ),
            );
            Alert.alert(t.backupSuccess, uri, [
              { text: t.dismiss, style: "cancel" },
              {
                text: t.shareResult,
                onPress: async () => {
                  if (await Sharing.isAvailableAsync())
                    await Sharing.shareAsync(uri, {
                      mimeType: "application/json",
                      dialogTitle: t.shareResult,
                    });
                },
              },
            ]);
          } catch {
            showError(t.backupFailed, t.backupHint);
          }
        },
      },
    ]);
  };

  const restoreLocalBackup = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/json",
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;
      const raw = await FileSystem.readAsStringAsync(result.assets[0].uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      const backup = JSON.parse(raw) as {
        version?: number;
        settings?: Partial<{
          selectedPaper: string;
          selectedWeight: string;
          orientation: "portrait" | "landscape";
          copies: string;
          selectedProfile: string;
          colorMode: "color" | "bw";
          duplex: boolean;
          duplexEdge: "long" | "short";
          advanced: Partial<AdvancedSettings>;
        }>;
        activity?: string[];
      };
      if (![1, 2].includes(backup.version ?? 0) || !backup.settings) {
        showError(t.invalidBackup, t.restoreHint);
        return;
      }
      const settings = backup.settings;
      if (settings.selectedPaper) setSelectedPaper(settings.selectedPaper);
      if (settings.selectedWeight) setSelectedWeight(settings.selectedWeight);
      if (settings.orientation) setOrientation(settings.orientation);
      if (settings.copies) setCopies(settings.copies);
      if (settings.selectedProfile)
        setSelectedProfile(settings.selectedProfile);
      if (settings.colorMode) setColorMode(settings.colorMode);
      if (typeof settings.duplex === "boolean") setDuplex(settings.duplex);
      if (settings.duplexEdge) setDuplexEdge(settings.duplexEdge);
      if (settings.advanced) {
        const advanced = normalizeAdvancedSettings(settings.advanced);
        setPrintPages(advanced.printPages);
        setPrintScale(advanced.printScale);
        setPrintMargins(advanced.printMargins);
        setPrintCollate(advanced.printCollate);
        setScannerSource(advanced.scannerSource);
        setScannerAdf(advanced.scannerSource === "adf");
        setScannerDuplex(advanced.scannerDuplex);
        setScannerFormat(advanced.scannerFormat);
        setScannerDeskew(advanced.scannerDeskew);
        setScannerBlankPages(advanced.scannerBlankPages);
        setIdSize(advanced.idSize);
        setIdMargin(advanced.idMargin);
        setIdQuality(advanced.idQuality);
        setNumberPosition(advanced.numberPosition);
        setNumberVertical(advanced.numberVertical);
        setNumberMargin(advanced.numberMargin);
        setNumberFrom(advanced.numberFrom);
        setNumberTo(advanced.numberTo);
        setNumberStart(advanced.numberStart);
        setNumberWhich(advanced.numberWhich);
        setNumberFormat(advanced.numberFormat);
        setNumberNumerals(advanced.numberNumerals);
        setNumberSize(advanced.numberSize);
        setNumberColor(advanced.numberColor);
        setNumberFont(advanced.numberFont);
        setNumberBold(advanced.numberBold);
        setNumberMirror(advanced.numberMirror);
        setImageFit(advanced.imageFit);
        setExtractFormat(advanced.extractFormat);
      }
      if (Array.isArray(backup.activity)) setTasks(backup.activity.slice(0, 4));
      setErrorMessage(null);
      Alert.alert(t.restoreSuccess, result.assets[0].name);
    } catch {
      showError(t.restoreFailed, t.restoreHint);
    }
  };

  const chooseIdFace = async (
    side: "front" | "back",
    source: "camera" | "library" | "files",
  ) => {
    try {
      let uri: string | undefined;
      let mimeType = "image/jpeg";
      if (source === "files") {
        const result = await DocumentPicker.getDocumentAsync({
          type: "image/*",
          multiple: false,
          copyToCacheDirectory: true,
        });
        if (result.canceled || !result.assets?.length) return;
        uri = result.assets[0].uri;
        mimeType = result.assets[0].mimeType || mimeType;
      } else {
        if (Platform.OS === "web") {
          showError(t.errorTitle, t.coming);
          return;
        }
        const ImagePicker = await loadImagePicker();
        if (source === "camera") {
          const permission = await ImagePicker.requestCameraPermissionsAsync();
          if (!permission.granted) {
            showError(t.cameraDenied, t.idWizardHint);
            return;
          }
        }
        const result =
          source === "camera"
            ? await ImagePicker.launchCameraAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                aspect: [16, 10],
                quality: 0.9,
              })
            : await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                aspect: [16, 10],
                quality: 0.9,
              });
        if (result.canceled || !result.assets?.length) return;
        uri = result.assets[0].uri;
        mimeType = result.assets[0].mimeType || mimeType;
      }
      if (!uri) return;
      if (Platform.OS === "web" && source !== "files") {
        showError(t.errorTitle, t.coming);
        return;
      }
      if (side === "front") {
        setIdFrontUri(uri);
        setIdFrontMimeType(mimeType);
        setIdFrontRotation(0);
      } else {
        setIdBackUri(uri);
        setIdBackMimeType(mimeType);
        setIdBackRotation(0);
      }
      setToolResults((current) => ({ ...current, id: undefined }));
      setErrorMessage(null);
    } catch {
      showError(t.errorTitle, t.idWizardHint);
    }
  };

  const rotateIdFace = (side: "front" | "back") => {
    if (side === "front") {
      setIdFrontRotation((rotation) => (normalizeRotation(rotation) + 90) % 360);
    } else {
      setIdBackRotation((rotation) => (normalizeRotation(rotation) + 90) % 360);
    }
    setToolResults((current) => ({ ...current, id: undefined }));
  };

  const scanIdFaceFromKyocera = async (side: "front" | "back") => {
    const scanDevice = selectedScanTarget;
    if (!scanDevice) {
      showError(t.scanNeedsConnection, t.scanChooseDevice);
      return;
    }
    let latestScanState: WsdScanTaskUpdate["state"] = "connecting";
    const getLatestScanState = (): WsdScanTaskUpdate["state"] => latestScanState;
    const reportScanStatus = (update: WsdScanTaskUpdate) => {
      latestScanState = update.state;
      updateScanTask(update);
    };
    setIdBusy(true);
    updateScanTask({ state: "connecting" });
    try {
      const result = await scanNetworkDevice(scanDevice, { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" }, reportScanStatus);
      const page = result.pages[0];
      if (!page) throw new Error("The scanner returned no page.");
      const uri = `${FileSystem.cacheDirectory}PrintPilot-IDScan-${side}-${Date.now()}.${esclPageExtension(page.mimeType)}`;
      await FileSystem.writeAsStringAsync(uri, bytesToBase64(page.bytes), {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (side === "front") {
        setIdFrontUri(uri);
        setIdFrontMimeType(page.mimeType);
        setIdFrontRotation(0);
      } else {
        setIdBackUri(uri);
        setIdBackMimeType(page.mimeType);
        setIdBackRotation(0);
      }
      setToolResults((current) => ({ ...current, id: undefined }));
      updateScanTask({ state: "completed" });
      setTasks((current) =>
        [`${t.scanIdFace}: ${side === "front" ? t.idFront : t.idBack}`, ...current].slice(0, 4),
      );
      setErrorMessage(null);
      void rememberDevice(scanDevice);
    } catch (error) {
      const failureState = scanFailureStatus(latestScanState);
      if (failureState) updateScanTask({
        state: failureState,
        ...(getLatestScanState() === "completed" ? { failureKind: "result-delivery" } : {}),
      });
      const reason = error instanceof Error ? error.message : t.scanFailedHint;
      const panelHint = error instanceof ScanFailure && error.protocol === "WSD" ? `\n\n${t.scanWsdPanelHint}` : "";
      showError(t.scanFailed, `${reason}${panelHint}`);
    } finally {
      setIdBusy(false);
    }
  };

  const createIdCardPdf = async () => {
    if (!hasBothIdFaces(idFrontUri, idBackUri)) {
      showError(t.idNeedBoth, t.idWizardHint);
      return;
    }
    setIdBusy(true);
    try {
      const faceUris = [
        { uri: idFrontUri, mimeType: idFrontMimeType },
        { uri: idBackUri, mimeType: idBackMimeType },
      ] as [{ uri: string; mimeType: string }, { uri: string; mimeType: string }];
      const [front, back] = await Promise.all(
        faceUris.map(async ({ uri, mimeType }) => {
          const base64 = await FileSystem.readAsStringAsync(uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          return `data:${mimeType};base64,${base64}`;
        }),
      );
      const layout = createIdCardLayout(normalizeIdCopies(idCopies), idMargin, duplexEdge);
      const cards = (uri: string, transform = "none", rotation = 0) => {
        const imageTransform = [
          rotation ? `rotate(${rotation}deg)` : null,
          transform !== "none" ? transform : null,
        ].filter(Boolean).join(" ") || "none";
        return Array.from({ length: layout.copies }, () =>
          `<div class="card"><img style="transform:${imageTransform}" src="${uri}"/></div>`,
        ).join("");
      };
      const html = `<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/><style>@page{size:A4;margin:0}body{margin:0;background:#fff}.page{box-sizing:border-box;width:210mm;height:297mm;padding:${layout.marginMm}mm;display:flex;flex-direction:column;align-items:center;justify-content:center;page-break-after:always;break-after:page}.page:last-child{page-break-after:auto;break-after:auto}.grid{width:100%;height:100%;display:grid;grid-template-columns:repeat(${layout.columns},${layout.cardWidthMm}mm);grid-auto-rows:${layout.cardHeightMm}mm;align-content:center;justify-content:center;gap:0}.card{width:${layout.cardWidthMm}mm;height:${layout.cardHeightMm}mm;display:flex;align-items:center;justify-content:center;border:0.4mm solid #555;border-radius:2mm;overflow:hidden}.card img{width:100%;height:100%;object-fit:cover}.label{font:10px Arial;color:#334155;margin-top:2mm}</style></head><body><main class="page"><div class="grid">${cards(front, "none", normalizeRotation(idFrontRotation))}</div><div class="label">${isArabic ? `الوجه الأمامي — ${layout.copies} نسخة` : `Front — ${layout.copies} copies`}</div></main><main class="page"><div class="grid">${cards(back, layout.backTransform, normalizeRotation(idBackRotation))}</div><div class="label">${isArabic ? `الوجه الخلفي — ${layout.copies} نسخة` : `Back — ${layout.copies} copies`}</div></main></body></html>`;
      const generated = await Print.printToFileAsync({
        html,
        width: idQuality === "high" ? 1588 : 794,
        height: idQuality === "high" ? 2246 : 1123,
      });
      const outputUri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory}PrintPilot-ID-Card-${Date.now()}.pdf`;
      await FileSystem.copyAsync({ from: generated.uri, to: outputUri });
      setTasks((current) =>
        [`${t.idSuccess}: ${layout.copies} · ${outputUri.split("/").pop()}`, ...current].slice(
          0,
          4,
        ),
      );
      setSelectedFiles([t.idWizard]);
      setErrorMessage(null);
      setToolResults((current) => ({
        ...current,
        id: {
          title: t.idSuccess,
          detail: `${layout.copies} ${isArabic ? "نسخ" : "copies"}`,
          uri: outputUri,
          mimeType: "application/pdf",
        },
      }));
    } catch {
      showError(t.idFailed, t.idWizardHint);
    } finally {
      setIdBusy(false);
    }
  };

  const searchNetworkDevices = () => runSingleFlight(networkDiscoveryPromise, async () => {
    if (Platform.OS === "web") {
      setWsdHasSearched(true);
      setNetworkDevices([]);
      setSelectedScanTarget(null);
      setSelectedPrintDevice(null);
      setWsdDiscoveryError(t.wsdSearchError);
      return;
    }
    // A failed sweep must not erase a device that already worked.
    const knownDevices = networkDevices;
    setWsdDiscovering(true);
    setWsdHasSearched(true);
    setWsdDiscoveryError(null);
    try {
      const Network = await loadNetwork();
      const localIp = await Network.getIpAddressAsync();
      const result = await discoverNetworkDevices(localIp);
      // An empty sweep keeps the devices that already worked instead of erasing them.
      const devices = result.devices.length ? result.devices : knownDevices;
      setNetworkDevices(devices);
      const printCandidates = devices.filter((device) => device.supportsPrint === true);
      setSelectedPrintDevice((selected) => retainExplicitSelection(
        selected,
        printCandidates,
        (candidate, previous) => candidate.address === previous.address,
      ));
      const scanCandidates = devices
        .map((device) => scanTargetFromDevice(device))
        .filter((target): target is ScanDeviceTarget => Boolean(target));
      setSelectedScanTarget((selected) => retainExplicitSelection(
        selected,
        scanCandidates,
        (candidate, previous) => scanTargetKey(candidate) === scanTargetKey(previous),
      ));
      setDeviceChecked(true);
      setDeviceMessage(result.devices.some((device) => device.supportsScan === true) ? "connected" : "not-found");
      setWsdDiscoveryError(result.wsdError ? `${t.wsdSearchError}\n${result.wsdError}` : null);
      setErrorMessage(null);
    } catch (error) {
      setDeviceChecked(true);
      setDeviceMessage(knownDevices.some((device) => device.supportsScan === true) ? "connected" : "not-found");
      setNetworkDevices((current) => (current.length ? current : knownDevices));
      const detail = error instanceof Error ? error.message : "";
      setWsdDiscoveryError(detail ? `${t.wsdSearchError}\n${detail}` : t.wsdSearchError);
    } finally {
      setWsdDiscovering(false);
    }
  });

  const selectPrintDevice = (device: NetworkPrinterDevice) => {
    if (device.supportsPrint !== true) return;
    setSelectedPrintDevice(device);
    // Keep the visible field synchronized with the selected device. Editing
    // the field afterwards clears the explicit selection below, so the next
    // print uses exactly the address shown to the person.
    setPrinterIp(device.address);
    void rememberDevice({
      address: device.address,
      ...(device.name ? { name: device.name } : {}),
      ...(device.model ? { model: device.model } : {}),
      ...(device.serviceUrl ? { serviceUrl: device.serviceUrl } : {}),
      ...(device.esclUrl ? { esclUrl: device.esclUrl } : {}),
    });
  };

  const selectScanDevice = (device: NetworkPrinterDevice) => {
    const target = scanTargetFromDevice(device);
    if (!target) return;
    setSelectedScanTarget(target);
    void rememberDevice(target);
  };

  // Returns to the device that last answered, so a launch does not need a search.
  useEffect(() => {
    if (Platform.OS === "web") return;
    let cancelled = false;
    void (async () => {
      const remembered = await recallDevice();
      if (!remembered || cancelled) return;
      const row = deviceFromRemembered(remembered);
      setNetworkDevices((current) => mergeDeviceRows([...current, row]));
      setPrinterIp(remembered.address);
      const target = scanTargetFromDevice(row);
      if (target) setSelectedScanTarget((selected) => selected ?? target);
      const probed = await readLanDevice(remembered.address);
      if (!probed || cancelled) return;
      const device = mergeDeviceRows([row, deviceRowFromLan(probed)])[0];
      setNetworkDevices((current) => mergeDeviceRows([...current, device]));
      const refreshed = scanTargetFromDevice(device);
      if (refreshed) setSelectedScanTarget((selected) => selected ?? refreshed);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // One-shot report for troubleshooting printer/scanner connection problems.
  const runFullDiagnosis = async () => {
    if (Platform.OS === "web") {
      showError(t.connectionFailed, t.scanUnavailableHint);
      return;
    }
    setDiscovering(true);
    updateProgress(t.discovering, 1);
    try {
      const Network = await loadNetwork();
      const [state, localIp] = await Promise.all([Network.getNetworkStateAsync(), Network.getIpAddressAsync()]);
      const lines = [`Wi-Fi IP: ${localIp}`, `Network: ${String(state.type)}, connected=${String(state.isConnected)}`];
      let target = printerIp.trim();
      if (!isValidIpv4(target)) {
        const found = await discoverDevices(localIp);
        lines.push(`Discovery: ${found.length ? found.map((d) => `${d.ip}${d.ipp ? " IPP" : ""}${d.escl ? " eSCL" : ""}`).join(", ") : "none"}`);
        if (found.length === 1) target = found[0].ip;
        else if (found.length > 1) lines.push("Multiple devices found; no printer was chosen automatically.");
      }
      if (isValidIpv4(target)) {
        lines.push(`Printer: ${target}`, ...(await diagnoseDevice(target)));
      } else {
        lines.push("Printer: not found, type its IP and try again");
      }
      const probeLines = lines.filter((line) => /^(RAW|LPD|IPP|eSCL|Web)/.test(line));
      const report = buildDiagnosticReport([
        {
          title: "Phone and app",
          lines: [
            `Platform: ${Platform.OS} ${String(Platform.Version)}`,
            `App version: ${Constants.expoConfig?.version ?? "unknown"}`,
            `Version code: ${String(Constants.expoConfig?.android?.versionCode ?? "unknown")}`,
            `Runtime: ${Constants.executionEnvironment ?? "unknown"}`,
            `Wi-Fi IP: ${localIp}`,
            `Network: ${String(state.type)}, connected=${String(state.isConnected)}`,
          ],
        },
        {
          title: "Current print settings",
          lines: [
            `Printer IP field: ${printerIp.trim() || "(empty)"}`,
            `Copies: ${copies}, duplex: ${String(duplex)}, colour: ${colorMode}`,
            "Note: printing goes through IPP only. RAW 9100 printed PDF source code as text on this printer, so it is no longer used for jobs.",
          ],
        },
        { title: `Printer probes (${target || "not found"})`, lines: probeLines },
        { title: "Other findings", lines: lines.filter((line) => !probeLines.includes(line) && !line.startsWith("Wi-Fi IP") && !line.startsWith("Network")) },
        { title: "Recent print/scan attempts (this session)", lines: getEvents() },
      ]);
      const reportUri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory}PrintPilot-diagnosis-${Date.now()}.txt`;
      setDiagnosisReportText(report);
      await FileSystem.writeAsStringAsync(reportUri, report, { encoding: FileSystem.EncodingType.UTF8 });
      setDiagnosisReportUri(reportUri);
      setOperationProgress(null);
      showError(t.diagnosisTitle, `${lines.join("\n")}\n\n${t.diagnosisReady}`);
    } catch (error) {
      setOperationProgress(null);
      showError(t.diagnosisTitle, `${isArabic ? "حدث خطأ: " : "Error: "}${error instanceof Error ? error.message : "unknown"}`);
    } finally {
      setDiscovering(false);
    }
  };

  const shareDiagnosisReport = async () => {
    if (!diagnosisReportUri || !(await Sharing.isAvailableAsync())) return;
    await Sharing.shareAsync(diagnosisReportUri, {
      mimeType: "text/plain",
      dialogTitle: isArabic ? "إرسال تقرير التشخيص" : "Send diagnosis report",
    });
  };

  const copyDiagnosisReport = async () => {
    if (!diagnosisReportText) return;
    await Clipboard.setStringAsync(diagnosisReportText);
    if (Platform.OS === "android") ToastAndroid.show(t.diagnosisCopied, ToastAndroid.SHORT);
  };

  const clearDiagnosticHistory = () => {
    clearEvents();
    setDiagnosisReportText("");
    setDiagnosisReportUri(null);
    if (Platform.OS === "android") ToastAndroid.show(t.diagnosisHistoryCleared, ToastAndroid.SHORT);
  };

  // Brings scanned images made by another app (e.g. the printer maker's) into the scan review window.
  const importScanImages = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["image/jpeg", "image/png"],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets.length) return;
      setProcessing(true);
      updateProgress(t.progressProcessing, 2);
      const stamp = Date.now();
      const pages: ScanPage[] = [];
      for (const [index, asset] of result.assets.entries()) {
        let blank = false;
        let skew = 0;
        if (!(asset.mimeType ?? "").includes("png")) {
          try {
            const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
            const gray = decodeJpegDc(base64ToBytes(base64));
            if (gray) {
              blank = isBlankPage(gray);
              skew = estimateSkew(gray);
            }
          } catch {
            // Analysis is optional; the page is still imported.
          }
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        pages.push({ id: `${stamp}-${index}`, uri: asset.uri, rotation: 0, blank, skew });
      }
      setScanResult(null);
      setScanPages(pages);
      setScanSelected([]);
      setScanReviewOpen(true);
      setErrorMessage(null);
      setScanProtocol(null);
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.scanFailed, t.scanFailedHint);
    } finally {
      setProcessing(false);
    }
  };

  // Facts about the phone and the chosen device that the scan report needs.
  const scanEnvironmentFor = async (target: ScanDeviceTarget): Promise<ScanEnvironment> => {
    let networkType: string | undefined;
    let networkConnected: boolean | null = null;
    let localIp: string | undefined;
    try {
      const Network = await loadNetwork();
      const [state, ip] = await Promise.all([Network.getNetworkStateAsync(), Network.getIpAddressAsync()]);
      networkType = String(state.type);
      networkConnected = state.isConnected ?? null;
      localIp = ip;
    } catch {
      // Network details are optional; the report is still useful without them.
    }
    return {
      appVersion: Constants.expoConfig?.version ?? "unknown",
      platform: Platform.OS,
      platformVersion: String(Platform.Version),
      ...(Constants.executionEnvironment ? { runtime: String(Constants.executionEnvironment) } : {}),
      deviceAddress: target.address,
      ...(target.name ? { deviceName: target.name } : {}),
      ...(target.model ? { deviceModel: target.model } : {}),
      ...(networkType ? { networkType } : {}),
      networkConnected,
      ...(localIp ? { localIp } : {}),
    };
  };

  const scanDiscoveryInfo = (target: ScanDeviceTarget) => ({
    method: "LAN sweep (IPP + eSCL) and WSD discovery",
    searched: wsdHasSearched,
    found: networkDevices.length,
    devices: networkDevices.map((device) => `${device.address}${device.esclUrl ? " eSCL" : ""}${device.serviceUrl ? " WSD" : ""}`),
    selected: scanTargetKey(target) ?? target.address,
  });

  // One record per attempt, built from the trace the scanner client filled in.
  const scanReportInputFor = (
    startedAt: number,
    environment: ScanEnvironment,
    discovery: ReturnType<typeof scanDiscoveryInfo>,
    trace: ScanTrace,
    extra: { error?: { name: string; message: string }; save?: ScanSaveResult } = {},
  ): ScanAttemptInput => ({
    startedAt,
    durationMs: Date.now() - startedAt,
    environment,
    discovery,
    transport: trace.transport,
    ...(trace.transportReason ? { transportReason: trace.transportReason } : {}),
    esclBaseUrl: trace.esclBaseUrl,
    probes: trace.probes,
    capabilitiesXml: trace.capabilitiesXml,
    capabilities: trace.capabilities,
    settingsXml: trace.settingsXml,
    ticket: trace.ticket,
    adjustments: trace.adjustments,
    http: trace.http,
    httpDropped: trace.httpDropped,
    pages: trace.pages,
    jobUrl: trace.jobUrl,
    jobDelete: trace.jobDelete,
    ...(extra.error ? { error: extra.error } : {}),
    ...(extra.save ? { save: extra.save } : {}),
    sessionLog: getEvents(),
  });

  const publishScanReport = (input: ScanAttemptInput) => {
    const verdict = classifyScanAttempt(input);
    setScanReport({ input, verdict, text: formatScanReport(input, verdict) });
  };

  // Rebuilds the report after a save result or one of the person's answers changed.
  const updateScanReport = (patch: (input: ScanAttemptInput) => ScanAttemptInput) => {
    setScanReport((current) => {
      if (!current) return current;
      const input = patch(current.input);
      const verdict = classifyScanAttempt(input);
      return { input, verdict, text: formatScanReport(input, verdict) };
    });
  };

  const copyScanReport = async () => {
    if (!scanReport) return;
    await Clipboard.setStringAsync(scanReport.text);
    if (Platform.OS === "android") ToastAndroid.show(t.scanReportCopied, ToastAndroid.SHORT);
  };

  const shareScanReport = async () => {
    if (!scanReport) return;
    try {
      const directory = FileSystem.documentDirectory ?? FileSystem.cacheDirectory;
      const uri = `${directory}${scanReportFileName(scanReport.verdict, new Date(scanReport.input.startedAt))}`;
      await FileSystem.writeAsStringAsync(uri, scanReport.text, { encoding: FileSystem.EncodingType.UTF8 });
      if (!(await Sharing.isAvailableAsync())) return;
      await Sharing.shareAsync(uri, { mimeType: "text/plain", dialogTitle: t.scanReportShareTitle });
    } catch {
      showError(t.scanReportShareFailed, t.scanReportTitle);
    }
  };

  // Scans, then opens a review window (preview, rotate, delete) before saving.
  const startScan = async () => {
    const scanDevice = selectedScanTarget;
    if (!scanDevice) {
      showError(t.scanNeedsConnection, t.scanChooseDevice);
      return;
    }
    let latestScanState: WsdScanTaskUpdate["state"] = "connecting";
    const getLatestScanState = (): WsdScanTaskUpdate["state"] => latestScanState;
    const reportScanStatus = (update: WsdScanTaskUpdate) => {
      latestScanState = update.state;
      updateScanTask(update);
    };
    setProcessing(true);
    updateScanTask({ state: "connecting" });
    setScanReport(null);
    const startedAt = Date.now();
    const trace = createScanTrace(startedAt);
    const environment = await scanEnvironmentFor(scanDevice);
    const discovery = scanDiscoveryInfo(scanDevice);
    try {
      // eSCL first, WSD only when the device does not answer eSCL. JPEG is what every
      // scanner can produce, so the PDF and PNG choices are assembled here, not there.
      const result = await scanNetworkDevice(scanDevice, {
        dpi: Number(scannerDpi) || 300,
        color: scannerColor,
        source: scannerSource,
        duplex: scannerDuplex,
        format: scannerFormat === "png" ? "png" : "jpg",
      }, reportScanStatus, { trace });
      updateScanTask({ state: "completed" });
      const directory = FileSystem.cacheDirectory;
      const stamp = Date.now();
      const pages: ScanPage[] = [];
      for (const [index, page] of result.pages.entries()) {
        const extension = esclPageExtension(page.mimeType);
        const uri = `${directory}PrintPilot-ScanPage-${stamp}-${String(index + 1).padStart(2, "0")}.${extension}`;
        await FileSystem.writeAsStringAsync(uri, bytesToBase64(page.bytes), {
          encoding: FileSystem.EncodingType.Base64,
        });
        let blank = false;
        let skew = 0;
        if (extension === "jpg") {
          const gray = decodeJpegDc(page.bytes);
          if (gray) {
            blank = isBlankPage(gray);
            skew = estimateSkew(gray);
          }
          // Let the screen breathe between pages.
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        pages.push({ id: `${stamp}-${index}`, uri, rotation: 0, blank, skew });
      }
      setScanResult(null);
      setScanPages(pages);
      setScanSelected([]);
      setScanReviewOpen(true);
      setErrorMessage(null);
      setScanProtocol(result.protocol);
      updateScanTask({ state: "completed" });
      logEvent("scan", `completed over ${result.protocol}: ${pages.length} page(s) from ${scanDevice.address}`);
      publishScanReport(scanReportInputFor(startedAt, environment, discovery, trace));
      void rememberDevice(scanDevice);
    } catch (error) {
      const failureState = scanFailureStatus(latestScanState);
      if (failureState) updateScanTask({
        state: failureState,
        ...(getLatestScanState() === "completed" ? { failureKind: "result-delivery" } : {}),
      });
      const reason = error instanceof Error ? error.message : "";
      const panelHint = error instanceof ScanFailure && error.protocol === "WSD" ? `\n\n${t.scanWsdPanelHint}` : "";
      logEvent("scan", `failed: ${reason || "unknown"}`);
      publishScanReport(scanReportInputFor(startedAt, environment, discovery, trace, {
        error: { name: error instanceof Error ? error.name : "Error", message: reason || "unknown" },
      }));
      const reportHint = isArabic ? "\n\nالتقرير جاهز تحت زر المسح." : "\n\nThe report is ready below the scan button.";
      showError(t.scanFailed, `${reason || t.scanFailedHint}${panelHint}${reportHint}`);
    } finally {
      setProcessing(false);
    }
  };

  // Builds the final file(s) from the reviewed pages in the chosen format.
  const finishScanReview = async () => {
    const pages = pagesForOutput(scanPages, scannerBlankPages);
    if (!pages.length) {
      showError(t.scanNoPages, t.scanNoPagesHint);
      return;
    }
    setProcessing(true);
    updateProgress(t.progressSaving, 2);
    try {
      const directory = FileSystem.documentDirectory ?? FileSystem.cacheDirectory;
      const stamp = Date.now();
      const dpi = Number(scannerDpi) || 300;
      let uris: string[] = [];
      let mimeType = ESCL_MIME[scannerFormat];
      if (scannerFormat === "pdf") {
        const { PDFDocument, degrees } = await loadPdfLib();
        const output = await PDFDocument.create();
        for (const page of pages) {
          const base64 = await FileSystem.readAsStringAsync(page.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          const image = await output.embedJpg(base64ToBytes(base64));
          const width = (image.width * 72) / dpi;
          const height = (image.height * 72) / dpi;
          const place = scanPageGeometry(width, height, page.rotation, scannerDeskew ? page.skew : 0);
          const target = output.addPage([place.pageWidth, place.pageHeight]);
          target.drawImage(image, { x: place.x, y: place.y, width, height, rotate: degrees(place.angle) });
        }
        const uri = `${directory}PrintPilot-Scan-${stamp}.pdf`;
        await FileSystem.writeAsStringAsync(uri, bytesToBase64(await output.save()), {
          encoding: FileSystem.EncodingType.Base64,
        });
        uris = [uri];
      } else {
        for (const [index, page] of pages.entries()) {
          // The saved extension follows the page the scanner actually produced, not the
          // format that was asked for: a device without PNG support returns JPEG.
          const pageExtension = page.uri.toLowerCase().endsWith(".png") ? "png" : "jpg";
          const uri = `${directory}PrintPilot-Scan-${stamp}-${String(index + 1).padStart(2, "0")}.${pageExtension}`;
          const base64 = await FileSystem.readAsStringAsync(page.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          const bytes = base64ToBytes(base64);
          await FileSystem.writeAsStringAsync(
            uri,
            bytesToBase64(pageExtension === "jpg" ? withJpegRotation(bytes, page.rotation) : bytes),
            { encoding: FileSystem.EncodingType.Base64 },
          );
          uris.push(uri);
        }
        mimeType = uris[0]?.toLowerCase().endsWith(".png") ? ESCL_MIME.png : ESCL_MIME.jpg;
      }
      setScanResult({
        title: t.scanDone,
        detail: `${pages.length} ${isArabic ? "صفحة" : "page(s)"}${scanProtocol ? ` · ${scanProtocol}` : ""}`,
        uri: uris[0],
        uris: uris.length > 1 ? uris : undefined,
        mimeType,
      });
      setScanName(fileBaseName(uris[0]));
      setTasks((current) => [`${t.scanDone}: ${pages.length}`, ...current].slice(0, 4));
      setScanReviewOpen(false);
      setScanPages([]);
      setScanSelected([]);
      updateScanReport((input) => ({ ...input, save: { attempted: true, ok: true, format: scannerFormat, files: uris.length } }));
      completeProgress();
    } catch (error) {
      setOperationProgress(null);
      updateScanReport((input) => ({
        ...input,
        save: {
          attempted: true,
          ok: false,
          format: scannerFormat,
          error: error instanceof Error ? error.message : "saving the file failed",
        },
      }));
      showError(t.scanFailed, t.scanFailedHint);
    } finally {
      setProcessing(false);
    }
  };
  const scanItems: GridItem[] = scanPages.map((page, index) => ({
    key: page.id,
    label:
      String(index + 1) +
      (page.blank ? ` · ${t.scanBlankTag}` : "") +
      (page.skew ? ` · ${t.scanSkewTag} ${Math.abs(page.skew)}°` : ""),
    thumbUri: page.uri,
    rotation: page.rotation,
  }));
  const blankCount = scanPages.filter((page) => page.blank).length;
  const skewCount = scanPages.filter((page) => page.skew).length;

  const previewTitleFor = (kind: PreviewKind) =>
    ({
      merge: t.previewMerge,
      images: t.previewImages,
      extract: t.previewExtract,
      numbering: t.previewNumbering,
      pages: t.previewPages,
      cut: t.previewCut,
      id: t.previewId,
      print: t.previewPrint,
    })[kind];
  const previewIcons: Record<
    PreviewKind,
    React.ComponentProps<typeof MaterialIcons>["name"]
  > = {
    merge: "merge-type",
    images: "photo-library",
    extract: "photo-filter",
    numbering: "format-list-numbered",
    pages: "view-list",
    cut: "content-cut",
    id: "badge",
    print: "print",
  };
  const previewLabels: Record<PreviewKind, string> = {
    merge: t.previewMerge,
    images: t.previewImages,
    extract: t.previewExtract,
    numbering: t.previewNumbering,
    pages: t.previewPages,
    cut: t.previewCut,
    id: t.previewId,
    print: t.previewPrint,
  };

  const openUriOutsideApp = async (uri: string, mimeType: string) => {
    try {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType,
          dialogTitle: t.previewOpenExternal,
        });
      } else {
        await Linking.openURL(uri);
      }
    } catch {
      showError(t.previewUnavailable, t.previewOpenExternal);
    }
  };

  const moveEditedPage = (sourcePage: number, direction: -1 | 1) => {
    const from = pageEdits.findIndex((page) => page.sourcePage === sourcePage);
    const target = from + direction;
    if (from < 0 || target < 0 || target >= pageEdits.length) return;
    const next = movePage(pageEdits, from, target);
    setPageEdits(next);
    setPageOrder(next.map((page) => String(page.sourcePage)).join(", "));
    setSelectedPageIndex(target);
  };

  const rotateEditedPage = (sourcePage: number) => {
    setPageEdits((current) =>
      current.map((edit) =>
        edit.sourcePage === sourcePage
          ? { ...edit, rotation: rotatePage(edit.rotation) }
          : edit,
      ),
    );
  };

  const toggleEditedPageOrientation = (sourcePage: number) => {
    setPageEdits((current) =>
      current.map((edit) =>
        edit.sourcePage === sourcePage
          ? { ...edit, rotation: togglePageOrientation(edit.rotation) }
          : edit,
      ),
    );
  };

  const deleteEditedPage = (sourcePage: number) => {
    const index = pageEdits.findIndex((edit) => edit.sourcePage === sourcePage);
    if (index < 0) return;
    const next = pageEdits.filter((edit) => edit.sourcePage !== sourcePage);
    setPageEdits(next);
    setPageOrder(next.map((page) => String(page.sourcePage)).join(", "));
    setSelectedPageIndex(next.length ? Math.min(index, next.length - 1) : null);
  };

  const isPdfAsset = (asset: PickedAsset) =>
    Boolean(asset.mimeType?.includes("pdf")) || asset.name.toLowerCase().endsWith(".pdf");
  // The PDF whose pages the grid shows (page-based tools only).
  const gridPdf: { uri: string; pages: number } | null =
    previewKind === "pages"
      ? pageEditorFile
      : previewKind === "cut"
        ? cutFile
        : previewKind === "numbering"
          ? numberingFile
          : previewKind === "print" || previewKind === "extract"
            ? loadedGridPdf
            : null;
  const gridItems: GridItem[] =
    previewKind === "pages"
      ? pageEdits.map((edit, index) => ({
          key: String(edit.sourcePage),
          label: String(index + 1),
          thumbUri: pageThumbs[edit.sourcePage] ?? null,
          rotation: edit.rotation,
        }))
      : previewKind === "merge" || previewKind === "images"
        ? pendingAssets.map((asset, index) => ({
            key: asset.uri,
            label: String(index + 1),
            thumbUri: isPdfAsset(asset) ? fileThumbs[asset.uri] ?? null : asset.uri,
            rotation: normalizeRotation(asset.rotation),
          }))
        : Array.from({ length: gridPdf?.pages ?? 0 }, (_, index) => ({
            key: String(index + 1),
            label: String(index + 1),
            thumbUri: pageThumbs[index + 1] ?? null,
            rotation: 0,
          }));
  const openPageGrid = async () => {
    setGridSelected([]);
    if (previewKind === "print" || previewKind === "extract") {
      const file = previewKind === "print" ? printAsset : extractFile;
      if (!file) return;
      try {
        const { PDFDocument } = await loadPdfLib();
        const base64 = await FileSystem.readAsStringAsync(file.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const document = await PDFDocument.load(base64ToBytes(base64));
        setLoadedGridPdf({ uri: file.uri, pages: document.getPageCount() });
      } catch {
        showError(t.errorTitle, t.pickerCancelledHint);
        return;
      }
    }
    setPageGridOpen(true);
  };
  // Selection -> the tool's own setting (cut ranges / numbering span) or print.
  const applyGridSelection = async () => {
    const numbers = gridSelected.map(Number).filter((n) => n > 0);
    if (!numbers.length) return;
    if (previewKind === "cut") {
      setCutMode("split");
      setCutRanges(pagesToRanges(numbers));
      closePageGrid();
    } else if (previewKind === "numbering") {
      setNumberFrom(String(Math.min(...numbers)));
      setNumberTo(String(Math.max(...numbers)));
      closePageGrid();
    } else if (previewKind === "print" && printAsset) {
      try {
        const { PDFDocument } = await loadPdfLib();
        const base64 = await FileSystem.readAsStringAsync(printAsset.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const source = await PDFDocument.load(base64ToBytes(base64));
        const output = await PDFDocument.create();
        const copied = await output.copyPages(
          source,
          [...numbers].sort((a, b) => a - b).map((n) => n - 1),
        );
        copied.forEach((page: any) => output.addPage(page));
        if (printNumbering) {
          const { StandardFonts, rgb } = await loadPdfLib();
          await applyNumbering(output, StandardFonts, rgb);
        }
        const outputUri = `${FileSystem.cacheDirectory}PrintPilot-Print-${Date.now()}.pdf`;
        await FileSystem.writeAsStringAsync(outputUri, bytesToBase64(await output.save()), {
          encoding: FileSystem.EncodingType.Base64,
        });
        closePageGrid();
        await printDocument(outputUri, "application/pdf");
      } catch {
        showError(t.printerUnavailable, t.printerUnavailableHint);
      }
    }
  };
  const closePageGrid = () => {
    setPageGridOpen(false);
    setGridSelected([]);
  };
  const moveGridItem = (from: number, to: number) => {
    if (previewKind === "pages") {
      if (from < 0 || to < 0 || from >= pageEdits.length || to >= pageEdits.length) return;
      const next = movePage(pageEdits, from, to);
      setPageEdits(next);
      setPageOrder(next.map((page) => String(page.sourcePage)).join(", "));
      return;
    }
    movePendingAsset(from, to);
  };
  const rotateGridSelected = () => {
    if (!gridSelected.length) return;
    if (previewKind === "pages") {
      setPageEdits((current) => rotateSelectedPages(current, gridSelected.map(Number)));
      return;
    }
    rotateSelectedPendingAssets(gridSelected);
  };
  const deleteGridSelected = () => {
    if (!gridSelected.length) return;
    if (previewKind === "pages") {
      const next = deleteSelectedPages(pageEdits, gridSelected.map(Number));
      if (!next.length) {
        showError(t.pageEditNeedOrder, t.pageOrderHint);
        return;
      }
      setPageEdits(next);
      setPageOrder(next.map((page) => String(page.sourcePage)).join(", "));
    } else {
      const next = pendingAssets.filter((asset) => !gridSelected.includes(asset.uri));
      setPendingAssets(next);
      setSelectedFiles(next.map((asset) => asset.name));
      if (previewAsset && gridSelected.includes(previewAsset.uri)) setPreviewAsset(next[0] ?? null);
      setToolResults((current) => ({ ...current, images: undefined }));
    }
    setGridSelected([]);
  };
  // Extract: save just the selected pages (in their current order and rotation)
  // as a NEW PDF and leave the page editor untouched.
  const extractGridSelected = async () => {
    if (previewKind !== "pages" || !pageEditorFile || !gridSelected.length) return;
    const edits = keepSelectedPages(pageEdits, gridSelected.map(Number));
    if (!edits.length) return;
    setProcessing(true);
    updateProgress(t.progressReading, 1);
    try {
      const sourceBase64 = await FileSystem.readAsStringAsync(pageEditorFile.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      updateProgress(t.progressProcessing, 2);
      const { PDFDocument } = await loadPdfLib();
      const source = await PDFDocument.load(base64ToBytes(sourceBase64));
      const output = await PDFDocument.create();
      const copied = await output.copyPages(
        source,
        edits.map((edit) => edit.sourcePage - 1),
      );
      copied.forEach((page: any, index: number) => {
        if (edits[index]?.rotation) page.setRotation({ angle: edits[index].rotation });
        output.addPage(page);
      });
      const outputUri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory}PrintPilot-Extract-${Date.now()}.pdf`;
      updateProgress(t.progressSaving, 3);
      await FileSystem.writeAsStringAsync(outputUri, bytesToBase64(await output.save()), {
        encoding: FileSystem.EncodingType.Base64,
      });
      const outputName = outputUri.split("/").pop() ?? pageEditorFile.name;
      setTasks((current) => [`${t.pageExtractSuccess}: ${outputName}`, ...current].slice(0, 4));
      setToolResults((current) => ({
        ...current,
        pages: {
          title: t.pageExtractSuccess,
          detail: `${edits.length} ${isArabic ? "صفحات" : "pages"} · ${outputName}`,
          uri: outputUri,
          mimeType: "application/pdf",
        },
      }));
      setErrorMessage(null);
      completeProgress();
      // Close the window so the result (Save / Share) is visible right away.
      setPageGridOpen(false);
      setGridSelected([]);
    } catch {
      setOperationProgress(null);
      showError(t.pageEditFailed, t.pageEditorHint);
    } finally {
      setProcessing(false);
    }
  };
  const pageThumbsRef = useRef(pageThumbs);
  pageThumbsRef.current = pageThumbs;
  useEffect(() => {
    if (!pageGridOpen || !gridPdf) return;
    let cancelled = false;
    const file = gridPdf;
    void (async () => {
      // Thumbnails arrive in small batches: one state update (and one render of
      // this big screen) per few pages instead of one per page.
      let batch: Record<number, string> = {};
      let count = 0;
      const flush = () => {
        if (!count) return;
        const ready = batch;
        batch = {};
        count = 0;
        setPageThumbs((current) => ({ ...current, ...ready }));
      };
      for (let page = 1; page <= file.pages; page += 1) {
        if (cancelled) return;
        if (pageThumbsRef.current[page]) continue;
        try {
          const thumbnail = await generatePdfPageThumbnail(file.uri, page - 1, {
            quality: 60,
            maxWidth: 300,
            maxHeight: 424,
          });
          if (cancelled) return;
          if (!thumbnail) break;
          batch[page] = thumbnail.uri;
          count += 1;
          if (count >= 6) flush();
        } catch {
          // A page that cannot be rendered keeps its numbered placeholder.
        }
      }
      if (!cancelled) flush();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageGridOpen, previewKind, gridPdf?.uri]);

  // Merge list: first-page thumbnails for the PDFs.
  useEffect(() => {
    if (!pageGridOpen || previewKind !== "merge") return;
    let cancelled = false;
    void (async () => {
      for (const asset of pendingAssets) {
        if (cancelled) return;
        if (!isPdfAsset(asset) || fileThumbs[asset.uri]) continue;
        try {
          const thumbnail = await generatePdfPageThumbnail(asset.uri, 0, {
            quality: 70,
            maxWidth: 420,
            maxHeight: 600,
          });
          if (cancelled || !thumbnail) return;
          setFileThumbs((current) => ({ ...current, [asset.uri]: thumbnail.uri }));
        } catch {
          // Keeps the numbered placeholder.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageGridOpen, previewKind, pendingAssets]);

  const confirmSystemPrintFallback = (target: NetworkPrinterDevice | { address: string; name?: string }, reason: string) =>
    new Promise<boolean>((resolve) => {
      const targetName = target.name || t.deviceNameUnknown;
      const prompt = t.printTargetFallbackPrompt
        .replace("{name}", targetName)
        .replace("{address}", target.address)
        .replace("{reason}", reason);
      Alert.alert(t.printTargetFailedTitle, prompt, [
        { text: t.cancel, style: "cancel", onPress: () => resolve(false) },
        { text: t.openSystemPrintDialog, onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) });
    });

  const confirmSystemPrintWithoutTarget = () =>
    new Promise<boolean>((resolve) => {
      Alert.alert(t.printNoTargetTitle, t.printNoTargetPrompt, [
        { text: t.cancel, style: "cancel", onPress: () => resolve(false) },
        { text: t.openSystemPrintDialog, onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) });
    });

  // The Android system dialog does not expose a trustworthy printer-job state.
  const printDocument = async (uri: string, mimeType: string, onSubmissionAttempt?: () => void): Promise<"completed" | "awaiting" | "failed" | "canceled" | "cancelled"> => {
    const target = selectedPrintDevice ?? (isValidIpv4(printerIp.trim())
      ? { address: printerIp.trim(), name: undefined, ippPath: undefined, supportedFormats: null, supportsPrint: null }
      : null);
    updateDeviceTask(t.printConnecting, "connecting", t.printStatusHint);
    if (!target) {
      const confirmed = await confirmSystemPrintWithoutTarget();
      if (!confirmed) return "cancelled";
      logEvent("print", "user confirmed Android print dialog without a PrintPilot target; destination must be chosen in system UI");
      updateDeviceTask(t.awaitingReliableConfirmation, "awaiting-confirmation", t.printStatusHint);
      onSubmissionAttempt?.();
      await Print.printAsync({ uri });
      return "awaiting";
    }

    const lower = mimeType.toLowerCase();
    const documentFormat = lower.includes("pdf")
      ? "application/pdf"
      : lower.includes("jpeg") || lower.includes("jpg")
        ? "image/jpeg"
        : null;
    let attempt: Awaited<ReturnType<typeof sendIppPrintJobToDevice>>;
    let printOperations = selectedPrintDevice?.supportedOperations ?? null;
    if (!documentFormat || Platform.OS === "web") {
      attempt = { status: "unsupported-format" };
    } else {
      try {
        const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
        const documentBytes = base64ToBytes(base64);
        logEvent("print", `selected IPP target=${target.address}, format=${documentFormat}, bytes=${documentBytes.length}`);
        const options = {
          mimeType: documentFormat,
          jobName: fileBaseName(uri) || "PrintPilot",
          copies: Math.max(1, Number(copies) || 1),
          sides: duplex ? (duplexEdge === "short" ? "two-sided-short-edge" : "two-sided-long-edge") : "one-sided",
          colorMode: colorMode === "bw" ? "monochrome" : "color",
        };
        const ippTarget = selectedPrintDevice ?? await readIppPrinterDevice(target.address);
        printOperations = ippTarget?.supportedOperations ?? null;
        if (ippTarget) onSubmissionAttempt?.();
        attempt = ippTarget
          ? await sendIppPrintJobToDevice(ippTarget, documentBytes, options)
          : { status: "unconfirmed-capability" };
      } catch (error) {
        logEvent("print", `IPP error target=${target.address}: ${error instanceof Error ? error.message : "unknown"}`);
        attempt = { status: "failed" };
      }
    }

    logEvent("print", `IPP target=${target.address}, result=${attempt.status}`);
    if (attempt.status === "accepted") {
      if (!attempt.jobId) {
        logEvent("print", "IPP accepted the document but did not return a job-id; terminal state cannot be queried");
        updateDeviceTask(t.awaitingReliableConfirmation, "awaiting-confirmation", t.printStatusHint);
        return "awaiting";
      }
      updateDeviceTask(t.printMonitoring, "in-progress", t.printStatusHint);
      const monitor = await monitorIppPrintJob(
        { address: target.address, ippPath: attempt.ippPath, supportedOperations: printOperations },
        attempt.jobId,
        (update: IppPrintMonitorUpdate) => {
          const label = update.jobState === "pending"
            ? t.printJobPending
            : update.jobState === "processing"
              ? t.printJobProcessing
              : update.jobState === "paused"
                ? t.printJobPaused
                : t.printMonitoring;
          updateDeviceTask(label, "in-progress", t.printStatusHint);
        },
      );
      logEvent("print", `IPP job ${attempt.jobId} status monitor=${monitor.state}`);
      if (monitor.state === "completed") {
        updateDeviceTask(t.printJobCompleted, "completed", t.printStatusHint);
        return "completed";
      }
      if (monitor.state === "failed") {
        updateDeviceTask(t.printJobFailed, "failed", t.printStatusHint);
        return "failed";
      }
      if (monitor.state === "canceled") {
        updateDeviceTask(t.printJobCanceled, "canceled", t.printStatusHint);
        return "canceled";
      }
      updateDeviceTask(t.awaitingReliableConfirmation, "awaiting-confirmation", t.printStatusHint);
      return "awaiting";
    }
    if (attempt.status === "unconfirmed") {
      updateDeviceTask(t.awaitingReliableConfirmation, "awaiting-confirmation", t.printStatusHint);
      return "awaiting";
    }
    if (requiresDestinationChangeConfirmation(attempt)) {
      const format = documentFormat ?? (mimeType || "unknown format");
      const displayFormat = format === "application/pdf" ? "PDF" : format === "image/jpeg" ? "JPEG" : format;
      const reason = attempt.status === "unconfirmed-capability"
        ? t.printCapabilityNotConfirmed.replace("{format}", displayFormat)
        : attempt.status === "unsupported-format"
          ? t.printFormatUnsupported.replace("{format}", displayFormat)
          : attempt.status === "unsupported-operation"
            ? t.printOperationUnsupported
          : t.printIppFailed;
      const confirmed = await confirmSystemPrintFallback(target, reason);
      if (!confirmed) return "cancelled";
      logEvent("print", `user confirmed system-dialog fallback; destination may differ from ${target.address}`);
      updateDeviceTask(t.awaitingReliableConfirmation, "awaiting-confirmation", t.printStatusHint);
      onSubmissionAttempt?.();
      await Print.printAsync({ uri });
      return "awaiting";
    }
    return "cancelled";
  };
  const printingRef = useRef(false);
  const continuePrint = async () => {
    if (!printUri || printingRef.current) return;
    printingRef.current = true;
    setProcessing(true);
    updateProgress(t.progressPreparing, 1);
    let submissionAttempted = false;
    try {
      let uri = printUri;
      const isPdf = Boolean(printAsset?.mimeType?.includes("pdf")) || Boolean(printAsset?.name.toLowerCase().endsWith(".pdf"));
      const perSheet = (PER_SHEET_OPTIONS.find((n) => String(n) === printPerSheet) ?? 1) as PerSheet;
      const layoutOptions = { perSheet, booklet: printBooklet };
      const needsPageSelection =
        printPages.trim() !== "" || printParity !== "all" || printReverse || needsImposition(layoutOptions);
      if (isPdf && (printNumbering || needsPageSelection)) {
        const lib = await loadPdfLib();
        const { PDFDocument, StandardFonts, rgb } = lib;
        const base64 = await FileSystem.readAsStringAsync(printUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        let document = await PDFDocument.load(base64ToBytes(base64));
        if (printNumbering) await applyNumbering(document, StandardFonts, rgb);
        if (needsPageSelection) {
          const selected = selectPrintPages(document.getPageCount(), printPages, printParity, printReverse);
          if (!selected || !selected.length) {
            setOperationProgress(null);
            showError(
              isArabic ? "نطاق الصفحات غير صالح" : "Invalid page range",
              isArabic
                ? "اكتب نطاقًا داخل عدد صفحات الملف، مثل 1-3, 5، وتأكد أن الفردية/الزوجية تحتوي صفحات."
                : "Enter a range within the file's page count, such as 1-3, 5, and make sure odd/even leaves some pages.",
            );
            return;
          }
          if (needsImposition(layoutOptions)) {
            document = await imposePdf(lib, document, { pages: selected, ...layoutOptions });
          } else {
            const trimmed = await PDFDocument.create();
            const copied = await trimmed.copyPages(document, selected);
            copied.forEach((page: any) => trimmed.addPage(page));
            document = trimmed;
          }
        }
        uri = `${FileSystem.cacheDirectory}PrintPilot-Print-${Date.now()}.pdf`;
        await FileSystem.writeAsStringAsync(uri, bytesToBase64(await document.save()), {
          encoding: FileSystem.EncodingType.Base64,
        });
      }
      const mode = await printDocument(
        uri,
        printAsset?.mimeType ?? (isPdf ? "application/pdf" : "image/jpeg"),
        () => { submissionAttempted = true; },
      );
      if (mode === "cancelled") {
        setOperationProgress(null);
        setErrorMessage({ title: t.printCancelledTitle, hint: t.printCancelledHint });
        return;
      }
      const printStatus = mode === "completed"
        ? t.printJobCompleted
        : mode === "failed"
          ? t.printJobFailed
          : mode === "canceled"
            ? t.printJobCanceled
            : t.awaitingReliableConfirmation;
      setTasks((current) =>
        [`${printStatus}: ${selectedFiles[0] ?? ""}`, ...current].slice(0, 4),
      );
      setToolResults((current) => ({
        ...current,
        print: { title: printStatus, detail: selectedFiles[0] },
      }));
      if (mode === "completed") updateDeviceTask(t.printJobCompleted, "completed", t.printStatusHint);
      else if (mode === "failed") updateDeviceTask(t.printJobFailed, "failed", t.printStatusHint);
      else if (mode === "canceled") updateDeviceTask(t.printJobCanceled, "canceled", t.printStatusHint);
      else updateDeviceTask(t.awaitingReliableConfirmation, "awaiting-confirmation", t.printStatusHint);
      setErrorMessage(null);
    } catch {
      const failureState = printFailureStatus(submissionAttempted);
      if (failureState === "failed") {
        updateDeviceTask(t.deviceTaskFailed, "failed", t.printerUnavailableHint);
        showError(t.printerUnavailable, t.printerUnavailableHint);
      } else {
        updateDeviceTask(t.awaitingReliableConfirmation, "awaiting-confirmation", t.printStatusHint);
        showError(t.awaitingReliableConfirmation, t.printStatusHint);
      }
    } finally {
      printingRef.current = false;
      setProcessing(false);
    }
  };

  const movePendingAsset = (from: number, to: number) => {
    if (from < 0 || to < 0 || from >= pendingAssets.length || to >= pendingAssets.length) return;
    const next = moveWorkflowItem(pendingAssets, from, to);
    setPendingAssets(next);
    setSelectedFiles(next.map((asset) => asset.name));
    if (previewKind === "images" && !previewAsset) setPreviewAsset(next[0] ?? null);
  };

  const rotatePendingAsset = (index: number) => {
    const selected = pendingAssets[index];
    if (!selected) return;
    const updated = rotateWorkflowFile(selected);
    const next = pendingAssets.map((asset, itemIndex) => itemIndex === index ? updated : asset);
    setPendingAssets(next);
    setSelectedFiles(next.map((asset) => asset.name));
    if (previewAsset?.uri === selected.uri) setPreviewAsset(updated);
    setToolResults((current) => ({ ...current, images: undefined }));
  };

  const rotateAllPendingAssets = () => {
    if (!pendingAssets.length) return;
    const next = pendingAssets.map((asset) => rotateWorkflowFile(asset));
    setPendingAssets(next);
    setSelectedFiles(next.map((asset) => asset.name));
    if (previewAsset) {
      const selected = next.find((asset) => asset.uri === previewAsset.uri);
      if (selected) setPreviewAsset(selected);
    }
    setToolResults((current) => ({ ...current, images: undefined }));
  };

  const rotateSelectedPendingAssets = (uris: string[]) => {
    if (!uris.length) return;
    const next = rotateSelectedFiles(pendingAssets, uris);
    setPendingAssets(next);
    setSelectedFiles(next.map((asset) => asset.name));
    if (previewAsset) {
      const current = next.find((asset) => asset.uri === previewAsset.uri);
      if (current) setPreviewAsset(current);
    }
    setToolResults((current) => ({ ...current, images: undefined }));
  };

  const removePendingAsset = (index: number) => {
    const removed = pendingAssets[index];
    const next = pendingAssets.filter((_, itemIndex) => itemIndex !== index);
    setPendingAssets(next);
    setSelectedFiles(next.map((asset) => asset.name));
    if (removed && previewAsset?.uri === removed.uri) {
      setPreviewAsset(next[Math.min(index, next.length - 1)] ?? null);
    }
  };

  const continuePreviewAction = async () => {
    if (previewKind === "merge") return executeMergePdfs();
    if (previewKind === "images") return executeImagesToPdf();
    if (previewKind === "extract") return executeExtractImages();
    if (previewKind === "numbering") return numberPdf();
    if (previewKind === "pages") return applyPageEditor();
    if (previewKind === "cut") return executeCut();
    if (previewKind === "print") return continuePrint();
    if (previewKind === "id") return createIdCardPdf();
  };

  const choosePageEditorPdf = async () => {
    updateProgress(t.progressPreparing, 1);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) {
        setOperationProgress(null);
        return;
      }
      updateProgress(t.progressReading, 1);
      const sourceBase64 = await FileSystem.readAsStringAsync(
        result.assets[0].uri,
        { encoding: FileSystem.EncodingType.Base64 },
      );
      updateProgress(t.progressProcessing, 2);
      const { PDFDocument } = await loadPdfLib();
      const document = await PDFDocument.load(base64ToBytes(sourceBase64));
      const pages = document.getPageCount();
      setPageEditorFile({
        uri: result.assets[0].uri,
        name: result.assets[0].name,
        pages,
      });
      setPageOrder(
        Array.from({ length: pages }, (_, index) => String(index + 1)).join(
          ", ",
        ),
      );
      setPageEdits(createPageEdits(pages));
      setPageThumbs({});
      setGridSelected([]);
      setSelectedPageIndex(null);
      setSelectedFiles([result.assets[0].name]);
      setToolResults((current) => ({ ...current, pages: undefined }));
      setWorkspace("pdf");
      setPreviewAsset({
        uri: result.assets[0].uri,
        name: result.assets[0].name,
        size: result.assets[0].size,
        mimeType: result.assets[0].mimeType,
      });
      setPreviewKind("pages");
      setErrorMessage(null);
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.pageEditFailed, t.pickerCancelledHint);
    }
  };

  const applyPageEditor = async () => {
    if (!pageEditorFile) {
      showError(t.pageEditNeedFile, t.choosePageFile);
      return;
    }
    const editsToApply = synchronizePageOrder(
      pageEdits,
      pageOrder,
      pageEditorFile.pages,
    );
    const order = editsToApply.map((page) => page.sourcePage);
    if (!canApplyPageOrder(order, pageEditorFile.pages)) {
      showError(t.pageEditNeedOrder, t.pageOrderHint);
      return;
    }
    setPageEdits(editsToApply);
    setPageOrder(order.join(", "));
    setProcessing(true);
    updateProgress(t.progressReading, 1);
    try {
      const sourceBase64 = await FileSystem.readAsStringAsync(
        pageEditorFile.uri,
        { encoding: FileSystem.EncodingType.Base64 },
      );
      updateProgress(t.progressProcessing, 2);
      const { PDFDocument } = await loadPdfLib();
      const source = await PDFDocument.load(base64ToBytes(sourceBase64));
      const output = await PDFDocument.create();
      updateProgress(t.progressProcessing, 2);
      const copied = await output.copyPages(
        source,
        order.map((page) => page - 1),
      );
      copied.forEach((page: any, index: number) => {
        const edit = editsToApply[index];
        if (edit?.rotation) page.setRotation({ angle: edit.rotation });
        output.addPage(page);
      });
      const outputUri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory}PrintPilot-Pages-${Date.now()}.pdf`;
      updateProgress(t.progressSaving, 3);
      await FileSystem.writeAsStringAsync(
        outputUri,
        bytesToBase64(await output.save()),
        { encoding: FileSystem.EncodingType.Base64 },
      );
      const outputName = outputUri.split("/").pop() ?? pageEditorFile.name;
      setTasks((current) =>
        [`${t.pageEditSuccess}: ${outputName}`, ...current].slice(0, 4),
      );
      setSelectedFiles([outputName]);
      setToolResults((current) => ({
        ...current,
        pages: {
          title: t.pageEditSuccess,
          detail: outputName,
          uri: outputUri,
          mimeType: "application/pdf",
        },
      }));
      setErrorMessage(null);
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.pageEditFailed, t.pageEditorHint);
    } finally {
      setProcessing(false);
    }
  };

  const chooseCutFile = async () => {
    updateProgress(t.progressPreparing, 1);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) {
        setOperationProgress(null);
        return;
      }
      const asset = result.assets[0];
      updateProgress(t.progressReading, 1);
      const sourceBase64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      updateProgress(t.progressProcessing, 2);
      const { PDFDocument } = await loadPdfLib();
      const document = await PDFDocument.load(base64ToBytes(sourceBase64));
      const sizes = document.getPages().map((page: any) => {
        const box = page.getCropBox();
        return {
          width: box.width as number,
          height: box.height as number,
          rotation: page.getRotation().angle as number,
        };
      });
      const pages = sizes.length;
      const half = Math.ceil(pages / 2);
      setCutFile({ uri: asset.uri, name: asset.name, pages, sizes });
      setCutRanges(pages > 1 ? `1-${half}, ${half + 1}-${pages}` : "1");
      setCropPageIndex(0);
      setCropRect(INITIAL_CROP_RECT);
      setSelectedFiles([asset.name]);
      setToolResults((current) => ({ ...current, cut: undefined }));
      setWorkspace("pdf");
      setPreviewAsset({
        uri: asset.uri,
        name: asset.name,
        size: asset.size,
        mimeType: asset.mimeType,
      });
      setPreviewKind("cut");
      setErrorMessage(null);
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.cutFailed, t.pickerCancelledHint);
    }
  };

  useEffect(() => {
    if (previewKind !== "cut" || cutMode !== "crop" || !cutFile) {
      setCropPreview(null);
      return;
    }
    let cancelled = false;
    const size = cutFile.sizes[cropPageIndex];
    setCropPreview({
      uri: null,
      aspect: displayedAspect(size?.width ?? 0, size?.height ?? 0, size?.rotation ?? 0),
    });
    generatePdfPageThumbnail(cutFile.uri, cropPageIndex, {
      quality: 85,
      maxWidth: 1000,
      maxHeight: 1400,
    })
      .then((thumbnail) => {
        if (cancelled || !thumbnail || !(thumbnail.height > 0)) return;
        setCropPreview({ uri: thumbnail.uri, aspect: thumbnail.width / thumbnail.height });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [previewKind, cutMode, cutFile, cropPageIndex]);

  const executeCut = async () => {
    if (!cutFile) {
      showError(t.pageEditNeedFile, t.choosePageFile);
      return;
    }
    const ranges = parsePageRanges(cutRanges, cutFile.pages);
    if (cutMode === "split" && !ranges) {
      showError(t.cutBadRanges, t.cutBadRangesHint);
      return;
    }
    if (cutMode === "crop" && !isValidCropRect(cropRect)) {
      showError(t.cutBadArea, t.cutBadAreaHint);
      return;
    }
    setProcessing(true);
    updateProgress(t.progressReading, 1);
    try {
      const sourceBase64 = await FileSystem.readAsStringAsync(cutFile.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      updateProgress(t.progressProcessing, 2);
      const { PDFDocument } = await loadPdfLib();
      const source = await PDFDocument.load(base64ToBytes(sourceBase64));
      const folder = FileSystem.documentDirectory ?? FileSystem.cacheDirectory;
      const stamp = Date.now();
      const outputs: string[] = [];
      const writePdf = async (document: any, fileName: string) => {
        const outputUri = `${folder}${fileName}`;
        await FileSystem.writeAsStringAsync(outputUri, bytesToBase64(await document.save()), {
          encoding: FileSystem.EncodingType.Base64,
        });
        outputs.push(outputUri);
      };
      if (cutMode === "split" && ranges) {
        for (const [index, range] of ranges.entries()) {
          const output = await PDFDocument.create();
          const copied = await output.copyPages(source, rangePageIndexes(range));
          copied.forEach((page: any) => output.addPage(page));
          updateProgress(t.progressSaving, 3);
          await writePdf(output, `PrintPilot-Part${index + 1}-p${range.from}-${range.to}-${stamp}.pdf`);
        }
      } else {
        const applyCrop = (page: any) => {
          const box = displayRectToPdfBox(cropRect, page.getCropBox(), page.getRotation().angle);
          page.setCropBox(box.x, box.y, box.width, box.height);
          page.setMediaBox(box.x, box.y, box.width, box.height);
        };
        if (cropScope === "page") {
          const output = await PDFDocument.create();
          const [page] = await output.copyPages(source, [cropPageIndex]);
          applyCrop(page);
          output.addPage(page);
          updateProgress(t.progressSaving, 3);
          await writePdf(output, `PrintPilot-Crop-p${cropPageIndex + 1}-${stamp}.pdf`);
        } else {
          source.getPages().forEach(applyCrop);
          updateProgress(t.progressSaving, 3);
          await writePdf(source, `PrintPilot-Crop-${stamp}.pdf`);
        }
      }
      const outputName = outputs[0].split("/").pop() ?? cutFile.name;
      setTasks((current) => [`${t.cutSuccess}: ${outputName}`, ...current].slice(0, 4));
      setSelectedFiles([outputName]);
      setToolResults((current) => ({
        ...current,
        cut: {
          title: t.cutSuccess,
          detail: outputs.length > 1 ? `${outputs.length} ${isArabic ? "ملفات" : "files"}` : outputName,
          uri: outputs[0],
          uris: outputs,
          mimeType: "application/pdf",
        },
      }));
      setErrorMessage(null);
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.cutFailed, t.cutHint);
    } finally {
      setProcessing(false);
    }
  };

  const selectFilesFor = async (
    kind: "merge" | "images",
    source: "gallery" | "files" = "files",
  ) => {
    updateProgress(t.progressPreparing, 1);
    try {
      let assets: PickedAsset[] = [];
      if (kind === "images" && source === "gallery") {
        const ImagePicker = await loadImagePicker();
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsMultipleSelection: true,
          selectionLimit: 0,
          quality: 0.9,
        });
        if (result.canceled || !result.assets?.length) {
          setOperationProgress(null);
          return;
        }
        assets = result.assets.map((asset) => ({
          uri: asset.uri,
          name: asset.fileName || asset.uri.split("/").pop() || "image",
          size: asset.fileSize,
          mimeType: asset.mimeType,
          rotation: 0,
        }));
      } else {
        const result = await DocumentPicker.getDocumentAsync({
          type: kind === "merge" ? "application/pdf" : "image/*",
          multiple: true,
          copyToCacheDirectory: true,
        });
        if (result.canceled || !result.assets?.length) {
          setOperationProgress(null);
          return;
        }
        assets = result.assets.map((asset) => ({
          uri: asset.uri,
          name: asset.name,
          size: asset.size,
          mimeType: asset.mimeType,
          ...(kind === "images" ? { rotation: 0 } : {}),
        }));
      }
      if (kind === "merge" && !canMergePdfs(assets.length)) {
        setOperationProgress(null);
        showError(t.mergeNeedTwo, t.mergeNeedTwo);
        return;
      }
      updateProgress(t.progressProcessing, 2);
      setPendingAssets(assets);
      setSelectedFiles(assets.map((asset) => asset.name));
      setPreviewAsset(kind === "images" ? assets[0] : null);
      setToolResults((current) => ({ ...current, [kind]: undefined }));
      setPreviewKind(kind);
      setErrorMessage(null);
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.errorTitle, t.pickerCancelledHint);
    }
  };

  const executeMergePdfs = async () => {
    if (!canMergePdfs(pendingAssets.length)) {
      showError(t.mergeNeedTwo, t.mergeNeedTwo);
      return;
    }
    setProcessing(true);
    updateProgress(t.progressReading, 1);
    try {
      const { PDFDocument } = await loadPdfLib();
      const merged = await PDFDocument.create();
      for (const asset of pendingAssets) {
        updateProgress(t.progressProcessing, 2);
        const base64 = await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const source = await PDFDocument.load(base64ToBytes(base64));
        const pages = await merged.copyPages(source, source.getPageIndices());
        pages.forEach((page: any) => merged.addPage(page));
      }
      const outputUri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory}PrintPilot-Merged-${Date.now()}.pdf`;
      updateProgress(t.progressSaving, 3);
      await FileSystem.writeAsStringAsync(outputUri, bytesToBase64(await merged.save()), {
        encoding: FileSystem.EncodingType.Base64,
      });
      setTasks((current) =>
        [`${t.mergeSuccess}: ${pendingAssets.length}`, ...current].slice(0, 4),
      );
      setSelectedFiles([outputUri.split("/").pop() ?? t.mergeSuccess]);
      setToolResults((current) => ({
        ...current,
        merge: {
          title: t.mergeSuccess,
          detail: `${pendingAssets.length} ${isArabic ? "ملفات" : "files"}`,
          uri: outputUri,
          mimeType: "application/pdf",
        },
      }));
      setErrorMessage(null);
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.mergeFailed, t.coming);
    } finally {
      setProcessing(false);
    }
  };

  const executeImagesToPdf = async () => {
    if (!hasAtLeastFiles(pendingAssets.length)) {
      showError(t.imagesNeedOne, t.imagesNeedOne);
      return;
    }
    setProcessing(true);
    updateProgress(t.progressReading, 1);
    try {
      const imageMarkup = await Promise.all(
        pendingAssets.map(async (asset) => {
          updateProgress(t.progressProcessing, 2);
          const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
          return `<section class="rotate-${normalizeRotation(asset.rotation)}"><img src="data:${asset.mimeType || "image/jpeg"};base64,${base64}" /></section>`;
        }),
      );
      const objectFit = imageFit === "fill" ? "cover" : "contain";
      const html = `<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/><style>@page{margin:0}body{margin:0;background:#fff}section{page-break-after:always;width:100%;height:100vh;display:flex;align-items:center;justify-content:center;overflow:hidden}section:last-child{page-break-after:auto}img{width:100%;height:100%;object-fit:${objectFit};transform-origin:center}section.rotate-90 img,section.rotate-270 img{width:100vh;height:100vw}section.rotate-90 img{transform:rotate(90deg)}section.rotate-180 img{transform:rotate(180deg)}section.rotate-270 img{transform:rotate(270deg)}</style></head><body>${imageMarkup.join("")}</body></html>`;
      updateProgress(t.progressProcessing, 2);
      const generated = await Print.printToFileAsync({ html, width: 794, height: 1123 });
      const outputUri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory}PrintPilot-Images-${Date.now()}.pdf`;
      updateProgress(t.progressSaving, 3);
      await FileSystem.copyAsync({ from: generated.uri, to: outputUri });
      setTasks((current) =>
        [`${t.imagesSuccess}: ${pendingAssets.length}`, ...current].slice(0, 4),
      );
      setSelectedFiles([outputUri.split("/").pop() ?? t.imagesSuccess]);
      setToolResults((current) => ({
        ...current,
        images: {
          title: t.imagesSuccess,
          detail: `${pendingAssets.length} ${isArabic ? "صور" : "images"}`,
          uri: outputUri,
          mimeType: "application/pdf",
        },
      }));
      setErrorMessage(null);
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.imagesFailed, t.coming);
    } finally {
      setProcessing(false);
    }
  };

  const chooseNumberingFile = async () => {
    updateProgress(t.progressPreparing, 1);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) {
        setOperationProgress(null);
        return;
      }
      updateProgress(t.progressReading, 1);
      const sourceBase64 = await FileSystem.readAsStringAsync(
        result.assets[0].uri,
        { encoding: FileSystem.EncodingType.Base64 },
      );
      updateProgress(t.progressProcessing, 2);
      const { PDFDocument } = await loadPdfLib();
      const document = await PDFDocument.load(base64ToBytes(sourceBase64));
      setNumberingFile({
        uri: result.assets[0].uri,
        name: result.assets[0].name,
        pages: document.getPageCount(),
      });
      setToolResults((current) => ({ ...current, numbering: undefined }));
      setPreviewAsset({
        uri: result.assets[0].uri,
        name: result.assets[0].name,
        size: result.assets[0].size,
        mimeType: result.assets[0].mimeType,
      });
      setErrorMessage(null);
      setPreviewKind("numbering");
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.numberingFailed, t.pickerCancelledHint);
    }
  };

  // Draws page numbers on an open pdf-lib document with the numbering
  // settings; returns how many pages were numbered. Used by the Numbering tool
  // and by Print ("number pages when printing").
  const applyNumbering = async (document: any, StandardFonts: any, rgb: any): Promise<number> => {
    const font = await document.embedFont(
      getNumberFont(StandardFonts, numberFont, numberBold),
    );
    const pages = document.getPages();
    const from = Math.max(1, Number(numberFrom) || 1);
    const to = Math.min(pages.length, Number(numberTo) || pages.length);
    const firstNumber = Math.max(0, Number(numberStart) || 0);
    const margin = Math.max(0, Number(numberMargin) || 0) * 2.83465;
    const size = Math.max(4, Math.min(72, Number(numberSize) || 9));
    const selected = getNumberingPages(pages.length, from, to, numberWhich, parsePageList(numberExclude, pages.length));
    const total = selected.length;
    let sequence = 0;
    const hex = numberColor.replace("#", "");
    const red = parseInt(hex.slice(0, 2) || "52", 16) / 255;
    const green = parseInt(hex.slice(2, 4) || "98", 16) / 255;
    const blue = parseInt(hex.slice(4, 6) || "112", 16) / 255;
    pages.forEach((page: any, index: number) => {
      const pageNo = index + 1;
      if (!selected.includes(pageNo)) return;
      const shown = firstNumber + sequence;
      sequence += 1;
      let label = numberFormat
        .replace("{n}", formatNumberValue(shown, numberNumerals))
        .replace(
          "{t}",
          formatNumberValue(firstNumber + total - 1, numberNumerals),
        );
      // Arabic letters and Indic digits cannot be drawn with the built-in PDF fonts, so the label is
      // laid out here and drawn from outlines where needed.
      const layout = layoutLabel(label, size, font);
      const labelWidth = layout.width;
      const { width, height } = page.getSize();
      const mirroredPosition =
        numberMirror && pageNo % 2 === 0
          ? numberPosition === "left"
            ? "right"
            : numberPosition === "right"
              ? "left"
              : "center"
          : numberPosition;
      const x =
        mirroredPosition === "left"
          ? margin
          : mirroredPosition === "right"
            ? width - margin - labelWidth
            : (width - labelWidth) / 2;
      const y =
        numberVertical === "top"
          ? height - margin - size
          : numberVertical === "middle"
            ? (height - size) / 2
            : margin;
      layout.draw(page, { x, y, font, color: rgb(red, green, blue) });
    });
    return selected.length;
  };

  const numberPdf = async () => {
    if (!numberingFile) {
      showError(t.numberingNeedOne, t.chooseNumberingFile);
      return;
    }
    setProcessing(true);
    updateProgress(t.progressReading, 1);
    try {
      const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
      const sourceBase64 = await FileSystem.readAsStringAsync(
        numberingFile.uri,
        { encoding: FileSystem.EncodingType.Base64 },
      );
      const document = await PDFDocument.load(base64ToBytes(sourceBase64));
      updateProgress(t.progressProcessing, 2);
      const selectedCount = await applyNumbering(document, StandardFonts, rgb);
      const outputUri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory}PrintPilot-Numbered-${Date.now()}.pdf`;
      updateProgress(t.progressSaving, 3);
      await FileSystem.writeAsStringAsync(
        outputUri,
        bytesToBase64(await document.save()),
        { encoding: FileSystem.EncodingType.Base64 },
      );
      setSelectedFiles([numberingFile.name]);
      setTasks((current) =>
        [`${t.numberingSuccess}: ${selectedCount}`, ...current].slice(0, 4),
      );
      setToolResults((current) => ({
        ...current,
        numbering: {
          title: t.numberingSuccess,
          detail: `${selectedCount} ${isArabic ? "صفحات" : "pages"}`,
          uri: outputUri,
          mimeType: "application/pdf",
        },
      }));
      setErrorMessage(null);
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.numberingFailed, t.coming);
    } finally {
      setProcessing(false);
    }
  };

  const extractImages = async () => {
    updateProgress(t.progressPreparing, 1);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) {
        setOperationProgress(null);
        return;
      }
      const asset = {
        uri: result.assets[0].uri,
        name: result.assets[0].name,
        size: result.assets[0].size,
        mimeType: result.assets[0].mimeType,
      };
      setExtractFile(asset);
      setPreviewAsset(asset);
      setSelectedFiles([asset.name]);
      setToolResults((current) => ({ ...current, extract: undefined }));
      setPreviewKind("extract");
      setErrorMessage(null);
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.extractFailed, t.pickerCancelledHint);
    }
  };

  const executeExtractImages = async () => {
    if (!extractFile) {
      showError(t.previewExtract, t.pickerCancelledHint);
      return;
    }
    setProcessing(true);
    updateProgress(t.progressReading, 1);
    try {
      const sourceBase64 = await FileSystem.readAsStringAsync(extractFile.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      updateProgress(t.progressProcessing, 2);
      const sourceBytes = base64ToBytes(sourceBase64);
      if (extractMode === "pages") {
        const { PDFDocument } = await loadPdfLib();
        const total = (await PDFDocument.load(sourceBytes, { ignoreEncryption: true })).getPageCount();
        const wanted = selectPrintPages(total, extractPages);
        if (!wanted || !wanted.length) {
          setOperationProgress(null);
          showError(
            isArabic ? "نطاق الصفحات غير صالح" : "Invalid page range",
            isArabic ? `اكتب نطاقًا داخل ${total} صفحة، مثل 1-3, 5.` : `Enter a range within ${total} pages, such as 1-3, 5.`,
          );
          return;
        }
        const stamp = Date.now();
        const pageUris: string[] = [];
        let pageMime = "image/png";
        for (const [order, pageIndex] of wanted.entries()) {
          updateProgress(t.progressSaving, 3);
          const rendered = await generatePdfPageThumbnail(extractFile.uri, pageIndex, {
            quality: 100,
            maxWidth: 2000,
            maxHeight: 2800,
          });
          if (!rendered) throw new Error("PDF page rendering is unavailable");
          const extension = /\.jpe?g$/i.test(rendered.uri) ? "jpg" : "png";
          pageMime = extension === "jpg" ? "image/jpeg" : "image/png";
          const outputUri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory}PrintPilot-Page-${stamp}-${String(wanted[order] + 1).padStart(3, "0")}.${extension}`;
          await FileSystem.copyAsync({ from: rendered.uri, to: outputUri });
          pageUris.push(outputUri);
        }
        setSelectedFiles([extractFile.name]);
        setTasks((current) => [`${t.extractSuccess}: ${pageUris.length}`, ...current].slice(0, 4));
        setErrorMessage(null);
        setToolResults((current) => ({
          ...current,
          extract: {
            title: isArabic ? "تم تحويل الصفحات إلى صور" : "Pages converted to images",
            detail: `${pageUris.length} ${pageMime === "image/jpeg" ? "JPG" : "PNG"}`,
            uri: pageUris[0],
            uris: pageUris,
            mimeType: pageMime,
          },
        }));
        completeProgress();
        return;
      }
      const isPng = extractFormat === "png";
      const ranges = isPng
        ? findPngByteRanges(sourceBytes)
        : findJpegByteRanges(sourceBytes);
      if (!ranges.length) {
        setOperationProgress(null);
        showError(t.extractNone, t.extractNone);
        return;
      }
      const outputUris: string[] = [];
      for (const [index, range] of ranges.entries()) {
        updateProgress(t.progressSaving, 3);
        const extension = isPng ? "png" : "jpg";
        const outputUri = `${FileSystem.documentDirectory ?? FileSystem.cacheDirectory}PrintPilot-Image-${Date.now()}-${String(index + 1).padStart(2, "0")}.${extension}`;
        await FileSystem.writeAsStringAsync(
          outputUri,
          bytesToBase64(sourceBytes.slice(range.start, range.end)),
          { encoding: FileSystem.EncodingType.Base64 },
        );
        outputUris.push(outputUri);
      }
      setSelectedFiles([extractFile.name]);
      setTasks((current) =>
        [`${t.extractSuccess}: ${outputUris.length}`, ...current].slice(0, 4),
      );
      setErrorMessage(null);
      const outputType = extractFormat.toUpperCase();
      setToolResults((current) => ({
        ...current,
        extract: {
          title: t.extractSuccess,
          detail: `${outputUris.length} ${outputType}`,
          uri: outputUris[0],
          uris: outputUris,
          mimeType: isPng ? "image/png" : "image/jpeg",
        },
      }));
      completeProgress();
    } catch {
      setOperationProgress(null);
      showError(t.extractFailed, t.coming);
    } finally {
      setProcessing(false);
    }
  };

  const openPrintDialog = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*"],
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) {
        return;
      }
      const asset = result.assets[0];
      setSelectedFiles([asset.name]);
      setPrintUri(asset.uri);
      const pickedAsset = {
        uri: asset.uri,
        name: asset.name,
        size: asset.size,
        mimeType: asset.mimeType,
      };
      setPrintAsset(pickedAsset);
      setPreviewAsset(pickedAsset);
      setToolResults((current) => ({ ...current, print: undefined }));
      setPreviewKind("print");
    } catch {
      showError(t.printerUnavailable, t.printerUnavailableHint);
    }
  };

  /** Opens another tool with finished files already loaded (no save and re-pick). */
  const openResultInTool = async (
    target: "print" | "numbering" | "merge" | "images",
    files: { uri: string; name: string; size?: number; mimeType?: string }[],
  ) => {
    if (!files.length) return;
    const first = files[0];
    try {
      let numberingPages = 0;
      if (target === "numbering") {
        updateProgress(t.progressReading, 1);
        const { PDFDocument } = await loadPdfLib();
        const source = await FileSystem.readAsStringAsync(first.uri, { encoding: FileSystem.EncodingType.Base64 });
        numberingPages = (await PDFDocument.load(base64ToBytes(source))).getPageCount();
      }
      setMediaTool(null);
      closeTool();
      if (target === "print") {
        setSelectedFiles([first.name]);
        setPrintUri(first.uri);
        setPrintAsset(first);
        setPreviewAsset(first);
        setToolResults((current) => ({ ...current, print: undefined }));
        setPreviewKind("print");
      } else if (target === "numbering") {
        setNumberingFile({ uri: first.uri, name: first.name, pages: numberingPages });
        setPreviewAsset(first);
        setToolResults((current) => ({ ...current, numbering: undefined }));
        setPreviewKind("numbering");
      } else {
        const assets = files.map((file) => ({ ...file, ...(target === "images" ? { rotation: 0 } : {}) }));
        setPendingAssets(assets);
        setSelectedFiles(assets.map((asset) => asset.name));
        setPreviewAsset(target === "images" ? assets[0] : null);
        setToolResults((current) => ({ ...current, [target]: undefined }));
        setPreviewKind(target);
      }
      setErrorMessage(null);
      setOperationProgress(null);
    } catch {
      setOperationProgress(null);
      showError(t.errorTitle, t.errorTitle);
    }
  };

  const actionComing = () => showError(t.errorTitle, t.coming);
  const startTool = (kind: PreviewKind) => {
    setErrorMessage(null);
    setPreviewKind(kind);
    if (kind === "print") void searchNetworkDevices();
  };
  const enterWorkspace = (next: Workspace) => {
    setWorkspace(next);
    if (next === "print" || next === "scan") void searchNetworkDevices();
  };
  const openPreviewFor = (kind: PreviewKind) => startTool(kind);

  const workflowFiles: PickedAsset[] =
    previewKind === "merge" || previewKind === "images"
      ? pendingAssets
      : previewKind === "extract" && extractFile
        ? [extractFile]
        : previewKind === "numbering" && numberingFile
          ? [{ ...numberingFile, mimeType: "application/pdf" }]
          : previewKind === "pages" && pageEditorFile
            ? [{ ...pageEditorFile, mimeType: "application/pdf" }]
            : previewKind === "cut" && cutFile
              ? [{ uri: cutFile.uri, name: cutFile.name, mimeType: "application/pdf" }]
            : previewKind === "print" && printAsset
              ? [printAsset]
              : [];
  const selectedWorkflowFile =
    workflowFiles.find((file) => file.uri === previewAsset?.uri) ??
    workflowFiles[0] ??
    null;
  const workflowSettings: Record<string, string | boolean> = {
    imageFit,
    extractFormat,
    extractMode,
    extractPages,
    pageOrder,
    cutMode,
    cutRanges,
    cropScope,
    numberFormat,
    numberSize,
    numberMargin,
    numberFrom,
    numberTo,
    numberStart,
    numberPosition,
    numberVertical,
    numberWhich,
    numberNumerals,
    numberFont,
    numberBold,
    numberMirror,
    numberExclude,
    selectedPaper,
    selectedWeight,
    orientation,
    copies,
    printPages,
    printScale,
    colorMode,
    duplex,
    duplexEdge,
    printMargins,
    printCollate,
    printNumbering,
    printPerSheet,
    printBooklet,
    printParity,
    printReverse,
    printerIp,
    idSize,
    idMargin,
    idQuality,
    idCopies,
  };
  const changeWorkflowSetting = (key: string, value: string | boolean) => {
    switch (key) {
      case "imageFit": setImageFit(value as typeof imageFit); break;
      case "extractFormat": setExtractFormat(value as typeof extractFormat); break;
      case "extractMode": setExtractMode(value as typeof extractMode); break;
      case "extractPages": setExtractPages(String(value)); break;
      case "pageOrder": setPageOrder(String(value)); break;
      case "cutMode": setCutMode(value as typeof cutMode); break;
      case "cutRanges": setCutRanges(String(value)); break;
      case "cropScope": setCropScope(value as typeof cropScope); break;
      case "numberFormat": setNumberFormat(String(value)); break;
      case "numberSize": setNumberSize(String(value)); break;
      case "numberMargin": setNumberMargin(String(value)); break;
      case "numberFrom": setNumberFrom(String(value)); break;
      case "numberTo": setNumberTo(String(value)); break;
      case "numberStart": setNumberStart(String(value)); break;
      case "numberPosition": setNumberPosition(value as NumberPosition); break;
      case "numberVertical": setNumberVertical(value as NumberVertical); break;
      case "numberWhich": setNumberWhich(value as NumberWhich); break;
      case "numberNumerals": setNumberNumerals(value as NumberNumerals); break;
      case "numberFont": setNumberFont(value as NumberFont); break;
      case "numberBold": setNumberBold(Boolean(value)); break;
      case "numberMirror": setNumberMirror(Boolean(value)); break;
      case "numberExclude": setNumberExclude(String(value)); break;
      case "selectedPaper": setSelectedPaper(String(value)); break;
      case "selectedWeight": setSelectedWeight(String(value)); break;
      case "orientation": setOrientation(value as typeof orientation); break;
      case "copies": setCopies(String(value)); break;
      case "printPages": setPrintPages(String(value)); break;
      case "printScale": setPrintScale(value as typeof printScale); break;
      case "colorMode": setColorMode(value as typeof colorMode); break;
      case "duplex": setDuplex(Boolean(value)); break;
      case "duplexEdge": setDuplexEdge(value as typeof duplexEdge); break;
      case "printMargins": setPrintMargins(String(value)); break;
      case "printCollate": setPrintCollate(Boolean(value)); break;
      case "printNumbering": setPrintNumbering(Boolean(value)); break;
      case "printPerSheet": setPrintPerSheet(String(value)); break;
      case "printBooklet": setPrintBooklet(Boolean(value)); break;
      case "printParity": setPrintParity(value as PrintParity); break;
      case "printReverse": setPrintReverse(Boolean(value)); break;
      case "printerIp":
        // A manually edited address must not silently lose to a previously
        // selected discovery result.
        setSelectedPrintDevice(null);
        setPrinterIp(String(value));
        break;
      case "idSize": setIdSize(value as typeof idSize); break;
      case "idMargin": setIdMargin(String(value)); break;
      case "idQuality": setIdQuality(value as typeof idQuality); break;
      case "idCopies": setIdCopies(String(value)); break;
    }
  };
  const pickWorkflowFiles = (source: "gallery" | "files" = "files") => {
    if (previewKind === "merge" || previewKind === "images")
      return selectFilesFor(previewKind, source);
    if (previewKind === "extract") return extractImages();
    if (previewKind === "numbering") return chooseNumberingFile();
    if (previewKind === "pages") return choosePageEditorPdf();
    if (previewKind === "cut") return chooseCutFile();
    if (previewKind === "print") return openPrintDialog();
  };
  const canRunWorkflow =
    previewKind === "merge"
      ? canMergePdfs(pendingAssets.length)
      : previewKind === "images"
        ? hasAtLeastFiles(pendingAssets.length)
        : previewKind === "extract"
          ? Boolean(extractFile)
          : previewKind === "numbering"
            ? Boolean(numberingFile)
            : previewKind === "pages"
              ? Boolean(pageEditorFile && pageEdits.length)
              : previewKind === "cut"
                ? Boolean(
                    cutFile &&
                      (cutMode === "crop"
                        ? isValidCropRect(cropRect)
                        : parsePageRanges(cutRanges, cutFile.pages)),
                  )
              : previewKind === "id"
                ? hasBothIdFaces(idFrontUri, idBackUri)
                : previewKind === "print"
                  ? Boolean(printUri)
                  : false;
  // Copies a result to the name the person typed (cache copy) so sharing and
  // iOS "Save to Files" show it; returns the original uri when unchanged.
  const renamedUri = async (uri: string, name: string, index: number, total: number) => {
    const base = sanitizeFileName(name);
    if (!base) return uri;
    const target = `${FileSystem.cacheDirectory}${numberedFileName(base, index, total)}${fileExtension(uri)}`;
    if (target === uri) return uri;
    try {
      await FileSystem.deleteAsync(target, { idempotent: true });
      await FileSystem.copyAsync({ from: uri, to: target });
      return target;
    } catch {
      return uri;
    }
  };
  const saveResultFile = async (result: WorkflowResult | null | undefined, name = "") => {
    if (!result?.uri) return;
    const uris = result.uris?.length ? result.uris : [result.uri];
    const mimeType = result.mimeType ?? "application/pdf";
    const chosen = sanitizeFileName(name);
    const nameFor = (uri: string, index: number) =>
      chosen
        ? numberedFileName(chosen, index, uris.length)
        : sanitizeFileName(fileBaseName(uri), `PrintPilot-${Date.now()}`);
    try {
      if (Platform.OS === "android") {
        const access =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!access.granted) return;
        for (const [index, uri] of uris.entries()) {
          const base64 = await FileSystem.readAsStringAsync(uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          const target = await FileSystem.StorageAccessFramework.createFileAsync(
            access.directoryUri,
            nameFor(uri, index),
            mimeType,
          );
          await FileSystem.writeAsStringAsync(target, base64, {
            encoding: FileSystem.EncodingType.Base64,
          });
        }
        Alert.alert(t.saveResultDone);
      } else if (Platform.OS === "web") {
        for (const [index, uri] of uris.entries()) {
          const blob = await (await fetch(uri)).blob();
          const webDocument = (globalThis as any).document;
          const link = webDocument.createElement("a");
          link.href = (globalThis as any).URL.createObjectURL(blob);
          link.download = `${nameFor(uri, index)}${fileExtension(uri)}`;
          link.click();
          (globalThis as any).URL.revokeObjectURL(link.href);
        }
      } else {
        // iOS has no folder picker: the share sheet's "Save to Files" saves it.
        await openUriOutsideApp(await renamedUri(uris[0], name, 0, uris.length), mimeType);
      }
    } catch {
      showError(t.saveResultFailed, t.saveResultHint);
    }
  };
  const shareResultFile = (result: WorkflowResult | null | undefined, name = "") => {
    if (!result?.uri) return;
    const { uri, mimeType } = result;
    void renamedUri(uri, name, 0, 1).then((shared) =>
      openUriOutsideApp(shared, mimeType ?? "application/pdf"),
    );
  };
  const saveWorkflowResult = async (name = "") => {
    if (previewKind) await saveResultFile(toolResults[previewKind], name);
  };
  const shareWorkflowResult = (name = "") => {
    if (previewKind) shareResultFile(toolResults[previewKind], name);
  };

  return (
    <ScreenContainer
      className={previewKind ? "px-0" : "px-5"}
      edges={["top", "left", "right"]}
    >
      {operationProgress ? (
        <OperationProgressBanner
          progress={operationProgress}
          colors={colors}
          isArabic={isArabic}
          hint={operationProgress.hint ?? t.progressApprox}
          dismissLabel={t.progressDismiss}
          onDismiss={() => setOperationProgress(null)}
        />
      ) : null}
      {scanReviewOpen ? (
        <ScanReviewScreen
          title={t.scanReviewTitle}
          items={scanItems}
          selected={scanSelected}
          pages={scanPages}
          isArabic={isArabic}
          format={scannerFormat}
          blankCount={blankCount}
          skewCount={skewCount}
          removeBlankPages={scannerBlankPages}
          deskew={scannerDeskew}
          labels={{
            dropBlank: t.scanDropBlank,
            fixSkew: t.scanFixSkew,
            skewPdfOnly: t.scanSkewPdfOnly,
            rotateJpgNote: t.scanRotateJpgNote,
            preview: t.scanPreview,
            continue: t.scanReviewContinue,
          }}
          previewVisible={scanPreviewOpen}
          onToggle={ (key) => setScanSelected((current) => toggleSelected(current, key)) }
          onSelectAll={() => setScanSelected(scanItems.map((item) => item.key))}
          onClear={() => setScanSelected([])}
          onMove={(from, to) =>
            setScanPages((current) => (from < 0 || to < 0 || from >= current.length || to >= current.length ? current : moveWorkflowItem(current, from, to)))
          }
          onRotateSelected={
            scannerFormat === "png"
              ? undefined
              : () =>
                  setScanPages((current) =>
                    current.map((page) =>
                      scanSelected.includes(page.id) ? { ...page, rotation: (normalizeRotation(page.rotation) + 90) % 360 } : page,
                    ),
                  )
          }
          onDeleteSelected={() => {
            setScanPages((current) => current.filter((page) => !scanSelected.includes(page.id)));
            setScanSelected([]);
          }}
          onToggleRemoveBlank={() => setScannerBlankPages((value) => !value)}
          onToggleDeskew={() => setScannerDeskew((value) => !value)}
          onPreviewSelected={() => setScanPreviewOpen(true)}
          onConfirm={() => { void finishScanReview(); }}
          onClose={() => setScanReviewOpen(false)}
          onClosePreview={() => setScanPreviewOpen(false)}
        />
      ) : mediaTool ? (
        <MediaToolsScreen
          tool={mediaTool}
          isArabic={isArabic}
          onClose={() => setMediaTool(null)}
          onSave={(result) => void saveResultFile(result)}
          onShare={(result) => shareResultFile(result)}
          onUseIn={(target, files) => void openResultInTool(target, files)}
        />
      ) : previewKind && pageGridOpen && previewKind !== "id" ? (
        <PageGridEditor
          title={previewTitleFor(previewKind)}
          items={gridItems}
          selected={gridSelected}
          isArabic={isArabic}
          onToggle={(key) => setGridSelected((current) => toggleSelected(current, key))}
          onSelectAll={() => setGridSelected(gridItems.map((item) => item.key))}
          onClear={() => setGridSelected([])}
          onMove={previewKind === "pages" || previewKind === "merge" || previewKind === "images" ? moveGridItem : undefined}
          onRotateSelected={previewKind === "pages" || previewKind === "images" ? rotateGridSelected : undefined}
          onDeleteSelected={previewKind === "pages" || previewKind === "merge" || previewKind === "images" ? deleteGridSelected : undefined}
          onExtractSelected={
            previewKind === "pages"
              ? () => { void extractGridSelected(); }
              : previewKind === "cut" || previewKind === "numbering" || previewKind === "print"
                ? () => { void applyGridSelection(); }
                : undefined
          }
          extractLabel={
            previewKind === "cut"
              ? t.gridUseForCut
              : previewKind === "numbering"
                ? t.gridUseForNumbering
                : previewKind === "print"
                  ? t.gridPrintSelected
                  : undefined
          }
          extractIcon={previewKind === "print" ? "print" : previewKind === "pages" ? undefined : "check"}
          onClose={closePageGrid}
        />
      ) : previewKind ? (
        <ToolWorkflowScreen
          kind={previewKind}
          title={previewTitleFor(previewKind)}
          isArabic={isArabic}
          files={workflowFiles}
          previewFile={selectedWorkflowFile}
          frontUri={idFrontUri}
          backUri={idBackUri}
          frontRotation={idFrontRotation}
          backRotation={idBackRotation}
          pageCount={previewKind === "pages" ? pageEditorFile?.pages : previewKind === "cut" ? cutFile?.pages : numberingFile?.pages}
          pageEdits={previewKind === "pages" ? pageEdits : []}
          cropRect={cropRect}
          onCropRectChange={setCropRect}
          cropPageIndex={cropPageIndex}
          onCropPageChange={setCropPageIndex}
          cropPreview={cropPreview}
          selectedPageIndex={selectedPageIndex}
          settings={workflowSettings}
          networkDevicePicker={previewKind === "print" ? (
            <NetworkDeviceSelector
              devices={networkDevices}
              mode="print"
              selectedPrintAddress={selectedPrintDevice?.address ?? null}
              selectedScanKey={scanTargetKey(selectedScanTarget)}
              discovering={wsdDiscovering}
              searched={wsdHasSearched}
              error={null}
              colors={colors}
              isArabic={isArabic}
              onDiscover={() => { void searchNetworkDevices(); }}
              onSelectPrint={selectPrintDevice}
              onSelectScan={selectScanDevice}
            />
          ) : undefined}
          result={toolResults[previewKind] ?? null}
          error={errorMessage}
          processing={processing}
          idBusy={idBusy}
          canRun={canRunWorkflow}
          onBack={closeTool}
          onPickFiles={(source) => { void pickWorkflowFiles(source); }}
          onPickIdFace={(side, source = "library") => { void chooseIdFace(side, source); }}
          onRotateIdFace={rotateIdFace}
          onScanIdFace={(side) => { void scanIdFaceFromKyocera(side); }}
          onSelectPreviewFile={setPreviewAsset}
          onMoveFile={movePendingAsset}
          onSelectPage={setSelectedPageIndex}
          onMovePage={moveEditedPage}
          onRotatePage={rotateEditedPage}
          onTogglePageOrientation={toggleEditedPageOrientation}
          onDeletePage={deleteEditedPage}
          onRotateFile={rotatePendingAsset}
          onRotateAllFiles={rotateAllPendingAssets}
          onRotateSelectedFiles={rotateSelectedPendingAssets}
          onRemoveFile={removePendingAsset}
          onSettingChange={changeWorkflowSetting}
          onRun={() => { void continuePreviewAction(); }}
          onOpenPageGrid={() => { void openPageGrid(); }}
          compactPreview
          previewOpen={previewWindowOpen}
          onPreviewOpenChange={setPreviewWindowOpen}
          onSaveResult={(name) => { void saveWorkflowResult(name); }}
          onShareResult={shareWorkflowResult}
          onUseResultIn={(target) => {
            const current = toolResults[previewKind];
            const uris = current?.uris?.length ? current.uris : current?.uri ? [current.uri] : [];
            void openResultInTool(
              target,
              uris.map((uri: string, index: number) => ({
                uri,
                name: decodeURIComponent(uri.split("/").pop() || `file-${index + 1}`),
                mimeType: current?.mimeType,
              })),
            );
          }}
          onDismissError={() => setErrorMessage(null)}
        />
      ) : (
      <>
      <KeyboardAvoidingView style={{ flex: 1, minHeight: 0 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        style={styles.homeScrollView}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingTop: 14, paddingBottom: 34 }}
      >
        <View
          style={[
            styles.header,
            { flexDirection: isArabic ? "row-reverse" : "row" },
            ]}
          >
            <View
              style={[
                styles.brandBlock,
                { alignItems: isArabic ? "flex-end" : "flex-start" },
              ]}
            >
              <InlineGreeting height={54} color={colors.primary} />
              <Text style={[styles.eyebrow, { color: colors.muted }]}> 
                {t.greeting}
              </Text>
            <View
              style={{
                flexDirection: isArabic ? "row-reverse" : "row",
                alignItems: "center",
                gap: 8,
              }}
            >
              <View
                style={[styles.brandMark, { backgroundColor: colors.primaryFill }]}
              >
                <Icon name="print" color="#fff" size={20} />
              </View>
              <Text style={[styles.brandName, { color: colors.foreground }]}>
                {t.appName}
              </Text>
            </View>
            <Text style={[styles.subtitle, { color: colors.muted }]}>
              {t.subtitle}
            </Text>
          </View>
          <View
            style={[
              styles.headerTools,
              { flexDirection: isArabic ? "row-reverse" : "row" },
            ]}
          >
            <Pressable
              onPress={() => setLanguage(isArabic ? "en" : "ar")}
              style={[
                styles.toolButton,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.langText, { color: colors.primary }]}>
                {t.language}
              </Text>
            </Pressable>
            <Pressable
              onPress={() =>
                setColorScheme(colorScheme === "dark" ? "light" : "dark")
              }
              style={[
                styles.toolButton,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Icon
                name={colorScheme === "dark" ? "light-mode" : "dark-mode"}
                color={colors.foreground}
                size={20}
              />
            </Pressable>
          </View>
        </View>

        <View
          style={[
            styles.offlineBanner,
            {
              backgroundColor: colors.success + "14",
              borderColor: colors.success + "35",
              flexDirection: isArabic ? "row-reverse" : "row",
            },
          ]}
        >
          <Icon name="wifi-off" color={colors.success} size={18} />
          <Text style={[styles.offlineText, { color: colors.success }]}>
            {t.offline}
          </Text>
          <View
            style={[styles.statusDot, { backgroundColor: colors.success }]}
          />
        </View>

        {errorMessage && (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: colors.error + "14",
                borderColor: colors.error + "55",
                flexDirection: isArabic ? "row-reverse" : "row",
              },
            ]}
          >
            <Icon
              name="error-outline"
              color={colors.error}
              size={21}
            />
            <View style={styles.errorCopy}>
              <Text
                style={[
                  styles.errorTitle,
                  {
                    color: colors.error,
                    textAlign: isArabic ? "right" : "left",
                  },
                ]}
              >
                {errorMessage.title}
              </Text>
              <Text
                style={[
                  styles.errorHint,
                  {
                    color: colors.muted,
                    textAlign: isArabic ? "right" : "left",
                  },
                ]}
              >
                {errorMessage.hint}
              </Text>
            </View>
            <Pressable onPress={() => setErrorMessage(null)}>
              <Icon
                name="close"
                color={colors.error}
                size={19}
              />
            </Pressable>
          </View>
        )}

        <HomeQuickActions
          visible={workspace === "home"}
          isArabic={isArabic}
          colors={colors}
          readableText={readableText}
          readableMuted={readableMuted}
          labels={{
            ready: t.ready,
            quick: t.quick,
            pdf: t.workspacePdf,
            pdfHint: t.workspacePdfHint,
            print: t.workspacePrint,
            printHint: t.workspacePrintHint,
            scan: t.workspaceScan,
            scanHint: t.workspaceScanHint,
            id: t.workspaceId,
            idHint: t.workspaceIdHint,
            results: t.workspaceResults,
            resultsHint: t.workspaceResultsHint,
            ai: t.workspaceAi,
            aiHint: t.workspaceAiHint,
          }}
          onOpenPdf={() => setWorkspace("pdf")}
          onOpenPrint={() => startTool("print")}
          onOpenScan={() => enterWorkspace("scan")}
          onOpenId={() => startTool("id")}
          onOpenResults={() => setWorkspace("results")}
          onOpenAi={() => setWorkspace("ai")}
        />
        <View style={{ display: "none" }}>
          <View
            style={[
              styles.previewHub,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.profileHeader,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View
                style={[
                  styles.phaseIcon,
                  { backgroundColor: colors.primary + "18" },
                ]}
              >
                <Icon name="visibility" color={colors.primary} size={20} />
              </View>
              <View style={styles.phaseTitleBlock}>
                <Text
                  style={[styles.sectionTitle, { color: colors.foreground }]}
                >
                  {t.previewTitle}
                </Text>
                <Text style={[styles.phaseHint, { color: colors.muted }]}>
                  {isArabic
                    ? "كل وظيفة لها معاينتها الخاصة قبل المتابعة"
                    : "Each function has its own preview before continuing"}
                </Text>
              </View>
            </View>
            {previewKinds.map((kind) => (
              <Pressable
                key={kind}
                onPress={() => openPreviewFor(kind)}
                style={({ pressed }) => [
                  styles.previewRow,
                  {
                    borderTopColor: colors.border,
                    flexDirection: isArabic ? "row-reverse" : "row",
                  },
                  pressed && styles.rowPressed,
                ]}
              >
                <View
                  style={[
                    styles.previewIcon,
                    { backgroundColor: colors.primary + "14" },
                  ]}
                >
                  <Icon
                    name={previewIcons[kind]}
                    color={colors.primary}
                    size={18}
                  />
                </View>
                <Text
                  style={[styles.previewRowText, { color: colors.foreground }]}
                >
                  {previewLabels[kind]}
                </Text>
                <Icon name="chevron-right" color={colors.muted} size={18} />
              </Pressable>
            ))}
          </View>

          <View
            style={[
              styles.numberingCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.profileHeader,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View
                style={[
                  styles.phaseIcon,
                  { backgroundColor: colors.error + "18" },
                ]}
              >
                <Icon
                  name="format-list-numbered"
                  color={colors.error}
                  size={20}
                />
              </View>
              <View style={styles.phaseTitleBlock}>
                <Text
                  style={[styles.sectionTitle, { color: colors.foreground }]}
                >
                  {t.numberingSettings}
                </Text>
                <Text style={[styles.phaseHint, { color: colors.muted }]}>
                  {numberingFile
                    ? `${numberingFile.name} · ${numberingFile.pages} ${isArabic ? "صفحة" : "pages"}`
                    : t.chooseNumberingFile}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => startTool("numbering")}
              style={[styles.outlineAction, { borderColor: colors.primary }]}
            >
              <Icon name="folder-open" color={colors.primary} size={17} />
              <Text
                style={[styles.outlineActionText, { color: colors.primary }]}
              >
                {t.chooseNumberingFile}
              </Text>
            </Pressable>
            <Text
              style={[
                styles.smallLabel,
                { color: colors.muted, marginTop: 10 },
              ]}
            >
              {t.numberLeft} / {t.numberCenter} / {t.numberRight}
            </Text>
            <View
              style={[styles.segmented, { backgroundColor: colors.background }]}
            >
              {(
                [
                  ["left", t.numberLeft],
                  ["center", t.numberCenter],
                  ["right", t.numberRight],
                ] as [NumberPosition, string][]
              ).map(([value, label]) => (
                <Pressable
                  key={value}
                  onPress={() => setNumberPosition(value)}
                  style={[
                    styles.segment,
                    numberPosition === value && {
                      backgroundColor: colors.primaryFill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: numberPosition === value ? "#fff" : colors.muted,
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text
              style={[
                styles.smallLabel,
                { color: colors.muted, marginTop: 10 },
              ]}
            >
              {t.numberTop} / {t.numberMiddle} / {t.numberBottom}
            </Text>
            <View
              style={[styles.segmented, { backgroundColor: colors.background }]}
            >
              {(
                [
                  ["top", t.numberTop],
                  ["middle", t.numberMiddle],
                  ["bottom", t.numberBottom],
                ] as [NumberVertical, string][]
              ).map(([value, label]) => (
                <Pressable
                  key={value}
                  onPress={() => setNumberVertical(value)}
                  style={[
                    styles.segment,
                    numberVertical === value && {
                      backgroundColor: colors.primaryFill,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: numberVertical === value ? "#fff" : colors.muted,
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View
              style={[
                styles.numberFieldsRow,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View style={styles.numberField}>
                <Text style={[styles.smallLabel, { color: colors.muted }]}>
                  {t.numberMargin}
                </Text>
                <TextInput
                  value={numberMargin}
                  onChangeText={setNumberMargin}
                  keyboardType="numeric"
                  style={[
                    styles.copiesInput,
                    {
                      color: colors.foreground,
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                />
              </View>
              <View style={styles.numberField}>
                <Text style={[styles.smallLabel, { color: colors.muted }]}>
                  {t.numberFrom}
                </Text>
                <TextInput
                  value={numberFrom}
                  onChangeText={setNumberFrom}
                  keyboardType="numeric"
                  style={[
                    styles.copiesInput,
                    {
                      color: colors.foreground,
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                />
              </View>
              <View style={styles.numberField}>
                <Text style={[styles.smallLabel, { color: colors.muted }]}>
                  {t.numberTo}
                </Text>
                <TextInput
                  value={numberTo}
                  onChangeText={setNumberTo}
                  placeholder={
                    numberingFile ? String(numberingFile.pages) : "—"
                  }
                  placeholderTextColor={colors.muted}
                  keyboardType="numeric"
                  style={[
                    styles.copiesInput,
                    {
                      color: colors.foreground,
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                />
              </View>
            </View>
            <View
              style={[
                styles.numberFieldsRow,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View style={styles.numberField}>
                <Text style={[styles.smallLabel, { color: colors.muted }]}>
                  {t.numberStart}
                </Text>
                <TextInput
                  value={numberStart}
                  onChangeText={setNumberStart}
                  keyboardType="numeric"
                  style={[
                    styles.copiesInput,
                    {
                      color: colors.foreground,
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                />
              </View>
              <View style={[styles.numberField, { flex: 2 }]}>
                <Text style={[styles.smallLabel, { color: colors.muted }]}>
                  {t.numberFormat}
                </Text>
                <TextInput
                  value={numberFormat}
                  onChangeText={setNumberFormat}
                  style={[
                    styles.copiesInput,
                    {
                      color: colors.foreground,
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      textAlign: isArabic ? "right" : "left",
                    },
                  ]}
                />
              </View>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 7, paddingVertical: 8 }}
            >
              <Text
                style={[
                  styles.smallLabel,
                  { color: colors.muted, alignSelf: "center" },
                ]}
              >
                {t.numberWhich}
              </Text>
              {(
                [
                  ["all", t.numberAll],
                  ["odd", t.numberOdd],
                  ["even", t.numberEven],
                ] as [NumberWhich, string][]
              ).map(([value, label]) => (
                <Pressable
                  key={value}
                  onPress={() => setNumberWhich(value)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor:
                        numberWhich === value
                          ? colors.primaryFill
                          : colors.background,
                      borderColor:
                        numberWhich === value ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      {
                        color:
                          numberWhich === value ? "#fff" : colors.foreground,
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 7, paddingVertical: 2 }}
            >
              <Text
                style={[
                  styles.smallLabel,
                  { color: colors.muted, alignSelf: "center" },
                ]}
              >
                {t.numberNumerals}
              </Text>
              {(
                [
                  ["latin", "1 2 3"],
                  ["indic", "١ ٢ ٣"],
                  ["roman-l", "i ii iii"],
                  ["roman-u", "I II III"],
                ] as [NumberNumerals, string][]
              ).map(([value, label]) => (
                <Pressable
                  key={value}
                  onPress={() => setNumberNumerals(value)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor:
                        numberNumerals === value
                          ? colors.primaryFill
                          : colors.background,
                      borderColor:
                        numberNumerals === value
                          ? colors.primary
                          : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      {
                        color:
                          numberNumerals === value ? "#fff" : colors.foreground,
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <View
              style={[
                styles.numberFieldsRow,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View style={styles.numberField}>
                <Text style={[styles.smallLabel, { color: colors.muted }]}>
                  {t.numberSize}
                </Text>
                <TextInput
                  value={numberSize}
                  onChangeText={setNumberSize}
                  keyboardType="numeric"
                  style={[
                    styles.copiesInput,
                    {
                      color: colors.foreground,
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                />
              </View>
              <View style={[styles.numberField, { flex: 2 }]}>
                <Text style={[styles.smallLabel, { color: colors.muted }]}>
                  {t.numberFont}
                </Text>
                <View
                  style={[
                    styles.segmented,
                    { backgroundColor: colors.background, marginTop: 0 },
                  ]}
                >
                  {(
                    [
                      ["helvetica", "Helvetica"],
                      ["times", "Times"],
                      ["courier", "Courier"],
                    ] as [NumberFont, string][]
                  ).map(([value, label]) => (
                    <Pressable
                      key={value}
                      onPress={() => setNumberFont(value)}
                      style={[
                        styles.segment,
                        numberFont === value && {
                          backgroundColor: colors.primaryFill,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          {
                            color: numberFont === value ? "#fff" : colors.muted,
                          },
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>
            <View
              style={[
                styles.numberToggleRow,
                {
                  flexDirection: isArabic ? "row-reverse" : "row",
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.segmentText, { color: colors.foreground }]}>
                {t.numberBold}
              </Text>
              <Switch
                value={numberBold}
                onValueChange={setNumberBold}
                trackColor={{
                  false: colors.border,
                  true: colors.primary + "66",
                }}
                thumbColor={numberBold ? colors.primary : colors.muted}
              />
            </View>
            <View
              style={[
                styles.numberToggleRow,
                {
                  flexDirection: isArabic ? "row-reverse" : "row",
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.segmentText, { color: colors.foreground }]}>
                {t.numberMirror}
              </Text>
              <Switch
                value={numberMirror}
                onValueChange={setNumberMirror}
                trackColor={{
                  false: colors.border,
                  true: colors.primary + "66",
                }}
                thumbColor={numberMirror ? colors.primary : colors.muted}
              />
            </View>
            <TextInput
              value={numberColor}
              onChangeText={setNumberColor}
              autoCapitalize="none"
              placeholder="#6B6B6B"
              placeholderTextColor={colors.muted}
              style={[
                styles.colorInput,
                {
                  color: colors.foreground,
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                },
              ]}
            />
            <Pressable
              disabled={!numberingFile}
              onPress={numberPdf}
              style={({ pressed }) => [
                styles.printButton,
                {
                  backgroundColor: numberingFile
                    ? colors.primaryFill
                    : colors.border,
                  marginTop: 10,
                },
                pressed && styles.pressed,
              ]}
            >
              <Icon name="format-list-numbered" color="#fff" size={18} />
              <Text style={styles.printButtonText}>{t.runNumbering}</Text>
            </Pressable>
          </View>

          <View
            style={[
              styles.pageEditorCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.profileHeader,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View
                style={[
                  styles.phaseIcon,
                  { backgroundColor: colors.primary + "18" },
                ]}
              >
                <Icon name="view-list" color={colors.primary} size={20} />
              </View>
              <View style={styles.phaseTitleBlock}>
                <Text
                  style={[styles.sectionTitle, { color: colors.foreground }]}
                >
                  {t.pageEditor}
                </Text>
                <Text style={[styles.phaseHint, { color: colors.muted }]}>
                  {t.pageEditorHint}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => startTool("pages")}
              style={[styles.outlineAction, { borderColor: colors.primary }]}
            >
              <Icon name="folder-open" color={colors.primary} size={17} />
              <Text
                style={[styles.outlineActionText, { color: colors.primary }]}
              >
                {t.choosePageFile}
              </Text>
            </Pressable>
            <Text style={[styles.smallLabel, { color: colors.muted, marginTop: 10 }]}>
              {pageEditorFile
                ? `${pageEditorFile.name} · ${pageEditorFile.pages} ${isArabic ? "صفحة" : "pages"}`
                : t.pageOrderHint}
            </Text>
          </View>

          <View
            style={[
              styles.idCardCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.profileHeader,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View
                style={[
                  styles.phaseIcon,
                  { backgroundColor: colors.warning + "18" },
                ]}
              >
                <Icon name="badge" color={colors.warning} size={20} />
              </View>
              <View style={styles.phaseTitleBlock}>
                <Text
                  style={[styles.sectionTitle, { color: colors.foreground }]}
                >
                  {t.idWizard}
                </Text>
                <Text style={[styles.phaseHint, { color: colors.muted }]}>
                  {t.idWizardHint}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.idFacesRow,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              {[
                { side: "front" as const, uri: idFrontUri, label: t.idFront },
                { side: "back" as const, uri: idBackUri, label: t.idBack },
              ].map((face) => (
                <View key={face.side} style={styles.idFaceBlock}>
                  <View
                    style={[
                      styles.idPreview,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    {face.uri ? (
                      <Image
                        source={{ uri: face.uri }}
                        style={[
                          styles.idPreviewImage,
                          normalizeRotation(face.side === "front" ? idFrontRotation : idBackRotation)
                            ? { transform: [{ rotate: `${normalizeRotation(face.side === "front" ? idFrontRotation : idBackRotation)}deg` }] }
                            : null,
                        ]}
                      />
                    ) : (
                      <Icon name="scanner" color={colors.muted} size={28} />
                    )}
                  </View>
                  <Text
                    style={[styles.idFaceLabel, { color: colors.foreground }]}
                  >
                    {face.label}
                  </Text>
                  <Pressable
                    onPress={() => startTool("id")}
                    style={[
                      styles.miniButton,
                      {
                        borderColor: colors.primary,
                        backgroundColor: colors.primary + "10",
                      },
                    ]}
                  >
                    <Icon name="scanner" color={colors.primary} size={15} />
                    <Text
                      style={[styles.miniButtonText, { color: colors.primary }]}
                    >
                      {t.scanIdFace}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => startTool("id")}
                    style={[styles.miniButton, { borderColor: colors.border }]}
                  >
                    <Icon name="photo-library" color={colors.muted} size={15} />
                    <Text
                      style={[styles.miniButtonText, { color: colors.muted }]}
                    >
                      {t.choosePhoto}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
            <Pressable
              disabled={idBusy}
              onPress={() => startTool("id")}
              style={({ pressed }) => [
                styles.printButton,
                {
                  backgroundColor:
                    idFrontUri && idBackUri ? colors.primaryFill : colors.border,
                  marginTop: 12,
                },
                pressed && styles.pressed,
              ]}
            >
              <Icon name="picture-as-pdf" color="#fff" size={18} />
              <Text style={styles.printButtonText}>
                {idBusy ? "…" : t.makeIdPdf}
              </Text>
            </Pressable>
          </View>

          <View
            style={[
              styles.sectionHeader,
              { flexDirection: isArabic ? "row-reverse" : "row" },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              {t.recent}
            </Text>
            <Pressable onPress={actionComing}>
              <Text style={[styles.viewAll, { color: colors.primary }]}>
                {t.viewAll}
              </Text>
            </Pressable>
          </View>
          <View
            style={[
              styles.filesCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <FileRow
              name={t.file1}
              time={t.today}
              icon="picture-as-pdf"
              colors={colors}
              onPress={() => startTool("print")}
            />
            <FileRow
              name={t.file2}
              time={t.yesterday}
              icon="picture-as-pdf"
              colors={colors}
              onPress={() => startTool("print")}
            />
            <FileRow
              name={t.file3}
              time={t.yesterday}
              icon="picture-as-pdf"
              colors={colors}
              onPress={() => startTool("print")}
            />
          </View>

          <View
            style={[
              styles.sectionHeader,
              { flexDirection: isArabic ? "row-reverse" : "row" },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              {t.paper}
            </Text>
            <Icon name="tune" color={colors.primary} size={20} />
          </View>
          <View
            style={[
              styles.settingsCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <SettingLabel
              title={t.format}
              value={`${paper.ar} · ${paper.size}`}
              colors={colors}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingVertical: 10 }}
            >
              {paperOptions.map((option) => (
                <Pressable
                  key={option.id}
                  onPress={() => setSelectedPaper(option.id)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor:
                        selectedPaper === option.id
                          ? colors.primaryFill
                          : colors.background,
                      borderColor:
                        selectedPaper === option.id
                          ? colors.primary
                          : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      {
                        color:
                          selectedPaper === option.id
                            ? "#fff"
                            : colors.foreground,
                      },
                    ]}
                  >
                    {isArabic ? option.ar : option.en}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <View
              style={[styles.divider, { backgroundColor: colors.border }]}
            />
            <SettingLabel
              title={t.weight}
              value={selectedWeight}
              colors={colors}
            />
            <View
              style={[
                styles.weightRow,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              {[
                ["70 g/m²", "خفيف"],
                ["80 g/m²", "عادي"],
                ["120 g/m²", "متوسط"],
                ["200 g/m²", "شهادة"],
              ].map(([value, label]) => (
                <Pressable
                  key={value}
                  onPress={() => setSelectedWeight(value)}
                  style={[
                    styles.weightItem,
                    {
                      backgroundColor:
                        selectedWeight === value
                          ? colors.primary + "16"
                          : colors.background,
                      borderColor:
                        selectedWeight === value
                          ? colors.primary
                          : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.weightValue,
                      {
                        color:
                          selectedWeight === value
                            ? colors.primary
                            : colors.foreground,
                      },
                    ]}
                  >
                    {value}
                  </Text>
                  <Text style={[styles.weightLabel, { color: colors.muted }]}>
                    {isArabic
                      ? label
                      : value === "70 g/m²"
                        ? "Light"
                        : value === "80 g/m²"
                          ? "Standard"
                          : value === "120 g/m²"
                            ? "Medium"
                            : "Certificate"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View
              style={[styles.divider, { backgroundColor: colors.border }]}
            />
            <SettingLabel
              title={t.orientation}
              value={orientation === "portrait" ? t.portrait : t.landscape}
              colors={colors}
            />
            <View
              style={[styles.segmented, { backgroundColor: colors.background }]}
            >
              <Pressable
                onPress={() => setOrientation("portrait")}
                style={[
                  styles.segment,
                  orientation === "portrait" && {
                    backgroundColor: colors.primaryFill,
                  },
                ]}
              >
                <Icon
                  name="crop-portrait"
                  color={orientation === "portrait" ? "#fff" : colors.muted}
                  size={18}
                />
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color: orientation === "portrait" ? "#fff" : colors.muted,
                    },
                  ]}
                >
                  {t.portrait}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setOrientation("landscape")}
                style={[
                  styles.segment,
                  orientation === "landscape" && {
                    backgroundColor: colors.primaryFill,
                  },
                ]}
              >
                <Icon
                  name="crop-landscape"
                  color={orientation === "landscape" ? "#fff" : colors.muted}
                  size={18}
                />
                <Text
                  style={[
                    styles.segmentText,
                    {
                      color:
                        orientation === "landscape" ? "#fff" : colors.muted,
                    },
                  ]}
                >
                  {t.landscape}
                </Text>
              </Pressable>
            </View>
            <SettingLabel
              title={t.colorMode}
              value={colorMode === "color" ? t.color : t.bw}
              colors={colors}
            />
            <View
              style={[styles.segmented, { backgroundColor: colors.background }]}
            >
              <Pressable
                onPress={() => setColorMode("color")}
                style={[
                  styles.segment,
                  colorMode === "color" && { backgroundColor: colors.primaryFill },
                ]}
              >
                <Icon
                  name="palette"
                  color={colorMode === "color" ? "#fff" : colors.muted}
                  size={18}
                />
                <Text
                  style={[
                    styles.segmentText,
                    { color: colorMode === "color" ? "#fff" : colors.muted },
                  ]}
                >
                  {t.color}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setColorMode("bw")}
                style={[
                  styles.segment,
                  colorMode === "bw" && { backgroundColor: colors.primaryFill },
                ]}
              >
                <Icon
                  name="tonality"
                  color={colorMode === "bw" ? "#fff" : colors.muted}
                  size={18}
                />
                <Text
                  style={[
                    styles.segmentText,
                    { color: colorMode === "bw" ? "#fff" : colors.muted },
                  ]}
                >
                  {t.bw}
                </Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => setDuplex((value) => !value)}
              style={[
                styles.duplexToggle,
                {
                  borderColor: duplex ? colors.primary : colors.border,
                  backgroundColor: duplex
                    ? colors.primary + "14"
                    : colors.background,
                  flexDirection: isArabic ? "row-reverse" : "row",
                },
              ]}
            >
              <Icon
                name="flip"
                color={duplex ? colors.primary : colors.muted}
                size={18}
              />
              <Text
                style={[
                  styles.segmentText,
                  { color: duplex ? colors.primary : colors.muted },
                ]}
              >
                {duplex ? t.duplex : t.oneSided}
              </Text>
            </Pressable>
            {duplex && (
              <View style={styles.duplexEdgeBlock}>
                <Text style={[styles.smallLabel, { color: colors.muted }]}>
                  {t.duplexEdge}
                </Text>
                <View
                  style={[
                    styles.segmented,
                    { backgroundColor: colors.background, marginTop: 5 },
                  ]}
                >
                  <Pressable
                    onPress={() => setDuplexEdge("long")}
                    style={[
                      styles.segment,
                      duplexEdge === "long" && {
                        backgroundColor: colors.primaryFill,
                      },
                    ]}
                  >
                    <Icon
                      name="flip-to-front"
                      color={duplexEdge === "long" ? "#fff" : colors.muted}
                      size={17}
                    />
                    <Text
                      style={[
                        styles.segmentText,
                        {
                          color: duplexEdge === "long" ? "#fff" : colors.muted,
                        },
                      ]}
                    >
                      {t.longEdge}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setDuplexEdge("short")}
                    style={[
                      styles.segment,
                      duplexEdge === "short" && {
                        backgroundColor: colors.primaryFill,
                      },
                    ]}
                  >
                    <Icon
                      name="flip-to-back"
                      color={duplexEdge === "short" ? "#fff" : colors.muted}
                      size={17}
                    />
                    <Text
                      style={[
                        styles.segmentText,
                        {
                          color: duplexEdge === "short" ? "#fff" : colors.muted,
                        },
                      ]}
                    >
                      {t.shortEdge}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
            <View
              style={[
                styles.printFooter,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View style={styles.copiesBlock}>
                <Text style={[styles.smallLabel, { color: colors.muted }]}>
                  {t.copies}
                </Text>
                <TextInput
                  value={copies}
                  onChangeText={setCopies}
                  keyboardType="number-pad"
                  style={[
                    styles.copiesInput,
                    {
                      color: colors.foreground,
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                />
              </View>
              <Pressable
                onPress={() => startTool("print")}
                style={({ pressed }) => [
                  styles.printButton,
                  { backgroundColor: colors.primaryFill },
                  pressed && styles.pressed,
                ]}
              >
                <Icon name="print" color="#fff" size={19} />
                <Text style={styles.printButtonText}>{t.openPrint}</Text>
              </Pressable>
            </View>
          </View>

          <View
            style={[
              styles.profileCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.profileHeader,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View
                style={[
                  styles.phaseIcon,
                  { backgroundColor: colors.primary + "18" },
                ]}
              >
                <Icon name="bookmark" color={colors.primary} size={20} />
              </View>
              <View style={styles.phaseTitleBlock}>
                <Text
                  style={[styles.sectionTitle, { color: colors.foreground }]}
                >
                  {t.profiles}
                </Text>
                <Text style={[styles.phaseHint, { color: colors.muted }]}>
                  {t.profilesHint}
                </Text>
              </View>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingTop: 10 }}
            >
              {printProfiles.map((profile) => (
                <Pressable
                  key={profile.id}
                  onPress={() => applyProfile(profile.id)}
                  style={[
                    styles.profilePill,
                    {
                      backgroundColor:
                        selectedProfile === profile.id
                          ? colors.primaryFill
                          : colors.background,
                      borderColor:
                        selectedProfile === profile.id
                          ? colors.primary
                          : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.profilePillText,
                      {
                        color:
                          selectedProfile === profile.id
                            ? "#fff"
                            : colors.foreground,
                      },
                    ]}
                  >
                    {isArabic ? profile.ar : profile.en}
                  </Text>
                  <Text
                    style={[
                      styles.profilePillHint,
                      {
                        color:
                          selectedProfile === profile.id
                            ? "#FFFFFFD9"
                            : colors.muted,
                      },
                    ]}
                  >
                    {profile.duplex
                      ? t.duplex
                      : profile.colorMode === "color"
                        ? t.color
                        : t.bw}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <View
            style={[
              styles.smartCard,
              {
                backgroundColor: colors.surfaceRaised,
                borderColor: colors.primary + "38",
              },
            ]}
          >
            <View
              style={[
                styles.sectionHeader,
                {
                  flexDirection: isArabic ? "row-reverse" : "row",
                  marginBottom: 4,
                },
              ]}
            >
              <View
                style={[
                  styles.aiTitle,
                  { flexDirection: isArabic ? "row-reverse" : "row" },
                ]}
              >
                <View
                  style={[styles.aiIcon, { backgroundColor: colors.primaryFill }]}
                >
                  <Icon name="auto-awesome" color="#fff" size={19} />
                </View>
                <View>
                  <Text
                    style={[styles.sectionTitle, { color: colors.foreground }]}
                  >
                    {t.smart}
                  </Text>
                  <Text style={[styles.aiHint, { color: colors.muted }]}>
                    {t.smartHint}
                  </Text>
                </View>
              </View>
              <Switch
                value={aiEnabled}
                onValueChange={setAiEnabled}
                trackColor={{
                  false: colors.border,
                  true: colors.primary + "66",
                }}
                thumbColor={aiEnabled ? colors.primary : colors.muted}
              />
            </View>
            {aiEnabled ? (
              <View
                style={[
                  styles.aiBody,
                  { flexDirection: isArabic ? "row-reverse" : "row" },
                ]}
              >
                <TextInput
                  value={command}
                  onChangeText={setCommand}
                  placeholder={t.placeholder}
                  placeholderTextColor={colors.muted}
                  multiline
                  style={[
                    styles.commandInput,
                    {
                      color: colors.foreground,
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      textAlign: isArabic ? "right" : "left",
                    },
                  ]}
                />
                <Pressable
                  onPress={() => Alert.alert(t.smart, command || t.noInternet)}
                  style={({ pressed }) => [
                    styles.executeButton,
                    { backgroundColor: colors.primaryFill },
                    pressed && styles.pressed,
                  ]}
                >
                  <Icon name="play-arrow" color="#fff" size={20} />
                  <Text style={styles.executeText}>{t.execute}</Text>
                </Pressable>
              </View>
            ) : (
              <Text
                style={[
                  styles.aiOffText,
                  {
                    color: colors.muted,
                    textAlign: isArabic ? "right" : "left",
                  },
                ]}
              >
                {t.smartAction} · {t.noInternet}
              </Text>
            )}
          </View>

          <View
            style={[
              styles.roadmapCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.roadmapHeader,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View
                style={[
                  styles.roadmapIcon,
                  { backgroundColor: colors.primary + "18" },
                ]}
              >
                <Icon name="alt-route" color={colors.primary} size={21} />
              </View>
              <View style={styles.roadmapTitleBlock}>
                <Text
                  style={[styles.sectionTitle, { color: colors.foreground }]}
                >
                  {t.roadmap}
                </Text>
                <Text style={[styles.roadmapHint, { color: colors.muted }]}>
                  {t.roadmapHint}
                </Text>
              </View>
            </View>
            {[
              {
                title: t.stage1,
                hint: t.stage1Hint,
                icon: "folder-special" as const,
                done: true,
              },
              {
                title: t.stage2,
                hint: t.stage2Hint,
                icon: "print" as const,
                done: false,
              },
              {
                title: t.stage3,
                hint: t.stage3Hint,
                icon: "security" as const,
                done: false,
              },
              {
                title: t.stage4,
                hint: t.stage4Hint,
                icon: "auto-awesome" as const,
                done: false,
              },
            ].map((stage, index) => (
              <View
                key={stage.title}
                style={[
                  styles.roadmapRow,
                  {
                    flexDirection: isArabic ? "row-reverse" : "row",
                    borderTopColor: colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.roadmapStep,
                    {
                      backgroundColor: stage.done
                        ? colors.success + "18"
                        : colors.background,
                      borderColor: stage.done ? colors.success : colors.border,
                    },
                  ]}
                >
                  <Icon
                    name={stage.icon}
                    color={stage.done ? colors.success : colors.muted}
                    size={17}
                  />
                </View>
                <View style={styles.roadmapCopy}>
                  <Text
                    style={[styles.roadmapStage, { color: colors.foreground }]}
                  >
                    {stage.title}
                  </Text>
                  <Text
                    style={[styles.roadmapStageHint, { color: colors.muted }]}
                  >
                    {stage.hint}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.roadmapStatus,
                    { color: stage.done ? colors.success : colors.muted },
                  ]}
                >
                  {stage.done
                    ? isArabic
                      ? "جاهز"
                      : "Ready"
                    : isArabic
                      ? "قادم"
                      : "Next"}
                </Text>
              </View>
            ))}
          </View>

          <View
            style={[
              styles.phaseCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.phaseHeader,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View
                style={[
                  styles.phaseIcon,
                  { backgroundColor: colors.primary + "18" },
                ]}
              >
                <Icon name="devices" color={colors.primary} size={21} />
              </View>
              <View style={styles.phaseTitleBlock}>
                <Text
                  style={[styles.sectionTitle, { color: colors.foreground }]}
                >
                  {t.phase2}
                </Text>
                <Text style={[styles.phaseHint, { color: colors.muted }]}>
                  {t.phase2Hint}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.deviceRow,
                {
                  flexDirection: isArabic ? "row-reverse" : "row",
                  borderTopColor: colors.border,
                },
              ]}
            >
              <Icon name="print" color={colors.primary} size={19} />
              <View style={styles.deviceCopy}>
                <Text style={[styles.deviceName, { color: colors.foreground }]}>
                  {t.printerName}
                </Text>
                <Text
                  style={[
                    styles.deviceState,
                    {
                      color:
                        deviceMessage === "connected"
                          ? colors.success
                          : deviceMessage === "not-found"
                            ? colors.error
                            : colors.muted,
                    },
                  ]}
                >
                  {deviceMessage === "connected"
                    ? t.connected
                    : deviceChecked
                      ? t.connectionFailed
                      : t.notChecked}
                </Text>
              </View>
              <View
                style={[
                  styles.stateDot,
                  {
                    backgroundColor:
                      deviceMessage === "connected"
                        ? colors.success
                        : deviceMessage === "not-found"
                          ? colors.error
                          : colors.warning,
                  },
                ]}
              />
            </View>
            <View
              style={[
                styles.deviceRow,
                {
                  flexDirection: isArabic ? "row-reverse" : "row",
                  borderTopColor: colors.border,
                },
              ]}
            >
              <Icon name="document-scanner" color={colors.primary} size={19} />
              <View style={styles.deviceCopy}>
                <Text style={[styles.deviceName, { color: colors.foreground }]}>
                  {t.scan}
                </Text>
                <Text
                  style={[
                    styles.deviceState,
                    {
                      color:
                        deviceMessage === "connected"
                          ? colors.success
                          : deviceMessage === "not-found"
                            ? colors.error
                            : colors.muted,
                    },
                  ]}
                >
                  {deviceMessage === "connected"
                    ? t.connected
                    : deviceChecked
                      ? t.connectionFailed
                      : t.notChecked}
                </Text>
              </View>
              <View
                style={[
                  styles.stateDot,
                  {
                    backgroundColor:
                      deviceMessage === "connected"
                        ? colors.success
                        : deviceMessage === "not-found"
                          ? colors.error
                          : colors.warning,
                  },
                ]}
              />
            </View>
            <Text
              style={[styles.scannerSectionTitle, { color: colors.foreground }]}
            >
              {t.scannerSettings}
            </Text>
            <NetworkDeviceSelector
              devices={networkDevices}
              mode="scan"
              selectedPrintAddress={selectedPrintDevice?.address ?? null}
              selectedScanKey={scanTargetKey(selectedScanTarget)}
              discovering={wsdDiscovering}
              searched={wsdHasSearched}
              error={wsdDiscoveryError}
              colors={colors}
              isArabic={isArabic}
              onDiscover={() => { void searchNetworkDevices(); }}
              onSelectPrint={selectPrintDevice}
              onSelectScan={selectScanDevice}
            />
            <View
              style={[
                styles.scannerOptionRow,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <Text style={[styles.scannerLabel, { color: colors.muted }]}>
                {t.dpi}
              </Text>
              <View
                style={[
                  styles.scannerPills,
                  { flexDirection: isArabic ? "row-reverse" : "row" },
                ]}
              >
                {["200", "300", "600"].map((value) => (
                  <Pressable
                    key={value}
                    onPress={() => setScannerDpi(value)}
                    style={[
                      styles.scannerPill,
                      {
                        backgroundColor:
                          scannerDpi === value
                            ? colors.primaryFill
                            : colors.background,
                        borderColor:
                          scannerDpi === value ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.scannerPillText,
                        {
                          color:
                            scannerDpi === value ? "#fff" : colors.foreground,
                        },
                      ]}
                    >
                      {value}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <View
              style={[
                styles.scannerOptionRow,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <Text style={[styles.scannerLabel, { color: colors.muted }]}>
                {t.colorMode}
              </Text>
              <View
                style={[
                  styles.scannerPills,
                  { flexDirection: isArabic ? "row-reverse" : "row" },
                ]}
              >
                {[
                  ["color", t.scanColor],
                  ["bw", t.scanBw],
                ].map(([value, label]) => (
                  <Pressable
                    key={value}
                    onPress={() => setScannerColor(value as "color" | "bw")}
                    style={[
                      styles.scannerPill,
                      {
                        backgroundColor:
                          scannerColor === value
                            ? colors.primaryFill
                            : colors.background,
                        borderColor:
                          scannerColor === value
                            ? colors.primary
                            : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.scannerPillText,
                        {
                          color:
                            scannerColor === value ? "#fff" : colors.foreground,
                        },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <Pressable
              onPress={() => setScannerAdf((value) => !value)}
              style={[
                styles.scannerAdf,
                {
                  borderColor: scannerAdf ? colors.primary : colors.border,
                  backgroundColor: scannerAdf
                    ? colors.primary + "14"
                    : colors.background,
                  flexDirection: isArabic ? "row-reverse" : "row",
                },
              ]}
            >
              <Icon
                name="layers"
                color={scannerAdf ? colors.primary : colors.muted}
                size={17}
              />
              <Text
                style={[
                  styles.scannerLabel,
                  { color: scannerAdf ? colors.primary : colors.muted },
                ]}
              >
                {t.adf}
              </Text>
            </Pressable>
            <View
              style={[
                styles.taskHeader,
                {
                  flexDirection: isArabic ? "row-reverse" : "row",
                  borderTopColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.taskTitle, { color: colors.foreground }]}>
                {t.taskManager}
              </Text>
              <Text style={[styles.taskCount, { color: colors.muted }]}>
                {tasks.length}
              </Text>
            </View>
            {tasks.length ? (
              tasks.map((task) => (
                <Text
                  key={task}
                  style={[styles.taskItem, { color: colors.muted }]}
                >
                  {task}
                </Text>
              ))
            ) : (
              <Text style={[styles.taskEmpty, { color: colors.muted }]}>
                {t.noTasks}
              </Text>
            )}
            {tasks.length > 0 && (
              <Pressable
                onPress={cancelAllTasks}
                style={({ pressed }) => [
                  styles.cancelTasksButton,
                  { borderColor: colors.error },
                  pressed && styles.pressed,
                ]}
              >
                <Icon name="cancel" color={colors.error} size={17} />
                <Text
                  style={[styles.outlineActionText, { color: colors.error }]}
                >
                  {t.cancelAll}
                </Text>
              </Pressable>
            )}
          </View>

          <View
            style={[
              styles.phaseCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.phaseHeader,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View
                style={[
                  styles.phaseIcon,
                  { backgroundColor: colors.success + "18" },
                ]}
              >
                <Icon name="shield" color={colors.success} size={21} />
              </View>
              <View style={styles.phaseTitleBlock}>
                <Text
                  style={[styles.sectionTitle, { color: colors.foreground }]}
                >
                  {t.phase3}
                </Text>
                <Text style={[styles.phaseHint, { color: colors.muted }]}>
                  {t.phase3Hint}
                </Text>
              </View>
            </View>
            <PrivacyRow
              icon="backup"
              title={t.backup}
              hint={t.backupHint}
              colors={colors}
              onPress={createLocalBackup}
            />
            <PrivacyRow
              icon="restore"
              title={t.restoreBackup}
              hint={t.restoreHint}
              colors={colors}
              onPress={restoreLocalBackup}
            />
            <PrivacyRow
              icon="lock-outline"
              title={t.passwords}
              hint={t.passwordsHint}
              colors={colors}
              onPress={() => showError(t.errorTitle, t.passwordsHint)}
            />
            <PrivacyRow
              icon="history"
              title={t.history}
              hint={t.historyHint}
              colors={colors}
              onPress={() =>
                Alert.alert(
                  t.history,
                  tasks.length ? tasks.join("\n") : t.noTasks,
                )
              }
            />
          </View>

          <View
            style={[
              styles.resultsCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.profileHeader,
                { flexDirection: isArabic ? "row-reverse" : "row" },
              ]}
            >
              <View
                style={[
                  styles.phaseIcon,
                  { backgroundColor: colors.success + "18" },
                ]}
              >
                <Icon name="folder-special" color={colors.success} size={20} />
              </View>
              <View style={styles.phaseTitleBlock}>
                <Text
                  style={[styles.sectionTitle, { color: colors.foreground }]}
                >
                  {t.results}
                </Text>
                <Text style={[styles.phaseHint, { color: colors.muted }]}>
                  {t.resultsHint}
                </Text>
              </View>
            </View>
            {tasks.length ? (
              tasks.map((task) => (
                <View
                  key={task}
                  style={[styles.resultRow, { borderTopColor: colors.border }]}
                >
                  <Icon name="description" color={colors.success} size={17} />
                  <Text
                    style={[styles.resultText, { color: colors.foreground }]}
                  >
                    {task}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={[styles.phaseHint, { color: colors.muted }]}>
                {t.noResults}
              </Text>
            )}
          </View>

          {selectedFiles.length > 0 && (
            <View
              style={[
                styles.selectedNotice,
                {
                  backgroundColor: colors.success + "12",
                  borderColor: colors.success + "35",
                },
              ]}
            >
              <Icon name="attach-file" color={colors.success} size={18} />
              <Text
                style={[styles.selectedNoticeText, { color: colors.success }]}
              >
                {selectedFiles.length} {t.selected}: {selectedFiles.join("، ")}
              </Text>
            </View>
          )}
        </View>

        {workspace !== "home" && (
          <View style={styles.workspaceShell}>
            <WorkspaceHeader
              title={
                workspace === "pdf"
                  ? t.workspacePdf
                  : workspace === "print"
                    ? t.workspacePrint
                    : workspace === "scan"
                      ? t.workspaceScan
                      : workspace === "id"
                        ? t.workspaceId
                        : workspace === "results"
                          ? t.workspaceResults
                          : t.workspaceAi
              }
              hint={
                workspace === "pdf"
                  ? t.workspacePdfHint
                  : workspace === "print"
                    ? t.workspacePrintHint
                    : workspace === "scan"
                      ? t.workspaceScanHint
                      : workspace === "id"
                        ? t.workspaceIdHint
                        : workspace === "results"
                          ? t.workspaceResultsHint
                          : t.workspaceAiHint
              }
              backLabel={t.backHome}
              isArabic={isArabic}
              onBack={() => setWorkspace("home")}
            />

            <Text
              style={[
                styles.workspaceSectionLabel,
                { color: colors.foreground },
              ]}
            >
              {t.workspaceActions}
            </Text>
            {workspace === "pdf" && (
              <View style={styles.workspaceGrid}>
                <WorkspaceTile
                  icon="merge-type"
                  title={t.merge}
                  hint={t.mergeHint}
                  color={colors.primary}
                  onPress={() => startTool("merge")}
                  colors={colors}
                />
                <WorkspaceTile
                  icon="photo-library"
                  title={t.images}
                  hint={t.imagesHint}
                  color={colors.accent}
                  onPress={() => startTool("images")}
                  colors={colors}
                />
                <WorkspaceTile
                  icon="photo-filter"
                  title={t.extract}
                  hint={t.extractHint}
                  color={colors.warning}
                  onPress={() => startTool("extract")}
                  colors={colors}
                />
                <WorkspaceTile
                  icon="format-list-numbered"
                  title={t.numbering}
                  hint={t.numberingHint}
                  color={colors.accentBright}
                  onPress={() => startTool("numbering")}
                  colors={colors}
                />
                <WorkspaceTile
                  icon="view-list"
                  title={t.pageEditor}
                  hint={t.pageEditorHint}
                  color={colors.primary}
                  onPress={() => startTool("pages")}
                  colors={colors}
                />
                <WorkspaceTile
                  icon="compress"
                  title={isArabic ? "ضغط PDF" : "Compress PDF"}
                  hint={isArabic ? "تصغير حجم الملف" : "Make the file smaller"}
                  color={colors.warning}
                  onPress={() => setMediaTool("compress")}
                  colors={colors}
                />
                <WorkspaceTile
                  icon="transform"
                  title={isArabic ? "تحويل الصور" : "Convert images"}
                  hint={isArabic ? "PNG و JPG وتصغير الأبعاد" : "PNG, JPG and resizing"}
                  color={colors.accent}
                  onPress={() => setMediaTool("convert")}
                  colors={colors}
                />
                <WorkspaceTile
                  icon="description"
                  title={isArabic ? "PDF إلى Word" : "PDF to Word"}
                  hint={isArabic ? "ملف docx بنفس الشكل" : "A .docx that looks the same"}
                  color={colors.primary}
                  onPress={() => setMediaTool("toword")}
                  colors={colors}
                />
                <WorkspaceTile
                  icon="slideshow"
                  title={isArabic ? "PDF إلى PowerPoint" : "PDF to PowerPoint"}
                  hint={isArabic ? "شريحة لكل صفحة" : "One slide per page"}
                  color={colors.accent}
                  onPress={() => setMediaTool("topptx")}
                  colors={colors}
                />
              </View>
            )}
            {workspace === "pdf" && (
              <View
                style={[
                  styles.advancedCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={[styles.advancedTitle, { color: colors.foreground }]}
                >
                  {t.advanced}
                </Text>
                <Text style={[styles.settingLabel, { color: colors.muted }]}>
                  {t.imageFit}
                </Text>
                <SettingPills
                  values={[
                    { value: "contain", label: t.contain },
                    { value: "fill", label: t.fill },
                  ]}
                  selected={imageFit}
                  colors={colors}
                  onSelect={(value) => setImageFit(value as typeof imageFit)}
                />
                <Text style={[styles.settingLabel, { color: colors.muted }]}>
                  {t.extractFormat}
                </Text>
                <SettingPills
                  values={[
                    { value: "jpg", label: "JPG" },
                    { value: "png", label: "PNG" },
                  ]}
                  selected={extractFormat}
                  colors={colors}
                  onSelect={(value) =>
                    setExtractFormat(value as typeof extractFormat)
                  }
                />
              </View>
            )}
            {workspace === "pdf" && numberingFile && (
              <View
                style={[
                  styles.workspacePreviewCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.workspacePreviewTitle,
                    { color: colors.foreground },
                  ]}
                >
                  {t.numberingSettings}
                </Text>
                <Text style={[styles.workspaceHint, { color: colors.muted }]}>
                  {numberingFile.name} · {numberingFile.pages}{" "}
                  {isArabic ? "صفحة" : "pages"}
                </Text>
                <TextInput
                  value={numberFormat}
                  onChangeText={setNumberFormat}
                  style={[
                    styles.workspaceInput,
                    {
                      color: colors.foreground,
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                />
                <View style={styles.workspaceSegmentRow}>
                  {(["left", "center", "right"] as NumberPosition[]).map(
                    (value) => (
                      <Pressable
                        key={value}
                        onPress={() => setNumberPosition(value)}
                        style={[
                          styles.workspaceSegment,
                          {
                            backgroundColor:
                              numberPosition === value
                                ? colors.primaryFill
                                : colors.background,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color:
                              numberPosition === value
                                ? "#fff"
                                : colors.foreground,
                            fontSize: FONT_SIZE.secondary,
                            fontWeight: "800",
                          }}
                        >
                          {value === "left"
                            ? t.numberLeft
                            : value === "center"
                              ? t.numberCenter
                              : t.numberRight}
                        </Text>
                      </Pressable>
                    ),
                  )}
                </View>
                <View
                  style={[
                    styles.advancedCard,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[styles.advancedTitle, { color: colors.foreground }]}
                  >
                    {t.advanced}
                  </Text>
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.orientation}
                  </Text>
                  <SettingPills
                    values={[
                      { value: "top", label: t.numberTop },
                      { value: "middle", label: t.numberMiddle },
                      { value: "bottom", label: t.numberBottom },
                    ]}
                    selected={numberVertical}
                    colors={colors}
                    onSelect={(value) =>
                      setNumberVertical(value as NumberVertical)
                    }
                  />
                  <View style={styles.settingsInputRow}>
                    <TextInput
                      value={numberMargin}
                      onChangeText={setNumberMargin}
                      keyboardType="decimal-pad"
                      placeholder={t.numberMargin}
                      placeholderTextColor={colors.muted}
                      style={[
                        styles.workspaceInput,
                        styles.settingsInputHalf,
                        {
                          color: colors.foreground,
                          borderColor: colors.border,
                        },
                      ]}
                    />
                    <TextInput
                      value={numberSize}
                      onChangeText={setNumberSize}
                      keyboardType="decimal-pad"
                      placeholder={t.numberSize}
                      placeholderTextColor={colors.muted}
                      style={[
                        styles.workspaceInput,
                        styles.settingsInputHalf,
                        {
                          color: colors.foreground,
                          borderColor: colors.border,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.settingsInputRow}>
                    <TextInput
                      value={numberFrom}
                      onChangeText={setNumberFrom}
                      keyboardType="number-pad"
                      placeholder={t.numberFrom}
                      placeholderTextColor={colors.muted}
                      style={[
                        styles.workspaceInput,
                        styles.settingsInputHalf,
                        {
                          color: colors.foreground,
                          borderColor: colors.border,
                        },
                      ]}
                    />
                    <TextInput
                      value={numberTo}
                      onChangeText={setNumberTo}
                      keyboardType="number-pad"
                      placeholder={t.numberTo}
                      placeholderTextColor={colors.muted}
                      style={[
                        styles.workspaceInput,
                        styles.settingsInputHalf,
                        {
                          color: colors.foreground,
                          borderColor: colors.border,
                        },
                      ]}
                    />
                  </View>
                  <TextInput
                    value={numberStart}
                    onChangeText={setNumberStart}
                    keyboardType="number-pad"
                    placeholder={t.numberStart}
                    placeholderTextColor={colors.muted}
                    style={[
                      styles.workspaceInput,
                      { color: colors.foreground, borderColor: colors.border },
                    ]}
                  />
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.numberWhich}
                  </Text>
                  <SettingPills
                    values={[
                      { value: "all", label: t.numberAll },
                      { value: "odd", label: t.numberOdd },
                      { value: "even", label: t.numberEven },
                    ]}
                    selected={numberWhich}
                    colors={colors}
                    onSelect={(value) => setNumberWhich(value as NumberWhich)}
                  />
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.numberNumerals}
                  </Text>
                  <SettingPills
                    values={[
                      { value: "latin", label: "123" },
                      { value: "indic", label: "١٢٣" },
                      { value: "roman-u", label: "I II" },
                      { value: "roman-l", label: "i ii" },
                    ]}
                    selected={numberNumerals}
                    colors={colors}
                    onSelect={(value) =>
                      setNumberNumerals(value as NumberNumerals)
                    }
                  />
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.numberFont}
                  </Text>
                  <SettingPills
                    values={[
                      { value: "helvetica", label: "Helvetica" },
                      { value: "times", label: "Times" },
                      { value: "courier", label: "Courier" },
                    ]}
                    selected={numberFont}
                    colors={colors}
                    onSelect={(value) => setNumberFont(value as NumberFont)}
                  />
                  <Pressable
                    onPress={() => setNumberBold((value) => !value)}
                    style={[
                      styles.settingToggle,
                      { borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={{
                        color: numberBold ? colors.primary : colors.muted,
                        fontWeight: "800",
                        fontSize: FONT_SIZE.secondary,
                      }}
                    >
                      {t.numberBold}: {numberBold ? "ON" : "OFF"}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setNumberMirror((value) => !value)}
                    style={[
                      styles.settingToggle,
                      { borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={{
                        color: numberMirror ? colors.primary : colors.muted,
                        fontWeight: "800",
                        fontSize: FONT_SIZE.secondary,
                      }}
                    >
                      {t.numberMirror}: {numberMirror ? "ON" : "OFF"}
                    </Text>
                  </Pressable>
                </View>
                <Pressable
                  onPress={numberPdf}
                  style={[
                    styles.workspacePrimary,
                    { backgroundColor: colors.primaryFill },
                  ]}
                >
                  <Icon name="format-list-numbered" color="#fff" size={18} />
                  <Text style={styles.printButtonText}>{t.runNumbering}</Text>
                </Pressable>
              </View>
            )}
            {workspace === "print" && (
              <View style={styles.workspacePanel}>
                <WorkspaceTile
                  icon="folder-open"
                  title={t.chooseFile}
                  hint={t.printHint}
                  color={colors.primary}
                  onPress={() => startTool("print")}
                  colors={colors}
                />
                <NetworkDeviceSelector
                  devices={networkDevices}
                  mode="print"
                  selectedPrintAddress={selectedPrintDevice?.address ?? null}
                  selectedScanKey={scanTargetKey(selectedScanTarget)}
                  discovering={wsdDiscovering}
                  searched={wsdHasSearched}
                  error={null}
                  colors={colors}
                  isArabic={isArabic}
                  onDiscover={() => { void searchNetworkDevices(); }}
                  onSelectPrint={selectPrintDevice}
                  onSelectScan={selectScanDevice}
                />
                <Text
                  style={[
                    styles.workspacePreviewTitle,
                    { color: colors.foreground },
                  ]}
                >
                  {t.paper}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 7 }}
                >
                  {paperOptions.map((option) => (
                    <Pressable
                      key={option.id}
                      onPress={() => setSelectedPaper(option.id)}
                      style={[
                        styles.workspaceSegment,
                        {
                          backgroundColor:
                            selectedPaper === option.id
                              ? colors.primaryFill
                              : colors.surface,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            selectedPaper === option.id
                              ? "#fff"
                              : colors.foreground,
                          fontSize: FONT_SIZE.secondary,
                          fontWeight: "800",
                        }}
                      >
                        {isArabic ? option.ar : option.en}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <View style={styles.workspaceSegmentRow}>
                  {["70 g/m²", "80 g/m²", "120 g/m²", "200 g/m²"].map(
                    (value) => (
                      <Pressable
                        key={value}
                        onPress={() => setSelectedWeight(value)}
                        style={[
                          styles.workspaceSegment,
                          {
                            backgroundColor:
                              selectedWeight === value
                                ? colors.primaryFill
                                : colors.surface,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color:
                              selectedWeight === value
                                ? "#fff"
                                : colors.foreground,
                            fontSize: FONT_SIZE.secondary,
                            fontWeight: "800",
                          }}
                        >
                          {value}
                        </Text>
                      </Pressable>
                    ),
                  )}
                </View>
                <View style={styles.workspaceSegmentRow}>
                  {(["portrait", "landscape"] as const).map((value) => (
                    <Pressable
                      key={value}
                      onPress={() => setOrientation(value)}
                      style={[
                        styles.workspaceSegment,
                        {
                          backgroundColor:
                            orientation === value
                              ? colors.primaryFill
                              : colors.surface,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            orientation === value ? "#fff" : colors.foreground,
                          fontSize: FONT_SIZE.secondary,
                          fontWeight: "800",
                        }}
                      >
                        {value === "portrait" ? t.portrait : t.landscape}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable
                  onPress={() => setDuplex((value) => !value)}
                  style={[
                    styles.workspaceSegment,
                    {
                      backgroundColor: duplex ? colors.primaryFill : colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: duplex ? "#fff" : colors.foreground,
                      fontSize: FONT_SIZE.secondary,
                      fontWeight: "800",
                      textAlign: "center",
                    }}
                  >
                    {duplex ? t.duplex : t.oneSided}
                  </Text>
                </Pressable>
                <View
                  style={[
                    styles.advancedCard,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[styles.advancedTitle, { color: colors.foreground }]}
                  >
                    {t.advanced}
                  </Text>
                  <TextInput
                    value={copies}
                    onChangeText={setCopies}
                    keyboardType="number-pad"
                    placeholder={t.copies}
                    placeholderTextColor={colors.muted}
                    style={[
                      styles.workspaceInput,
                      { color: colors.foreground, borderColor: colors.border },
                    ]}
                  />
                  <TextInput
                    value={printPages}
                    onChangeText={setPrintPages}
                    placeholder={`${t.pageRange} — 1-3,5`}
                    placeholderTextColor={colors.muted}
                    style={[
                      styles.workspaceInput,
                      { color: colors.foreground, borderColor: colors.border },
                    ]}
                  />
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.colorMode}
                  </Text>
                  <SettingPills
                    values={[
                      { value: "color", label: t.color },
                      { value: "bw", label: t.bw },
                    ]}
                    selected={colorMode}
                    colors={colors}
                    onSelect={(value) => setColorMode(value as "color" | "bw")}
                  />
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.scale}
                  </Text>
                  <SettingPills
                    values={[
                      { value: "fit", label: t.fitPage },
                      { value: "actual", label: t.actualSize },
                      { value: "fill", label: t.fillPage },
                    ]}
                    selected={printScale}
                    colors={colors}
                    onSelect={(value) =>
                      setPrintScale(value as typeof printScale)
                    }
                  />
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.duplexEdge}
                  </Text>
                  <SettingPills
                    values={[
                      { value: "long", label: t.longEdge },
                      { value: "short", label: t.shortEdge },
                    ]}
                    selected={duplexEdge}
                    colors={colors}
                    onSelect={(value) =>
                      setDuplexEdge(value as "long" | "short")
                    }
                  />
                  <TextInput
                    value={printMargins}
                    onChangeText={setPrintMargins}
                    keyboardType="decimal-pad"
                    placeholder={t.margins}
                    placeholderTextColor={colors.muted}
                    style={[
                      styles.workspaceInput,
                      { color: colors.foreground, borderColor: colors.border },
                    ]}
                  />
                  <Pressable
                    onPress={() => setPrintCollate((value) => !value)}
                    style={[
                      styles.settingToggle,
                      { borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={{
                        color: printCollate ? colors.primary : colors.muted,
                        fontWeight: "800",
                        fontSize: FONT_SIZE.secondary,
                      }}
                    >
                      {t.collate}: {printCollate ? "ON" : "OFF"}
                    </Text>
                  </Pressable>
                </View>
                <View
                  style={[
                    styles.workspacePreviewCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Icon name="visibility" color={colors.primary} size={24} />
                  <Text
                    style={[
                      styles.workspacePreviewTitle,
                      { color: colors.foreground },
                    ]}
                  >
                    {t.previewPrint}
                  </Text>
                  <Text style={[styles.workspaceHint, { color: colors.muted }]}>
                    {paper.ar} · {selectedWeight} ·{" "}
                    {colorMode === "color" ? t.color : t.bw} ·{" "}
                    {duplex ? t.duplex : t.oneSided}
                  </Text>
                  <Pressable
                    onPress={() => startTool("print")}
                    style={[
                      styles.workspacePrimary,
                      { backgroundColor: colors.primaryFill },
                    ]}
                  >
                    <Text style={styles.printButtonText}>{t.previewPrint}</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {workspace === "scan" && (
              <View style={styles.workspacePanel}>
                <NetworkDeviceSelector
                  devices={networkDevices}
                  mode="scan"
                  selectedPrintAddress={selectedPrintDevice?.address ?? null}
                  selectedScanKey={scanTargetKey(selectedScanTarget)}
                  discovering={wsdDiscovering}
                  searched={wsdHasSearched}
                  error={wsdDiscoveryError}
                  colors={colors}
                  isArabic={isArabic}
                  onDiscover={() => { void searchNetworkDevices(); }}
                  onSelectPrint={selectPrintDevice}
                  onSelectScan={selectScanDevice}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={discovering}
                  onPress={() => { void runFullDiagnosis(); }}
                  style={[
                    styles.workspacePrimary,
                    { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, opacity: discovering ? 0.6 : 1 },
                  ]}
                >
                  <Icon name="search" color={colors.foreground} size={18} />
                  <Text style={[styles.printButtonText, { color: colors.foreground }]}>
                    {t.diagnosisTitle}
                  </Text>
                </Pressable>
                {diagnosisReportUri && (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => { void shareDiagnosisReport(); }}
                      style={[styles.workspacePrimary, { backgroundColor: colors.surface, borderColor: colors.success, borderWidth: 1 }]}
                    >
                      <Icon name="share" color={colors.success} size={18} />
                      <Text style={[styles.printButtonText, { color: colors.success }]}>
                        {t.diagnosisReportShare}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => { void copyDiagnosisReport(); }}
                      style={[styles.workspacePrimary, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}
                    >
                      <Icon name="content-copy" color={colors.foreground} size={18} />
                      <Text style={[styles.printButtonText, { color: colors.foreground }]}>
                        {t.diagnosisReportCopy}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={clearDiagnosticHistory}
                      style={[styles.workspacePrimary, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}
                    >
                      <Icon name="delete-outline" color={colors.muted} size={18} />
                      <Text style={[styles.printButtonText, { color: colors.muted }]}>
                        {t.diagnosisHistoryClear}
                      </Text>
                    </Pressable>
                  </>
                )}
                <Pressable
                  accessibilityRole="button"
                  disabled={processing}
                  onPress={() => { void importScanImages(); }}
                  style={[
                    styles.workspacePrimary,
                    { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, opacity: processing ? 0.6 : 1 },
                  ]}
                >
                  <Icon name="search" color={colors.foreground} size={18} />
                  <Text style={[styles.printButtonText, { color: colors.foreground }]}>
                    {t.importScans}
                  </Text>
                </Pressable>
                <View
                  style={[
                    styles.advancedCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[styles.advancedTitle, { color: colors.foreground }]}
                  >
                    {t.advanced}
                  </Text>
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.scanSource}
                  </Text>
                  <SettingPills
                    values={[
                      { value: "glass", label: t.glass },
                      { value: "adf", label: t.adf },
                    ]}
                    selected={scannerSource}
                    colors={colors}
                    onSelect={(value) => {
                      const source = value as "glass" | "adf";
                      setScannerSource(source);
                      setScannerAdf(source === "adf");
                    }}
                  />
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.outputFormat}
                  </Text>
                  <SettingPills
                    values={[
                      { value: "pdf", label: "PDF" },
                      { value: "jpg", label: "JPG" },
                      { value: "png", label: "PNG" },
                    ]}
                    selected={scannerFormat}
                    colors={colors}
                    onSelect={(value) =>
                      setScannerFormat(value as typeof scannerFormat)
                    }
                  />
                  <Pressable
                    onPress={() => setScannerDuplex((value) => !value)}
                    style={[
                      styles.settingToggle,
                      { borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={{
                        color: scannerDuplex ? colors.primary : colors.muted,
                        fontWeight: "800",
                        fontSize: FONT_SIZE.secondary,
                      }}
                    >
                      {t.scanDuplex}: {scannerDuplex ? t.enabled : t.disabled}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setScannerDeskew((value) => !value)}
                    style={[
                      styles.settingToggle,
                      { borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={{
                        color: scannerDeskew ? colors.primary : colors.muted,
                        fontWeight: "800",
                        fontSize: FONT_SIZE.secondary,
                      }}
                    >
                      {t.deskew}: {scannerDeskew ? t.enabled : t.disabled}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setScannerBlankPages((value) => !value)}
                    style={[
                      styles.settingToggle,
                      { borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={{
                        color: scannerBlankPages
                          ? colors.primary
                          : colors.muted,
                        fontWeight: "800",
                        fontSize: FONT_SIZE.secondary,
                      }}
                    >
                      {t.removeBlanks}: {scannerBlankPages ? t.enabled : t.disabled}
                    </Text>
                  </Pressable>
                </View>
                <View
                  style={[
                    styles.workspacePreviewCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Icon
                    name="document-scanner"
                    color={colors.success}
                    size={26}
                  />
                  <Text
                    style={[
                      styles.workspacePreviewTitle,
                      { color: colors.foreground },
                    ]}
                  >
                    {t.scannerSettings}
                  </Text>
                  <Text style={[styles.workspaceHint, { color: colors.muted }]}>
                    {t.dpi}: {scannerDpi} ·{" "}
                    {scannerColor === "color" ? t.scanColor : t.scanBw} ·{" "}
                    {t.adf}: {scannerAdf ? t.enabled : t.disabled}
                  </Text>
                </View>
                {scanPages.length > 0 && !scanReviewOpen ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setScanReviewOpen(true)}
                    style={[styles.workspacePrimary, { backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 1 }]}
                  >
                    <Icon name="grid-view" color={colors.primary} size={18} />
                    <Text style={[styles.printButtonText, { color: colors.primary }]}>{t.scanReviewOpen} ({scanPages.length})</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={processing || !selectedScanTarget}
                  onPress={() => { void startScan(); }}
                  style={[styles.workspacePrimary, { backgroundColor: colors.success, opacity: processing || !selectedScanTarget ? 0.6 : 1 }]}
                >
                  <Icon name="document-scanner" color="#fff" size={18} />
                  <Text style={styles.printButtonText}>{t.startScan}</Text>
                </Pressable>
                {scanReport ? (
                  <ScanReportCard
                    report={scanReport}
                    observations={scanReport.input.observations ?? {}}
                    onObservationsChange={(next) => updateScanReport((input) => ({ ...input, observations: next }))}
                    onCopy={() => { void copyScanReport(); }}
                    onShare={() => { void shareScanReport(); }}
                    colors={colors}
                    isArabic={isArabic}
                  />
                ) : null}
                {scanResult ? (
                  <View style={[styles.advancedCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <Text style={[styles.workspacePreviewTitle, { color: colors.success }]}>{scanResult.title}</Text>
                    {scanResult.detail ? <Text style={[styles.workspaceHint, { color: colors.muted }]}>{scanResult.detail}</Text> : null}
                    <TextInput
                      testID="scan-file-name"
                      accessibilityLabel={t.fileNameLabel}
                      value={scanName}
                      onChangeText={setScanName}
                      placeholder={t.fileNameLabel}
                      placeholderTextColor={colors.muted}
                      autoCorrect={false}
                      style={[styles.workspaceInput, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]}
                    />
                    <View style={{ flexDirection: isArabic ? "row-reverse" : "row", gap: 10 }}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => { void saveResultFile(scanResult, scanName); }}
                        style={[styles.workspacePrimary, { flex: 1, backgroundColor: colors.primaryFill }]}
                      >
                        <Icon name="save-alt" color="#fff" size={18} />
                        <Text style={styles.printButtonText}>{t.saveToDevice}</Text>
                      </Pressable>
                      {(scanResult.uris?.length ?? 0) > 1 ? null : (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => shareResultFile(scanResult, scanName)}
                          style={[styles.workspacePrimary, { flex: 1, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}
                        >
                          <Icon name="share" color={colors.primary} size={18} />
                          <Text style={[styles.printButtonText, { color: colors.primary }]}>{t.shareFile}</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                ) : null}
              </View>
            )}
            {workspace === "id" && (
              <View style={styles.workspacePanel}>
                <View
                  style={[
                    styles.workspacePreviewCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Icon name="badge" color={colors.warning} size={28} />
                  <Text
                    style={[
                      styles.workspacePreviewTitle,
                      { color: colors.foreground },
                    ]}
                  >
                    {t.idWizard}
                  </Text>
                  <Text style={[styles.workspaceHint, { color: colors.muted }]}>
                    {t.idWizardHint}
                  </Text>
                </View>
                <View style={styles.workspaceSegmentRow}>
                  <Pressable
                    onPress={() => startTool("id")}
                    style={[
                      styles.workspacePrimary,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Icon
                      name="photo-library"
                      color={colors.primary}
                      size={18}
                    />
                    <Text
                      style={[
                        styles.backButtonText,
                        { color: colors.foreground },
                      ]}
                    >
                      {t.idFront}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => startTool("id")}
                    style={[
                      styles.workspacePrimary,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Icon
                      name="photo-library"
                      color={colors.primary}
                      size={18}
                    />
                    <Text
                      style={[
                        styles.backButtonText,
                        { color: colors.foreground },
                      ]}
                    >
                      {t.idBack}
                    </Text>
                  </Pressable>
                </View>
                <View
                  style={[
                    styles.advancedCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[styles.advancedTitle, { color: colors.foreground }]}
                  >
                    {t.advanced}
                  </Text>
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.idSize}
                  </Text>
                  <SettingPills
                    values={[
                      { value: "fit", label: t.idFit },
                      { value: "actual", label: t.idActual },
                    ]}
                    selected={idSize}
                    colors={colors}
                    onSelect={(value) => setIdSize(value as typeof idSize)}
                  />
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.idMargin}
                  </Text>
                  <TextInput
                    value={idMargin}
                    onChangeText={setIdMargin}
                    keyboardType="decimal-pad"
                    placeholder={t.idMargin}
                    placeholderTextColor={colors.muted}
                    style={[
                      styles.workspaceInput,
                      { color: colors.foreground, borderColor: colors.border },
                    ]}
                  />
                  <Text style={[styles.settingLabel, { color: colors.muted }]}>
                    {t.copies}
                  </Text>
                  <TextInput
                    value={idCopies}
                    onChangeText={(value) => setIdCopies(value.replace(/\D/g, ""))}
                    keyboardType="number-pad"
                    placeholder={t.copies}
                    placeholderTextColor={colors.muted}
                    style={[
                      styles.workspaceInput,
                      { color: colors.foreground, borderColor: colors.border },
                    ]}
                  />
                  <Text style={[styles.settingLabel, { color: colors.muted }]}> 
                    {t.quality}
                  </Text>
                  <SettingPills
                    values={[
                      { value: "standard", label: t.standard },
                      { value: "high", label: t.high },
                    ]}
                    selected={idQuality}
                    colors={colors}
                    onSelect={(value) =>
                      setIdQuality(value as typeof idQuality)
                    }
                  />
                </View>
                <Pressable
                  onPress={() => startTool("id")}
                  style={[
                    styles.workspacePrimary,
                    { backgroundColor: colors.primaryFill },
                  ]}
                >
                  <Icon name="visibility" color="#fff" size={18} />
                  <Text style={styles.printButtonText}>{t.previewId}</Text>
                </Pressable>
                <Pressable
                  onPress={() => startTool("id")}
                  disabled={!idFrontUri || !idBackUri}
                  style={[
                    styles.workspacePrimary,
                    {
                      backgroundColor:
                        idFrontUri && idBackUri
                          ? colors.primaryFill
                          : colors.border,
                    },
                  ]}
                >
                  <Icon name="picture-as-pdf" color="#fff" size={18} />
                  <Text style={styles.printButtonText}>{t.makeIdPdf}</Text>
                </Pressable>
              </View>
            )}
            {workspace === "results" && (
              <View
                style={[
                  styles.workspacePreviewCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                {tasks.length ? (
                  tasks.map((task) => (
                    <Text
                      key={task}
                      style={[styles.resultText, { color: colors.foreground }]}
                    >
                      {task}
                    </Text>
                  ))
                ) : (
                  <Text style={[styles.workspaceHint, { color: colors.muted }]}>
                    {t.noResults}
                  </Text>
                )}
              </View>
            )}
            {workspace === "ai" && (
              <View
                style={[
                  styles.workspacePreviewCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.workspacePreviewTitle,
                    { color: colors.foreground },
                  ]}
                >
                  {t.smart}
                </Text>
                <Text style={[styles.workspaceHint, { color: colors.muted }]}>
                  {t.smartHint}
                </Text>
                <TextInput
                  value={command}
                  onChangeText={setCommand}
                  placeholder={t.placeholder}
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.workspaceInput,
                    {
                      color: colors.foreground,
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                    },
                  ]}
                />
                <Pressable
                  onPress={actionComing}
                  style={[
                    styles.workspacePrimary,
                    { backgroundColor: colors.primaryFill },
                  ]}
                >
                  <Text style={styles.printButtonText}>{t.execute}</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
      {!keyboardShown ? (
        <HomeBottomNav
          active={workspace === "print" || workspace === "scan" || workspace === "pdf" ? workspace : "home"}
          isArabic={isArabic}
          bottomInset={safeAreaInsets.bottom}
          onSelect={(destination) => {
            if (destination === "home") setWorkspace("home");
            else if (destination === "pdf") setWorkspace("pdf");
            else enterWorkspace(destination);
          }}
        />
      ) : null}
      </>
      )}

    </ScreenContainer>
  );
}
