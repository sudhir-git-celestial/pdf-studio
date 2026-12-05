import { useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Slider,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import CropIcon from '@mui/icons-material/Crop';
import RotateLeftIcon from '@mui/icons-material/RotateLeft';
import RotateRightIcon from '@mui/icons-material/RotateRight';
import FlipIcon from '@mui/icons-material/Flip';
import BookmarkAddOutlinedIcon from '@mui/icons-material/BookmarkAddOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import type {
  ImageToolsCompressState,
  ImageToolsCustomPreset,
  ImageToolsTelemetry,
  ImageToolsTransformState,
} from '../../types';

export const CROP_RATIOS: Array<{ id: string; label: string; ratio: number | undefined }> = [
  { id: 'free', label: 'Free', ratio: undefined },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: 'passport', label: 'Passport', ratio: 413 / 531 },
];

export const BUILTIN_SIZE_PRESETS: Array<{ id: string; label: string; w: number; h: number; dpi?: number }> = [
  { id: 'passport', label: 'Passport 413×531', w: 413, h: 531, dpi: 300 },
  { id: 'ig-sq', label: '1080×1080', w: 1080, h: 1080 },
  { id: 'ig-port', label: '1080×1350', w: 1080, h: 1350 },
  { id: 'ig-story', label: '1080×1920', w: 1080, h: 1920 },
  { id: 'hd', label: '1280×720', w: 1280, h: 720 },
  { id: 'fhd', label: '1920×1080', w: 1920, h: 1080 },
  { id: 'a4-150', label: 'A4 150 DPI', w: 1240, h: 1754, dpi: 150 },
  { id: 'a4-300', label: 'A4 300 DPI', w: 2480, h: 3508, dpi: 300 },
  { id: 'fav-512', label: 'Favicon 512', w: 512, h: 512 },
  { id: 'fav-180', label: 'Favicon 180', w: 180, h: 180 },
  { id: 'fav-32', label: 'Favicon 32', w: 32, h: 32 },
];

interface ResizeCropTabPanelProps {
  imageWidth: number;
  imageHeight: number;
  transform: ImageToolsTransformState;
  onChangeTransform: (next: ImageToolsTransformState) => void;
  aspectId: string;
  onChangeAspectId: (id: string) => void;
  combinedTargetEnabled: boolean;
  onToggleCombinedTarget: (enabled: boolean) => void;
  compressState: ImageToolsCompressState;
  onChangeCompressState: (next: ImageToolsCompressState) => void;
  customPresets: ImageToolsCustomPreset[];
  onSaveCustomPreset: (preset: ImageToolsCustomPreset) => void;
  onDeleteCustomPreset: (id: string) => void;
  telemetry: ImageToolsTelemetry | null;
}

export function ResizeCropTabPanel({
  imageWidth,
  imageHeight,
  transform,
  onChangeTransform,
  aspectId,
  onChangeAspectId,
  combinedTargetEnabled,
  onToggleCombinedTarget,
  compressState,
  onChangeCompressState,
  customPresets,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  telemetry,
}: ResizeCropTabPanelProps) {
  const [presetName, setPresetName] = useState('');
  const update = (patch: Partial<ImageToolsTransformState>) => onChangeTransform({ ...transform, ...patch });

  const cropPx = transform.crop_box
    ? transform.crop_unit === 'px'
      ? transform.crop_box
      : {
          x: Math.round(transform.crop_box.x * imageWidth),
          y: Math.round(transform.crop_box.y * imageHeight),
          width: Math.round(transform.crop_box.width * imageWidth),
          height: Math.round(transform.crop_box.height * imageHeight),
        }
    : { x: 0, y: 0, width: imageWidth, height: imageHeight };

  const setCropPx = (next: { x: number; y: number; width: number; height: number }) => {
    const x = Math.max(0, Math.min(imageWidth - 1, Math.round(next.x)));
    const y = Math.max(0, Math.min(imageHeight - 1, Math.round(next.y)));
    const width = Math.max(1, Math.min(imageWidth - x, Math.round(next.width)));
    const height = Math.max(1, Math.min(imageHeight - y, Math.round(next.height)));
    update({ crop_unit: 'px', crop_box: { x, y, width, height } });
  };

  return (
    <Stack spacing={1.5} data-testid="resize-crop-tab-panel">
      <Typography variant="subtitle2" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <CropIcon fontSize="small" color="primary" />
        Resize &amp; Interactive Crop
      </Typography>
      <Typography variant="caption" color="text.secondary">
        Order: orient → crop → rotate/flip → resize → sharpen → encode
      </Typography>

      {/* Crop Aspect & Numeric Pixel Inputs */}
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
        <Stack spacing={1}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="caption" fontWeight={700}>
              Interactive Crop (drag or arrow keys)
            </Typography>
            {transform.crop_box && (
              <Button size="small" variant="text" onClick={() => update({ crop_box: null })}>
                Reset Crop
              </Button>
            )}
          </Stack>
          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
            {CROP_RATIOS.map((r) => (
              <Chip
                key={r.id}
                label={r.label}
                size="small"
                color={aspectId === r.id ? 'primary' : 'default'}
                variant={aspectId === r.id ? 'filled' : 'outlined'}
                data-testid={`crop-ratio-${r.id}`}
                onClick={() => onChangeAspectId(r.id)}
                sx={{ minHeight: 32 }}
              />
            ))}
          </Stack>
          <Stack direction="row" spacing={0.75}>
            <TextField
              size="small"
              type="number"
              label="X"
              value={cropPx.x}
              onChange={(e) => setCropPx({ ...cropPx, x: Number(e.target.value) || 0 })}
              inputProps={{ min: 0, 'data-testid': 'crop-x-input' }}
            />
            <TextField
              size="small"
              type="number"
              label="Y"
              value={cropPx.y}
              onChange={(e) => setCropPx({ ...cropPx, y: Number(e.target.value) || 0 })}
              inputProps={{ min: 0, 'data-testid': 'crop-y-input' }}
            />
            <TextField
              size="small"
              type="number"
              label="W"
              value={cropPx.width}
              onChange={(e) => setCropPx({ ...cropPx, width: Number(e.target.value) || 1 })}
              inputProps={{ min: 1, 'data-testid': 'crop-w-input' }}
            />
            <TextField
              size="small"
              type="number"
              label="H"
              value={cropPx.height}
              onChange={(e) => setCropPx({ ...cropPx, height: Number(e.target.value) || 1 })}
              inputProps={{ min: 1, 'data-testid': 'crop-h-input' }}
            />
          </Stack>
        </Stack>
      </Paper>

      {/* Rotate / Straighten / Flip */}
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
        <Stack spacing={1}>
          <Stack direction="row" spacing={0.75}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<RotateLeftIcon />}
              onClick={() => update({ rotate_deg: (transform.rotate_deg - 90) % 360 })}
              fullWidth
              sx={{ minHeight: 40 }}
            >
              -90°
            </Button>
            <Button
              size="small"
              variant="outlined"
              startIcon={<RotateRightIcon />}
              onClick={() => update({ rotate_deg: (transform.rotate_deg + 90) % 360 })}
              fullWidth
              sx={{ minHeight: 40 }}
            >
              +90°
            </Button>
            <Button
              size="small"
              variant={transform.flip_h ? 'contained' : 'outlined'}
              startIcon={<FlipIcon />}
              onClick={() => update({ flip_h: !transform.flip_h })}
              sx={{ minHeight: 40 }}
            >
              H
            </Button>
            <Button
              size="small"
              variant={transform.flip_v ? 'contained' : 'outlined'}
              onClick={() => update({ flip_v: !transform.flip_v })}
              sx={{ minHeight: 40 }}
            >
              Flip V
            </Button>
          </Stack>
          <Typography variant="caption">
            Straighten angle: {transform.straighten_deg}° (Rotate total: {transform.rotate_deg}°)
          </Typography>
          <Slider
            size="small"
            min={-45}
            max={45}
            step={0.5}
            value={transform.straighten_deg}
            onChange={(_, v) => update({ straighten_deg: v as number })}
          />
        </Stack>
      </Paper>

      {/* Resize & Presets */}
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
        <Stack spacing={1.25}>
          <FormControl size="small" fullWidth>
            <InputLabel>Resize Mode</InputLabel>
            <Select
              label="Resize Mode"
              value={transform.resize_mode}
              data-testid="resize-mode-select"
              onChange={(e) =>
                update({ resize_mode: e.target.value as ImageToolsTransformState['resize_mode'] })
              }
            >
              <MenuItem value="none">Original / Crop only</MenuItem>
              <MenuItem value="exact">Exact Pixels (W × H)</MenuItem>
              <MenuItem value="percent">Scale Percent (%)</MenuItem>
              <MenuItem value="longest_side">Longest Side (px)</MenuItem>
              <MenuItem value="shortest_side">Shortest Side (px)</MenuItem>
            </Select>
          </FormControl>

          {transform.resize_mode === 'exact' && (
            <>
              <Stack direction="row" spacing={1}>
                <TextField
                  size="small"
                  type="number"
                  label="Width (px)"
                  value={transform.resize_width}
                  onChange={(e) => {
                    const w = e.target.value ? Math.max(1, Number(e.target.value)) : '';
                    if (w !== '' && transform.lock_aspect && imageWidth > 0) {
                      const h = Math.max(1, Math.round((w * imageHeight) / imageWidth));
                      update({ resize_width: w, resize_height: h });
                    } else {
                      update({ resize_width: w });
                    }
                  }}
                  inputProps={{ min: 1, max: 20000, 'data-testid': 'resize-width-input' }}
                  fullWidth
                />
                <TextField
                  size="small"
                  type="number"
                  label="Height (px)"
                  value={transform.resize_height}
                  onChange={(e) => {
                    const h = e.target.value ? Math.max(1, Number(e.target.value)) : '';
                    if (h !== '' && transform.lock_aspect && imageHeight > 0) {
                      const w = Math.max(1, Math.round((h * imageWidth) / imageHeight));
                      update({ resize_height: h, resize_width: w });
                    } else {
                      update({ resize_height: h });
                    }
                  }}
                  inputProps={{ min: 1, max: 20000, 'data-testid': 'resize-height-input' }}
                  fullWidth
                />
              </Stack>
              <Stack direction="row" spacing={1} alignItems="center">
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={transform.lock_aspect}
                      onChange={(e) => update({ lock_aspect: e.target.checked })}
                      data-testid="resize-lock-aspect-switch"
                    />
                  }
                  label={<Typography variant="caption">Lock aspect</Typography>}
                />
                <FormControl size="small" sx={{ flex: 1 }}>
                  <InputLabel>Fit Mode</InputLabel>
                  <Select
                    label="Fit Mode"
                    value={transform.fit_mode}
                    data-testid="resize-fit-mode-select"
                    onChange={(e) =>
                      update({ fit_mode: e.target.value as 'contain' | 'cover' | 'stretch' })
                    }
                  >
                    <MenuItem value="stretch">Stretch</MenuItem>
                    <MenuItem value="contain">Contain (Pad)</MenuItem>
                    <MenuItem value="cover">Cover (Crop to fill)</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              {transform.fit_mode === 'contain' && (
                <Stack direction="row" spacing={1} alignItems="center">
                  <TextField
                    size="small"
                    type="color"
                    label="Pad Color"
                    disabled={transform.bg_color === 'transparent'}
                    value={transform.bg_color === 'transparent' ? '#ffffff' : transform.bg_color}
                    onChange={(e) => update({ bg_color: e.target.value })}
                    sx={{ width: 90 }}
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={transform.bg_color === 'transparent'}
                        onChange={(e) =>
                          update({ bg_color: e.target.checked ? 'transparent' : '#ffffff' })
                        }
                      />
                    }
                    label={<Typography variant="caption">Transparent pad</Typography>}
                  />
                </Stack>
              )}
            </>
          )}

          {transform.resize_mode === 'percent' && (
            <TextField
              size="small"
              type="number"
              label="Scale (%)"
              value={transform.resize_percent}
              onChange={(e) => update({ resize_percent: Math.max(1, Math.min(500, Number(e.target.value) || 100)) })}
              inputProps={{ min: 1, max: 500, 'data-testid': 'resize-percent-input' }}
            />
          )}

          {transform.resize_mode === 'longest_side' && (
            <TextField
              size="small"
              type="number"
              label="Longest Side (px)"
              value={transform.longest_side}
              onChange={(e) => update({ longest_side: e.target.value ? Math.max(1, Number(e.target.value)) : '' })}
              inputProps={{ min: 1, max: 20000, 'data-testid': 'resize-longest-input' }}
            />
          )}

          {transform.resize_mode === 'shortest_side' && (
            <TextField
              size="small"
              type="number"
              label="Shortest Side (px)"
              value={transform.shortest_side}
              onChange={(e) => update({ shortest_side: e.target.value ? Math.max(1, Number(e.target.value)) : '' })}
              inputProps={{ min: 1, max: 20000, 'data-testid': 'resize-shortest-input' }}
            />
          )}

          {/* Presets */}
          <Typography variant="caption" fontWeight={700}>
            Size Presets (Passport, Social, A4, Favicon)
          </Typography>
          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
            {BUILTIN_SIZE_PRESETS.map((p) => (
              <Chip
                key={p.id}
                label={p.label}
                size="small"
                variant="outlined"
                data-testid={`size-preset-${p.id}`}
                onClick={() =>
                  update({
                    resize_mode: 'exact',
                    resize_width: p.w,
                    resize_height: p.h,
                    lock_aspect: false,
                    fit_mode: 'cover',
                    dpi: p.dpi ?? transform.dpi,
                  })
                }
                sx={{ minHeight: 32 }}
              />
            ))}
            {customPresets.map((cp) => (
              <Chip
                key={cp.id}
                label={`${cp.name} (${cp.width}×${cp.height})`}
                size="small"
                color="secondary"
                variant="outlined"
                onDelete={() => onDeleteCustomPreset(cp.id)}
                deleteIcon={<DeleteOutlineIcon />}
                onClick={() =>
                  update({
                    resize_mode: 'exact',
                    resize_width: cp.width,
                    resize_height: cp.height,
                    lock_aspect: false,
                    dpi: cp.dpi ?? transform.dpi,
                  })
                }
              />
            ))}
          </Stack>

          <Stack direction="row" spacing={0.75}>
            <TextField
              size="small"
              label="Save preset name"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              fullWidth
            />
            <Button
              size="small"
              variant="outlined"
              startIcon={<BookmarkAddOutlinedIcon />}
              disabled={!presetName.trim() || !transform.resize_width || !transform.resize_height}
              onClick={() => {
                onSaveCustomPreset({
                  id: `${Date.now()}`,
                  name: presetName.trim(),
                  width: Number(transform.resize_width),
                  height: Number(transform.resize_height),
                  dpi: transform.dpi ? Number(transform.dpi) : undefined,
                });
                setPresetName('');
              }}
              sx={{ whiteSpace: 'nowrap', minHeight: 40 }}
            >
              Save
            </Button>
          </Stack>

          <Stack direction="row" spacing={1}>
            <FormControl size="small" sx={{ flex: 1 }}>
              <InputLabel>Resampling</InputLabel>
              <Select
                label="Resampling"
                value={transform.resample}
                onChange={(e) =>
                  update({ resample: e.target.value as ImageToolsTransformState['resample'] })
                }
              >
                <MenuItem value="lanczos">Lanczos (Sharp default)</MenuItem>
                <MenuItem value="bicubic">Bicubic</MenuItem>
                <MenuItem value="bilinear">Bilinear</MenuItem>
                <MenuItem value="nearest">Nearest (Pixel art)</MenuItem>
              </Select>
            </FormControl>
            <TextField
              size="small"
              type="number"
              label="DPI"
              value={transform.dpi}
              onChange={(e) => update({ dpi: e.target.value ? Math.max(36, Number(e.target.value)) : '' })}
              inputProps={{ min: 36, max: 2400 }}
              sx={{ width: 92 }}
            />
          </Stack>

          <Typography variant="caption">Optional Sharpen: {transform.sharpen}</Typography>
          <Slider
            size="small"
            min={0}
            max={2}
            step={0.1}
            value={transform.sharpen}
            onChange={(_, v) => update({ sharpen: v as number })}
          />

          {/* Combined Resize + Compress to Target Size in 1 step */}
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={combinedTargetEnabled}
                onChange={(e) => onToggleCombinedTarget(e.target.checked)}
                data-testid="combined-target-switch"
              />
            }
            label={<Typography variant="caption" fontWeight={600}>Also compress to target size (one step)</Typography>}
          />
          {combinedTargetEnabled && (
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                type="number"
                label={`Max (${compressState.target_unit})`}
                value={compressState.target_max_val}
                onChange={(e) =>
                  onChangeCompressState({
                    ...compressState,
                    mode: 'target',
                    target_max_val: Math.max(5, Number(e.target.value) || 50),
                  })
                }
                inputProps={{ 'data-testid': 'combined-target-kb-input' }}
                fullWidth
              />
              <FormControl size="small" sx={{ width: 90 }}>
                <InputLabel>Unit</InputLabel>
                <Select
                  label="Unit"
                  value={compressState.target_unit}
                  onChange={(e) =>
                    onChangeCompressState({
                      ...compressState,
                      target_unit: e.target.value as 'KB' | 'MB',
                    })
                  }
                >
                  <MenuItem value="KB">KB</MenuItem>
                  <MenuItem value="MB">MB</MenuItem>
                </Select>
              </FormControl>
            </Stack>
          )}
        </Stack>
      </Paper>

      {telemetry?.upscaled && (
        <Alert severity="warning" data-testid="upscale-warning-alert">
          Upscaling enlarges pixels ({telemetry.original_width}×{telemetry.original_height} → {telemetry.width}×{telemetry.height}) and will not improve detail.
        </Alert>
      )}
    </Stack>
  );
}
