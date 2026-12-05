import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  CssBaseline,
  Drawer,
  Snackbar,
  ThemeProvider,
  createTheme,
  useMediaQuery,
} from '@mui/material';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ApiError,
  editPdf,
  fetchPdfBytes,
  fetchTextBlocks,
  getDownloadUrl,
  uploadFile,
} from './api/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FooterNotice } from './components/FooterNotice';
import { LandingUpload } from './components/LandingUpload';
import { PdfCanvas } from './components/PdfCanvas';
import { RightPanel } from './components/RightPanel';
import { ThumbnailRail } from './components/ThumbnailRail';
import { TopBar } from './components/TopBar';
import { useEditorStore } from './store/useEditorStore';
import type { PageSearchResult } from './types';
import { extractPageSearchMatches, loadPdfDocument } from './utils/pdfjs';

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

function parseOptionalPageList(raw: string): number[] | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const pages: number[] = [];
  for (const part of trimmed.split(',')) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes('-')) {
      const [a, b] = token.split('-').map((x) => Number(x.trim()));
      if (Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= a) {
        for (let i = a; i <= b; i += 1) pages.push(i);
      }
    } else {
      const n = Number(token);
      if (Number.isInteger(n) && n >= 1) pages.push(n);
    }
  }
  return pages.length > 0 ? pages : undefined;
}

function EditorWorkspace() {
  const history = useEditorStore((s) => s.history);
  const historyIndex = useEditorStore((s) => s.historyIndex);
  const originalFileName = useEditorStore((s) => s.originalFileName);
  const viewRotation = useEditorStore((s) => s.viewRotation);
  const searchQuery = useEditorStore((s) => s.searchQuery);
  const searchOpen = useEditorStore((s) => s.searchOpen);
  const zoom = useEditorStore((s) => s.zoom);
  const mobileThumbnailsOpen = useEditorStore((s) => s.mobileThumbnailsOpen);
  const toast = useEditorStore((s) => s.toast);

  const loadInitialVersion = useEditorStore((s) => s.loadInitialVersion);
  const pushVersion = useEditorStore((s) => s.pushVersion);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setActiveTab = useEditorStore((s) => s.setActiveTab);
  const setSearchOpen = useEditorStore((s) => s.setSearchOpen);
  const setCommandPaletteOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  const setMobileThumbnailsOpen = useEditorStore((s) => s.setMobileThumbnailsOpen);
  const setMobileSheetOpen = useEditorStore((s) => s.setMobileSheetOpen);
  const setSelectedTextBlock = useEditorStore((s) => s.setSelectedTextBlock);
  const clickToEditActive = useEditorStore((s) => s.clickToEditActive);
  const activeTab = useEditorStore((s) => s.activeTab);
  const setZoom = useEditorStore((s) => s.setZoom);
  const setBusyMessage = useEditorStore((s) => s.setBusyMessage);
  const setUploadProgress = useEditorStore((s) => s.setUploadProgress);
  const showToast = useEditorStore((s) => s.showToast);
  const clearToast = useEditorStore((s) => s.clearToast);

  const currentVersion = historyIndex >= 0 ? history[historyIndex] : undefined;
  const activeFileId = currentVersion?.file_id;

  const isMobile = useMediaQuery('(max-width:899px)');
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageScrollSignal, setPageScrollSignal] = useState<{ page: number; seq: number } | null>(
    null,
  );
  const [searchResults, setSearchResults] = useState<PageSearchResult[]>([]);

  // Cached fetch of current PDF bytes keyed by UUID
  const isEncrypted = Boolean(currentVersion?.is_encrypted);
  const { data: pdfBytes } = useQuery({
    queryKey: ['pdf-bytes', activeFileId],
    queryFn: () => fetchPdfBytes(activeFileId!),
    enabled: Boolean(activeFileId) && !isEncrypted,
  });

  // Fetch clickable text blocks when Text tab / Click-to-Edit is active
  const { data: textBlocks = [] } = useQuery({
    queryKey: ['text-blocks', activeFileId],
    queryFn: () => fetchTextBlocks(activeFileId!),
    enabled: Boolean(activeFileId) && !isEncrypted && (activeTab === 'text' || clickToEditActive),
  });

  // Load PDF.js document when bytes update
  useEffect(() => {
    if (!pdfBytes || isEncrypted) {
      setPdfDoc(null);
      return;
    }
    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;

    loadPdfDocument(pdfBytes)
      .then((doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
      })
      .catch(() => {
        if (!cancelled) {
          showToast('Could not render PDF document.', 'error');
        }
      });

    return () => {
      cancelled = true;
      if (loadedDoc) {
        loadedDoc.destroy();
      }
    };
  }, [pdfBytes, showToast]);

  // Debounced multi-page text search
  useEffect(() => {
    if (!pdfDoc || !searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const results: PageSearchResult[] = [];
      for (let p = 1; p <= pdfDoc.numPages; p += 1) {
        if (cancelled) return;
        const page = await pdfDoc.getPage(p);
        const matches = await extractPageSearchMatches(page, searchQuery, viewRotation);
        if (matches.length > 0) {
          results.push({ pageNumber: p, matches });
        }
      }
      if (!cancelled) {
        setSearchResults(results);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pdfDoc, searchQuery, viewRotation]);

  const totalSearchMatches = useMemo(
    () => searchResults.reduce((acc, r) => acc + r.matches.length, 0),
    [searchResults],
  );

  // Sync searchOpen -> View tab & focus search input
  useEffect(() => {
    if (!searchOpen) return;
    setActiveTab('view');
    if (isMobile) setMobileSheetOpen(true);
    const t = window.setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>('[data-testid="search-input"]');
      input?.focus();
    }, 120);
    return () => window.clearTimeout(t);
  }, [searchOpen, isMobile, setActiveTab, setMobileSheetOpen]);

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

  const handleEditOperation = useCallback(
    async (op: string, payload: Record<string, unknown>, label: string) => {
      if (!activeFileId) return;
      try {
        setBusyMessage(label);
        const nextVersion = await editPdf(op, { file_id: activeFileId, ...payload });
        pushVersion(nextVersion);
        showToast(label, 'success');
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Operation failed.';
        showToast(msg, 'error');
      } finally {
        setBusyMessage(null);
      }
    },
    [activeFileId, pushVersion, setBusyMessage, showToast],
  );

  const handleReorderPage = useCallback(
    async (fromPage: number, toPage: number) => {
      if (!currentVersion || fromPage === toPage) return;
      if (toPage < 1 || toPage > currentVersion.page_count) return;
      const order = Array.from({ length: currentVersion.page_count }, (_, i) => i + 1);
      const [moved] = order.splice(fromPage - 1, 1);
      order.splice(toPage - 1, 0, moved);
      await handleEditOperation(
        'reorder',
        { order },
        `Moved page ${fromPage} to position ${toPage}`,
      );
    },
    [currentVersion, handleEditOperation],
  );

  const handleUploadSecondaryAndRun = useCallback(
    async (
      file: File,
      mode: 'merge' | 'insert',
      options?: { atPage?: number; sourceRange?: string },
    ) => {
      if (!activeFileId) return;
      try {
        setBusyMessage(mode === 'merge' ? 'Merging PDF...' : 'Inserting pages...');
        const second = await uploadFile(file);
        if (mode === 'merge') {
          const nextVersion = await editPdf('merge', {
            file_id: activeFileId,
            other_file_ids: [second.file_id],
          });
          pushVersion(nextVersion);
          showToast(`Merged "${file.name}" (${nextVersion.page_count} total pages)`, 'success');
        } else {
          const sourcePages = options?.sourceRange
            ? parseOptionalPageList(options.sourceRange)
            : undefined;
          const nextVersion = await editPdf('insert', {
            file_id: activeFileId,
            source_file_id: second.file_id,
            at_page: options?.atPage ?? 0,
            ...(sourcePages ? { source_pages: sourcePages } : {}),
          });
          pushVersion(nextVersion);
          showToast(`Inserted pages from "${file.name}"`, 'success');
        }
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Operation failed.';
        showToast(msg, 'error');
      } finally {
        setBusyMessage(null);
      }
    },
    [activeFileId, pushVersion, setBusyMessage, showToast],
  );

  const handleJumpToPage = useCallback((page: number) => {
    setPageScrollSignal((prev) => ({ page, seq: (prev?.seq ?? 0) + 1 }));
    if (isMobile) setMobileThumbnailsOpen(false);
  }, [isMobile, setMobileThumbnailsOpen]);

  const handleDownload = useCallback(() => {
    if (!currentVersion) return;
    const link = document.createElement('a');
    link.href = getDownloadUrl(currentVersion.file_id, false);
    const base = (originalFileName || 'document').replace(/\.[^.]+$/, '');
    link.download = `${base}-edited.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }, [currentVersion, originalFileName]);

  // Global keyboard shortcuts (Ctrl+K, Ctrl+F, Ctrl+Z, Ctrl+Y, +/-)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!currentVersion) return;
      const mod = e.ctrlKey || e.metaKey;
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
        return;
      }
      if (mod && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey && !inInput) {
        e.preventDefault();
        undo();
        return;
      }
      if (((mod && e.key.toLowerCase() === 'y') || (mod && e.shiftKey && e.key.toLowerCase() === 'z')) && !inInput) {
        e.preventDefault();
        redo();
        return;
      }
      if (!inInput && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setZoom(zoom + 0.15);
      } else if (!inInput && e.key === '-') {
        e.preventDefault();
        setZoom(zoom - 0.15);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentVersion, setCommandPaletteOpen, setSearchOpen, undo, redo, setZoom, zoom]);

  return (
    <>
      {!currentVersion ? (
        <LandingUpload onSelectFile={handleUploadPrimary} />
      ) : (
        <Box
          data-testid="editor-workspace"
          sx={{
            height: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            bgcolor: 'background.default',
            overflow: 'hidden',
          }}
        >
          <TopBar onUploadNew={handleUploadPrimary} />

          <Box sx={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
            {/* Left thumbnails: permanent rail on desktop, Drawer on mobile */}
            {!isMobile ? (
              <Box
                component="nav"
                aria-label="Page thumbnails"
                sx={{
                  width: 190,
                  flexShrink: 0,
                  borderRight: 1,
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                }}
              >
                <ThumbnailRail
                  pdfDoc={pdfDoc}
                  pageCount={currentVersion.page_count}
                  onJumpToPage={handleJumpToPage}
                  onReorderPage={handleReorderPage}
                />
              </Box>
            ) : (
              <Drawer
                anchor="left"
                open={mobileThumbnailsOpen}
                onClose={() => setMobileThumbnailsOpen(false)}
                PaperProps={{ sx: { width: 210 } }}
              >
                <ThumbnailRail
                  pdfDoc={pdfDoc}
                  pageCount={currentVersion.page_count}
                  onJumpToPage={handleJumpToPage}
                  onReorderPage={handleReorderPage}
                />
              </Drawer>
            )}

            {/* Center PDF Canvas */}
            <PdfCanvas
              pdfDoc={pdfDoc}
              pages={currentVersion.pages}
              isEncrypted={isEncrypted}
              searchResults={searchResults}
              textBlocks={textBlocks}
              pageScrollSignal={pageScrollSignal}
              onSelectTextBlock={(blk) => {
                setSelectedTextBlock(blk);
                if (isMobile) setMobileSheetOpen(true);
              }}
            />

            {/* Right options panel (or bottom sheet on mobile) */}
            <RightPanel
              fileId={currentVersion.file_id}
              pageCount={currentVersion.page_count}
              sizeBytes={currentVersion.size_bytes}
              isScannedHint={currentVersion.is_scanned_hint}
              isEncrypted={isEncrypted}
              formsCount={currentVersion.forms_count ?? 0}
              optimizeStats={currentVersion.optimize_stats}
              searchResults={searchResults}
              totalSearchMatches={totalSearchMatches}
              textBlocks={textBlocks}
              onJumpToPage={handleJumpToPage}
              onEditOperation={handleEditOperation}
              onPushExternalVersion={(ver) => pushVersion(ver)}
              onOpenConvertedPdf={(ver, name) => loadInitialVersion(ver, name)}
              onUploadSecondaryAndRun={handleUploadSecondaryAndRun}
              onReorderPage={handleReorderPage}
            />
          </Box>

          <FooterNotice />

          <Suspense fallback={null}>
            <CommandPalette
              onAddBlankPage={() =>
                handleEditOperation(
                  'add_blank',
                  { index: currentVersion.page_count },
                  'Added blank page',
                )
              }
              onDownload={handleDownload}
            />
          </Suspense>
        </Box>
      )}

      <Suspense fallback={null}>
        <HelpDialog />
      </Suspense>

      <Snackbar
        key={toast?.id}
        open={Boolean(toast)}
        autoHideDuration={4000}
        onClose={clearToast}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{ top: { xs: 56, sm: 60 } }}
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
          duration: {
            shortest: 150,
            shorter: 175,
            short: 200,
          },
        },
      }),
    [themeMode],
  );

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider theme={theme}>
          <CssBaseline />
          <EditorWorkspace />
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
