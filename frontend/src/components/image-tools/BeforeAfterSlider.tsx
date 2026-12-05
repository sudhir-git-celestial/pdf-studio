import { useRef, useState } from 'react';
import { Box, IconButton, Paper, Stack, Tooltip, Typography } from '@mui/material';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import ZoomOutIcon from '@mui/icons-material/ZoomOut';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import CompareIcon from '@mui/icons-material/Compare';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string | null;
  beforeLabel?: string;
  afterLabel?: string;
}

export function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  beforeLabel = 'Original',
  afterLabel = 'Preview',
}: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [splitPct, setSplitPct] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panningRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const updateSplitFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setSplitPct(Math.max(0, Math.min(100, Number(pct.toFixed(1)))));
  };

  return (
    <Stack spacing={1} sx={{ width: '100%', height: '100%', alignItems: 'center' }}>
      <Paper
        elevation={1}
        sx={{
          px: 1.25,
          py: 0.25,
          borderRadius: 999,
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          border: 1,
          borderColor: 'divider',
        }}
      >
        <CompareIcon fontSize="small" color="primary" />
        <Typography variant="caption" fontWeight={600}>
          {beforeLabel} / {afterLabel} ({Math.round(splitPct)}%)
        </Typography>
        <Tooltip title="Zoom out">
          <IconButton
            size="small"
            aria-label="Zoom out comparison"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            sx={{ minWidth: 36, minHeight: 36 }}
          >
            <ZoomOutIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Typography variant="caption" sx={{ minWidth: 40, textAlign: 'center' }}>
          {Math.round(zoom * 100)}%
        </Typography>
        <Tooltip title="Zoom in">
          <IconButton
            size="small"
            aria-label="Zoom in comparison"
            onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
            sx={{ minWidth: 36, minHeight: 36 }}
          >
            <ZoomInIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Reset view">
          <IconButton
            size="small"
            aria-label="Reset comparison zoom and pan"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
              setSplitPct(50);
            }}
            sx={{ minWidth: 36, minHeight: 36 }}
          >
            <RestartAltIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Paper>

      <Box
        ref={containerRef}
        data-testid="before-after-slider"
        onPointerDown={(e) => {
          if (zoom > 1) {
            panningRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              origX: pan.x,
              origY: pan.y,
            };
            const onMove = (ev: PointerEvent) => {
              if (!panningRef.current) return;
              setPan({
                x: panningRef.current.origX + (ev.clientX - panningRef.current.startX),
                y: panningRef.current.origY + (ev.clientY - panningRef.current.startY),
              });
            };
            const onUp = () => {
              panningRef.current = null;
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          }
        }}
        sx={{
          position: 'relative',
          width: '100%',
          maxWidth: 760,
          flex: 1,
          minHeight: { xs: 240, sm: 360 },
          maxHeight: { xs: 360, sm: 540 },
          borderRadius: 2,
          overflow: 'hidden',
          border: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
          backgroundImage:
            'repeating-conic-gradient(rgba(148,163,184,0.12) 0% 25%, transparent 0% 50%)',
          backgroundSize: '20px 20px',
          cursor: zoom > 1 ? 'grab' : 'default',
          userSelect: 'none',
          touchAction: 'none',
        }}
      >
        {/* Before Layer */}
        <Box
          component="img"
          src={beforeUrl}
          alt={beforeLabel}
          draggable={false}
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: 'transform 150ms ease',
            pointerEvents: 'none',
          }}
        />

        {/* After Layer clipped smoothly */}
        {afterUrl && (
          <Box
            component="img"
            src={afterUrl}
            alt={afterLabel}
            draggable={false}
            sx={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              clipPath: `inset(0 0 0 ${splitPct}%)`,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
              transition: 'transform 150ms ease',
              pointerEvents: 'none',
            }}
          />
        )}

        {/* Badges */}
        <Box
          sx={{
            position: 'absolute',
            top: 8,
            left: 8,
            px: 1,
            py: 0.25,
            borderRadius: 1,
            bgcolor: 'rgba(15, 23, 42, 0.72)',
            color: '#fff',
            fontSize: '0.72rem',
            fontWeight: 600,
            pointerEvents: 'none',
          }}
        >
          {beforeLabel}
        </Box>
        {afterUrl && (
          <Box
            sx={{
              position: 'absolute',
              top: 8,
              right: 8,
              px: 1,
              py: 0.25,
              borderRadius: 1,
              bgcolor: 'rgba(29, 78, 216, 0.85)',
              color: '#fff',
              fontSize: '0.72rem',
              fontWeight: 600,
              pointerEvents: 'none',
            }}
          >
            {afterLabel}
          </Box>
        )}

        {/* Split handle */}
        {afterUrl && (
          <Box
            role="slider"
            tabIndex={0}
            aria-label="Before and after split slider"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(splitPct)}
            data-testid="before-after-handle"
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') setSplitPct((p) => Math.max(0, p - 4));
              if (e.key === 'ArrowRight') setSplitPct((p) => Math.min(100, p + 4));
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              updateSplitFromClientX(e.clientX);
              const onMove = (ev: PointerEvent) => updateSplitFromClientX(ev.clientX);
              const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
              };
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
            }}
            sx={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${splitPct}%`,
              transform: 'translateX(-50%)',
              width: 32,
              cursor: 'ew-resize',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              touchAction: 'none',
            }}
          >
            <Box sx={{ position: 'absolute', top: 0, bottom: 0, width: 2, bgcolor: '#fff', boxShadow: 2 }} />
            <Box
              sx={{
                position: 'relative',
                width: 28,
                height: 28,
                borderRadius: '50%',
                bgcolor: 'primary.main',
                color: '#fff',
                border: '2px solid #fff',
                boxShadow: 3,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.7rem',
                fontWeight: 700,
              }}
            >
              ↔
            </Box>
          </Box>
        )}
      </Box>
    </Stack>
  );
}
