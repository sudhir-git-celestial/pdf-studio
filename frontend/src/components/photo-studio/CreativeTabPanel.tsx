import React, { useRef, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Divider,
  Slider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PaletteOutlinedIcon from '@mui/icons-material/PaletteOutlined';
import GridViewRoundedIcon from '@mui/icons-material/GridViewRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import type { ImageToolsItem, PhotoStudioCreativeState } from '../../types';

interface CreativeTabPanelProps {
  state: PhotoStudioCreativeState;
  uploadedPhotos: ImageToolsItem[];
  disabled: boolean;
  hasActivePhoto: boolean;
  onChange: (next: PhotoStudioCreativeState) => void;
  onApplyCreative: () => void;
  onOpenInImageStudio: () => void;
  onCreateCollage: (opts: { cols: number; tile_w: number; tile_h: number; gap_px: number; as_pdf: boolean }) => void;
}

const FILTERS: Array<{ id: PhotoStudioCreativeState['filter_preset']; label: string }> = [
  { id: 'none', label: 'Original' },
  { id: 'natural', label: 'Natural' },
  { id: 'warm', label: 'Warm' },
  { id: 'cool', label: 'Cool' },
  { id: 'bw', label: 'B&W' },
  { id: 'film', label: 'Film' },
  { id: 'vivid', label: 'Vivid' },
];

const ARTISTICS: Array<{ id: PhotoStudioCreativeState['artistic']; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'sketch', label: 'Sketch' },
  { id: 'pencil', label: 'Pencil' },
  { id: 'cartoon', label: 'Cartoon' },
  { id: 'oil_paint', label: 'Oil Paint' },
];

export const CreativeTabPanel: React.FC<CreativeTabPanelProps> = ({
  state,
  uploadedPhotos,
  disabled,
  hasActivePhoto,
  onChange,
  onApplyCreative,
  onOpenInImageStudio,
  onCreateCollage,
}) => {
  const lutInputRef = useRef<HTMLInputElement | null>(null);
  const [collageCols, setCollageCols] = useState(2);

  const patch = (p: Partial<PhotoStudioCreativeState>) => onChange({ ...state, ...p });

  const handleLutUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    patch({ lut_text: text });
    e.target.value = '';
  };

  return (
    <Stack spacing={1.5} data-testid="photo-creative-tab-panel">
      <Box>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Color Looks & Film Presets
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={0.6}>
          {FILTERS.map((f) => (
            <Chip
              key={f.id}
              size="small"
              label={f.label}
              color={state.filter_preset === f.id ? 'primary' : 'default'}
              variant={state.filter_preset === f.id ? 'filled' : 'outlined'}
              onClick={() => patch({ filter_preset: f.id })}
              data-testid={`photo-creative-filter-${f.id}`}
            />
          ))}
        </Stack>
      </Box>

      <Box>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Artistic Styles (Classical OpenCV)
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={0.6}>
          {ARTISTICS.map((a) => (
            <Chip
              key={a.id}
              size="small"
              label={a.label}
              color={state.artistic === a.id ? 'secondary' : 'default'}
              variant={state.artistic === a.id ? 'filled' : 'outlined'}
              onClick={() => patch({ artistic: a.id })}
              data-testid={`photo-creative-artistic-${a.id}`}
            />
          ))}
        </Stack>
      </Box>

      <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
        <Stack spacing={1}>
          <Box>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption">Vignette</Typography>
              <Typography variant="caption" fontWeight={700}>{Math.round(state.vignette * 100)}%</Typography>
            </Stack>
            <Slider size="small" min={0} max={1} step={0.05} value={state.vignette} onChange={(_e, v) => patch({ vignette: v as number })} />
          </Box>
          <Box>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption">Film Grain</Typography>
              <Typography variant="caption" fontWeight={700}>{Math.round(state.grain * 100)}%</Typography>
            </Stack>
            <Slider size="small" min={0} max={1} step={0.05} value={state.grain} onChange={(_e, v) => patch({ grain: v as number })} />
          </Box>
          <Box>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption">Split-Tone Strength</Typography>
              <Typography variant="caption" fontWeight={700}>{Math.round(state.split_tone_strength * 100)}%</Typography>
            </Stack>
            <Slider
              size="small"
              min={0}
              max={1}
              step={0.05}
              value={state.split_tone_strength}
              onChange={(_e, v) => patch({ split_tone_strength: v as number })}
            />
            {state.split_tone_strength > 0 && (
              <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                <TextField
                  size="small"
                  label="Shadow"
                  type="color"
                  value={state.split_shadow_hex}
                  onChange={(e) => patch({ split_shadow_hex: e.target.value })}
                  sx={{ flex: 1 }}
                />
                <TextField
                  size="small"
                  label="Highlight"
                  type="color"
                  value={state.split_highlight_hex}
                  onChange={(e) => patch({ split_highlight_hex: e.target.value })}
                  sx={{ flex: 1 }}
                />
              </Stack>
            )}
          </Box>
        </Stack>
      </Box>

      <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
        <Typography variant="caption" fontWeight={700} display="block" gutterBottom>
          Frame &amp; Watermark + 3D LUT (.cube)
        </Typography>
        <Stack spacing={1}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Box sx={{ flex: 1 }}>
              <Typography variant="caption">Border ({state.border_px} px)</Typography>
              <Slider size="small" min={0} max={120} step={4} value={state.border_px} onChange={(_e, v) => patch({ border_px: v as number })} />
            </Box>
            <TextField
              size="small"
              type="color"
              value={state.border_color}
              onChange={(e) => patch({ border_color: e.target.value })}
              sx={{ width: 64 }}
            />
          </Stack>
          <TextField
            size="small"
            label="Subtle Watermark Text"
            value={state.watermark_text}
            onChange={(e) => patch({ watermark_text: e.target.value })}
            placeholder="© Your Name"
          />
          <Stack direction="row" spacing={1} alignItems="center">
            <input ref={lutInputRef} type="file" accept=".cube,.txt" hidden onChange={handleLutUpload} />
            <Button
              size="small"
              variant="outlined"
              startIcon={<UploadFileRoundedIcon />}
              onClick={() => lutInputRef.current?.click()}
            >
              {state.lut_text ? 'LUT Loaded (.cube)' : 'Import .cube LUT'}
            </Button>
            {state.lut_text && (
              <Button size="small" color="error" onClick={() => patch({ lut_text: null })}>
                Clear
              </Button>
            )}
          </Stack>
        </Stack>
      </Box>

      <Button
        variant="contained"
        startIcon={<PaletteOutlinedIcon />}
        onClick={onApplyCreative}
        disabled={disabled || !hasActivePhoto}
        data-testid="photo-apply-creative-btn"
      >
        Apply Creative Look
      </Button>

      <Button
        size="small"
        variant="outlined"
        startIcon={<OpenInNewRoundedIcon />}
        onClick={onOpenInImageStudio}
        disabled={disabled || !hasActivePhoto}
        data-testid="photo-creative-open-image-studio-btn"
      >
        Open in Image Studio (Text &amp; Stickers)
      </Button>

      <Divider />

      <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: 'background.default' }}>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Collage / Contact Sheet ({uploadedPhotos.length} photo{uploadedPhotos.length === 1 ? '' : 's'})
        </Typography>
        <Box sx={{ mb: 1 }}>
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="caption">Columns</Typography>
            <Typography variant="caption" fontWeight={700}>{collageCols}</Typography>
          </Stack>
          <Slider size="small" min={1} max={4} value={collageCols} onChange={(_e, v) => setCollageCols(v as number)} />
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<GridViewRoundedIcon />}
            disabled={disabled || uploadedPhotos.length === 0}
            onClick={() => onCreateCollage({ cols: collageCols, tile_w: 500, tile_h: 500, gap_px: 16, as_pdf: false })}
            data-testid="photo-creative-collage-jpg-btn"
            sx={{ flex: 1 }}
          >
            Export JPG
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={disabled || uploadedPhotos.length === 0}
            onClick={() => onCreateCollage({ cols: collageCols, tile_w: 500, tile_h: 500, gap_px: 16, as_pdf: true })}
            data-testid="photo-creative-collage-pdf-btn"
            sx={{ flex: 1 }}
          >
            Contact PDF
          </Button>
        </Stack>
      </Box>
    </Stack>
  );
};
