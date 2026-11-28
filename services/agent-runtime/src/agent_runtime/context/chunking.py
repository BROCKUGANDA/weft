"""Document chunking with word-window overlap."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from agent_runtime.tools.base import Document

_TOKEN_RE = re.compile(r"[A-Za-z0-9']+")


@dataclass
class Chunk:
    document_id: str
    index: int
    text: str
    title: str
    organization_id: str
    source: str
    quality: float
    created_at: str

    @property
    def id(self) -> str:
        return f"{self.document_id}#c{self.index}"


def tokenize(text: str) -> list[str]:
    return [token.lower() for token in _TOKEN_RE.findall(text)]


_STOPWORDS = frozenset(
    "a an and are as at be by for from has have in is it its of on or that the to was were will with".split()
)


def content_terms(text: str) -> list[str]:
    return [t for t in tokenize(text) if t not in _STOPWORDS]


def chunk_text(text: str, *, size_words: int = 140, overlap_words: int = 30) -> list[str]:
    """Split text into overlapping word windows (deterministic)."""
    words = text.split()
    if not words:
        return []
    if size_words <= 0:
        raise ValueError("size_words must be positive")
    if overlap_words >= size_words:
        raise ValueError("overlap_words must be smaller than size_words")
    chunks: list[str] = []
    step = size_words - overlap_words
    for start in range(0, len(words), step):
        window = words[start : start + size_words]
        if len(window) < 8 and chunks and start + len(window) < size_words:
            # merge tiny tail into previous chunk
            chunks[-1] = chunks[-1] + " " + " ".join(window)
            break
        chunks.append(" ".join(window))
        if start + size_words >= len(words):
            break
    return chunks


def chunk_documents(documents: list[Document], *, size_words: int = 140, overlap_words: int = 30) -> list[Chunk]:
    chunks: list[Chunk] = []
    for document in documents:
        for index, piece in enumerate(chunk_text(document.text, size_words=size_words, overlap_words=overlap_words)):
            chunks.append(
                Chunk(
                    document_id=document.id,
                    index=index,
                    text=piece,
                    title=document.title,
                    organization_id=document.organization_id,
                    source=document.source,
                    quality=document.quality,
                    created_at=document.created_at,
                )
            )
    return chunks
