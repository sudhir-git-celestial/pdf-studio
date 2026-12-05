import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import ReactCrop, { type Crop, type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import {
  Alert,
  AppBar,
  Badge,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Button,
  Checkbox,
  Chip,
  Drawer,
  FormControlLabel,
  IconButton,
  LinearProgress,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import DeleteForeverOutlinedIcon from '@mui/icons-material/DeleteForeverOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import HelpOutlineOutlinedIcon from '@mui/icons-material/HelpOutlineOutlined';
import TuneIcon from '@mui/icons-material/Tune';
import FolderCopyOutlinedIcon from '@mui/icons-material/FolderCopyOutlined';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import BrushOutlinedIcon from '@mui/icons-material/BrushOutlined';
import PhotoSizeSelectLargeOutlinedIcon from '@mui/icons-material/PhotoSizeSelectLargeOutlined';
import {
  ApiError,
  deleteAllSessionFiles,
  deleteImageToolsFile,
  getImageToolsDownloadUrl,
  previewImageTools,
  processImageTools,
  sendImageToolsToImageStudio,
  sendImageToolsToPdf,
  uploadImageToolsFiles,
} from '../../api/client';
import { useEditorStore } from '../../store/useEditorStore';
import type {
  ImageToolsCompressState,
  ImageToolsCustomPreset,
  ImageToolsItem,
  ImageToolsPreviewResult,
  ImageToolsProcessResult,
  ImageToolsTabId,
  ImageToolsTransformState,
} from '../../types';
import { AppModeTabs } from '../AppModeTabs';
import { FooterNotice } from '../FooterNotice';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { CompressTabPanel, formatBytesCompact } from './CompressTabPanel';
import { CROP_RATIOS, ResizeCropTabPanel } from './ResizeCropTabPanel';

const PREFS_STORAGE_KEY = 'pdf-studio-image-tools-prefs-v1';
const CUSTOM_PRESETS_KEY = 'pdf-studio-image-tools-presets-v1';
const ACCEPTED_IMAGE_TOOLS_TYPES =
  '.jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff,.gif,.heic,.heif,.avif,.ico,image/*';

const DEFAULT_COMPRESS_STATE: ImageToolsCompressState = {
  mode: 'target',
  range_mode: 'under',
  target_unit: 'KB',
  target_max_val: 100,
  target_min_val: 75,
  quality: 82,
  preset: 'web',
  min_quality: 30,
  subsampling: '4:2:0',
  progressive: true,
  optimize: true,
  strip_exif: true,
  max_longest_side: '',
  png_dither: true,
  oxipng_optimize: true,
  pad_to_min: false,
  output_format: 'auto',
};

const DEFAULT_TRANSFORM_STATE: ImageToolsTransformState = {
  crop_box: null,
  crop_unit: 'norm',
  rotate_deg: 0,
  straighten_deg: 0,
  flip_h: false,
  flip_v: false,
  resize_mode: 'none',
  resize_width: '',
  resize_height: '',
  resize_percent: 100,
  longest_side: '',
  shortest_side: '',
  lock_aspect: true,
  fit_mode: 'stretch',
  bg_color: '#ffffff',
  resample: 'lanczos',
  sharpen: 0,
  dpi: '',
};

interface FileWorkEntry {
  original: ImageToolsItem;
  processed: ImageToolsProcessResult | null;
}

function loadSavedCompressPrefs(): ImageToolsCompressState {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_COMPRESS_STATE;
    return { ...DEFAULT_COMPRESS_STATE, ...(JSON.parse(raw) as Partial<ImageToolsCompressState>) };
  } catch {
    return DEFAULT_COMPRESS_STATE;
  }
}

function loadSavedCustomPresets(): ImageToolsCustomPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function ImageToolsWorkspace() {
  const isMobile = useMediaQuery('(max-width:899px)');
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const themeMode = useEditorStore((s) => s.themeMode);
  const toggleTheme = useEditorStore((s) => s.toggleTheme);
  const setHelpOpen = useEditorStore((s) => s.setHelpOpen);
  const setWorkspaceMode = useEditorStore((s) => s.setWorkspaceMode);
  const loadInitialVersion = useEditorStore((s) => s.loadInitialVersion);
  const setPendingStudioImage = useEditorStore((s) => s.setPendingStudioImage);
  const resetDocument = useEditorStore((s) => s.resetDocument);
  const showToast = useEditorStore((s) => s.showToast);
  const activeTab = useEditorStore((s) => s.imageToolsTab);
  const setActiveTab = useEditorStore((s) => s.setImageToolsTab);

  const [entries, setEntries] = useState<FileWorkEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);

  const [keepAnimation, setKeepAnimation] = useState(false);
  const [keepExif, setKeepExif] = useState(false);
  const [keepUntilDeleted, setKeepUntilDeleted] = useState(false);

  const [compressState, setCompressState] = useState<ImageToolsCompressState>(loadSavedCompressPrefs);
  const [transformState, setTransformState] = useState<ImageToolsTransformState>(DEFAULT_TRANSFORM_STATE);
  const [aspectId, setAspectId] = useState<string>('free');
  const [combinedTargetEnabled, setCombinedTargetEnabled] = useState(false);
  const [customPresets, setCustomPresets] = useState<ImageToolsCustomPreset[]>(loadSavedCustomPresets);

  const [previewResult, setPreviewResult] = useState<ImageToolsPreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [cropUi, setCropUi] = useState<Crop | undefined>(undefined);

  const [mobileQueueOpen, setMobileQueueOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const lastProcessedSigRef = useRef<string | null>(null);

  const currentEntry = useMemo(
    () => entries.find((e) => e.original.image_id === selectedId) ?? entries[0] ?? null,
    [entries, selectedId],
  );
  const activeItem = currentEntry ? currentEntry.processed ?? currentEntry.original : null;

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(compressState));
    } catch {
      // ignore
    }
  }, [compressState]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(customPresets));
    } catch {
      // ignore
    }
  }, [customPresets]);

  // Sync numeric crop box into visual ReactCrop overlay cleanly
  useEffect(() => {
    if (!currentEntry || !transformState.crop_box) {
      setCropUi(undefined);
      return;
    }
    const iw = currentEntry.original.width;
    const ih = currentEntry.original.height;
    const cb = transformState.crop_box;
    const pct: PercentCrop =
      transformState.crop_unit === 'px'
        ? {
            unit: '%',
            x: (cb.x / Math.max(1, iw)) * 100,
            y: (cb.y / Math.max(1, ih)) * 100,
            width: (cb.width / Math.max(1, iw)) * 100,
            height: (cb.height / Math.max(1, ih)) * 100,
          }
        : {
            unit: '%',
            x: cb.x * 100,
            y: cb.y * 100,
            width: cb.width * 100,
            height: cb.height * 100,
          };
    setCropUi(pct);
  }, [currentEntry, transformState.crop_box, transformState.crop_unit]);

  const buildPayload = useCallback(
    (sourceImageId: string) => {
      const mult = compressState.target_unit === 'MB' ? 1024 * 1024 : 1024;
      const maxBytes = Math.max(5 * 1024, Math.min(20 * 1024 * 1024, Math.round(compressState.target_max_val * mult)));
      const minBytes =
        compressState.mode === 'target' && compressState.range_mode === 'between'
          ? Math.max(1024, Math.min(maxBytes, Math.round(compressState.target_min_val * mult)))
          : null;

      const isResizeCrop = activeTab === 'resize-crop';
      const applyCompress = activeTab === 'compress' || (isResizeCrop && combinedTargetEnabled);

      return {
        image_id: sourceImageId,
        apply_transform: isResizeCrop,
        apply_compress: applyCompress,
        transform: {
          crop_box: transformState.crop_box,
          crop_unit: transformState.crop_unit,
          rotate_deg: transformState.rotate_deg,
          straighten_deg: transformState.straighten_deg,
          flip_h: transformState.flip_h,
          flip_v: transformState.flip_v,
          resize_mode: transformState.resize_mode,
          resize_width: transformState.resize_width === '' ? null : Number(transformState.resize_width),
          resize_height: transformState.resize_height === '' ? null : Number(transformState.resize_height),
          resize_percent: transformState.resize_percent,
          longest_side: transformState.longest_side === '' ? null : Number(transformState.longest_side),
          shortest_side: transformState.shortest_side === '' ? null : Number(transformState.shortest_side),
          lock_aspect: transformState.lock_aspect,
          fit_mode: transformState.fit_mode,
          bg_color: transformState.bg_color,
          resample: transformState.resample,
          sharpen: transformState.sharpen,
          dpi: transformState.dpi === '' ? null : Number(transformState.dpi),
        },
        compress: {
          mode: isResizeCrop && combinedTargetEnabled ? 'target' : compressState.mode,
          min_bytes: minBytes,
          max_bytes: maxBytes,
          quality: compressState.quality,
          preset: compressState.mode === 'preset' ? compressState.preset : null,
          min_quality: compressState.min_quality,
          subsampling: compressState.subsampling,
          progressive: compressState.progressive,
          optimize: compressState.optimize,
          strip_exif: compressState.strip_exif,
          max_longest_side:
            compressState.max_longest_side === '' ? null : Number(compressState.max_longest_side),
          png_dither: compressState.png_dither,
          oxipng_optimize: compressState.oxipng_optimize,
          pad_to_min: compressState.pad_to_min,
          output_format: compressState.output_format,
        },
      };
    },
    [activeTab, combinedTargetEnabled, compressState, transformState],
  );

  // Debounced live reduced-resolution preview whenever Compress / Resize-Crop inputs change
  useEffect(() => {
    if (!currentEntry || (activeTab !== 'compress' && activeTab !== 'resize-crop')) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        setPreviewLoading(true);
        const res = await previewImageTools(
          buildPayload(currentEntry.original.image_id),
          controller.signal,
        );
        setPreviewResult(res);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          // Non-fatal preview error
        }
      } finally {
        setPreviewLoading(false);
      }
    }, 240);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [currentEntry, activeTab, buildPayload]);

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;
      try {
        setBusyMessage(`Uploading ${files.length} image(s)...`);
        const res = await uploadImageToolsFiles(files, {
          keepExif,
          keepAnimation,
          keepUntilDeleted,
        });
        setEntries((prev) => [
          ...prev,
          ...res.items.map((item) => ({ original: item, processed: null })),
        ]);
        if (!selectedId && res.items[0]) {
          setSelectedId(res.items[0].image_id);
        }
        showToast(`Loaded ${res.items.length} image(s) in Image Tools.`, 'success');
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Image upload failed.', 'error');
      } finally {
        setBusyMessage(null);
      }
    },
    [keepAnimation, keepExif, keepUntilDeleted, selectedId, showToast],
  );

  const handleProcessCurrent = useCallback(async (): Promise<ImageToolsProcessResult | null> => {
    if (!currentEntry) return null;
    const payload = buildPayload(currentEntry.original.image_id);
    const sig = JSON.stringify(payload);
    try {
      setBusyMessage('Processing full-resolution image...');
      const result = await processImageTools(payload);
      lastProcessedSigRef.current = sig;
      setEntries((prev) =>
        prev.map((e) =>
          e.original.image_id === currentEntry.original.image_id
            ? { ...e, processed: result }
            : e,
        ),
      );
      showToast(result.note || 'Image processed successfully.', result.blur_warning ? 'warning' : 'success');
      return result;
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Processing failed.', 'error');
      return null;
    } finally {
      setBusyMessage(null);
    }
  }, [buildPayload, currentEntry, showToast]);

  const handleDownloadCurrent = useCallback(async () => {
    if (!currentEntry) return;
    const sig = JSON.stringify(buildPayload(currentEntry.original.image_id));
    const alreadyFresh = Boolean(currentEntry.processed && lastProcessedSigRef.current === sig);
    const processed = alreadyFresh
      ? currentEntry.processed!
      : (await handleProcessCurrent()) ?? currentEntry.processed ?? currentEntry.original;
    const url =
      'signed_download_url' in processed && typeof processed.signed_download_url === 'string' && processed.signed_download_url
        ? `/api${processed.signed_download_url.replace(/^\/api/, '')}`
        : getImageToolsDownloadUrl(processed.image_id, false, processed.display_name);
    const link = document.createElement('a');
    link.href = url;
    link.download = processed.display_name || `output.${processed.ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }, [buildPayload, currentEntry, handleProcessCurrent]);

  const handleRemoveFile = async (imageId: string) => {
    try {
      await deleteImageToolsFile(imageId);
    } catch {
      // Ignore if already expired
    }
    setEntries((prev) => {
      const next = prev.filter((e) => e.original.image_id !== imageId);
      if (selectedId === imageId) {
        setSelectedId(next[0]?.original.image_id ?? null);
      }
      return next;
    });
  };

  const handleDeleteAllNow = async () => {
    if (deletingAll) return;
    setDeletingAll(true);
    try {
      await queryClient.cancelQueries();
      await deleteAllSessionFiles();
      queryClient.clear();
      setEntries([]);
      setSelectedId(null);
      setPreviewResult(null);
      resetDocument();
      showToast('All session files permanently deleted.', 'success');
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'INVALID_SESSION' || err.code === 'FILE_NOT_FOUND')) {
        queryClient.clear();
        setEntries([]);
        setSelectedId(null);
        setPreviewResult(null);
        resetDocument();
        showToast('All uploaded files cleared.', 'info');
        return;
      }
      showToast(err instanceof ApiError ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeletingAll(false);
    }
  };

  const handleSendToPdf = async () => {
    if (!activeItem) return;
    try {
      setBusyMessage('Converting image to PDF...');
      const pdfVer = await sendImageToolsToPdf(activeItem.image_id);
      loadInitialVersion(pdfVer, activeItem.display_name || 'image.pdf');
      showToast('Opened image in PDF Editor.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Conversion failed.', 'error');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleOpenInStudio = async () => {
    if (!activeItem) return;
    try {
      setBusyMessage('Sending to Image Studio...');
      const studioVer = await sendImageToolsToImageStudio(activeItem.image_id);
      setPendingStudioImage(studioVer);
      setWorkspaceMode('image');
      showToast('Opened image in Image Studio.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not open in Image Studio.', 'error');
    } finally {
      setBusyMessage(null);
    }
  };

  const activeTelemetry = useMemo(() => {
    if (previewResult) return previewResult;
    if (currentEntry?.processed) return currentEntry.processed;
    return null;
  }, [currentEntry, previewResult]);

  const activeAspect = CROP_RATIOS.find((r) => r.id === aspectId)?.ratio;

  const fileQueueContent = (
    <Stack spacing={1} sx={{ p: 1.25, height: '100%' }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="subtitle2" fontWeight={700}>
          Files ({entries.length})
        </Typography>
        <Button
          size="small"
          variant="outlined"
          onClick={() => fileInputRef.current?.click()}
          sx={{ minHeight: 36 }}
        >
          Add
        </Button>
      </Stack>

      <List dense sx={{ flex: 1, overflowY: 'auto', p: 0 }} data-testid="image-tools-file-list">
        {entries.map((entry) => {
          const disp = entry.processed ?? entry.original;
          const isSel = currentEntry?.original.image_id === entry.original.image_id;
          return (
            <ListItemButton
              key={entry.original.image_id}
              selected={isSel}
              data-testid={`image-tools-file-${entry.original.image_id}`}
              onClick={() => {
                setSelectedId(entry.original.image_id);
                if (isMobile) setMobileQueueOpen(false);
              }}
              sx={{ borderRadius: 1.5, mb: 0.75, border: 1, borderColor: isSel ? 'primary.main' : 'divider', gap: 1, alignItems: 'center' }}
            >
              <Box
                component="img"
                src={getImageToolsDownloadUrl(disp.image_id, true)}
                alt="Thumbnail"
                sx={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 1, flexShrink: 0 }}
              />
              <ListItemText
                primary={disp.display_name || `image.${disp.ext}`}
                primaryTypographyProps={{ noWrap: true, variant: 'caption', fontWeight: 700 }}
                secondary={`${disp.width}×${disp.height} • ${formatBytesCompact(disp.size_bytes)} • ${disp.ext.toUpperCase()}`}
                secondaryTypographyProps={{ noWrap: true, variant: 'caption', fontSize: '0.7rem' }}
              />
              <IconButton
                size="small"
                aria-label="Remove image"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleRemoveFile(entry.original.image_id);
                }}
                sx={{ minWidth: 36, minHeight: 36 }}
              >
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </ListItemButton>
          );
        })}
      </List>
    </Stack>
  );

  const rightPanelContent = (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Tabs
        value={activeTab}
        onChange={(_, val: ImageToolsTabId) => setActiveTab(val)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ borderBottom: 1, borderColor: 'divider', minHeight: 44 }}
      >
        <Tab value="compress" label="Compress" data-testid="image-tools-tab-compress" sx={{ minHeight: 44, minWidth: 44 }} />
        <Tab value="resize-crop" label="Resize/Crop" data-testid="image-tools-tab-resize-crop" sx={{ minHeight: 44, minWidth: 44 }} />
        <Tab value="convert" label="Convert" data-testid="image-tools-tab-convert" sx={{ minHeight: 44, minWidth: 44 }} />
        <Tab value="batch" label="Batch" data-testid="image-tools-tab-batch" sx={{ minHeight: 44, minWidth: 44 }} />
      </Tabs>

      <Box sx={{ flex: 1, overflowY: 'auto', p: 1.5 }}>
        {activeTab === 'compress' && currentEntry && (
          <CompressTabPanel
            value={compressState}
            onChange={setCompressState}
            telemetry={activeTelemetry}
            sourceExt={currentEntry.original.ext}
          />
        )}

        {activeTab === 'resize-crop' && currentEntry && (
          <ResizeCropTabPanel
            imageWidth={currentEntry.original.width}
            imageHeight={currentEntry.original.height}
            transform={transformState}
            onChangeTransform={setTransformState}
            aspectId={aspectId}
            onChangeAspectId={setAspectId}
            combinedTargetEnabled={combinedTargetEnabled}
            onToggleCombinedTarget={setCombinedTargetEnabled}
            compressState={compressState}
            onChangeCompressState={setCompressState}
            customPresets={customPresets}
            onSaveCustomPreset={(p) => setCustomPresets((prev) => [...prev, p])}
            onDeleteCustomPreset={(id) => setCustomPresets((prev) => prev.filter((x) => x.id !== id))}
            telemetry={activeTelemetry}
          />
        )}

        {(activeTab === 'convert' || activeTab === 'batch') && (
          <Paper variant="outlined" sx={{ p: 2, textAlign: 'center', borderRadius: 2 }} data-testid={`coming-soon-${activeTab}`}>
            <Typography variant="subtitle1" fontWeight={700} gutterBottom>
              {activeTab === 'convert' ? 'Format Converter' : 'Batch Processor'} — Coming Soon (Part B)
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {activeTab === 'convert'
                ? 'Full format matrix, JPG↔JPEG lossless extension swap, multi-size ICO, and Images ↔ PDF will unlock in Part B.'
                : 'Up to 100-file batch pipelines with naming templates and streamed ZIP downloads will unlock in Part B.'}
            </Typography>
          </Paper>
        )}

        {!currentEntry && (activeTab === 'compress' || activeTab === 'resize-crop') && (
          <Alert severity="info">Upload one or more images to start.</Alert>
        )}
      </Box>

      {currentEntry && (activeTab === 'compress' || activeTab === 'resize-crop') && (
        <Stack spacing={1} sx={{ p: 1.5, borderTop: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              fullWidth
              disabled={Boolean(busyMessage)}
              data-testid="image-tools-process-btn"
              onClick={() => void handleProcessCurrent()}
              sx={{ minHeight: 44 }}
            >
              Apply
            </Button>
            <Button
              variant="contained"
              fullWidth
              startIcon={<DownloadOutlinedIcon />}
              disabled={Boolean(busyMessage)}
              data-testid="image-tools-download-btn"
              onClick={() => void handleDownloadCurrent()}
              sx={{ minHeight: 44 }}
            >
              Download
            </Button>
          </Stack>
          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              variant="text"
              startIcon={<BrushOutlinedIcon />}
              onClick={() => void handleOpenInStudio()}
              data-testid="image-tools-open-studio-btn"
              fullWidth
              sx={{ minHeight: 40 }}
            >
              Image Studio
            </Button>
            <Button
              size="small"
              variant="text"
              startIcon={<PictureAsPdfOutlinedIcon />}
              onClick={() => void handleSendToPdf()}
              data-testid="image-tools-to-pdf-btn"
              fullWidth
              sx={{ minHeight: 40 }}
            >
              Send to PDF
            </Button>
          </Stack>
          {entries.length > 1 && (
            <Button
              size="small"
              variant="outlined"
              startIcon={<ContentCopyIcon />}
              onClick={() => {
                try {
                  localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(compressState));
                } catch {
                  // ignore
                }
                showToast(`Settings saved for all ${entries.length} queued images.`, 'info');
              }}
              sx={{ minHeight: 38 }}
            >
              Copy settings to all files
            </Button>
          )}
        </Stack>
      )}
    </Box>
  );

  return (
    <Box
      data-testid="image-tools-workspace"
      sx={{
        height: '100dvh',
        maxWidth: '100vw',
        overflowX: 'clip',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_IMAGE_TOOLS_TYPES}
        data-testid="image-tools-upload-input"
        hidden
        onChange={(e) => {
          if (e.target.files) void handleUploadFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Responsive Navbar */}
      <AppBar position="static" color="inherit" elevation={0} sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Toolbar sx={{ gap: { xs: 0.5, sm: 1 }, minHeight: 54, px: { xs: 0.75, sm: 2 }, flexWrap: 'wrap' }}>
          <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mr: { xs: 'auto', md: 1 } }}>
            <PhotoSizeSelectLargeOutlinedIcon color="primary" fontSize="small" />
            <Typography variant="subtitle1" fontWeight={700} noWrap>
              Image Tools
            </Typography>
          </Stack>

          <AppModeTabs />

          <Box sx={{ flex: 1, display: { xs: 'none', lg: 'block' } }} />

          <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap">
            <Button
              size="small"
              variant="outlined"
              startIcon={<CloudUploadOutlinedIcon />}
              data-testid="image-tools-add-btn"
              onClick={() => fileInputRef.current?.click()}
              sx={{ minHeight: 40 }}
            >
              {isMobile ? 'Add' : 'Upload Images'}
            </Button>

            {entries.length > 0 && (
              <>
                <Tooltip title="Download processed image">
                  <IconButton
                    size="small"
                    color="primary"
                    aria-label="Download processed image"
                    data-testid="image-tools-topbar-download-btn"
                    onClick={() => void handleDownloadCurrent()}
                    sx={{ minWidth: 44, minHeight: 44 }}
                  >
                    <DownloadOutlinedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Delete all session files now">
                  <IconButton
                    size="small"
                    color="error"
                    aria-label="Delete my files now"
                    data-testid="delete-now-btn"
                    disabled={deletingAll}
                    onClick={() => void handleDeleteAllNow()}
                    sx={{ minWidth: 44, minHeight: 44 }}
                  >
                    <DeleteForeverOutlinedIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </>
            )}

            <Tooltip title={themeMode === 'light' ? 'Dark mode' : 'Light mode'}>
              <IconButton
                size="small"
                aria-label="Toggle theme"
                onClick={toggleTheme}
                sx={{ minWidth: 44, minHeight: 44 }}
              >
                {themeMode === 'light' ? <DarkModeOutlinedIcon fontSize="small" /> : <LightModeOutlinedIcon fontSize="small" />}
              </IconButton>
            </Tooltip>
            <Tooltip title="Help & Feature Guide">
              <IconButton
                size="small"
                aria-label="Help"
                onClick={() => setHelpOpen(true)}
                sx={{ minWidth: 44, minHeight: 44 }}
              >
                <HelpOutlineOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Toolbar>
        {busyMessage && <LinearProgress />}
      </AppBar>

      {/* Main 3-Pane Responsive Body */}
      {entries.length === 0 ? (
        <Box
          sx={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            p: { xs: 2, sm: 4 },
            overflowY: 'auto',
          }}
        >
          <Paper
            elevation={dragging ? 6 : 2}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleUploadFiles(e.dataTransfer.files);
            }}
            sx={{
              width: '100%',
              maxWidth: 600,
              p: { xs: 3, sm: 4.5 },
              textAlign: 'center',
              border: 2,
              borderStyle: 'dashed',
              borderColor: dragging ? 'primary.main' : 'divider',
              borderRadius: 3,
              transition: 'border-color 180ms ease, transform 180ms ease',
            }}
          >
            <PhotoSizeSelectLargeOutlinedIcon color="primary" sx={{ fontSize: 52, mb: 1 }} />
            <Typography variant="h5" fontWeight={700} gutterBottom>
              Image Tools (Local &amp; Private)
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
              Compress to any exact KB/MB target size, crop &amp; resize with live SSIM preview. Max 25 MB &amp; 50 MP per file. Runs 100% locally.
            </Typography>

            <Button
              variant="contained"
              size="large"
              startIcon={<CloudUploadOutlinedIcon />}
              data-testid="image-tools-choose-btn"
              onClick={() => fileInputRef.current?.click()}
              sx={{ minHeight: 48, px: 4 }}
            >
              Choose Image(s)
            </Button>

            <Stack direction="row" spacing={1} flexWrap="wrap" justifyContent="center" sx={{ mt: 2 }}>
              <FormControlLabel
                control={<Checkbox size="small" checked={keepAnimation} onChange={(e) => setKeepAnimation(e.target.checked)} />}
                label={<Typography variant="caption">Keep GIF/WebP animation</Typography>}
              />
              <FormControlLabel
                control={<Checkbox size="small" checked={keepExif} onChange={(e) => setKeepExif(e.target.checked)} />}
                label={<Typography variant="caption">Keep non-GPS EXIF</Typography>}
              />
              <FormControlLabel
                control={<Checkbox size="small" checked={keepUntilDeleted} onChange={(e) => setKeepUntilDeleted(e.target.checked)} />}
                label={<Typography variant="caption">Keep locally until deleted</Typography>}
              />
            </Stack>

            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap justifyContent="center" sx={{ mt: 2 }}>
              {['JPG / JPEG', 'PNG', 'WebP', 'HEIC / HEIF', 'AVIF', 'BMP', 'TIFF', 'GIF', 'ICO'].map((f) => (
                <Chip key={f} label={f} size="small" variant="outlined" />
              ))}
            </Stack>
          </Paper>
        </Box>
      ) : (
        <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>
          {/* Desktop Left File List */}
          {!isMobile && (
            <Box
              sx={{
                width: 240,
                borderRight: 1,
                borderColor: 'divider',
                bgcolor: 'background.paper',
                overflowY: 'auto',
              }}
            >
              {fileQueueContent}
            </Box>
          )}

          {/* Center Preview / Interactive Crop Area */}
          <Box
            sx={{
              flex: 1,
              minWidth: 0,
              p: { xs: 1.5, sm: 2.5 },
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              overflowY: 'auto',
              gap: 1.5,
              position: 'relative',
            }}
          >
            {previewLoading && !previewResult && (
              <Skeleton variant="rounded" width="85%" height={320} sx={{ maxWidth: 680 }} />
            )}

            {currentEntry && activeTab === 'compress' && (
              <BeforeAfterSlider
                beforeUrl={getImageToolsDownloadUrl(currentEntry.original.image_id, true)}
                afterUrl={previewResult?.preview_data_url ?? null}
                beforeLabel={`Original (${formatBytesCompact(currentEntry.original.size_bytes)})`}
                afterLabel={
                  activeTelemetry
                    ? `${activeTelemetry.ext.toUpperCase()} (${formatBytesCompact(activeTelemetry.size_bytes)})`
                    : 'Preview'
                }
              />
            )}

            {currentEntry && activeTab === 'resize-crop' && (
              <Box
                tabIndex={0}
                onKeyDown={(e) => {
                  if (!transformState.crop_box) return;
                  const step = e.shiftKey ? 10 : 2;
                  const iw = currentEntry.original.width;
                  const ih = currentEntry.original.height;
                  const cur =
                    transformState.crop_unit === 'px'
                      ? transformState.crop_box
                      : {
                          x: Math.round(transformState.crop_box.x * iw),
                          y: Math.round(transformState.crop_box.y * ih),
                          width: Math.round(transformState.crop_box.width * iw),
                          height: Math.round(transformState.crop_box.height * ih),
                        };
                  let nx = cur.x;
                  let ny = cur.y;
                  if (e.key === 'ArrowLeft') nx -= step;
                  else if (e.key === 'ArrowRight') nx += step;
                  else if (e.key === 'ArrowUp') ny -= step;
                  else if (e.key === 'ArrowDown') ny += step;
                  else return;
                  e.preventDefault();
                  setTransformState((prev) => ({
                    ...prev,
                    crop_unit: 'px',
                    crop_box: {
                      x: Math.max(0, Math.min(iw - cur.width, nx)),
                      y: Math.max(0, Math.min(ih - cur.height, ny)),
                      width: cur.width,
                      height: cur.height,
                    },
                  }));
                }}
                sx={{
                  maxWidth: '100%',
                  maxHeight: '100%',
                  outline: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 1,
                }}
                data-testid="interactive-crop-stage"
              >
                <ReactCrop
                  crop={cropUi}
                  aspect={activeAspect}
                  onChange={(_, pctCrop) => {
                    setCropUi(pctCrop);
                    const iw = currentEntry.original.width;
                    const ih = currentEntry.original.height;
                    setTransformState((prev) => ({
                      ...prev,
                      crop_unit: 'px',
                      crop_box: {
                        x: Math.max(0, Math.round((pctCrop.x / 100) * iw)),
                        y: Math.max(0, Math.round((pctCrop.y / 100) * ih)),
                        width: Math.max(1, Math.round((pctCrop.width / 100) * iw)),
                        height: Math.max(1, Math.round((pctCrop.height / 100) * ih)),
                      },
                    }));
                  }}
                >
                  <Box
                    component="img"
                    src={getImageToolsDownloadUrl(currentEntry.original.image_id, true)}
                    alt="Interactive crop target"
                    sx={{
                      maxWidth: '100%',
                      maxHeight: { xs: 340, sm: 500 },
                      display: 'block',
                      transform: `rotate(${transformState.rotate_deg + transformState.straighten_deg}deg) scaleX(${transformState.flip_h ? -1 : 1}) scaleY(${transformState.flip_v ? -1 : 1})`,
                      transition: 'transform 160ms ease',
                    }}
                  />
                </ReactCrop>
                {activeTelemetry && (
                  <Chip
                    size="small"
                    variant="outlined"
                    data-testid="resize-output-summary-chip"
                    label={`Output preview: ${activeTelemetry.width}×${activeTelemetry.height} • ${formatBytesCompact(activeTelemetry.size_bytes)} • ${activeTelemetry.ext.toUpperCase()}`}
                  />
                )}
              </Box>
            )}

            {currentEntry && (activeTab === 'convert' || activeTab === 'batch') && (
              <Box
                component="img"
                src={getImageToolsDownloadUrl(currentEntry.original.image_id, true)}
                alt="Selected image"
                sx={{ maxWidth: '100%', maxHeight: { xs: 300, sm: 480 }, borderRadius: 2, boxShadow: 2 }}
              />
            )}
          </Box>

          {/* Desktop Right Options Panel */}
          {!isMobile && (
            <Box
              sx={{
                width: 348,
                borderLeft: 1,
                borderColor: 'divider',
                bgcolor: 'background.paper',
                overflow: 'hidden',
              }}
            >
              {rightPanelContent}
            </Box>
          )}
        </Box>
      )}

      {/* Mobile Bottom Nav & Drawers */}
      {isMobile && entries.length > 0 && (
        <>
          <Paper
            elevation={3}
            sx={{ borderTop: 1, borderColor: 'divider', pb: 'env(safe-area-inset-bottom)' }}
          >
            <BottomNavigation showLabels sx={{ height: 56 }}>
              <BottomNavigationAction
                label="Files"
                icon={
                  <Badge badgeContent={entries.length} color="primary">
                    <FolderCopyOutlinedIcon />
                  </Badge>
                }
                data-testid="image-tools-mobile-files-btn"
                onClick={() => setMobileQueueOpen(true)}
                sx={{ minWidth: 44, minHeight: 44 }}
              />
              <BottomNavigationAction
                label="Tools"
                icon={<TuneIcon />}
                data-testid="image-tools-mobile-tools-btn"
                onClick={() => setMobileToolsOpen(true)}
                sx={{ minWidth: 44, minHeight: 44 }}
              />
              <BottomNavigationAction
                label="Download"
                icon={<DownloadOutlinedIcon />}
                data-testid="image-tools-mobile-download-btn"
                onClick={() => void handleDownloadCurrent()}
                sx={{ minWidth: 44, minHeight: 44 }}
              />
            </BottomNavigation>
          </Paper>

          <Drawer
            anchor="left"
            open={mobileQueueOpen}
            onClose={() => setMobileQueueOpen(false)}
            PaperProps={{ sx: { width: 260 } }}
          >
            {fileQueueContent}
          </Drawer>

          <Drawer
            anchor="bottom"
            open={mobileToolsOpen}
            onClose={() => setMobileToolsOpen(false)}
            PaperProps={{ sx: { maxHeight: '82dvh', borderTopLeftRadius: 16, borderTopRightRadius: 16 } }}
          >
            {rightPanelContent}
          </Drawer>
        </>
      )}

      <FooterNotice />
    </Box>
  );
}
