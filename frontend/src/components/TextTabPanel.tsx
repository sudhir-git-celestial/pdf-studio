import { useEffect, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Chip,
  FormControl,
  FormControlLabel,
  InputLabel,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FindReplaceIcon from '@mui/icons-material/FindReplace';
import TouchAppOutlinedIcon from '@mui/icons-material/TouchAppOutlined';
import TextFieldsIcon from '@mui/icons-material/TextFields';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined';
import {
  ApiError,
  extractText,
  fetchTables,
  getTablesExportUrl,
} from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type { PdfTableItem, TextBlockItem, TextExtractFormat } from '../types';

interface TextTabPanelProps {
  fileId: string;
  selectedPage: number;
  textBlocks: TextBlockItem[];
  onEditOperation: (op: string, payload: Record<string, unknown>, label: string) => Promise<void>;
}

export function TextTabPanel({
  fileId,
  selectedPage,
  textBlocks,
  onEditOperation,
}: TextTabPanelProps) {
  // Search & Replace state
  const [searchText, setSearchText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [currentPageOnly, setCurrentPageOnly] = useState(false);

  // Add Textbox state
  const [boxText, setBoxText] = useState('');
  const [boxFont, setBoxFont] = useState('noto-sans');
  const [boxSize, setBoxSize] = useState(14);
  const [boxColor, setBoxColor] = useState('#111827');
  const [boxAlign, setBoxAlign] = useState('left');

  // Block editor state
  const [blockText, setBlockText] = useState('');
  const [blockFont, setBlockFont] = useState('noto-sans');
  const [blockSize, setBlockSize] = useState(12);
  const [blockColor, setBlockColor] = useState('#111827');
  const [blockAlign, setBlockAlign] = useState('left');

  // Extract text state
  const [extractFormat, setExtractFormat] = useState<TextExtractFormat>('plain');
  const [extractedOutput, setExtractedOutput] = useState('');
  const [extractBusy, setExtractBusy] = useState(false);

  // Tables state
  const [tables, setTables] = useState<PdfTableItem[] | null>(null);
  const [tablesBusy, setTablesBusy] = useState(false);

  const clickToEditActive = useEditorStore((s) => s.clickToEditActive);
  const selectedTextBlock = useEditorStore((s) => s.selectedTextBlock);
  const textboxPlacementMode = useEditorStore((s) => s.textboxPlacementMode);
  const textboxBox = useEditorStore((s) => s.textboxBox);
  const busyMessage = useEditorStore((s) => s.busyMessage);

  const setClickToEditActive = useEditorStore((s) => s.setClickToEditActive);
  const setSelectedTextBlock = useEditorStore((s) => s.setSelectedTextBlock);
  const setTextboxPlacementMode = useEditorStore((s) => s.setTextboxPlacementMode);
  const setTextboxBox = useEditorStore((s) => s.setTextboxBox);
  const showToast = useEditorStore((s) => s.showToast);

  useEffect(() => {
    if (selectedTextBlock) {
      setBlockText(selectedTextBlock.text);
      setBlockFont(
        selectedTextBlock.font.toLowerCase().includes('devanagari')
          ? 'noto-sans-devanagari'
          : 'noto-sans',
      );
      setBlockSize(Math.max(8, Math.round(selectedTextBlock.size)));
      setBlockColor(selectedTextBlock.color || '#111827');
    }
  }, [selectedTextBlock]);

  useEffect(() => {
    setExtractedOutput('');
    setTables(null);
  }, [fileId]);

  const pageBlocks = textBlocks.filter((b) => b.page === selectedPage);

  const handleExtract = async () => {
    try {
      setExtractBusy(true);
      const data = await extractText(fileId, extractFormat);
      const textStr =
        typeof data === 'string' ? data : JSON.stringify(data, null, 2);
      setExtractedOutput(textStr);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Text extraction failed.', 'error');
    } finally {
      setExtractBusy(false);
    }
  };

  const handleDownloadExtracted = () => {
    if (!extractedOutput) return;
    const extMap: Record<TextExtractFormat, string> = {
      plain: 'txt',
      html: 'html',
      blocks: 'json',
      words: 'json',
      json: 'json',
    };
    const blob = new Blob([extractedOutput], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `extracted.${extMap[extractFormat]}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDetectTables = async () => {
    try {
      setTablesBusy(true);
      const found = await fetchTables(fileId);
      setTables(found);
      if (found.length === 0) {
        showToast('No tables detected in this document.', 'info');
      } else {
        showToast(`Detected ${found.length} table(s).`, 'success');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Table detection failed.', 'error');
    } finally {
      setTablesBusy(false);
    }
  };

  return (
    <Stack spacing={1} data-testid="text-tab-content">
      {/* 1. Search & Replace */}
      <Accordion defaultExpanded disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <FindReplaceIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              Search &amp; Replace
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.25}>
            <TextField
              size="small"
              label="Find text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              inputProps={{ 'data-testid': 'replace-search-input' }}
            />
            <TextField
              size="small"
              label="Replace with"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              inputProps={{ 'data-testid': 'replace-with-input' }}
            />
            <Stack direction="row" justifyContent="space-between">
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={caseSensitive}
                    onChange={(e) => setCaseSensitive(e.target.checked)}
                  />
                }
                label={<Typography variant="caption">Match case</Typography>}
              />
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={currentPageOnly}
                    onChange={(e) => setCurrentPageOnly(e.target.checked)}
                  />
                }
                label={<Typography variant="caption">Page {selectedPage} only</Typography>}
              />
            </Stack>
            <Button
              size="small"
              variant="contained"
              disabled={!searchText || Boolean(busyMessage)}
              data-testid="replace-submit-btn"
              onClick={() =>
                onEditOperation(
                  'search_replace',
                  {
                    search_text: searchText,
                    replace_text: replaceText,
                    case_sensitive: caseSensitive,
                    ...(currentPageOnly ? { pages: [selectedPage] } : {}),
                  },
                  `Replaced "${searchText}"`,
                )
              }
            >
              Replace All
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* 2. Click-to-Edit Existing Block */}
      <Accordion defaultExpanded disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <TouchAppOutlinedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              Click-to-Edit Block
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.25}>
            <Button
              size="small"
              variant={clickToEditActive ? 'contained' : 'outlined'}
              startIcon={<TouchAppOutlinedIcon />}
              data-testid="toggle-click-to-edit-btn"
              onClick={() => setClickToEditActive(!clickToEditActive)}
            >
              {clickToEditActive ? 'Click-to-Edit Active (Click Page Text)' : 'Enable Click-to-Edit'}
            </Button>

            {clickToEditActive && pageBlocks.length > 0 && !selectedTextBlock && (
              <Paper variant="outlined" sx={{ maxHeight: 150, overflowY: 'auto' }}>
                <List dense disablePadding data-testid="text-blocks-list">
                  {pageBlocks.map((blk) => (
                    <ListItemButton
                      key={blk.block_id}
                      data-testid={`panel-block-${blk.block_id}`}
                      onClick={() => setSelectedTextBlock(blk)}
                    >
                      <ListItemText
                        primary={blk.text}
                        primaryTypographyProps={{ noWrap: true, fontSize: '0.8rem' }}
                        secondary={`${blk.size}pt`}
                      />
                    </ListItemButton>
                  ))}
                </List>
              </Paper>
            )}

            {selectedTextBlock && (
              <Stack spacing={1} data-testid="block-editor-form">
                <Chip
                  size="small"
                  label={`Editing block on Page ${selectedTextBlock.page}`}
                  onDelete={() => setSelectedTextBlock(null)}
                />
                <TextField
                  size="small"
                  multiline
                  minRows={2}
                  label="Block text"
                  value={blockText}
                  onChange={(e) => setBlockText(e.target.value)}
                  inputProps={{ 'data-testid': 'block-edit-textarea' }}
                />
                <Stack direction="row" spacing={1}>
                  <TextField
                    size="small"
                    type="number"
                    label="Size"
                    value={blockSize}
                    onChange={(e) => setBlockSize(Number(e.target.value) || 12)}
                    sx={{ width: 85 }}
                  />
                  <TextField
                    size="small"
                    type="color"
                    label="Color"
                    value={blockColor}
                    onChange={(e) => setBlockColor(e.target.value)}
                    sx={{ width: 75 }}
                  />
                  <FormControl size="small" fullWidth>
                    <InputLabel>Align</InputLabel>
                    <Select
                      label="Align"
                      value={blockAlign}
                      onChange={(e) => setBlockAlign(e.target.value)}
                    >
                      <MenuItem value="left">Left</MenuItem>
                      <MenuItem value="center">Center</MenuItem>
                      <MenuItem value="right">Right</MenuItem>
                    </Select>
                  </FormControl>
                </Stack>
                <Button
                  size="small"
                  variant="contained"
                  disabled={Boolean(busyMessage)}
                  data-testid="save-text-block-btn"
                  onClick={() =>
                    onEditOperation(
                      'edit_text_block',
                      {
                        page: selectedTextBlock.page,
                        box: selectedTextBlock.bbox,
                        new_text: blockText,
                        font: blockFont,
                        size: blockSize,
                        color: blockColor,
                        align: blockAlign,
                      },
                      'Updated text block',
                    )
                  }
                >
                  Save Block
                </Button>
              </Stack>
            )}
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* 3. Add Textbox */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <TextFieldsIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              Add Textbox (English / Hindi)
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.25}>
            <TextField
              size="small"
              multiline
              minRows={2}
              label="Text (supports हिन्दी / English)"
              value={boxText}
              onChange={(e) => setBoxText(e.target.value)}
              inputProps={{ 'data-testid': 'add-textbox-input' }}
            />
            <FormControl size="small" fullWidth>
              <InputLabel>Font</InputLabel>
              <Select
                label="Font"
                value={boxFont}
                onChange={(e) => setBoxFont(e.target.value)}
                data-testid="textbox-font-select"
              >
                <MenuItem value="noto-sans">Noto Sans (Default)</MenuItem>
                <MenuItem value="noto-sans-devanagari">Noto Sans Devanagari (Hindi)</MenuItem>
                <MenuItem value="helv">Helvetica</MenuItem>
                <MenuItem value="times">Times</MenuItem>
                <MenuItem value="cour">Courier</MenuItem>
              </Select>
            </FormControl>

            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                type="number"
                label="Size"
                value={boxSize}
                onChange={(e) => setBoxSize(Number(e.target.value) || 14)}
                inputProps={{ min: 6, max: 72, 'data-testid': 'textbox-size-input' }}
                sx={{ width: 80 }}
              />
              <TextField
                size="small"
                type="color"
                label="Color"
                value={boxColor}
                onChange={(e) => setBoxColor(e.target.value)}
                inputProps={{ 'data-testid': 'textbox-color-input' }}
                sx={{ width: 75 }}
              />
              <FormControl size="small" fullWidth>
                <InputLabel>Align</InputLabel>
                <Select
                  label="Align"
                  value={boxAlign}
                  onChange={(e) => setBoxAlign(e.target.value)}
                  data-testid="textbox-align-select"
                >
                  <MenuItem value="left">Left</MenuItem>
                  <MenuItem value="center">Center</MenuItem>
                  <MenuItem value="right">Right</MenuItem>
                  <MenuItem value="justify">Justify</MenuItem>
                </Select>
              </FormControl>
            </Stack>

            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                type="number"
                label="X %"
                value={Math.round(textboxBox.x * 100)}
                onChange={(e) =>
                  setTextboxBox({ ...textboxBox, x: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)) })
                }
              />
              <TextField
                size="small"
                type="number"
                label="Y %"
                value={Math.round(textboxBox.y * 100)}
                onChange={(e) =>
                  setTextboxBox({ ...textboxBox, y: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)) })
                }
              />
            </Stack>

            <Stack direction="row" spacing={1}>
              <Button
                size="small"
                variant={textboxPlacementMode ? 'contained' : 'outlined'}
                onClick={() => setTextboxPlacementMode(!textboxPlacementMode)}
                fullWidth
              >
                {textboxPlacementMode ? 'Hide Box' : 'Preview Box'}
              </Button>
              <Button
                size="small"
                variant="contained"
                disabled={!boxText.trim() || Boolean(busyMessage)}
                data-testid="add-textbox-submit-btn"
                onClick={() =>
                  onEditOperation(
                    'add_textbox',
                    {
                      page: selectedPage,
                      box: textboxBox,
                      text: boxText,
                      font: boxFont,
                      size: boxSize,
                      color: boxColor,
                      align: boxAlign,
                    },
                    `Added textbox to page ${selectedPage}`,
                  )
                }
                fullWidth
              >
                Add Textbox
              </Button>
            </Stack>
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* 4. Extract Text */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography variant="subtitle2" fontWeight={700}>
            Extract Text
          </Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.25}>
            <Stack direction="row" spacing={1}>
              <FormControl size="small" fullWidth>
                <InputLabel>Format</InputLabel>
                <Select
                  label="Format"
                  value={extractFormat}
                  onChange={(e) => setExtractFormat(e.target.value as TextExtractFormat)}
                  data-testid="extract-format-select"
                >
                  <MenuItem value="plain">Plain Text</MenuItem>
                  <MenuItem value="blocks">Blocks (JSON)</MenuItem>
                  <MenuItem value="words">Words (JSON)</MenuItem>
                  <MenuItem value="html">HTML</MenuItem>
                  <MenuItem value="json">Full JSON</MenuItem>
                </Select>
              </FormControl>
              <Button
                size="small"
                variant="contained"
                disabled={extractBusy}
                data-testid="extract-text-btn"
                onClick={handleExtract}
              >
                Extract
              </Button>
            </Stack>

            {extractedOutput && (
              <>
                <TextField
                  size="small"
                  multiline
                  minRows={4}
                  maxRows={8}
                  value={extractedOutput}
                  InputProps={{ readOnly: true }}
                  inputProps={{ 'data-testid': 'extracted-text-output' }}
                />
                <Stack direction="row" spacing={1}>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<ContentCopyIcon />}
                    onClick={() => {
                      navigator.clipboard?.writeText(extractedOutput);
                      showToast('Copied extracted text to clipboard', 'info');
                    }}
                    fullWidth
                  >
                    Copy
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<DownloadOutlinedIcon />}
                    onClick={handleDownloadExtracted}
                    fullWidth
                  >
                    Save File
                  </Button>
                </Stack>
              </>
            )}
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* 5. Tables (find_tables) */}
      <Accordion disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <TableChartOutlinedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              Tables &amp; Export
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.25}>
            <Button
              size="small"
              variant="outlined"
              disabled={tablesBusy}
              data-testid="detect-tables-btn"
              onClick={handleDetectTables}
            >
              Detect Tables
            </Button>

            {tables && tables.length > 0 && (
              <>
                <Typography variant="caption" color="text.secondary" data-testid="tables-found-summary">
                  Found {tables.length} table(s). Preview of Table 1 (Page {tables[0].page}):
                </Typography>
                <Box sx={{ maxHeight: 160, overflow: 'auto', border: 1, borderColor: 'divider', borderRadius: 1 }}>
                  <Table size="small">
                    <TableBody>
                      {tables[0].rows.slice(0, 6).map((row, rIdx) => (
                        <TableRow key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <TableCell key={cIdx} sx={{ fontSize: '0.72rem', py: 0.5, px: 1 }}>
                              {cell}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
                <Stack direction="row" spacing={1}>
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<DownloadOutlinedIcon />}
                    data-testid="export-tables-csv-btn"
                    component="a"
                    href={getTablesExportUrl(fileId, 'csv')}
                    download
                    fullWidth
                  >
                    CSV
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<DownloadOutlinedIcon />}
                    data-testid="export-tables-xlsx-btn"
                    component="a"
                    href={getTablesExportUrl(fileId, 'xlsx')}
                    download
                    fullWidth
                  >
                    Excel (.xlsx)
                  </Button>
                </Stack>
              </>
            )}
          </Stack>
        </AccordionDetails>
      </Accordion>
    </Stack>
  );
}
