import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  convertWavToMp3,
  getWavDurationSeconds,
  stitchWavBuffersToMp3,
} from './src/server/audio.ts';
import {
  ACCENTS,
  CADENCES,
  NARRATORS,
  getAccentById,
  getCadenceById,
  getNarratorById,
} from './src/server/catalog.ts';
import {
  extractPdfForNarration,
  synthesizePreviewClip,
  synthesizeSpeechClip,
} from './src/server/gemini.ts';
import {
  extractDigitalPdfForNarration,
  structurePlainTextForNarration,
} from './src/server/pdf.ts';
import type {
  BotConfig,
  ExtractedDocument,
  ExtractedSection,
  SynthesisJobState,
  TtsEngineMode,
} from './src/shared/types.ts';

const BOT_CONFIG_PATH = '/tmp/pdf-to-ear-bot-config.json';

function loadInitialBotConfig(): BotConfig {
  const defaults: BotConfig = {
    defaultVoiceId: NARRATORS[0].id,
    defaultAccentId: 'auto',
    defaultCadenceId: CADENCES[0].id,
    ttsEngine: 'standard',
    skipPageNumbers: true,
    skipReferences: false,
    includeHeadings: true,
    replyLanguage: 'en',
    updatedAt: new Date().toISOString(),
  };

  try {
    if (fs.existsSync(BOT_CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(BOT_CONFIG_PATH, 'utf8')) as Partial<BotConfig>;
      return {
        ...defaults,
        ...parsed,
        defaultVoiceId: getNarratorById(parsed.defaultVoiceId || defaults.defaultVoiceId).id,
        defaultAccentId: getAccentById(parsed.defaultAccentId || defaults.defaultAccentId).id,
        defaultCadenceId: getCadenceById(parsed.defaultCadenceId || defaults.defaultCadenceId).id,
        ttsEngine: parsed.ttsEngine === 'expressive' ? 'expressive' : 'standard',
        replyLanguage: parsed.replyLanguage === 'pt-BR' ? 'pt-BR' : 'en',
      };
    }
  } catch {
    // Use defaults if file unreadable
  }
  return defaults;
}

let botConfig: BotConfig = loadInitialBotConfig();

function persistBotConfig(next: BotConfig) {
  botConfig = next;
  try {
    fs.writeFileSync(BOT_CONFIG_PATH, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // Non-fatal in read-only environments
  }
}

interface InternalJob {
  state: SynthesisJobState;
  sectionWavBuffers: Map<number, Buffer>;
  sectionMp3Buffers: Map<number, Buffer>;
  fullBuffer: Buffer | null;
  includeHeadings: boolean;
  pauseMs: number;
  rawSections: ExtractedSection[];
  createdAtMs: number;
}

const jobs = new Map<string, InternalJob>();
const previewCache = new Map<string, { audioBase64: string; durationSeconds: number }>();

interface ExtractJob {
  status: 'processing' | 'completed' | 'failed';
  document?: ExtractedDocument;
  error?: string;
  createdAtMs: number;
}

const extractJobs = new Map<string, ExtractJob>();

setInterval(() => {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [id, job] of jobs.entries()) {
    if (job.createdAtMs < cutoff) {
      jobs.delete(id);
    }
  }
  for (const [id, ej] of extractJobs.entries()) {
    if (ej.createdAtMs < cutoff) {
      extractJobs.delete(id);
    }
  }
}, 15 * 60 * 1000).unref();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 35 * 1024 * 1024,
  },
});

function sendRangeAwareAudio(
  req: express.Request,
  res: express.Response,
  buffer: Buffer,
  contentType = 'audio/mpeg',
  downloadName?: string
) {
  res.setHeader('Content-Type', contentType);
  res.setHeader('Accept-Ranges', 'bytes');

  if (downloadName) {
    const safeName = downloadName.replace(/[^a-zA-Z0-9._-]+/g, '_');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  }

  const range = req.headers.range;
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2]
        ? Math.min(parseInt(match[2], 10), buffer.length - 1)
        : buffer.length - 1;
      if (start <= end && start < buffer.length) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${buffer.length}`);
        res.setHeader('Content-Length', String(end - start + 1));
        res.send(buffer.subarray(start, end + 1));
        return;
      }
    }
  }

  res.setHeader('Content-Length', String(buffer.length));
  res.send(buffer);
}

function recalculateJobTimings(job: InternalJob) {
  let cumulativeStart = 0;
  let completedCount = 0;

  for (let i = 0; i < job.rawSections.length; i++) {
    const secState = job.state.sections[i];
    if (secState.status === 'ready') {
      secState.startTimeSeconds = Number(cumulativeStart.toFixed(2));
      cumulativeStart +=
        secState.durationSeconds + (i < job.rawSections.length - 1 ? job.pauseMs / 1000 : 0);
      completedCount++;
    }
  }

  job.state.completedSections = completedCount;
  job.state.totalDurationSeconds = Number(cumulativeStart.toFixed(2));
}

async function processJobQueue(jobId: string) {
  const job = jobs.get(jobId);
  if (!job) return;

  job.state.status = 'processing';
  job.state.error = undefined;

  const pendingIndices: number[] = [];
  for (let i = 0; i < job.rawSections.length; i++) {
    const secState = job.state.sections[i];
    if (secState.status === 'ready' && job.sectionWavBuffers.has(i)) {
      continue;
    }
    pendingIndices.push(i);
  }
  recalculateJobTimings(job);

  const concurrency = job.state.ttsEngine === 'standard' ? 3 : 1;
  let cursor = 0;
  let firstError: unknown = null;

  const runWorker = async () => {
    while (cursor < pendingIndices.length && !firstError) {
      const myPos = cursor++;
      const idx = pendingIndices[myPos];
      const sec = job.rawSections[idx];
      const secState = job.state.sections[idx];

      if (job.state.ttsEngine === 'expressive' && myPos > 0) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }

      secState.status = 'synthesizing';
      secState.error = undefined;

      try {
        const wavBuffer = await synthesizeSpeechClip({
          text: sec.spokenText,
          heading: sec.heading,
          includeHeading: job.includeHeadings,
          voiceId: job.state.voiceId,
          accentId: job.state.accentId,
          cadenceId: job.state.cadenceId,
          ttsEngine: job.state.ttsEngine,
        });

        job.sectionWavBuffers.set(idx, wavBuffer);
        secState.status = 'ready';
        secState.durationSeconds = getWavDurationSeconds(wavBuffer);
        recalculateJobTimings(job);
      } catch (err) {
        secState.status = 'error';
        secState.error = err instanceof Error ? err.message : 'Audio synthesis failed.';
        if (!firstError) firstError = err;
      }
    }
  };

  try {
    const workerCount = Math.min(concurrency, Math.max(1, pendingIndices.length));
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    if (firstError) {
      throw firstError;
    }

    const orderedWavBuffers = job.rawSections.map((_, idx) => {
      const buf = job.sectionWavBuffers.get(idx);
      if (!buf) throw new Error(`Missing synthesized buffer for section ${idx + 1}`);
      return buf;
    });

    const { mp3Buffer, durationSeconds } = await stitchWavBuffersToMp3(
      orderedWavBuffers,
      job.pauseMs
    );
    job.fullBuffer = mp3Buffer;
    job.sectionWavBuffers.clear();
    job.sectionMp3Buffers.clear();
    job.state.totalDurationSeconds = durationSeconds;
    job.state.completedSections = job.rawSections.length;
    job.state.status = 'completed';
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Audio synthesis failed.';
    job.state.status = 'failed';
    job.state.error = message;
  }
}

function formatErrorStatus(err: unknown): { status: number; message: string } {
  const message = err instanceof Error ? err.message : 'Unexpected server error.';
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
    return {
      status: 401,
      message: 'Invalid or missing Gemini API key. Check Settings > Secrets in AI Studio.',
    };
  }
  if (
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('429') ||
    message.toLowerCase().includes('rate limit')
  ) {
    return {
      status: 429,
      message,
    };
  }
  return { status: 500, message };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/voices', (_req, res) => {
    res.json({
      narrators: NARRATORS,
      accents: ACCENTS,
      cadences: CADENCES,
    });
  });

  app.get('/api/bot/config', (_req, res) => {
    res.json(botConfig);
  });

  app.put('/api/bot/config', (req, res) => {
    const body = req.body ?? {};
    const nextConfig: BotConfig = {
      defaultVoiceId: getNarratorById(String(body.defaultVoiceId || botConfig.defaultVoiceId)).id,
      defaultAccentId: getAccentById(String(body.defaultAccentId || botConfig.defaultAccentId)).id,
      defaultCadenceId: getCadenceById(
        String(body.defaultCadenceId || botConfig.defaultCadenceId)
      ).id,
      ttsEngine: body.ttsEngine === 'standard' ? 'standard' : 'expressive',
      skipPageNumbers:
        typeof body.skipPageNumbers === 'boolean'
          ? body.skipPageNumbers
          : botConfig.skipPageNumbers,
      skipReferences:
        typeof body.skipReferences === 'boolean'
          ? body.skipReferences
          : botConfig.skipReferences,
      includeHeadings:
        typeof body.includeHeadings === 'boolean'
          ? body.includeHeadings
          : botConfig.includeHeadings,
      replyLanguage: body.replyLanguage === 'pt-BR' ? 'pt-BR' : 'en',
      updatedAt: new Date().toISOString(),
    };

    persistBotConfig(nextConfig);
    res.json(nextConfig);
  });

  app.post('/api/voices/preview', async (req, res) => {
    try {
      const { voiceId, accentId, cadenceId, ttsEngine } = req.body ?? {};
      const resolvedVoice = String(voiceId || NARRATORS[0].id);
      const resolvedAccent = String(accentId || ACCENTS[0].id);
      const resolvedCadence = String(cadenceId || CADENCES[0].id);
      const engine: TtsEngineMode = ttsEngine === 'standard' ? 'standard' : 'expressive';
      const cacheKey = `${resolvedVoice}|${resolvedAccent}|${resolvedCadence}|${engine}`;

      const cached = previewCache.get(cacheKey);
      if (cached) {
        res.json({
          mimeType: 'audio/mpeg',
          audioBase64: cached.audioBase64,
          durationSeconds: cached.durationSeconds,
        });
        return;
      }

      const wavBuffer = await synthesizePreviewClip({
        voiceId: resolvedVoice,
        accentId: resolvedAccent,
        cadenceId: resolvedCadence,
        ttsEngine: engine,
      });
      const mp3Buffer = await convertWavToMp3(wavBuffer);
      const audioBase64 = mp3Buffer.toString('base64');
      const durationSeconds = getWavDurationSeconds(wavBuffer);

      if (previewCache.size >= 50) {
        const oldestKey = previewCache.keys().next().value;
        if (oldestKey) previewCache.delete(oldestKey);
      }
      previewCache.set(cacheKey, { audioBase64, durationSeconds });

      res.json({
        mimeType: 'audio/mpeg',
        audioBase64,
        durationSeconds,
      });
    } catch (err) {
      const { status, message } = formatErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/pdf/extract', upload.single('file'), async (req, res) => {
    try {
      const skipPageNumbers =
        req.body?.skipPageNumbers !== 'false' && req.body?.skipPageNumbers !== false;
      const skipReferences =
        req.body?.skipReferences === 'true' || req.body?.skipReferences === true;

      let pdfBuffer: Buffer | null = null;
      let originalName = 'document.pdf';

      if (req.file) {
        if (
          req.file.mimetype !== 'application/pdf' &&
          !req.file.originalname.toLowerCase().endsWith('.pdf')
        ) {
          res.status(400).json({ error: 'Please upload a valid PDF (.pdf) file.' });
          return;
        }
        pdfBuffer = req.file.buffer;
        originalName = req.file.originalname;
      } else if (typeof req.body?.pdfBase64 === 'string' && req.body.pdfBase64.length > 0) {
        pdfBuffer = Buffer.from(req.body.pdfBase64, 'base64');
        originalName =
          typeof req.body.filename === 'string' && req.body.filename.trim()
            ? req.body.filename.trim()
            : 'document.pdf';
      }

      if (pdfBuffer) {
        // Fast path: layout-aware digital PDF text extraction (< 400ms)
        const fastResult = await extractDigitalPdfForNarration({
          pdfBuffer,
          filename: originalName,
          skipPageNumbers,
          skipReferences,
        });

        if (fastResult.hasSelectableText && fastResult.document) {
          res.json({ status: 'completed', document: fastResult.document });
          return;
        }

        // Scanned / image-only PDF fallback: run Gemini OCR asynchronously to avoid proxy timeouts
        const extractJobId = crypto.randomUUID();
        extractJobs.set(extractJobId, {
          status: 'processing',
          createdAtMs: Date.now(),
        });

        const pdfBuf = pdfBuffer;
        void extractPdfForNarration({
          pdfBuffer: pdfBuf,
          filename: originalName,
          skipPageNumbers,
          skipReferences,
        })
          .then((doc) => {
            extractJobs.set(extractJobId, {
              status: 'completed',
              document: doc,
              createdAtMs: Date.now(),
            });
          })
          .catch((err) => {
            extractJobs.set(extractJobId, {
              status: 'failed',
              error: err instanceof Error ? err.message : 'Scanned PDF extraction failed.',
              createdAtMs: Date.now(),
            });
          });

        res.status(202).json({ status: 'processing', extractJobId });
        return;
      }

      if (typeof req.body?.text === 'string' && req.body.text.trim().length > 0) {
        const extracted = structurePlainTextForNarration(
          req.body.text,
          typeof req.body.title === 'string' ? req.body.title : undefined
        );
        res.json({ status: 'completed', document: extracted });
        return;
      }

      res.status(400).json({ error: 'No PDF file or study text was provided.' });
    } catch (err) {
      const { status, message } = formatErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/pdf/extract/:extractJobId', (req, res) => {
    const ej = extractJobs.get(req.params.extractJobId);
    if (!ej) {
      res.status(404).json({ error: 'PDF extraction job not found.' });
      return;
    }
    res.json(ej);
  });

  app.post('/api/jobs', (req, res) => {
    const { title, voiceId, accentId, cadenceId, ttsEngine, includeHeadings, sections } =
      req.body ?? {};
    if (!Array.isArray(sections) || sections.length === 0) {
      res.status(400).json({ error: 'At least one extracted reading section is required.' });
      return;
    }

    const jobId = crypto.randomUUID();
    const cadence = getCadenceById(String(cadenceId || CADENCES[0].id));
    const engine: TtsEngineMode = ttsEngine === 'standard' ? 'standard' : 'expressive';
    const cleanSections: ExtractedSection[] = sections.map((s: ExtractedSection, idx: number) => ({
      id: s.id || `sec-${idx + 1}`,
      index: idx,
      heading: String(s.heading || `Section ${idx + 1}`),
      spokenText: String(s.spokenText || '').trim(),
      wordCount: Number(s.wordCount || 0),
      estimatedSeconds: Number(s.estimatedSeconds || 0),
    }));

    const state: SynthesisJobState = {
      jobId,
      title: String(title || 'Study Audio').trim(),
      voiceId: String(voiceId || NARRATORS[0].id),
      accentId: String(accentId || ACCENTS[0].id),
      cadenceId: cadence.id,
      ttsEngine: engine,
      status: 'queued',
      completedSections: 0,
      totalSections: cleanSections.length,
      totalDurationSeconds: 0,
      sections: cleanSections.map((s, idx) => ({
        index: idx,
        heading: s.heading,
        status: 'pending',
        durationSeconds: 0,
        startTimeSeconds: 0,
      })),
    };

    jobs.set(jobId, {
      state,
      sectionWavBuffers: new Map(),
      sectionMp3Buffers: new Map(),
      fullBuffer: null,
      includeHeadings: includeHeadings !== false,
      pauseMs: cadence.pauseMs,
      rawSections: cleanSections,
      createdAtMs: Date.now(),
    });

    void processJobQueue(jobId);

    res.status(201).json(state);
  });

  app.post('/api/jobs/:jobId/resume', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Audio synthesis job not found.' });
      return;
    }
    if (job.state.status === 'processing') {
      res.json(job.state);
      return;
    }
    if (req.body?.ttsEngine === 'standard' || req.body?.ttsEngine === 'expressive') {
      job.state.ttsEngine = req.body.ttsEngine;
    }
    job.state.status = 'queued';
    job.state.error = undefined;
    for (const s of job.state.sections) {
      if (s.status === 'error') {
        s.status = 'pending';
        s.error = undefined;
      }
    }
    void processJobQueue(job.state.jobId);
    res.json(job.state);
  });

  app.get('/api/jobs/:jobId', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Audio synthesis job not found.' });
      return;
    }
    res.json(job.state);
  });

  app.get('/api/jobs/:jobId/section/:index.mp3', async (req, res) => {
    try {
      const job = jobs.get(req.params.jobId);
      const index = parseInt(req.params.index, 10);
      if (!job || Number.isNaN(index)) {
        res.status(404).json({ error: 'Audio section not found.' });
        return;
      }
      let buf = job.sectionMp3Buffers.get(index);
      if (!buf) {
        const wavBuf = job.sectionWavBuffers.get(index);
        if (!wavBuf) {
          res.status(404).json({ error: 'Section audio is not ready yet.' });
          return;
        }
        buf = await convertWavToMp3(wavBuf);
        job.sectionMp3Buffers.set(index, buf);
      }
      sendRangeAwareAudio(req, res, buf, 'audio/mpeg');
    } catch (err) {
      const { status, message } = formatErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/jobs/:jobId/full.mp3', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Audio job not found.' });
      return;
    }
    if (!job.fullBuffer) {
      res.status(409).json({ error: 'Full audio file is still synthesizing.' });
      return;
    }
    const download = req.query.download === '1';
    const filename = download ? `${job.state.title || 'pdf-to-ear-study'}.mp3` : undefined;
    sendRangeAwareAudio(req, res, job.fullBuffer, 'audio/mpeg', filename);
  });

  // Real WhatsApp Bot Webhook using saved BotConfig defaults + caption overrides
  app.get('/api/whatsapp/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN;

    if (mode === 'subscribe' && expectedToken && token === expectedToken) {
      res.status(200).send(challenge);
      return;
    }
    res.status(403).json({ error: 'Webhook verification failed.' });
  });

  app.post('/api/whatsapp/webhook', async (req, res) => {
    const isPt = botConfig.replyLanguage === 'pt-BR';
    try {
      const mediaUrl = req.body?.MediaUrl0 as string | undefined;
      const mediaType = req.body?.MediaContentType0 as string | undefined;
      const bodyText = (req.body?.Body as string | undefined)?.trim() || '';

      if (!mediaUrl && !bodyText) {
        const welcomeMsg = isPt
          ? 'Envie um arquivo PDF de estudos (e opcionalmente escreva uma voz ou sotaque como "Clara Paulista" ou "Arthur Britânico") que eu transformo tudo em áudio natural para você.'
          : 'Send a PDF study document (and optionally write a voice or accent like "British" or "Clara") and I will convert it into natural spoken audio for you.';
        res.type('text/xml').send(
          `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${welcomeMsg}</Message></Response>`
        );
        return;
      }

      if (mediaUrl && mediaType === 'application/pdf') {
        const headers: Record<string, string> = {};
        if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
          const auth = Buffer.from(
            `${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`
          ).toString('base64');
          headers['Authorization'] = `Basic ${auth}`;
        }

        const pdfRes = await fetch(mediaUrl, { headers });
        if (!pdfRes.ok) {
          throw new Error(`Failed to fetch WhatsApp PDF attachment (${pdfRes.status}).`);
        }
        const pdfBuffer = Buffer.from(await pdfRes.arrayBuffer());
        const fastResult = await extractDigitalPdfForNarration({
          pdfBuffer,
          filename: 'whatsapp-study.pdf',
          skipPageNumbers: botConfig.skipPageNumbers,
          skipReferences: botConfig.skipReferences,
        });
        const extracted =
          fastResult.hasSelectableText && fastResult.document
            ? fastResult.document
            : await extractPdfForNarration({
                pdfBuffer,
                filename: 'whatsapp-study.pdf',
                skipPageNumbers: botConfig.skipPageNumbers,
                skipReferences: botConfig.skipReferences,
              });

        const lowerPrompt = bodyText.toLowerCase();
        const matchedAccent =
          ACCENTS.find(
            (a) =>
              lowerPrompt.includes(a.label.toLowerCase().split(' ')[0]) ||
              lowerPrompt.includes(a.labelPt.toLowerCase().split(' ')[0]) ||
              (lowerPrompt.includes('paulista') && a.id === 'pt-br-paulista') ||
              (lowerPrompt.includes('carioca') && a.id === 'pt-br-carioca') ||
              (lowerPrompt.includes('nordest') && a.id === 'pt-br-nordeste')
          )?.id ?? botConfig.defaultAccentId;

        const matchedVoice =
          NARRATORS.find((n) => lowerPrompt.includes(n.name.toLowerCase()))?.id ??
          botConfig.defaultVoiceId;

        const jobId = crypto.randomUUID();
        const cadence = getCadenceById(botConfig.defaultCadenceId);
        const clips = new Array<Buffer>(extracted.sections.length);
        const waConcurrency = botConfig.ttsEngine === 'standard' ? 3 : 1;
        let waCursor = 0;
        let waError: unknown = null;

        const runWaWorker = async () => {
          while (waCursor < extracted.sections.length && !waError) {
            const idx = waCursor++;
            const sec = extracted.sections[idx];
            if (botConfig.ttsEngine === 'expressive' && idx > 0) {
              await new Promise((resolve) => setTimeout(resolve, 1200));
            }
            try {
              clips[idx] = await synthesizeSpeechClip({
                text: sec.spokenText,
                heading: sec.heading,
                includeHeading: botConfig.includeHeadings,
                voiceId: matchedVoice,
                accentId: matchedAccent,
                cadenceId: cadence.id,
                ttsEngine: botConfig.ttsEngine,
              });
            } catch (err) {
              if (!waError) waError = err;
            }
          }
        };

        await Promise.all(
          Array.from(
            { length: Math.min(waConcurrency, Math.max(1, extracted.sections.length)) },
            () => runWaWorker()
          )
        );
        if (waError) throw waError;

        const { mp3Buffer: fullMp3, durationSeconds } = await stitchWavBuffersToMp3(
          clips,
          cadence.pauseMs
        );
        jobs.set(jobId, {
          state: {
            jobId,
            title: extracted.title,
            voiceId: matchedVoice,
            accentId: matchedAccent,
            cadenceId: cadence.id,
            ttsEngine: botConfig.ttsEngine,
            status: 'completed',
            completedSections: extracted.sections.length,
            totalSections: extracted.sections.length,
            totalDurationSeconds: durationSeconds,
            sections: [],
          },
          sectionWavBuffers: new Map(),
          sectionMp3Buffers: new Map(),
          fullBuffer: fullMp3,
          includeHeadings: botConfig.includeHeadings,
          pauseMs: cadence.pauseMs,
          rawSections: extracted.sections,
          createdAtMs: Date.now(),
        });

        const baseUrl =
          process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
        const audioUrl = `${baseUrl}/api/jobs/${jobId}/full.mp3?download=1`;

        const readyBody = isPt
          ? `Seu áudio de estudo "${extracted.title}" está pronto (${extracted.wordCount} palavras).`
          : `Your study audio "${extracted.title}" is ready (${extracted.wordCount} words).`;

        res.type('text/xml').send(
          `<?xml version="1.0" encoding="UTF-8"?><Response><Message><Body>${readyBody}</Body><Media>${audioUrl}</Media></Message></Response>`
        );
        return;
      }

      const attachPrompt = isPt
        ? 'Por favor, anexe um arquivo PDF para que eu possa converter em áudio falado.'
        : 'Please attach a PDF file to convert it into spoken study audio.';
      res.type('text/xml').send(
        `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${attachPrompt}</Message></Response>`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Processing failed.';
      const errPrefix = isPt ? 'Desculpe, não foi possível converter o PDF:' : 'Sorry, could not convert your PDF:';
      res.type('text/xml').send(
        `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${errPrefix} ${msg}</Message></Response>`
      );
    }
  });

  // Ensure unmatched /api/* routes never fall through to Vite/SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Always return structured JSON on /api errors (e.g. multer file-too-large)
  app.use(
    '/api',
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const { status, message } = formatErrorStatus(err);
      res.status(status).json({ error: message });
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const vitePromise = createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Pdf-to-Ear server running on http://0.0.0.0:${port}`);
  });
}

startServer();
