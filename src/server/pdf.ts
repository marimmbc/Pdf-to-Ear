import { getDocumentProxy } from 'unpdf';
import type { ExtractedDocument, ExtractedSection } from '../shared/types.ts';

interface TextLine {
  text: string;
  y: number;
  maxHeight: number;
  page: number;
}

interface TextBlock {
  text: string;
  isHeading: boolean;
}

function detectLanguage(sampleText: string): string {
  const lower = ` ${sampleText.toLowerCase()} `;
  const ptHits = [
    ' que ',
    ' não ',
    ' para ',
    ' com ',
    ' uma ',
    ' por ',
    ' mais ',
    ' como ',
    ' são ',
    ' dos ',
    ' das ',
    ' isso ',
    ' capítulo ',
    ' introdução ',
  ].filter((w) => lower.includes(w)).length;

  const enHits = [
    ' the ',
    ' and ',
    ' that ',
    ' with ',
    ' for ',
    ' this ',
    ' from ',
    ' are ',
    ' was ',
    ' were ',
    ' which ',
    ' chapter ',
    ' introduction ',
  ].filter((w) => lower.includes(w)).length;

  const esHits = [
    ' que ',
    ' los ',
    ' las ',
    ' para ',
    ' con ',
    ' una ',
    ' por ',
    ' como ',
    ' del ',
    ' esto ',
    ' capítulo ',
  ].filter((w) => lower.includes(w)).length;

  const frHits = [
    ' les ',
    ' des ',
    ' pour ',
    ' avec ',
    ' une ',
    ' dans ',
    ' est ',
    ' qui ',
    ' que ',
    ' chapitre ',
  ].filter((w) => lower.includes(w)).length;

  const maxScore = Math.max(ptHits, enHits, esHits, frHits);
  if (maxScore === 0) return 'English';
  if (ptHits >= enHits && ptHits >= esHits && ptHits >= frHits) return 'Portuguese';
  if (esHits > enHits && esHits > frHits) return 'Spanish';
  if (frHits > enHits) return 'French';
  return 'English';
}

function isIsolatedPageNumber(lineText: string): boolean {
  const trimmed = lineText.trim();
  if (!trimmed) return true;
  if (/^\d{1,4}$/.test(trimmed)) return true;
  if (/^(página|pagina|page|pág\.?|p\.?)\s*\d+(\s*(de|of|\/)\s*\d+)?$/i.test(trimmed)) {
    return true;
  }
  if (/^\d+\s*\/\s*\d+$/.test(trimmed)) return true;
  return false;
}

function cleanSpokenText(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[•▪◦●]/g, ', ')
    .replace(/\s*→\s*/g, ' leads to ')
    .replace(/\s*≈\s*/g, ' approximately ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitLongParagraph(text: string, targetWords = 185): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= targetWords + 45) {
    return [text];
  }

  // Split cleanly on sentence boundaries
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [text];
  const parts: string[] = [];
  let current: string[] = [];
  let currentWords = 0;

  for (const sentence of sentences) {
    const s = sentence.trim();
    if (!s) continue;
    const sWords = s.split(/\s+/).filter(Boolean).length;

    if (currentWords > 0 && currentWords + sWords > targetWords) {
      parts.push(current.join(' '));
      current = [s];
      currentWords = sWords;
    } else {
      current.push(s);
      currentWords += sWords;
    }
  }

  if (current.length > 0) {
    parts.push(current.join(' '));
  }

  return parts;
}

function looksLikeHeading(text: string, maxHeight: number, bodyHeight: number): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 130) return false;
  if (maxHeight >= bodyHeight * 1.15 && trimmed.length <= 120) return true;
  if (/^(cap[íi]tulo|chapter|se[çc][ãa]o|section|parte|part|m[óo]dulo|module|introdu[çc][ãa]o|introduction|conclus[ãa]o|conclusion|encerramento|resumo|summary|abstract|ap[êe]ndice|appendix)\b/i.test(trimmed)) {
    return !/[.!?]$/.test(trimmed);
  }
  if (/^\d+(\.\d+)*\s+[A-ZÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ]/.test(trimmed) && !/[.!?]$/.test(trimmed)) {
    return true;
  }
  return false;
}

export async function extractDigitalPdfForNarration(params: {
  pdfBuffer: Buffer;
  filename: string;
  skipPageNumbers: boolean;
  skipReferences: boolean;
}): Promise<{ hasSelectableText: boolean; document?: ExtractedDocument }> {
  const { pdfBuffer, filename, skipPageNumbers, skipReferences } = params;
  const pdf = await getDocumentProxy(new Uint8Array(pdfBuffer));
  const totalPages = pdf.numPages;

  const allLines: TextLine[] = [];
  const bodyHeights: number[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const tc = await page.getTextContent();

    let currentLineItems: string[] = [];
    let currentY: number | null = null;
    let currentMaxH = 0;

    const flushLine = () => {
      const joined = currentLineItems.join('').replace(/\s+/g, ' ').trim();
      if (joined) {
        if (!(skipPageNumbers && isIsolatedPageNumber(joined))) {
          allLines.push({
            text: joined,
            y: currentY ?? 0,
            maxHeight: currentMaxH || 12,
            page: pageNum,
          });
          if (joined.length > 35 && currentMaxH > 0) {
            bodyHeights.push(currentMaxH);
          }
        }
      }
      currentLineItems = [];
      currentMaxH = 0;
    };

    for (const rawItem of tc.items) {
      if (!('str' in rawItem)) continue;
      const str = rawItem.str ?? '';
      const hasEOL = Boolean((rawItem as { hasEOL?: boolean }).hasEOL);
      const transform = (rawItem as { transform?: number[] }).transform ?? [1, 0, 0, 1, 0, 0];
      const y = transform[5] ?? 0;
      const h = (rawItem as { height?: number }).height ?? 0;

      if (currentY !== null && Math.abs(y - currentY) > 3.5) {
        flushLine();
      }

      if (currentY === null) {
        currentY = y;
      }

      if (str) {
        currentLineItems.push(str);
        if (h > currentMaxH) currentMaxH = h;
      }

      if (hasEOL) {
        flushLine();
        currentY = null;
      }
    }
    flushLine();
  }

  const totalChars = allLines.reduce((acc, l) => acc + l.text.length, 0);
  if (totalChars < Math.max(80, totalPages * 25)) {
    return { hasSelectableText: false };
  }

  // Median body text height
  bodyHeights.sort((a, b) => a - b);
  const bodyHeight =
    bodyHeights.length > 0 ? bodyHeights[Math.floor(bodyHeights.length / 2)] : 12;

  // Group lines into blocks (paragraphs and headings) using vertical gaps and font height
  const blocks: TextBlock[] = [];
  let bufLines: string[] = [];
  let bufMaxH = 0;
  let prevLine: TextLine | null = null;

  const flushBlock = () => {
    if (bufLines.length === 0) return;
    let combined = '';
    for (const line of bufLines) {
      if (!combined) {
        combined = line;
      } else if (combined.endsWith('-') && /^[a-záàâãéèêíïóôõöúçñ]/i.test(line)) {
        combined = combined.slice(0, -1) + line;
      } else {
        combined += ' ' + line;
      }
    }
    const cleaned = cleanSpokenText(combined);
    if (cleaned) {
      blocks.push({
        text: cleaned,
        isHeading: looksLikeHeading(cleaned, bufMaxH, bodyHeight),
      });
    }
    bufLines = [];
    bufMaxH = 0;
  };

  for (const line of allLines) {
    const isPageBreak = prevLine !== null && line.page !== prevLine.page;
    const verticalGap = prevLine && !isPageBreak ? prevLine.y - line.y : 0;
    const isLargeGap = verticalGap > Math.max(bodyHeight * 1.55, 19);
    const heightChanged =
      prevLine &&
      Math.abs(line.maxHeight - bufMaxH) > bodyHeight * 0.18 &&
      bufLines.length > 0;

    // On page break, merge only if previous line didn't end a sentence and current isn't a heading
    const prevEndedSentence = prevLine ? /[.!?:”")]\s*$/.test(prevLine.text) : true;
    const isHeightHeading =
      line.maxHeight >= bodyHeight * 1.15 && Math.abs(line.maxHeight - bufMaxH) <= bodyHeight * 0.15;
    const startsWithNewHeading =
      !isHeightHeading && looksLikeHeading(line.text, line.maxHeight, bodyHeight);

    if (
      bufLines.length > 0 &&
      (isLargeGap ||
        heightChanged ||
        startsWithNewHeading ||
        (isPageBreak && (prevEndedSentence || startsWithNewHeading)))
    ) {
      flushBlock();
    }

    bufLines.push(line.text);
    if (line.maxHeight > bufMaxH) bufMaxH = line.maxHeight;
    prevLine = line;
  }
  flushBlock();

  // Optional bibliography trimming
  let filteredBlocks = blocks;
  if (skipReferences) {
    const refIndex = blocks.findIndex(
      (b, idx) =>
        idx > blocks.length * 0.5 &&
        b.isHeading &&
        /^(refer[êe]ncias|bibliografia|references|bibliography|works cited)\b/i.test(b.text)
    );
    if (refIndex !== -1) {
      filteredBlocks = blocks.slice(0, refIndex);
    }
  }

  // Build sections of ~300-460 words grouped under headings to minimize API round-trips
  const sections: ExtractedSection[] = [];
  let currentHeading = '';
  let pendingParagraphs: string[] = [];
  let pendingWords = 0;

  const pushSection = (heading: string, paragraphs: string[]) => {
    const fullText = paragraphs.join(' ').trim();
    if (!fullText) return;
    const words = fullText.split(/\s+/).filter(Boolean).length;
    sections.push({
      id: `sec-${sections.length + 1}`,
      index: sections.length,
      heading: heading || `Section ${sections.length + 1}`,
      spokenText: fullText,
      wordCount: words,
      estimatedSeconds: Math.max(4, Math.round((words / 145) * 60)),
    });
  };

  const flushHeadingGroup = () => {
    if (pendingParagraphs.length === 0) return;

    const joinedAll = pendingParagraphs.join(' ');
    const totalW = joinedAll.split(/\s+/).filter(Boolean).length;

    if (totalW <= 470) {
      pushSection(currentHeading, pendingParagraphs);
    } else {
      const subChunks: string[][] = [];
      let cur: string[] = [];
      let curW = 0;

      for (const p of pendingParagraphs) {
        const subParts = splitLongParagraph(p, 380);
        for (const sp of subParts) {
          const w = sp.split(/\s+/).filter(Boolean).length;
          if (curW > 0 && curW + w > 430) {
            subChunks.push(cur);
            cur = [sp];
            curW = w;
          } else {
            cur.push(sp);
            curW += w;
          }
        }
      }
      if (cur.length > 0) subChunks.push(cur);

      subChunks.forEach((chunk, idx) => {
        const baseTitle = currentHeading || `Section ${sections.length + 1}`;
        const partHeading =
          subChunks.length > 1 ? `${baseTitle} (${idx + 1}/${subChunks.length})` : baseTitle;
        pushSection(partHeading, chunk);
      });
    }

    pendingParagraphs = [];
    pendingWords = 0;
  };

  for (const block of filteredBlocks) {
    if (block.isHeading) {
      if (pendingParagraphs.length === 0 && currentHeading) {
        currentHeading = `${currentHeading} ${block.text}`.trim();
      } else {
        flushHeadingGroup();
        currentHeading = block.text;
      }
    } else {
      const w = block.text.split(/\s+/).filter(Boolean).length;
      pendingParagraphs.push(block.text);
      pendingWords += w;
      if (pendingWords >= 420 && !currentHeading) {
        flushHeadingGroup();
      }
    }
  }
  flushHeadingGroup();

  if (sections.length === 0) {
    return { hasSelectableText: false };
  }

  const allTextSample = sections
    .slice(0, 4)
    .map((s) => s.spokenText)
    .join(' ');
  const detectedLanguage = detectLanguage(allTextSample);

  const firstHeading = filteredBlocks.find((b) => b.isHeading)?.text;
  const cleanedFilename = filename
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+[a-f0-9]{8}$/i, '')
    .trim();
  const title = cleanedFilename || firstHeading || 'Study Document';

  const totalWords = sections.reduce((sum, s) => sum + s.wordCount, 0);
  const totalSeconds = sections.reduce((sum, s) => sum + s.estimatedSeconds, 0);

  return {
    hasSelectableText: true,
    document: {
      title,
      filename,
      detectedLanguage,
      pageCountEstimate: totalPages,
      wordCount: totalWords,
      estimatedSeconds: totalSeconds,
      sections,
    },
  };
}
