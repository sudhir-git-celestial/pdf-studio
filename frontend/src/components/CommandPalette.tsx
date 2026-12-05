import { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  InputAdornment,
  List,
  ListItemButton,
  ListItemText,
  TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import { TOOL_TABS } from '../types';
import { useEditorStore } from '../store/useEditorStore';

export interface PaletteAction {
  id: string;
  label: string;
  category: string;
  run: () => void;
}

interface CommandPaletteProps {
  onAddBlankPage: () => void;
  onDownload: () => void;
}

export function CommandPalette({ onAddBlankPage, onDownload }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const open = useEditorStore((s) => s.commandPaletteOpen);
  const setOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  const setActiveTab = useEditorStore((s) => s.setActiveTab);
  const setZoomMode = useEditorStore((s) => s.setZoomMode);
  const rotateView = useEditorStore((s) => s.rotateView);
  const toggleTheme = useEditorStore((s) => s.toggleTheme);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setSearchOpen = useEditorStore((s) => s.setSearchOpen);
  const setHelpOpen = useEditorStore((s) => s.setHelpOpen);

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const tabActions: PaletteAction[] = TOOL_TABS.map((t) => ({
      id: `tab-${t.id}`,
      label: `Open ${t.label} tab${t.active ? '' : ' (coming soon)'}`,
      category: 'Tabs',
      run: () => setActiveTab(t.id),
    }));

    return [
      ...tabActions,
      { id: 'fit-width', label: 'Fit Width', category: 'View', run: () => setZoomMode('fit-width') },
      { id: 'fit-page', label: 'Fit Page', category: 'View', run: () => setZoomMode('fit-page') },
      { id: 'rotate-view', label: 'Rotate View 90° Right', category: 'View', run: () => rotateView(90) },
      {
        id: 'search-text',
        label: 'Search Text in Document',
        category: 'View',
        run: () => {
          setActiveTab('view');
          setSearchOpen(true);
        },
      },
      { id: 'add-blank', label: 'Add Blank Page', category: 'Pages', run: onAddBlankPage },
      { id: 'undo', label: 'Undo Last Edit', category: 'History', run: undo },
      { id: 'redo', label: 'Redo Edit', category: 'History', run: redo },
      { id: 'download', label: 'Download Current PDF', category: 'File', run: onDownload },
      { id: 'theme', label: 'Toggle Light / Dark Theme', category: 'Preferences', run: toggleTheme },
      { id: 'feature-guide', label: 'Open Feature Guide (All Tools & Examples)', category: 'Help', run: () => setHelpOpen(true) },
      { id: 'help', label: 'Open Help & Shortcuts', category: 'Help', run: () => setHelpOpen(true) },
    ];
  }, [
    setActiveTab,
    setZoomMode,
    rotateView,
    setSearchOpen,
    onAddBlankPage,
    undo,
    redo,
    onDownload,
    toggleTheme,
    setHelpOpen,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.category.toLowerCase().includes(q),
    );
  }, [actions, query]);

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      fullWidth
      maxWidth="sm"
      aria-label="Command palette"
      data-testid="command-palette-dialog"
    >
      <DialogContent sx={{ p: 1.5 }}>
        <TextField
          autoFocus
          fullWidth
          size="small"
          placeholder="Type a command or tab name..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          inputProps={{ 'data-testid': 'command-palette-input' }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && filtered.length > 0) {
              e.preventDefault();
              filtered[0].run();
              setOpen(false);
            }
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          }}
        />
        <List dense sx={{ maxHeight: 320, overflowY: 'auto', mt: 1 }}>
          {filtered.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
              No matching commands
            </Typography>
          ) : (
            filtered.map((action) => (
              <ListItemButton
                key={action.id}
                data-testid={`palette-action-${action.id}`}
                onClick={() => {
                  action.run();
                  setOpen(false);
                }}
              >
                <ListItemText primary={action.label} secondary={action.category} />
              </ListItemButton>
            ))
          )}
        </List>
      </DialogContent>
    </Dialog>
  );
}
