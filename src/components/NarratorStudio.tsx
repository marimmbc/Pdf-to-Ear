import { Check, Loader2, Play, Square, Volume2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { parseApiJson } from '../lib/api';
import { getCopy } from '../lib/i18n';
import type {
  AccentOption,
  CadenceOption,
  NarratorProfile,
  TtsEngineMode,
  UiLanguage,
} from '../shared/types';

interface NarratorStudioProps {
  narrators: NarratorProfile[];
  accents: AccentOption[];
  cadences: CadenceOption[];
  selectedVoiceId: string;
  selectedAccentId: string;
  selectedCadenceId: string;
  selectedEngine: TtsEngineMode;
  onSelectVoice: (id: string) => void;
  onSelectAccent: (id: string) => void;
  onSelectCadence: (id: string) => void;
  onSelectEngine: (engine: TtsEngineMode) => void;
  uiLang: UiLanguage;
  mode: 'compact' | 'showcase';
  onGoToStudio?: () => void;
}

export function NarratorStudio({
  narrators,
  accents,
  cadences,
  selectedVoiceId,
  selectedAccentId,
  selectedCadenceId,
  selectedEngine,
  onSelectVoice,
  onSelectAccent,
  onSelectCadence,
  onSelectEngine,
  uiLang,
  mode,
  onGoToStudio,
}: NarratorStudioProps) {
  const t = getCopy(uiLang);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const isPt = uiLang === 'pt-BR';

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPreviewingId(null);
  };

  const handlePreview = async (voiceId: string) => {
    if (previewingId === voiceId) {
      stopPreview();
      return;
    }

    stopPreview();
    setPreviewError(null);
    setLoadingPreviewId(voiceId);

    try {
      const res = await fetch('/api/voices/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceId,
          accentId: selectedAccentId,
          cadenceId: selectedCadenceId,
          ttsEngine: selectedEngine,
        }),
      });
      const data = await parseApiJson<{ mimeType: string; audioBase64: string }>(res);

      const audio = new Audio(`data:${data.mimeType};base64,${data.audioBase64}`);
      audioRef.current = audio;
      setPreviewingId(voiceId);
      audio.onended = () => setPreviewingId(null);
      audio.onerror = () => setPreviewingId(null);
      await audio.play();
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Preview playback failed.');
      setPreviewingId(null);
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const selectedNarrator = narrators.find((n) => n.id === selectedVoiceId);
  const selectedAccent = accents.find((a) => a.id === selectedAccentId);

  return (
    <div className="space-y-5">
      {/* Accent & Cadence selectors */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`accent-select-${mode}`}
            className="block text-xs font-semibold text-slate-700"
          >
            {t.narratorStudio.accentLabel}
          </label>
          <select
            id={`accent-select-${mode}`}
            value={selectedAccentId}
            onChange={(e) => onSelectAccent(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 min-h-[42px]"
          >
            {accents.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {isPt ? `${acc.labelPt} — ${acc.regionPt}` : `${acc.label} — ${acc.region}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`cadence-select-${mode}`}
            className="block text-xs font-semibold text-slate-700"
          >
            {t.narratorStudio.cadenceLabel}
          </label>
          <select
            id={`cadence-select-${mode}`}
            value={selectedCadenceId}
            onChange={(e) => onSelectCadence(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 min-h-[42px]"
          >
            {cadences.map((cad) => (
              <option key={cad.id} value={cad.id}>
                {isPt ? cad.labelPt : cad.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Speech API Engine Selector */}
      <div>
        <span className="block text-xs font-semibold text-slate-700">
          {t.narratorStudio.engineLabel}
        </span>
        <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onSelectEngine('expressive')}
            className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors min-h-[40px] ${
              selectedEngine === 'expressive'
                ? 'border-blue-700 bg-blue-50/50 font-semibold text-blue-900'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >
            {t.narratorStudio.engineExpressive}
          </button>
          <button
            type="button"
            onClick={() => onSelectEngine('standard')}
            className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors min-h-[40px] ${
              selectedEngine === 'standard'
                ? 'border-blue-700 bg-blue-50/50 font-semibold text-blue-900'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >
            {t.narratorStudio.engineStandard}
          </button>
        </div>
      </div>

      {/* Selected cadence prose note */}
      <p className="text-xs text-slate-600">
        {isPt
          ? cadences.find((c) => c.id === selectedCadenceId)?.descriptionPt
          : cadences.find((c) => c.id === selectedCadenceId)?.description}
      </p>

      {/* Narrator selection list */}
      <div>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700">
            {t.narratorStudio.chooseNarrator}
          </span>
          <span className="text-xs text-slate-500">
            {t.narratorStudio.previewHint}
          </span>
        </div>

        <div
          className={
            mode === 'showcase'
              ? 'grid grid-cols-1 gap-3 md:grid-cols-2'
              : 'divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white'
          }
        >
          {narrators.map((narrator) => {
            const isSelected = narrator.id === selectedVoiceId;
            const isPreviewing = previewingId === narrator.id;
            const isLoading = loadingPreviewId === narrator.id;

            return (
              <div
                key={narrator.id}
                onClick={() => onSelectVoice(narrator.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectVoice(narrator.id);
                  }
                }}
                className={`flex cursor-pointer items-center justify-between gap-4 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                  mode === 'showcase'
                    ? `rounded-xl border p-5 ${
                        isSelected
                          ? 'border-blue-700 bg-blue-50/40'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`
                    : `px-4 py-3.5 first:rounded-t-xl last:rounded-b-xl ${
                        isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                      }`
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {narrator.name}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-xs font-medium text-slate-600">
                      {isPt ? narrator.rolePt : narrator.role}
                    </span>
                    {isSelected && (
                      <Check
                        className="h-4 w-4 shrink-0 text-blue-700"
                        aria-label="Selected narrator"
                      />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {mode === 'showcase'
                      ? isPt
                        ? narrator.toneDescriptionPt
                        : narrator.toneDescription
                      : isPt
                        ? narrator.characterPt
                        : narrator.character}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handlePreview(narrator.id);
                  }}
                  disabled={isLoading}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                    isPreviewing
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {isLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : isPreviewing ? (
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                  )}
                  <span>
                    {isPreviewing
                      ? t.narratorStudio.stop
                      : isLoading
                        ? t.narratorStudio.loading
                        : t.narratorStudio.preview}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {previewError && (
          <p className="mt-2 text-xs text-red-600">{previewError}</p>
        )}
      </div>

      {mode === 'showcase' && onGoToStudio && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-6 py-4">
          <div className="flex items-center gap-3 text-sm text-slate-700">
            <Volume2 className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
            <span>
              {t.narratorStudio.selectedPrefix}{' '}
              <strong className="font-semibold text-slate-900">
                {selectedNarrator?.name}
              </strong>{' '}
              {t.narratorStudio.withWord}{' '}
              <strong className="font-semibold text-slate-900">
                {isPt ? selectedAccent?.labelPt : selectedAccent?.label}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToStudio}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {t.narratorStudio.useInStudio}
          </button>
        </div>
      )}
    </div>
  );
}
