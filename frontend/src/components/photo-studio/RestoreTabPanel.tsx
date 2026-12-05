import React from 'react';
import {
  Alert,
  Box,
  Button,
  FormControlLabel,
  Slider,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import AutoFixHighRoundedIcon from '@mui/icons-material/AutoFixHighRounded';
import HealingRoundedIcon from '@mui/icons-material/HealingRounded';
import type { PhotoStudioRestoreState } from '../../types';

interface RestoreTabPanelProps {
  state: PhotoStudioRestoreState;
  brushDrawingActive: boolean;
  brushSize: number;
  disabled: boolean;
  hasActivePhoto: boolean;
  onChange: (next: PhotoStudioRestoreState) => void;
  onDetectScratches: () => void;
  onToggleBrush: (active: boolean) => void;
  onBrushSizeChange: (size: number) => void;
  onApplyRestore: () => void;
}

export const RestoreTabPanel: React.FC<RestoreTabPanelProps> = ({
  state,
  brushDrawingActive,
  brushSize,
  disabled,
  hasActivePhoto,
  onChange,
  onDetectScratches,
  onToggleBrush,
  onBrushSizeChange,
  onApplyRestore,
}) => {
  const patch = (p: Partial<PhotoStudioRestoreState>) => onChange({ ...state, ...p });

  return (
    <Stack spacing={1.5} data-testid="photo-restore-tab-panel">
      <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Scratch, Crease & Dust Repair
        </Typography>
        <Stack spacing={0.5}>
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={state.auto_scratches}
                onChange={(e) => patch({ auto_scratches: e.target.checked })}
                data-testid="photo-restore-auto-scratches-switch"
              />
            }
            label={<Typography variant="caption">Auto-detect Fine Scratches</Typography>}
          />
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={brushDrawingActive}
                onChange={(e) => onToggleBrush(e.target.checked)}
                data-testid="photo-restore-brush-toggle"
              />
            }
            label={<Typography variant="caption">Brush Repair Mask (LaMa)</Typography>}
          />
          {brushDrawingActive && (
            <Box>
              <Typography variant="caption">Brush Size ({brushSize} px)</Typography>
              <Slider size="small" min={6} max={84} value={brushSize} onChange={(_e, v) => onBrushSizeChange(v as number)} />
            </Box>
          )}
          <Button
            size="small"
            variant="outlined"
            startIcon={<HealingRoundedIcon />}
            onClick={onDetectScratches}
            disabled={disabled || !hasActivePhoto}
            data-testid="photo-restore-detect-scratches-btn"
          >
            Highlight Scratches Preview
          </Button>
        </Stack>
      </Box>

      <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Scan Cleanup & Defade
        </Typography>
        <Box sx={{ mb: 1 }}>
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="caption">Restore Faded Contrast</Typography>
            <Typography variant="caption" fontWeight={700}>{Math.round(state.defade * 100)}%</Typography>
          </Stack>
          <Slider
            size="small"
            min={0}
            max={1}
            step={0.05}
            value={state.defade}
            onChange={(_e, val) => patch({ defade: val as number })}
            data-testid="photo-restore-defade-slider"
          />
        </Box>
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={state.scan_deskew}
              onChange={(e) => patch({ scan_deskew: e.target.checked })}
              data-testid="photo-restore-deskew-switch"
            />
          }
          label={<Typography variant="caption">Auto-Deskew Crooked Scan</Typography>}
        />
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={state.scan_crop_borders}
              onChange={(e) => patch({ scan_crop_borders: e.target.checked })}
              data-testid="photo-restore-crop-borders-switch"
            />
          }
          label={<Typography variant="caption">Trim Dark Scanner Borders</Typography>}
        />
      </Box>

      <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          B&amp;W Colorize (DDColor) & Old Portrait Faces
        </Typography>
        <Box>
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="caption">Colorize Strength</Typography>
            <Typography variant="caption" fontWeight={700}>{Math.round(state.colorize_strength * 100)}%</Typography>
          </Stack>
          <Slider
            size="small"
            min={0}
            max={1}
            step={0.05}
            value={state.colorize_strength}
            onChange={(_e, val) => patch({ colorize_strength: val as number })}
            data-testid="photo-restore-colorize-slider"
          />
        </Box>
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={state.face_restore}
              onChange={(e) => patch({ face_restore: e.target.checked })}
              data-testid="photo-restore-faces-switch"
            />
          }
          label={<Typography variant="caption">Restore Faces on Old Photo</Typography>}
        />
        {state.face_restore && (
          <Box>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption">CodeFormer Fidelity</Typography>
              <Typography variant="caption" fontWeight={700}>{state.codeformer_fidelity.toFixed(2)}</Typography>
            </Stack>
            <Slider
              size="small"
              min={0}
              max={1}
              step={0.05}
              value={state.codeformer_fidelity}
              onChange={(_e, val) => patch({ codeformer_fidelity: val as number })}
            />
          </Box>
        )}
      </Box>

      {state.colorize_strength > 0 && (
        <Alert severity="warning" sx={{ py: 0.5 }} data-testid="photo-colorize-disclaimer">
          <Typography variant="caption">
            Colors are AI guesses and may not match historical reality.
          </Typography>
        </Alert>
      )}

      <Button
        variant="contained"
        startIcon={<AutoFixHighRoundedIcon />}
        onClick={onApplyRestore}
        disabled={disabled || !hasActivePhoto}
        data-testid="photo-apply-restore-btn"
      >
        Restore Old Photo
      </Button>
    </Stack>
  );
};
