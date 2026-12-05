import { Tab, Tabs, useMediaQuery, useTheme } from '@mui/material';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import PhotoSizeSelectLargeOutlinedIcon from '@mui/icons-material/PhotoSizeSelectLargeOutlined';
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import { useEditorStore } from '../store/useEditorStore';
import type { WorkspaceMode } from '../types';

export function AppModeTabs() {
  const theme = useTheme();
  const isCompact = useMediaQuery(theme.breakpoints.down('sm'));
  const workspaceMode = useEditorStore((s) => s.workspaceMode);
  const setWorkspaceMode = useEditorStore((s) => s.setWorkspaceMode);

  return (
    <Tabs
      value={workspaceMode}
      onChange={(_, val: WorkspaceMode) => setWorkspaceMode(val)}
      variant="scrollable"
      scrollButtons="auto"
      aria-label="Workspace mode navigation"
      data-testid="app-mode-tabs"
      sx={{
        minHeight: 44,
        maxWidth: '100%',
        '& .MuiTab-root': {
          minHeight: 44,
          minWidth: 44,
          px: { xs: 1, sm: 1.5 },
          py: 0.5,
          textTransform: 'none',
          fontWeight: 600,
          fontSize: { xs: '0.78rem', sm: '0.85rem' },
        },
      }}
    >
      <Tab
        value="pdf"
        label={isCompact ? 'PDF' : 'PDF Editor'}
        icon={<PictureAsPdfOutlinedIcon fontSize="small" />}
        iconPosition="start"
        data-testid="mode-tab-pdf"
      />
      <Tab
        value="image"
        label={isCompact ? 'Studio' : 'Image Editor'}
        icon={<ImageOutlinedIcon fontSize="small" />}
        iconPosition="start"
        data-testid="mode-tab-image"
      />
      <Tab
        value="image-tools"
        label={isCompact ? 'Tools' : 'Image Tools'}
        icon={<PhotoSizeSelectLargeOutlinedIcon fontSize="small" />}
        iconPosition="start"
        data-testid="mode-tab-image-tools"
      />
      <Tab
        value="photo-studio"
        label={isCompact ? 'Photo' : 'Photo Studio'}
        icon={<AutoFixHighOutlinedIcon fontSize="small" />}
        iconPosition="start"
        data-testid="mode-tab-photo-studio"
      />
    </Tabs>
  );
}
