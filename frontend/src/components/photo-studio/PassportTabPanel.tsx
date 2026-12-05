import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  MenuItem,
  Select,
  Slider,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import CompressRoundedIcon from '@mui/icons-material/CompressRounded';
import type { PhotoStudioPassportState } from '../../types';

interface PassportTabPanelProps {
  state: PhotoStudioPassportState;
  disabled: boolean;
  hasActivePhoto: boolean;
  lastMeta: Record<string, unknown> | null;
  onChange: (next: PhotoStudioPassportState) => void;
  onApply: () => void;
  onDownloadSheet: (opts: {
    sheet_size: '4x6' | 'a4';
    copies: number;
    cut_lines: boolean;
    output_format: 'jpg' | 'png' | 'pdf';
  }) => void;
  onDownloadTargetKb: (kb: number) => void;
}

const PRESET_OPTIONS: Array<{
  id: PhotoStudioPassportState['preset'];
  label: string;
  desc: string;
}> = [
  { id: 'india_passport_35x45', label: 'India 35×45 mm', desc: '413×531 px @ 300 DPI' },
  { id: 'india_visa_2x2', label: 'India Visa 2×2"', desc: '600×600 px @ 300 DPI' },
  { id: 'us_2x2', label: 'US Passport 2×2"', desc: '600×600 px @ 300 DPI' },
  { id: 'schengen_35x45', label: 'Schengen / EU 35×45', desc: '413×531 px @ 300 DPI' },
  { id: 'aadhaar_pan', label: 'Aadhaar / PAN 25×35', desc: '295×413 px @ 300 DPI' },
  { id: 'exam_form', label: 'Exam 200×230 px', desc: '200×230 px @ 300 DPI' },
  { id: 'custom_mm', label: 'Custom mm', desc: 'Any mm size at DPI' },
  { id: 'custom_px', label: 'Custom px', desc: 'Exact pixel size' },
];

export const PassportTabPanel: React.FC<PassportTabPanelProps> = ({
  state,
  disabled,
  hasActivePhoto,
  lastMeta,
  onChange,
  onApply,
  onDownloadSheet,
  onDownloadTargetKb,
}) => {
  const [sheetSize, setSheetSize] = useState<'4x6' | 'a4'>('4x6');
  const [copies, setCopies] = useState<number>(8);
  const [cutLines, setCutLines] = useState<boolean>(true);
  const [sheetFmt, setSheetFmt] = useState<'jpg' | 'png' | 'pdf'>('jpg');

  const patch = (p: Partial<PhotoStudioPassportState>) => onChange({ ...state, ...p });
  const warnings = Array.isArray(lastMeta?.compliance_issues)
    ? (lastMeta?.compliance_issues as string[])
    : Array.isArray(lastMeta?.warnings)
    ? (lastMeta?.warnings as string[])
    : [];

  return (
    <Stack spacing={1.5} data-testid="photo-passport-tab-panel">
      <Box>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Document Size Preset
        </Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.6 }}>
          {PRESET_OPTIONS.map((p) => (
            <Chip
              key={p.id}
              label={p.label}
              size="small"
              color={state.preset === p.id ? 'primary' : 'default'}
              variant={state.preset === p.id ? 'filled' : 'outlined'}
              onClick={() => patch({ preset: p.id })}
              data-testid={`photo-passport-preset-${p.id}`}
            />
          ))}
        </Box>
        <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
          {PRESET_OPTIONS.find((p) => p.id === state.preset)?.desc}
        </Typography>
      </Box>

      {state.preset === 'custom_mm' && (
        <Stack direction="row" spacing={1}>
          <TextField
            size="small"
            label="Width (mm)"
            type="number"
            value={state.width_mm ?? 35}
            onChange={(e) => patch({ width_mm: Math.max(10, Math.min(300, Number(e.target.value) || 35)) })}
            fullWidth
          />
          <TextField
            size="small"
            label="Height (mm)"
            type="number"
            value={state.height_mm ?? 45}
            onChange={(e) => patch({ height_mm: Math.max(10, Math.min(300, Number(e.target.value) || 45)) })}
            fullWidth
          />
        </Stack>
      )}

      {state.preset === 'custom_px' && (
        <Stack direction="row" spacing={1}>
          <TextField
            size="small"
            label="Width (px)"
            type="number"
            value={state.width_px ?? 413}
            onChange={(e) => patch({ width_px: Math.max(64, Math.min(4000, Number(e.target.value) || 413)) })}
            fullWidth
          />
          <TextField
            size="small"
            label="Height (px)"
            type="number"
            value={state.height_px ?? 531}
            onChange={(e) => patch({ height_px: Math.max(64, Math.min(4000, Number(e.target.value) || 531)) })}
            fullWidth
          />
        </Stack>
      )}

      <Stack direction="row" spacing={1} alignItems="center">
        <Typography variant="caption" fontWeight={700} sx={{ minWidth: 50 }}>
          DPI
        </Typography>
        <Select
          size="small"
          value={state.dpi}
          onChange={(e) => patch({ dpi: Number(e.target.value) })}
          fullWidth
          data-testid="photo-passport-dpi-select"
        >
          <MenuItem value={150}>150 DPI</MenuItem>
          <MenuItem value={300}>300 DPI (Standard Print)</MenuItem>
          <MenuItem value={600}>600 DPI (High Res)</MenuItem>
        </Select>
      </Stack>

      <Box>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Plain Studio Background
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          fullWidth
          value={state.bg_choice}
          onChange={(_e, val) => {
            if (val) patch({ bg_choice: val });
          }}
        >
          <ToggleButton value="white" data-testid="photo-passport-bg-white">Pure White</ToggleButton>
          <ToggleButton value="light_blue" data-testid="photo-passport-bg-blue">Light Blue</ToggleButton>
          <ToggleButton value="keep" data-testid="photo-passport-bg-keep">Keep Original</ToggleButton>
        </ToggleButtonGroup>
      </Box>

      <Button
        variant="contained"
        startIcon={<BadgeOutlinedIcon />}
        onClick={onApply}
        disabled={disabled || !hasActivePhoto}
        data-testid="photo-apply-passport-btn"
      >
        Frame Passport Photo
      </Button>

      <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: 'background.default' }}>
        <Typography variant="caption" fontWeight={700} display="block" gutterBottom>
          Portal File Size Target (KB)
        </Typography>
        <Stack direction="row" spacing={0.6} flexWrap="wrap" sx={{ mb: 1 }}>
          {[20, 50, 100, 200].map((kb) => (
            <Chip
              key={kb}
              size="small"
              label={`<= ${kb} KB`}
              color={state.target_kb === kb ? 'primary' : 'default'}
              variant={state.target_kb === kb ? 'filled' : 'outlined'}
              onClick={() => patch({ target_kb: state.target_kb === kb ? null : kb })}
              data-testid={`photo-passport-kb-${kb}`}
            />
          ))}
        </Stack>
        <Stack direction="row" spacing={1}>
          <TextField
            size="small"
            label="Custom Max KB"
            type="number"
            value={state.target_kb ?? 50}
            onChange={(e) => {
              const v = Number(e.target.value);
              patch({ target_kb: Number.isFinite(v) && v >= 5 ? v : 50 });
            }}
            data-testid="photo-passport-target-kb-input"
            sx={{ flex: 1 }}
          />
          <Button
            size="small"
            variant="outlined"
            startIcon={<CompressRoundedIcon />}
            disabled={disabled || !hasActivePhoto}
            onClick={() => onDownloadTargetKb(state.target_kb ?? 50)}
            data-testid="photo-passport-download-kb-btn"
          >
            Export KB
          </Button>
        </Stack>
      </Box>

      <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: 'background.default' }}>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Printable Sheet Generator
        </Typography>
        <Stack spacing={1}>
          <ToggleButtonGroup
            size="small"
            exclusive
            fullWidth
            value={sheetSize}
            onChange={(_e, v) => v && setSheetSize(v)}
          >
            <ToggleButton value="4x6" data-testid="photo-sheet-size-4x6">4×6 in Sheet</ToggleButton>
            <ToggleButton value="a4" data-testid="photo-sheet-size-a4">A4 Sheet</ToggleButton>
          </ToggleButtonGroup>

          <Box>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption">Copies on Sheet</Typography>
              <Typography variant="caption" fontWeight={700}>{copies}</Typography>
            </Stack>
            <Slider
              size="small"
              min={1}
              max={20}
              value={copies}
              onChange={(_e, v) => setCopies(v as number)}
              data-testid="photo-sheet-copies-slider"
            />
          </Box>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <FormControlLabel
              control={<Switch size="small" checked={cutLines} onChange={(e) => setCutLines(e.target.checked)} />}
              label={<Typography variant="caption">Cut Lines</Typography>}
            />
            <ToggleButtonGroup
              size="small"
              exclusive
              value={sheetFmt}
              onChange={(_e, v) => v && setSheetFmt(v)}
            >
              <ToggleButton value="jpg">JPG</ToggleButton>
              <ToggleButton value="png">PNG</ToggleButton>
              <ToggleButton value="pdf">PDF</ToggleButton>
            </ToggleButtonGroup>
          </Stack>

          <Button
            variant="outlined"
            startIcon={<PrintOutlinedIcon />}
            endIcon={<DownloadRoundedIcon />}
            disabled={disabled || !hasActivePhoto}
            onClick={() =>
              onDownloadSheet({
                sheet_size: sheetSize,
                copies,
                cut_lines: cutLines,
                output_format: sheetFmt,
              })
            }
            data-testid="photo-passport-sheet-btn"
          >
            Download Print Sheet
          </Button>
        </Stack>
      </Box>

      {warnings.length > 0 && (
        <Alert severity="warning" sx={{ py: 0.5 }} data-testid="photo-passport-warnings">
          {warnings.map((w, i) => (
            <Typography key={i} variant="caption" display="block">
              • {w}
            </Typography>
          ))}
        </Alert>
      )}

      <Alert severity="info" sx={{ py: 0.5 }} data-testid="photo-passport-disclaimer">
        <Typography variant="caption">
          Own photos only. Check the official requirements of the authority you are applying to.
        </Typography>
      </Alert>
    </Stack>
  );
};
