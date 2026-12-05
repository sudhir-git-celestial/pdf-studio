import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  LinearProgress,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import BookmarkBorderRoundedIcon from '@mui/icons-material/BookmarkBorderRounded';
import type {
  ImageToolsItem,
  PhotoBatchChainPreset,
  PhotoBatchJobStatus,
  PhotoBatchStepConfig,
} from '../../types';

const PRESET_STORAGE_KEY = 'pdf_studio_photo_batch_presets_v1';

const AVAILABLE_STEP_KINDS: Array<{ kind: PhotoBatchStepConfig['kind']; label: string }> = [
  { kind: 'auto_enhance', label: 'Auto Enhance' },
  { kind: 'enhance', label: 'Enhance (Tone + Denoise)' },
  { kind: 'background', label: 'White Background' },
  { kind: 'retouch', label: 'Natural Portrait Retouch' },
  { kind: 'creative', label: 'Creative Warm Look' },
  { kind: 'privacy', label: 'Blur All Faces' },
  { kind: 'restore', label: 'Restore & Defade' },
  { kind: 'resize', label: 'Resize Max 1600 px' },
  { kind: 'compress', label: 'Compress <= 150 KB' },
];

interface BatchTabPanelProps {
  photos: ImageToolsItem[];
  batchStatus: PhotoBatchJobStatus | null;
  disabled: boolean;
  onUploadBatchFiles: (files: FileList) => void;
  onRemovePhoto: (imageId: string) => void;
  onStartBatch: (payload: {
    image_ids: string[];
    steps: { kind: string; params: Record<string, unknown> }[];
    naming_prefix: string;
    output_format: 'keep' | 'jpg' | 'png' | 'webp';
    target_kb?: number | null;
    resize_max_side?: number | null;
  }) => void;
  onCancelBatch: () => void;
  onDownloadZip: () => void;
}

export const BatchTabPanel: React.FC<BatchTabPanelProps> = ({
  photos,
  batchStatus,
  disabled,
  onUploadBatchFiles,
  onRemovePhoto,
  onStartBatch,
  onCancelBatch,
  onDownloadZip,
}) => {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [steps, setSteps] = useState<PhotoBatchStepConfig[]>([
    { id: 'step-1', kind: 'auto_enhance', params: { enable_denoise: true, enable_tone: true, enable_sharpen: true, enable_face_restore: false } },
  ]);
  const [newStepKind, setNewStepKind] = useState<PhotoBatchStepConfig['kind']>('resize');
  const [namingPrefix, setNamingPrefix] = useState('edited_');
  const [outputFormat, setOutputFormat] = useState<'keep' | 'jpg' | 'png' | 'webp'>('jpg');
  const [targetKbText, setTargetKbText] = useState('');
  const [presetName, setPresetName] = useState('');
  const [savedPresets, setSavedPresets] = useState<PhotoBatchChainPreset[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PRESET_STORAGE_KEY);
      if (raw) setSavedPresets(JSON.parse(raw) as PhotoBatchChainPreset[]);
    } catch {
      // ignore invalid storage
    }
  }, []);

  const persistPresets = (next: PhotoBatchChainPreset[]) => {
    setSavedPresets(next);
    try {
      localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const addStep = () => {
    const defaultParams: Record<string, unknown> =
      newStepKind === 'background'
        ? { action: 'solid', bg_color: '#ffffff' }
        : newStepKind === 'creative'
        ? { filter_preset: 'warm' }
        : newStepKind === 'restore'
        ? { defade: 0.6, auto_scratches: false }
        : newStepKind === 'resize'
        ? { max_side: 1600 }
        : newStepKind === 'compress'
        ? { target_kb: 150 }
        : {};
    setSteps((prev) => [...prev, { id: `step-${Date.now()}-${prev.length}`, kind: newStepKind, params: defaultParams }]);
  };

  const saveCurrentPreset = () => {
    const clean = presetName.trim() || `Preset ${savedPresets.length + 1}`;
    const item: PhotoBatchChainPreset = {
      id: `preset-${Date.now()}`,
      name: clean,
      steps,
      naming_prefix: namingPrefix,
      output_format: outputFormat,
      target_kb: targetKbText ? Number(targetKbText) : null,
      resize_max_side: null,
    };
    persistPresets([item, ...savedPresets.slice(0, 7)]);
    setPresetName('');
  };

  const applyPreset = (p: PhotoBatchChainPreset) => {
    setSteps(p.steps);
    setNamingPrefix(p.naming_prefix);
    setOutputFormat(p.output_format);
    setTargetKbText(p.target_kb ? String(p.target_kb) : '');
  };

  const isRunning = batchStatus?.status === 'queued' || batchStatus?.status === 'running';

  return (
    <Stack spacing={1.5} data-testid="photo-batch-tab-panel">
      <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
          <Typography variant="subtitle2" fontWeight={700}>
            Batch Queue ({photos.length}/50 photos)
          </Typography>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*"
            hidden
            onChange={(e) => {
              if (e.target.files?.length) onUploadBatchFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <Button
            size="small"
            variant="outlined"
            startIcon={<AddRoundedIcon />}
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled || isRunning}
            data-testid="photo-batch-add-files-btn"
          >
            Add Photos
          </Button>
        </Stack>
        <Stack spacing={0.5} sx={{ maxHeight: 130, overflowY: 'auto' }}>
          {photos.map((p, idx) => (
            <Stack
              key={p.image_id}
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              sx={{ px: 0.75, py: 0.35, borderRadius: 1, bgcolor: 'background.default' }}
            >
              <Typography variant="caption" noWrap sx={{ maxWidth: 195 }}>
                {idx + 1}. {(p as { display_name?: string }).display_name || `Photo ${idx + 1}`}
              </Typography>
              <IconButton size="small" onClick={() => onRemovePhoto(p.image_id)} disabled={isRunning}>
                <DeleteOutlineRoundedIcon fontSize="inherit" />
              </IconButton>
            </Stack>
          ))}
        </Stack>
      </Box>

      <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Ordered Processing Chain ({steps.length} step{steps.length === 1 ? '' : 's'})
        </Typography>
        <Stack spacing={0.5} sx={{ mb: 1 }}>
          {steps.map((s, idx) => (
            <Stack
              key={s.id}
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              sx={{ px: 0.75, py: 0.4, borderRadius: 1, bgcolor: 'action.hover' }}
            >
              <Typography variant="caption" fontWeight={600}>
                {idx + 1}. {AVAILABLE_STEP_KINDS.find((k) => k.kind === s.kind)?.label ?? s.kind}
              </Typography>
              <IconButton
                size="small"
                disabled={steps.length <= 1 || isRunning}
                onClick={() => setSteps((prev) => prev.filter((item) => item.id !== s.id))}
              >
                <DeleteOutlineRoundedIcon fontSize="inherit" />
              </IconButton>
            </Stack>
          ))}
        </Stack>
        <Stack direction="row" spacing={1}>
          <Select
            size="small"
            value={newStepKind}
            onChange={(e) => setNewStepKind(e.target.value as PhotoBatchStepConfig['kind'])}
            sx={{ flex: 1 }}
            data-testid="photo-batch-step-select"
          >
            {AVAILABLE_STEP_KINDS.map((k) => (
              <MenuItem key={k.kind} value={k.kind}>
                {k.label}
              </MenuItem>
            ))}
          </Select>
          <Button size="small" variant="outlined" onClick={addStep} disabled={isRunning} data-testid="photo-batch-add-step-btn">
            Add Step
          </Button>
        </Stack>
      </Box>

      <Stack direction="row" spacing={1}>
        <TextField
          size="small"
          label="Filename Prefix"
          value={namingPrefix}
          onChange={(e) => setNamingPrefix(e.target.value)}
          sx={{ flex: 1 }}
        />
        <Select
          size="small"
          value={outputFormat}
          onChange={(e) => setOutputFormat(e.target.value as 'keep' | 'jpg' | 'png' | 'webp')}
          sx={{ width: 100 }}
        >
          <MenuItem value="keep">Keep</MenuItem>
          <MenuItem value="jpg">JPG</MenuItem>
          <MenuItem value="png">PNG</MenuItem>
          <MenuItem value="webp">WebP</MenuItem>
        </Select>
      </Stack>

      <TextField
        size="small"
        label="Optional Final Max Size (KB)"
        type="number"
        value={targetKbText}
        onChange={(e) => setTargetKbText(e.target.value)}
        placeholder="e.g. 150"
      />

      <Box sx={{ p: 1, borderRadius: 2, border: '1px dashed', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1}>
          <TextField
            size="small"
            label="Save Chain Preset"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            sx={{ flex: 1 }}
          />
          <Button size="small" startIcon={<BookmarkBorderRoundedIcon />} onClick={saveCurrentPreset}>
            Save
          </Button>
        </Stack>
        {savedPresets.length > 0 && (
          <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mt: 0.75 }}>
            {savedPresets.map((pr) => (
              <Chip
                key={pr.id}
                size="small"
                label={pr.name}
                onClick={() => applyPreset(pr)}
                onDelete={() => persistPresets(savedPresets.filter((x) => x.id !== pr.id))}
              />
            ))}
          </Stack>
        )}
      </Box>

      <Stack direction="row" spacing={1}>
        <Button
          variant="contained"
          startIcon={<PlayArrowRoundedIcon />}
          disabled={disabled || isRunning || photos.length === 0 || steps.length === 0}
          onClick={() =>
            onStartBatch({
              image_ids: photos.map((p) => p.image_id),
              steps: steps.map((s) => ({ kind: s.kind, params: s.params })),
              naming_prefix: namingPrefix,
              output_format: outputFormat,
              target_kb: targetKbText ? Number(targetKbText) : null,
            })
          }
          data-testid="photo-batch-run-btn"
          sx={{ flex: 1 }}
        >
          Run Batch ({photos.length})
        </Button>
        {isRunning && (
          <Button
            variant="outlined"
            color="error"
            startIcon={<CancelOutlinedIcon />}
            onClick={onCancelBatch}
            data-testid="photo-batch-cancel-btn"
          >
            Cancel
          </Button>
        )}
      </Stack>

      {batchStatus && (
        <Box sx={{ p: 1.25, borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: 'background.default' }} data-testid="photo-batch-status-box">
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5 }}>
            <Typography variant="caption" fontWeight={700}>
              {batchStatus.current_step}
            </Typography>
            <Chip
              size="small"
              color={batchStatus.status === 'done' ? 'success' : batchStatus.status === 'error' ? 'error' : 'primary'}
              label={`${batchStatus.completed}/${batchStatus.total}`}
            />
          </Stack>
          <LinearProgress variant="determinate" value={batchStatus.progress} sx={{ mb: 1, borderRadius: 1 }} />
          <Stack spacing={0.4} sx={{ maxHeight: 120, overflowY: 'auto', mb: 1 }}>
            {batchStatus.items.map((it) => (
              <Stack key={it.image_id} direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="caption" noWrap sx={{ maxWidth: 185 }}>
                  {it.display_name}
                </Typography>
                <Chip
                  size="small"
                  label={it.status}
                  color={it.status === 'ok' ? 'success' : it.status === 'error' ? 'error' : 'default'}
                  sx={{ height: 18, fontSize: '0.65rem' }}
                />
              </Stack>
            ))}
          </Stack>
          {batchStatus.has_zip && (
            <Button
              fullWidth
              variant="contained"
              color="success"
              startIcon={<DownloadRoundedIcon />}
              onClick={onDownloadZip}
              data-testid="photo-batch-zip-btn"
            >
              Download All (ZIP)
            </Button>
          )}
        </Box>
      )}

      <Divider />
      <Alert severity="info" icon={<LayersOutlinedIcon fontSize="small" />} sx={{ py: 0.4 }}>
        <Typography variant="caption">
          Processes sequentially (1 photo at a time) for low memory usage; a failed file does not stop the rest.
        </Typography>
      </Alert>
    </Stack>
  );
};
