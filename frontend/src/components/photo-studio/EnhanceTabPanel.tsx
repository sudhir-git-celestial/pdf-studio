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
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import ZoomOutMapOutlinedIcon from '@mui/icons-material/ZoomOutMapOutlined';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import Checkbox from '@mui/material/Checkbox';
import type { PhotoStudioAutoEnhanceState, PhotoStudioEnhanceState } from '../../types';

export const DEFAULT_AUTO_ENHANCE_STATE: PhotoStudioAutoEnhanceState = {
  enable_denoise: true,
  enable_face_restore: true,
  enable_upscale: false,
  enable_tone: true,
  enable_sharpen: true,
  upscale_scale: 2,
  restore_method: 'codeformer',
  fidelity: 0.7,
};

export const DEFAULT_ENHANCE_STATE: PhotoStudioEnhanceState = {
  denoise: 0,
  deblur: 0,
  low_light: 0,
  dehaze: 0,
  auto_tone: false,
  white_balance: 0,
  exposure: 0,
  shadows: 0,
  highlights: 0,
  vibrance: 0,
  upscale_scale: 1,
  tile_size: 256,
  max_longest_side: 8000,
  grain_match: 0,
};

interface EnhanceTabPanelProps {
  value: PhotoStudioEnhanceState;
  onChange: (next: PhotoStudioEnhanceState) => void;
  autoEnhanceEnabled: boolean;
  onToggleAutoEnhance: (enabled: boolean) => void;
  autoEnhanceState: PhotoStudioAutoEnhanceState;
  onChangeAutoEnhanceState: (next: PhotoStudioAutoEnhanceState) => void;
  estimate: { estimated_seconds: number; device_label: string } | null;
  onReset: () => void;
}

export function EnhanceTabPanel({
  value,
  onChange,
  autoEnhanceEnabled,
  onToggleAutoEnhance,
  autoEnhanceState,
  onChangeAutoEnhanceState,
  estimate,
  onReset,
}: EnhanceTabPanelProps) {
  const update = (patch: Partial<PhotoStudioEnhanceState>) => onChange({ ...value, ...patch });
  const updateAe = (patch: Partial<PhotoStudioAutoEnhanceState>) =>
    onChangeAutoEnhanceState({ ...autoEnhanceState, ...patch });

  return (
    <Stack spacing={1.5} data-testid="photo-enhance-tab-panel">
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="subtitle2" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <AutoFixHighOutlinedIcon fontSize="small" color="primary" />
          Whole Photo Enhance &amp; Upscale
        </Typography>
        <Button size="small" startIcon={<RestartAltIcon />} onClick={onReset} sx={{ minHeight: 34 }}>
          Reset
        </Button>
      </Stack>

      {/* One-Click Auto Enhance Chain */}
      <Paper
        variant="outlined"
        sx={{
          p: 1.25,
          borderRadius: 2,
          borderColor: autoEnhanceEnabled ? 'primary.main' : 'divider',
        }}
      >
        <Stack spacing={1}>
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={autoEnhanceEnabled}
                onChange={(e) => onToggleAutoEnhance(e.target.checked)}
                data-testid="auto-enhance-enable-switch"
              />
            }
            label={
              <Typography variant="caption" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <AutoAwesomeOutlinedIcon fontSize="small" color="primary" />
                One-Click Auto Enhance Chain
              </Typography>
            }
          />
          {autoEnhanceEnabled && (
            <Stack spacing={0.25} sx={{ pl: 1 }}>
              <FormControlLabel
                control={<Checkbox size="small" checked={autoEnhanceState.enable_denoise} onChange={(e) => updateAe({ enable_denoise: e.target.checked })} />}
                label={<Typography variant="caption">1. Denoise (NLMeans)</Typography>}
              />
              <FormControlLabel
                control={<Checkbox size="small" checked={autoEnhanceState.enable_face_restore} onChange={(e) => updateAe({ enable_face_restore: e.target.checked })} data-testid="ae-step-face" />}
                label={<Typography variant="caption">2. Face Restore (if faces detected)</Typography>}
              />
              <FormControlLabel
                control={<Checkbox size="small" checked={autoEnhanceState.enable_upscale} onChange={(e) => updateAe({ enable_upscale: e.target.checked })} data-testid="ae-step-upscale" />}
                label={<Typography variant="caption">3. Upscale 2×</Typography>}
              />
              <FormControlLabel
                control={<Checkbox size="small" checked={autoEnhanceState.enable_tone} onChange={(e) => updateAe({ enable_tone: e.target.checked })} />}
                label={<Typography variant="caption">4. Auto Tone &amp; Vibrance</Typography>}
              />
              <FormControlLabel
                control={<Checkbox size="small" checked={autoEnhanceState.enable_sharpen} onChange={(e) => updateAe({ enable_sharpen: e.target.checked })} />}
                label={<Typography variant="caption">5. Crisp Sharpen</Typography>}
              />
            </Stack>
          )}
        </Stack>
      </Paper>

      {estimate && (
        <Paper variant="outlined" sx={{ px: 1.25, py: 0.75, borderRadius: 2, bgcolor: 'action.hover' }}>
          <Typography variant="caption" color="text.secondary" data-testid="enhance-eta-text">
            Estimated time: ~{estimate.estimated_seconds}s on <strong>{estimate.device_label}</strong>
          </Typography>
        </Paper>
      )}

      {/* HD Upscale (Real-ESRGAN) */}
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
        <Stack spacing={1.25}>
          <Typography variant="caption" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <ZoomOutMapOutlinedIcon fontSize="small" color="primary" />
            HD Upscale (Real-ESRGAN)
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            fullWidth
            value={value.upscale_scale}
            onChange={(_, v) => {
              if (v) update({ upscale_scale: v as 1 | 2 | 4 });
            }}
          >
            <ToggleButton value={1} data-testid="upscale-1x-btn" sx={{ minHeight: 40 }}>
              1× (Off)
            </ToggleButton>
            <ToggleButton value={2} data-testid="upscale-2x-btn" sx={{ minHeight: 40 }}>
              2× HD
            </ToggleButton>
            <ToggleButton value={4} data-testid="upscale-4x-btn" sx={{ minHeight: 40 }}>
              4× Ultra
            </ToggleButton>
          </ToggleButtonGroup>

          {value.upscale_scale > 1 && (
            <>
              <Stack direction="row" spacing={1}>
                <FormControl size="small" fullWidth>
                  <InputLabel>Tile Size</InputLabel>
                  <Select
                    label="Tile Size"
                    value={value.tile_size}
                    onChange={(e) => update({ tile_size: Number(e.target.value) })}
                  >
                    <MenuItem value={128}>128 px (Low VRAM)</MenuItem>
                    <MenuItem value={256}>256 px (Balanced)</MenuItem>
                    <MenuItem value={512}>512 px (Fast)</MenuItem>
                  </Select>
                </FormControl>
                <TextField
                  size="small"
                  type="number"
                  label="Max side (px)"
                  value={value.max_longest_side}
                  onChange={(e) => update({ max_longest_side: Math.max(256, Math.min(12000, Number(e.target.value) || 8000)) })}
                  inputProps={{ min: 256, max: 12000 }}
                  fullWidth
                />
              </Stack>
              <Box>
                <Typography variant="caption">
                  Film Grain Match (avoids plastic skin): {Math.round(value.grain_match * 100)}%
                </Typography>
                <Slider
                  size="small"
                  min={0}
                  max={1}
                  step={0.05}
                  value={value.grain_match}
                  onChange={(_, v) => update({ grain_match: v as number })}
                />
              </Box>
            </>
          )}
        </Stack>
      </Paper>

      {/* Denoise / Deblur / Low-Light / Dehaze */}
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
        <Stack spacing={1}>
          <Typography variant="caption" fontWeight={700}>
            Detail &amp; Clarity
          </Typography>
          <Box>
            <Typography variant="caption">Denoise (NLMeans): {Math.round(value.denoise * 100)}%</Typography>
            <Slider
              size="small"
              min={0}
              max={1}
              step={0.05}
              value={value.denoise}
              onChange={(_, v) => update({ denoise: v as number })}
              data-testid="enhance-denoise-slider"
            />
          </Box>
          <Box>
            <Typography variant="caption">Deblur / Sharpen: {Math.round(value.deblur * 100)}%</Typography>
            <Slider
              size="small"
              min={0}
              max={1}
              step={0.05}
              value={value.deblur}
              onChange={(_, v) => update({ deblur: v as number })}
            />
          </Box>
          <Box>
            <Typography variant="caption">Low-Light Enhance: {Math.round(value.low_light * 100)}%</Typography>
            <Slider
              size="small"
              min={0}
              max={1}
              step={0.05}
              value={value.low_light}
              onChange={(_, v) => update({ low_light: v as number })}
            />
          </Box>
          <Box>
            <Typography variant="caption">Dehaze: {Math.round(value.dehaze * 100)}%</Typography>
            <Slider
              size="small"
              min={0}
              max={1}
              step={0.05}
              value={value.dehaze}
              onChange={(_, v) => update({ dehaze: v as number })}
            />
          </Box>
        </Stack>
      </Paper>

      {/* Color & Tone */}
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
        <Stack spacing={1}>
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={value.auto_tone}
                onChange={(e) => update({ auto_tone: e.target.checked })}
                data-testid="enhance-auto-tone-switch"
              />
            }
            label={<Typography variant="caption" fontWeight={700}>Auto Color &amp; Tone (CLAHE)</Typography>}
          />
          <Box>
            <Typography variant="caption">White Balance (Cool ↔ Warm): {value.white_balance.toFixed(2)}</Typography>
            <Slider
              size="small"
              min={-1}
              max={1}
              step={0.05}
              value={value.white_balance}
              onChange={(_, v) => update({ white_balance: v as number })}
            />
          </Box>
          <Box>
            <Typography variant="caption">Exposure: {value.exposure.toFixed(2)}</Typography>
            <Slider
              size="small"
              min={-1}
              max={1}
              step={0.05}
              value={value.exposure}
              onChange={(_, v) => update({ exposure: v as number })}
            />
          </Box>
          <Box>
            <Typography variant="caption">Shadows: {value.shadows.toFixed(2)}</Typography>
            <Slider
              size="small"
              min={-1}
              max={1}
              step={0.05}
              value={value.shadows}
              onChange={(_, v) => update({ shadows: v as number })}
            />
          </Box>
          <Box>
            <Typography variant="caption">Highlights: {value.highlights.toFixed(2)}</Typography>
            <Slider
              size="small"
              min={-1}
              max={1}
              step={0.05}
              value={value.highlights}
              onChange={(_, v) => update({ highlights: v as number })}
            />
          </Box>
          <Box>
            <Typography variant="caption">Vibrance: {value.vibrance.toFixed(2)}</Typography>
            <Slider
              size="small"
              min={-1}
              max={1}
              step={0.05}
              value={value.vibrance}
              onChange={(_, v) => update({ vibrance: v as number })}
            />
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
