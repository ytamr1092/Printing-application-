import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigation } from "expo-router";
import { Alert, BackHandler, Keyboard, Linking, Platform, Pressable, ToastAndroid, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/app-text";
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
import { useContentLayout } from "@/hooks/use-content-layout";
import { canMergePdfs, hasAtLeastFiles } from "@/shared/file-operations";
import { paperOptions, paperPresetById, supportedPaperWeights } from "@/shared/print-options";
import { hasBothIdFaces, isValidIpv4 } from "@/shared/device-operations";
import { moveWorkflowItem, normalizeRotation, rotateSelectedFiles, rotateWorkflowFile, toggleSelected } from "@/shared/workflow-files";
import type { PrintParity } from "@/shared/pdf-impose";
import { needsPrintPreparation, preparePrintPdf } from "@/shared/print-pdf";
import { renderPdfPagesToImages } from "@/shared/pdf-page-images";
import { canApplyPageOrder, createPageEdits, deleteSelectedPages, keepSelectedPages, movePage, rotatePage, rotateSelectedPages, synchronizePageOrder, togglePageOrientation, type PdfPageEdit } from "@/shared/pdf-pages";
import { esclPageExtension } from "@/shared/escl";
import { classifyScanAttempt, createScanTrace, formatScanReport, scanReportFileName, type ScanAttemptInput, type ScanEnvironment, type ScanSaveResult, type ScanTrace } from "@/shared/scan-diagnostics";
import { ScanReportCard, type ScanReportState } from "@/components/scan-report-card";
import { buildDiagnosticReport, clearEvents, getEvents, hydrateEvents, logEvent } from "@/shared/diagnostic-log";
import { decodeJpegDc } from "@/shared/jpeg-dc";
import { estimateSkew, isBlankPage } from "@/shared/scan-analysis";
import { pagesForOutput, type ScanPage } from "@/shared/scan-pages";
import { extractEmbeddedImages } from "@/shared/image-extraction";
import { buildCutFiles } from "@/shared/pdf-cut-output";
import { applyPageNumbers } from "@/shared/page-numbering";
import { buildBackupJson, parseBackup } from "@/shared/backup";
import { idCardHtml, imagesToPdfHtml, mergePdfsToBase64 } from "@/shared/pdf-documents";
import { buildImagesPdf } from "@/shared/images-to-pdf";
import { saveReviewedScan, storeScannedPages, type ScanFileIo } from "@/shared/scan-output";
import { ScanFailure, diagnoseDevice, deviceFromRemembered, deviceRowFromLan, discoverDevices, discoverNetworkDevices, mergeDeviceRows, readIppPrinterDevice, readLanDevice, recallDevice, rememberDevice, scanNetworkDevice, scanTargetFromDevice, scanTargetKey, sendIppPrintJobToDevice, monitorIppPrintJob, requiresDestinationChangeConfirmation, printFailureStatus, runSingleFlight, retainExplicitSelection, type IppPrintMonitorUpdate, type NetworkPrinterDevice, type ScanDeviceTarget } from "@/shared/network-devices";
import { scanFailureStatus, type WsdScanTaskUpdate } from "@/shared/wsd-scanner";
import { fileBaseName, fileExtension, numberedFileName, sanitizeFileName } from "@/shared/file-name";
import { type PreviewKind } from "@/shared/preview";
import { buildNativeCuts } from "@/shared/pdf-native-cut";
import { classifyCutError, isCutCancelled, technicalDetail, type CutErrorKind } from "@/shared/pdf-cut-errors";
import {
  estimatedOutputBytes,
  freeSpaceProblem,
  isTooLargeForPdfTools,
  MAX_PDF_BYTES,
  MAX_SPLIT_FILES,
  nativeTooLargeMessage,
  pdfSizeVerdict,
  resolveFileSize,
  sizeUnknownMessage,
  splitFileProblem,
  tooLargeMessage,
  updateAppMessage,
  type FileStat,
} from "@/shared/file-limits";
import { displayedAspect, isValidCropRect, pagesToRanges, parsePageRanges, previewRanges as cutPreviewRanges, rangeLimitMessage, rangeProblem, type CropRect } from "@/shared/pdf-cut";
import { startFileDrops, planDrop, routeDrop, type DroppedFile } from "@/shared/drop-files";
import { toolsAccepting } from "@/shared/tool-registry";
import { incomingFileName, onIncomingFile, sniffIncomingKind } from "@/shared/incoming-file";
import { pageImageSize } from "@/shared/pdf-page-images";
import { generatePdfPageThumbnail } from "@/shared/pdf-thumbnail";
import { PageGridEditor, type GridItem } from "@/components/page-grid-editor";
import { ScanReviewScreen } from "@/components/home/scan-review-screen";
import { createIdCardLayout, normalizeIdCopies } from "@/shared/id-card";
import { PICKER_CACHE_FOLDERS, isAppCacheTemp, staleTempEntries, type TempEntry, describeOutput, formatBytes, outputMimeType, recentOutputs, selectOldOutputs, summarizeOutputs, type StoredFile } from "@/shared/storage-cleanup";
import { toolOutputUri } from "@/shared/tool-output";
import { pushActivity } from "@/shared/activity-log";
import { advancedSettingsStorageKey, normalizeAdvancedSettings, type AdvancedSettings } from "@/shared/advanced-settings";
import { copy } from "@/shared/copy";
import { base64ToBytes, bytesToBase64, type NumberFont } from "@/shared/pdf-encoding";
import { type NumberPosition, type NumberVertical, type NumberWhich, type NumberNumerals, type Workspace, type PickedAsset, type DeviceTaskStatus, type OperationProgress, type CutFile, INITIAL_CROP_RECT } from "@/components/home/home-types";
import { Icon, OperationProgressBanner, NetworkDeviceSelector } from "@/components/home/home-parts";
import { styles } from "@/components/home/home-styles";
import { getMediaToolsBridge, workflowTransferTargets, type TransferTarget } from "@/shared/media-tools";
import { FileActionsSheet, type SheetFile } from "@/components/home/file-actions-sheet";
import { MediaToolsScreen, type MediaTool } from "@/components/home/media-tools-screen";
import { WorkspaceHeader } from "@/components/home/workspace-header";
import { HomeQuickActions } from "@/components/home/home-quick-actions";
import { HomeBottomNav } from "@/components/home/home-bottom-nav";
import { ResultsPanel, SmartPanel } from "@/components/home/workspace-panels";
import { IdCardPanel } from "@/components/home/id-card-panel";
import { PrintPanel } from "@/components/home/print-panel";
import { ScanPanel } from "@/components/home/scan-panel";
import { PdfNumberingCard, PdfToolsPanel } from "@/components/home/pdf-panels";
import { HeaderAvatar, useShellLanguage } from "@/components/printpilot-shell";
import { KeyboardScrollView } from "@/components/keyboard-scroll-view";

// Load the PDF engine only when a PDF action is requested.
// @ts-ignore pdf-lib does not publish declarations for this bundled entry.
const loadPdfLib = () => import("pdf-lib/dist/pdf-lib.esm.js") as Promise<any>;
const loadImagePicker = () => import("expo-image-picker");
const loadNetwork = () => import("expo-network");

const scanFileIo: ScanFileIo = {
  readBase64: (uri) => FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 }),
  writeBase64: (uri, base64) => FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 }),
};

export default function HomeScreen() {
  const navigation = useNavigation();
  const safeAreaInsets = useSafeAreaInsets();
  const { language } = useShellLanguage();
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
  const [actionFile, setActionFile] = useState<SheetFile | null>(null);
  const [dropActive, setDropActive] = useState(false);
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
  const [printerIp, setPrinterIp] = useState("");
  const [scannerDpi, setScannerDpi] = useState("300");
  const [scannerColor, setScannerColor] = useState<"color" | "bw">("color");
  useEffect(() => {
    AsyncStorage.getItem("printpilot.scan-quality.v1")
      .then((stored) => {
        if (!stored) return;
        const saved = JSON.parse(stored) as { dpi?: string; color?: string };
        if (saved.dpi && ["200", "300", "600"].includes(saved.dpi)) setScannerDpi(saved.dpi);
        if (saved.color === "color" || saved.color === "bw") setScannerColor(saved.color);
      })
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    AsyncStorage.setItem(
      "printpilot.scan-quality.v1",
      JSON.stringify({ dpi: scannerDpi, color: scannerColor }),
    ).catch(() => undefined);
  }, [scannerDpi, scannerColor]);
  const [scannerAdf, setScannerAdf] = useState(false);
  const [scannerSource, setScannerSource] = useState<"glass" | "adf">("glass");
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
  const [cutMode, setCutMode] = useState<"keep" | "split" | "crop">("keep");
  const [cutRanges, setCutRanges] = useState("");
  const [cutRunning, setCutRunning] = useState(false);
  const cutCancelled = useRef(false);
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
  const [extractPages, setExtractPages] = useState("");
  const [pageImageFormat, setPageImageFormat] = useState<"png" | "jpeg">("png");
  const [pageImageSizeKey, setPageImageSizeKey] = useState("high");
  const [extractFile, setExtractFile] = useState<PickedAsset | null>(null);
  const [mediaTool, setMediaTool] = useState<MediaTool | null>(null);
  const [mediaInitialFiles, setMediaInitialFiles] = useState<{ uri: string; name: string; size?: number; mimeType?: string }[]>([]);
  const [tasks, setTasks] = useState<string[]>([]);
  const [historyReady, setHistoryReady] = useState(false);
  const [workspace, setWorkspace] = useState<Workspace>("home");
  const [keyboardShown, setKeyboardShown] = useState(false);
  const colors = useColors();
  const { maxWidth: contentMaxWidth } = useContentLayout();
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
  const updateProgress = (label: string, stage: 1 | 2 | 3, percent?: number) =>
    setOperationProgress({ label, stage, ...(typeof percent === "number" ? { percent } : {}) });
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
    const pagesLabel =
      update.state === "in-progress" && update.pagesReceived ? `${t.scanPagesReceived}: ${update.pagesReceived}` : null;
    updateDeviceTask(pagesLabel ?? label, update.state, t.scanStatusHint);
  };
  const completeProgress = () =>
    setOperationProgress({ label: t.progressDone, stage: 3, complete: true });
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

  const recordToolResult = (
    kind: PreviewKind,
    activity: string,
    fileNames: string[],
    result: WorkflowResult,
  ) => {
    setTasks((current) => pushActivity(current, activity));
    setSelectedFiles(fileNames);
    setToolResults((current) => ({ ...current, [kind]: result }));
    setErrorMessage(null);
    completeProgress();
  };

  const showError = (title: string, hint: string) =>
    setErrorMessage({ title, hint });

  const [storageInfo, setStorageInfo] = useState<{ count: number; bytes: number } | null>(null);
  const listStoredFiles = async (): Promise<StoredFile[]> => {
    const folder = FileSystem.documentDirectory;
    if (!folder) return [];
    const names = await FileSystem.readDirectoryAsync(folder);
    const files: StoredFile[] = [];
    for (const name of names) {
      const info = await FileSystem.getInfoAsync(`${folder}${name}`);
      if (info.exists && !info.isDirectory) files.push({ name, size: info.size ?? 0 });
    }
    return files;
  };
  // Once per launch, a few seconds in: drop picker copies and print/ID temp files older than two days.
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const cache = FileSystem.cacheDirectory;
        if (!cache) return;
        const candidates: string[] = [];
        for (const folder of PICKER_CACHE_FOLDERS) {
          const dir = `${cache}${folder}/`;
          const names = await FileSystem.readDirectoryAsync(dir).catch(() => [] as string[]);
          for (const name of names) candidates.push(`${dir}${name}`);
        }
        const rootNames = await FileSystem.readDirectoryAsync(cache).catch(() => [] as string[]);
        for (const name of rootNames) if (isAppCacheTemp(name)) candidates.push(`${cache}${name}`);
        const entries: TempEntry[] = [];
        for (const uri of candidates) {
          const info = await FileSystem.getInfoAsync(uri).catch(() => null);
          if (info && info.exists && !info.isDirectory) {
            entries.push({ uri, modifiedMs: typeof info.modificationTime === "number" ? info.modificationTime * 1000 : null });
          }
        }
        for (const entry of staleTempEntries(entries, Date.now())) {
          await FileSystem.deleteAsync(entry.uri, { idempotent: true }).catch(() => undefined);
        }
      } catch {
        // Housekeeping only; never disturb the app.
      }
    }, 8000);
    return () => clearTimeout(timer);
  }, []);
  const [recentFiles, setRecentFiles] = useState<StoredFile[]>([]);
  const refreshStorage = async () => {
    try {
      const files = await listStoredFiles();
      setStorageInfo(summarizeOutputs(files));
      setRecentFiles(recentOutputs(files));
    } catch {
      setStorageInfo(null);
      setRecentFiles([]);
    }
  };
  const shareStoredFile = async (name: string) => {
    try {
      if (!(await Sharing.isAvailableAsync())) return;
      await Sharing.shareAsync(`${FileSystem.documentDirectory}${name}`, {
        mimeType: outputMimeType(name),
        dialogTitle: t.shareResult,
      });
    } catch {
      showError(t.errorTitle, t.errorTitle);
    }
  };
  useEffect(() => {
    if (workspace === "results") void refreshStorage();
  }, [workspace]);
  const cleanOldOutputs = async () => {
    try {
      const old = selectOldOutputs(await listStoredFiles(), Date.now());
      if (!old.length) {
        Alert.alert(t.storageTitle, t.storageNothing);
        return;
      }
      Alert.alert(t.storageClean, `${t.storageConfirm}\n\n${old.length} ${t.storageFiles} · ${formatBytes(old.reduce((sum, file) => sum + file.size, 0))}`, [
        { text: t.dismiss, style: "cancel" },
        {
          text: t.continueAction,
          style: "destructive",
          onPress: async () => {
            for (const file of old) {
              await FileSystem.deleteAsync(`${FileSystem.documentDirectory}${file.name}`, { idempotent: true }).catch(() => undefined);
            }
            await refreshStorage();
            Alert.alert(t.storageCleaned, `${old.length} ${t.storageFiles}`);
          },
        },
      ]);
    } catch {
      Alert.alert(t.storageTitle, t.storageNothing);
    }
  };
  const createLocalBackup = () => {
    Alert.alert(t.backup, t.backupConfirm, [
      { text: t.dismiss, style: "cancel" },
      {
        text: t.continueAction,
        onPress: async () => {
          try {
            const backupJson = buildBackupJson(
              {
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
              tasks,
            );
            const uri = toolOutputUri(FileSystem.documentDirectory ?? FileSystem.cacheDirectory, "Backup", Date.now(), "json");
            await FileSystem.writeAsStringAsync(
              uri,
              backupJson,
              { encoding: FileSystem.EncodingType.UTF8 },
            );
            setTasks((current) => pushActivity(current, `${t.backupSuccess}: ${uri.split("/").pop()}`));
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
      const backup = parseBackup(raw);
      if (!backup) {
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
      if (backup.advanced) {
        const advanced = backup.advanced;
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
      if (backup.activity) setTasks(backup.activity);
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
    setScanReport(null);
    const startedAt = Date.now();
    const trace = createScanTrace(startedAt);
    const environment = await scanEnvironmentFor(scanDevice);
    const discovery = scanDiscoveryInfo(scanDevice);
    try {
      const result = await scanNetworkDevice(scanDevice, { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" }, reportScanStatus, { trace });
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
      setTasks((current) => pushActivity(current, `${t.scanIdFace}: ${side === "front" ? t.idFront : t.idBack}`));
      setErrorMessage(null);
      publishScanReport(scanReportInputFor(startedAt, environment, discovery, trace));
      void rememberDevice(scanDevice);
    } catch (error) {
      const failureState = scanFailureStatus(latestScanState);
      if (failureState) updateScanTask({
        state: failureState,
        ...(getLatestScanState() === "completed" ? { failureKind: "result-delivery" } : {}),
      });
      const reason = error instanceof Error ? error.message : t.scanFailedHint;
      const panelHint = error instanceof ScanFailure && error.protocol === "WSD" ? `\n\n${t.scanWsdPanelHint}` : "";
      publishScanReport(scanReportInputFor(startedAt, environment, discovery, trace, {
        error: { name: error instanceof Error ? error.name : "Error", message: reason || "unknown" },
      }));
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
      const html = idCardHtml({
        layout,
        frontDataUri: front,
        backDataUri: back,
        frontRotation: idFrontRotation,
        backRotation: idBackRotation,
        isArabic,
      });
      const generated = await Print.printToFileAsync({
        html,
        width: idQuality === "high" ? 1588 : 794,
        height: idQuality === "high" ? 2246 : 1123,
      });
      const outputUri = toolOutputUri(FileSystem.documentDirectory ?? FileSystem.cacheDirectory, "ID-Card", Date.now(), "pdf");
      await FileSystem.copyAsync({ from: generated.uri, to: outputUri });
      setTasks((current) => pushActivity(current, `${t.idSuccess}: ${layout.copies} · ${outputUri.split("/").pop()}`));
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
      setWsdDiscoveryError(result.wsdError ? `${t.wsdSearchError}\n${result.wsdError}` : null);
      setErrorMessage(null);
    } catch (error) {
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
      const reportUri = toolOutputUri(FileSystem.documentDirectory ?? FileSystem.cacheDirectory, "diagnosis", Date.now(), "txt");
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
      const pages = await storeScannedPages({
        pages: result.pages,
        directory: FileSystem.cacheDirectory ?? "",
        stamp: Date.now(),
        io: scanFileIo,
        // Let the screen breathe between pages.
        yieldToUi: () => new Promise((resolve) => setTimeout(resolve, 0)),
      });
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
      const saved = await saveReviewedScan({
        pages: scanPages,
        dropBlank: scannerBlankPages,
        format: scannerFormat,
        dpi: Number(scannerDpi) || 300,
        deskew: scannerDeskew,
        directory: FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? "",
        stamp: Date.now(),
        io: scanFileIo,
        pdfLib: scannerFormat === "pdf" ? await loadPdfLib() : { PDFDocument: null, degrees: (angle: number) => angle },
      });
      const { uris, mimeType } = saved;
      setScanResult({
        title: t.scanDone,
        detail: `${pages.length} ${isArabic ? "صفحة" : "page(s)"}${scanProtocol ? ` · ${scanProtocol}` : ""}`,
        uri: uris[0],
        uris: uris.length > 1 ? uris : undefined,
        mimeType,
      });
      setScanName(fileBaseName(uris[0]));
      setTasks((current) => pushActivity(current, `${t.scanDone}: ${pages.length}`));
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
      pageimages: t.previewPageImages,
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
    pageimages: "collections",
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
    pageimages: t.previewPageImages,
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
          : previewKind === "print" || previewKind === "extract" || previewKind === "pageimages"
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
  /** Page count without reading the whole file into JavaScript: the native renderer first, pdf-lib only as a fallback. */
  const countPdfPages = async (uri: string): Promise<number> => {
    try {
      const bridge = await getMediaToolsBridge();
      if (bridge) {
        const total = await bridge.pdfPageCount(uri);
        if (total > 0) return total;
      }
    } catch {
      // Fall back to reading the document below.
    }
    const { PDFDocument } = await loadPdfLib();
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    return (await PDFDocument.load(base64ToBytes(base64))).getPageCount();
  };

  const openPageGrid = async () => {
    setGridSelected([]);
    if (previewKind === "print" || previewKind === "extract" || previewKind === "pageimages") {
      const file = previewKind === "print" ? printAsset : extractFile;
      if (!file) return;
      try {
        setLoadedGridPdf({ uri: file.uri, pages: await countPdfPages(file.uri) });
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
      const outputUri = toolOutputUri(FileSystem.documentDirectory ?? FileSystem.cacheDirectory, "Extract", Date.now(), "pdf");
      updateProgress(t.progressSaving, 3);
      await FileSystem.writeAsStringAsync(outputUri, bytesToBase64(await output.save()), {
        encoding: FileSystem.EncodingType.Base64,
      });
      const outputName = outputUri.split("/").pop() ?? pageEditorFile.name;
      setTasks((current) => pushActivity(current, `${t.pageExtractSuccess}: ${outputName}`));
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
      const prepare = {
        pages: printPages,
        parity: printParity,
        reverse: printReverse,
        perSheet: printPerSheet,
        booklet: printBooklet,
      };
      if (isPdf && (printNumbering || needsPrintPreparation(prepare))) {
        const lib = await loadPdfLib();
        const base64 = await FileSystem.readAsStringAsync(printUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const prepared = await preparePrintPdf(lib, base64ToBytes(base64), {
          ...prepare,
          numbering: printNumbering ? (document) => applyNumbering(document, lib.StandardFonts, lib.rgb) : undefined,
        });
        if (!prepared.ok) {
          setOperationProgress(null);
          showError(
            isArabic ? "نطاق الصفحات غير صالح" : "Invalid page range",
            (prepared.pageCount ? rangeLimitMessage(printPages, prepared.pageCount, isArabic) : null) ??
            (isArabic
              ? "اكتب نطاقًا داخل عدد صفحات الملف، مثل 1-3, 5، وتأكد أن الفردية/الزوجية تحتوي صفحات."
              : "Enter a range within the file's page count, such as 1-3, 5, and make sure odd/even leaves some pages."),
          );
          return;
        }
        uri = `${FileSystem.cacheDirectory}PrintPilot-Print-${Date.now()}.pdf`;
        await FileSystem.writeAsStringAsync(uri, bytesToBase64(prepared.bytes), {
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
      setTasks((current) => pushActivity(current, `${printStatus}: ${selectedFiles[0] ?? ""}`));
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
    if (previewKind === "extract" || previewKind === "pageimages") return executeExtractImages();
    if (previewKind === "numbering") return numberPdf();
    if (previewKind === "pages") return applyPageEditor();
    if (previewKind === "cut") return executeCut();
    if (previewKind === "print") return continuePrint();
    if (previewKind === "id") return createIdCardPdf();
  };

  /** Stops a PDF that is too big for the in-app engine, with a clear message, before anything is read into memory. */
  /** A file opened from a file manager: keep a private copy, work out what it is, then offer the tools that take it. */
  const receiveIncomingFile = async (address: string) => {
    try {
      const copyName = `incoming-${Date.now()}`;
      const copyUri = `${FileSystem.cacheDirectory}${copyName}`;
      await FileSystem.copyAsync({ from: address, to: copyUri });
      const head = await FileSystem.readAsStringAsync(copyUri, { encoding: FileSystem.EncodingType.Base64, position: 0, length: 12 });
      const known = sniffIncomingKind(head);
      if (!known) {
        showError(
          isArabic ? "ملف غير مدعوم" : "Unsupported file",
          isArabic ? "يفتح التطبيق ملفات PDF وصور JPG وPNG فقط." : "The app opens PDF files and JPG or PNG images only.",
        );
        return;
      }
      const name = incomingFileName(address, known.ext);
      const finalUri = `${FileSystem.cacheDirectory}${Date.now()}-${name}`;
      await FileSystem.moveAsync({ from: copyUri, to: finalUri });
      const size = await resolveCutSize(finalUri, undefined);
      setWorkspace("home");
      setActionFile({ uri: finalUri, name, size: size ?? undefined, mimeType: known.mimeType });
    } catch (error) {
      showError(isArabic ? "تعذر فتح الملف" : "Could not open the file", technicalDetail(error));
    }
  };
  const receiveIncomingRef = useRef(receiveIncomingFile);
  receiveIncomingRef.current = receiveIncomingFile;
  useEffect(() => onIncomingFile((address) => void receiveIncomingRef.current(address)), []);

  /** A file dragged from another app (floating file manager, gallery) and dropped on the app. */
  const handleDroppedFiles = async (dropped: DroppedFile[]) => {
    const plan = planDrop(dropped);
    if (!plan.files.length || !plan.kind) {
      showError(
        isArabic ? "ملف غير مدعوم" : "Unsupported file",
        plan.onlyVideos
          ? isArabic ? "التطبيق ليس فيه أدوات للفيديو. اسحب ملف PDF أو صورة." : "The app has no video tools. Drop a PDF or an image."
          : isArabic ? "اسحب ملف PDF أو صورة JPG أو PNG." : "Drop a PDF or a JPG or PNG image.",
      );
      return;
    }
    const files = plan.files.map((file) => ({
      uri: file.uri,
      name: file.name,
      size: file.size,
      mimeType: file.mimeType ?? (plan.kind === "pdf" ? "application/pdf" : "image/jpeg"),
    }));
    if (plan.skipped) {
      Alert.alert(
        isArabic ? "تم تخطي بعض الملفات" : "Some files were skipped",
        isArabic ? `تم تجاهل ${plan.skipped} ملف لأنه ليس من نوع الملفات الأخرى المُسقطة أو غير مدعوم.` : `${plan.skipped} file(s) were ignored: a different type than the rest, or unsupported.`,
      );
    }
    const route = routeDrop(files, plan.kind, MAX_PDF_BYTES);
    if (route === "reject") {
      files.some((file) => rejectIfTooLarge(file.size));
      return;
    }
    if (route === "cut") {
      // Only the native engine opens a PDF this large, and the split tool is the one that uses it.
      Alert.alert(
        isArabic ? "ملف كبير" : "Large file",
        isArabic
          ? "هذا الملف أكبر من حد المحرك المدمج، فتحناه في أداة القص والتقسيم لأنها الأداة التي تدعم الملفات الكبيرة."
          : "This file is above the built-in engine's limit, so it was opened in the split tool, the one that supports large files.",
      );
      setWorkspace("home");
      await openResultInTool("cut", files);
      return;
    }
    // A media tool that is open takes the dropped file in place of the one it was showing.
    if (mediaTool) {
      setMediaInitialFiles([files[0]]);
      return;
    }
    // The merge and images tools keep what they already hold and add the dropped files.
    if ((previewKind === "merge" && plan.kind === "pdf") || (previewKind === "images" && plan.kind === "image")) {
      const kind = previewKind;
      const known = new Set(pendingAssets.map((asset) => asset.uri));
      const added = files.filter((file) => !known.has(file.uri)).map((file) => ({ ...file, ...(kind === "images" ? { rotation: 0 } : {}) }));
      const assets = [...pendingAssets, ...added];
      setPendingAssets(assets);
      setSelectedFiles(assets.map((asset) => asset.name));
      if (kind === "images" && !previewAsset) setPreviewAsset(assets[0]);
      setToolResults((current) => ({ ...current, [kind]: undefined }));
      return;
    }
    const accepted = toolsAccepting(files, "");
    // Another tool that takes this file loads it; otherwise the "what to do with it" sheet opens.
    if (previewKind && accepted.includes(previewKind as TransferTarget)) {
      await openResultInTool(previewKind as TransferTarget, files);
      return;
    }
    if (files.length > 1) {
      await openResultInTool(plan.kind === "pdf" ? "merge" : "images", files);
      return;
    }
    setWorkspace("home");
    setActionFile(files[0]);
  };
  const handleDropRef = useRef(handleDroppedFiles);
  handleDropRef.current = handleDroppedFiles;
  useEffect(() => {
    let stop: () => void = () => undefined;
    let cancelled = false;
    void startFileDrops((event) => {
      if (event.state === "enter") setDropActive(true);
      else if (event.state === "exit") setDropActive(false);
      else if (event.state === "drop") {
        setDropActive(false);
        void handleDropRef.current(event.files ?? []);
      }
    }).then((stopFn) => {
      if (cancelled) stopFn();
      else stop = stopFn;
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  const rejectIfTooLarge = (size: number | undefined) => {
    if (!isTooLargeForPdfTools(size)) return false;
    setOperationProgress(null);
    showError(t.errorTitle, tooLargeMessage(size as number, isArabic));
    return true;
  };

  /** Reads the real size from disk; a file that arrives from another tool often comes without one. */
  const fileStat = async (uri: string): Promise<FileStat> => {
    try {
      const info = await FileSystem.getInfoAsync(uri);
      return info.exists
        ? { exists: true, isDirectory: info.isDirectory, size: info.size }
        : { exists: false };
    } catch {
      return null;
    }
  };
  const resolveCutSize = (uri: string, known?: number) => resolveFileSize(known, () => fileStat(uri));

  /** The message a failed cut deserves, chosen from what actually went wrong. */
  const cutErrorCopy = (error: unknown): { title: string; hint: string } => {
    const kind: CutErrorKind = classifyCutError(error);
    const detail = technicalDetail(error);
    const withDetail = (hint: string) =>
      detail ? `${hint}\n${isArabic ? "التفاصيل الفنية" : "Technical detail"}: ${detail}` : hint;
    switch (kind) {
      case "encrypted":
        return { title: t.cutEncrypted, hint: t.cutEncryptedHint };
      case "range":
        return { title: t.cutBadRanges, hint: t.cutBadRangesHint };
      case "open":
        return { title: t.cutOpenFailed, hint: withDetail(t.cutOpenFailedHint) };
      case "no-space":
        return { title: t.cutNoSpace, hint: t.cutNoSpaceHint };
      case "memory":
        return { title: t.cutOutOfMemory, hint: t.cutOutOfMemoryHint };
      case "too-big":
      case "native-missing":
        return { title: t.cutFailed, hint: updateAppMessage(isArabic) };
      default:
        return { title: t.cutFailed, hint: withDetail(t.cutHint) };
    }
  };
  const reportCutFailure = (error: unknown) => {
    setOperationProgress(null);
    const message = cutErrorCopy(error);
    showError(message.title, message.hint);
  };
  const requestCutCancel = () => {
    cutCancelled.current = true;
    updateProgress(t.progressCancelling, 2);
  };

  const loadPageEditorPdf = async (asset: { uri: string; name: string; size?: number; mimeType?: string }) => {
    if (rejectIfTooLarge(asset.size)) return;
    updateProgress(t.progressReading, 1);
    const sourceBase64 = await FileSystem.readAsStringAsync(
      asset.uri,
      { encoding: FileSystem.EncodingType.Base64 },
    );
    updateProgress(t.progressProcessing, 2);
    const { PDFDocument } = await loadPdfLib();
    const document = await PDFDocument.load(base64ToBytes(sourceBase64));
    const pages = document.getPageCount();
    setPageEditorFile({
      uri: asset.uri,
      name: asset.name,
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
    setSelectedFiles([asset.name]);
    setToolResults((current) => ({ ...current, pages: undefined }));
    setWorkspace("pdf");
    setPreviewAsset({
      uri: asset.uri,
      name: asset.name,
      size: asset.size,
      mimeType: asset.mimeType,
    });
    setPreviewKind("pages");
    setErrorMessage(null);
    completeProgress();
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
      await loadPageEditorPdf(result.assets[0]);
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
      const outputUri = toolOutputUri(FileSystem.documentDirectory ?? FileSystem.cacheDirectory, "Pages", Date.now(), "pdf");
      updateProgress(t.progressSaving, 3);
      await FileSystem.writeAsStringAsync(
        outputUri,
        bytesToBase64(await output.save()),
        { encoding: FileSystem.EncodingType.Base64 },
      );
      const outputName = outputUri.split("/").pop() ?? pageEditorFile.name;
      setTasks((current) => pushActivity(current, `${t.pageEditSuccess}: ${outputName}`));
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

  const loadCutFile = async (asset: { uri: string; name: string; size?: number; mimeType?: string }) => {
    let sizes: { width: number; height: number; rotation: number }[] = [];
    let pages = 0;
    let large = false;
    // A size the picker did not report is read from the file itself: a missing size must never mean "small".
    const size = await resolveCutSize(asset.uri, asset.size);
    const bridge = await getMediaToolsBridge();
    const verdict = pdfSizeVerdict(size, Boolean(bridge?.extractPdfPages));
    if (verdict === "too-large") {
      setOperationProgress(null);
      showError(t.cutFailed, nativeTooLargeMessage(size as number, isArabic));
      return;
    }
    if (verdict === "native-missing") {
      // Too big for the JavaScript engine, and this build has no native path: the answer is a newer app.
      setOperationProgress(null);
      showError(t.cutFailed, updateAppMessage(isArabic));
      return;
    }
    if (verdict === "unknown") {
      setOperationProgress(null);
      showError(t.cutFailed, sizeUnknownMessage(isArabic));
      return;
    }
    if (verdict === "native") {
      // Very large file: the native engine counts pages and later cuts it without loading it into memory.
      updateProgress(t.progressReading, 1);
      pages = await (bridge as NonNullable<typeof bridge>).pdfPageCount(asset.uri);
      large = true;
      setCutMode((mode) => (mode === "crop" ? "keep" : mode));
    } else {
      updateProgress(t.progressReading, 1);
      const sourceBase64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      updateProgress(t.progressProcessing, 2);
      const { PDFDocument } = await loadPdfLib();
      const document = await PDFDocument.load(base64ToBytes(sourceBase64));
      sizes = document.getPages().map((page: any) => {
        const box = page.getCropBox();
        return {
          width: box.width as number,
          height: box.height as number,
          rotation: page.getRotation().angle as number,
        };
      });
      pages = sizes.length;
    }
    const half = Math.ceil(pages / 2);
    setCutFile({ uri: asset.uri, name: asset.name, size: size ?? undefined, pages, sizes, large });
    setCutRanges(pages > 1 ? `1-${half}, ${half + 1}-${pages}` : "1");
    setCropPageIndex(0);
    setCropRect(INITIAL_CROP_RECT);
    setSelectedFiles([asset.name]);
    setToolResults((current) => ({ ...current, cut: undefined }));
    setWorkspace("pdf");
    setPreviewAsset({
      uri: asset.uri,
      name: asset.name,
      size: size ?? asset.size,
      mimeType: asset.mimeType,
    });
    setPreviewKind("cut");
    setErrorMessage(null);
    completeProgress();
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
      await loadCutFile(result.assets[0]);
    } catch (error) {
      setOperationProgress(null);
      if (isCutCancelled(error)) return;
      const message = cutErrorCopy(error);
      showError(message.title, message.hint);
    }
  };

  useEffect(() => {
    if (previewKind !== "cut" || cutMode !== "crop" || !cutFile || cutFile.large) {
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
    if (cutMode !== "crop" && !ranges) {
      const problem = rangeProblem(cutRanges, cutFile.pages);
      showError(
        t.cutBadRanges,
        problem?.kind === "beyond"
          ? isArabic
            ? `الحد الأقصى ${problem.pageCount} صفحة، والصفحة ${problem.page} غير موجودة.`
            : `The file has ${problem.pageCount} pages; page ${problem.page} does not exist.`
          : t.cutBadRangesHint,
      );
      return;
    }
    if (cutMode === "crop" && !isValidCropRect(cropRect)) {
      showError(t.cutBadArea, t.cutBadAreaHint);
      return;
    }
    if (cutFile.large && cutMode === "crop") {
      showError(t.cutFailed, isArabic ? "قص جزء من الصفحة غير متاح للملفات الكبيرة. استخدم أخذ صفحات أو التقسيم." : "Cropping is not available for very large files. Use Keep pages or Split.");
      return;
    }
    // One file per range: a split with more ranges than the cap is refused before anything is written.
    const tooManyFiles = cutMode === "split" && ranges ? splitFileProblem(ranges.length, isArabic) : null;
    if (tooManyFiles) {
      showError(t.cutFailed, tooManyFiles);
      return;
    }
    const nativePath = Boolean(cutFile.large && ranges && cutMode !== "crop");
    const outputFiles = cutMode === "split" && ranges ? ranges.length : 1;
    try {
      const free = await FileSystem.getFreeDiskStorageAsync();
      const shortOnSpace = freeSpaceProblem(free, estimatedOutputBytes(cutFile.size ?? 0, outputFiles, nativePath), isArabic);
      if (shortOnSpace) {
        showError(t.cutNoSpace, shortOnSpace);
        return;
      }
    } catch {
      // The device did not report free space; a full disk still surfaces from the write itself.
    }
    cutCancelled.current = false;
    setCutRunning(true);
    setProcessing(true);
    updateProgress(t.progressReading, 1);
    const reportProgress = (done: number, total: number) =>
      updateProgress(`${t.progressProcessing} ${done}/${total}`, 2, total > 0 ? (done / total) * 100 : 0);
    try {
      let outputs: string[];
      if (nativePath && ranges) {
        const bridge = await getMediaToolsBridge();
        updateProgress(t.progressProcessing, 2);
        outputs = await buildNativeCuts({
          bridge: bridge as NonNullable<typeof bridge>,
          uri: cutFile.uri,
          mode: cutMode === "split" ? "split" : "keep",
          ranges,
          folder: FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? "",
          stamp: Date.now(),
          move: (from, to) => FileSystem.moveAsync({ from, to }),
          onEach: () => updateProgress(t.progressSaving, 3),
          onProgress: reportProgress,
          isCancelled: () => cutCancelled.current,
          remove: (uri) => FileSystem.deleteAsync(uri, { idempotent: true }),
        });
      } else {
      const sourceBase64 = await FileSystem.readAsStringAsync(cutFile.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      updateProgress(t.progressProcessing, 2);
      outputs = await buildCutFiles({
        pdfLib: await loadPdfLib(),
        sourceBase64,
        request:
          cutMode !== "crop" && ranges
            ? { mode: cutMode, ranges }
            : { mode: "crop", rect: cropRect, scope: cropScope, pageIndex: cropPageIndex },
        folder: FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? "",
        stamp: Date.now(),
        writeBase64: (uri, base64) => FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 }),
        onSaving: () => updateProgress(t.progressSaving, 3),
        onProgress: reportProgress,
        isCancelled: () => cutCancelled.current,
        remove: (uri) => FileSystem.deleteAsync(uri, { idempotent: true }),
      });
      }
      const outputName = outputs[0].split("/").pop() ?? cutFile.name;
      recordToolResult("cut", `${t.cutSuccess}: ${outputName}`, [outputName], {
        title: t.cutSuccess,
        detail: outputs.length > 1 ? `${outputs.length} ${isArabic ? "ملفات" : "files"}` : outputName,
        uri: outputs[0],
        uris: outputs,
        mimeType: "application/pdf",
      });
    } catch (error) {
      setOperationProgress(null);
      // A cancel is not a failure: the person asked for it, so no error card.
      if (!isCutCancelled(error)) reportCutFailure(error);
    } finally {
      setCutRunning(false);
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
      if (kind === "merge" && assets.some((asset) => rejectIfTooLarge(asset.size))) return;
      // Picking more files adds to the ones already chosen (including a file sent from another tool).
      if (previewKind === kind && pendingAssets.length) {
        const known = new Set(pendingAssets.map((asset) => asset.uri));
        assets = [...pendingAssets, ...assets.filter((asset) => !known.has(asset.uri))];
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
      const merged = await mergePdfsToBase64({
        pdfLib: await loadPdfLib(),
        count: pendingAssets.length,
        onEach: () => updateProgress(t.progressProcessing, 2),
        readBase64: (index) =>
          FileSystem.readAsStringAsync(pendingAssets[index].uri, { encoding: FileSystem.EncodingType.Base64 }),
      });
      const outputUri = toolOutputUri(FileSystem.documentDirectory ?? FileSystem.cacheDirectory, "Merged", Date.now(), "pdf");
      updateProgress(t.progressSaving, 3);
      await FileSystem.writeAsStringAsync(outputUri, merged.base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      recordToolResult("merge", `${t.mergeSuccess}: ${pendingAssets.length}`, [outputUri.split("/").pop() ?? t.mergeSuccess], {
        title: t.mergeSuccess,
        detail: `${pendingAssets.length} ${isArabic ? "ملفات" : "files"}`,
        uri: outputUri,
        mimeType: "application/pdf",
      });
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
      const outputUri = toolOutputUri(FileSystem.documentDirectory ?? FileSystem.cacheDirectory, "Images", Date.now(), "pdf");
      // Build the PDF straight from the image files; only unusual formats (WebP, HEIC...) use the slower web-view path.
      const sources: { bytes: Uint8Array; rotation?: number }[] = [];
      for (const asset of pendingAssets) {
        updateProgress(t.progressProcessing, 2);
        const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
        sources.push({ bytes: base64ToBytes(base64), rotation: asset.rotation });
      }
      const nativePdf = await buildImagesPdf(await loadPdfLib(), sources, "contain");
      updateProgress(t.progressSaving, 3);
      if (nativePdf) {
        await FileSystem.writeAsStringAsync(outputUri, bytesToBase64(nativePdf), { encoding: FileSystem.EncodingType.Base64 });
      } else {
        const images = pendingAssets.map((asset, index) => ({
          base64: bytesToBase64(sources[index].bytes),
          mimeType: asset.mimeType,
          rotation: asset.rotation,
        }));
        const generated = await Print.printToFileAsync({ html: imagesToPdfHtml(images, "contain"), width: 794, height: 1123 });
        await FileSystem.copyAsync({ from: generated.uri, to: outputUri });
      }
      recordToolResult("images", `${t.imagesSuccess}: ${pendingAssets.length}`, [outputUri.split("/").pop() ?? t.imagesSuccess], {
        title: t.imagesSuccess,
        detail: `${pendingAssets.length} ${isArabic ? "صور" : "images"}`,
        uri: outputUri,
        mimeType: "application/pdf",
      });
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
      if (rejectIfTooLarge(result.assets[0].size)) return;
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
  const applyNumbering = (document: any, StandardFonts: any, rgb: any): Promise<number> =>
    applyPageNumbers(document, { StandardFonts, rgb }, {
      font: numberFont,
      bold: numberBold,
      from: numberFrom,
      to: numberTo,
      start: numberStart,
      margin: numberMargin,
      size: numberSize,
      which: numberWhich,
      exclude: numberExclude,
      format: numberFormat,
      numerals: numberNumerals,
      color: numberColor,
      position: numberPosition,
      vertical: numberVertical,
      mirror: numberMirror,
    });

  // Live preview of images to PDF and of merge: the PDF that will be made (first pages) instead of the inputs.
  const [buildPreviewUri, setBuildPreviewUri] = useState<string | null>(null);
  useEffect(() => {
    const active = (previewKind === "images" || previewKind === "merge") && pendingAssets.length > 0;
    if (!active) {
      setBuildPreviewUri((previous) => {
        if (previous) void FileSystem.deleteAsync(previous, { idempotent: true }).catch(() => undefined);
        return null;
      });
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const kind = previewKind;
        // Only the first few inputs are built; a very big total keeps the inputs on screen instead.
        const assets = pendingAssets.slice(0, kind === "images" ? 12 : 6);
        let total = 0;
        for (const asset of assets) total += (await resolveFileSize(asset.size, () => fileStat(asset.uri))) ?? 0;
        if (total > 60 * 1024 * 1024) throw new Error("TOO_LARGE");
        const lib = await loadPdfLib();
        let bytes: Uint8Array | null = null;
        if (kind === "images") {
          const sources: { bytes: Uint8Array; rotation?: number }[] = [];
          for (const asset of assets) {
            const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
            sources.push({ bytes: base64ToBytes(base64), rotation: asset.rotation });
          }
          bytes = await buildImagesPdf(lib, sources, "contain");
        } else if (assets.length >= 2) {
          const merged = await mergePdfsToBase64({
            pdfLib: lib,
            count: assets.length,
            readBase64: (index) => FileSystem.readAsStringAsync(assets[index].uri, { encoding: FileSystem.EncodingType.Base64 }),
          });
          bytes = base64ToBytes(merged.base64);
        }
        if (!bytes) throw new Error("NO_PREVIEW");
        const document = await lib.PDFDocument.load(bytes);
        for (let index = document.getPageCount() - 1; index >= 12; index -= 1) document.removePage(index);
        const uri = `${FileSystem.cacheDirectory}PrintPilot-Preview-${Date.now()}.pdf`;
        await FileSystem.writeAsStringAsync(uri, bytesToBase64(await document.save()), { encoding: FileSystem.EncodingType.Base64 });
        if (cancelled) {
          void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
          return;
        }
        setBuildPreviewUri((previous) => {
          if (previous) void FileSystem.deleteAsync(previous, { idempotent: true }).catch(() => undefined);
          return uri;
        });
      } catch {
        // Unusual image formats or very large inputs: the inputs themselves stay on screen.
        if (!cancelled) setBuildPreviewUri(null);
      }
    }, 700);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKind, pendingAssets]);

  // Live preview of the page editor: reordered, rotated and deleted pages are applied to (the first pages of)
  // the file, so the preview shows the edited document.
  const [pagesPreviewUri, setPagesPreviewUri] = useState<string | null>(null);
  useEffect(() => {
    const file = pageEditorFile;
    const unchanged =
      !file ||
      (pageEdits.length === file.pages && pageEdits.every((edit, index) => edit.sourcePage === index + 1 && !edit.rotation));
    if (previewKind !== "pages" || !file || unchanged || !pageEdits.length) {
      setPagesPreviewUri((previous) => {
        if (previous) void FileSystem.deleteAsync(previous, { idempotent: true }).catch(() => undefined);
        return null;
      });
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const size = await resolveFileSize(undefined, () => fileStat(file.uri));
        if (size === null || isTooLargeForPdfTools(size)) throw new Error("TOO_LARGE");
        const edits = pageEdits.slice(0, 12);
        const { PDFDocument } = await loadPdfLib();
        const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
        const source = await PDFDocument.load(base64ToBytes(base64));
        const output = await PDFDocument.create();
        const copied = await output.copyPages(source, edits.map((edit) => edit.sourcePage - 1));
        copied.forEach((page: any, index: number) => {
          if (edits[index]?.rotation) page.setRotation({ angle: edits[index].rotation });
          output.addPage(page);
        });
        const uri = `${FileSystem.cacheDirectory}PrintPilot-Preview-${Date.now()}.pdf`;
        await FileSystem.writeAsStringAsync(uri, bytesToBase64(await output.save()), { encoding: FileSystem.EncodingType.Base64 });
        if (cancelled) {
          void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
          return;
        }
        setPagesPreviewUri((previous) => {
          if (previous) void FileSystem.deleteAsync(previous, { idempotent: true }).catch(() => undefined);
          return uri;
        });
      } catch {
        // No preview of the result (very large file): the original stays on screen.
        if (!cancelled) setPagesPreviewUri(null);
      }
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKind, pageEditorFile, pageEdits]);

  // Live preview of the print: the same preparation that is sent to the printer (numbering, page range,
  // odd/even, reverse, several per sheet, booklet) is applied to the file and its first sheets are shown.
  const [printPreviewUri, setPrintPreviewUri] = useState<string | null>(null);
  useEffect(() => {
    const isPdf = Boolean(printAsset?.mimeType?.includes("pdf")) || Boolean(printAsset?.name.toLowerCase().endsWith(".pdf"));
    const prepare = { pages: printPages, parity: printParity, reverse: printReverse, perSheet: printPerSheet, booklet: printBooklet };
    const wanted = previewKind === "print" && Boolean(printUri) && isPdf && (printNumbering || needsPrintPreparation(prepare));
    if (!wanted || !printUri) {
      setPrintPreviewUri((previous) => {
        if (previous) void FileSystem.deleteAsync(previous, { idempotent: true }).catch(() => undefined);
        return null;
      });
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      let uri: string | null = null;
      try {
        // A file too big for the JavaScript engine keeps showing the original.
        const size = await resolveFileSize(printAsset?.size, () => fileStat(printUri));
        if (size === null || isTooLargeForPdfTools(size)) throw new Error("TOO_LARGE");
        const lib = await loadPdfLib();
        const base64 = await FileSystem.readAsStringAsync(printUri, { encoding: FileSystem.EncodingType.Base64 });
        const prepared = await preparePrintPdf(lib, base64ToBytes(base64), {
          ...prepare,
          numbering: printNumbering ? (document) => applyNumbering(document, lib.StandardFonts, lib.rgb) : undefined,
        });
        if (!prepared.ok) throw new Error("EMPTY");
        const document = await lib.PDFDocument.load(prepared.bytes);
        for (let index = document.getPageCount() - 1; index >= 12; index -= 1) document.removePage(index);
        uri = `${FileSystem.cacheDirectory}PrintPilot-Preview-${Date.now()}.pdf`;
        await FileSystem.writeAsStringAsync(uri, bytesToBase64(await document.save()), { encoding: FileSystem.EncodingType.Base64 });
        if (cancelled) {
          void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
          return;
        }
        const ready = uri;
        setPrintPreviewUri((previous) => {
          if (previous) void FileSystem.deleteAsync(previous, { idempotent: true }).catch(() => undefined);
          return ready;
        });
      } catch {
        // No preview of the result (invalid range, very large file): the original stays on screen.
        if (!cancelled) setPrintPreviewUri(null);
      }
    }, 700);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKind, printUri, printAsset, printPages, printParity, printReverse, printPerSheet, printBooklet, printNumbering, numberFont, numberBold, numberFrom, numberTo, numberStart, numberMargin, numberSize, numberWhich, numberExclude, numberFormat, numberNumerals, numberColor, numberPosition, numberVertical, numberMirror]);

  // Live preview of the cut: the preview shows the pages that will be kept (the first ones), not the whole file.
  const [cutPreviewUri, setCutPreviewUri] = useState<string | null>(null);
  useEffect(() => {
    const chosen = cutFile && cutMode !== "crop" ? parsePageRanges(cutRanges, cutFile.pages) : null;
    if (previewKind !== "cut" || !cutFile || !chosen) {
      setCutPreviewUri((previous) => {
        if (previous) void FileSystem.deleteAsync(previous, { idempotent: true }).catch(() => undefined);
        return null;
      });
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      let uri: string | null = null;
      try {
        const pagesShown = cutPreviewRanges(chosen, 12);
        if (cutFile.large) {
          const bridge = await getMediaToolsBridge();
          if (!bridge?.extractPdfPages) throw new Error("NATIVE_UNAVAILABLE");
          uri = await bridge.extractPdfPages(cutFile.uri, pagesShown.map((range) => [range.from, range.to]));
        } else {
          const base64 = await FileSystem.readAsStringAsync(cutFile.uri, { encoding: FileSystem.EncodingType.Base64 });
          const [file] = await buildCutFiles({
            pdfLib: await loadPdfLib(),
            sourceBase64: base64,
            request: { mode: "keep", ranges: pagesShown },
            folder: FileSystem.cacheDirectory ?? "",
            stamp: Date.now(),
            writeBase64: (target, data) => FileSystem.writeAsStringAsync(target, data, { encoding: FileSystem.EncodingType.Base64 }),
          });
          uri = file ?? null;
        }
        if (cancelled || !uri) {
          if (uri) void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
          return;
        }
        const ready = uri;
        setCutPreviewUri((previous) => {
          if (previous) void FileSystem.deleteAsync(previous, { idempotent: true }).catch(() => undefined);
          return ready;
        });
      } catch {
        // Without a preview of the result the original file stays on screen.
        if (!cancelled) setCutPreviewUri(null);
      }
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKind, cutFile, cutMode, cutRanges]);

  // Live preview of the numbering: the real numbering is applied to (the first pages of) the chosen file
  // whenever a setting changes, and the result is what the preview shows.
  const [numberPreviewUri, setNumberPreviewUri] = useState<string | null>(null);
  const numberingSource = useRef<{ uri: string; bytes: Uint8Array } | null>(null);
  useEffect(() => {
    if (previewKind !== "numbering" || !numberingFile) {
      setNumberPreviewUri((previous) => {
        if (previous) void FileSystem.deleteAsync(previous, { idempotent: true }).catch(() => undefined);
        return null;
      });
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
        if (numberingSource.current?.uri !== numberingFile.uri) {
          const base64 = await FileSystem.readAsStringAsync(numberingFile.uri, { encoding: FileSystem.EncodingType.Base64 });
          numberingSource.current = { uri: numberingFile.uri, bytes: base64ToBytes(base64) };
        }
        const document = await PDFDocument.load(numberingSource.current.bytes);
        await applyNumbering(document, StandardFonts, rgb);
        // Only the first pages are kept for the preview, after numbering so "{t}" totals stay right.
        for (let index = document.getPageCount() - 1; index >= 12; index -= 1) document.removePage(index);
        const uri = `${FileSystem.cacheDirectory}PrintPilot-Preview-${Date.now()}.pdf`;
        await FileSystem.writeAsStringAsync(uri, bytesToBase64(await document.save()), { encoding: FileSystem.EncodingType.Base64 });
        if (cancelled) {
          void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
          return;
        }
        setNumberPreviewUri((previous) => {
          if (previous) void FileSystem.deleteAsync(previous, { idempotent: true }).catch(() => undefined);
          return uri;
        });
      } catch {
        if (!cancelled) setNumberPreviewUri(null);
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKind, numberingFile, numberFont, numberBold, numberFrom, numberTo, numberStart, numberMargin, numberSize, numberWhich, numberExclude, numberFormat, numberNumerals, numberColor, numberPosition, numberVertical, numberMirror]);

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
      const outputUri = toolOutputUri(FileSystem.documentDirectory ?? FileSystem.cacheDirectory, "Numbered", Date.now(), "pdf");
      updateProgress(t.progressSaving, 3);
      await FileSystem.writeAsStringAsync(
        outputUri,
        bytesToBase64(await document.save()),
        { encoding: FileSystem.EncodingType.Base64 },
      );
      recordToolResult("numbering", `${t.numberingSuccess}: ${selectedCount}`, [numberingFile.name], {
        title: t.numberingSuccess,
        detail: `${selectedCount} ${isArabic ? "صفحات" : "pages"}`,
        uri: outputUri,
        mimeType: "application/pdf",
      });
    } catch {
      setOperationProgress(null);
      showError(t.numberingFailed, t.coming);
    } finally {
      setProcessing(false);
    }
  };

  const extractImages = async (kind: "extract" | "pageimages" = "extract") => {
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
      setToolResults((current) => ({ ...current, [kind]: undefined }));
      setPreviewKind(kind);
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
      if (previewKind === "pageimages") {
        const pages = await renderPdfPagesToImages({
          lib: await loadPdfLib(),
          pdfBytes: sourceBytes,
          sourceUri: extractFile.uri,
          range: extractPages,
          directory: FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? "",
          stamp: Date.now(),
          renderPage: async (uri, pageIndex) => {
            const size = pageImageSize(pageImageSizeKey);
            const rendered = await generatePdfPageThumbnail(uri, pageIndex, { quality: 100, ...size });
            if (!rendered || pageImageFormat !== "jpeg") return rendered;
            // The renderer writes PNG; a JPG choice re-encodes each page natively (much smaller files).
            const bridge = await getMediaToolsBridge();
            if (!bridge) return rendered;
            const converted = await bridge.convertImage(rendered.uri, "jpeg", 90, 0);
            return { uri: converted.uri };
          },
          copyFile: (from, to) => FileSystem.copyAsync({ from, to }),
          onEach: () => updateProgress(t.progressSaving, 3),
        });
        if (!pages.ok) {
          setOperationProgress(null);
          showError(
            isArabic ? "نطاق الصفحات غير صالح" : "Invalid page range",
            rangeLimitMessage(extractPages, pages.total, isArabic) ??
              (isArabic ? `اكتب نطاقًا داخل ${pages.total} صفحة، مثل 1-3, 5.` : `Enter a range within ${pages.total} pages, such as 1-3, 5.`),
          );
          return;
        }
        const pageUris = pages.uris;
        const pageMime = pages.mimeType;
        recordToolResult("pageimages", `${t.extractSuccess}: ${pageUris.length}`, [extractFile.name], {
          title: isArabic ? "تم تحويل الصفحات إلى صور" : "Pages converted to images",
          detail: `${pageUris.length} ${pageMime === "image/jpeg" ? "JPG" : "PNG"}`,
          uri: pageUris[0],
          uris: pageUris,
          mimeType: pageMime,
        });
        return;
      }
      const extracted = await extractEmbeddedImages({
        lib: await loadPdfLib(),
        pdfBytes: sourceBytes,
        directory: FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? "",
        stamp: Date.now(),
        writeBase64: (uri, base64) => FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 }),
        onEach: () => updateProgress(t.progressSaving, 3),
        onlyPictures: true,
      });
      const outputUris = extracted.uris;
      if (!outputUris.length) {
        setOperationProgress(null);
        const reason = extracted.encrypted ? t.extractEncrypted : extracted.skipped ? t.extractUnsupported : extracted.ignored ? (isArabic ? "لا توجد صور واضحة؛ تم تجاهل علامات مائية وصور صغيرة أو متكررة." : "No clear pictures found; watermarks and small or repeated images were ignored.") : t.extractNone;
        showError(t.extractNone, reason);
        return;
      }
      const jpgCount = outputUris.filter((uri) => /\.jpe?g$/i.test(uri)).length;
      const pngCount = outputUris.length - jpgCount;
      const counts = [jpgCount ? `${jpgCount} JPG` : "", pngCount ? `${pngCount} PNG` : ""].filter(Boolean).join(" + ");
      recordToolResult("extract", `${t.extractSuccess}: ${outputUris.length}`, [extractFile.name], {
        title: t.extractSuccess,
        detail: [
          counts,
          extracted.skipped ? `${t.extractSkipped}: ${extracted.skipped}` : "",
          extracted.ignored ? (isArabic ? `تم تجاهل ${extracted.ignored} (علامة مائية أو صور صغيرة/متكررة)` : `${extracted.ignored} ignored (watermark or small/repeated images)`) : "",
        ].filter(Boolean).join(" · "),
        uri: outputUris[0],
        uris: outputUris,
        mimeType: /\.jpe?g$/i.test(outputUris[0]) ? "image/jpeg" : "image/png",
      });
    } catch (error) {
      setOperationProgress(null);
      // Show the real reason so a failure on a device can be reported and fixed.
      const reason = error instanceof Error ? error.message : String(error ?? "");
      showError(t.extractFailed, reason ? reason.slice(0, 200) : t.coming);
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
    target: TransferTarget,
    files: { uri: string; name: string; size?: number; mimeType?: string }[],
  ) => {
    if (!files.length) return;
    // Results come from other tools without a size; read the real one before any tool trusts it.
    const size = await resolveCutSize(files[0].uri, files[0].size);
    const first = { ...files[0], size: size ?? files[0].size };
    try {
      let numberingPages = 0;
      if (target === "numbering") {
        updateProgress(t.progressReading, 1);
        numberingPages = await countPdfPages(first.uri);
      }
      setMediaTool(null);
      setMediaInitialFiles([]);
      closeTool();
      if (target === "compress") {
        setMediaInitialFiles([first]);
        setMediaTool("compress");
      } else if (target === "cut") {
        await loadCutFile(first);
      } else if (target === "pages") {
        await loadPageEditorPdf(first);
      } else if (target === "extract" || target === "pageimages") {
        setExtractFile(first);
        setPreviewAsset(first);
        setSelectedFiles([first.name]);
        setToolResults((current) => ({ ...current, [target]: undefined }));
        setPreviewKind(target);
      } else if (target === "print") {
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
    } catch (error) {
      setOperationProgress(null);
      if (isCutCancelled(error)) return;
      const message = cutErrorCopy(error);
      showError(message.title, message.hint);
    }
  };

  const actionComing = () => showError(t.errorTitle, t.coming);
  const startTool = (kind: PreviewKind) => {
    setErrorMessage(null);
    setPreviewKind(kind);
  };
  const enterWorkspace = (next: Workspace) => {
    setWorkspace(next);
  };

  const workflowFiles: PickedAsset[] =
    previewKind === "merge" || previewKind === "images"
      ? pendingAssets
      : (previewKind === "extract" || previewKind === "pageimages") && extractFile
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
    extractPages,
    pageImageFormat,
    pageImageSize: pageImageSizeKey,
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
      case "extractPages": setExtractPages(String(value)); break;
      case "pageImageFormat": setPageImageFormat(value === "jpeg" ? "jpeg" : "png"); break;
      case "pageImageSize": setPageImageSizeKey(String(value)); break;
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
    if (previewKind === "extract" || previewKind === "pageimages") return extractImages(previewKind);
    if (previewKind === "numbering") return chooseNumberingFile();
    if (previewKind === "pages") return choosePageEditorPdf();
    if (previewKind === "cut") return chooseCutFile();
    if (previewKind === "print") return openPrintDialog();
  };
  const cutRangesParsed = cutFile ? parsePageRanges(cutRanges, cutFile.pages) : null;
  // A split over the file cap is not runnable: the panel explains why.
  const cutRangesUsable =
    Boolean(cutRangesParsed) && (cutMode !== "split" || (cutRangesParsed?.length ?? 0) <= MAX_SPLIT_FILES);
  const canRunWorkflow =
    previewKind === "merge"
      ? canMergePdfs(pendingAssets.length)
      : previewKind === "images"
        ? hasAtLeastFiles(pendingAssets.length)
        : previewKind === "extract" || previewKind === "pageimages"
          ? Boolean(extractFile)
          : previewKind === "numbering"
            ? Boolean(numberingFile)
            : previewKind === "pages"
              ? Boolean(pageEditorFile && pageEdits.length)
              : previewKind === "cut"
                ? Boolean(cutFile) &&
                  (cutMode === "crop" ? isValidCropRect(cropRect) : cutRangesUsable)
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
          hint={operationProgress.hint ?? ""}
          dismissLabel={t.progressDismiss}
          cancelLabel={t.cancel}
          onCancel={cutRunning ? requestCutCancel : undefined}
          onDismiss={() => setOperationProgress(null)}
        />
      ) : null}
      {dropActive ? (
        <View
          pointerEvents="none"
          testID="drop-overlay"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 50,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: `${colors.primary}33`,
            borderWidth: 3,
            borderStyle: "dashed",
            borderColor: colors.primary,
          }}
        >
          <Text style={{ color: colors.foreground, fontSize: 20, fontWeight: "900" }}>
            {isArabic ? "أفلت الملف هنا" : "Drop the file here"}
          </Text>
        </View>
      ) : null}
      <FileActionsSheet
        file={actionFile}
        isArabic={isArabic}
        colors={colors}
        onClose={() => setActionFile(null)}
        onShare={(file) => void openUriOutsideApp(file.uri, file.mimeType ?? "application/pdf")}
        onUseIn={(target, file) => void openResultInTool(target, [file])}
      />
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
          key={`${mediaTool}-${mediaInitialFiles[0]?.uri ?? ""}`}
          initialFiles={mediaInitialFiles}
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
          previewOverrideUri={previewKind === "numbering" ? numberPreviewUri : previewKind === "cut" ? cutPreviewUri : previewKind === "print" ? printPreviewUri : previewKind === "pages" ? pagesPreviewUri : previewKind === "merge" || previewKind === "images" ? buildPreviewUri : null}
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
          onOpenResultFile={(uri) => {
            const result = previewKind ? toolResults[previewKind] : undefined;
            setActionFile({ uri, name: uri.split("/").pop() ?? "file", mimeType: result?.mimeType });
          }}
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
      <View style={{ flex: 1, minHeight: 0 }}>
      <KeyboardScrollView
        style={styles.homeScrollView}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{
          paddingTop: 14,
          paddingBottom: 56,
          width: "100%",
          maxWidth: contentMaxWidth,
          alignSelf: "center",
        }}
      >
        <View style={[styles.topBar, { flexDirection: "row" }]}>
          <HeaderAvatar rtl={isArabic} />
          <View style={[styles.titlePill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.titlePillText, { color: colors.foreground }]}>{t.headerTitle}</Text>
          </View>
        </View>

        <View style={[styles.header, { alignItems: "flex-start" }]}>
          <View style={[styles.brandBlock, { alignItems: "flex-start" }]}>
            <Text style={[styles.eyebrow, { color: colors.muted }]}>{t.greeting}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={[styles.brandMark, { backgroundColor: colors.primaryFill }]}>
                <Icon name="print" color="#fff" size={20} />
              </View>
              <Text style={[styles.brandName, { color: colors.foreground }]}>{t.appName}</Text>
            </View>
            <Text style={[styles.subtitle, { color: colors.muted }]}>{t.subtitle}</Text>
          </View>
        </View>

        {errorMessage && (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: colors.error + "14",
                borderColor: colors.error + "55",
                flexDirection: "row",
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
          colors={colors}
          labels={{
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
              <PdfToolsPanel
                labels={{
                  merge: t.merge,
                  mergeHint: t.mergeHint,
                  images: t.images,
                  imagesHint: t.imagesHint,
                  extract: t.extract,
                  extractHint: t.extractHint,
                  pageImages: t.pageImages,
                  pageImagesHint: t.pageImagesHint,
                  numbering: t.numbering,
                  numberingHint: t.numberingHint,
                  pageEditor: t.pageEditor,
                  pageEditorHint: t.pageEditorHint,
                  cut: t.cutTool,
                  cutHint: t.cutToolHint,
                }}
                isArabic={isArabic}
                onStartTool={startTool}
                onOpenMediaTool={setMediaTool}
              />
            )}
            {workspace === "pdf" && numberingFile && (
              <PdfNumberingCard
                labels={{
                  numberingSettings: t.numberingSettings,
                  numberLeft: t.numberLeft,
                  numberCenter: t.numberCenter,
                  numberRight: t.numberRight,
                  advanced: t.advanced,
                  orientation: t.orientation,
                  numberTop: t.numberTop,
                  numberMiddle: t.numberMiddle,
                  numberBottom: t.numberBottom,
                  numberMargin: t.numberMargin,
                  numberSize: t.numberSize,
                  numberFrom: t.numberFrom,
                  numberTo: t.numberTo,
                  numberStart: t.numberStart,
                  numberWhich: t.numberWhich,
                  numberAll: t.numberAll,
                  numberOdd: t.numberOdd,
                  numberEven: t.numberEven,
                  numberNumerals: t.numberNumerals,
                  numberFont: t.numberFont,
                  numberBold: t.numberBold,
                  numberMirror: t.numberMirror,
                  runNumbering: t.runNumbering,
                }}
                isArabic={isArabic}
                file={numberingFile}
                values={{
                  format: numberFormat,
                  position: numberPosition,
                  vertical: numberVertical,
                  margin: numberMargin,
                  size: numberSize,
                  from: numberFrom,
                  to: numberTo,
                  start: numberStart,
                  which: numberWhich,
                  numerals: numberNumerals,
                  font: numberFont,
                  bold: numberBold,
                  mirror: numberMirror,
                }}
                onChange={(patch) => {
                  if (patch.format !== undefined) setNumberFormat(patch.format);
                  if (patch.position !== undefined) setNumberPosition(patch.position);
                  if (patch.vertical !== undefined) setNumberVertical(patch.vertical);
                  if (patch.margin !== undefined) setNumberMargin(patch.margin);
                  if (patch.size !== undefined) setNumberSize(patch.size);
                  if (patch.from !== undefined) setNumberFrom(patch.from);
                  if (patch.to !== undefined) setNumberTo(patch.to);
                  if (patch.start !== undefined) setNumberStart(patch.start);
                  if (patch.which !== undefined) setNumberWhich(patch.which);
                  if (patch.numerals !== undefined) setNumberNumerals(patch.numerals);
                  if (patch.font !== undefined) setNumberFont(patch.font);
                  if (patch.bold !== undefined) setNumberBold(patch.bold);
                  if (patch.mirror !== undefined) setNumberMirror(patch.mirror);
                }}
                onRun={numberPdf}
              />
            )}
            {workspace === "print" && (
              <PrintPanel
                labels={{
                  chooseFile: t.chooseFile,
                  printHint: t.printHint,
                  paper: t.paper,
                  portrait: t.portrait,
                  landscape: t.landscape,
                  duplex: t.duplex,
                  oneSided: t.oneSided,
                  advanced: t.advanced,
                  copies: t.copies,
                  pageRange: t.pageRange,
                  colorMode: t.colorMode,
                  color: t.color,
                  bw: t.bw,
                  scale: t.scale,
                  fitPage: t.fitPage,
                  actualSize: t.actualSize,
                  fillPage: t.fillPage,
                  duplexEdge: t.duplexEdge,
                  longEdge: t.longEdge,
                  shortEdge: t.shortEdge,
                  margins: t.margins,
                  collate: t.collate,
                  previewPrint: t.previewPrint,
                }}
                isArabic={isArabic}
                deviceSelector={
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
                }
                paperOptions={paperOptions}
                selectedPaper={selectedPaper}
                onSelectPaper={setSelectedPaper}
                paperName={paper.ar}
                weights={supportedPaperWeights}
                selectedWeight={selectedWeight}
                onSelectWeight={setSelectedWeight}
                orientation={orientation}
                onSelectOrientation={setOrientation}
                duplex={duplex}
                onToggleDuplex={() => setDuplex((value) => !value)}
                duplexEdge={duplexEdge}
                onChangeDuplexEdge={setDuplexEdge}
                copies={copies}
                onChangeCopies={setCopies}
                pages={printPages}
                onChangePages={setPrintPages}
                colorMode={colorMode}
                onChangeColorMode={setColorMode}
                scale={printScale}
                onChangeScale={setPrintScale}
                margins={printMargins}
                onChangeMargins={setPrintMargins}
                collate={printCollate}
                onToggleCollate={() => setPrintCollate((value) => !value)}
                onOpenTool={() => startTool("print")}
              />
            )}
            {workspace === "scan" && (
              <ScanPanel
                labels={{
                  diagnosisTitle: t.diagnosisTitle,
                  diagnosisReportShare: t.diagnosisReportShare,
                  diagnosisReportCopy: t.diagnosisReportCopy,
                  diagnosisHistoryClear: t.diagnosisHistoryClear,
                  importScans: t.importScans,
                  advanced: t.advanced,
                  scanSource: t.scanSource,
                  glass: t.glass,
                  adf: t.adf,
                  outputFormat: t.outputFormat,
                  scanDuplex: t.scanDuplex,
                  deskew: t.deskew,
                  removeBlanks: t.removeBlanks,
                  enabled: t.enabled,
                  disabled: t.disabled,
                  scannerSettings: t.scannerSettings,
                  dpi: t.dpi,
                  colorMode: t.colorMode,
                  scanColor: t.scanColor,
                  scanBw: t.scanBw,
                  scanReviewOpen: t.scanReviewOpen,
                  startScan: t.startScan,
                  fileNameLabel: t.fileNameLabel,
                  saveToDevice: t.saveToDevice,
                  shareFile: t.shareFile,
                }}
                isArabic={isArabic}
                deviceSelector={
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
                }
                reportCard={
                  scanReport ? (
                    <ScanReportCard
                      report={scanReport}
                      observations={scanReport.input.observations ?? {}}
                      onObservationsChange={(next) => updateScanReport((input) => ({ ...input, observations: next }))}
                      onCopy={() => { void copyScanReport(); }}
                      onShare={() => { void shareScanReport(); }}
                      colors={colors}
                      isArabic={isArabic}
                    />
                  ) : null
                }
                discovering={discovering}
                onRunDiagnosis={() => { void runFullDiagnosis(); }}
                hasDiagnosisReport={Boolean(diagnosisReportUri)}
                onShareDiagnosis={() => { void shareDiagnosisReport(); }}
                onCopyDiagnosis={() => { void copyDiagnosisReport(); }}
                onClearDiagnosisHistory={clearDiagnosticHistory}
                processing={processing}
                onImportScans={() => { void importScanImages(); }}
                source={scannerSource}
                onSelectSource={(source) => {
                  setScannerSource(source);
                  setScannerAdf(source === "adf");
                }}
                format={scannerFormat}
                onChangeFormat={setScannerFormat}
                duplex={scannerDuplex}
                onToggleDuplex={() => setScannerDuplex((value) => !value)}
                deskew={scannerDeskew}
                onToggleDeskew={() => setScannerDeskew((value) => !value)}
                removeBlanks={scannerBlankPages}
                onToggleRemoveBlanks={() => setScannerBlankPages((value) => !value)}
                dpi={scannerDpi}
                onChangeDpi={setScannerDpi}
                color={scannerColor}
                onChangeColor={setScannerColor}
                adf={scannerAdf}
                pageCount={scanPages.length}
                reviewOpen={scanReviewOpen}
                onOpenReview={() => setScanReviewOpen(true)}
                hasTarget={Boolean(selectedScanTarget)}
                onStartScan={() => { void startScan(); }}
                result={scanResult}
                fileName={scanName}
                onChangeFileName={setScanName}
                onSave={() => { if (scanResult) void saveResultFile(scanResult, scanName); }}
                onShare={() => { if (scanResult) shareResultFile(scanResult, scanName); }}
                transferTargets={workflowTransferTargets("scan", scanResult)}
                onUseIn={(target) => {
                  const uris = scanResult?.uris?.length ? scanResult.uris : scanResult?.uri ? [scanResult.uri] : [];
                  void openResultInTool(
                    target,
                    uris.map((uri) => ({ uri, name: uri.split("/").pop() ?? "scan", mimeType: scanResult?.mimeType })),
                  );
                }}
              />
            )}
            {workspace === "id" && (
              <IdCardPanel
                labels={{
                  wizard: t.idWizard,
                  wizardHint: t.idWizardHint,
                  front: t.idFront,
                  back: t.idBack,
                  advanced: t.advanced,
                  size: t.idSize,
                  fit: t.idFit,
                  actual: t.idActual,
                  margin: t.idMargin,
                  copies: t.copies,
                  quality: t.quality,
                  standard: t.standard,
                  high: t.high,
                  preview: t.previewId,
                  makePdf: t.makeIdPdf,
                }}
                size={idSize}
                onChangeSize={setIdSize}
                margin={idMargin}
                onChangeMargin={setIdMargin}
                copies={idCopies}
                onChangeCopies={setIdCopies}
                quality={idQuality}
                onChangeQuality={setIdQuality}
                frontUri={idFrontUri}
                backUri={idBackUri}
                onOpenTool={() => startTool("id")}
              />
            )}
            {workspace === "results" && (
              <ResultsPanel
                tasks={tasks}
                emptyLabel={t.noResults}
                recent={{
                  title: t.recentFilesTitle,
                  emptyLabel: t.storageEmpty,
                  items: recentFiles.map((file) => ({
                    key: file.name,
                    ...describeOutput(file, isArabic),
                    onPress: () => {
                      setActionFile({
                        uri: `${FileSystem.documentDirectory}${file.name}`,
                        name: file.name,
                        size: file.size,
                        mimeType: outputMimeType(file.name),
                      });
                    },
                  })),
                }}
                storage={{
                  title: t.storageTitle,
                  summary: storageInfo && storageInfo.count > 0 ? `${storageInfo.count} ${t.storageFiles} · ${formatBytes(storageInfo.bytes)}` : t.storageEmpty,
                  cleanLabel: t.storageClean,
                  cleanHint: t.storageCleanHint,
                  onClean: () => {
                    void cleanOldOutputs();
                  },
                }}
                backup={{
                  createTitle: t.backup,
                  createHint: t.backupHint,
                  onCreate: createLocalBackup,
                  restoreTitle: t.restoreBackup,
                  restoreHint: t.restoreHint,
                  onRestore: () => {
                    void restoreLocalBackup();
                  },
                }}
              />
            )}
            {workspace === "ai" && (
              <SmartPanel
                title={t.smart}
                hint={t.smartHint}
                placeholder={t.placeholder}
                executeLabel={t.execute}
                command={command}
                onChangeCommand={setCommand}
                onExecute={actionComing}
              />
            )}
          </View>
        )}
      </KeyboardScrollView>
      </View>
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
