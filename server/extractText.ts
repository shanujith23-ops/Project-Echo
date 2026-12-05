import path from 'node:path';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';

export interface PageText {
  pageNumber?: number;
  text: string;
}

export interface ChunkSlice {
  chunkIndex: number;
  pageNumber?: number;
  text: string;
  tokenEstimate: number;
}

export const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.txt']);

export function validateUploadedFile(filename: string, sizeBytes: number, maxBytes: number): void {
  const ext = path.extname(filename || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file type "${ext || 'unknown'}". Only PDF, DOCX, and TXT files are allowed.`);
  }
  if (sizeBytes <= 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (sizeBytes > maxBytes) {
    throw new Error(`File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB size limit.`);
  }
}

export async function extractTextFromBuffer(
  buffer: Buffer,
  filename: string
): Promise<{ rawText: string; pages: PageText[]; fileType: 'pdf' | 'docx' | 'txt' }> {
  const ext = path.extname(filename).toLowerCase();

  if (ext === '.pdf') {
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      const pages: PageText[] = (result.pages || [])
        .map((p) => ({
          pageNumber: p.num,
          text: p.text.replace(/[ \t]+/g, ' ').trim(),
        }))
        .filter((p) => p.text.length > 0);

      const rawText = pages
        .map((p) => `[Page ${p.pageNumber}]\n${p.text}`)
        .join('\n\n')
        .trim() || result.text.trim();

      if (!rawText) {
        throw new Error('Could not extract readable text from PDF.');
      }

      return {
        rawText,
        pages: pages.length ? pages : [{ pageNumber: 1, text: rawText }],
        fileType: 'pdf',
      };
    } finally {
      await parser.destroy().catch(() => {});
    }
  }

  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    const rawText = (result.value || '').trim();
    if (!rawText) {
      throw new Error('Could not extract readable text from DOCX.');
    }
    return {
      rawText,
      pages: [{ text: rawText }],
      fileType: 'docx',
    };
  }

  // .txt
  const rawText = buffer.toString('utf8').trim();
  if (!rawText) {
    throw new Error('Text file is empty.');
  }
  return {
    rawText,
    pages: splitSyntheticPages(rawText),
    fileType: 'txt',
  };
}

export function extractPagesFromPlainText(text: string): PageText[] {
  // Support explicit [Page N] markers if present in pasted or demo text
  const markerRegex = /\[Page\s+(\d+)\]/gi;
  const matches = [...text.matchAll(markerRegex)];
  if (matches.length === 0) {
    return [{ text: text.trim() }];
  }

  const pages: PageText[] = [];
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const pageNum = Number(match[1]);
    const start = (match.index || 0) + match[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index || text.length : text.length;
    const slice = text.slice(start, end).trim();
    if (slice) {
      pages.push({ pageNumber: pageNum, text: slice });
    }
  }
  return pages.length ? pages : [{ text: text.trim() }];
}

function splitSyntheticPages(text: string): PageText[] {
  const hasMarkers = /\[Page\s+\d+\]/i.test(text);
  if (hasMarkers) return extractPagesFromPlainText(text);
  return [{ text }];
}

/**
 * Semantic chunking (~500–800 tokens, roughly 2000–3000 characters, with overlap)
 * preserving page numbers when available.
 */
export function chunkPages(pages: PageText[], targetChars = 2200, overlapChars = 360): ChunkSlice[] {
  const chunks: ChunkSlice[] = [];
  let chunkIndex = 0;

  for (const page of pages) {
    const normalized = page.text.replace(/\r\n/g, '\n').trim();
    if (!normalized) continue;

    // Split on paragraph boundaries first
    const paragraphs = normalized.split(/\n{2,}/);
    let buffer = '';

    const flushBuffer = (textToFlush: string) => {
      const trimmed = textToFlush.trim();
      if (!trimmed) return;
      chunks.push({
        chunkIndex: chunkIndex++,
        pageNumber: page.pageNumber,
        text: trimmed,
        tokenEstimate: Math.max(1, Math.round(trimmed.length / 4)),
      });
    };

    for (const para of paragraphs) {
      const p = para.trim();
      if (!p) continue;

      if (buffer.length + p.length + 2 <= targetChars) {
        buffer = buffer ? `${buffer}\n\n${p}` : p;
      } else {
        if (buffer) {
          flushBuffer(buffer);
          const overlapTail = buffer.slice(Math.max(0, buffer.length - overlapChars));
          buffer = overlapTail ? `${overlapTail}\n\n${p}` : p;
        } else {
          buffer = p;
        }

        // If a single paragraph is larger than targetChars, slice cleanly at sentence/word boundaries
        while (buffer.length > targetChars + 400) {
          let cut = buffer.lastIndexOf('. ', targetChars);
          if (cut < targetChars * 0.5) {
            cut = buffer.lastIndexOf(' ', targetChars);
          }
          if (cut < targetChars * 0.4) {
            cut = targetChars;
          }
          const slice = buffer.slice(0, cut + 1);
          flushBuffer(slice);
          const nextStart = Math.max(0, cut + 1 - overlapChars);
          buffer = buffer.slice(nextStart).trim();
        }
      }
    }

    if (buffer.trim()) {
      flushBuffer(buffer);
    }
  }

  return chunks;
}
