import { useRef } from 'react';
import {
  Box,
  Button,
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
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import WallpaperOutlinedIcon from '@mui/icons-material/WallpaperOutlined';
import AutoFixNormalOutlinedIcon from '@mui/icons-material/AutoFixNormalOutlined';
import UndoIcon from '@mui/icons-material/Undo';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import SparklesIcon from '@mui/icons-material/AutoAwesome';
import type { PhotoDistractionSuggestion, PhotoStudioBackgroundState } from '../../types';

export const DEFAULT_BACKGROUND_STATE: PhotoStudioBackgroundState = {
  action: 'replace',
  model_id: 'rembg_isnet',
  feather: 1.2,
  shift_edge: 0,
  hair_detail: 0.5,
  halo_cleanup: 0.35,
  replace_mode: 'transparent',
  color: '#ffffff',
  gradient_start: '#dbeafe',
  gradient_end: '#f8fafc',
  bg_image_id: null,
  blur_strength: 16,
  bg_denoise: 0.25,
  bg_dehaze: 0.2,
  bg_auto_tone: false,
  bg_exposure: 0,
};

interface BackgroundTabPanelProps {
  value: PhotoStudioBackgroundState;
  onChange: (next: PhotoStudioBackgroundState) => void;
  bgToolMode: 'background' | 'magic_eraser';
  onChangeBgToolMode: (m: 'background' | 'magic_eraser') => void;
  brushMode: 'add' | 'erase' | 'none';
  onChangeBrushMode: (m: 'add' | 'erase' | 'none') => void;
  brushSize: number;
  onChangeBrushSize: (s: number) => void;
  strokeCount: number;
  onUndoStroke: () => void;
  onClearStrokes: () => void;
  onUploadCustomBg: (file: File) => Promise<void>;
  onSuggestDistractions: () => Promise<void>;
  suggestions: PhotoDistractionSuggestion[];
  onApplySuggestion: (s: PhotoDistractionSuggestion) => void;
}

export function BackgroundTabPanel({
  value,
  onChange,
  bgToolMode,
  onChangeBgToolMode,
  brushMode,
  onChangeBrushMode,
  brushSize,
  onChangeBrushSize,
  strokeCount,
  onUndoStroke,
  onClearStrokes,
  onUploadCustomBg,
  onSuggestDistractions,
  suggestions,
  onApplySuggestion,
}: BackgroundTabPanelProps) {
  const bgFileRef = useRef<HTMLInputElement>(null);
  const update = (patch: Partial<PhotoStudioBackgroundState>) => onChange({ ...value, ...patch });

  return (
    <Stack spacing={1.5} data-testid="photo-background-tab-panel">
      <Typography variant="subtitle2" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <WallpaperOutlinedIcon fontSize="small" color="primary" />
        Background &amp; Magic Eraser
      </Typography>

      {/* Switch between Background Cutout/Replace & LaMa Magic Eraser */}
      <ToggleButtonGroup
        size="small"
        exclusive
        fullWidth
        value={bgToolMode}
        onChange={(_, next) => {
          if (!next) return;
          onChangeBgToolMode(next);
          if (next === 'magic_eraser') {
            onChangeBrushMode('erase');
          } else if (brushMode !== 'none') {
            onChangeBrushMode('none');
          }
        }}
      >
        <ToggleButton value="background" data-testid="bg-submode-cutout" sx={{ minHeight: 40, textTransform: 'none' }}>
          Background
        </ToggleButton>
        <ToggleButton value="magic_eraser" data-testid="bg-submode-eraser" sx={{ minHeight: 40, textTransform: 'none' }}>
          Magic Eraser
        </ToggleButton>
      </ToggleButtonGroup>

      {bgToolMode === 'background' ? (
        <>
          {/* Cutout Model + Action */}
          <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
            <Stack spacing={1.25}>
              <FormControl size="small" fullWidth>
                <InputLabel>Background Model</InputLabel>
                <Select
                  label="Background Model"
                  value={value.model_id}
                  onChange={(e) => update({ model_id: e.target.value as 'rembg_isnet' | 'birefnet_general' })}
                >
                  <MenuItem value="rembg_isnet">ISNet General Use (Fast)</MenuItem>
                  <MenuItem value="birefnet_general">BiRefNet Lite (High Hair Detail)</MenuItem>
                </Select>
              </FormControl>

              <FormControl size="small" fullWidth>
                <InputLabel>Mode</InputLabel>
                <Select
                  label="Mode"
                  value={value.action}
                  data-testid="bg-action-select"
                  onChange={(e) =>
                    update({ action: e.target.value as PhotoStudioBackgroundState['action'] })
                  }
                >
                  <MenuItem value="replace">Remove &amp; Replace Backdrop</MenuItem>
                  <MenuItem value="remove">Transparent Cutout PNG</MenuItem>
                  <MenuItem value="enhance_bg">Enhance Background Only</MenuItem>
                </Select>
              </FormControl>

              {value.action === 'replace' && (
                <>
                  <FormControl size="small" fullWidth>
                    <InputLabel>Backdrop Fill</InputLabel>
                    <Select
                      label="Backdrop Fill"
                      value={value.replace_mode}
                      data-testid="bg-replace-mode-select"
                      onChange={(e) =>
                        update({
                          replace_mode: e.target.value as PhotoStudioBackgroundState['replace_mode'],
                        })
                      }
                    >
                      <MenuItem value="transparent">Transparent</MenuItem>
                      <MenuItem value="solid">Solid Color</MenuItem>
                      <MenuItem value="gradient">Linear Gradient</MenuItem>
                      <MenuItem value="blur">Portrait Bokeh Blur</MenuItem>
                      <MenuItem value="image">Custom Image</MenuItem>
                    </Select>
                  </FormControl>

                  {value.replace_mode === 'solid' && (
                    <TextField
                      size="small"
                      label="Solid Color (#Hex)"
                      value={value.color}
                      onChange={(e) => update({ color: e.target.value })}
                      inputProps={{ 'data-testid': 'bg-solid-color-input' }}
                      fullWidth
                    />
                  )}

                  {value.replace_mode === 'gradient' && (
                    <Stack direction="row" spacing={1}>
                      <TextField
                        size="small"
                        label="Top Color"
                        value={value.gradient_start}
                        onChange={(e) => update({ gradient_start: e.target.value })}
                        fullWidth
                      />
                      <TextField
                        size="small"
                        label="Bottom Color"
                        value={value.gradient_end}
                        onChange={(e) => update({ gradient_end: e.target.value })}
                        fullWidth
                      />
                    </Stack>
                  )}

                  {value.replace_mode === 'blur' && (
                    <Box>
                      <Typography variant="caption">
                        Portrait Bokeh Strength: {value.blur_strength} px
                      </Typography>
                      <Slider
                        size="small"
                        min={4}
                        max={40}
                        value={value.blur_strength}
                        onChange={(_, v) => update({ blur_strength: v as number })}
                      />
                    </Box>
                  )}

                  {value.replace_mode === 'image' && (
                    <>
                      <input
                        ref={bgFileRef}
                        type="file"
                        accept="image/*"
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void onUploadCustomBg(f);
                          e.target.value = '';
                        }}
                      />
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<CloudUploadOutlinedIcon />}
                        onClick={() => bgFileRef.current?.click()}
                        sx={{ minHeight: 40 }}
                      >
                        {value.bg_image_id ? 'Change Backdrop Photo' : 'Upload Backdrop Photo'}
                      </Button>
                    </>
                  )}
                </>
              )}

              {value.action === 'enhance_bg' && (
                <Stack spacing={0.75}>
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={value.bg_auto_tone}
                        onChange={(e) => update({ bg_auto_tone: e.target.checked })}
                      />
                    }
                    label={<Typography variant="caption">Auto Tone Background</Typography>}
                  />
                  <Typography variant="caption">BG Denoise: {Math.round(value.bg_denoise * 100)}%</Typography>
                  <Slider
                    size="small"
                    min={0}
                    max={1}
                    step={0.05}
                    value={value.bg_denoise}
                    onChange={(_, v) => update({ bg_denoise: v as number })}
                  />
                  <Typography variant="caption">BG Brighten: {value.bg_exposure.toFixed(2)}</Typography>
                  <Slider
                    size="small"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={value.bg_exposure}
                    onChange={(_, v) => update({ bg_exposure: v as number })}
                  />
                </Stack>
              )}
            </Stack>
          </Paper>

          {/* Edge Refine & Mask Brush */}
          <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
            <Stack spacing={1}>
              <Typography variant="caption" fontWeight={700}>
                Edge Refine &amp; Hair / Halo Cleanup
              </Typography>
              <Box>
                <Typography variant="caption">Feather: {value.feather.toFixed(1)} px</Typography>
                <Slider
                  size="small"
                  min={0}
                  max={10}
                  step={0.2}
                  value={value.feather}
                  onChange={(_, v) => update({ feather: v as number })}
                />
              </Box>
              <Box>
                <Typography variant="caption">Shift Edge: {value.shift_edge} px</Typography>
                <Slider
                  size="small"
                  min={-10}
                  max={10}
                  step={1}
                  value={value.shift_edge}
                  onChange={(_, v) => update({ shift_edge: v as number })}
                />
              </Box>
              <Box>
                <Typography variant="caption">Hair Detail: {Math.round(value.hair_detail * 100)}%</Typography>
                <Slider
                  size="small"
                  min={0}
                  max={1}
                  step={0.05}
                  value={value.hair_detail}
                  onChange={(_, v) => update({ hair_detail: v as number })}
                />
              </Box>
              <Box>
                <Typography variant="caption">Halo Cleanup: {Math.round(value.halo_cleanup * 100)}%</Typography>
                <Slider
                  size="small"
                  min={0}
                  max={1}
                  step={0.05}
                  value={value.halo_cleanup}
                  onChange={(_, v) => update({ halo_cleanup: v as number })}
                />
              </Box>

              <Typography variant="caption" fontWeight={700}>
                Brush Add / Erase Mask ({strokeCount} strokes)
              </Typography>
              <ToggleButtonGroup
                size="small"
                exclusive
                fullWidth
                value={brushMode}
                onChange={(_, next) => {
                  if (next) onChangeBrushMode(next);
                }}
              >
                <ToggleButton value="none" sx={{ minHeight: 36, textTransform: 'none' }}>
                  Slider
                </ToggleButton>
                <ToggleButton value="add" sx={{ minHeight: 36, textTransform: 'none' }}>
                  Keep (+)
                </ToggleButton>
                <ToggleButton value="erase" sx={{ minHeight: 36, textTransform: 'none' }}>
                  Remove (-)
                </ToggleButton>
              </ToggleButtonGroup>
            </Stack>
          </Paper>
        </>
      ) : (
        /* Magic Eraser (LaMa Inpainting) */
        <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
          <Stack spacing={1.25}>
            <Typography variant="caption" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <AutoFixNormalOutlinedIcon fontSize="small" color="primary" />
              Magic Eraser (LaMa Inpainting)
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Brush over unwanted objects or blemishes in the canvas ({strokeCount} stroke(s) painted), then click Apply.
            </Typography>

            <Box>
              <Typography variant="caption">Brush Size: {brushSize} px</Typography>
              <Slider
                size="small"
                min={6}
                max={64}
                value={brushSize}
                onChange={(_, v) => onChangeBrushSize(v as number)}
              />
            </Box>

            <Stack direction="row" spacing={1}>
              <Button
                size="small"
                variant="outlined"
                startIcon={<UndoIcon />}
                disabled={strokeCount === 0}
                onClick={onUndoStroke}
                fullWidth
                sx={{ minHeight: 38 }}
              >
                Undo Stroke
              </Button>
              <Button
                size="small"
                variant="outlined"
                color="error"
                startIcon={<DeleteOutlineIcon />}
                disabled={strokeCount === 0}
                onClick={onClearStrokes}
                fullWidth
                sx={{ minHeight: 38 }}
              >
                Clear
              </Button>
            </Stack>

            <Button
              size="small"
              variant="outlined"
              startIcon={<SparklesIcon />}
              data-testid="suggest-distractions-btn"
              onClick={() => void onSuggestDistractions()}
              sx={{ minHeight: 40 }}
            >
              Suggest Small Distractions
            </Button>

            {suggestions.length > 0 && (
              <Stack spacing={0.5}>
                <Typography variant="caption" color="text.secondary">
                  Found {suggestions.length} spot(s) — tap to mask:
                </Typography>
                <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                  {suggestions.map((sg) => (
                    <Button
                      key={sg.id}
                      size="small"
                      variant="outlined"
                      color="warning"
                      data-testid={`distraction-chip-${sg.id}`}
                      onClick={() => onApplySuggestion(sg)}
                      sx={{ minHeight: 32 }}
                    >
                      {sg.id} ({sg.area_px}px)
                    </Button>
                  ))}
                </Stack>
              </Stack>
            )}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
