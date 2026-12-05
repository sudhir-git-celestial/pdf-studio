import { memo, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Box,
  Chip,
  IconButton,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import { useEditorStore } from '../store/useEditorStore';

interface ThumbnailItemProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  pageCount: number;
  selected: boolean;
  isActive: boolean;
  viewRotation: number;
  onSelect: (pageNumber: number, multi: boolean) => void;
  onJump: (pageNumber: number) => void;
  onMove: (fromPage: number, toPage: number) => void;
}

const ThumbnailItem = memo(function ThumbnailItem({
  pdfDoc,
  pageNumber,
  pageCount,
  selected,
  isActive,
  viewRotation,
  onSelect,
  onJump,
  onMove,
}: ThumbnailItemProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderThumb() {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const totalRotation = (page.rotate + viewRotation) % 360;
        const baseViewport = page.getViewport({ scale: 1, rotation: totalRotation });
        const targetWidth = 124;
        const scale = targetWidth / baseViewport.width;
        const viewport = page.getViewport({ scale, rotation: totalRotation });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);

        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
        if (!cancelled) setRendered(true);
      } catch {
        // Ignore cancelled render errors
      }
    }

    renderThumb();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // Ignore cancel errors
      }
    };
  }, [pdfDoc, pageNumber, visible, viewRotation]);

  return (
    <Box
      ref={containerRef}
      draggable
      data-testid={`thumbnail-page-${pageNumber}`}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', String(pageNumber));
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const fromPage = Number(e.dataTransfer.getData('text/plain'));
        if (fromPage && fromPage !== pageNumber) {
          onMove(fromPage, pageNumber);
        }
      }}
      onClick={(e) => {
        onSelect(pageNumber, e.metaKey || e.ctrlKey || e.shiftKey);
        onJump(pageNumber);
      }}
      sx={{
        p: 1,
        borderRadius: 2,
        cursor: 'pointer',
        border: 2,
        borderColor: dragOver
          ? 'secondary.main'
          : isActive
            ? 'primary.main'
            : selected
              ? 'primary.light'
              : 'transparent',
        bgcolor: isActive ? 'action.selected' : 'background.default',
        transition: 'border-color 160ms ease, background-color 160ms ease',
        '&:hover': {
          bgcolor: 'action.hover',
        },
      }}
    >
      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          justifyContent: 'center',
          minHeight: 120,
          bgcolor: 'background.paper',
          borderRadius: 1,
          overflow: 'hidden',
          boxShadow: 1,
        }}
      >
        {!rendered && (
          <Skeleton
            variant="rectangular"
            width={124}
            height={160}
            sx={{ position: 'absolute', inset: 0 }}
          />
        )}
        <canvas
          ref={canvasRef}
          style={{
            display: 'block',
            maxWidth: '100%',
            height: 'auto',
            opacity: rendered ? 1 : 0,
            transition: 'opacity 160ms ease',
          }}
        />
      </Box>

      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{ mt: 0.5 }}
      >
        <Stack direction="row" alignItems="center" spacing={0.25}>
          <DragIndicatorIcon fontSize="inherit" sx={{ color: 'text.disabled', fontSize: 14 }} />
          <Chip
            label={`${pageNumber}`}
            size="small"
            color={isActive ? 'primary' : 'default'}
            sx={{ height: 20, fontSize: '0.72rem' }}
          />
        </Stack>

        <Stack direction="row" spacing={0}>
          <Tooltip title="Move page up">
            <span>
              <IconButton
                size="small"
                aria-label={`Move page ${pageNumber} up`}
                data-testid={`move-up-${pageNumber}`}
                disabled={pageNumber === 1}
                onClick={(e) => {
                  e.stopPropagation();
                  onMove(pageNumber, pageNumber - 1);
                }}
              >
                <ArrowUpwardIcon sx={{ fontSize: 14 }} />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Move page down">
            <span>
              <IconButton
                size="small"
                aria-label={`Move page ${pageNumber} down`}
                data-testid={`move-down-${pageNumber}`}
                disabled={pageNumber === pageCount}
                onClick={(e) => {
                  e.stopPropagation();
                  onMove(pageNumber, pageNumber + 1);
                }}
              >
                <ArrowDownwardIcon sx={{ fontSize: 14 }} />
              </IconButton>
            </span>
          </Tooltip>
        </Stack>
      </Stack>
    </Box>
  );
});

interface ThumbnailRailProps {
  pdfDoc: PDFDocumentProxy | null;
  pageCount: number;
  onJumpToPage: (pageNumber: number) => void;
  onReorderPage: (fromPage: number, toPage: number) => void;
}

export function ThumbnailRail({
  pdfDoc,
  pageCount,
  onJumpToPage,
  onReorderPage,
}: ThumbnailRailProps) {
  const selectedPage = useEditorStore((s) => s.selectedPage);
  const selectedPages = useEditorStore((s) => s.selectedPages);
  const viewRotation = useEditorStore((s) => s.viewRotation);
  const setSelectedPage = useEditorStore((s) => s.setSelectedPage);
  const togglePageSelection = useEditorStore((s) => s.togglePageSelection);

  return (
    <Box
      aria-label="Page thumbnails"
      data-testid="thumbnail-rail"
      sx={{
        height: '100%',
        overflowY: 'auto',
        p: 1.25,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
      }}
    >
      <Typography variant="overline" color="text.secondary" sx={{ px: 0.5, lineHeight: 1.4 }}>
        Pages ({pageCount})
      </Typography>
      {!pdfDoc
        ? Array.from({ length: pageCount }, (_, i) => (
            <Skeleton key={i} variant="rounded" height={175} />
          ))
        : Array.from({ length: pageCount }, (_, i) => i + 1).map((pageNum) => (
            <ThumbnailItem
              key={`${pdfDoc.fingerprints[0]}-${pageNum}`}
              pdfDoc={pdfDoc}
              pageNumber={pageNum}
              pageCount={pageCount}
              selected={selectedPages.includes(pageNum)}
              isActive={selectedPage === pageNum}
              viewRotation={viewRotation}
              onSelect={(p, multi) => (multi ? togglePageSelection(p) : setSelectedPage(p))}
              onJump={onJumpToPage}
              onMove={onReorderPage}
            />
          ))}
    </Box>
  );
}
