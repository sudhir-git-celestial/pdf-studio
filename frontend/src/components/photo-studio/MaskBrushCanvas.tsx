import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import { Stage, Layer, Image as KonvaImage, Line, Rect } from 'react-konva';
import { Box, Typography } from '@mui/material';
import type { PhotoDistractionSuggestion } from '../../types';

export interface MaskStroke {
  points: number[];
  size: number;
  kind: 'add' | 'erase';
}

export interface MaskBrushCanvasHandle {
  exportMaskDataUrl: (kindFilter?: 'add' | 'erase') => string | null;
  clearStrokes: () => void;
  undoStroke: () => void;
  stampRectStroke: (box: { x: number; y: number; width: number; height: number }, kind?: 'add' | 'erase') => void;
  strokeCount: () => number;
}

interface MaskBrushCanvasProps {
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  brushMode: 'add' | 'erase' | 'none';
  brushSize: number;
  suggestions?: PhotoDistractionSuggestion[];
  onStrokesChange?: (count: number) => void;
}

export const MaskBrushCanvas = forwardRef<MaskBrushCanvasHandle, MaskBrushCanvasProps>(
  function MaskBrushCanvas(
    { imageUrl, imageWidth, imageHeight, brushMode, brushSize, suggestions = [], onStrokesChange },
    ref,
  ) {
    const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
    const [strokes, setStrokes] = useState<MaskStroke[]>([]);
    const isDrawingRef = useRef(false);

    useEffect(() => {
      const el = new window.Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => setImgEl(el);
      el.src = imageUrl;
    }, [imageUrl]);

    const maxW = 540;
    const maxH = 440;
    const fitScale = Math.min(maxW / Math.max(1, imageWidth), maxH / Math.max(1, imageHeight), 1);
    const stageW = Math.max(180, Math.round(imageWidth * fitScale));
    const stageH = Math.max(140, Math.round(imageHeight * fitScale));

    useEffect(() => {
      onStrokesChange?.(strokes.length);
    }, [strokes.length, onStrokesChange]);

    useImperativeHandle(
      ref,
      () => ({
        strokeCount: () => strokes.length,
        clearStrokes: () => setStrokes([]),
        undoStroke: () => setStrokes((prev) => prev.slice(0, -1)),
        stampRectStroke: (box, kind = 'erase') => {
          const x0 = box.x * stageW;
          const y0 = box.y * stageH;
          const x1 = (box.x + box.width) * stageW;
          const y1 = (box.y + box.height) * stageH;
          const strokeSz = Math.max(10, Math.min(48, Math.max(x1 - x0, y1 - y0)));
          setStrokes((prev) => [
            ...prev,
            {
              points: [x0, y0, x1, y1, x0, y1, x1, y0],
              size: strokeSz,
              kind,
            },
          ]);
        },
        exportMaskDataUrl: (kindFilter) => {
          const matching = kindFilter ? strokes.filter((s) => s.kind === kindFilter) : strokes;
          if (matching.length === 0) return null;
          const off = document.createElement('canvas');
          // Render mask cleanly up to <= 1280px longest side for fast transmission while matching aspect
          const exportScale = Math.min(1, 1280 / Math.max(1, imageWidth, imageHeight));
          const ew = Math.max(32, Math.round(imageWidth * exportScale));
          const eh = Math.max(32, Math.round(imageHeight * exportScale));
          off.width = ew;
          off.height = eh;
          const ctx = off.getContext('2d');
          if (!ctx) return null;
          ctx.clearRect(0, 0, ew, eh);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = '#ffffff';
          const sx = ew / stageW;
          const sy = eh / stageH;
          for (const st of matching) {
            if (st.points.length < 2) continue;
            ctx.lineWidth = Math.max(4, st.size * ((sx + sy) / 2));
            ctx.beginPath();
            ctx.moveTo(st.points[0] * sx, st.points[1] * sy);
            for (let i = 2; i < st.points.length; i += 2) {
              ctx.lineTo(st.points[i] * sx, st.points[i + 1] * sy);
            }
            ctx.stroke();
          }
          return off.toDataURL('image/png');
        },
      }),
      [imageHeight, imageWidth, stageH, stageW, strokes],
    );

    const handlePointerDown = (e: { target: { getStage: () => { getPointerPosition: () => { x: number; y: number } | null } | null } }) => {
      if (brushMode === 'none') return;
      const stage = e.target.getStage();
      const pos = stage?.getPointerPosition();
      if (!pos) return;
      isDrawingRef.current = true;
      setStrokes((prev) => [...prev, { points: [pos.x, pos.y, pos.x + 0.5, pos.y + 0.5], size: brushSize, kind: brushMode }]);
    };

    const handlePointerMove = (e: { target: { getStage: () => { getPointerPosition: () => { x: number; y: number } | null } | null } }) => {
      if (!isDrawingRef.current || brushMode === 'none') return;
      const stage = e.target.getStage();
      const pos = stage?.getPointerPosition();
      if (!pos) return;
      setStrokes((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        const nextLast: MaskStroke = { ...last, points: [...last.points, pos.x, pos.y] };
        return [...prev.slice(0, -1), nextLast];
      });
    };

    const handlePointerUp = () => {
      isDrawingRef.current = false;
    };

    return (
      <Box
        data-testid="mask-brush-canvas-wrap"
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 1,
          p: 1,
          borderRadius: 2,
          border: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
        }}
      >
        <Typography variant="caption" color="text.secondary">
          {brushMode === 'none'
            ? 'Mask canvas preview'
            : brushMode === 'add'
              ? 'Paint green strokes to KEEP areas in foreground'
              : 'Paint red strokes to ERASE / REMOVE object or background'}
        </Typography>
        <Stage
          width={stageW}
          height={stageH}
          onMouseDown={handlePointerDown}
          onMouseMove={handlePointerMove}
          onMouseUp={handlePointerUp}
          onTouchStart={handlePointerDown}
          onTouchMove={handlePointerMove}
          onTouchEnd={handlePointerUp}
          style={{
            cursor: brushMode === 'none' ? 'default' : 'crosshair',
            touchAction: 'none',
            borderRadius: 6,
            overflow: 'hidden',
          }}
        >
          <Layer>
            {imgEl && <KonvaImage image={imgEl} width={stageW} height={stageH} />}
            {suggestions.map((sg) => (
              <Rect
                key={sg.id}
                x={sg.x * stageW}
                y={sg.y * stageH}
                width={sg.width * stageW}
                height={sg.height * stageH}
                stroke="#f59e0b"
                strokeWidth={2}
                dash={[4, 3]}
                fill="rgba(245, 158, 11, 0.18)"
              />
            ))}
            {strokes.map((st, idx) => (
              <Line
                key={idx}
                points={st.points}
                stroke={st.kind === 'add' ? 'rgba(34, 197, 94, 0.58)' : 'rgba(239, 68, 68, 0.62)'}
                strokeWidth={st.size}
                tension={0.35}
                lineCap="round"
                lineJoin="round"
              />
            ))}
          </Layer>
        </Stage>
      </Box>
    );
  },
);
