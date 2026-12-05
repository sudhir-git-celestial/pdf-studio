import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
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
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CompressOutlinedIcon from '@mui/icons-material/CompressOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import type { ImageToolsCompressState, ImageToolsTelemetry } from '../../types';

const TARGET_CHIPS: Array<{ label: string; value: number; unit: 'KB' | 'MB' }> = [
  { label: '20 KB', value: 20, unit: 'KB' },
  { label: '30 KB', value: 30, unit: 'KB' },
  { label: '50 KB', value: 50, unit: 'KB' },
  { label: '100 KB', value: 100, unit: 'KB' },
  { label: '200 KB', value: 200, unit: 'KB' },
  { label: '500 KB', value: 500, unit: 'KB' },
  { label: '1 MB', value: 1, unit: 'MB' },
  { label: '2 MB', value: 2, unit: 'MB' },
];

interface CompressTabPanelProps {
  value: ImageToolsCompressState;
  onChange: (next: ImageToolsCompressState) => void;
  telemetry: ImageToolsTelemetry | null;
  sourceExt: string;
}

export function formatBytesCompact(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function CompressTabPanel({
  value,
  onChange,
  telemetry,
  sourceExt,
}: CompressTabPanelProps) {
  const update = (patch: Partial<ImageToolsCompressState>) => onChange({ ...value, ...patch });

  return (
    <Stack spacing={1.5} data-testid="compress-tab-panel">
      <Typography variant="subtitle2" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <CompressOutlinedIcon fontSize="small" color="primary" />
        Compress &amp; Size Reducer
      </Typography>

      {/* Mode Switch */}
      <ToggleButtonGroup
        size="small"
        exclusive
        fullWidth
        value={value.mode}
        onChange={(_, next) => {
          if (next) update({ mode: next });
        }}
      >
        <ToggleButton value="target" data-testid="compress-mode-target" sx={{ minHeight: 40, textTransform: 'none' }}>
          Target Size
        </ToggleButton>
        <ToggleButton value="quality" data-testid="compress-mode-quality" sx={{ minHeight: 40, textTransform: 'none' }}>
          Quality
        </ToggleButton>
        <ToggleButton value="preset" data-testid="compress-mode-preset" sx={{ minHeight: 40, textTransform: 'none' }}>
          Presets
        </ToggleButton>
        <ToggleButton value="lossless" data-testid="compress-mode-lossless" sx={{ minHeight: 40, textTransform: 'none' }}>
          PNG Opt
        </ToggleButton>
      </ToggleButtonGroup>

      {/* 1. Target Size Mode */}
      {value.mode === 'target' && (
        <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
          <Stack spacing={1.25}>
            <Stack direction="row" spacing={1} alignItems="center">
              <FormControl size="small" sx={{ flex: 1 }}>
                <InputLabel>Target Rule</InputLabel>
                <Select
                  label="Target Rule"
                  value={value.range_mode}
                  data-testid="target-range-select"
                  onChange={(e) => update({ range_mode: e.target.value as 'under' | 'between' })}
                >
                  <MenuItem value="under">Under max size</MenuItem>
                  <MenuItem value="between">Between MIN &amp; MAX</MenuItem>
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ width: 88 }}>
                <InputLabel>Unit</InputLabel>
                <Select
                  label="Unit"
                  value={value.target_unit}
                  data-testid="target-unit-select"
                  onChange={(e) => update({ target_unit: e.target.value as 'KB' | 'MB' })}
                >
                  <MenuItem value="KB">KB</MenuItem>
                  <MenuItem value="MB">MB</MenuItem>
                </Select>
              </FormControl>
            </Stack>

            <Stack direction="row" spacing={1}>
              {value.range_mode === 'between' && (
                <TextField
                  size="small"
                  type="number"
                  label={`Min (${value.target_unit})`}
                  value={value.target_min_val}
                  onChange={(e) => update({ target_min_val: Math.max(1, Number(e.target.value) || 1) })}
                  inputProps={{ min: 1, step: value.target_unit === 'MB' ? 0.1 : 5, 'data-testid': 'target-min-input' }}
                  fullWidth
                />
              )}
              <TextField
                size="small"
                type="number"
                label={`${value.range_mode === 'between' ? 'Max' : 'Target'} (${value.target_unit})`}
                value={value.target_max_val}
                onChange={(e) => update({ target_max_val: Math.max(1, Number(e.target.value) || 5) })}
                inputProps={{ min: 1, step: value.target_unit === 'MB' ? 0.1 : 5, 'data-testid': 'target-max-input' }}
                fullWidth
              />
            </Stack>

            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
              {TARGET_CHIPS.map((chip) => {
                const selected = value.target_max_val === chip.value && value.target_unit === chip.unit;
                return (
                  <Chip
                    key={chip.label}
                    label={chip.label}
                    size="small"
                    color={selected ? 'primary' : 'default'}
                    variant={selected ? 'filled' : 'outlined'}
                    data-testid={`target-chip-${chip.label.replace(/\s+/g, '')}`}
                    onClick={() =>
                      update({
                        target_max_val: chip.value,
                        target_unit: chip.unit,
                        target_min_val:
                          value.range_mode === 'between'
                            ? Math.max(1, Number((chip.value * 0.75).toFixed(1)))
                            : value.target_min_val,
                      })
                    }
                    sx={{ minHeight: 32 }}
                  />
                );
              })}
            </Stack>

            {value.range_mode === 'between' && (
              <Box>
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={value.pad_to_min}
                      onChange={(e) => update({ pad_to_min: e.target.checked })}
                      data-testid="pad-to-min-checkbox"
                    />
                  }
                  label={<Typography variant="caption">Pad to minimum size (metadata only)</Typography>}
                />
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', pl: 3.5 }}>
                  This only increases file size, not quality.
                </Typography>
              </Box>
            )}
          </Stack>
        </Paper>
      )}

      {/* 2. Quality Slider Mode */}
      {value.mode === 'quality' && (
        <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
          <Typography variant="caption" fontWeight={600}>
            Quality: {value.quality}%
          </Typography>
          <Slider
            size="small"
            min={1}
            max={100}
            value={value.quality}
            onChange={(_, v) => update({ quality: v as number })}
            data-testid="compress-quality-slider"
          />
        </Paper>
      )}

      {/* 3. Presets Mode */}
      {value.mode === 'preset' && (
        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          {(
            [
              { id: 'web', label: 'Web (82% • 1920px)' },
              { id: 'email', label: 'Email (75% • 1280px)' },
              { id: 'whatsapp', label: 'WhatsApp (72% • 1600px)' },
              { id: 'print', label: 'Print (95% Full)' },
              { id: 'thumbnail', label: 'Thumbnail (70% • 400px)' },
            ] as const
          ).map((p) => (
            <Chip
              key={p.id}
              label={p.label}
              size="small"
              color={value.preset === p.id ? 'primary' : 'default'}
              variant={value.preset === p.id ? 'filled' : 'outlined'}
              onClick={() => update({ preset: p.id })}
              sx={{ minHeight: 34 }}
            />
          ))}
        </Stack>
      )}

      {/* Output format selection + lossy suggestion */}
      <FormControl size="small" fullWidth>
        <InputLabel>Output Format</InputLabel>
        <Select
          label="Output Format"
          value={value.output_format}
          data-testid="compress-format-select"
          onChange={(e) => update({ output_format: e.target.value as ImageToolsCompressState['output_format'] })}
        >
          <MenuItem value="auto">Keep Original ({sourceExt.toUpperCase()})</MenuItem>
          <MenuItem value="jpg">JPG (Smallest for photos)</MenuItem>
          <MenuItem value="webp">WebP (Modern &amp; compact)</MenuItem>
          <MenuItem value="avif">AVIF (Ultra compact)</MenuItem>
          <MenuItem value="png">PNG (Lossless / palette)</MenuItem>
        </Select>
      </FormControl>

      {telemetry?.suggest_lossy_format && value.output_format === 'auto' && (
        <Alert
          severity="info"
          action={
            <Button
              size="small"
              color="inherit"
              data-testid="accept-lossy-suggestion-btn"
              onClick={() => update({ output_format: telemetry.suggest_lossy_format as 'jpg' | 'webp' })}
            >
              Use {telemetry.suggest_lossy_format.toUpperCase()}
            </Button>
          }
        >
          {sourceExt.toUpperCase()} is lossless. Convert to {telemetry.suggest_lossy_format.toUpperCase()} to reach small targets cleanly?
        </Alert>
      )}

      {/* Blur / soft warning */}
      {telemetry?.blur_warning && (
        <Alert severity="warning" icon={<WarningAmberOutlinedIcon />} data-testid="blur-warning-alert">
          Image will look soft or blurry ({telemetry.width}×{telemetry.height}, SSIM {telemetry.ssim.toFixed(2)}). Check preview before saving.
        </Alert>
      )}

      {/* Output Info Panel */}
      {telemetry && (
        <Paper
          variant="outlined"
          data-testid="compress-telemetry-panel"
          sx={{ p: 1.25, borderRadius: 2, bgcolor: 'background.default' }}
        >
          <Stack spacing={0.5}>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption" color="text.secondary">Final Size</Typography>
              <Typography variant="caption" fontWeight={700} data-testid="telemetry-final-size">
                {formatBytesCompact(telemetry.size_bytes)} ({telemetry.saved_percent >= 0 ? `-${telemetry.saved_percent}%` : `+${Math.abs(telemetry.saved_percent)}%`})
              </Typography>
            </Stack>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption" color="text.secondary">Dimensions</Typography>
              <Typography variant="caption" fontWeight={600}>
                {telemetry.original_width}×{telemetry.original_height} → {telemetry.width}×{telemetry.height}
              </Typography>
            </Stack>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="caption" color="text.secondary">Quality / SSIM</Typography>
              <Typography variant="caption" fontWeight={600}>
                Q{telemetry.quality_used} • SSIM {telemetry.ssim.toFixed(3)} ({telemetry.psnr.toFixed(1)} dB)
              </Typography>
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ pt: 0.5 }} data-testid="telemetry-note">
              {telemetry.note}
            </Typography>
          </Stack>
        </Paper>
      )}

      {/* Advanced options */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="caption" fontWeight={700}>
            Advanced Compression Options
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1}>
            <TextField
              size="small"
              type="number"
              label="Min quality before downscaling (1-80)"
              value={value.min_quality}
              onChange={(e) => update({ min_quality: Math.max(1, Math.min(80, Number(e.target.value) || 30)) })}
              inputProps={{ min: 1, max: 80 }}
            />
            <TextField
              size="small"
              type="number"
              label="Max longest side (px, optional)"
              value={value.max_longest_side}
              onChange={(e) =>
                update({ max_longest_side: e.target.value ? Math.max(32, Number(e.target.value)) : '' })
              }
            />
            <FormControl size="small" fullWidth>
              <InputLabel>Chroma Subsampling</InputLabel>
              <Select
                label="Chroma Subsampling"
                value={value.subsampling}
                onChange={(e) => update({ subsampling: e.target.value as '4:2:0' | '4:2:2' | '4:4:4' })}
              >
                <MenuItem value="4:2:0">4:2:0 (Smallest)</MenuItem>
                <MenuItem value="4:2:2">4:2:2 (Balanced)</MenuItem>
                <MenuItem value="4:4:4">4:4:4 (Sharpest text/edges)</MenuItem>
              </Select>
            </FormControl>
            <FormControlLabel
              control={<Switch size="small" checked={value.strip_exif} onChange={(e) => update({ strip_exif: e.target.checked })} />}
              label={<Typography variant="caption">Strip EXIF &amp; GPS metadata</Typography>}
            />
            <FormControlLabel
              control={<Switch size="small" checked={value.progressive} onChange={(e) => update({ progressive: e.target.checked })} />}
              label={<Typography variant="caption">Progressive JPEG</Typography>}
            />
            <FormControlLabel
              control={<Switch size="small" checked={value.oxipng_optimize} onChange={(e) => update({ oxipng_optimize: e.target.checked })} />}
              label={<Typography variant="caption">Lossless PNG Oxipng optimize</Typography>}
            />
            <FormControlLabel
              control={<Switch size="small" checked={value.png_dither} onChange={(e) => update({ png_dither: e.target.checked })} />}
              label={<Typography variant="caption">PNG palette dithering</Typography>}
            />
          </Stack>
        </AccordionDetails>
      </Accordion>
    </Stack>
  );
}
