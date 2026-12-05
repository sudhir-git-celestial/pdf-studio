"""Simple retrieval for long PDFs and SSE streaming helpers for the AI Chat Assistant."""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Iterator

import pymupdf as fitz

from services.ai import AINotConfiguredError, AIProvider, AIProviderError

logger = logging.getLogger("pdf_studio.chat")

MAX_RETRIEVED_CHUNKS = 6
MAX_CHUNK_CHARS = 1100
MAX_TOTAL_CONTEXT_CHARS = 6000

_WORD_RE = re.compile(r"[\w\u0900-\u097F\u0600-\u06FF]{2,}")
_PAGE_MENTION_RE = re.compile(r"(?:page|पृष्ठ|pg)\s*(\d+)", re.IGNORECASE)
_PAGE_REF_EXTRACT_RE = re.compile(r"\[Page\s+(\d+)\]", re.IGNORECASE)


def retrieve_relevant_chunks(
    pdf_bytes: bytes,
    query: str,
    *,
    current_page: int = 1,
    max_chunks: int = MAX_RETRIEVED_CHUNKS,
    max_total_chars: int = MAX_TOTAL_CONTEXT_CHARS,
) -> tuple[int, list[dict[str, Any]]]:
    """Retrieve only relevant page chunks instead of sending entire long PDFs to AI."""
    with fitz.open(stream=pdf_bytes, filetype="pdf") as doc:
        total_pages = doc.page_count
        raw_pages: list[tuple[int, str]] = []
        for idx in range(total_pages):
            txt = " ".join(doc[idx].get_text("text").split())
            if txt:
                raw_pages.append((idx + 1, txt[:MAX_CHUNK_CHARS]))

    if not raw_pages:
        return total_pages, []

    tokens = {t.lower() for t in _WORD_RE.findall(query or "")}
    mentioned_pages = {int(m) for m in _PAGE_MENTION_RE.findall(query or "")}

    scored: list[tuple[float, int, str]] = []
    for pno, txt in raw_pages:
        low = txt.lower()
        score = 0.0
        if pno in mentioned_pages:
            score += 50.0
        if pno == current_page:
            score += 3.0
        if tokens:
            hits = sum(1 for tok in tokens if tok in low)
            score += hits * 4.0
        # Slight tie-breaker favoring opening summary pages when scores tie
        score += max(0.0, 1.5 - (pno - 1) * 0.02)
        scored.append((score, pno, txt))

    scored.sort(key=lambda item: (-item[0], item[1]))
    chosen = scored[: max(1, max_chunks)]
    chosen.sort(key=lambda item: item[1])  # chronological page order

    chunks: list[dict[str, Any]] = []
    used_chars = 0
    for _score, pno, txt in chosen:
        if used_chars + len(txt) > max_total_chars and chunks:
            break
        chunks.append({"page": pno, "text": txt})
        used_chars += len(txt)

    return total_pages, chunks


def format_sse_event(event_name: str, payload: dict[str, Any]) -> str:
    """Format a single Server-Sent Event frame."""
    return f"event: {event_name}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


def stream_chat_sse(
    *,
    pdf_bytes: bytes,
    provider: AIProvider,
    user_message: str,
    history: list[dict[str, str]] | None = None,
    current_page: int = 1,
) -> Iterator[str]:
    """Retrieve bounded context and stream SSE events from the active AIProvider."""
    if not provider.is_configured():
        raise AINotConfiguredError()

    total_pages, chunks = retrieve_relevant_chunks(
        pdf_bytes,
        user_message,
        current_page=current_page,
    )
    reply_parts: list[str] = []
    proposal: dict[str, Any] | None = None

    try:
        for ev in provider.stream_chat(
            user_message,
            chunks,
            history=history,
            total_pages=total_pages,
            current_page=current_page,
        ):
            ev_type = ev.get("type")
            if ev_type == "token":
                delta = str(ev.get("delta") or "")
                if delta:
                    reply_parts.append(delta)
                    yield format_sse_event("token", {"delta": delta})
            elif ev_type == "tool_proposal":
                proposal = ev.get("proposal")
                if proposal:
                    yield format_sse_event("tool_proposal", proposal)

        full_reply = "".join(reply_parts)
        refs = sorted({int(m) for m in _PAGE_REF_EXTRACT_RE.findall(full_reply) if 1 <= int(m) <= total_pages})
        yield format_sse_event(
            "done",
            {
                "reply": full_reply,
                "references": refs,
                "tool_proposal": proposal,
                "retrieved_pages": [int(c["page"]) for c in chunks],
            },
        )
    except AIProviderError as exc:
        yield format_sse_event("error", {"code": exc.code, "message": exc.message})
    except Exception as exc:
        logger.warning("Chat SSE streaming aborted unexpectedly: %s", type(exc).__name__)
        yield format_sse_event(
            "error",
            {"code": "AI_STREAM_ERROR", "message": "Chat stream failed. Please retry."},
        )
