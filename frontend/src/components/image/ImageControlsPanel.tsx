import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  FormControl,
  FormControlLabel,
  InputLabel,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Slider,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import CropIcon from '@mui/icons-material/Crop';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import FlipIcon from '@mui/icons-material/Flip';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import RotateLeftIcon from '@mui/icons-material/RotateLeft';
import RotateRightIcon from '@mui/icons-material/RotateRight';
import TextFieldsIcon from '@mui/icons-material/TextFields';
import TranslateIcon from '@mui/icons-material/Translate';
import { useQuery } from '@tanstack/react-query';
import {
  ApiError,
  applyImageTranslation,
  detectImageOcrBoxes,
  editImageOp,
  extractImageOcrText,
  fetchAiStatus,
  previewImageTranslation,
} from '../../api/client';
import { useEditorStore } from '../../store/useEditorStore';
import type {
  ImageCanvasLayer,
  ImageOcrBox,
  ImageTranslatePreviewItem,
  ImageVersion,
  NormalizedRect,
} from '../../types';
import { resolvePreviewFontFamily, useAvailableFonts } from '../../utils/fonts';

export const IMAGE_DISCLAIMER_TEXT =
  'Do not alter official documents such as marksheets, IDs, certificates or tickets.';

interface ImageControlsPanelProps {
  image: ImageVersion;
  ocrBoxes: ImageOcrBox[];
  onSetOcrBoxes: (boxes: ImageOcrBox[]) => void;
  selectedOcrBox: ImageOcrBox | null;
  onSelectOcrBox: (box: ImageOcrBox | null) => void;
  layers: ImageCanvasLayer[];
  selectedLayer: ImageCanvasLayer | null;
  onAddLayer: (layer: ImageCanvasLayer) => void;
  onUpdateLayer: (id: string, patch: Partial<ImageCanvasLayer>) => void;
  onDeleteLayer: (id: string) => void;
  onApplyLayers: () => Promise<void>;
  cropMode: boolean;
  onSetCropMode: (v: boolean) => void;
  cropBox: NormalizedRect;
  regionMode: boolean;
  onSetRegionMode: (v: boolean) => void;
  regionBox: NormalizedRect;
  onPushImageVersion: (next: ImageVersion, label: string) => void;
  onExportImage: (format: 'png' | 'jpg' | 'webp', quality: number) => Promise<void>;
  onSendToPdfEditor: () => Promise<void>;
  onBusyChange: (msg: string | null) => void;
}

export function ImageControlsPanel({
  image,
  ocrBoxes,
  onSetOcrBoxes,
  selectedOcrBox,
  onSelectOcrBox,
  layers,
  selectedLayer,
  onAddLayer,
  onUpdateLayer,
  onDeleteLayer,
  onApplyLayers,
  cropMode,
  onSetCropMode,
  cropBox,
  regionMode,
  onSetRegionMode,
  regionBox,
  onPushImageVersion,
  onExportImage,
  onSendToPdfEditor,
  onBusyChange,
}: ImageControlsPanelProps) {
  const [subTab, setSubTab] = useState<'text' | 'adjust' | 'elements' | 'export'>('text');
  const showToast = useEditorStore((s) => s.showToast);
  const { fonts, languages } = useAvailableFonts();

  const { data: aiStatus } = useQuery({
    queryKey: ['ai-status'],
    queryFn: fetchAiStatus,
    staleTime: 60_000,
  });

  // OCR & Box Replace State
  const [ocrLang, setOcrLang] = useState<'eng+hin' | 'eng' | 'hin'>('eng+hin');
  const [replaceText, setReplaceText] = useState('');
  const [replaceFont, setReplaceFont] = useState('auto');
  const [replaceColor, setReplaceColor] = useState('#111827');
  const [replaceAlign, setReplaceAlign] = useState<'left' | 'center' | 'right'>('left');
  const [replaceBold, setReplaceBold] = useState(false);
  const [replaceRtl, setReplaceRtl] = useState(false);
  const [extractedText, setExtractedText] = useState('');

  // Translate State
  const [targetLang, setTargetLang] = useState('Hindi');
  const [translatePreview, setTranslatePreview] = useState<ImageTranslatePreviewItem[]>([]);
  const [translateConsentNotice, setTranslateConsentNotice] = useState(
    'Text from your PDF is sent to Google Gemini.',
  );

  // Adjust & Region State
  const [customAngle, setCustomAngle] = useState(0);
  const [resizeW, setResizeW] = useState(image.width);
  const [resizeH, setResizeH] = useState(image.height);
  const [keepAspect, setKeepAspect] = useState(true);
  const [brightness, setBrightness] = useState(1.0);
  const [contrast, setContrast] = useState(1.0);
  const [saturation, setSaturation] = useState(1.0);
  const [regionEffectMode, setRegionEffectMode] = useState<'blur' | 'pixelate'>('blur');
  const [regionStrength, setRegionStrength] = useState(14);

  // Export State
  const [exportFormat, setExportFormat] = useState<'png' | 'jpg' | 'webp'>('png');
  const [exportQuality, setExportQuality] = useState(92);

  useEffect(() => {
    setResizeW(image.width);
    setResizeH(image.height);
  }, [image.image_id, image.width, image.height]);

  useEffect(() => {
    if (!selectedOcrBox) return;
    setReplaceText(selectedOcrBox.text);
    setReplaceColor(selectedOcrBox.color || '#111827');
    setReplaceFont(selectedOcrBox.font_id || 'auto');
    setReplaceRtl(Boolean(selectedOcrBox.rtl));
    setReplaceAlign(selectedOcrBox.rtl ? 'right' : 'left');
  }, [selectedOcrBox]);

  const runImageEdit = async (
    op: Parameters<typeof editImageOp>[0],
    payload: Record<string, unknown>,
    label: string,
  ) => {
    try {
      onBusyChange(label);
      const next = await editImageOp(op, { image_id: image.image_id, ...payload });
      onPushImageVersion(next, label);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : `${label} failed.`;
      showToast(msg, 'error');
    } finally {
      onBusyChange(null);
    }
  };

  const handleDetectText = async () => {
    try {
      onBusyChange('Detecting text in image...');
      const res = await detectImageOcrBoxes(image.image_id, ocrLang);
      onSetOcrBoxes(res.boxes);
      setExtractedText(res.full_text);
      if (res.boxes.length > 0) {
        onSelectOcrBox(res.boxes[0]);
        showToast(`Detected ${res.boxes.length} text region(s).`, 'success');
      } else {
        showToast('No text detected in image.', 'info');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Text detection failed.', 'error');
    } finally {
      onBusyChange(null);
    }
  };

  const handleExtractText = async () => {
    try {
      onBusyChange('Extracting OCR text...');
      const text = await extractImageOcrText(image.image_id, ocrLang);
      setExtractedText(text);
      showToast('OCR text extracted.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Extract text failed.', 'error');
    } finally {
      onBusyChange(null);
    }
  };

  const handleApplyReplaceText = async () => {
    if (!selectedOcrBox) return;
    await runImageEdit(
      'replace_text',
      {
        replacements: [
          {
            bbox: selectedOcrBox.bbox,
            new_text: replaceText,
            font_id: replaceFont,
            color: replaceColor,
            align: replaceAlign,
            rtl: replaceRtl,
            bold: replaceBold,
          },
        ],
      },
      'Replaced detected text',
    );
  };

  const handleAddNewTextLayer = () => {
    const newLayer: ImageCanvasLayer = {
      id: `layer-${Date.now()}`,
      kind: 'text',
      x: 0.14,
      y: 0.18,
      width: 0.45,
      height: 0.14,
      rotation: 0,
      color: '#111827',
      text: 'New Text',
      font_id: 'noto-sans',
      font_size: 36,
      bold: false,
      italic: false,
      outline_color: '#ffffff',
      outline_width: 0,
      shadow: false,
      rtl: false,
    };
    onAddLayer(newLayer);
  };

  const handleAddElement = (
    kind: 'rect' | 'circle' | 'line' | 'arrow' | 'sticker',
    stickerId?: string,
  ) => {
    onAddLayer({
      id: `layer-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      kind,
      x: 0.25,
      y: 0.25,
      width: kind === 'sticker' ? 0.18 : 0.3,
      height: kind === 'sticker' ? 0.18 : 0.18,
      rotation: 0,
      color: kind === 'sticker' ? '#10b981' : '#ef4444',
      fill_color: 'transparent',
      stroke_width: 4,
      sticker_id: stickerId,
    });
  };

  const handlePreviewTranslate = async () => {
    try {
      onBusyChange(`Translating image text to ${targetLang}...`);
      const res = await previewImageTranslation(image.image_id, {
        target_language: targetLang,
        ocr_language: ocrLang,
        preserve_entities: true,
      });
      setTranslateConsentNotice(res.consent_notice);
      setTranslatePreview(res.preview);
      if (res.preview.length === 0) {
        showToast('No text boxes detected to translate.', 'info');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Translation preview failed.', 'error');
    } finally {
      onBusyChange(null);
    }
  };

  const handleApplyTranslate = async () => {
    if (translatePreview.length === 0) return;
    try {
      onBusyChange(`Applying ${targetLang} translation...`);
      const next = await applyImageTranslation(image.image_id, {
        target_language: targetLang,
        items: translatePreview.map((item) => ({
          bbox: item.bbox,
          translated_text: item.translated_text,
          color: item.color,
        })),
      });
      setTranslatePreview([]);
      onPushImageVersion(next, `Translated image to ${targetLang}`);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Translation failed.', 'error');
    } finally {
      onBusyChange(null);
    }
  };

  return (
    <Box
      data-testid="image-controls-panel"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <Alert severity="warning" variant="outlined" sx={{ m: 1.5, mb: 0.75, py: 0.5 }} data-testid="image-disclaimer-banner">
        <Typography variant="caption" fontWeight={600}>
          {IMAGE_DISCLAIMER_TEXT}
        </Typography>
      </Alert>

      <Tabs
        value={subTab}
        onChange={(_, v) => setSubTab(v)}
        variant="fullWidth"
        sx={{ borderBottom: 1, borderColor: 'divider', minHeight: 44 }}
      >
        <Tab value="text" label="Text" data-testid="img-tab-text" sx={{ minHeight: 44, px: 1 }} />
        <Tab value="adjust" label="Adjust" data-testid="img-tab-adjust" sx={{ minHeight: 44, px: 1 }} />
        <Tab value="elements" label="Shapes" data-testid="img-tab-elements" sx={{ minHeight: 44, px: 1 }} />
        <Tab value="export" label="Export" data-testid="img-tab-export" sx={{ minHeight: 44, px: 1 }} />
      </Tabs>

      <Box sx={{ flex: 1, overflowY: 'auto', p: 1.5 }}>
        {subTab === 'text' && (
          <Stack spacing={1.5}>
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                OCR Text Detection &amp; Edit
              </Typography>
              <Stack spacing={1}>
                <FormControl size="small" fullWidth>
                  <InputLabel id="img-ocr-lang-label">OCR Language</InputLabel>
                  <Select
                    labelId="img-ocr-lang-label"
                    label="OCR Language"
                    value={ocrLang}
                    onChange={(e) => setOcrLang(e.target.value as 'eng+hin' | 'eng' | 'hin')}
                  >
                    <MenuItem value="eng+hin">English + Hindi (eng+hin)</MenuItem>
                    <MenuItem value="eng">English (eng)</MenuItem>
                    <MenuItem value="hin">Hindi (hin)</MenuItem>
                  </Select>
                </FormControl>

                <Stack direction="row" spacing={1}>
                  <Button
                    variant="contained"
                    size="small"
                    fullWidth
                    data-testid="img-detect-text-btn"
                    onClick={handleDetectText}
                    sx={{ minHeight: 44 }}
                  >
                    Detect Text
                  </Button>
                  <Button
                    variant="outlined"
                    size="small"
                    data-testid="img-extract-text-btn"
                    onClick={handleExtractText}
                    sx={{ minHeight: 44, whiteSpace: 'nowrap' }}
                  >
                    Extract OCR
                  </Button>
                </Stack>
              </Stack>

              {ocrBoxes.length > 0 && (
                <Box sx={{ mt: 1.25 }}>
                  <Typography variant="caption" color="text.secondary">
                    Detected boxes (click canvas or list item to edit):
                  </Typography>
                  <List
                    dense
                    sx={{
                      maxHeight: 130,
                      overflowY: 'auto',
                      border: 1,
                      borderColor: 'divider',
                      borderRadius: 1,
                      mt: 0.5,
                    }}
                  >
                    {ocrBoxes.map((b) => (
                      <ListItemButton
                        key={b.box_id}
                        selected={selectedOcrBox?.box_id === b.box_id}
                        data-testid={`ocr-box-item-${b.box_id}`}
                        onClick={() => onSelectOcrBox(b)}
                      >
                        <ListItemText
                          primary={b.text}
                          secondary={`Conf ${b.confidence}% • ${b.color}`}
                          primaryTypographyProps={{ variant: 'body2', noWrap: true }}
                        />
                      </ListItemButton>
                    ))}
                  </List>
                </Box>
              )}

              {selectedOcrBox && (
                <Stack spacing={1} sx={{ mt: 1.25, pt: 1, borderTop: 1, borderColor: 'divider' }}>
                  <Typography variant="caption" fontWeight={700}>
                    Replace Selected Text (Erases original + Noto fit)
                  </Typography>
                  <TextField
                    size="small"
                    fullWidth
                    multiline
                    minRows={2}
                    label="New Text"
                    value={replaceText}
                    onChange={(e) => setReplaceText(e.target.value)}
                    inputProps={{
                      'data-testid': 'img-replace-text-input',
                      style: {
                        fontFamily: resolvePreviewFontFamily(replaceFont === 'auto' ? 'noto-sans' : replaceFont, fonts),
                        direction: replaceRtl ? 'rtl' : 'ltr',
                      },
                    }}
                  />
                  <FormControl size="small" fullWidth>
                    <InputLabel id="replace-font-label">Font</InputLabel>
                    <Select
                      labelId="replace-font-label"
                      label="Font"
                      value={replaceFont}
                      onChange={(e) => setReplaceFont(e.target.value)}
                    >
                      <MenuItem value="auto">Auto-detect Script Font</MenuItem>
                      {fonts.map((f) => (
                        <MenuItem key={f.id} value={f.id}>
                          {f.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TextField
                      type="color"
                      size="small"
                      label="Color"
                      value={replaceColor}
                      onChange={(e) => setReplaceColor(e.target.value)}
                      sx={{ width: 90 }}
                    />
                    <FormControl size="small" sx={{ flex: 1 }}>
                      <InputLabel>Align</InputLabel>
                      <Select
                        label="Align"
                        value={replaceAlign}
                        onChange={(e) => setReplaceAlign(e.target.value as 'left' | 'center' | 'right')}
                      >
                        <MenuItem value="left">Left</MenuItem>
                        <MenuItem value="center">Center</MenuItem>
                        <MenuItem value="right">Right</MenuItem>
                      </Select>
                    </FormControl>
                  </Stack>
                  <Stack direction="row" spacing={1}>
                    <FormControlLabel
                      control={<Switch size="small" checked={replaceBold} onChange={(e) => setReplaceBold(e.target.checked)} />}
                      label={<Typography variant="caption">Bold</Typography>}
                    />
                    <FormControlLabel
                      control={<Switch size="small" checked={replaceRtl} onChange={(e) => setReplaceRtl(e.target.checked)} />}
                      label={<Typography variant="caption">RTL</Typography>}
                    />
                  </Stack>
                  <Button
                    variant="contained"
                    color="secondary"
                    data-testid="img-replace-apply-btn"
                    onClick={handleApplyReplaceText}
                    sx={{ minHeight: 44 }}
                  >
                    Replace Text in Image
                  </Button>
                </Stack>
              )}

              {extractedText && (
                <TextField
                  size="small"
                  fullWidth
                  multiline
                  minRows={2}
                  maxRows={5}
                  label="Extracted OCR Text"
                  value={extractedText}
                  data-testid="img-extracted-text-output"
                  sx={{ mt: 1.25 }}
                />
              )}
            </Paper>

            {/* Add Text Layer Section */}
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                <Typography variant="subtitle2" fontWeight={700}>
                  Text Layers ({layers.filter((l) => l.kind === 'text').length})
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<TextFieldsIcon />}
                  data-testid="img-add-text-btn"
                  onClick={handleAddNewTextLayer}
                  sx={{ minHeight: 40 }}
                >
                  Add Text
                </Button>
              </Stack>

              {selectedLayer && selectedLayer.kind === 'text' && (
                <Stack spacing={1}>
                  <TextField
                    size="small"
                    fullWidth
                    label="Layer Text"
                    value={selectedLayer.text || ''}
                    onChange={(e) => onUpdateLayer(selectedLayer.id, { text: e.target.value })}
                    inputProps={{
                      'data-testid': 'img-layer-text-input',
                      style: {
                        fontFamily: resolvePreviewFontFamily(selectedLayer.font_id || 'noto-sans', fonts),
                      },
                    }}
                  />
                  <FormControl size="small" fullWidth>
                    <InputLabel>Font Family</InputLabel>
                    <Select
                      label="Font Family"
                      data-testid="img-layer-font-select"
                      value={selectedLayer.font_id || 'noto-sans'}
                      onChange={(e) => onUpdateLayer(selectedLayer.id, { font_id: e.target.value })}
                    >
                      {fonts.map((f) => (
                        <MenuItem key={f.id} value={f.id}>
                          {f.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <Box>
                    <Typography variant="caption">Font Size: {Math.round(selectedLayer.font_size || 32)}px</Typography>
                    <Slider
                      size="small"
                      min={12}
                      max={140}
                      value={selectedLayer.font_size || 32}
                      onChange={(_, v) => onUpdateLayer(selectedLayer.id, { font_size: v as number })}
                    />
                  </Box>
                  <Stack direction="row" spacing={1}>
                    <TextField
                      type="color"
                      size="small"
                      label="Fill"
                      value={selectedLayer.color || '#111827'}
                      onChange={(e) => onUpdateLayer(selectedLayer.id, { color: e.target.value })}
                      sx={{ flex: 1 }}
                    />
                    <TextField
                      type="color"
                      size="small"
                      label="Outline"
                      value={selectedLayer.outline_color || '#ffffff'}
                      onChange={(e) => onUpdateLayer(selectedLayer.id, { outline_color: e.target.value })}
                      sx={{ flex: 1 }}
                    />
                  </Stack>
                  <Box>
                    <Typography variant="caption">Outline Width: {selectedLayer.outline_width || 0}px</Typography>
                    <Slider
                      size="small"
                      min={0}
                      max={8}
                      value={selectedLayer.outline_width || 0}
                      onChange={(_, v) => onUpdateLayer(selectedLayer.id, { outline_width: v as number })}
                    />
                  </Box>
                  <Stack direction="row" flexWrap="wrap" gap={0.5}>
                    <FormControlLabel
                      control={<Switch size="small" checked={Boolean(selectedLayer.bold)} onChange={(e) => onUpdateLayer(selectedLayer.id, { bold: e.target.checked })} />}
                      label={<Typography variant="caption">Bold</Typography>}
                    />
                    <FormControlLabel
                      control={<Switch size="small" checked={Boolean(selectedLayer.italic)} onChange={(e) => onUpdateLayer(selectedLayer.id, { italic: e.target.checked })} />}
                      label={<Typography variant="caption">Italic</Typography>}
                    />
                    <FormControlLabel
                      control={<Switch size="small" checked={Boolean(selectedLayer.shadow)} onChange={(e) => onUpdateLayer(selectedLayer.id, { shadow: e.target.checked })} />}
                      label={<Typography variant="caption">Shadow</Typography>}
                    />
                    <FormControlLabel
                      control={<Switch size="small" checked={Boolean(selectedLayer.rtl)} onChange={(e) => onUpdateLayer(selectedLayer.id, { rtl: e.target.checked })} />}
                      label={<Typography variant="caption">RTL</Typography>}
                    />
                  </Stack>
                  <Button
                    size="small"
                    color="error"
                    startIcon={<DeleteOutlineIcon />}
                    onClick={() => onDeleteLayer(selectedLayer.id)}
                  >
                    Remove Layer
                  </Button>
                </Stack>
              )}

              {layers.length > 0 && (
                <Button
                  variant="contained"
                  fullWidth
                  sx={{ mt: 1, minHeight: 44 }}
                  data-testid="img-apply-layers-btn"
                  onClick={onApplyLayers}
                >
                  Bake All Layers onto Image ({layers.length})
                </Button>
              )}
            </Paper>

            {/* AI Translate Image Text */}
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Stack direction="row" alignItems="center" spacing={0.75} mb={0.75}>
                <TranslateIcon fontSize="small" color="primary" />
                <Typography variant="subtitle2" fontWeight={700}>
                  Translate Image Text (AI)
                </Typography>
              </Stack>

              {aiStatus && !aiStatus.configured ? (
                <Alert severity="info" data-testid="img-ai-unconfigured-alert">
                  {aiStatus.message || 'AI not configured'}
                </Alert>
              ) : (
                <Stack spacing={1}>
                  <Alert severity="info" sx={{ py: 0.4 }}>
                    <Typography variant="caption">{translateConsentNotice}</Typography>
                  </Alert>
                  <FormControl size="small" fullWidth>
                    <InputLabel id="img-translate-lang-label">Target Language</InputLabel>
                    <Select
                      labelId="img-translate-lang-label"
                      label="Target Language"
                      value={targetLang}
                      onChange={(e) => setTargetLang(e.target.value)}
                    >
                      {(languages.length > 0
                        ? languages
                        : [{ code: 'hi', name: 'Hindi', native_name: 'हिन्दी', font_id: 'noto-sans-devanagari', rtl: false }]
                      ).map((l) => (
                        <MenuItem key={l.code} value={l.name}>
                          {l.name} ({l.native_name})
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <Button
                    variant="outlined"
                    fullWidth
                    data-testid="img-translate-preview-btn"
                    onClick={handlePreviewTranslate}
                    sx={{ minHeight: 44 }}
                  >
                    Preview Translation
                  </Button>

                  {translatePreview.length > 0 && (
                    <Stack spacing={1}>
                      {translatePreview.map((item, idx) => (
                        <TextField
                          key={item.box_id}
                          size="small"
                          label={`From: "${item.original_text.slice(0, 28)}"`}
                          value={item.translated_text}
                          onChange={(e) =>
                            setTranslatePreview((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, translated_text: e.target.value } : p)),
                            )
                          }
                        />
                      ))}
                      <Button
                        variant="contained"
                        color="primary"
                        data-testid="img-translate-apply-btn"
                        onClick={handleApplyTranslate}
                        sx={{ minHeight: 44 }}
                      >
                        Apply Translation to Image
                      </Button>
                    </Stack>
                  )}
                </Stack>
              )}
            </Paper>
          </Stack>
        )}

        {subTab === 'adjust' && (
          <Stack spacing={1.5}>
            {/* Crop */}
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Crop
              </Typography>
              <Stack direction="row" spacing={1}>
                <Button
                  variant={cropMode ? 'contained' : 'outlined'}
                  startIcon={<CropIcon />}
                  data-testid="img-crop-toggle-btn"
                  onClick={() => {
                    onSetRegionMode(false);
                    onSetCropMode(!cropMode);
                  }}
                  sx={{ minHeight: 44, flex: 1 }}
                >
                  {cropMode ? 'Hide Crop Box' : 'Crop Region'}
                </Button>
                {cropMode && (
                  <Button
                    variant="contained"
                    color="success"
                    data-testid="img-crop-apply-btn"
                    onClick={() => runImageEdit('crop', { box: cropBox }, 'Cropped image')}
                    sx={{ minHeight: 44 }}
                  >
                    Apply Crop
                  </Button>
                )}
              </Stack>
            </Paper>

            {/* Rotate & Flip */}
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Rotate &amp; Flip
              </Typography>
              <Stack direction="row" spacing={1} mb={1}>
                <Button
                  variant="outlined"
                  startIcon={<RotateLeftIcon />}
                  onClick={() => runImageEdit('rotate', { angle: -90 }, 'Rotated -90°')}
                  sx={{ minHeight: 44, flex: 1 }}
                >
                  -90°
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<RotateRightIcon />}
                  data-testid="img-rotate-90-btn"
                  onClick={() => runImageEdit('rotate', { angle: 90 }, 'Rotated +90°')}
                  sx={{ minHeight: 44, flex: 1 }}
                >
                  +90°
                </Button>
              </Stack>
              <Stack direction="row" spacing={1} mb={1}>
                <Button
                  variant="outlined"
                  startIcon={<FlipIcon />}
                  onClick={() => runImageEdit('flip', { direction: 'horizontal' }, 'Flipped Horizontal')}
                  sx={{ minHeight: 44, flex: 1 }}
                >
                  Flip H
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<FlipIcon sx={{ transform: 'rotate(90deg)' }} />}
                  onClick={() => runImageEdit('flip', { direction: 'vertical' }, 'Flipped Vertical')}
                  sx={{ minHeight: 44, flex: 1 }}
                >
                  Flip V
                </Button>
              </Stack>
              <Typography variant="caption">Custom Angle: {customAngle}°</Typography>
              <Stack direction="row" spacing={1} alignItems="center">
                <Slider
                  size="small"
                  min={-180}
                  max={180}
                  value={customAngle}
                  onChange={(_, v) => setCustomAngle(v as number)}
                />
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => runImageEdit('rotate', { angle: customAngle }, `Rotated ${customAngle}°`)}
                >
                  Apply
                </Button>
              </Stack>
            </Paper>

            {/* Resize */}
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Resize (Max 4000 px)
              </Typography>
              <Stack direction="row" spacing={1} mb={1}>
                <TextField
                  type="number"
                  size="small"
                  label="Width"
                  value={resizeW}
                  onChange={(e) => {
                    const nextW = Math.max(1, Math.min(4000, Number(e.target.value) || 1));
                    setResizeW(nextW);
                    if (keepAspect && image.width > 0) {
                      setResizeH(Math.max(1, Math.min(4000, Math.round((nextW * image.height) / image.width))));
                    }
                  }}
                />
                <TextField
                  type="number"
                  size="small"
                  label="Height"
                  value={resizeH}
                  onChange={(e) => {
                    const nextH = Math.max(1, Math.min(4000, Number(e.target.value) || 1));
                    setResizeH(nextH);
                    if (keepAspect && image.height > 0) {
                      setResizeW(Math.max(1, Math.min(4000, Math.round((nextH * image.width) / image.height))));
                    }
                  }}
                />
              </Stack>
              <FormControlLabel
                control={<Switch size="small" checked={keepAspect} onChange={(e) => setKeepAspect(e.target.checked)} />}
                label={<Typography variant="caption">Lock aspect ratio</Typography>}
              />
              <Button
                variant="outlined"
                fullWidth
                onClick={() => runImageEdit('resize', { width: resizeW, height: resizeH }, 'Resized image')}
                sx={{ minHeight: 44 }}
              >
                Apply Resize
              </Button>
            </Paper>

            {/* Color Adjustments */}
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Brightness / Contrast / Saturation
              </Typography>
              <Typography variant="caption">Brightness: {brightness.toFixed(2)}</Typography>
              <Slider size="small" min={0.2} max={2.0} step={0.05} value={brightness} onChange={(_, v) => setBrightness(v as number)} />
              <Typography variant="caption">Contrast: {contrast.toFixed(2)}</Typography>
              <Slider size="small" min={0.2} max={2.0} step={0.05} value={contrast} onChange={(_, v) => setContrast(v as number)} />
              <Typography variant="caption">Saturation: {saturation.toFixed(2)}</Typography>
              <Slider size="small" min={0.0} max={2.5} step={0.05} value={saturation} onChange={(_, v) => setSaturation(v as number)} />
              <Button
                variant="outlined"
                fullWidth
                onClick={() =>
                  runImageEdit('adjust', { brightness, contrast, saturation }, 'Adjusted color tones')
                }
                sx={{ minHeight: 44 }}
              >
                Apply Adjustments
              </Button>
            </Paper>

            {/* Filters */}
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Filters
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={1}>
                {[
                  ['grayscale', 'Grayscale'],
                  ['sepia', 'Sepia'],
                  ['invert', 'Invert'],
                  ['sharpen', 'Sharpen'],
                  ['soft_blur', 'Soft Blur'],
                ].map(([id, label]) => (
                  <Chip
                    key={id}
                    label={label}
                    clickable
                    data-testid={`img-filter-${id}`}
                    onClick={() => runImageEdit('filter', { filter_name: id }, `Applied ${label} filter`)}
                    sx={{ minHeight: 36 }}
                  />
                ))}
              </Stack>
            </Paper>

            {/* Blur / Pixelate Region & Remove BG */}
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Blur / Pixelate Region
              </Typography>
              <Stack direction="row" spacing={1} mb={1}>
                <Button
                  size="small"
                  variant={regionEffectMode === 'blur' ? 'contained' : 'outlined'}
                  onClick={() => setRegionEffectMode('blur')}
                  sx={{ flex: 1, minHeight: 40 }}
                >
                  Blur
                </Button>
                <Button
                  size="small"
                  variant={regionEffectMode === 'pixelate' ? 'contained' : 'outlined'}
                  onClick={() => setRegionEffectMode('pixelate')}
                  sx={{ flex: 1, minHeight: 40 }}
                >
                  Pixelate
                </Button>
              </Stack>
              <Typography variant="caption">Strength: {regionStrength}</Typography>
              <Slider size="small" min={4} max={40} value={regionStrength} onChange={(_, v) => setRegionStrength(v as number)} />
              <Stack direction="row" spacing={1}>
                <Button
                  variant={regionMode ? 'contained' : 'outlined'}
                  data-testid="img-region-toggle-btn"
                  onClick={() => {
                    onSetCropMode(false);
                    onSetRegionMode(!regionMode);
                  }}
                  sx={{ flex: 1, minHeight: 44 }}
                >
                  {regionMode ? 'Hide Box' : 'Select Box'}
                </Button>
                {regionMode && (
                  <Button
                    variant="contained"
                    color="warning"
                    data-testid="img-region-apply-btn"
                    onClick={() =>
                      runImageEdit(
                        'region_effect',
                        { mode: regionEffectMode, box: regionBox, strength: regionStrength },
                        `Applied ${regionEffectMode}`,
                      )
                    }
                    sx={{ minHeight: 44 }}
                  >
                    Apply
                  </Button>
                )}
              </Stack>

              <Divider sx={{ my: 1.5 }} />
              <Button
                variant="outlined"
                color="secondary"
                fullWidth
                startIcon={<AutoFixHighOutlinedIcon />}
                data-testid="img-remove-bg-btn"
                onClick={() => runImageEdit('remove_bg', {}, 'Removed background')}
                sx={{ minHeight: 44 }}
              >
                Remove Background (rembg, &le;2048px)
              </Button>
            </Paper>
          </Stack>
        )}

        {subTab === 'elements' && (
          <Stack spacing={1.5}>
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Shapes &amp; Arrows
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={1}>
                <Button variant="outlined" onClick={() => handleAddElement('rect')} sx={{ minHeight: 44 }}>
                  Rectangle
                </Button>
                <Button variant="outlined" onClick={() => handleAddElement('circle')} sx={{ minHeight: 44 }}>
                  Circle
                </Button>
                <Button variant="outlined" onClick={() => handleAddElement('line')} sx={{ minHeight: 44 }}>
                  Line
                </Button>
                <Button variant="outlined" data-testid="img-add-arrow-btn" onClick={() => handleAddElement('arrow')} sx={{ minHeight: 44 }}>
                  Arrow
                </Button>
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Stickers &amp; Badges
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={1}>
                {['star', 'check', 'warning', 'heart', 'approved'].map((st) => (
                  <Button
                    key={st}
                    variant="outlined"
                    size="small"
                    onClick={() => handleAddElement('sticker', st)}
                    sx={{ minHeight: 44, textTransform: 'capitalize' }}
                  >
                    {st}
                  </Button>
                ))}
              </Stack>
            </Paper>

            {selectedLayer && selectedLayer.kind !== 'text' && (
              <Paper variant="outlined" sx={{ p: 1.5 }}>
                <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                  Selected Element Style
                </Typography>
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1}>
                    <TextField
                      type="color"
                      size="small"
                      label="Stroke / Color"
                      value={selectedLayer.color || '#ef4444'}
                      onChange={(e) => onUpdateLayer(selectedLayer.id, { color: e.target.value })}
                      sx={{ flex: 1 }}
                    />
                    <TextField
                      type="color"
                      size="small"
                      label="Fill"
                      value={
                        selectedLayer.fill_color && selectedLayer.fill_color !== 'transparent'
                          ? selectedLayer.fill_color
                          : '#ffffff'
                      }
                      onChange={(e) => onUpdateLayer(selectedLayer.id, { fill_color: e.target.value })}
                      sx={{ flex: 1 }}
                    />
                  </Stack>
                  <Typography variant="caption">Stroke Width: {selectedLayer.stroke_width || 4}px</Typography>
                  <Slider
                    size="small"
                    min={1}
                    max={20}
                    value={selectedLayer.stroke_width || 4}
                    onChange={(_, v) => onUpdateLayer(selectedLayer.id, { stroke_width: v as number })}
                  />
                  <Button
                    size="small"
                    color="error"
                    startIcon={<DeleteOutlineIcon />}
                    onClick={() => onDeleteLayer(selectedLayer.id)}
                  >
                    Delete Selected
                  </Button>
                </Stack>
              </Paper>
            )}

            {layers.length > 0 && (
              <Button
                variant="contained"
                fullWidth
                onClick={onApplyLayers}
                sx={{ minHeight: 44 }}
              >
                Bake Layers onto Image ({layers.length})
              </Button>
            )}
          </Stack>
        )}

        {subTab === 'export' && (
          <Stack spacing={1.5}>
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Download Edited Image
              </Typography>
              <Stack spacing={1.25}>
                <FormControl size="small" fullWidth>
                  <InputLabel id="img-export-fmt-label">Format</InputLabel>
                  <Select
                    labelId="img-export-fmt-label"
                    label="Format"
                    value={exportFormat}
                    onChange={(e) => setExportFormat(e.target.value as 'png' | 'jpg' | 'webp')}
                  >
                    <MenuItem value="png">PNG (Lossless / Transparency)</MenuItem>
                    <MenuItem value="jpg">JPG (Compressed Photo)</MenuItem>
                    <MenuItem value="webp">WebP (Modern Compact)</MenuItem>
                  </Select>
                </FormControl>
                <Box>
                  <Typography variant="caption">Quality: {exportQuality}%</Typography>
                  <Slider
                    size="small"
                    min={50}
                    max={100}
                    value={exportQuality}
                    onChange={(_, v) => setExportQuality(v as number)}
                  />
                </Box>
                <Button
                  variant="contained"
                  fullWidth
                  startIcon={<DownloadOutlinedIcon />}
                  data-testid="img-export-download-btn"
                  onClick={() => onExportImage(exportFormat, exportQuality)}
                  sx={{ minHeight: 44 }}
                >
                  Download {exportFormat.toUpperCase()}
                </Button>
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Use in PDF Editor
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                Convert this edited image into a PDF and continue editing pages, signatures, or AI tools.
              </Typography>
              <Button
                variant="outlined"
                fullWidth
                startIcon={<PictureAsPdfOutlinedIcon />}
                data-testid="img-to-pdf-btn"
                onClick={onSendToPdfEditor}
                sx={{ minHeight: 44 }}
              >
                Convert to PDF &amp; Open Editor
              </Button>
            </Paper>
          </Stack>
        )}
      </Box>
    </Box>
  );
}
