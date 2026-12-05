import { Box, Typography } from '@mui/material';

export const MANDATORY_FOOTER_TEXT =
  'Do not use this tool to alter official documents such as marksheets, IDs, or tickets. Forgery is illegal.';

export function FooterNotice() {
  return (
    <Box
      component="footer"
      data-testid="mandatory-footer"
      sx={{
        px: 2,
        py: 0.75,
        borderTop: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
        textAlign: 'center',
        flexShrink: 0,
      }}
    >
      <Typography variant="caption" color="text.secondary">
        {MANDATORY_FOOTER_TEXT}
      </Typography>
    </Box>
  );
}
