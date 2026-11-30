import { Download, FileAudio, Play, Trash2 } from 'lucide-react';
import { formatDuration } from '../lib/format';
import { getCopy } from '../lib/i18n';
import type { LibraryEntry, UiLanguage } from '../shared/types';

interface LibraryViewProps {
  entries: LibraryEntry[];
  onLoadEntry: (entry: LibraryEntry) => void;
  onRemoveEntry: (jobId: string) => void;
  onGoToStudio: () => void;
  uiLang: UiLanguage;
}

export function LibraryView({
  entries,
  onLoadEntry,
  onRemoveEntry,
  onGoToStudio,
  uiLang,
}: LibraryViewProps) {
  const t = getCopy(uiLang);
  const wordsLabel = t.script.words;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-slate-900">
            {t.library.title}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">{t.library.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onGoToStudio}
          className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
        >
          {t.library.newReading}
        </button>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <FileAudio className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <h2 className="mt-4 font-serif text-xl font-semibold text-slate-900">
            {t.library.emptyTitle}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            {t.library.emptyBody}
          </p>
          <button
            type="button"
            onClick={onGoToStudio}
            className="mt-6 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
          >
            {t.library.openStudio}
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {entries.map((entry) => (
            <div
              key={entry.jobId}
              className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold text-slate-900">
                  {entry.title}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  <span>{entry.voiceName}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{entry.accentLabel}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatDuration(entry.totalDurationSeconds)}
                  </span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {entry.wordCount.toLocaleString()} {wordsLabel}
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onLoadEntry(entry)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap min-h-[38px]"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.library.openListen}</span>
                </button>

                <a
                  href={`${entry.fullAudioUrl}?download=1`}
                  download
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap min-h-[38px]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.library.wav}</span>
                </a>

                <button
                  type="button"
                  onClick={() => onRemoveEntry(entry.jobId)}
                  aria-label={`Remove ${entry.title}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
