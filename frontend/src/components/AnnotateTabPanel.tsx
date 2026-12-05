import { useEffect, useRef, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Chip,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Slider,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import DrawOutlinedIcon from '@mui/icons-material/DrawOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import WaterDropOutlinedIcon from '@mui/icons-material/WaterDropOutlined';
import { ApiError, fetchAnnotations, uploadAsset, uploadRawAsset } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type { AnnotationItem } from '../types';

const ANNOT_TOOLS = [
  { id: 'highlight', label: 'Highlight' },
  { id: 'underline', label: 'Underline' },
  { id: 'squiggly', label: 'Squiggly' },
  { id: 'strikeout', label: 'Strikeout' },
  { id: 'sticky_note', label: 'Sticky Note' },
  { id: 'freetext', label: 'FreeText' },
  { id: 'stamp', label: 'Stamp' },
  { id: 'caret', label: 'Caret' },
  { id: 'line', label: 'Line' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'circle', label: 'Circle' },
  { id: 'polygon', label: 'Polygon' },
  { id: 'polyline', label: 'Polyline' },
  { id: 'ink', label: 'Freehand Ink' },
  { id: 'file_attachment', label: 'File Attachment' },
] as const;

const STAMP_NAMES = [
  'Approved',
  'Draft',
  'Confidential',
  'Final',
  'NotApproved',
  'TopSecret',
  'ForComment',
];

interface AnnotateTabPanelProps {
  fileId: string;
  selectedPage: number;
  onEditOperation: (op: string, payload: Record<string, unknown>, label: string) => Promise<void>;
}

export function AnnotateTabPanel({
  fileId,
  selectedPage,
  onEditOperation,
}: AnnotateTabPanelProps) {
  const attachInputRef = useRef<HTMLInputElement>(null);
  const wmImageInputRef = useRef<HTMLInputElement>(null);

  const [annotType, setAnnotType] = useState<string>('highlight');
  const [color, setColor] = useState<string>('#f59e0b');
  const [opacity, setOpacity] = useState<number>(0.85);
  const [content, setContent] = useState<string>('');
  const [searchText, setSearchText] = useState<string>('');
  const [stampName, setStampName] = useState<string>('Approved');
  const [box, setBox] = useState({ x: 0.15, y: 0.22, width: 0.35, height: 0.08 });
  const [attachmentAssetId, setAttachmentAssetId] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string>('');

  const [annotations, setAnnotations] = useState<AnnotationItem[]>([]);
  const [editingAnnot, setEditingAnnot] = useState<AnnotationItem | null>(null);
  const [editContent, setEditContent] = useState<string>('');
  const [editColor, setEditColor] = useState<string>('#f59e0b');
  const [editOpacity, setEditOpacity] = useState<number>(0.85);

  // Watermark states
  const [wmText, setWmText] = useState<string>('CONFIDENTIAL');
  const [wmAngle, setWmAngle] = useState<number>(45);
  const [wmOpacity, setWmOpacity] = useState<number>(0.25);
  const [wmColor, setWmColor] = useState<string>('#64748b');

  const inkDrawMode = useEditorStore((s) => s.inkDrawMode);
  const inkStrokes = useEditorStore((s) => s.inkStrokes);
  const busyMessage = useEditorStore((s) => s.busyMessage);
  const setInkDrawMode = useEditorStore((s) => s.setInkDrawMode);
  const clearInkStrokes = useEditorStore((s) => s.clearInkStrokes);
  const setBusyMessage = useEditorStore((s) => s.setBusyMessage);
  const showToast = useEditorStore((s) => s.showToast);

  useEffect(() => {
    let cancelled = false;
    fetchAnnotations(fileId)
      .then((list) => {
        if (!cancelled) setAnnotations(list);
      })
      .catch(() => {
        if (!cancelled) setAnnotations([]);
      });
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  const isMarkup = ['highlight', 'underline', 'squiggly', 'strikeout'].includes(annotType);

  const handleApplyAnnotation = async () => {
    const payload: Record<string, unknown> = {
      page: selectedPage,
      annot_type: annotType,
      color,
      opacity,
      content,
      box,
    };
    if (isMarkup && searchText.trim()) {
      payload.search_text = searchText.trim();
    }
    if (annotType === 'stamp') {
      payload.stamp_name = stampName;
    }
    if (annotType === 'ink' && inkStrokes.length > 0) {
      payload.strokes = inkStrokes;
    }
    if (annotType === 'file_attachment') {
      if (!attachmentAssetId) {
        showToast('Please choose a file to attach first.', 'warning');
        return;
      }
      payload.asset_id = attachmentAssetId;
    }
    await onEditOperation('add_annotation', payload, `Added ${annotType} annotation`);
    clearInkStrokes();
    setInkDrawMode(false);
  };

  const handleUploadAttachment = async (file: File) => {
    try {
      setBusyMessage('Uploading attachment...');
      const res = await uploadRawAsset(file);
      setAttachmentAssetId(res.asset_id);
      setAttachmentName(res.original_name);
      showToast(`Attachment ready: ${res.original_name}`, 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Attachment upload failed.', 'error');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImageWatermark = async (file: File) => {
    try {
      setBusyMessage('Uploading watermark image...');
      const asset = await uploadAsset(file);
      await onEditOperation(
        'watermark_image',
        { asset_id: asset.asset_id, opacity: wmOpacity, scale: 0.45 },
        'Applied image watermark',
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Watermark upload failed.', 'error');
    } finally {
      setBusyMessage(null);
    }
  };

  return (
    <Stack spacing={1} data-testid="annotate-tab-content">
      {/* 1. Add Annotation */}
      <Accordion defaultExpanded disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <DrawOutlinedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              Add Annotation
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.25}>
            <FormControl size="small" fullWidth>
              <InputLabel>Annotation Type</InputLabel>
              <Select
                label="Annotation Type"
                value={annotType}
                onChange={(e) => {
                  const next = e.target.value;
                  setAnnotType(next);
                  if (next !== 'ink') setInkDrawMode(false);
                }}
                data-testid="annot-type-select"
              >
                {ANNOT_TOOLS.map((tool) => (
                  <MenuItem key={tool.id} value={tool.id}>
                    {tool.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Stack direction="row" spacing={1} alignItems="center">
              <TextField
                size="small"
                type="color"
                label="Color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                inputProps={{ 'data-testid': 'annot-color-input' }}
                sx={{ width: 80 }}
              />
              <Box sx={{ flex: 1, px: 1 }}>
                <Typography variant="caption" color="text.secondary">
                  Opacity: {Math.round(opacity * 100)}%
                </Typography>
                <Slider
                  size="small"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={(_, v) => setOpacity(v as number)}
                />
              </Box>
            </Stack>

            {isMarkup && (
              <TextField
                size="small"
                label="Target text on page (optional)"
                placeholder="Highlight matching text or use box"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                inputProps={{ 'data-testid': 'annot-search-text-input' }}
              />
            )}

            {annotType === 'stamp' && (
              <FormControl size="small" fullWidth>
                <InputLabel>Stamp</InputLabel>
                <Select
                  label="Stamp"
                  value={stampName}
                  onChange={(e) => setStampName(e.target.value)}
                  data-testid="annot-stamp-select"
                >
                  {STAMP_NAMES.map((name) => (
                    <MenuItem key={name} value={name}>
                      {name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}

            {annotType === 'ink' && (
              <Stack direction="row" spacing={1}>
                <Button
                  size="small"
                  variant={inkDrawMode ? 'contained' : 'outlined'}
                  onClick={() => setInkDrawMode(!inkDrawMode)}
                  data-testid="toggle-ink-draw-btn"
                  fullWidth
                >
                  {inkDrawMode ? `Drawing (${inkStrokes.length} strokes)` : 'Draw on Canvas'}
                </Button>
                {inkStrokes.length > 0 && (
                  <Button size="small" variant="outlined" onClick={clearInkStrokes}>
                    Clear
                  </Button>
                )}
              </Stack>
            )}

            {annotType === 'file_attachment' && (
              <>
                <input
                  ref={attachInputRef}
                  type="file"
                  hidden
                  data-testid="annot-attachment-input"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadAttachment(f);
                    e.target.value = '';
                  }}
                />
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<AttachFileIcon />}
                  onClick={() => attachInputRef.current?.click()}
                  data-testid="choose-attachment-btn"
                >
                  {attachmentName ? `Attached: ${attachmentName}` : 'Choose Attachment File'}
                </Button>
              </>
            )}

            <TextField
              size="small"
              label="Note / Text / Label"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              inputProps={{ 'data-testid': 'annot-content-input' }}
            />

            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                type="number"
                label="X %"
                value={Math.round(box.x * 100)}
                onChange={(e) =>
                  setBox({ ...box, x: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)) })
                }
              />
              <TextField
                size="small"
                type="number"
                label="Y %"
                value={Math.round(box.y * 100)}
                onChange={(e) =>
                  setBox({ ...box, y: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)) })
                }
              />
            </Stack>

            <Button
              size="small"
              variant="contained"
              disabled={Boolean(busyMessage)}
              data-testid="add-annot-submit-btn"
              onClick={handleApplyAnnotation}
            >
              Add Annotation to Page {selectedPage}
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* 2. Existing Annotations (List / Edit / Delete) */}
      <Accordion defaultExpanded disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="subtitle2" fontWeight={700}>
            Existing Annotations ({annotations.length})
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          {annotations.length === 0 ? (
            <Typography variant="caption" color="text.secondary" data-testid="no-annotations-label">
              No annotations in this document yet.
            </Typography>
          ) : (
            <Stack spacing={1} data-testid="annotations-list">
              {annotations.map((ann) => (
                <Paper
                  key={`${ann.page}-${ann.xref}`}
                  variant="outlined"
                  data-testid={`annotation-item-${ann.xref}`}
                  sx={{ p: 1, display: 'flex', alignItems: 'center', gap: 1 }}
                >
                  <Box
                    sx={{
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      bgcolor: ann.color,
                      opacity: ann.opacity,
                      flexShrink: 0,
                    }}
                  />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <Chip size="small" label={`P${ann.page}`} sx={{ height: 18, fontSize: '0.68rem' }} />
                      <Typography variant="caption" fontWeight={600} noWrap>
                        {ann.type}
                      </Typography>
                    </Stack>
                    {ann.content && (
                      <Typography variant="caption" color="text.secondary" noWrap display="block">
                        {ann.content}
                      </Typography>
                    )}
                  </Box>
                  <Tooltip title="Edit annotation">
                    <IconButton
                      size="small"
                      aria-label={`Edit annotation ${ann.xref}`}
                      data-testid={`edit-annot-btn-${ann.xref}`}
                      onClick={() => {
                        setEditingAnnot(ann);
                        setEditContent(ann.content);
                        setEditColor(ann.color);
                        setEditOpacity(ann.opacity);
                      }}
                    >
                      <EditOutlinedIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Delete annotation">
                    <IconButton
                      size="small"
                      color="error"
                      aria-label={`Delete annotation ${ann.xref}`}
                      data-testid={`delete-annot-btn-${ann.xref}`}
                      onClick={() =>
                        onEditOperation(
                          'delete_annotation',
                          { page: ann.page, xref: ann.xref },
                          `Deleted ${ann.type} annotation`,
                        )
                      }
                    >
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Paper>
              ))}
            </Stack>
          )}

          {editingAnnot && (
            <Paper variant="outlined" sx={{ p: 1.25, mt: 1.25 }} data-testid="edit-annotation-form">
              <Typography variant="caption" fontWeight={700} display="block" sx={{ mb: 1 }}>
                Editing {editingAnnot.type} (Page {editingAnnot.page})
              </Typography>
              <Stack spacing={1}>
                <TextField
                  size="small"
                  label="Content"
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  inputProps={{ 'data-testid': 'edit-annot-content-input' }}
                />
                <Stack direction="row" spacing={1} alignItems="center">
                  <TextField
                    size="small"
                    type="color"
                    label="Color"
                    value={editColor}
                    onChange={(e) => setEditColor(e.target.value)}
                    sx={{ width: 80 }}
                  />
                  <Slider
                    size="small"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={editOpacity}
                    onChange={(_, v) => setEditOpacity(v as number)}
                  />
                </Stack>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="outlined" onClick={() => setEditingAnnot(null)} fullWidth>
                    Cancel
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    data-testid="save-edit-annot-btn"
                    onClick={async () => {
                      await onEditOperation(
                        'update_annotation',
                        {
                          page: editingAnnot.page,
                          xref: editingAnnot.xref,
                          content: editContent,
                          color: editColor,
                          opacity: editOpacity,
                        },
                        'Updated annotation',
                      );
                      setEditingAnnot(null);
                    }}
                    fullWidth
                  >
                    Save
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          )}
        </AccordionDetails>
      </Accordion>

      {/* 3. Watermarks (Text & Image) */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <WaterDropOutlinedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              Watermarks (Text &amp; Image)
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.25}>
            <TextField
              size="small"
              label="Watermark text"
              value={wmText}
              onChange={(e) => setWmText(e.target.value)}
              inputProps={{ 'data-testid': 'watermark-text-input' }}
            />
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                type="number"
                label="Angle"
                value={wmAngle}
                onChange={(e) => setWmAngle(Number(e.target.value) || 0)}
              />
              <TextField
                size="small"
                type="color"
                label="Color"
                value={wmColor}
                onChange={(e) => setWmColor(e.target.value)}
                sx={{ width: 85 }}
              />
            </Stack>
            <Box sx={{ px: 1 }}>
              <Typography variant="caption" color="text.secondary">
                Opacity: {Math.round(wmOpacity * 100)}%
              </Typography>
              <Slider
                size="small"
                min={0.05}
                max={0.9}
                step={0.05}
                value={wmOpacity}
                onChange={(_, v) => setWmOpacity(v as number)}
              />
            </Box>
            <Button
              size="small"
              variant="contained"
              disabled={!wmText.trim() || Boolean(busyMessage)}
              data-testid="apply-text-watermark-btn"
              onClick={() =>
                onEditOperation(
                  'watermark_text',
                  { text: wmText, angle: wmAngle, color: wmColor, opacity: wmOpacity },
                  'Applied text watermark',
                )
              }
            >
              Apply Text Watermark
            </Button>

            <input
              ref={wmImageInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp"
              hidden
              data-testid="watermark-image-input"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImageWatermark(f);
                e.target.value = '';
              }}
            />
            <Button
              size="small"
              variant="outlined"
              disabled={Boolean(busyMessage)}
              data-testid="apply-image-watermark-btn"
              onClick={() => wmImageInputRef.current?.click()}
            >
              Apply Image Watermark
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>
    </Stack>
  );
}
