import { useState } from 'react';
import {
  Alert,
  Box,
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
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import FaceRetouchingNaturalOutlinedIcon from '@mui/icons-material/FaceRetouchingNaturalOutlined';
import CenterFocusStrongOutlinedIcon from '@mui/icons-material/CenterFocusStrongOutlined';
import CropPortraitIcon from '@mui/icons-material/CropPortrait';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import type { PhotoFaceDetection, PhotoStudioFaceState } from '../../types';

export const DEFAULT_FACE_STATE: PhotoStudioFaceState = {
  action: 'restore',
  selected_face_indices: [],
  restore_method: 'codeformer',
  fidelity: 0.7,
  strength: 0.65,
  stronger_mode: false,
  upscale_background: false,
  upscale_scale: 2,
  crop_preset: 'square',
  headroom: 0.28,
  level_eyes: true,
  red_eye: 0,
  eye_brighten: 0,
  teeth_whiten: 0,
  under_eye_soften: 0,
};

export interface FaceCompareItem {
  index: number;
  before_data_url: string;
  after_data_url: string;
}

interface FaceTabPanelProps {
  value: PhotoStudioFaceState;
  onChange: (next: PhotoStudioFaceState) => void;
  faces: PhotoFaceDetection[];
  detecting: boolean;
  onDetectFaces: () => Promise<void>;
  faceCompares: FaceCompareItem[];
}

export function FaceTabPanel({
  value,
  onChange,
  faces,
  detecting,
  onDetectFaces,
  faceCompares,
}: FaceTabPanelProps) {
  const [compareIdx, setCompareIdx] = useState(0);
  const update = (patch: Partial<PhotoStudioFaceState>) => onChange({ ...value, ...patch });

  const toggleFaceIdx = (idx: number) => {
    const cur = value.selected_face_indices;
    const next = cur.includes(idx) ? cur.filter((x) => x !== idx) : [...cur, idx].sort((a, b) => a - b);
    update({ selected_face_indices: next });
  };

  return (
    <Stack spacing={1.5} data-testid="photo-face-tab-panel">
      <Typography variant="subtitle2" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <FaceRetouchingNaturalOutlinedIcon fontSize="small" color="primary" />
        Face Restore, Headshot &amp; Polish
      </Typography>

      {/* Detect & Numbered Face Selector */}
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
        <Stack spacing={1}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Button
              size="small"
              variant="outlined"
              startIcon={<CenterFocusStrongOutlinedIcon />}
              onClick={() => void onDetectFaces()}
              disabled={detecting}
              data-testid="face-detect-btn"
              fullWidth
              sx={{ minHeight: 40 }}
            >
              {detecting ? 'Detecting...' : faces.length > 0 ? `Re-detect Faces (${faces.length})` : 'Detect Faces'}
            </Button>
          </Stack>

          {faces.length > 0 && (
            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap alignItems="center">
              <Chip
                size="small"
                label="All Faces"
                color={value.selected_face_indices.length === 0 ? 'primary' : 'default'}
                variant={value.selected_face_indices.length === 0 ? 'filled' : 'outlined'}
                onClick={() => update({ selected_face_indices: [] })}
                data-testid="face-select-all-chip"
                sx={{ minHeight: 32 }}
              />
              {faces.map((f) => {
                const selected = value.selected_face_indices.includes(f.index);
                return (
                  <Chip
                    key={f.face_id}
                    size="small"
                    label={`Face #${f.index}`}
                    color={selected ? 'primary' : 'default'}
                    variant={selected ? 'filled' : 'outlined'}
                    data-testid={`face-select-chip-${f.index}`}
                    onClick={() => toggleFaceIdx(f.index)}
                    sx={{ minHeight: 32 }}
                  />
                );
              })}
            </Stack>
          )}
        </Stack>
      </Paper>

      {/* Action Selector */}
      <ToggleButtonGroup
        size="small"
        exclusive
        fullWidth
        value={value.action}
        onChange={(_, v) => {
          if (v) update({ action: v as PhotoStudioFaceState['action'] });
        }}
      >
        <ToggleButton value="restore" data-testid="face-action-restore" sx={{ minHeight: 38, textTransform: 'none' }}>
          Face HD
        </ToggleButton>
        <ToggleButton value="headshot_crop" data-testid="face-action-crop" sx={{ minHeight: 38, textTransform: 'none' }}>
          Headshot
        </ToggleButton>
        <ToggleButton value="polish" data-testid="face-action-polish" sx={{ minHeight: 38, textTransform: 'none' }}>
          Eyes &amp; Teeth
        </ToggleButton>
        <ToggleButton value="combined" sx={{ minHeight: 38, textTransform: 'none' }}>
          All
        </ToggleButton>
      </ToggleButtonGroup>

      {/* Face HD Restore */}
      {(value.action === 'restore' || value.action === 'combined') && (
        <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
          <Stack spacing={1.25}>
            <FormControl size="small" fullWidth>
              <InputLabel>Face Restore Model</InputLabel>
              <Select
                label="Face Restore Model"
                value={value.restore_method}
                data-testid="face-restore-model-select"
                onChange={(e) => update({ restore_method: e.target.value as 'codeformer' | 'gfpgan_v1_4' })}
              >
                <MenuItem value="codeformer">CodeFormer (Fidelity control — Non-Commercial)</MenuItem>
                <MenuItem value="gfpgan_v1_4">GFPGAN v1.4 (Apache-2.0)</MenuItem>
              </Select>
            </FormControl>

            {value.restore_method === 'codeformer' ? (
              <Box>
                <Typography variant="caption">
                  CodeFormer Fidelity (0 = Restored Detail, 1 = Original Identity): {value.fidelity.toFixed(2)}
                </Typography>
                <Slider
                  size="small"
                  min={0}
                  max={1}
                  step={0.05}
                  value={value.fidelity}
                  onChange={(_, v) => update({ fidelity: v as number })}
                  data-testid="codeformer-fidelity-slider"
                />
              </Box>
            ) : (
              <Box>
                <Typography variant="caption">
                  GFPGAN Strength: {Math.round(value.strength * 100)}%
                </Typography>
                <Slider
                  size="small"
                  min={0}
                  max={1}
                  step={0.05}
                  value={value.strength}
                  onChange={(_, v) => update({ strength: v as number })}
                />
              </Box>
            )}

            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={value.stronger_mode}
                  onChange={(e) => update({ stronger_mode: e.target.checked })}
                  data-testid="face-stronger-mode-switch"
                />
              }
              label={<Typography variant="caption" fontWeight={600}>Stronger Mode (very blurry faces)</Typography>}
            />

            {value.stronger_mode && (
              <Alert severity="warning" data-testid="face-stronger-warning">
                AI may add details that were not in the original photo.
              </Alert>
            )}

            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={value.upscale_background}
                  onChange={(e) => update({ upscale_background: e.target.checked })}
                />
              }
              label={<Typography variant="caption">Also upscale background 2×</Typography>}
            />
          </Stack>
        </Paper>
      )}

      {/* Auto-crop Headshot */}
      {value.action === 'headshot_crop' && (
        <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
          <Stack spacing={1.25}>
            <Typography variant="caption" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <CropPortraitIcon fontSize="small" color="primary" />
              Auto-Crop to Face (Headshot)
            </Typography>
            <FormControl size="small" fullWidth>
              <InputLabel>Crop Aspect / Style</InputLabel>
              <Select
                label="Crop Aspect / Style"
                value={value.crop_preset}
                data-testid="headshot-preset-select"
                onChange={(e) => update({ crop_preset: e.target.value as PhotoStudioFaceState['crop_preset'] })}
              >
                <MenuItem value="square">Square (1:1)</MenuItem>
                <MenuItem value="4:5">Portrait (4:5)</MenuItem>
                <MenuItem value="profile">Profile Picture (1:1 Avatar)</MenuItem>
                <MenuItem value="linkedin">LinkedIn Headshot (Balanced)</MenuItem>
              </Select>
            </FormControl>
            <Box>
              <Typography variant="caption">Head-room above hair: {Math.round(value.headroom * 100)}%</Typography>
              <Slider
                size="small"
                min={0.1}
                max={0.6}
                step={0.02}
                value={value.headroom}
                onChange={(_, v) => update({ headroom: v as number })}
              />
            </Box>
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={value.level_eyes}
                  onChange={(e) => update({ level_eyes: e.target.checked })}
                />
              }
              label={<Typography variant="caption">Rotate to level the eyes horizontally</Typography>}
            />
          </Stack>
        </Paper>
      )}

      {/* Eye, Red-Eye & Teeth Polish (strictly inside landmark masks) */}
      {(value.action === 'polish' || value.action === 'combined') && (
        <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
          <Stack spacing={1}>
            <Typography variant="caption" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <VisibilityOutlinedIcon fontSize="small" color="primary" />
              Eyes &amp; Teeth (Landmark Masks Only)
            </Typography>
            <Box>
              <Typography variant="caption">Red-Eye Fix: {Math.round(value.red_eye * 100)}%</Typography>
              <Slider
                size="small"
                min={0}
                max={1}
                step={0.05}
                value={value.red_eye}
                onChange={(_, v) => update({ red_eye: v as number })}
                data-testid="face-redeye-slider"
              />
            </Box>
            <Box>
              <Typography variant="caption">Eye Brighten: {Math.round(value.eye_brighten * 100)}%</Typography>
              <Slider
                size="small"
                min={0}
                max={1}
                step={0.05}
                value={value.eye_brighten}
                onChange={(_, v) => update({ eye_brighten: v as number })}
              />
            </Box>
            <Box>
              <Typography variant="caption">Teeth Whiten: {Math.round(value.teeth_whiten * 100)}%</Typography>
              <Slider
                size="small"
                min={0}
                max={1}
                step={0.05}
                value={value.teeth_whiten}
                onChange={(_, v) => update({ teeth_whiten: v as number })}
              />
            </Box>
            <Box>
              <Typography variant="caption">Under-Eye Softening: {Math.round(value.under_eye_soften * 100)}%</Typography>
              <Slider
                size="small"
                min={0}
                max={1}
                step={0.05}
                value={value.under_eye_soften}
                onChange={(_, v) => update({ under_eye_soften: v as number })}
              />
            </Box>
          </Stack>
        </Paper>
      )}

      {/* Per-face before/after crop comparison */}
      {faceCompares.length > 0 && (
        <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }} data-testid="per-face-compare-card">
          <Stack spacing={1}>
            <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="caption" fontWeight={700}>
                Per-Face Compare:
              </Typography>
              {faceCompares.map((fc, i) => (
                <Chip
                  key={fc.index}
                  size="small"
                  label={`Face #${fc.index}`}
                  color={i === compareIdx ? 'primary' : 'default'}
                  onClick={() => setCompareIdx(i)}
                />
              ))}
            </Stack>
            {faceCompares[compareIdx] && (
              <Stack direction="row" spacing={1}>
                <Box sx={{ flex: 1, textAlign: 'center' }}>
                  <Typography variant="caption" color="text.secondary">
                    Before
                  </Typography>
                  <Box
                    component="img"
                    src={faceCompares[compareIdx].before_data_url}
                    alt="Face before"
                    sx={{ width: '100%', borderRadius: 1, border: 1, borderColor: 'divider' }}
                  />
                </Box>
                <Box sx={{ flex: 1, textAlign: 'center' }}>
                  <Typography variant="caption" color="text.secondary">
                    After
                  </Typography>
                  <Box
                    component="img"
                    src={faceCompares[compareIdx].after_data_url}
                    alt="Face after"
                    sx={{ width: '100%', borderRadius: 1, border: 1, borderColor: 'divider' }}
                  />
                </Box>
              </Stack>
            )}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
