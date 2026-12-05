import { Suspense, lazy, useCallback, useEffect, useMemo } from 'react';
import {
  Alert,
  Box,
  CssBaseline,
  Skeleton,
  Snackbar,
  ThemeProvider,
  createTheme,
  useMediaQuery,
} from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, uploadFile } from './api/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingUpload } from './components/LandingUpload';
import { useEditorStore } from './store/useEditorStore';

const EditorWorkspace = lazy(() =>
  import('./components/EditorWorkspace').then((m) => ({ default: m.EditorWorkspace })),
);
const ImageEditorWorkspace = lazy(() =>
  import('./components/image/ImageEditorWorkspace').then((m) => ({
    default: m.ImageEditorWorkspace,
  })),
);
const ImageToolsWorkspace = lazy(() =>
  import('./components/image-tools/ImageToolsWorkspace').then((m) => ({
    default: m.ImageToolsWorkspace,
  })),
);
const PhotoStudioWorkspace = lazy(() =>
  import('./components/photo-studio/PhotoStudioWorkspace').then((m) => ({
    default: m.PhotoStudioWorkspace,
  })),
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })),
);
const HelpDialog = lazy(() =>
  import('./components/HelpDialog').then((m) => ({ default: m.HelpDialog })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
    },
  },
});

function WorkspaceSkeleton() {
  return (
    <Box sx={{ height: '100dvh', p: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Skeleton variant="rounded" height={52} />
      <Box sx={{ flex: 1, display: 'flex', gap: 1.5 }}>
        <Skeleton variant="rounded" sx={{ width: 190, display: { xs: 'none', md: 'block' } }} />
        <Skeleton variant="rounded" sx={{ flex: 1 }} />
        <Skeleton variant="rounded" sx={{ width: 320, display: { xs: 'none', md: 'block' } }} />
      </Box>
    </Box>
  );
}

function AppShell() {
  const hasDocument = useEditorStore((s) => s.historyIndex >= 0);
  const workspaceMode = useEditorStore((s) => s.workspaceMode);
  const toast = useEditorStore((s) => s.toast);
  const loadInitialVersion = useEditorStore((s) => s.loadInitialVersion);
  const setUploadProgress = useEditorStore((s) => s.setUploadProgress);
  const setCommandPaletteOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  const showToast = useEditorStore((s) => s.showToast);
  const clearToast = useEditorStore((s) => s.clearToast);

  useEffect(() => {
    if (workspaceMode === 'pdf' && hasDocument) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [workspaceMode, hasDocument, setCommandPaletteOpen]);

  const handleUploadPrimary = useCallback(
    async (file: File) => {
      try {
        setUploadProgress(0);
        const version = await uploadFile(file, (pct) => setUploadProgress(pct));
        loadInitialVersion(version, file.name);
        if (version.converted_from) {
          showToast(
            `Converted ${version.converted_from.toUpperCase()} to PDF (${version.page_count} page${version.page_count === 1 ? '' : 's'}).`,
            'success',
          );
        } else {
          showToast(`Loaded "${file.name}"`, 'success');
        }
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Upload failed.';
        showToast(msg, 'error');
      } finally {
        setUploadProgress(null);
      }
    },
    [loadInitialVersion, setUploadProgress, showToast],
  );

  return (
    <>
      {workspaceMode === 'photo-studio' ? (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <PhotoStudioWorkspace />
        </Suspense>
      ) : workspaceMode === 'image-tools' ? (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <ImageToolsWorkspace />
        </Suspense>
      ) : workspaceMode === 'image' ? (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <ImageEditorWorkspace />
        </Suspense>
      ) : !hasDocument ? (
        <LandingUpload onSelectFile={handleUploadPrimary} />
      ) : (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <EditorWorkspace onUploadPrimary={handleUploadPrimary} />
        </Suspense>
      )}

      <Suspense fallback={null}>
        {!(workspaceMode === 'pdf' && hasDocument) && (
          <CommandPalette
            onAddBlankPage={() => showToast('Open a PDF first to add blank pages.', 'info')}
            onDownload={() => showToast('Open a PDF first to download.', 'info')}
          />
        )}
        <HelpDialog />
      </Suspense>

      <Snackbar
        key={toast?.id}
        open={Boolean(toast)}
        autoHideDuration={4000}
        onClose={clearToast}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{ top: { xs: 60, sm: 64 }, bottom: 'auto' }}
      >
        {toast ? (
          <Alert
            onClose={clearToast}
            severity={toast.severity}
            variant="filled"
            data-testid="toast-alert"
            sx={{ width: '100%' }}
          >
            {toast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </>
  );
}

export function App() {
  const themeMode = useEditorStore((s) => s.themeMode);
  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  const theme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: themeMode,
          primary: {
            main: themeMode === 'light' ? '#1d4ed8' : '#60a5fa',
          },
          background: {
            default: themeMode === 'light' ? '#f8fafc' : '#0f172a',
            paper: themeMode === 'light' ? '#ffffff' : '#1e293b',
          },
        },
        shape: { borderRadius: 10 },
        transitions: {
          duration: prefersReducedMotion
            ? { shortest: 0, shorter: 0, short: 0, standard: 0, complex: 0, enteringScreen: 0, leavingScreen: 0 }
            : { shortest: 150, shorter: 175, short: 200 },
        },
      }),
    [themeMode, prefersReducedMotion],
  );

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider theme={theme}>
          <CssBaseline />
          <AppShell />
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
