import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import DocumentScannerOutlinedIcon from '@mui/icons-material/DocumentScannerOutlined';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { ApiError, fetchOcrJob, startOcrJob } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type { FileVersion, OcrJobStatus } from '../types';

export const OCR_WARNING = 'OCR 100% accurate nahi hota, output check kar lo';

interface OcrTabPanelProps {
  fileId: string;
  pageCount: number;
  onOcrPdfReady: (version: FileVersion) => void;
}

export function OcrTabPanel({ fileId, pageCount, onOcrPdfReady }: OcrTabPanelProps) {
  const [language, setLanguage] = useState<'eng' | 'hin' | 'eng+hin'>('eng');
  const [outputMode, setOutputMode] = useState<'searchable_pdf' | 'text_only'>('searchable_pdf');
  const [dpi, setDpi] = useState<number>(250);
  const [pageRange, setPageRange] = useState<string>('');
  const [job, setJob] = useState<OcrJobStatus | null>(null);
  const pollRef = useRef<number | null>(null);

  const showToast = useEditorStore((s) => s.showToast);

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  useEffect(() => {
    setJob(null);
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, [fileId]);

  const handleStartOcr = async () => {
    try {
      const started = await startOcrJob({
        file_id: fileId,
        language,
        output_mode: outputMode,
        dpi,
        page_range: pageRange.trim() || undefined,
      });
      setJob(started);

      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(async () => {
        try {
          const latest = await fetchOcrJob(started.job_id);
          setJob(latest);
          if (latest.status === 'completed') {
            if (pollRef.current) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            if (latest.output_mode === 'searchable_pdf' && latest.result_metadata) {
              onOcrPdfReady(latest.result_metadata);
              showToast('OCR complete — searchable PDF ready', 'success');
            } else {
              showToast('OCR text extraction complete', 'success');
            }
          } else if (latest.status === 'failed') {
            if (pollRef.current) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            showToast(latest.error || 'OCR job failed.', 'error');
          }
        } catch (err) {
          if (pollRef.current) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
          showToast(err instanceof ApiError ? err.message : 'Failed to poll OCR status.', 'error');
        }
      }, 350);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to start OCR.', 'error');
    }
  };

  const isRunning = job?.status === 'running';

  return (
    <Stack spacing={1.75} data-testid="ocr-tab-content">
      <Alert severity="warning" data-testid="ocr-warning-banner" sx={{ fontSize: '0.8rem' }}>
        {OCR_WARNING}
      </Alert>

      <FormControl size="small" fullWidth>
        <InputLabel>Language</InputLabel>
        <Select
          label="Language"
          value={language}
          onChange={(e) => setLanguage(e.target.value as 'eng' | 'hin' | 'eng+hin')}
          data-testid="ocr-lang-select"
        >
          <MenuItem value="eng">English (eng)</MenuItem>
          <MenuItem value="hin">Hindi (hin)</MenuItem>
          <MenuItem value="eng+hin">English + Hindi (eng+hin)</MenuItem>
        </Select>
      </FormControl>

      <FormControl size="small" fullWidth>
        <InputLabel>Output</InputLabel>
        <Select
          label="Output"
          value={outputMode}
          onChange={(e) => setOutputMode(e.target.value as 'searchable_pdf' | 'text_only')}
          data-testid="ocr-mode-select"
        >
          <MenuItem value="searchable_pdf">Searchable PDF</MenuItem>
          <MenuItem value="text_only">Text Only</MenuItem>
        </Select>
      </FormControl>

      <Stack direction="row" spacing={1}>
        <FormControl size="small" fullWidth>
          <InputLabel>DPI</InputLabel>
          <Select
            label="DPI"
            value={dpi}
            onChange={(e) => setDpi(Number(e.target.value))}
            data-testid="ocr-dpi-select"
          >
            <MenuItem value={200}>200 DPI</MenuItem>
            <MenuItem value={250}>250 DPI</MenuItem>
            <MenuItem value={300}>300 DPI</MenuItem>
          </Select>
        </FormControl>
        <TextField
          size="small"
          label="Pages (max 30)"
          placeholder={`1-${Math.min(pageCount, 30)}`}
          value={pageRange}
          onChange={(e) => setPageRange(e.target.value)}
          inputProps={{ 'data-testid': 'ocr-pages-input' }}
          fullWidth
        />
      </Stack>

      <Button
        variant="contained"
        startIcon={<DocumentScannerOutlinedIcon />}
        disabled={isRunning}
        data-testid="run-ocr-btn"
        onClick={handleStartOcr}
      >
        {isRunning ? 'Running OCR...' : 'Run OCR'}
      </Button>

      {job && (
        <Box data-testid="ocr-progress-box">
          <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
            <Typography variant="caption" color="text.secondary">
              {job.status === 'completed'
                ? `Completed ${job.total_pages} page(s)`
                : job.status === 'failed'
                  ? 'Failed'
                  : `Processing ${job.processed_pages} / ${job.total_pages} pages...`}
            </Typography>
            <Typography variant="caption" fontWeight={700}>
              {job.progress_percent}%
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={job.progress_percent}
            color={job.status === 'failed' ? 'error' : 'primary'}
            data-testid="ocr-progress-bar"
          />
        </Box>
      )}

      {job?.status === 'completed' && job.extracted_text && (
        <Stack spacing={1}>
          <TextField
            size="small"
            multiline
            minRows={5}
            maxRows={10}
            value={job.extracted_text}
            InputProps={{ readOnly: true }}
            inputProps={{ 'data-testid': 'ocr-extracted-text' }}
          />
          <Button
            size="small"
            variant="outlined"
            startIcon={<ContentCopyIcon />}
            onClick={() => {
              navigator.clipboard?.writeText(job.extracted_text || '');
              showToast('Copied OCR text', 'info');
            }}
          >
            Copy OCR Text
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
