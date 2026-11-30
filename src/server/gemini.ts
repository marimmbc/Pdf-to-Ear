import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { ExtractedDocument, ExtractedSection } from '../shared/types.ts';
import { getAccentById, getCadenceById, getNarratorById } from './catalog.ts';

const clientCache = new Map<string, GoogleGenAI>();

function createClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is missing. Check the Settings > Secrets panel in AI Studio.'
    );
  }
  const cacheKey = `${apiVersion || 'default'}:${apiKey.slice(-6)}`;
  const existing = clientCache.get(cacheKey);
  if (existing) return existing;

  const client = new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  clientCache.set(cacheKey, client);
  return client;
}

function parseRetryDelayMs(message: string): number | null {
  const retryInMatch = /retry in\s+(\d+(?:\.\d+)?)s/i.exec(message);
  if (retryInMatch) {
    return Math.ceil(parseFloat(retryInMatch[1]) * 1000) + 1200;
  }
  const retryDelayMatch = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i.exec(message);
  if (retryDelayMatch) {
    return Math.ceil(parseFloat(retryDelayMatch[1]) * 1000) + 1200;
  }
  return null;
}

async function withRetry<T>(
  fn: () => Promise<T>,
  options: { maxAttempts?: number; maxDelayMs?: number; isPreview?: boolean } = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const maxDelayMs = options.maxDelayMs ?? 65000;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRateLimit = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
      const isTransient =
        isRateLimit ||
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET');

      if (!isTransient || attempt === maxAttempts) {
        if (isRateLimit) {
          throw new Error(
            options.isPreview
              ? 'Voice preview rate limit reached (429). Please wait a few seconds and try again.'
              : 'Rate limit reached (429) for this speech model. Wait a few seconds and click Resume Remaining Sections, or check your Gemini API quota.'
          );
        }
        throw err;
      }

      const explicitDelay = parseRetryDelayMs(msg);
      const fallbackDelay = isRateLimit
        ? Math.min(20000, 5000 * attempt)
        : 1000 * Math.pow(2, attempt - 1);
      const delayMs = Math.min(maxDelayMs, explicitDelay ?? fallbackDelay);
      console.warn(
        `[Pdf-to-Ear] Transient Gemini error (attempt ${attempt}/${maxAttempts}), retrying in ${delayMs}ms: ${msg.slice(0, 220)}`
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

const EXTRACTION_SYSTEM_INSTRUCTION = `You are a meticulous academic editor preparing a complete PDF document or study text for high-clarity human voice narration.

CRITICAL REQUIREMENTS:
1. Extract ALL readable content faithfully and completely. NEVER summarize, abridge, skip paragraphs, or leave out examples, definitions, equations, or numbered steps. Every factual point in the source must appear in the output.
2. Organize the full content sequentially into clean, self-contained reading sections of roughly 450 to 750 words each so a voice actor can narrate each section smoothly with minimal API overhead. If a chapter or topic is longer than 750 words, split it cleanly at paragraph boundaries into consecutive numbered parts (e.g., "Cell Respiration — Part 1", "Cell Respiration — Part 2").
3. Format every section's "spokenText" specifically for natural, expressive reading aloud:
   - Use clean punctuation (periods, commas, colons, em-dashes, and question marks) so a skilled human narrator handles stress, emphasis, and breath pauses naturally.
   - Remove raw markdown symbols (*, **, #, backticks), broken line-wrap hyphens (e.g. "infor-\\nmation" -> "information"), and repetitive running headers/footers or isolated page numbers unless requested otherwise.
   - Convert awkward symbols into natural spoken words (e.g., "→" to "leads to", "≈" to "approximately", "%" to "percent", "e.g." to "for example", "i.e." to "that is", "vs." to "versus").
   - Read tables or bullet lists as smooth, intelligible spoken prose with clear transitions ("First,", "Second,", or natural colon pauses).
   - Keep the document's original language (e.g., if the PDF is in Portuguese, Spanish, French, or English, keep all extracted text in that exact language).`;

interface RawExtractionResponse {
  title: string;
  detectedLanguage: string;
  pageCountEstimate: number;
  sections: Array<{
    heading: string;
    spokenText: string;
  }>;
}

function normalizeSections(
  raw: RawExtractionResponse,
  filename: string
): ExtractedDocument {
  const sections: ExtractedSection[] = (raw.sections ?? [])
    .filter((s) => s.spokenText && s.spokenText.trim().length > 0)
    .map((s, idx) => {
      const cleaned = s.spokenText.replace(/\s+/g, ' ').trim();
      const words = cleaned.split(/\s+/).filter(Boolean).length;
      const estimatedSeconds = Math.max(4, Math.round((words / 145) * 60));
      return {
        id: `sec-${idx + 1}`,
        index: idx,
        heading: (s.heading || `Section ${idx + 1}`).trim(),
        spokenText: cleaned,
        wordCount: words,
        estimatedSeconds,
      };
    });

  const totalWords = sections.reduce((sum, s) => sum + s.wordCount, 0);
  const totalSeconds = sections.reduce((sum, s) => sum + s.estimatedSeconds, 0);

  return {
    title: (raw.title || filename.replace(/\.pdf$/i, '') || 'Untitled Study Document').trim(),
    filename,
    detectedLanguage: (raw.detectedLanguage || 'English').trim(),
    pageCountEstimate: Math.max(1, raw.pageCountEstimate || 1),
    wordCount: totalWords,
    estimatedSeconds: totalSeconds,
    sections,
  };
}

const EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'The document title inferred from the cover, heading, or filename.',
    },
    detectedLanguage: {
      type: Type.STRING,
      description: 'Primary language of the document (e.g. English, Portuguese, Spanish).',
    },
    pageCountEstimate: {
      type: Type.INTEGER,
      description: 'Total number of pages in the document.',
    },
    sections: {
      type: Type.ARRAY,
      description: 'Sequential reading sections covering 100% of the document content.',
      items: {
        type: Type.OBJECT,
        properties: {
          heading: {
            type: Type.STRING,
            description: 'Clear section or chapter heading.',
          },
          spokenText: {
            type: Type.STRING,
            description:
              'Complete verbatim content formatted with natural punctuation and pauses for aloud reading.',
          },
        },
        required: ['heading', 'spokenText'],
      },
    },
  },
  required: ['title', 'detectedLanguage', 'pageCountEstimate', 'sections'],
};

export async function extractPdfForNarration(params: {
  pdfBuffer: Buffer;
  filename: string;
  skipPageNumbers: boolean;
  skipReferences: boolean;
}): Promise<ExtractedDocument> {
  const ai = createClient();
  const { pdfBuffer, filename, skipPageNumbers, skipReferences } = params;

  const filterInstructions = [
    skipPageNumbers
      ? 'Omit isolated running page numbers, watermarks, and repetitive page headers/footers.'
      : 'Include page markers naturally if they help navigation.',
    skipReferences
      ? 'Omit trailing academic bibliography / reference citation lists unless inline.'
      : 'Include all trailing references and appendices in full.',
  ].join(' ');

  const userPrompt = `Filename: ${filename}\nInstructions: Extract EVERY single section and paragraph of this PDF completely for natural voice narration. Do not summarize or skip content. ${filterInstructions}`;

  // Use Files API for large PDFs (> 14MB), inlineData for smaller ones
  let uploadedFileName: string | null = null;

  try {
    let documentPart: Record<string, unknown>;
    if (pdfBuffer.length > 14 * 1024 * 1024) {
      const blob = new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' });
      const uploaded = await ai.files.upload({
        file: blob,
        config: { mimeType: 'application/pdf', displayName: filename },
      });
      uploadedFileName = uploaded.name ?? null;
      documentPart = {
        fileData: {
          mimeType: uploaded.mimeType ?? 'application/pdf',
          fileUri: uploaded.uri,
        },
      };
    } else {
      documentPart = {
        inlineData: {
          mimeType: 'application/pdf',
          data: pdfBuffer.toString('base64'),
        },
      };
    }

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [documentPart, { text: userPrompt }],
        },
        config: {
          systemInstruction: EXTRACTION_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: EXTRACTION_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    const jsonText = (response.text ?? '').trim();
    if (!jsonText) {
      throw new Error('Could not extract readable text from this PDF.');
    }

    const parsed = JSON.parse(jsonText) as RawExtractionResponse;
    const normalized = normalizeSections(parsed, filename);
    if (normalized.sections.length === 0) {
      throw new Error('No readable content was found in this PDF.');
    }
    return normalized;
  } finally {
    if (uploadedFileName) {
      await ai.files.delete({ name: uploadedFileName }).catch(() => {});
    }
  }
}

export async function extractTextForNarration(params: {
  text: string;
  title?: string;
}): Promise<ExtractedDocument> {
  const ai = createClient();
  const { text, title } = params;
  const fallbackName = title?.trim() || 'Study Notes';

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Title hint: ${fallbackName}\n\nExtract and structure the complete study text below into natural aloud-reading sections without omitting any detail:\n\n${text}`,
      config: {
        systemInstruction: EXTRACTION_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: EXTRACTION_SCHEMA,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  const jsonText = (response.text ?? '').trim();
  if (!jsonText) {
    throw new Error('Could not process the provided text.');
  }
  const parsed = JSON.parse(jsonText) as RawExtractionResponse;
  return normalizeSections(parsed, `${fallbackName}.txt`);
}

export async function synthesizeSpeechClip(params: {
  text: string;
  heading?: string;
  includeHeading?: boolean;
  voiceId: string;
  accentId: string;
  cadenceId: string;
  ttsEngine?: 'expressive' | 'standard';
  isPreview?: boolean;
}): Promise<Buffer> {
  const ai = createClient('v1beta');
  const narrator = getNarratorById(params.voiceId);
  const accent = getAccentById(params.accentId);
  const cadence = getCadenceById(params.cadenceId);

  const spokenBody =
    params.includeHeading && params.heading
      ? `${params.heading}. ... ${params.text}`
      : params.text;

  const styleDirection = [
    accent.direction,
    `Persona: ${narrator.role} — ${narrator.character}.`,
    cadence.direction,
    'Pay strict attention to punctuation: pause briefly at commas, take a full beat at periods and colons, emphasize stressed terms naturally, and keep pronunciation crisp and lifelike.',
  ].join(' ');

  const modelName =
    params.ttsEngine === 'expressive'
      ? 'gemini-3.8-flash-tts'
      : 'gemini-3.8-flash-lite-tts';

  const response = await withRetry(
    () =>
      ai.models.generateContent({
        model: modelName,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: spokenBody,
                speechMetadata: {
                  style: styleDirection,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: narrator.voiceName },
            },
          },
        },
      }),
    params.isPreview
      ? { maxAttempts: 2, maxDelayMs: 5000, isPreview: true }
      : { maxAttempts: 3, maxDelayMs: 65000 }
  );

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Speech synthesis returned no audio data.');
  }

  return Buffer.from(base64Audio, 'base64');
}

export async function synthesizePreviewClip(params: {
  voiceId: string;
  accentId: string;
  cadenceId: string;
  ttsEngine?: 'expressive' | 'standard';
}): Promise<Buffer> {
  const narrator = getNarratorById(params.voiceId);
  const sampleText = accentIdSampleText(params.accentId, narrator.name);

  return synthesizeSpeechClip({
    text: sampleText,
    voiceId: params.voiceId,
    accentId: params.accentId,
    cadenceId: params.cadenceId,
    ttsEngine: params.ttsEngine ?? 'standard',
    includeHeading: false,
    isPreview: true,
  });
}

function accentIdSampleText(accentId: string, narratorName: string): string {
  if (accentId.startsWith('pt-br')) {
    return `Olá! Eu sou ${narratorName}. Quando leio os seus materiais de estudo em voz alta, respeito cada vírgula, pausa e entonação — para que você compreenda todo o conteúdo com clareza.`;
  }
  switch (accentId) {
    case 'es-latam':
      return `Hola, soy ${narratorName}. Al leer tus apuntes en voz alta, respeto cada coma, pausa y énfasis natural, haciendo tu sesión de estudio mucho más clara.`;
    case 'fr-paris':
      return `Bonjour, je m'appelle ${narratorName}. Lorsque je lis vos documents d'étude, je respecte chaque pause et chaque nuance de ponctuation pour faciliter votre révision.`;
    default:
      return `Hello, I am ${narratorName}. When reading your study material aloud, I handle every comma, pause, and emphasis naturally — turning dense pages into clear, effortless listening.`;
  }
}
