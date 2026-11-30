import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Edit3,
  FileText,
  Globe,
  Loader2,
  Sparkles,
  Upload,
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import { AudioPlayer } from './components/AudioPlayer';
import { ExportMenu } from './components/ExportMenu';
import { type AppView, Header } from './components/Header';
import { LibraryView } from './components/LibraryView';
import { NarratorStudio } from './components/NarratorStudio';
import { WhatsAppGuide } from './components/WhatsAppGuide';
import { HtmlResponseError, parseApiJson } from './lib/api';
import { formatDuration, formatMinutesEstimate } from './lib/format';
import { getCopy } from './lib/i18n';
import type {
  AccentOption,
  BotConfig,
  CadenceOption,
  ExtractedDocument,
  LibraryEntry,
  NarratorProfile,
  SynthesisJobState,
  TtsEngineMode,
  UiLanguage,
} from './shared/types';

function getInitialUiLang(): UiLanguage {
  try {
    const saved = localStorage.getItem('lectern_ui_lang');
    if (saved === 'pt-BR' || saved === 'en') return saved;
    if (navigator.language.toLowerCase().startsWith('pt')) return 'pt-BR';
  } catch {
    // Ignore storage access errors
  }
  return 'en';
}

async function fileToBase64(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export default function App() {
  const [uiLang, setUiLang] = useState<UiLanguage>(getInitialUiLang);
  const t = getCopy(uiLang);

  const [activeView, setActiveView] = useState<AppView>('studio');
  const [narrators, setNarrators] = useState<NarratorProfile[]>([]);
  const [accents, setAccents] = useState<AccentOption[]>([]);
  const [cadences, setCadences] = useState<CadenceOption[]>([]);

  const [selectedVoiceId, setSelectedVoiceId] = useState('clara-kore');
  const [selectedAccentId, setSelectedAccentId] = useState('auto');
  const [selectedCadenceId, setSelectedCadenceId] = useState('study-lecture');
  const [selectedEngine, setSelectedEngine] = useState<TtsEngineMode>('standard');

  const [inputMode, setInputMode] = useState<'pdf' | 'text'>('pdf');
  const [skipPageNumbers, setSkipPageNumbers] = useState(true);
  const [skipReferences, setSkipReferences] = useState(false);
  const [includeHeadings, setIncludeHeadings] = useState(true);

  const [pastedTitle, setPastedTitle] = useState('');
  const [pastedText, setPastedText] = useState('');

  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const [document, setDocument] = useState<ExtractedDocument | null>(null);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);

  const [job, setJob] = useState<SynthesisJobState | null>(null);
  const [isStartingJob, setIsStartingJob] = useState(false);
  const [jobError, setJobError] = useState<string | null>(null);
  const [activeSectionIndex, setActiveSectionIndex] = useState(0);
  const [seekTrigger, setSeekTrigger] = useState(0);

  const [library, setLibrary] = useState<LibraryEntry[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSetUiLang = (next: UiLanguage) => {
    setUiLang(next);
    try {
      localStorage.setItem('lectern_ui_lang', next);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/voices').then((r) => r.json()),
      fetch('/api/bot/config').then((r) => r.json()),
    ])
      .then(([voicesData, botData]: [{ narrators?: NarratorProfile[]; accents?: AccentOption[]; cadences?: CadenceOption[] }, BotConfig]) => {
        if (!active) return;
        if (Array.isArray(voicesData.narrators)) setNarrators(voicesData.narrators);
        if (Array.isArray(voicesData.accents)) setAccents(voicesData.accents);
        if (Array.isArray(voicesData.cadences)) setCadences(voicesData.cadences);

        if (botData && botData.defaultVoiceId) {
          setSelectedVoiceId(botData.defaultVoiceId);
          setSelectedAccentId(botData.defaultAccentId);
          setSelectedCadenceId(botData.defaultCadenceId);
          setSelectedEngine(botData.ttsEngine || 'standard');
          setSkipPageNumbers(botData.skipPageNumbers);
          setSkipReferences(botData.skipReferences);
          setIncludeHeadings(botData.includeHeadings);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!job || (job.status !== 'queued' && job.status !== 'processing')) {
      return;
    }

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${job.jobId}`);
        if (!res.ok) return;
        const updated = (await res.json()) as SynthesisJobState;
        setJob(updated);

        if (updated.status === 'completed' && document) {
          const voiceName =
            narrators.find((n) => n.id === updated.voiceId)?.name ?? 'Narrator';
          const accentObj = accents.find((a) => a.id === updated.accentId);
          const accentLabel = accentObj
            ? uiLang === 'pt-BR'
              ? accentObj.labelPt
              : accentObj.label
            : 'Natural';
          const cadenceObj = cadences.find((c) => c.id === updated.cadenceId);
          const cadenceLabel = cadenceObj
            ? uiLang === 'pt-BR'
              ? cadenceObj.labelPt
              : cadenceObj.label
            : 'Study';

          setLibrary((prev) => {
            if (prev.some((e) => e.jobId === updated.jobId)) return prev;
            return [
              {
                jobId: updated.jobId,
                title: updated.title,
                filename: document.filename,
                voiceName,
                accentLabel,
                cadenceLabel,
                totalDurationSeconds: updated.totalDurationSeconds,
                wordCount: document.wordCount,
                createdAt: new Date().toISOString(),
                fullAudioUrl: `/api/jobs/${updated.jobId}/full.mp3`,
                sections: document.sections,
                sectionStates: updated.sections,
              },
              ...prev,
            ];
          });
        }
      } catch {
        // Retry next interval
      }
    }, 750);

    return () => clearInterval(timer);
  }, [job, document, narrators, accents, cadences, uiLang]);

  const handleFileUpload = async (file: File) => {
    setExtractError(null);
    setJobError(null);
    setIsExtracting(true);
    setActiveView('studio');

    try {
      const sendMultipart = async () => {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('skipPageNumbers', String(skipPageNumbers));
        formData.append('skipReferences', String(skipReferences));
        const res = await fetch('/api/pdf/extract', {
          method: 'POST',
          body: formData,
        });
        return parseApiJson<{
          status: 'completed' | 'processing';
          document?: ExtractedDocument;
          extractJobId?: string;
        }>(res);
      };

      const sendJsonFallback = async () => {
        const pdfBase64 = await fileToBase64(file);
        const res = await fetch('/api/pdf/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: file.name,
            pdfBase64,
            skipPageNumbers,
            skipReferences,
          }),
        });
        return parseApiJson<{
          status: 'completed' | 'processing';
          document?: ExtractedDocument;
          extractJobId?: string;
        }>(res);
      };

      let initial: {
        status: 'completed' | 'processing';
        document?: ExtractedDocument;
        extractJobId?: string;
      };

      try {
        initial = await sendMultipart();
      } catch (err) {
        if (err instanceof HtmlResponseError) {
          await new Promise((resolve) => setTimeout(resolve, 900));
          await fetch('/api/health', { cache: 'no-store' }).catch(() => {});
          try {
            initial = await sendMultipart();
          } catch (retryErr) {
            if (retryErr instanceof HtmlResponseError) {
              initial = await sendJsonFallback();
            } else {
              throw retryErr;
            }
          }
        } else {
          throw err;
        }
      }

      let extractedDoc = initial.document;

      if (initial.status === 'processing' && initial.extractJobId) {
        for (let attempt = 0; attempt < 90; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          try {
            const pollRes = await fetch(`/api/pdf/extract/${initial.extractJobId}`, {
              cache: 'no-store',
            });
            const pollData = await parseApiJson<{
              status: 'processing' | 'completed' | 'failed';
              document?: ExtractedDocument;
              error?: string;
            }>(pollRes);

            if (pollData.status === 'completed' && pollData.document) {
              extractedDoc = pollData.document;
              break;
            }
            if (pollData.status === 'failed') {
              throw new Error(pollData.error || 'Could not extract content from PDF.');
            }
          } catch (pollErr) {
            if (pollErr instanceof HtmlResponseError && attempt < 85) {
              continue;
            }
            throw pollErr;
          }
        }
      }

      if (!extractedDoc) {
        throw new Error('Timed out while extracting PDF content.');
      }

      setDocument(extractedDoc);
      setJob(null);
      setActiveSectionIndex(0);
    } catch (err) {
      if (err instanceof HtmlResponseError) {
        setExtractError(
          uiLang === 'pt-BR'
            ? 'O servidor estava reiniciando ou respondeu com HTML temporário. Tente enviar o PDF novamente em alguns segundos.'
            : 'The server returned a temporary HTML page while waking up. Please try uploading your PDF again in a few seconds.'
        );
      } else {
        setExtractError(
          err instanceof Error ? err.message : 'PDF extraction failed.'
        );
      }
    } finally {
      setIsExtracting(false);
    }
  };

  const handleTextExtract = async () => {
    if (!pastedText.trim()) return;
    setExtractError(null);
    setJobError(null);
    setIsExtracting(true);

    try {
      const res = await fetch('/api/pdf/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: pastedTitle.trim() || 'Study Notes',
          text: pastedText,
        }),
      });
      const data = await parseApiJson<{
        status?: string;
        document?: ExtractedDocument;
      }>(res);
      const doc = data.document ?? (data as unknown as ExtractedDocument);
      setDocument(doc);
      setJob(null);
      setActiveSectionIndex(0);
    } catch (err) {
      setExtractError(
        err instanceof Error ? err.message : 'Text processing failed.'
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const onFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleFileUpload(file);
    }
    e.target.value = '';
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFileUpload(file);
    }
  };

  const updateSectionText = (sectionId: string, nextText: string) => {
    if (!document) return;
    const updatedSections = document.sections.map((sec) => {
      if (sec.id !== sectionId) return sec;
      const words = nextText.trim().split(/\s+/).filter(Boolean).length;
      return {
        ...sec,
        spokenText: nextText,
        wordCount: words,
        estimatedSeconds: Math.max(4, Math.round((words / 145) * 60)),
      };
    });

    const totalWords = updatedSections.reduce((s, item) => s + item.wordCount, 0);
    const totalSeconds = updatedSections.reduce(
      (s, item) => s + item.estimatedSeconds,
      0
    );

    setDocument({
      ...document,
      wordCount: totalWords,
      estimatedSeconds: totalSeconds,
      sections: updatedSections,
    });
  };

  const handleStartSynthesis = async () => {
    if (!document || document.sections.length === 0) return;
    setJobError(null);
    setIsStartingJob(true);

    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: document.title,
          voiceId: selectedVoiceId,
          accentId: selectedAccentId,
          cadenceId: selectedCadenceId,
          ttsEngine: selectedEngine,
          includeHeadings,
          sections: document.sections,
        }),
      });
      const data = await parseApiJson<SynthesisJobState>(res);
      setJob(data);
      setActiveSectionIndex(0);
    } catch (err) {
      setJobError(
        err instanceof Error ? err.message : 'Failed to start synthesis.'
      );
    } finally {
      setIsStartingJob(false);
    }
  };

  const handleResumeSynthesis = async () => {
    if (!job) return;
    setJobError(null);
    setIsStartingJob(true);

    try {
      const res = await fetch(`/api/jobs/${job.jobId}/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttsEngine: selectedEngine }),
      });
      const data = await parseApiJson<SynthesisJobState>(res);
      setJob(data);
    } catch (err) {
      setJobError(
        err instanceof Error ? err.message : 'Failed to resume synthesis.'
      );
    } finally {
      setIsStartingJob(false);
    }
  };

  const handleLoadFromLibrary = (entry: LibraryEntry) => {
    setDocument({
      title: entry.title,
      filename: entry.filename,
      detectedLanguage: entry.accentLabel,
      pageCountEstimate: 1,
      wordCount: entry.wordCount,
      estimatedSeconds: Math.round(entry.totalDurationSeconds),
      sections: entry.sections,
    });
    setJob({
      jobId: entry.jobId,
      title: entry.title,
      voiceId: selectedVoiceId,
      accentId: selectedAccentId,
      cadenceId: selectedCadenceId,
      ttsEngine: selectedEngine,
      status: 'completed',
      completedSections: entry.sections.length,
      totalSections: entry.sections.length,
      totalDurationSeconds: entry.totalDurationSeconds,
      sections: entry.sectionStates,
    });
    setActiveSectionIndex(0);
    setActiveView('studio');
  };

  const selectedNarrator = narrators.find((n) => n.id === selectedVoiceId);
  const selectedAccent = accents.find((a) => a.id === selectedAccentId);
  const selectedAccentDisplay = selectedAccent
    ? uiLang === 'pt-BR'
      ? selectedAccent.labelPt
      : selectedAccent.label
    : 'Natural';

  const isSynthesizing =
    isStartingJob || job?.status === 'queued' || job?.status === 'processing';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={onFileInputChange}
        className="hidden"
      />

      <Header
        activeView={activeView}
        onSelectView={setActiveView}
        onTriggerUpload={() => fileInputRef.current?.click()}
        libraryCount={library.length}
        uiLang={uiLang}
      />

      {/* Clean workspace language bar */}
      <div className="mx-auto flex max-w-7xl items-center justify-end px-6 pt-5 lg:px-8">
        <div className="inline-flex items-center gap-2">
          <Globe className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          <span className="text-xs font-medium text-slate-500">
            {t.workspaceBar.languageLabel}
          </span>
          <div className="inline-flex items-center rounded-lg bg-slate-200/70 p-0.5">
            <button
              type="button"
              onClick={() => handleSetUiLang('en')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                uiLang === 'en'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => handleSetUiLang('pt-BR')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                uiLang === 'pt-BR'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Português (Brasil)
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-6 py-6 lg:px-8 lg:py-8">
        {activeView === 'narrators' && (
          <div className="mx-auto max-w-5xl space-y-6">
            <div>
              <h1 className="font-serif text-3xl font-semibold tracking-tight text-slate-900 text-balance">
                {t.narratorsPage.title}
              </h1>
              <p className="mt-2 max-w-2xl text-base text-slate-600">
                {t.narratorsPage.subtitle}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <NarratorStudio
                narrators={narrators}
                accents={accents}
                cadences={cadences}
                selectedVoiceId={selectedVoiceId}
                selectedAccentId={selectedAccentId}
                selectedCadenceId={selectedCadenceId}
                selectedEngine={selectedEngine}
                onSelectVoice={setSelectedVoiceId}
                onSelectAccent={setSelectedAccentId}
                onSelectCadence={setSelectedCadenceId}
                onSelectEngine={setSelectedEngine}
                uiLang={uiLang}
                mode="showcase"
                onGoToStudio={() => setActiveView('studio')}
              />
            </div>
          </div>
        )}

        {activeView === 'library' && (
          <LibraryView
            entries={library}
            onLoadEntry={handleLoadFromLibrary}
            onRemoveEntry={(id) =>
              setLibrary((prev) => prev.filter((item) => item.jobId !== id))
            }
            onGoToStudio={() => setActiveView('studio')}
            uiLang={uiLang}
          />
        )}

        {activeView === 'whatsapp' && (
          <WhatsAppGuide
            narrators={narrators}
            accents={accents}
            cadences={cadences}
            uiLang={uiLang}
            onApplyToStudio={(cfg) => {
              setSelectedVoiceId(cfg.voiceId);
              setSelectedAccentId(cfg.accentId);
              setSelectedCadenceId(cfg.cadenceId);
              setSelectedEngine(cfg.ttsEngine);
              setSkipPageNumbers(cfg.skipPageNumbers);
              setSkipReferences(cfg.skipReferences);
              setIncludeHeadings(cfg.includeHeadings);
            }}
          />
        )}

        {activeView === 'studio' && (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            {/* Left Stage: PDF Upload & Reading Script */}
            <section className="space-y-6 lg:col-span-7">
              {!document ? (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-serif text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl text-balance">
                      {t.hero.title}
                    </h1>
                    <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600">
                      {t.hero.subtitle}
                    </p>
                  </div>

                  {/* Mode Switcher */}
                  <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
                    <button
                      type="button"
                      onClick={() => setInputMode('pdf')}
                      className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        inputMode === 'pdf'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.input.pdfTab}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputMode('text')}
                      className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        inputMode === 'text'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.input.textTab}
                    </button>
                  </div>

                  {inputMode === 'pdf' ? (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={onDrop}
                      className={`rounded-xl border-2 border-dashed bg-white p-10 text-center transition-colors ${
                        isDragging
                          ? 'border-blue-700 bg-blue-50/40'
                          : 'border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      {isExtracting ? (
                        <div className="py-6">
                          <Loader2
                            className="mx-auto h-8 w-8 animate-spin text-blue-700"
                            aria-hidden="true"
                          />
                          <h2 className="mt-4 font-serif text-xl font-semibold text-slate-900">
                            {t.input.readingPdf}
                          </h2>
                          <p className="mt-1.5 text-sm text-slate-600">
                            {t.input.readingSub}
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700">
                            <FileText className="h-6 w-6" aria-hidden="true" />
                          </div>
                          <h2 className="mt-4 font-serif text-xl font-semibold text-slate-900">
                            {t.input.dropTitle}
                          </h2>
                          <p className="mt-1.5 text-sm text-slate-600">
                            {t.input.dropSub}
                          </p>

                          <div className="mt-6 flex justify-center">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 min-h-[44px]"
                            >
                              <Upload className="h-4 w-4" aria-hidden="true" />
                              <span>{t.input.choosePdf}</span>
                            </button>
                          </div>

                          <div className="mt-8 flex flex-wrap items-center justify-center gap-6 border-t border-slate-100 pt-5 text-xs text-slate-600">
                            <label className="inline-flex cursor-pointer items-center gap-2">
                              <input
                                type="checkbox"
                                checked={skipPageNumbers}
                                onChange={(e) => setSkipPageNumbers(e.target.checked)}
                                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                              />
                              <span>{t.input.skipPageNumbers}</span>
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-2">
                              <input
                                type="checkbox"
                                checked={skipReferences}
                                onChange={(e) => setSkipReferences(e.target.checked)}
                                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                              />
                              <span>{t.input.skipReferences}</span>
                            </label>
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                      <div>
                        <label
                          htmlFor="pasted-title"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          {t.input.docTitleLabel}
                        </label>
                        <input
                          id="pasted-title"
                          type="text"
                          value={pastedTitle}
                          onChange={(e) => setPastedTitle(e.target.value)}
                          placeholder={t.input.docTitlePlaceholder}
                          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="pasted-text"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          {t.input.notesLabel}
                        </label>
                        <textarea
                          id="pasted-text"
                          rows={9}
                          value={pastedText}
                          onChange={(e) => setPastedText(e.target.value)}
                          placeholder={t.input.notesPlaceholder}
                          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        />
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={isExtracting || !pastedText.trim()}
                          onClick={() => void handleTextExtract()}
                          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300 min-h-[44px]"
                        >
                          {isExtracting ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              <span>{t.input.structuring}</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="h-4 w-4" aria-hidden="true" />
                              <span>{t.input.prepareScript}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {extractError && (
                    <div
                      role="alert"
                      className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{extractError}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <h1 className="font-serif text-2xl font-semibold tracking-tight text-slate-900 text-balance">
                          {document.title}
                        </h1>
                        <p className="mt-1.5 text-xs text-slate-500">
                          <span>{document.detectedLanguage}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {document.pageCountEstimate}{' '}
                            {document.pageCountEstimate === 1
                              ? t.script.pageSingular
                              : t.script.pagePlural}
                          </span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {document.wordCount.toLocaleString()} {t.script.words}
                          </span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatMinutesEstimate(document.estimatedSeconds)} {t.script.estAudio}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <ExportMenu
                          document={document}
                          job={job}
                          uiLang={uiLang}
                          variant="primary"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setDocument(null);
                            setJob(null);
                            setExtractError(null);
                            setJobError(null);
                          }}
                          className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline underline-offset-4 whitespace-nowrap"
                        >
                          {t.script.replacePdf}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                      <h2 className="font-serif text-lg font-semibold text-slate-900">
                        {t.script.readingScript} ({document.sections.length}{' '}
                        {document.sections.length === 1
                          ? t.script.sectionSingular
                          : t.script.sectionPlural}
                        )
                      </h2>
                      <span className="text-xs text-slate-500">{t.script.editHint}</span>
                    </div>

                    {document.sections.map((section, idx) => {
                      const secJobState = job?.sections[idx];
                      const isPlayingHere =
                        job && activeSectionIndex === idx && secJobState?.status === 'ready';
                      const isEditing = editingSectionId === section.id;

                      return (
                        <article
                          key={section.id}
                          className={`rounded-xl border p-5 transition-colors ${
                            isPlayingHere
                              ? 'border-blue-300 bg-blue-50/50'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 text-xs text-slate-500">
                                <span className="font-mono tabular-nums font-medium text-slate-700">
                                  {String(idx + 1).padStart(2, '0')}.
                                </span>
                                <span className="font-mono tabular-nums">
                                  {section.wordCount} {t.script.words}
                                </span>
                                {secJobState?.status === 'ready' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-emerald-700 font-medium">
                                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      {formatDuration(secJobState.durationSeconds)}
                                    </span>
                                  </>
                                )}
                                {secJobState?.status === 'synthesizing' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                      {t.script.narrating}
                                    </span>
                                  </>
                                )}
                              </div>
                              <h3 className="mt-1 text-base font-semibold text-slate-900">
                                {section.heading}
                              </h3>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {!job && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingSectionId(isEditing ? null : section.id)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                                >
                                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>{isEditing ? t.script.done : t.script.edit}</span>
                                </button>
                              )}

                              {secJobState?.status === 'ready' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveSectionIndex(idx);
                                    setSeekTrigger((n) => n + 1);
                                  }}
                                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap ${
                                    isPlayingHere
                                      ? 'bg-blue-700 text-white'
                                      : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <span>{isPlayingHere ? t.script.active : t.script.jumpHere}</span>
                                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>

                          {isEditing ? (
                            <textarea
                              rows={5}
                              value={section.spokenText}
                              onChange={(e) =>
                                updateSectionText(section.id, e.target.value)
                              }
                              className="mt-3 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-800 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                            />
                          ) : (
                            <p className="mt-2.5 text-sm leading-relaxed text-slate-700">
                              {section.spokenText}
                            </p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Right Control & Player Deck */}
            <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-5">
              {job && document && (
                <AudioPlayer
                  document={document}
                  job={job}
                  activeSectionIndex={activeSectionIndex}
                  seekTrigger={seekTrigger}
                  onActiveSectionChange={setActiveSectionIndex}
                  voiceLabel={selectedNarrator?.name ?? 'Narrator'}
                  accentLabel={selectedAccentDisplay}
                  uiLang={uiLang}
                />
              )}

              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="font-serif text-xl font-semibold text-slate-900">
                      {t.studioRight.voiceAndAccent}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {t.studioRight.voiceSub}
                    </p>
                  </div>
                </div>

                <NarratorStudio
                  narrators={narrators}
                  accents={accents}
                  cadences={cadences}
                  selectedVoiceId={selectedVoiceId}
                  selectedAccentId={selectedAccentId}
                  selectedCadenceId={selectedCadenceId}
                  selectedEngine={selectedEngine}
                  onSelectVoice={setSelectedVoiceId}
                  onSelectAccent={setSelectedAccentId}
                  onSelectCadence={setSelectedCadenceId}
                  onSelectEngine={setSelectedEngine}
                  uiLang={uiLang}
                  mode="compact"
                />

                <div className="border-t border-slate-100 pt-4">
                  <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-700">
                    <span className="font-medium">{t.studioRight.speakHeadings}</span>
                    <input
                      type="checkbox"
                      checked={includeHeadings}
                      onChange={(e) => setIncludeHeadings(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                  </label>
                </div>

                {jobError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{jobError}</span>
                  </div>
                )}

                {job?.status === 'failed' && job.error && (
                  <div
                    role="alert"
                    className="space-y-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{job.error}</span>
                    </div>
                    {job.completedSections > 0 && (
                      <button
                        type="button"
                        disabled={isSynthesizing}
                        onClick={() => void handleResumeSynthesis()}
                        className="inline-flex items-center justify-center rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100"
                      >
                        {t.studioRight.resumeRemaining} ({job.completedSections}/
                        {job.totalSections})
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  disabled={!document || isSynthesizing}
                  onClick={() => void handleStartSynthesis()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 min-h-[46px]"
                >
                  {isSynthesizing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>
                        {t.studioRight.generatingAudio} ({job?.completedSections ?? 0}/
                        {job?.totalSections ?? document?.sections.length ?? 0})
                      </span>
                    </>
                  ) : job?.status === 'completed' ? (
                    <span>{t.studioRight.regenerateVoice}</span>
                  ) : (
                    <span>{t.studioRight.generateAudio}</span>
                  )}
                </button>
              </div>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
