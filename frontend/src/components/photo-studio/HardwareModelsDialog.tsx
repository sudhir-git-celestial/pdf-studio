import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import MemoryIcon from '@mui/icons-material/Memory';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import CleaningServicesOutlinedIcon from '@mui/icons-material/CleaningServicesOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import {
  downloadPhotoStudioModel,
  freePhotoStudioMemory,
  getPhotoStudioModelDownloadStatus,
} from '../../api/client';
import type { PhotoStudioInfoResponse, PhotoStudioModelSpec } from '../../types';

interface HardwareModelsDialogProps {
  open: boolean;
  onClose: () => void;
  info: PhotoStudioInfoResponse | null;
  highlightModelId?: string | null;
  onRefreshInfo: () => Promise<void>;
  onToast: (msg: string, sev?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function HardwareModelsDialog({
  open,
  onClose,
  info,
  highlightModelId,
  onRefreshInfo,
  onToast,
}: HardwareModelsDialogProps) {
  const [freeing, setFreeing] = useState(false);
  const [pollingId, setPollingId] = useState<string | null>(null);
  const [liveProgress, setLiveProgress] = useState<Record<string, { status: string; percent: number; error?: string | null }>>({});

  useEffect(() => {
    if (!open || !pollingId) return;
    const timer = window.setInterval(async () => {
      try {
        const st = await getPhotoStudioModelDownloadStatus(pollingId);
        setLiveProgress((prev) => ({ ...prev, [pollingId]: st }));
        if (st.status === 'downloaded') {
          setPollingId(null);
          await onRefreshInfo();
          onToast(`Downloaded ${pollingId} and verified SHA-256 checksum.`, 'success');
        } else if (st.status === 'error') {
          setPollingId(null);
          onToast(st.error || `Model ${pollingId} download failed.`, 'error');
        }
      } catch {
        setPollingId(null);
      }
    }, 600);
    return () => window.clearInterval(timer);
  }, [open, pollingId, onRefreshInfo, onToast]);

  const handleDownload = async (model: PhotoStudioModelSpec) => {
    try {
      const st = await downloadPhotoStudioModel(model.id, false);
      setLiveProgress((prev) => ({ ...prev, [model.id]: st }));
      if (st.status === 'downloaded') {
        await onRefreshInfo();
      } else {
        setPollingId(model.id);
      }
    } catch (err) {
      onToast((err as Error).message || 'Could not start download.', 'error');
    }
  };

  const handleFreeMemory = async () => {
    setFreeing(true);
    try {
      const res = await freePhotoStudioMemory();
      await onRefreshInfo();
      onToast(`Unloaded ${res.unloaded_sessions} model session(s) from memory.`, 'info');
    } catch (err) {
      onToast((err as Error).message || 'Failed to free memory.', 'error');
    } finally {
      setFreeing(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="md"
      data-testid="hardware-models-dialog"
      aria-label="Hardware and Local AI Models"
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <MemoryIcon color="primary" />
          <Typography variant="h6" fontWeight={700}>
            Hardware &amp; Local AI Models
          </Typography>
        </Stack>
        <IconButton onClick={onClose} aria-label="Close hardware dialog" sx={{ minWidth: 44, minHeight: 44 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2}>
          {highlightModelId && (
            <Alert severity="warning" icon={<WarningAmberOutlinedIcon />} data-testid="model-required-alert">
              Model <strong>{highlightModelId}</strong> is required for this AI tool and is not downloaded in{' '}
              <code>/models</code> yet. Review the size &amp; license below before downloading once for offline use.
            </Alert>
          )}

          {/* Hardware Summary Card */}
          <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={1.5}
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              justifyContent="space-between"
            >
              <Box>
                <Typography variant="subtitle2" fontWeight={700} data-testid="hardware-device-label">
                  Active Compute Device: {info?.hardware.device_label || 'Detecting...'}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  Provider: {info?.provider || 'auto'} • CPU Threads: {info?.hardware.cpu_count || 2} • Loaded in RAM:{' '}
                  {info?.hardware.loaded_models.length ?? 0} model(s) (auto-unload after{' '}
                  {info?.hardware.idle_unload_seconds ?? 180}s idle)
                </Typography>
                {info?.hardware.onnx_providers && info.hardware.onnx_providers.length > 0 && (
                  <Typography variant="caption" color="text.secondary">
                    ONNX Providers: {info.hardware.onnx_providers.join(', ')}
                  </Typography>
                )}
              </Box>
              <Button
                variant="outlined"
                color="secondary"
                startIcon={<CleaningServicesOutlinedIcon />}
                onClick={handleFreeMemory}
                disabled={freeing}
                data-testid="free-memory-btn"
                sx={{ minHeight: 44, whiteSpace: 'nowrap' }}
              >
                Free Memory
              </Button>
            </Stack>
          </Paper>

          {/* Local Storage & Offline Guarantee */}
          <Alert severity="info">
            Models download once into your local <code>/models</code> directory with pinned versions &amp; SHA-256
            checksum verification. Photos are processed 100% offline locally and never leave your machine.
          </Alert>

          {/* Model Catalog */}
          <Stack spacing={1.25}>
            {(info?.models || []).map((m) => {
              const live = liveProgress[m.id] || m.download_status;
              const isDownloading = live?.status === 'downloading';
              const isHighlighted = highlightModelId === m.id;
              return (
                <Paper
                  key={m.id}
                  variant="outlined"
                  data-testid={`model-card-${m.id}`}
                  sx={{
                    p: 1.5,
                    borderRadius: 2,
                    borderColor: isHighlighted ? 'warning.main' : 'divider',
                    bgcolor: isHighlighted ? 'action.hover' : 'background.paper',
                  }}
                >
                  <Stack spacing={0.75}>
                    <Stack
                      direction={{ xs: 'column', sm: 'row' }}
                      spacing={1}
                      justifyContent="space-between"
                      alignItems={{ xs: 'flex-start', sm: 'center' }}
                    >
                      <Box>
                        <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Typography variant="subtitle2" fontWeight={700}>
                            {m.name}
                          </Typography>
                          <Chip size="small" label={`Part ${m.part}`} variant="outlined" />
                          <Chip size="small" label={`${m.size_mb} MB`} />
                          <Chip
                            size="small"
                            label={m.license_name}
                            color={m.commercial_ok ? 'default' : 'warning'}
                            variant={m.commercial_ok ? 'outlined' : 'filled'}
                          />
                        </Stack>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
                          {m.license_note}
                        </Typography>
                      </Box>

                      <Box sx={{ minWidth: 140, display: 'flex', justifyContent: 'flex-end' }}>
                        {m.downloaded ? (
                          <Chip
                            icon={<CheckCircleOutlineIcon />}
                            label="Downloaded"
                            color="success"
                            size="small"
                            data-testid={`model-status-${m.id}`}
                          />
                        ) : (
                          <Button
                            size="small"
                            variant={isHighlighted ? 'contained' : 'outlined'}
                            color={isHighlighted ? 'warning' : 'primary'}
                            startIcon={<DownloadOutlinedIcon />}
                            disabled={isDownloading}
                            data-testid={`model-download-btn-${m.id}`}
                            onClick={() => void handleDownload(m)}
                            sx={{ minHeight: 40, whiteSpace: 'nowrap' }}
                          >
                            {isDownloading ? `${live.percent ?? 0}%` : `Download (${m.size_mb} MB)`}
                          </Button>
                        )}
                      </Box>
                    </Stack>

                    {isDownloading && (
                      <LinearProgress variant="determinate" value={live?.percent ?? 0} sx={{ borderRadius: 1 }} />
                    )}
                    {live?.status === 'error' && live.error && (
                      <Typography variant="caption" color="error">
                        {live.error}
                      </Typography>
                    )}
                  </Stack>
                </Paper>
              );
            })}
          </Stack>
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose} sx={{ minHeight: 44 }}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
