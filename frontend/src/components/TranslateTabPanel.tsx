import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  FormControlLabel,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import TranslateOutlinedIcon from '@mui/icons-material/TranslateOutlined';
import PreviewOutlinedIcon from '@mui/icons-material/PreviewOutlined';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import ReplayOutlinedIcon from '@mui/icons-material/ReplayOutlined';
import {
  ApiError,
  cancelTranslationJob,
  fetchAiStatus,
  fetchTranslationJob,
  previewTranslation,
  startTranslationJob,
} from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type {
  FileVersion,
  LanguageOption,
  TextBlockItem,
  TranslateJobStatus,
  TranslatePreviewItem,
} from '../types';
import { resolvePreviewFontFamily, useAvailableFonts } from '../utils/fonts';

const FALLBACK_LANGUAGES: LanguageOption[] = [
  { code: 'hi', name: 'Hindi', native_name: 'हिन्दी', font_id: 'noto-sans-devanagari', rtl: false },
  { code: 'en', name: 'English', native_name: 'English', font_id: 'noto-sans', rtl: false },
  { code: 'bn', name: 'Bengali', native_name: 'বাংলা', font_id: 'noto-sans-bengali', rtl: false },
  { code: 'ta', name: 'Tamil', native_name: 'தமிழ்', font_id: 'noto-sans-tamil', rtl: false },
  { code: 'te', name: 'Telugu', native_name: 'తెలుగు', font_id: 'noto-sans-telugu', rtl: false },
  { code: 'mr', name: 'Marathi', native_name: 'मराठी', font_id: 'noto-sans-devanagari', rtl: false },
  { code: 'gu', name: 'Gujarati', native_name: 'ગુજરાતી', font_id: 'noto-sans-gujarati', rtl: false },
  { code: 'pa', name: 'Punjabi', native_name: 'ਪੰਜਾਬੀ', font_id: 'noto-sans-gurmukhi', rtl: false },
  { code: 'ur', name: 'Urdu', native_name: 'اردو', font_id: 'noto-sans-arabic', rtl: true },
  { code: 'ar', name: 'Arabic', native_name: 'العربية', font_id: 'noto-sans-arabic', rtl: true },
  { code: 'fr', name: 'French', native_name: 'Français', font_id: 'noto-sans', rtl: false },
  { code: 'es', name: 'Spanish', native_name: 'Español', font_id: 'noto-sans', rtl: false },
  { code: 'de', name: 'German', native_name: 'Deutsch', font_id: 'noto-sans', rtl: false },
  { code: 'zh', name: 'Chinese (Simplified)', native_name: '简体中文', font_id: 'noto-sans-sc', rtl: false },
  { code: 'ja', name: 'Japanese', native_name: '日本語', font_id: 'noto-sans-jp', rtl: false },
  { code: 'ko', name: 'Korean', native_name: '한국어', font_id: 'noto-sans-kr', rtl: false },
];

interface TranslateTabPanelProps {
  fileId: string;
  pageCount: number;
  isScannedHint: boolean;
  textBlocks: TextBlockItem[];
  onTranslatedPdfReady: (version: FileVersion) => void;
  onJumpToOcr: () => void;
}

export function TranslateTabPanel({
  fileId,
  pageCount,
  isScannedHint,
  textBlocks,
  onTranslatedPdfReady,
  onJumpToOcr,
}: TranslateTabPanelProps) {
  const [targetLanguage, setTargetLanguage] = useState('hi');
  const [scope, setScope] = useState<'whole' | 'range' | 'block'>('whole');
  const [pageRange, setPageRange] = useState('');
  const [selectedBlockId, setSelectedBlockId] = useState('');
  const [mode, setMode] = useState<'replace' | 'copy' | 'bilingual'>('replace');
  const [preserveEntities, setPreserveEntities] = useState(true);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewItems, setPreviewItems] = useState<TranslatePreviewItem[] | null>(null);
  const [job, setJob] = useState<TranslateJobStatus | null>(null);

  const pollRef = useRef<number | null>(null);
  const selectedTextBlock = useEditorStore((s) => s.selectedTextBlock);
  const showToast = useEditorStore((s) => s.showToast);

  const { fonts: bundledFonts } = useAvailableFonts();
  const { data: aiStatus, isLoading: aiStatusLoading } = useQuery({
    queryKey: ['ai-status'],
    queryFn: fetchAiStatus,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (selectedTextBlock) {
      setSelectedBlockId(selectedTextBlock.block_id);
    } else if (textBlocks.length > 0 && !selectedBlockId) {
      setSelectedBlockId(textBlocks[0].block_id);
    }
  }, [selectedTextBlock, textBlocks, selectedBlockId]);

  useEffect(() => {
    setPreviewItems(null);
    setJob(null);
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, [fileId]);

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  const configured = aiStatus?.configured ?? false;
  const maxPages = aiStatus?.max_pages ?? 20;
  const languages = aiStatus?.languages?.length ? aiStatus.languages : FALLBACK_LANGUAGES;
  const consentNotice =
    aiStatus?.consent_notice || 'Text from your PDF is sent to Google Gemini.';
  const isRunning = job?.status === 'running';
  const effectiveBlockId = selectedBlockId || textBlocks[0]?.block_id || '';

  const handlePreview = async () => {
    try {
      setPreviewBusy(true);
      const res = await previewTranslation({
        file_id: fileId,
        target_language: targetLanguage,
        scope,
        page_range: scope === 'range' ? pageRange : undefined,
        block_id: scope === 'block' ? effectiveBlockId : undefined,
        preserve_entities: preserveEntities,
      });
      setPreviewItems(res.samples);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Preview failed.', 'error');
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleStartTranslate = async () => {
    try {
      const started = await startTranslationJob({
        file_id: fileId,
        target_language: targetLanguage,
        scope,
        page_range: scope === 'range' ? pageRange : undefined,
        block_id: scope === 'block' ? effectiveBlockId : undefined,
        mode,
        preserve_entities: preserveEntities,
      });
      setJob(started);

      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(async () => {
        try {
          const latest = await fetchTranslationJob(started.job_id);
          setJob(latest);
          if (latest.status === 'completed') {
            if (pollRef.current) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            if (latest.result_metadata) {
              onTranslatedPdfReady(latest.result_metadata);
            }
            const langLabel =
              languages.find((l) => l.code === targetLanguage)?.name || targetLanguage;
            showToast(`Translated to ${langLabel} (${latest.mode})`, 'success');
          } else if (latest.status === 'failed' || latest.status === 'cancelled') {
            if (pollRef.current) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            if (latest.status === 'failed') {
              showToast(latest.error || 'Translation job failed.', 'error');
            } else {
              showToast('Translation cancelled.', 'info');
            }
          }
        } catch (err) {
          if (pollRef.current) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
          showToast(
            err instanceof ApiError ? err.message : 'Failed to poll translation job.',
            'error',
          );
        }
      }, 300);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not start translation.', 'error');
    }
  };

  const handleCancel = async () => {
    if (!job) return;
    try {
      const cancelled = await cancelTranslationJob(job.job_id);
      setJob(cancelled);
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      showToast('Translation cancelled.', 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Cancel failed.', 'error');
    }
  };

  return (
    <Stack spacing={1.5} data-testid="translate-tab-content">
      {!aiStatusLoading && !configured && (
        <Alert severity="warning" data-testid="ai-not-configured-alert" sx={{ fontSize: '0.8rem' }}>
          AI not configured. Set <code>GEMINI_API_KEY</code> on the backend to enable translation — all other PDF Studio tools remain available.
        </Alert>
      )}

      <Alert severity="info" data-testid="ai-consent-notice" sx={{ fontSize: '0.78rem' }}>
        {consentNotice}
      </Alert>

      {isScannedHint && (
        <Alert
          severity="warning"
          data-testid="translate-scanned-warning"
          action={
            <Button
              size="small"
              color="inherit"
              data-testid="translate-goto-ocr-btn"
              onClick={onJumpToOcr}
            >
              Run OCR
            </Button>
          }
          sx={{ fontSize: '0.78rem' }}
        >
          Scanned PDF detected — run OCR first before translating text.
        </Alert>
      )}

      <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
        <Chip size="small" label="Source: Auto-detect" variant="outlined" />
        <Chip size="small" label={`Max ${maxPages} pages`} variant="outlined" />
      </Stack>

      <FormControl size="small" fullWidth>
        <InputLabel>Target Language</InputLabel>
        <Select
          label="Target Language"
          value={targetLanguage}
          onChange={(e) => setTargetLanguage(e.target.value)}
          disabled={!configured || isRunning}
          data-testid="translate-lang-select"
        >
          {languages.map((lang) => (
            <MenuItem key={lang.code} value={lang.code} data-testid={`translate-lang-${lang.code}`}>
              {lang.name} ({lang.native_name}){lang.rtl ? ' • RTL' : ''}
            </MenuItem>
          ))}
        </Select>
      </FormControl>

      <FormControl size="small" fullWidth>
        <InputLabel>Scope</InputLabel>
        <Select
          label="Scope"
          value={scope}
          onChange={(e) => setScope(e.target.value as 'whole' | 'range' | 'block')}
          disabled={!configured || isRunning}
          data-testid="translate-scope-select"
        >
          <MenuItem value="whole">Whole document ({pageCount} pages)</MenuItem>
          <MenuItem value="range">Page range</MenuItem>
          <MenuItem value="block">Selected text block</MenuItem>
        </Select>
      </FormControl>

      {scope === 'range' && (
        <TextField
          size="small"
          fullWidth
          label="Page Range (max 20 pages)"
          placeholder="e.g. 1-5"
          value={pageRange}
          onChange={(e) => setPageRange(e.target.value)}
          disabled={!configured || isRunning}
          inputProps={{ 'data-testid': 'translate-page-range-input' }}
        />
      )}

      {scope === 'block' && (
        <FormControl size="small" fullWidth>
          <InputLabel>Text Block</InputLabel>
          <Select
            label="Text Block"
            value={effectiveBlockId}
            onChange={(e) => setSelectedBlockId(e.target.value)}
            disabled={!configured || isRunning || textBlocks.length === 0}
            data-testid="translate-block-select"
          >
            {textBlocks.map((b) => (
              <MenuItem key={b.block_id} value={b.block_id}>
                P{b.page}: {b.text.slice(0, 40)}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      )}

      <FormControl size="small" fullWidth>
        <InputLabel>Output Mode</InputLabel>
        <Select
          label="Output Mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as 'replace' | 'copy' | 'bilingual')}
          disabled={!configured || isRunning}
          data-testid="translate-mode-select"
        >
          <MenuItem value="replace">Replace in place</MenuItem>
          <MenuItem value="copy">Create new translated copy</MenuItem>
          <MenuItem value="bilingual">Side-by-side bilingual (original + translation below)</MenuItem>
        </Select>
      </FormControl>

      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={preserveEntities}
            onChange={(e) => setPreserveEntities(e.target.checked)}
            disabled={!configured || isRunning}
            inputProps={{ 'data-testid': 'translate-preserve-switch' } as Record<string, string>}
          />
        }
        label={
          <Typography variant="caption">
            Keep numbers, dates, URLs, and names unchanged
          </Typography>
        }
      />

      <Stack direction="row" spacing={1}>
        <Button
          size="small"
          variant="outlined"
          fullWidth
          startIcon={<PreviewOutlinedIcon />}
          disabled={!configured || previewBusy || isRunning}
          data-testid="translate-preview-btn"
          onClick={handlePreview}
        >
          {previewBusy ? 'Previewing...' : 'Preview'}
        </Button>

        <Button
          size="small"
          variant="contained"
          fullWidth
          startIcon={<TranslateOutlinedIcon />}
          disabled={!configured || isRunning}
          data-testid="start-translate-btn"
          onClick={handleStartTranslate}
        >
          {isRunning ? 'Translating...' : 'Apply Translate'}
        </Button>
      </Stack>

      {job && (
        <Paper variant="outlined" sx={{ p: 1.25 }} data-testid="translate-job-status">
          <Stack spacing={1}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="caption" fontWeight={700} textTransform="capitalize">
                Status: {job.status}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {job.progress}% ({job.completed_batches}/{job.total_batches} batches)
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={job.progress}
              data-testid="translate-progress"
            />
            {isRunning && (
              <Button
                size="small"
                color="error"
                variant="outlined"
                startIcon={<CancelOutlinedIcon />}
                data-testid="cancel-translate-btn"
                onClick={handleCancel}
              >
                Cancel
              </Button>
            )}
            {job.status === 'failed' && (
              <Button
                size="small"
                color="warning"
                variant="outlined"
                startIcon={<ReplayOutlinedIcon />}
                data-testid="retry-translate-btn"
                onClick={handleStartTranslate}
              >
                Retry Translation
              </Button>
            )}
          </Stack>
        </Paper>
      )}

      {previewItems && previewItems.length > 0 && (
        <Stack spacing={1} data-testid="translate-preview-list">
          <Typography variant="caption" fontWeight={700} color="text.secondary">
            Translation Preview ({previewItems.length} block{previewItems.length === 1 ? '' : 's'})
          </Typography>
          {previewItems.map((item) => (
            <Paper key={item.block_id} variant="outlined" sx={{ p: 1 }}>
              <Typography variant="caption" color="text.secondary" display="block">
                Page {item.page} • Original:
              </Typography>
              <Typography variant="body2" sx={{ mb: 0.75, fontSize: '0.8rem' }}>
                {item.original_text}
              </Typography>
              <Typography variant="caption" color="primary" display="block">
                Translated:
              </Typography>
              <Box
                sx={{
                  fontFamily: resolvePreviewFontFamily(item.font_id, bundledFonts),
                  fontSize: '0.85rem',
                  direction: item.rtl ? 'rtl' : 'ltr',
                  textAlign: item.rtl ? 'right' : 'left',
                  wordBreak: 'break-word',
                }}
              >
                {item.translated_text}
              </Box>
            </Paper>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
