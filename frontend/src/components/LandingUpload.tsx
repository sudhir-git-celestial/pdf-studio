import { useRef, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import HelpOutlineOutlinedIcon from '@mui/icons-material/HelpOutlineOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import PhotoSizeSelectLargeOutlinedIcon from '@mui/icons-material/PhotoSizeSelectLargeOutlined';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import { AppModeTabs } from './AppModeTabs';
import { useEditorStore } from '../store/useEditorStore';
import { FooterNotice } from './FooterNotice';

const ACCEPTED_EXTENSIONS =
  '.pdf,.xps,.epub,.cbz,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.gif';

interface LandingUploadProps {
  onSelectFile: (file: File) => void;
}

export function LandingUpload({ onSelectFile }: LandingUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const themeMode = useEditorStore((s) => s.themeMode);
  const toggleTheme = useEditorStore((s) => s.toggleTheme);
  const setHelpOpen = useEditorStore((s) => s.setHelpOpen);
  const setWorkspaceMode = useEditorStore((s) => s.setWorkspaceMode);
  const uploadProgress = useEditorStore((s) => s.uploadProgress);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onSelectFile(files[0]);
  };

  return (
    <Box
      data-testid="landing-upload"
      sx={{
        minHeight: '100dvh',
        maxWidth: '100vw',
        overflowX: 'clip',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
      }}
    >
      <Box
        component="header"
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1,
          px: { xs: 1.5, sm: 4 },
          py: 1.5,
        }}
      >
        <Stack direction="row" spacing={1.25} alignItems="center">
          <DescriptionOutlinedIcon color="primary" fontSize="large" />
          <Box>
            <Typography variant="h6" fontWeight={700} lineHeight={1.1}>
              PDF Studio
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Resumes, forms, invoices &amp; notes
            </Typography>
          </Box>
        </Stack>

        <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap">
          <AppModeTabs />
          <Tooltip title="Feature Guide & Help">
            <IconButton
              aria-label="Help and Feature Guide"
              data-testid="landing-help-btn"
              onClick={() => setHelpOpen(true)}
              sx={{ minWidth: 44, minHeight: 44 }}
            >
              <HelpOutlineOutlinedIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title={themeMode === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}>
            <IconButton
              aria-label="Toggle theme"
              data-testid="landing-theme-toggle"
              onClick={toggleTheme}
              sx={{ minWidth: 44, minHeight: 44 }}
            >
              {themeMode === 'light' ? <DarkModeOutlinedIcon /> : <LightModeOutlinedIcon />}
            </IconButton>
          </Tooltip>
        </Stack>
      </Box>

      <Box
        component="main"
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2.5,
          p: { xs: 2, sm: 4 },
        }}
      >
        <Paper
          elevation={dragging ? 6 : 2}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          sx={{
            width: '100%',
            maxWidth: 640,
            p: { xs: 3, sm: 4.5 },
            textAlign: 'center',
            border: 2,
            borderStyle: 'dashed',
            borderColor: dragging ? 'primary.main' : 'divider',
            borderRadius: 3,
            transition: 'border-color 180ms ease, box-shadow 180ms ease, transform 180ms ease',
            transform: dragging ? 'scale(1.01)' : 'scale(1)',
          }}
        >
          <CloudUploadOutlinedIcon
            color="primary"
            sx={{ fontSize: 56, mb: 1.5 }}
          />
          <Typography variant="h5" component="h1" fontWeight={700} gutterBottom>
            Open a document to begin
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Drag and drop a file here, or choose one from your device. Max size 15 MB.
            Files are automatically deleted after 30 minutes.
          </Typography>

          <input
            ref={inputRef}
            data-testid="landing-file-input"
            type="file"
            accept={ACCEPTED_EXTENSIONS}
            hidden
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <Button
            variant="contained"
            size="large"
            startIcon={<CloudUploadOutlinedIcon />}
            disabled={uploadProgress !== null}
            onClick={() => inputRef.current?.click()}
            data-testid="landing-upload-button"
            sx={{ px: 4, py: 1.25, borderRadius: 2 }}
          >
            {uploadProgress !== null ? 'Uploading...' : 'Choose File'}
          </Button>

          {uploadProgress !== null && (
            <Box sx={{ mt: 3 }}>
              <LinearProgress
                variant={uploadProgress < 100 ? 'determinate' : 'indeterminate'}
                value={uploadProgress}
                data-testid="upload-progress"
              />
              <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
                {uploadProgress < 100 ? `Uploading ${uploadProgress}%` : 'Validating & preparing PDF...'}
              </Typography>
            </Box>
          )}

          <Stack
            direction="row"
            spacing={0.75}
            useFlexGap
            flexWrap="wrap"
            justifyContent="center"
            sx={{ mt: 3 }}
          >
            {['PDF', 'XPS', 'EPUB', 'CBZ', 'PNG / JPG / WEBP'].map((fmt) => (
              <Chip key={fmt} label={fmt} size="small" variant="outlined" />
            ))}
          </Stack>
        </Paper>

        {/* Photo Studio, Image Tools & Image Studio Cards */}
        <Box
          sx={{
            width: '100%',
            maxWidth: 760,
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1fr 1fr 1fr' },
            gap: 2,
          }}
        >
          <Paper
            variant="outlined"
            data-testid="landing-photo-studio-card"
            sx={{
              p: 2.25,
              borderRadius: 2.5,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 1.5,
              transition: 'border-color 160ms ease, box-shadow 160ms ease',
              '&:hover': { borderColor: 'primary.main', boxShadow: 2 },
            }}
          >
            <Stack direction="row" spacing={1.25} alignItems="flex-start">
              <AutoFixHighOutlinedIcon color="primary" sx={{ mt: 0.25 }} />
              <Box sx={{ textAlign: 'left' }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  Photo Studio
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Offline local AI upscale (2×/4×), denoise, background remove/blur &amp; Magic Eraser object removal.
                </Typography>
              </Box>
            </Stack>
            <Button
              variant="outlined"
              fullWidth
              startIcon={<AutoFixHighOutlinedIcon />}
              data-testid="landing-open-photo-studio-btn"
              onClick={() => setWorkspaceMode('photo-studio')}
              sx={{ minHeight: 44, justifyContent: 'center' }}
            >
              Open Photo Studio
            </Button>
          </Paper>

          <Paper
            variant="outlined"
            data-testid="landing-image-tools-card"
            sx={{
              p: 2.25,
              borderRadius: 2.5,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 1.5,
              transition: 'border-color 160ms ease, box-shadow 160ms ease',
              '&:hover': { borderColor: 'primary.main', boxShadow: 2 },
            }}
          >
            <Stack direction="row" spacing={1.25} alignItems="flex-start">
              <PhotoSizeSelectLargeOutlinedIcon color="primary" sx={{ mt: 0.25 }} />
              <Box sx={{ textAlign: 'left' }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  Image Tools
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Compress images to any exact KB/MB target size, crop &amp; resize with presets, convert formats, and process locally.
                </Typography>
              </Box>
            </Stack>
            <Button
              variant="outlined"
              fullWidth
              startIcon={<PhotoSizeSelectLargeOutlinedIcon />}
              data-testid="landing-open-image-tools-btn"
              onClick={() => setWorkspaceMode('image-tools')}
              sx={{ minHeight: 44, justifyContent: 'center' }}
            >
              Open Image Tools
            </Button>
          </Paper>

          <Paper
            variant="outlined"
            data-testid="landing-image-studio-card"
            sx={{
              p: 2.25,
              borderRadius: 2.5,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 1.5,
              transition: 'border-color 160ms ease, box-shadow 160ms ease',
              '&:hover': { borderColor: 'primary.main', boxShadow: 2 },
            }}
          >
            <Stack direction="row" spacing={1.25} alignItems="flex-start">
              <ImageOutlinedIcon color="primary" sx={{ mt: 0.25 }} />
              <Box sx={{ textAlign: 'left' }}>
                <Typography variant="subtitle1" fontWeight={700}>
                  Image Studio
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Canvas editor for OCR text replacement, shapes, layers, and filters.
                </Typography>
              </Box>
            </Stack>
            <Button
              variant="text"
              fullWidth
              startIcon={<ImageOutlinedIcon />}
              data-testid="landing-open-image-studio-btn"
              onClick={() => setWorkspaceMode('image')}
              sx={{ minHeight: 44 }}
            >
              Open Image Studio
            </Button>
          </Paper>
        </Box>
      </Box>

      <FooterNotice />
    </Box>
  );
}
