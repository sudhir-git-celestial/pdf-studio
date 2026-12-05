import {
  Alert,
  Box,
  Chip,
  Paper,
  Slider,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import SpaOutlinedIcon from '@mui/icons-material/SpaOutlined';
import type { PhotoFaceDetection, PhotoStudioRetouchState } from '../../types';

export const RETOUCH_PRESET_VALUES: Record<'natural' | 'clean' | 'studio', Omit<PhotoStudioRetouchState, 'preset' | 'selected_face_indices'>> = {
  natural: { blemish: 0.2, tone_evenness: 0.15, shine_reduction: 0.15, portrait_light: 0.1, shadow_fill: 0.1 },
  clean: { blemish: 0.4, tone_evenness: 0.3, shine_reduction: 0.35, portrait_light: 0.25, shadow_fill: 0.25 },
  studio: { blemish: 0.55, tone_evenness: 0.45, shine_reduction: 0.5, portrait_light: 0.45, shadow_fill: 0.4 },
};

export const DEFAULT_RETOUCH_STATE: PhotoStudioRetouchState = {
  preset: 'natural',
  selected_face_indices: [],
  ...RETOUCH_PRESET_VALUES.natural,
};

interface RetouchTabPanelProps {
  value: PhotoStudioRetouchState;
  onChange: (next: PhotoStudioRetouchState) => void;
  faces: PhotoFaceDetection[];
}

export function RetouchTabPanel({ value, onChange, faces }: RetouchTabPanelProps) {
  const updateCustom = (patch: Partial<PhotoStudioRetouchState>) =>
    onChange({ ...value, preset: 'custom', ...patch });

  const applyPreset = (p: 'natural' | 'clean' | 'studio') => {
    onChange({
      ...value,
      preset: p,
      ...RETOUCH_PRESET_VALUES[p],
    });
  };

  return (
    <Stack spacing={1.5} data-testid="photo-retouch-tab-panel">
      <Typography variant="subtitle2" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <SpaOutlinedIcon fontSize="small" color="primary" />
        Natural Portrait Retouch
      </Typography>

      <Alert severity="info">
        Uses frequency separation inside skin masks only so pores stay natural. Zero face slimming, reshaping, or
        identity alterations.
      </Alert>

      {/* Presets */}
      <ToggleButtonGroup
        size="small"
        exclusive
        fullWidth
        value={value.preset === 'custom' ? null : value.preset}
        onChange={(_, p) => {
          if (p) applyPreset(p as 'natural' | 'clean' | 'studio');
        }}
      >
        <ToggleButton value="natural" data-testid="retouch-preset-natural" sx={{ minHeight: 40, textTransform: 'none' }}>
          Natural
        </ToggleButton>
        <ToggleButton value="clean" data-testid="retouch-preset-clean" sx={{ minHeight: 40, textTransform: 'none' }}>
          Clean
        </ToggleButton>
        <ToggleButton value="studio" data-testid="retouch-preset-studio" sx={{ minHeight: 40, textTransform: 'none' }}>
          Studio
        </ToggleButton>
      </ToggleButtonGroup>

      {faces.length > 0 && (
        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap alignItems="center">
          <Chip
            size="small"
            label="All Faces"
            color={value.selected_face_indices.length === 0 ? 'primary' : 'default'}
            variant={value.selected_face_indices.length === 0 ? 'filled' : 'outlined'}
            onClick={() => onChange({ ...value, selected_face_indices: [] })}
          />
          {faces.map((f) => {
            const active = value.selected_face_indices.includes(f.index);
            return (
              <Chip
                key={f.face_id}
                size="small"
                label={`Face #${f.index}`}
                color={active ? 'primary' : 'default'}
                variant={active ? 'filled' : 'outlined'}
                onClick={() => {
                  const cur = value.selected_face_indices;
                  const next = cur.includes(f.index)
                    ? cur.filter((x) => x !== f.index)
                    : [...cur, f.index].sort((a, b) => a - b);
                  onChange({ ...value, selected_face_indices: next });
                }}
              />
            );
          })}
        </Stack>
      )}

      {/* Sliders */}
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
        <Stack spacing={1}>
          <Box>
            <Typography variant="caption">
              Blemish &amp; Spot Removal (Frequency Separation): {Math.round(value.blemish * 100)}%
            </Typography>
            <Slider
              size="small"
              min={0}
              max={1}
              step={0.05}
              value={value.blemish}
              onChange={(_, v) => updateCustom({ blemish: v as number })}
              data-testid="retouch-blemish-slider"
            />
          </Box>
          <Box>
            <Typography variant="caption">Skin Tone Even-Out: {Math.round(value.tone_evenness * 100)}%</Typography>
            <Slider
              size="small"
              min={0}
              max={1}
              step={0.05}
              value={value.tone_evenness}
              onChange={(_, v) => updateCustom({ tone_evenness: v as number })}
            />
          </Box>
          <Box>
            <Typography variant="caption">Shine Reduction: {Math.round(value.shine_reduction * 100)}%</Typography>
            <Slider
              size="small"
              min={0}
              max={1}
              step={0.05}
              value={value.shine_reduction}
              onChange={(_, v) => updateCustom({ shine_reduction: v as number })}
            />
          </Box>
          <Box>
            <Typography variant="caption">Soft Portrait Light: {Math.round(value.portrait_light * 100)}%</Typography>
            <Slider
              size="small"
              min={0}
              max={1}
              step={0.05}
              value={value.portrait_light}
              onChange={(_, v) => updateCustom({ portrait_light: v as number })}
            />
          </Box>
          <Box>
            <Typography variant="caption">Facial Shadow Fill: {Math.round(value.shadow_fill * 100)}%</Typography>
            <Slider
              size="small"
              min={0}
              max={1}
              step={0.05}
              value={value.shadow_fill}
              onChange={(_, v) => updateCustom({ shadow_fill: v as number })}
            />
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
