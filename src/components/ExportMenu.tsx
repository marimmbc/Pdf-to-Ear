import { ChevronDown, Download, FileAudio, FileText, Subtitles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  exportFullAudioMp3,
  exportScriptMarkdown,
  exportScriptTxt,
  exportTimestampsSrt,
} from '../lib/export';
import { getCopy } from '../lib/i18n';
import type { ExtractedDocument, SynthesisJobState, UiLanguage } from '../shared/types';

interface ExportMenuProps {
  document: ExtractedDocument;
  job: SynthesisJobState | null;
  uiLang: UiLanguage;
  variant?: 'primary' | 'secondary';
}

export function ExportMenu({
  document: doc,
  job,
  uiLang,
  variant = 'secondary',
}: ExportMenuProps) {
  const t = getCopy(uiLang);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const audioReady = job?.status === 'completed';

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
          variant === 'primary'
            ? 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t.exportMenu.button}</span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            disabled={!audioReady}
            onClick={() => {
              if (!job || !audioReady) return;
              exportFullAudioMp3(job.jobId, doc.title);
              setOpen(false);
            }}
            className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <FileAudio className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">
                {t.exportMenu.audioWav}
              </div>
              <div className="text-[11px] text-slate-500">
                {audioReady ? t.exportMenu.audioWavReady : t.exportMenu.audioWavPending}
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              exportScriptTxt(doc);
              setOpen(false);
            }}
            className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-slate-50"
          >
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">
                {t.exportMenu.scriptTxt}
              </div>
              <div className="text-[11px] text-slate-500">
                {t.exportMenu.scriptTxtSub}
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              exportScriptMarkdown(doc);
              setOpen(false);
            }}
            className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-slate-50"
          >
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">
                {t.exportMenu.scriptMd}
              </div>
              <div className="text-[11px] text-slate-500">
                {t.exportMenu.scriptMdSub}
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!audioReady}
            onClick={() => {
              if (!job || !audioReady) return;
              exportTimestampsSrt(doc, job);
              setOpen(false);
            }}
            className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Subtitles className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">
                {t.exportMenu.subtitlesSrt}
              </div>
              <div className="text-[11px] text-slate-500">
                {audioReady ? t.exportMenu.subtitlesSrtReady : t.exportMenu.audioWavPending}
              </div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
