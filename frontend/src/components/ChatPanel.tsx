import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Drawer,
  IconButton,
  Paper,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import DeleteSweepOutlinedIcon from '@mui/icons-material/DeleteSweepOutlined';
import SendIcon from '@mui/icons-material/Send';
import StopCircleOutlinedIcon from '@mui/icons-material/StopCircleOutlined';
import ReplayOutlinedIcon from '@mui/icons-material/ReplayOutlined';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import { ApiError, fetchAiStatus, streamChatMessage } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type { ChatToolProposal } from '../types';

const QUICK_CHIPS = [
  'Summarize',
  'Translate to Hindi',
  'Translate to English',
  'Compress',
  'Extract tables',
] as const;

interface ChatPanelProps {
  fileId: string;
  pageCount: number;
  selectedPage: number;
  onJumpToPage: (page: number) => void;
  onExecuteToolProposal: (proposal: ChatToolProposal) => Promise<void>;
}

function renderInlineMarkdownAndPageRefs(
  line: string,
  pageCount: number,
  onJumpToPage: (page: number) => void,
): ReactNode[] {
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|\[Page\s+\d+\]|\bPage\s+\d+\b)/gi;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRe.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={`b-${keyIdx++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <Box
          key={`c-${keyIdx++}`}
          component="code"
          sx={{
            px: 0.5,
            py: 0.1,
            borderRadius: 0.75,
            bgcolor: 'action.hover',
            fontFamily: 'monospace',
            fontSize: '0.82em',
          }}
        >
          {token.slice(1, -1)}
        </Box>,
      );
    } else {
      const numMatch = token.match(/\d+/);
      const pno = numMatch ? Number(numMatch[0]) : 1;
      if (pno >= 1 && pno <= Math.max(1, pageCount)) {
        nodes.push(
          <Chip
            key={`p-${keyIdx++}`}
            size="small"
            color="primary"
            variant="outlined"
            clickable
            label={`Page ${pno}`}
            data-testid={`chat-page-ref-${pno}`}
            onClick={() => onJumpToPage(pno)}
            sx={{ mx: 0.25, height: 22, fontSize: '0.72rem', fontWeight: 600 }}
          />,
        );
      } else {
        nodes.push(token);
      }
    }
    lastIndex = tokenRe.lastIndex;
  }
  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

function ChatMarkdownContent({
  content,
  pageCount,
  onJumpToPage,
}: {
  content: string;
  pageCount: number;
  onJumpToPage: (page: number) => void;
}) {
  const lines = content.split('\n');
  return (
    <Stack spacing={0.5} sx={{ fontSize: '0.84rem', lineHeight: 1.5, wordBreak: 'break-word' }}>
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return <Box key={idx} sx={{ height: 4 }} />;
        if (trimmed.startsWith('### ')) {
          return (
            <Typography key={idx} variant="subtitle2" fontWeight={700}>
              {renderInlineMarkdownAndPageRefs(trimmed.slice(4), pageCount, onJumpToPage)}
            </Typography>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <Box key={idx} sx={{ display: 'flex', gap: 0.75, pl: 0.5 }}>
              <Typography component="span" variant="body2" fontWeight={700}>
                •
              </Typography>
              <Box sx={{ flex: 1 }}>
                {renderInlineMarkdownAndPageRefs(trimmed.slice(2), pageCount, onJumpToPage)}
              </Box>
            </Box>
          );
        }
        return (
          <Box key={idx}>
            {renderInlineMarkdownAndPageRefs(rawLine, pageCount, onJumpToPage)}
          </Box>
        );
      })}
    </Stack>
  );
}

export function ChatPanel({
  fileId,
  pageCount,
  selectedPage,
  onJumpToPage,
  onExecuteToolProposal,
}: ChatPanelProps) {
  const isMobile = useMediaQuery('(max-width:899px)');
  const chatOpen = useEditorStore((s) => s.chatOpen);
  const chatMessages = useEditorStore((s) => s.chatMessages);
  const chatDraftQuestion = useEditorStore((s) => s.chatDraftQuestion);
  const chatConsentAcked = useEditorStore((s) => s.chatConsentAcked);

  const setChatOpen = useEditorStore((s) => s.setChatOpen);
  const setChatDraftQuestion = useEditorStore((s) => s.setChatDraftQuestion);
  const addChatMessage = useEditorStore((s) => s.addChatMessage);
  const updateChatMessage = useEditorStore((s) => s.updateChatMessage);
  const updateToolProposalStatus = useEditorStore((s) => s.updateToolProposalStatus);
  const clearChatMessages = useEditorStore((s) => s.clearChatMessages);
  const ackChatConsent = useEditorStore((s) => s.ackChatConsent);
  const showToast = useEditorStore((s) => s.showToast);

  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [applyingToolId, setApplyingToolId] = useState<string | null>(null);
  const [lastPromptForRetry, setLastPromptForRetry] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  const { data: aiStatus, isLoading: aiStatusLoading } = useQuery({
    queryKey: ['ai-status'],
    queryFn: fetchAiStatus,
    staleTime: 60_000,
  });

  const configured = aiStatus?.configured ?? false;
  const consentNotice =
    aiStatus?.consent_notice || 'Text from your PDF is sent to Google Gemini.';

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [chatMessages.length, isStreaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const prompt = rawText.trim();
      if (!prompt || !configured || isStreaming) return;

      ackChatConsent();
      setInput('');
      setLastPromptForRetry(prompt);

      const userMsgId = `u-${Date.now()}`;
      const assistantMsgId = `a-${Date.now() + 1}`;
      const historySnapshot = chatMessages
        .filter((m) => !m.error && m.content.trim())
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content }));

      addChatMessage({ id: userMsgId, role: 'user', content: prompt });
      addChatMessage({ id: assistantMsgId, role: 'assistant', content: '', streaming: true });

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);

      let accumulated = '';
      try {
        await streamChatMessage(
          {
            file_id: fileId,
            message: prompt,
            current_page: selectedPage,
            history: historySnapshot,
          },
          {
            signal: controller.signal,
            onToken: (delta) => {
              accumulated += delta;
              updateChatMessage(assistantMsgId, { content: accumulated, streaming: true });
            },
            onToolProposal: (proposal) => {
              updateChatMessage(assistantMsgId, {
                toolProposal: { ...proposal, status: 'pending' },
              });
            },
            onDone: (data) => {
              updateChatMessage(assistantMsgId, {
                content: data.reply || accumulated,
                references: data.references,
                ...(data.tool_proposal ? { toolProposal: { ...data.tool_proposal, status: 'pending' } } : {}),
                streaming: false,
              });
            },
            onError: (_code, message) => {
              updateChatMessage(assistantMsgId, {
                content: accumulated || '',
                error: message,
                streaming: false,
              });
            },
          },
        );
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          updateChatMessage(assistantMsgId, {
            content: accumulated ? `${accumulated}\n\n*(Stopped)*` : '*(Stopped)*',
            streaming: false,
          });
        } else {
          const msg = err instanceof ApiError ? err.message : 'Chat request failed.';
          updateChatMessage(assistantMsgId, {
            content: accumulated,
            error: msg,
            streaming: false,
          });
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [
      configured,
      isStreaming,
      ackChatConsent,
      chatMessages,
      addChatMessage,
      fileId,
      selectedPage,
      updateChatMessage,
    ],
  );

  // Trigger question pre-filled from Command Palette (Ctrl+K)
  useEffect(() => {
    if (chatOpen && chatDraftQuestion && configured && !isStreaming) {
      const q = chatDraftQuestion;
      setChatDraftQuestion(null);
      void sendMessage(q);
    }
  }, [chatOpen, chatDraftQuestion, configured, isStreaming, setChatDraftQuestion, sendMessage]);

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleJump = (pno: number) => {
    onJumpToPage(pno);
    if (isMobile) setChatOpen(false);
  };

  const handleConfirmTool = async (messageId: string, proposal: ChatToolProposal) => {
    try {
      setApplyingToolId(proposal.tool_id);
      await onExecuteToolProposal(proposal);
      updateToolProposalStatus(messageId, 'applied');
    } catch (err) {
      updateToolProposalStatus(messageId, 'failed');
      showToast(err instanceof ApiError ? err.message : 'Failed to apply tool.', 'error');
    } finally {
      setApplyingToolId(null);
    }
  };

  return (
    <Drawer
      anchor={isMobile ? 'bottom' : 'right'}
      open={chatOpen}
      onClose={() => setChatOpen(false)}
      transitionDuration={175}
      data-testid="chat-drawer"
      PaperProps={{
        'data-testid': 'chat-panel',
        sx: isMobile
          ? {
              height: '88dvh',
              maxWidth: '100vw',
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              pb: 'env(safe-area-inset-bottom)',
              display: 'flex',
              flexDirection: 'column',
            }
          : {
              width: { sm: 380, md: 400 },
              maxWidth: '100vw',
              display: 'flex',
              flexDirection: 'column',
            },
      }}
    >
      {/* Header */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 2,
          py: 1,
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <AutoAwesomeOutlinedIcon color="primary" fontSize="small" />
          <Typography variant="subtitle1" fontWeight={700}>
            AI PDF Chat
          </Typography>
        </Stack>
        <Stack direction="row" spacing={0.5} alignItems="center">
          <Tooltip title="Clear chat history">
            <span>
              <IconButton
                aria-label="Clear chat"
                data-testid="chat-clear-btn"
                disabled={chatMessages.length === 0 || isStreaming}
                onClick={clearChatMessages}
                sx={{ minWidth: 44, minHeight: 44 }}
              >
                <DeleteSweepOutlinedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <IconButton
            aria-label="Close chat"
            data-testid="chat-close-btn"
            onClick={() => setChatOpen(false)}
            sx={{ minWidth: 44, minHeight: 44 }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>
      </Box>

      {/* Body */}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          p: 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.25,
        }}
      >
        {!aiStatusLoading && !configured && (
          <Alert severity="warning" data-testid="chat-not-configured-alert" sx={{ fontSize: '0.82rem' }}>
            AI not configured. Set <code>GEMINI_API_KEY</code> on the backend to enable Chat — all other PDF editing tools work normally.
          </Alert>
        )}

        {configured && (!chatConsentAcked || chatMessages.length === 0) && (
          <Alert
            severity="info"
            data-testid="chat-consent-notice"
            sx={{ fontSize: '0.8rem' }}
          >
            {consentNotice} Ask questions in English, Hindi, or Hinglish, or request whitelisted edits.
          </Alert>
        )}

        {/* Quick-action chips */}
        <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" data-testid="chat-quick-actions">
          {QUICK_CHIPS.map((label) => (
            <Chip
              key={label}
              label={label}
              size="small"
              clickable
              variant="outlined"
              disabled={!configured || isStreaming}
              data-testid={`chat-quick-${label.toLowerCase().replace(/\s+/g, '-')}`}
              onClick={() => void sendMessage(label)}
              sx={{ minHeight: 32 }}
            />
          ))}
        </Stack>

        {/* Messages */}
        <Stack spacing={1.25} data-testid="chat-messages">
          {chatMessages.map((msg) => (
            <Paper
              key={msg.id}
              variant={msg.role === 'user' ? 'elevation' : 'outlined'}
              elevation={msg.role === 'user' ? 0 : 0}
              data-testid={`chat-message-${msg.role}`}
              sx={{
                p: 1.25,
                alignSelf: msg.role === 'user' ? 'flex-end' : 'stretch',
                maxWidth: msg.role === 'user' ? '88%' : '100%',
                bgcolor: msg.role === 'user' ? 'primary.main' : 'background.default',
                color: msg.role === 'user' ? 'primary.contrastText' : 'text.primary',
                borderRadius: 2,
              }}
            >
              {msg.role === 'user' ? (
                <Typography variant="body2" sx={{ fontSize: '0.84rem', whiteSpace: 'pre-wrap' }}>
                  {msg.content}
                </Typography>
              ) : (
                <Stack spacing={1}>
                  {msg.content && (
                    <ChatMarkdownContent
                      content={msg.content}
                      pageCount={pageCount}
                      onJumpToPage={handleJump}
                    />
                  )}
                  {msg.streaming && (
                    <Stack direction="row" spacing={1} alignItems="center" data-testid="chat-typing-indicator">
                      <CircularProgress size={14} />
                      <Typography variant="caption" color="text.secondary">
                        Thinking...
                      </Typography>
                    </Stack>
                  )}
                  {msg.error && (
                    <Alert
                      severity="error"
                      action={
                        lastPromptForRetry ? (
                          <Button
                            size="small"
                            color="inherit"
                            startIcon={<ReplayOutlinedIcon />}
                            data-testid="chat-retry-btn"
                            onClick={() => void sendMessage(lastPromptForRetry)}
                          >
                            Retry
                          </Button>
                        ) : undefined
                      }
                    >
                      {msg.error}
                    </Alert>
                  )}
                  {msg.toolProposal && (
                    <Paper
                      variant="outlined"
                      data-testid="chat-tool-confirmation"
                      sx={{
                        p: 1.25,
                        bgcolor: 'background.paper',
                        borderColor: 'primary.main',
                        borderRadius: 1.5,
                      }}
                    >
                      <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>
                        {msg.toolProposal.summary}
                      </Typography>
                      {msg.toolProposal.status === 'pending' ? (
                        <Stack direction="row" spacing={1}>
                          <Button
                            size="small"
                            variant="contained"
                            disabled={applyingToolId === msg.toolProposal.tool_id}
                            data-testid="chat-tool-confirm-btn"
                            onClick={() => void handleConfirmTool(msg.id, msg.toolProposal!)}
                            sx={{ minHeight: 40 }}
                          >
                            {applyingToolId === msg.toolProposal.tool_id ? 'Applying...' : 'Apply'}
                          </Button>
                          <Button
                            size="small"
                            variant="outlined"
                            color="inherit"
                            disabled={applyingToolId === msg.toolProposal.tool_id}
                            data-testid="chat-tool-cancel-btn"
                            onClick={() => {
                              updateToolProposalStatus(msg.id, 'cancelled');
                              showToast('Cancelled proposed edit.', 'info');
                            }}
                            sx={{ minHeight: 40 }}
                          >
                            Cancel
                          </Button>
                        </Stack>
                      ) : (
                        <Chip
                          size="small"
                          icon={
                            msg.toolProposal.status === 'applied' ? (
                              <CheckCircleOutlineIcon />
                            ) : (
                              <CancelOutlinedIcon />
                            )
                          }
                          label={
                            msg.toolProposal.status === 'applied'
                              ? 'Applied (Undo available)'
                              : msg.toolProposal.status === 'cancelled'
                                ? 'Cancelled'
                                : 'Failed'
                          }
                          color={
                            msg.toolProposal.status === 'applied'
                              ? 'success'
                              : msg.toolProposal.status === 'cancelled'
                                ? 'default'
                                : 'error'
                          }
                          data-testid={`chat-tool-status-${msg.toolProposal.status}`}
                        />
                      )}
                    </Paper>
                  )}
                </Stack>
              )}
            </Paper>
          ))}
          <div ref={listEndRef} />
        </Stack>
      </Box>

      {/* Composer */}
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        sx={{
          p: 1.5,
          borderTop: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
          display: 'flex',
          gap: 1,
          alignItems: 'center',
        }}
      >
        <TextField
          size="small"
          fullWidth
          placeholder={
            configured
              ? 'Ask about PDF or request an edit...'
              : 'AI not configured (GEMINI_API_KEY missing)'
          }
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={!configured || isStreaming}
          inputProps={{ 'data-testid': 'chat-input' }}
        />
        {isStreaming ? (
          <IconButton
            aria-label="Stop response"
            color="error"
            data-testid="chat-stop-btn"
            onClick={handleStop}
            sx={{ minWidth: 44, minHeight: 44 }}
          >
            <StopCircleOutlinedIcon />
          </IconButton>
        ) : (
          <IconButton
            type="submit"
            aria-label="Send message"
            color="primary"
            disabled={!configured || !input.trim()}
            data-testid="chat-send-btn"
            sx={{ minWidth: 44, minHeight: 44 }}
          >
            <SendIcon />
          </IconButton>
        )}
      </Box>
    </Drawer>
  );
}
