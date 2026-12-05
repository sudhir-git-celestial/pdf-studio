import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  InputAdornment,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import { FEATURE_GUIDE_ENTRIES } from '../data/featureGuide';
import { useEditorStore } from '../store/useEditorStore';

export function HelpDialog() {
  const open = useEditorStore((s) => s.helpOpen);
  const setOpen = useEditorStore((s) => s.setHelpOpen);
  const [tab, setTab] = useState<'guide' | 'shortcuts'>('guide');
  const [query, setQuery] = useState('');

  const filteredGuide = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FEATURE_GUIDE_ENTRIES;
    return FEATURE_GUIDE_ENTRIES.filter(
      (item) =>
        item.tool.toLowerCase().includes(q) ||
        item.tab.toLowerCase().includes(q) ||
        item.whatItDoes.toLowerCase().includes(q) ||
        item.example.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      maxWidth="md"
      fullWidth
      data-testid="help-dialog"
    >
      <DialogTitle sx={{ pb: 0 }}>
        PDF Studio — Feature Guide &amp; Help
      </DialogTitle>

      <Tabs
        value={tab}
        onChange={(_, val: 'guide' | 'shortcuts') => setTab(val)}
        sx={{ px: 3, borderBottom: 1, borderColor: 'divider' }}
      >
        <Tab label="Feature Guide" value="guide" data-testid="help-tab-guide" />
        <Tab label="Shortcuts & Limits" value="shortcuts" data-testid="help-tab-shortcuts" />
      </Tabs>

      <DialogContent dividers sx={{ minHeight: 360 }}>
        {tab === 'guide' ? (
          <Stack spacing={1.5} data-testid="feature-guide-panel">
            <TextField
              size="small"
              fullWidth
              placeholder="Search tools, tabs, or examples..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              inputProps={{ 'data-testid': 'feature-guide-search' }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />

            {filteredGuide.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
                No tools matched "{query}".
              </Typography>
            ) : (
              <Stack spacing={1}>
                {filteredGuide.map((entry) => (
                  <Paper
                    key={entry.id}
                    variant="outlined"
                    data-testid={`guide-item-${entry.id}`}
                    sx={{ p: 1.5 }}
                  >
                    <Stack
                      direction="row"
                      spacing={1}
                      alignItems="center"
                      justifyContent="space-between"
                      sx={{ mb: 0.5 }}
                    >
                      <Typography variant="subtitle2" fontWeight={700}>
                        {entry.tool}
                      </Typography>
                      <Chip size="small" label={entry.tab} variant="outlined" />
                    </Stack>
                    <Typography variant="body2" sx={{ mb: 0.5 }}>
                      {entry.whatItDoes}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      <strong>Example:</strong> {entry.example}
                    </Typography>
                  </Paper>
                ))}
              </Stack>
            )}
          </Stack>
        ) : (
          <Stack spacing={2}>
            <Box>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Keyboard Shortcuts
              </Typography>
              <Typography variant="body2" color="text.secondary">
                • <strong>Ctrl+K / Cmd+K</strong> — Open Command Palette
                <br />• <strong>Ctrl+F / Cmd+F</strong> — Focus Text Search
                <br />• <strong>Ctrl+Z / Cmd+Z</strong> — Undo edit
                <br />• <strong>Ctrl+Y / Ctrl+Shift+Z</strong> — Redo edit
                <br />• <strong>+ / -</strong> — Zoom in / out (or pinch on touch/trackpad)
              </Typography>
            </Box>

            <Divider />

            <Box>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Privacy &amp; File Limits
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Maximum upload size is 15 MB. Uploaded PDFs, XPS, EPUB, CBZ, and image files are
                stored with anonymous UUIDs in temporary storage and automatically deleted after 30
                minutes. File contents are never logged.
              </Typography>
            </Box>

            <Divider />

            <Box>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                Not Supported
              </Typography>
              <Typography variant="body2" color="text.secondary">
                • Word-style cross-page paragraph reflow
                <br />• PKI / certificate digital signatures
                <br />• Direct text editing in scanned PDFs without running OCR first
              </Typography>
            </Box>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setOpen(false)}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
