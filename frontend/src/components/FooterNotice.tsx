import { Box, Link, Stack, Typography } from '@mui/material';
import { useEditorStore } from '../store/useEditorStore';

export const MANDATORY_FOOTER_TEXT =
  'Do not use this tool to alter official documents such as marksheets, IDs, or tickets. Forgery is illegal.';

export function FooterNotice() {
  const setHelpOpen = useEditorStore((s) => s.setHelpOpen);

  return (
    <Box
      component="footer"
      data-testid="mandatory-footer"
      sx={{
        px: 2,
        py: 0.75,
        pb: 'calc(6px + env(safe-area-inset-bottom))',
        borderTop: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
        textAlign: 'center',
        flexShrink: 0,
      }}
    >
      <Stack
        direction="row"
        spacing={1.5}
        justifyContent="center"
        alignItems="center"
        flexWrap="wrap"
      >
        <Typography variant="caption" color="text.secondary">
          {MANDATORY_FOOTER_TEXT}
        </Typography>
        <Link
          component="button"
          type="button"
          variant="caption"
          underline="hover"
          data-testid="footer-privacy-link"
          onClick={() => setHelpOpen(true, 'privacy')}
        >
          Privacy, Terms &amp; Report Abuse
        </Link>
        <Typography variant="caption" color="text.secondary" data-testid="footer-agpl-note">
          AGPL-3.0 Open Source •{' '}
          <Link
            href="https://github.com/sudhirkumar/pdf-editor"
            target="_blank"
            rel="noopener noreferrer"
            underline="hover"
          >
            Source Code
          </Link>
        </Typography>
      </Stack>
    </Box>
  );
}
