import { useEffect, useRef, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined';
import CodeOutlinedIcon from '@mui/icons-material/CodeOutlined';
import CompareArrowsOutlinedIcon from '@mui/icons-material/CompareArrowsOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import {
  ApiError,
  compareTwoPdfs,
  convertMarkupToPdf,
  fetchEmbeddedFiles,
  fetchOcgLayers,
  getEmbeddedFileDownloadUrl,
  uploadFile,
  uploadRawAsset,
} from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type {
  CompareResult,
  EmbeddedFileItem,
  FileVersion,
  OcgLayerItem,
} from '../types';

interface MoreTabPanelProps {
  fileId: string;
  onEditOperation: (op: string, payload: Record<string, unknown>, label: string) => Promise<void>;
  onOpenConvertedPdf: (version: FileVersion, fileName: string) => void;
}

export function MoreTabPanel({
  fileId,
  onEditOperation,
  onOpenConvertedPdf,
}: MoreTabPanelProps) {
  const embInputRef = useRef<HTMLInputElement>(null);
  const compareInputRef = useRef<HTMLInputElement>(null);

  const [embedded, setEmbedded] = useState<EmbeddedFileItem[]>([]);
  const [layers, setLayers] = useState<OcgLayerItem[]>([]);
  const [markupMode, setMarkupMode] = useState<'markdown' | 'html'>('markdown');
  const [markupContent, setMarkupContent] = useState('# PDF Studio Notes\n\n- General-purpose PDF creation\n- Supports **Markdown** and HTML');
  const [compareResult, setCompareResult] = useState<CompareResult | null>(null);

  const busyMessage = useEditorStore((s) => s.busyMessage);
  const setBusyMessage = useEditorStore((s) => s.setBusyMessage);
  const showToast = useEditorStore((s) => s.showToast);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchEmbeddedFiles(fileId), fetchOcgLayers(fileId)])
      .then(([embList, layerList]) => {
        if (cancelled) return;
        setEmbedded(embList);
        setLayers(layerList);
      })
      .catch(() => {
        if (!cancelled) {
          setEmbedded([]);
          setLayers([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  const handleAddEmbedded = async (file: File) => {
    try {
      setBusyMessage('Embedding file...');
      const asset = await uploadRawAsset(file);
      await onEditOperation(
        'add_embedded_file',
        { asset_id: asset.asset_id, desc: file.name },
        `Embedded "${file.name}"`,
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to embed file.', 'error');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleConvertMarkup = async () => {
    try {
      setBusyMessage('Converting to PDF...');
      const version = await convertMarkupToPdf(markupContent, markupMode);
      onOpenConvertedPdf(version, `converted-${markupMode}.pdf`);
      showToast(`Converted ${markupMode.toUpperCase()} to PDF`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Conversion failed.', 'error');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleCompareFile = async (otherFile: File) => {
    try {
      setBusyMessage('Comparing PDFs...');
      const uploaded = await uploadFile(otherFile);
      const result = await compareTwoPdfs(fileId, uploaded.file_id);
      setCompareResult(result);
      showToast(`Compared with "${otherFile.name}" (${result.changed_pages} changed page(s))`, 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Comparison failed.', 'error');
    } finally {
      setBusyMessage(null);
    }
  };

  return (
    <Stack spacing={1} data-testid="more-tab-content">
      {/* 1. Embedded Files */}
      <Accordion defaultExpanded disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <AttachFileIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              Embedded Files ({embedded.length})
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1}>
            <input
              ref={embInputRef}
              type="file"
              hidden
              data-testid="add-embedded-file-input"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleAddEmbedded(f);
                e.target.value = '';
              }}
            />
            <Button
              size="small"
              variant="outlined"
              disabled={Boolean(busyMessage)}
              data-testid="add-embedded-file-btn"
              onClick={() => embInputRef.current?.click()}
            >
              Add Embedded File
            </Button>
            {embedded.length > 0 && (
              <Stack spacing={0.75} data-testid="embedded-files-list">
                {embedded.map((item) => (
                  <Paper
                    key={item.name}
                    variant="outlined"
                    sx={{ p: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}
                  >
                    <Typography variant="caption" noWrap fontWeight={600}>
                      {item.filename} ({item.size} B)
                    </Typography>
                    <Button
                      size="small"
                      startIcon={<DownloadOutlinedIcon />}
                      component="a"
                      href={getEmbeddedFileDownloadUrl(fileId, item.name)}
                      download
                      data-testid={`extract-embedded-${item.name}`}
                    >
                      Extract
                    </Button>
                  </Paper>
                ))}
              </Stack>
            )}
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* 2. OCG Layers */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <LayersOutlinedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              OCG Layers ({layers.length})
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          {layers.length === 0 ? (
            <Typography variant="caption" color="text.secondary" data-testid="no-ocg-layers">
              No Optional Content Group (OCG) layers in this PDF.
            </Typography>
          ) : (
            <Stack spacing={0.5} data-testid="ocg-layers-list">
              {layers.map((layer) => (
                <FormControlLabel
                  key={layer.number}
                  control={
                    <Switch
                      size="small"
                      checked={layer.on}
                      disabled={layer.locked || Boolean(busyMessage)}
                      data-testid={`ocg-toggle-${layer.number}`}
                      onChange={(e) =>
                        onEditOperation(
                          'toggle_layer',
                          { number: layer.number, visible: e.target.checked },
                          `${e.target.checked ? 'Shown' : 'Hidden'} layer "${layer.text}"`,
                        )
                      }
                    />
                  }
                  label={<Typography variant="body2">{layer.text}</Typography>}
                />
              ))}
            </Stack>
          )}
        </AccordionDetails>
      </Accordion>

      {/* 3. HTML / Markdown to PDF */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <CodeOutlinedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              HTML / Markdown to PDF
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1}>
            <FormControl size="small" fullWidth>
              <InputLabel>Mode</InputLabel>
              <Select
                label="Mode"
                value={markupMode}
                onChange={(e) => setMarkupMode(e.target.value as 'markdown' | 'html')}
                data-testid="markup-mode-select"
              >
                <MenuItem value="markdown">Markdown</MenuItem>
                <MenuItem value="html">HTML</MenuItem>
              </Select>
            </FormControl>
            <TextField
              size="small"
              multiline
              minRows={4}
              value={markupContent}
              onChange={(e) => setMarkupContent(e.target.value)}
              inputProps={{ 'data-testid': 'markup-content-input' }}
            />
            <Button
              size="small"
              variant="contained"
              disabled={!markupContent.trim() || Boolean(busyMessage)}
              data-testid="convert-markup-btn"
              onClick={handleConvertMarkup}
            >
              Convert &amp; Open PDF
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* 4. Compare Two PDFs (Text Diff) */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <CompareArrowsOutlinedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              Compare Two PDFs (Text Diff)
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1}>
            <input
              ref={compareInputRef}
              type="file"
              accept=".pdf"
              hidden
              data-testid="compare-pdf-input"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleCompareFile(f);
                e.target.value = '';
              }}
            />
            <Button
              size="small"
              variant="outlined"
              disabled={Boolean(busyMessage)}
              data-testid="choose-compare-pdf-btn"
              onClick={() => compareInputRef.current?.click()}
            >
              Choose PDF to Compare
            </Button>
            {compareResult && (
              <Paper
                variant="outlined"
                sx={{ p: 1, maxHeight: 200, overflow: 'auto', fontFamily: 'monospace', fontSize: '0.72rem' }}
                data-testid="compare-diff-output"
              >
                <Typography variant="caption" fontWeight={700} display="block" sx={{ mb: 0.5 }}>
                  Changed pages: {compareResult.changed_pages} (A: {compareResult.pages_a}p, B: {compareResult.pages_b}p)
                </Typography>
                {compareResult.diffs.map((d) => (
                  <Box key={d.page} sx={{ mb: 1 }}>
                    <Typography variant="caption" fontWeight={700}>
                      Page {d.page}: {d.has_changes ? 'Modified' : 'Identical'}
                    </Typography>
                    {d.diff_lines.map((line, i) => (
                      <Box
                        key={i}
                        sx={{
                          color: line.startsWith('+')
                            ? 'success.main'
                            : line.startsWith('-')
                              ? 'error.main'
                              : 'text.secondary',
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {line}
                      </Box>
                    ))}
                  </Box>
                ))}
              </Paper>
            )}
          </Stack>
        </AccordionDetails>
      </Accordion>
    </Stack>
  );
}
