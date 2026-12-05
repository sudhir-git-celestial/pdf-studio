import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AppBar,
  Box,
  Button,
  IconButton,
  LinearProgress,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import UndoOutlinedIcon from '@mui/icons-material/UndoOutlined';
import RedoOutlinedIcon from '@mui/icons-material/RedoOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import HelpOutlineOutlinedIcon from '@mui/icons-material/HelpOutlineOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import KeyboardCommandKeyIcon from '@mui/icons-material/KeyboardCommandKey';
import DeleteForeverOutlinedIcon from '@mui/icons-material/DeleteForeverOutlined';
import { AppModeTabs } from './AppModeTabs';
import { ApiError, deleteAllSessionFiles, fetchSignedDownloadUrl } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';

interface TopBarProps {
  onUploadNew: (file: File) => void;
}

export function TopBar({ onUploadNew }: TopBarProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState(false);

  const history = useEditorStore((s) => s.history);
  const historyIndex = useEditorStore((s) => s.historyIndex);
  const originalFileName = useEditorStore((s) => s.originalFileName);
  const themeMode = useEditorStore((s) => s.themeMode);
  const busyMessage = useEditorStore((s) => s.busyMessage);
  const uploadProgress = useEditorStore((s) => s.uploadProgress);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const toggleTheme = useEditorStore((s) => s.toggleTheme);
  const setHelpOpen = useEditorStore((s) => s.setHelpOpen);
  const setCommandPaletteOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  const setSearchOpen = useEditorStore((s) => s.setSearchOpen);
  const searchOpen = useEditorStore((s) => s.searchOpen);
  const resetDocument = useEditorStore((s) => s.resetDocument);
  const showToast = useEditorStore((s) => s.showToast);

  const currentVersion = history[historyIndex];
  const canUndo = historyIndex > 0;
  const canRedo = historyIndex >= 0 && historyIndex < history.length - 1;

  const handleDownload = async () => {
    if (!currentVersion) return;
    try {
      const signedUrl = await fetchSignedDownloadUrl(currentVersion.file_id, false);
      const link = document.createElement('a');
      link.href = signedUrl;
      const base = (originalFileName || 'document').replace(/\.[^.]+$/, '');
      link.download = `${base}-edited.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      showToast('Could not generate signed download link.', 'error');
    }
  };

  const handleDeleteNow = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await queryClient.cancelQueries();
      await deleteAllSessionFiles();
      queryClient.clear();
      resetDocument();
      showToast('All uploaded files and versions permanently deleted.', 'success');
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'INVALID_SESSION' || err.code === 'FILE_NOT_FOUND')) {
        queryClient.clear();
        resetDocument();
        showToast('All uploaded files cleared.', 'info');
        return;
      }
      const msg = err instanceof ApiError ? err.message : 'Could not delete session files.';
      showToast(msg, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppBar
      position="static"
      color="default"
      elevation={0}
      sx={{
        borderBottom: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
      }}
    >
      <Toolbar variant="dense" sx={{ gap: { xs: 0, sm: 0.75 }, minHeight: 52, px: { xs: 0.5, sm: 2 }, flexWrap: { xs: 'wrap', lg: 'nowrap' } }}>
        <Typography
          variant="subtitle1"
          fontWeight={700}
          noWrap
          sx={{ mr: { xs: 'auto', md: 1 }, maxWidth: { xs: 44, sm: 220 }, fontSize: { xs: '0.8rem', sm: '1rem' } }}
        >
          PDF Studio
        </Typography>

        {!isMobile && currentVersion && (
          <Typography
            variant="caption"
            color="text.secondary"
            noWrap
            sx={{ mr: 'auto', maxWidth: 260 }}
            data-testid="doc-meta-summary"
          >
            {originalFileName} • {currentVersion.page_count} page
            {currentVersion.page_count === 1 ? '' : 's'}
          </Typography>
        )}

        <input
          ref={uploadInputRef}
          type="file"
          data-testid="topbar-file-input"
          accept=".pdf,.xps,.epub,.cbz,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.gif"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUploadNew(f);
            e.target.value = '';
          }}
        />

        <Stack direction="row" spacing={{ xs: 0.25, sm: 0.5 }} alignItems="center" flexWrap="wrap">
          <AppModeTabs />
          <Tooltip title="Upload new file">
            {isMobile ? (
              <IconButton
                aria-label="Upload new"
                data-testid="upload-new-btn"
                size="small"
                onClick={() => uploadInputRef.current?.click()}
              >
                <UploadFileOutlinedIcon />
              </IconButton>
            ) : (
              <Button
                size="small"
                variant="outlined"
                startIcon={<UploadFileOutlinedIcon />}
                data-testid="upload-new-btn"
                onClick={() => uploadInputRef.current?.click()}
              >
                Upload new
              </Button>
            )}
          </Tooltip>

          <Tooltip title="Undo (Ctrl+Z)">
            <span>
              <IconButton
                aria-label="Undo"
                data-testid="undo-btn"
                size="small"
                disabled={!canUndo || Boolean(busyMessage)}
                onClick={undo}
              >
                <UndoOutlinedIcon />
              </IconButton>
            </span>
          </Tooltip>

          <Tooltip title="Redo (Ctrl+Y)">
            <span>
              <IconButton
                aria-label="Redo"
                data-testid="redo-btn"
                size="small"
                disabled={!canRedo || Boolean(busyMessage)}
                onClick={redo}
              >
                <RedoOutlinedIcon />
              </IconButton>
            </span>
          </Tooltip>

          {!isMobile && (
            <Tooltip title="Search text (Ctrl+F)">
              <IconButton
                aria-label="Search text"
                data-testid="topbar-search-btn"
                size="small"
                color={searchOpen ? 'primary' : 'default'}
                onClick={() => setSearchOpen(!searchOpen)}
              >
                <SearchOutlinedIcon />
              </IconButton>
            </Tooltip>
          )}

          {!isMobile && (
            <Tooltip title="Command Palette (Ctrl+K)">
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                startIcon={<KeyboardCommandKeyIcon fontSize="small" />}
                data-testid="command-palette-btn"
                onClick={() => setCommandPaletteOpen(true)}
                sx={{
                  textTransform: 'none',
                  borderColor: 'divider',
                  color: 'text.secondary',
                  px: 1,
                }}
              >
                Ctrl+K
              </Button>
            </Tooltip>
          )}

          <Tooltip title="Delete my file now">
            {isMobile ? (
              <IconButton
                aria-label="Delete my file now"
                data-testid="delete-now-btn"
                size="small"
                color="error"
                disabled={deleting}
                onClick={() => void handleDeleteNow()}
              >
                <DeleteForeverOutlinedIcon />
              </IconButton>
            ) : (
              <Button
                size="small"
                variant="outlined"
                color="error"
                startIcon={<DeleteForeverOutlinedIcon />}
                data-testid="delete-now-btn"
                disabled={deleting}
                onClick={() => void handleDeleteNow()}
              >
                Delete Now
              </Button>
            )}
          </Tooltip>

          <Tooltip title="Download PDF">
            {isMobile ? (
              <IconButton
                aria-label="Download"
                data-testid="download-btn"
                size="small"
                color="primary"
                onClick={() => void handleDownload()}
              >
                <DownloadOutlinedIcon />
              </IconButton>
            ) : (
              <Button
                size="small"
                variant="contained"
                startIcon={<DownloadOutlinedIcon />}
                data-testid="download-btn"
                onClick={() => void handleDownload()}
              >
                Download
              </Button>
            )}
          </Tooltip>

          <Tooltip title={themeMode === 'light' ? 'Dark mode' : 'Light mode'}>
            <IconButton
              aria-label="Toggle theme"
              data-testid="theme-toggle-btn"
              size="small"
              onClick={toggleTheme}
            >
              {themeMode === 'light' ? <DarkModeOutlinedIcon /> : <LightModeOutlinedIcon />}
            </IconButton>
          </Tooltip>

          <Tooltip title="Help & shortcuts">
            <IconButton
              aria-label="Help"
              data-testid="help-btn"
              size="small"
              onClick={() => setHelpOpen(true)}
            >
              <HelpOutlineOutlinedIcon />
            </IconButton>
          </Tooltip>
        </Stack>
      </Toolbar>

      {(busyMessage || uploadProgress !== null) && (
        <Box sx={{ width: '100%' }}>
          <LinearProgress
            variant={uploadProgress !== null && uploadProgress < 100 ? 'determinate' : 'indeterminate'}
            value={uploadProgress ?? undefined}
            data-testid="workspace-progress"
          />
        </Box>
      )}
    </AppBar>
  );
}
