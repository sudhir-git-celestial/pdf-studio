import React from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  Slider,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import BlurOnRoundedIcon from '@mui/icons-material/BlurOnRounded';
import FaceRetouchingNaturalRoundedIcon from '@mui/icons-material/FaceRetouchingNaturalRounded';
import CleaningServicesRoundedIcon from '@mui/icons-material/CleaningServicesRounded';
import PolicyOutlinedIcon from '@mui/icons-material/PolicyOutlined';
import type { PhotoExifSummary, PhotoFaceDetection, PhotoStudioPrivacyState } from '../../types';

interface PrivacyTabPanelProps {
  state: PhotoStudioPrivacyState;
  faces: PhotoFaceDetection[];
  exifSummary: PhotoExifSummary | null;
  brushDrawingActive: boolean;
  brushSize: number;
  disabled: boolean;
  hasActivePhoto: boolean;
  onChange: (next: PhotoStudioPrivacyState) => void;
  onDetectFaces: () => void;
  onToggleBrush: (active: boolean) => void;
  onBrushSizeChange: (size: number) => void;
  onApplyPrivacy: () => void;
  onInspectExif: () => void;
  onCleanExif: (opts: {
    remove_all: boolean;
    strip_gps: boolean;
    strip_device: boolean;
    strip_time: boolean;
    strip_other: boolean;
  }) => void;
}

export const PrivacyTabPanel: React.FC<PrivacyTabPanelProps> = ({
  state,
  faces,
  exifSummary,
  brushDrawingActive,
  brushSize,
  disabled,
  hasActivePhoto,
  onChange,
  onDetectFaces,
  onToggleBrush,
  onBrushSizeChange,
  onApplyPrivacy,
  onInspectExif,
  onCleanExif,
}) => {
  const [stripGps, setStripGps] = React.useState(true);
  const [stripDevice, setStripDevice] = React.useState(false);
  const [stripTime, setStripTime] = React.useState(false);
  const [stripOther, setStripOther] = React.useState(false);

  const patch = (p: Partial<PhotoStudioPrivacyState>) => onChange({ ...state, ...p });

  const toggleFace = (idx: number) => {
    const exists = state.selected_face_indices.includes(idx);
    const next = exists
      ? state.selected_face_indices.filter((i) => i !== idx)
      : [...state.selected_face_indices, idx].sort((a, b) => a - b);
    patch({ selected_face_indices: next });
  };

  return (
    <Stack spacing={1.5} data-testid="photo-privacy-tab-panel">
      <Box>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Face & Region Anonymization
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          fullWidth
          value={state.action}
          onChange={(_e, val) => {
            if (!val) return;
            patch({ action: val });
            if (val === 'faces') onToggleBrush(false);
          }}
        >
          <ToggleButton value="faces" data-testid="photo-privacy-mode-faces">Faces</ToggleButton>
          <ToggleButton value="region_plates" data-testid="photo-privacy-mode-regions">Plates & Brush</ToggleButton>
          <ToggleButton value="combined" data-testid="photo-privacy-mode-combined">Combined</ToggleButton>
        </ToggleButtonGroup>
      </Box>

      {(state.action === 'faces' || state.action === 'combined') && (
        <Box sx={{ p: 1.1, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
            <Typography variant="caption" fontWeight={700}>
              Detected Faces ({faces.length})
            </Typography>
            <Button
              size="small"
              startIcon={<FaceRetouchingNaturalRoundedIcon />}
              onClick={onDetectFaces}
              disabled={disabled || !hasActivePhoto}
              data-testid="photo-privacy-detect-faces-btn"
            >
              Detect
            </Button>
          </Stack>
          {faces.length > 0 ? (
            <Stack direction="row" flexWrap="wrap" gap={0.6}>
              {faces.map((f) => {
                const selected = state.selected_face_indices.includes(f.index);
                return (
                  <Chip
                    key={f.face_id}
                    size="small"
                    label={`Face #${f.index}`}
                    color={selected ? 'primary' : 'default'}
                    variant={selected ? 'filled' : 'outlined'}
                    onClick={() => toggleFace(f.index)}
                    data-testid={`photo-privacy-face-chip-${f.index}`}
                  />
                );
              })}
              <Chip
                size="small"
                label={state.selected_face_indices.length === 0 ? 'All Faces' : 'Reset to All'}
                variant="outlined"
                onClick={() => patch({ selected_face_indices: [] })}
              />
            </Stack>
          ) : (
            <Typography variant="caption" color="text.secondary">
              Leave unselected to blur all detected faces automatically.
            </Typography>
          )}
        </Box>
      )}

      <Box>
        <Typography variant="caption" fontWeight={700} display="block" gutterBottom>
          Privacy Effect
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          fullWidth
          value={state.effect}
          onChange={(_e, val) => val && patch({ effect: val })}
        >
          <ToggleButton value="blur" data-testid="photo-privacy-effect-blur">Blur</ToggleButton>
          <ToggleButton value="pixelate" data-testid="photo-privacy-effect-pixelate">Pixelate</ToggleButton>
          <ToggleButton value="sticker" data-testid="photo-privacy-effect-sticker">Cover</ToggleButton>
        </ToggleButtonGroup>
      </Box>

      {state.effect === 'sticker' && (
        <ToggleButtonGroup
          size="small"
          exclusive
          fullWidth
          value={state.sticker_style}
          onChange={(_e, val) => val && patch({ sticker_style: val })}
        >
          <ToggleButton value="circle">Circle Badge</ToggleButton>
          <ToggleButton value="smile">Mask Face</ToggleButton>
          <ToggleButton value="bar">Solid Bar</ToggleButton>
        </ToggleButtonGroup>
      )}

      <Box>
        <Stack direction="row" justifyContent="space-between">
          <Typography variant="caption">Strength / Block Size</Typography>
          <Typography variant="caption" fontWeight={700}>{state.strength}</Typography>
        </Stack>
        <Slider
          size="small"
          min={6}
          max={60}
          value={state.strength}
          onChange={(_e, val) => patch({ strength: val as number })}
        />
      </Box>

      {(state.action === 'region_plates' || state.action === 'combined') && (
        <Stack spacing={1} sx={{ p: 1.1, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={state.detect_plates}
                onChange={(e) => patch({ detect_plates: e.target.checked })}
              />
            }
            label={<Typography variant="caption">Auto-detect License Plates</Typography>}
          />
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={brushDrawingActive}
                onChange={(e) => onToggleBrush(e.target.checked)}
                data-testid="photo-privacy-brush-toggle"
              />
            }
            label={<Typography variant="caption">Brush Region on Photo</Typography>}
          />
          {brushDrawingActive && (
            <Box>
              <Typography variant="caption">Brush Size ({brushSize} px)</Typography>
              <Slider size="small" min={8} max={96} value={brushSize} onChange={(_e, v) => onBrushSizeChange(v as number)} />
            </Box>
          )}
        </Stack>
      )}

      <Button
        variant="contained"
        startIcon={<BlurOnRoundedIcon />}
        onClick={onApplyPrivacy}
        disabled={disabled || !hasActivePhoto}
        data-testid="photo-apply-privacy-btn"
      >
        Apply Privacy Redaction
      </Button>

      <Divider />

      <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: 'background.default' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
          <Typography variant="subtitle2" fontWeight={700}>
            EXIF Metadata Cleaner
          </Typography>
          <Button
            size="small"
            startIcon={<PolicyOutlinedIcon />}
            onClick={onInspectExif}
            disabled={disabled || !hasActivePhoto}
            data-testid="photo-exif-inspect-btn"
          >
            Inspect
          </Button>
        </Stack>

        {exifSummary && (
          <Stack spacing={0.5} sx={{ mb: 1 }} data-testid="photo-exif-summary">
            <Stack direction="row" spacing={0.6} flexWrap="wrap">
              <Chip
                size="small"
                color={exifSummary.has_exif ? 'warning' : 'success'}
                label={exifSummary.has_exif ? `${exifSummary.total_tags} EXIF tags` : 'Clean (0 tags)'}
              />
              {exifSummary.has_gps && <Chip size="small" color="error" label="GPS Coordinates Found" />}
            </Stack>
            {Object.keys(exifSummary.device_tags).length > 0 && (
              <Typography variant="caption" color="text.secondary">
                Device: {Object.entries(exifSummary.device_tags).map(([k, v]) => `${k}: ${v}`).join(', ')}
              </Typography>
            )}
          </Stack>
        )}

        <Stack spacing={0.25}>
          <FormControlLabel
            control={<Checkbox size="small" checked={stripGps} onChange={(e) => setStripGps(e.target.checked)} />}
            label={<Typography variant="caption">Strip GPS Location</Typography>}
          />
          <FormControlLabel
            control={<Checkbox size="small" checked={stripDevice} onChange={(e) => setStripDevice(e.target.checked)} />}
            label={<Typography variant="caption">Strip Camera / Device</Typography>}
          />
          <FormControlLabel
            control={<Checkbox size="small" checked={stripTime} onChange={(e) => setStripTime(e.target.checked)} />}
            label={<Typography variant="caption">Strip Capture Timestamps</Typography>}
          />
          <FormControlLabel
            control={<Checkbox size="small" checked={stripOther} onChange={(e) => setStripOther(e.target.checked)} />}
            label={<Typography variant="caption">Strip Other EXIF Tags</Typography>}
          />
        </Stack>

        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
          <Button
            size="small"
            variant="outlined"
            disabled={disabled || !hasActivePhoto}
            onClick={() =>
              onCleanExif({
                remove_all: false,
                strip_gps: stripGps,
                strip_device: stripDevice,
                strip_time: stripTime,
                strip_other: stripOther,
              })
            }
            data-testid="photo-exif-clean-selective-btn"
            sx={{ flex: 1 }}
          >
            Strip Selected
          </Button>
          <Button
            size="small"
            variant="contained"
            color="warning"
            startIcon={<CleaningServicesRoundedIcon />}
            disabled={disabled || !hasActivePhoto}
            onClick={() =>
              onCleanExif({
                remove_all: true,
                strip_gps: true,
                strip_device: true,
                strip_time: true,
                strip_other: true,
              })
            }
            data-testid="photo-exif-clean-all-btn"
            sx={{ flex: 1 }}
          >
            Remove All
          </Button>
        </Stack>

        <Alert severity="info" sx={{ mt: 1, py: 0.4 }}>
          <Typography variant="caption">
            GPS metadata is stripped on upload by default unless explicitly preserved. No face identity matching is performed.
          </Typography>
        </Alert>
      </Box>
    </Stack>
  );
};
