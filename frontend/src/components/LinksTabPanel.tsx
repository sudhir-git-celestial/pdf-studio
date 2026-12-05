import { useEffect, useState } from 'react';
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
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined';
import BookmarkBorderOutlinedIcon from '@mui/icons-material/BookmarkBorderOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { fetchLinks, fetchToc } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type { PdfLinkItem, TocEntryItem } from '../types';

interface LinksTabPanelProps {
  fileId: string;
  selectedPage: number;
  pageCount: number;
  onJumpToPage: (page: number) => void;
  onEditOperation: (op: string, payload: Record<string, unknown>, label: string) => Promise<void>;
}

export function LinksTabPanel({
  fileId,
  selectedPage,
  pageCount,
  onJumpToPage,
  onEditOperation,
}: LinksTabPanelProps) {
  const [links, setLinks] = useState<PdfLinkItem[]>([]);
  const [linkKind, setLinkKind] = useState<'uri' | 'goto'>('uri');
  const [linkUri, setLinkUri] = useState('https://example.com');
  const [linkTargetPage, setLinkTargetPage] = useState(1);
  const [linkBox, setLinkBox] = useState({ x: 0.15, y: 0.25, width: 0.3, height: 0.06 });
  const [editingLink, setEditingLink] = useState<PdfLinkItem | null>(null);

  const [toc, setToc] = useState<TocEntryItem[]>([]);
  const [newTocTitle, setNewTocTitle] = useState('');
  const [newTocLevel, setNewTocLevel] = useState(1);
  const [newTocPage, setNewTocPage] = useState(1);

  const busyMessage = useEditorStore((s) => s.busyMessage);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchLinks(fileId), fetchToc(fileId)])
      .then(([linkList, tocList]) => {
        if (cancelled) return;
        setLinks(linkList);
        setToc(tocList);
      })
      .catch(() => {
        if (!cancelled) {
          setLinks([]);
          setToc([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  return (
    <Stack spacing={1.25} data-testid="links-tab-content">
      {/* 1. Hyperlinks */}
      <Accordion defaultExpanded disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <LinkOutlinedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              Links ({links.length})
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.25}>
            <FormControl size="small" fullWidth>
              <InputLabel>Link Type</InputLabel>
              <Select
                label="Link Type"
                value={linkKind}
                onChange={(e) => setLinkKind(e.target.value as 'uri' | 'goto')}
                data-testid="link-kind-select"
              >
                <MenuItem value="uri">External URL</MenuItem>
                <MenuItem value="goto">Jump to Page</MenuItem>
              </Select>
            </FormControl>

            {linkKind === 'uri' ? (
              <TextField
                size="small"
                label="URL"
                value={linkUri}
                onChange={(e) => setLinkUri(e.target.value)}
                inputProps={{ 'data-testid': 'link-uri-input' }}
              />
            ) : (
              <TextField
                size="small"
                type="number"
                label="Target Page"
                value={linkTargetPage}
                onChange={(e) =>
                  setLinkTargetPage(Math.min(pageCount, Math.max(1, Number(e.target.value) || 1)))
                }
                inputProps={{ min: 1, max: pageCount, 'data-testid': 'link-target-page-input' }}
              />
            )}

            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                type="number"
                label="X %"
                value={Math.round(linkBox.x * 100)}
                onChange={(e) =>
                  setLinkBox({ ...linkBox, x: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)) })
                }
              />
              <TextField
                size="small"
                type="number"
                label="Y %"
                value={Math.round(linkBox.y * 100)}
                onChange={(e) =>
                  setLinkBox({ ...linkBox, y: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)) })
                }
              />
            </Stack>

            {editingLink ? (
              <Stack direction="row" spacing={1}>
                <Button size="small" variant="outlined" onClick={() => setEditingLink(null)} fullWidth>
                  Cancel
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  data-testid="save-edit-link-btn"
                  onClick={async () => {
                    await onEditOperation(
                      'update_link',
                      {
                        page: editingLink.page,
                        index: editingLink.index,
                        kind: linkKind,
                        uri: linkKind === 'uri' ? linkUri : undefined,
                        target_page: linkKind === 'goto' ? linkTargetPage : undefined,
                      },
                      'Updated link',
                    );
                    setEditingLink(null);
                  }}
                  fullWidth
                >
                  Update Link
                </Button>
              </Stack>
            ) : (
              <Button
                size="small"
                variant="contained"
                disabled={Boolean(busyMessage)}
                data-testid="add-link-btn"
                onClick={() =>
                  onEditOperation(
                    'add_link',
                    {
                      page: selectedPage,
                      box: linkBox,
                      kind: linkKind,
                      uri: linkKind === 'uri' ? linkUri : undefined,
                      target_page: linkKind === 'goto' ? linkTargetPage : undefined,
                    },
                    `Added ${linkKind} link on page ${selectedPage}`,
                  )
                }
              >
                Add Link to Page {selectedPage}
              </Button>
            )}

            {links.length > 0 && (
              <Stack spacing={0.75} data-testid="links-list">
                {links.map((lnk) => (
                  <Paper
                    key={`${lnk.page}-${lnk.index}`}
                    variant="outlined"
                    data-testid={`link-item-${lnk.page}-${lnk.index}`}
                    sx={{ p: 1, display: 'flex', alignItems: 'center', gap: 1 }}
                  >
                    <Chip size="small" label={`P${lnk.page}`} sx={{ height: 18, fontSize: '0.68rem' }} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="caption" fontWeight={600} noWrap display="block">
                        {lnk.kind === 'uri' ? lnk.uri : `Go to Page ${lnk.target_page}`}
                      </Typography>
                    </Box>
                    <Tooltip title="Edit link">
                      <IconButton
                        size="small"
                        data-testid={`edit-link-btn-${lnk.page}-${lnk.index}`}
                        onClick={() => {
                          setEditingLink(lnk);
                          setLinkKind(lnk.kind === 'goto' ? 'goto' : 'uri');
                          setLinkUri(lnk.uri || 'https://example.com');
                          setLinkTargetPage(lnk.target_page || 1);
                        }}
                      >
                        <EditOutlinedIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete link">
                      <IconButton
                        size="small"
                        color="error"
                        data-testid={`delete-link-btn-${lnk.page}-${lnk.index}`}
                        onClick={() =>
                          onEditOperation(
                            'delete_link',
                            { page: lnk.page, index: lnk.index },
                            'Deleted link',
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
          </Stack>
        </AccordionDetails>
      </Accordion>

      {/* 2. Bookmarks / TOC Editor */}
      <Accordion defaultExpanded disableGutters variant="outlined">
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Stack direction="row" spacing={1} alignItems="center">
            <BookmarkBorderOutlinedIcon fontSize="small" color="primary" />
            <Typography variant="subtitle2" fontWeight={700}>
              Bookmarks / TOC ({toc.length})
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails>
          <Stack spacing={1.25}>
            <TextField
              size="small"
              label="Bookmark title"
              value={newTocTitle}
              onChange={(e) => setNewTocTitle(e.target.value)}
              inputProps={{ 'data-testid': 'toc-title-input' }}
            />
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                type="number"
                label="Level"
                value={newTocLevel}
                onChange={(e) => setNewTocLevel(Math.min(4, Math.max(1, Number(e.target.value) || 1)))}
                inputProps={{ min: 1, max: 4 }}
              />
              <TextField
                size="small"
                type="number"
                label="Page"
                value={newTocPage}
                onChange={(e) =>
                  setNewTocPage(Math.min(pageCount, Math.max(1, Number(e.target.value) || 1)))
                }
                inputProps={{ min: 1, max: pageCount, 'data-testid': 'toc-page-input' }}
              />
              <Button
                size="small"
                variant="outlined"
                disabled={!newTocTitle.trim()}
                data-testid="add-toc-entry-btn"
                onClick={() => {
                  const next = [
                    ...toc,
                    { level: toc.length === 0 ? 1 : newTocLevel, title: newTocTitle.trim(), page: newTocPage },
                  ];
                  setToc(next);
                  setNewTocTitle('');
                }}
              >
                Add
              </Button>
            </Stack>

            {toc.length > 0 && (
              <Stack spacing={0.5} data-testid="toc-list">
                {toc.map((entry, idx) => (
                  <Paper
                    key={`${idx}-${entry.title}`}
                    variant="outlined"
                    sx={{
                      p: 0.75,
                      pl: 1 + (entry.level - 1) * 1.5,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                    }}
                  >
                    <Typography
                      variant="caption"
                      sx={{ flex: 1, cursor: 'pointer', fontWeight: 600 }}
                      onClick={() => onJumpToPage(entry.page)}
                      noWrap
                    >
                      {entry.title}
                    </Typography>
                    <Chip size="small" label={`P${entry.page}`} sx={{ height: 18, fontSize: '0.68rem' }} />
                    <IconButton
                      size="small"
                      color="error"
                      onClick={() => setToc(toc.filter((_, i) => i !== idx))}
                    >
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </Paper>
                ))}
              </Stack>
            )}

            <Button
              size="small"
              variant="contained"
              disabled={Boolean(busyMessage)}
              data-testid="save-toc-btn"
              onClick={() =>
                onEditOperation('set_toc', { entries: toc }, 'Saved bookmarks / TOC')
              }
            >
              Save Bookmarks ({toc.length})
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>
    </Stack>
  );
}
