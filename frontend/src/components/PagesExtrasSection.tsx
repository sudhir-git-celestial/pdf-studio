import { useEffect, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Button,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { fetchPageLabels } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';

interface PagesExtrasSectionProps {
  fileId: string;
  onEditOperation: (op: string, payload: Record<string, unknown>, label: string) => Promise<void>;
}

export function PagesExtrasSection({ fileId, onEditOperation }: PagesExtrasSectionProps) {
  const busyMessage = useEditorStore((s) => s.busyMessage);

  // Page numbers
  const [numPosition, setNumPosition] = useState('bottom-center');
  const [numFormat, setNumFormat] = useState('Page {n} of {total}');
  const [numStart, setNumStart] = useState(1);

  // Headers / Footers
  const [headerCenter, setHeaderCenter] = useState('');
  const [footerLeft, setFooterLeft] = useState('');
  const [footerRight, setFooterRight] = useState('');

  // Bates stamp
  const [batesPrefix, setBatesPrefix] = useState('DOC-');
  const [batesStart, setBatesStart] = useState(1);
  const [batesDigits, setBatesDigits] = useState(6);

  // Page labels
  const [labelStartPage, setLabelStartPage] = useState(1);
  const [labelStyle, setLabelStyle] = useState('r');
  const [labelPrefix, setLabelPrefix] = useState('');
  const [labelCount, setLabelCount] = useState(0);

  // N-up
  const [nupPreset, setNupPreset] = useState('2x1');
  const [nupLandscape, setNupLandscape] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetchPageLabels(fileId)
      .then((list) => {
        if (!cancelled) setLabelCount(list.length);
      })
      .catch(() => {
        if (!cancelled) setLabelCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  const handleApplyNup = () => {
    const [colsStr, rowsStr] = nupPreset.split('x');
    onEditOperation(
      'nup',
      { cols: Number(colsStr), rows: Number(rowsStr), landscape: nupLandscape },
      `Applied ${nupPreset} N-up layout`,
    );
  };

  return (
    <Stack spacing={1} data-testid="pages-extras-section">
      {/* Page Numbers */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="subtitle2" fontWeight={700}>
            Page Numbers
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1}>
            <FormControl size="small" fullWidth>
              <InputLabel>Position</InputLabel>
              <Select
                label="Position"
                value={numPosition}
                onChange={(e) => setNumPosition(e.target.value)}
              >
                <MenuItem value="bottom-center">Bottom Center</MenuItem>
                <MenuItem value="bottom-right">Bottom Right</MenuItem>
                <MenuItem value="bottom-left">Bottom Left</MenuItem>
                <MenuItem value="top-center">Top Center</MenuItem>
                <MenuItem value="top-right">Top Right</MenuItem>
              </Select>
            </FormControl>
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                label="Format"
                value={numFormat}
                onChange={(e) => setNumFormat(e.target.value)}
                inputProps={{ 'data-testid': 'page-numbers-format-input' }}
                fullWidth
              />
              <TextField
                size="small"
                type="number"
                label="Start"
                value={numStart}
                onChange={(e) => setNumStart(Number(e.target.value) || 1)}
                sx={{ width: 90 }}
              />
            </Stack>
            <Button
              size="small"
              variant="outlined"
              disabled={Boolean(busyMessage)}
              data-testid="apply-page-numbers-btn"
              onClick={() =>
                onEditOperation(
                  'page_numbers',
                  { position: numPosition, format: numFormat, start_number: numStart },
                  'Added page numbers',
                )
              }
            >
              Add Page Numbers
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* Headers & Footers */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="subtitle2" fontWeight={700}>
            Headers &amp; Footers
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1}>
            <TextField
              size="small"
              label="Header Center"
              value={headerCenter}
              onChange={(e) => setHeaderCenter(e.target.value)}
              inputProps={{ 'data-testid': 'header-center-input' }}
            />
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                label="Footer Left"
                value={footerLeft}
                onChange={(e) => setFooterLeft(e.target.value)}
                inputProps={{ 'data-testid': 'footer-left-input' }}
              />
              <TextField
                size="small"
                label="Footer Right"
                value={footerRight}
                onChange={(e) => setFooterRight(e.target.value)}
                inputProps={{ 'data-testid': 'footer-right-input' }}
              />
            </Stack>
            <Button
              size="small"
              variant="outlined"
              disabled={
                Boolean(busyMessage) ||
                (!headerCenter.trim() && !footerLeft.trim() && !footerRight.trim())
              }
              data-testid="apply-header-footer-btn"
              onClick={() =>
                onEditOperation(
                  'header_footer',
                  {
                    header_center: headerCenter,
                    footer_left: footerLeft,
                    footer_right: footerRight,
                  },
                  'Added headers/footers',
                )
              }
            >
              Apply Header / Footer
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* Bates Stamp */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="subtitle2" fontWeight={700}>
            Bates Stamp
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1}>
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                label="Prefix"
                value={batesPrefix}
                onChange={(e) => setBatesPrefix(e.target.value)}
                inputProps={{ 'data-testid': 'bates-prefix-input' }}
              />
              <TextField
                size="small"
                type="number"
                label="Start #"
                value={batesStart}
                onChange={(e) => setBatesStart(Number(e.target.value) || 1)}
              />
              <TextField
                size="small"
                type="number"
                label="Digits"
                value={batesDigits}
                onChange={(e) => setBatesDigits(Number(e.target.value) || 6)}
              />
            </Stack>
            <Button
              size="small"
              variant="outlined"
              disabled={Boolean(busyMessage)}
              data-testid="apply-bates-btn"
              onClick={() =>
                onEditOperation(
                  'bates_stamp',
                  { prefix: batesPrefix, start_number: batesStart, digits: batesDigits },
                  'Applied Bates stamp',
                )
              }
            >
              Apply Bates Stamp
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* Page Labels */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="subtitle2" fontWeight={700}>
            Page Labels ({labelCount})
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1}>
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                type="number"
                label="Start Page"
                value={labelStartPage}
                onChange={(e) => setLabelStartPage(Math.max(1, Number(e.target.value) || 1))}
                sx={{ width: 95 }}
              />
              <FormControl size="small" fullWidth>
                <InputLabel>Style</InputLabel>
                <Select
                  label="Style"
                  value={labelStyle}
                  onChange={(e) => setLabelStyle(e.target.value)}
                >
                  <MenuItem value="D">1, 2, 3 (Arabic)</MenuItem>
                  <MenuItem value="r">i, ii, iii (Roman)</MenuItem>
                  <MenuItem value="R">I, II, III (Roman Upper)</MenuItem>
                  <MenuItem value="a">a, b, c (Alpha)</MenuItem>
                  <MenuItem value="A">A, B, C (Alpha Upper)</MenuItem>
                </Select>
              </FormControl>
            </Stack>
            <TextField
              size="small"
              label="Prefix (optional)"
              value={labelPrefix}
              onChange={(e) => setLabelPrefix(e.target.value)}
              inputProps={{ 'data-testid': 'page-label-prefix-input' }}
            />
            <Button
              size="small"
              variant="outlined"
              disabled={Boolean(busyMessage)}
              data-testid="apply-page-labels-btn"
              onClick={() =>
                onEditOperation(
                  'page_labels',
                  {
                    labels: [
                      {
                        start_page: labelStartPage,
                        style: labelStyle,
                        prefix: labelPrefix,
                        first_num: 1,
                      },
                    ],
                  },
                  'Updated page labels',
                )
              }
            >
              Set Page Labels
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* N-up Layout */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="subtitle2" fontWeight={700}>
            N-up Layout
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1}>
            <FormControl size="small" fullWidth>
              <InputLabel>Grid</InputLabel>
              <Select
                label="Grid"
                value={nupPreset}
                onChange={(e) => setNupPreset(e.target.value)}
                data-testid="nup-preset-select"
              >
                <MenuItem value="2x1">2-up (2×1)</MenuItem>
                <MenuItem value="2x2">4-up (2×2)</MenuItem>
                <MenuItem value="3x2">6-up (3×2)</MenuItem>
              </Select>
            </FormControl>
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={nupLandscape}
                  onChange={(e) => setNupLandscape(e.target.checked)}
                />
              }
              label={<Typography variant="caption">Landscape sheets</Typography>}
            />
            <Button
              size="small"
              variant="outlined"
              disabled={Boolean(busyMessage)}
              data-testid="apply-nup-btn"
              onClick={handleApplyNup}
            >
              Apply N-up Layout
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>
    </Stack>
  );
}
