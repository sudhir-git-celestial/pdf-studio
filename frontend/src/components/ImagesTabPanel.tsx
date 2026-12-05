import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  Divider,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import FolderZipOutlinedIcon from '@mui/icons-material/FolderZipOutlined';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import {
  ApiError,
  fetchImages,
  getExportPagesImagesUrl,
  getExtractAllImagesUrl,
  getImagePreviewUrl,
  uploadAsset,
} from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type { PdfImageItem } from '../types';

interface ImagesTabPanelProps {
  fileId: string;
  selectedPage: number;
  onEditOperation: (op: string, payload: Record<string, unknown>, label: string) => Promise<void>;
}

export function ImagesTabPanel({
  fileId,
  selectedPage,
  onEditOperation,
}: ImagesTabPanelProps) {
  const insertInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const [images, setImages] = useState<PdfImageItem[]>([]);
  const [replaceTarget, setReplaceTarget] = useState<{ page: number; xref: number } | null>(null);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpg'>('png');
  const [exportDpi, setExportDpi] = useState<number>(150);
  const [exportGrayscale, setExportGrayscale] = useState<boolean>(false);
  const [exportPagesRange, setExportPagesRange] = useState<string>('');

  const imageDraft = useEditorStore((s) => s.imageDraft);
  const busyMessage = useEditorStore((s) => s.busyMessage);
  const setImageDraft = useEditorStore((s) => s.setImageDraft);
  const setBusyMessage = useEditorStore((s) => s.setBusyMessage);
  const showToast = useEditorStore((s) => s.showToast);

  useEffect(() => {
    let cancelled = false;
    fetchImages(fileId)
      .then((list) => {
        if (!cancelled) setImages(list);
      })
      .catch(() => {
        if (!cancelled) setImages([]);
      });
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  const handleChooseInsertImage = async (file: File) => {
    try {
      setBusyMessage('Uploading image...');
      const asset = await uploadAsset(file);
      const previewUrl = URL.createObjectURL(file);
      setImageDraft({
        assetId: asset.asset_id,
        previewUrl,
        page: selectedPage,
        box: { x: 0.2, y: 0.2, width: 0.4, height: 0.25 },
      });
      showToast('Drag or resize image on canvas, then click Apply Insert', 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Image upload failed.', 'error');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleReplaceImageFile = async (file: File) => {
    if (!replaceTarget) return;
    try {
      setBusyMessage('Replacing image...');
      const asset = await uploadAsset(file);
      await onEditOperation(
        'replace_image',
        {
          page: replaceTarget.page,
          xref: replaceTarget.xref,
          asset_id: asset.asset_id,
        },
        `Replaced image on page ${replaceTarget.page}`,
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Image replace failed.', 'error');
    } finally {
      setReplaceTarget(null);
      setBusyMessage(null);
    }
  };

  const handleExtractAll = async () => {
    try {
      const res = await fetch(getExtractAllImagesUrl(fileId));
      if (!res.ok) {
        const text = await res.text();
        try {
          const parsed = JSON.parse(text) as { error?: { message?: string } };
          showToast(parsed.error?.message || 'No images found.', 'info');
        } catch {
          showToast('Could not extract images.', 'error');
        }
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `images-${fileId.slice(0, 8)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Downloaded extracted images ZIP', 'success');
    } catch {
      showToast('Failed to extract images.', 'error');
    }
  };

  return (
    <Stack spacing={2} data-testid="images-tab-content">
      {/* 1. Insert Image (Drag & Resize) */}
      <Box>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Insert Image (Drag &amp; Resize)
        </Typography>
        <input
          ref={insertInputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.bmp,.gif,.tif,.tiff"
          hidden
          data-testid="insert-image-file-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleChooseInsertImage(f);
            e.target.value = '';
          }}
        />
        <Button
          size="small"
          variant="outlined"
          fullWidth
          startIcon={<AddPhotoAlternateOutlinedIcon />}
          disabled={Boolean(busyMessage)}
          data-testid="choose-insert-image-btn"
          onClick={() => insertInputRef.current?.click()}
        >
          Choose Image to Place
        </Button>

        {imageDraft && (
          <Paper variant="outlined" sx={{ p: 1.5, mt: 1.5 }} data-testid="image-draft-controls">
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
              Draft on Page {imageDraft.page} — drag/resize on canvas or adjust %:
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
              <TextField
                size="small"
                type="number"
                label="X %"
                value={Math.round(imageDraft.box.x * 100)}
                onChange={(e) =>
                  setImageDraft({
                    ...imageDraft,
                    box: {
                      ...imageDraft.box,
                      x: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)),
                    },
                  })
                }
              />
              <TextField
                size="small"
                type="number"
                label="Y %"
                value={Math.round(imageDraft.box.y * 100)}
                onChange={(e) =>
                  setImageDraft({
                    ...imageDraft,
                    box: {
                      ...imageDraft.box,
                      y: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)),
                    },
                  })
                }
              />
            </Stack>
            <Stack direction="row" spacing={1} sx={{ mb: 1.25 }}>
              <TextField
                size="small"
                type="number"
                label="W %"
                value={Math.round(imageDraft.box.width * 100)}
                onChange={(e) =>
                  setImageDraft({
                    ...imageDraft,
                    box: {
                      ...imageDraft.box,
                      width: Math.min(1, Math.max(0.05, Number(e.target.value) / 100)),
                    },
                  })
                }
              />
              <TextField
                size="small"
                type="number"
                label="H %"
                value={Math.round(imageDraft.box.height * 100)}
                onChange={(e) =>
                  setImageDraft({
                    ...imageDraft,
                    box: {
                      ...imageDraft.box,
                      height: Math.min(1, Math.max(0.05, Number(e.target.value) / 100)),
                    },
                  })
                }
              />
            </Stack>
            <Stack direction="row" spacing={1}>
              <Button
                size="small"
                variant="outlined"
                onClick={() => {
                  URL.revokeObjectURL(imageDraft.previewUrl);
                  setImageDraft(null);
                }}
                fullWidth
              >
                Cancel
              </Button>
              <Button
                size="small"
                variant="contained"
                disabled={Boolean(busyMessage)}
                data-testid="apply-insert-image-btn"
                onClick={async () => {
                  await onEditOperation(
                    'insert_image',
                    {
                      page: imageDraft.page,
                      asset_id: imageDraft.assetId,
                      box: imageDraft.box,
                    },
                    `Inserted image on page ${imageDraft.page}`,
                  );
                }}
                fullWidth
              >
                Apply Insert
              </Button>
            </Stack>
          </Paper>
        )}
      </Box>

      <Divider />

      {/* 2. Embedded Images (Replace / Delete / Extract All) */}
      <Box>
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
          <Typography variant="subtitle2" fontWeight={700}>
            Embedded Images ({images.length})
          </Typography>
          <Button
            size="small"
            startIcon={<FolderZipOutlinedIcon />}
            data-testid="extract-all-images-btn"
            onClick={handleExtractAll}
          >
            Extract All
          </Button>
        </Stack>

        <input
          ref={replaceInputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.bmp,.gif,.tif,.tiff"
          hidden
          data-testid="replace-image-file-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleReplaceImageFile(f);
            e.target.value = '';
          }}
        />

        {images.length === 0 ? (
          <Typography variant="caption" color="text.secondary" data-testid="no-embedded-images">
            No embedded images found in this PDF.
          </Typography>
        ) : (
          <Stack spacing={1} data-testid="embedded-images-list">
            {images.map((img) => (
              <Paper
                key={`${img.page}-${img.xref}-${img.index}`}
                variant="outlined"
                data-testid={`embedded-image-${img.xref}`}
                sx={{ p: 1, display: 'flex', alignItems: 'center', gap: 1 }}
              >
                <Box
                  component="img"
                  src={getImagePreviewUrl(fileId, img.xref)}
                  alt={`Embedded image ${img.xref}`}
                  sx={{
                    width: 44,
                    height: 44,
                    objectFit: 'cover',
                    borderRadius: 1,
                    bgcolor: 'action.hover',
                    flexShrink: 0,
                  }}
                />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    <Chip size="small" label={`P${img.page}`} sx={{ height: 18, fontSize: '0.68rem' }} />
                    <Typography variant="caption" noWrap>
                      {img.width}×{img.height}
                    </Typography>
                  </Stack>
                </Box>
                <Tooltip title="Replace image">
                  <IconButton
                    size="small"
                    aria-label={`Replace image ${img.xref}`}
                    data-testid={`replace-image-btn-${img.xref}`}
                    onClick={() => {
                      setReplaceTarget({ page: img.page, xref: img.xref });
                      replaceInputRef.current?.click();
                    }}
                  >
                    <SwapHorizIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
                <Tooltip title="Delete image">
                  <IconButton
                    size="small"
                    color="error"
                    aria-label={`Delete image ${img.xref}`}
                    data-testid={`delete-image-btn-${img.xref}`}
                    onClick={() =>
                      onEditOperation(
                        'delete_image',
                        { page: img.page, xref: img.xref },
                        `Deleted image on page ${img.page}`,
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
      </Box>

      <Divider />

      {/* 3. Export Pages to PNG / JPG */}
      <Box>
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          Export Pages to PNG / JPG
        </Typography>
        <Stack spacing={1.25}>
          <Stack direction="row" spacing={1}>
            <FormControl size="small" fullWidth>
              <InputLabel>Format</InputLabel>
              <Select
                label="Format"
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as 'png' | 'jpg')}
                data-testid="export-img-format-select"
              >
                <MenuItem value="png">PNG</MenuItem>
                <MenuItem value="jpg">JPG</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small" fullWidth>
              <InputLabel>DPI</InputLabel>
              <Select
                label="DPI"
                value={exportDpi}
                onChange={(e) => setExportDpi(Number(e.target.value))}
                data-testid="export-img-dpi-select"
              >
                <MenuItem value={72}>72 DPI</MenuItem>
                <MenuItem value={150}>150 DPI</MenuItem>
                <MenuItem value={300}>300 DPI</MenuItem>
              </Select>
            </FormControl>
          </Stack>

          <TextField
            size="small"
            label="Pages (blank = all)"
            placeholder="e.g. 1 or 1-2"
            value={exportPagesRange}
            onChange={(e) => setExportPagesRange(e.target.value)}
            inputProps={{ 'data-testid': 'export-img-pages-input' }}
          />

          <FormControlLabel
            control={
              <Switch
                checked={exportGrayscale}
                onChange={(e) => setExportGrayscale(e.target.checked)}
                inputProps={{ 'aria-label': 'Grayscale export' }}
                data-testid="export-img-grayscale-switch"
              />
            }
            label={<Typography variant="body2">Grayscale</Typography>}
          />

          <Button
            size="small"
            variant="contained"
            startIcon={<ImageOutlinedIcon />}
            component="a"
            href={getExportPagesImagesUrl(fileId, {
              format: exportFormat,
              dpi: exportDpi,
              grayscale: exportGrayscale,
              pages: exportPagesRange,
            })}
            download
            data-testid="export-pages-img-btn"
          >
            Export Pages
          </Button>
        </Stack>
      </Box>
    </Stack>
  );
}
