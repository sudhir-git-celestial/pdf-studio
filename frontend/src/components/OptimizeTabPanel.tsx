import { useState } from 'react';
import {
  Button,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import CompressOutlinedIcon from '@mui/icons-material/CompressOutlined';
import { useEditorStore } from '../store/useEditorStore';
import type { OptimizeStats } from '../types';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface OptimizeTabPanelProps {
  currentSizeBytes: number;
  lastStats?: OptimizeStats;
  onEditOperation: (op: string, payload: Record<string, unknown>, label: string) => Promise<void>;
}

export function OptimizeTabPanel({
  currentSizeBytes,
  lastStats,
  onEditOperation,
}: OptimizeTabPanelProps) {
  const [subsetFonts, setSubsetFonts] = useState(true);
  const [cleanContents, setCleanContents] = useState(true);
  const [removeEmbedded, setRemoveEmbedded] = useState(false);
  const [useEzSave, setUseEzSave] = useState(true);

  const busyMessage = useEditorStore((s) => s.busyMessage);

  return (
    <Stack spacing={2} data-testid="optimize-tab-content">
      <Paper variant="outlined" sx={{ p: 1.5 }}>
        <Typography variant="caption" color="text.secondary" display="block">
          Current document size
        </Typography>
        <Typography variant="h6" fontWeight={700} data-testid="optimize-current-size">
          {formatBytes(currentSizeBytes)}
        </Typography>
      </Paper>

      <Stack spacing={0.5}>
        <FormControlLabel
          control={<Switch checked={subsetFonts} onChange={(e) => setSubsetFonts(e.target.checked)} />}
          label={<Typography variant="body2">Subset embedded fonts</Typography>}
        />
        <FormControlLabel
          control={<Switch checked={cleanContents} onChange={(e) => setCleanContents(e.target.checked)} />}
          label={<Typography variant="body2">Clean page content streams</Typography>}
        />
        <FormControlLabel
          control={<Switch checked={removeEmbedded} onChange={(e) => setRemoveEmbedded(e.target.checked)} />}
          label={<Typography variant="body2">Remove embedded attachments</Typography>}
        />
        <FormControlLabel
          control={<Switch checked={useEzSave} onChange={(e) => setUseEzSave(e.target.checked)} />}
          label={<Typography variant="body2">Aggressive deflate + garbage=4 (ez_save)</Typography>}
        />
      </Stack>

      <Button
        variant="contained"
        startIcon={<CompressOutlinedIcon />}
        disabled={Boolean(busyMessage)}
        data-testid="compress-pdf-btn"
        onClick={() =>
          onEditOperation(
            'compress',
            {
              subset_fonts: subsetFonts,
              clean_contents: cleanContents,
              remove_embedded_files: removeEmbedded,
              use_ez_save: useEzSave,
            },
            'Compressed & optimized PDF',
          )
        }
      >
        Compress PDF
      </Button>

      {lastStats && (
        <Paper variant="outlined" sx={{ p: 1.5 }} data-testid="optimize-stats-card">
          <Typography variant="subtitle2" fontWeight={700} gutterBottom>
            Compression Result
          </Typography>
          <Typography variant="body2">
            Before: <strong>{formatBytes(lastStats.size_before)}</strong>
          </Typography>
          <Typography variant="body2">
            After: <strong>{formatBytes(lastStats.size_after)}</strong>
          </Typography>
          <Typography variant="body2" color={lastStats.saved_bytes >= 0 ? 'success.main' : 'text.secondary'}>
            Saved: <strong>{formatBytes(Math.max(0, lastStats.saved_bytes))}</strong> ({lastStats.saved_percent}%)
          </Typography>
        </Paper>
      )}
    </Stack>
  );
}
