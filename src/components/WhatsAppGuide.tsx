import { Check, Copy, Loader2, MessageSquare, Save, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { parseApiJson } from '../lib/api';
import { getCopy } from '../lib/i18n';
import type {
  AccentOption,
  BotConfig,
  CadenceOption,
  NarratorProfile,
  TtsEngineMode,
  UiLanguage,
} from '../shared/types';
import { NarratorStudio } from './NarratorStudio';

interface WhatsAppGuideProps {
  narrators: NarratorProfile[];
  accents: AccentOption[];
  cadences: CadenceOption[];
  uiLang: UiLanguage;
  onApplyToStudio: (config: {
    voiceId: string;
    accentId: string;
    cadenceId: string;
    ttsEngine: TtsEngineMode;
    skipPageNumbers: boolean;
    skipReferences: boolean;
    includeHeadings: boolean;
  }) => void;
}

export function WhatsAppGuide({
  narrators,
  accents,
  cadences,
  uiLang,
  onApplyToStudio,
}: WhatsAppGuideProps) {
  const t = getCopy(uiLang);
  const [copied, setCopied] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [config, setConfig] = useState<BotConfig>({
    defaultVoiceId: narrators[0]?.id ?? 'clara-kore',
    defaultAccentId: 'auto',
    defaultCadenceId: cadences[0]?.id ?? 'study-lecture',
    ttsEngine: 'standard',
    skipPageNumbers: true,
    skipReferences: false,
    includeHeadings: true,
    replyLanguage: uiLang,
    updatedAt: '',
  });

  const webhookUrl = `${window.location.origin}/api/whatsapp/webhook`;

  useEffect(() => {
    let active = true;
    fetch('/api/bot/config')
      .then((res) => res.json())
      .then((data: BotConfig) => {
        if (!active) return;
        setConfig(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    setIsSaving(true);
    setSaveNotice(null);
    setSaveError(null);
    try {
      const res = await fetch('/api/bot/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const data = await parseApiJson<BotConfig>(res);
      setConfig(data);
      setSaveNotice(t.botConfig.savedNotice);
      setTimeout(() => setSaveNotice(null), 3000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-slate-900 text-balance">
          {t.botConfig.title}
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-slate-600">
          {t.botConfig.subtitle}
        </p>
      </div>

      {/* Bot Voice Profile & TTS API Configuration Menu */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <SlidersHorizontal className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <h2>{t.botConfig.menuHeading}</h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">{t.botConfig.menuSub}</p>
          </div>

          <button
            type="button"
            onClick={() => {
              onApplyToStudio({
                voiceId: config.defaultVoiceId,
                accentId: config.defaultAccentId,
                cadenceId: config.defaultCadenceId,
                ttsEngine: config.ttsEngine,
                skipPageNumbers: config.skipPageNumbers,
                skipReferences: config.skipReferences,
                includeHeadings: config.includeHeadings,
              });
              setSaveNotice(t.botConfig.appliedNotice);
              setTimeout(() => setSaveNotice(null), 2500);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 min-h-[38px]"
          >
            {t.botConfig.applyToStudio}
          </button>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Loading configuration...</span>
          </div>
        ) : (
          <>
            <NarratorStudio
              narrators={narrators}
              accents={accents}
              cadences={cadences}
              selectedVoiceId={config.defaultVoiceId}
              selectedAccentId={config.defaultAccentId}
              selectedCadenceId={config.defaultCadenceId}
              selectedEngine={config.ttsEngine}
              onSelectVoice={(id) => setConfig((c) => ({ ...c, defaultVoiceId: id }))}
              onSelectAccent={(id) => setConfig((c) => ({ ...c, defaultAccentId: id }))}
              onSelectCadence={(id) => setConfig((c) => ({ ...c, defaultCadenceId: id }))}
              onSelectEngine={(engine) => setConfig((c) => ({ ...c, ttsEngine: engine }))}
              uiLang={uiLang}
              mode="showcase"
            />

            {/* Bot Reply Language & PDF Extraction Options */}
            <div className="grid grid-cols-1 gap-6 border-t border-slate-100 pt-6 md:grid-cols-2">
              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  {t.botConfig.replyLanguageLabel}
                </span>
                <div className="mt-2 inline-flex rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, replyLanguage: 'en' }))}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      config.replyLanguage === 'en'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.botConfig.replyEn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, replyLanguage: 'pt-BR' }))}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      config.replyLanguage === 'pt-BR'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.botConfig.replyPt}
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 text-xs text-slate-700">
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={config.includeHeadings}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, includeHeadings: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>{t.botConfig.speakHeadings}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={config.skipPageNumbers}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, skipPageNumbers: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>{t.botConfig.skipPages}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={config.skipReferences}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, skipReferences: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>{t.botConfig.skipRefs}</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
              <div className="text-xs">
                {saveNotice && (
                  <span className="font-medium text-emerald-700">{saveNotice}</span>
                )}
                {saveError && (
                  <span className="font-medium text-red-600">{saveError}</span>
                )}
              </div>

              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300 whitespace-nowrap min-h-[44px]"
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{isSaving ? t.botConfig.saving : t.botConfig.saveButton}</span>
              </button>
            </div>
          </>
        )}
      </section>

      {/* Live Webhook URL Panel */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
          <MessageSquare className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>{t.botConfig.webhookHeading}</span>
        </div>
        <p className="mt-1 text-xs text-slate-500">{t.botConfig.webhookSub}</p>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <code className="flex-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-800">
            {webhookUrl}
          </code>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.botConfig.copied}</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.botConfig.copyUrl}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 3-Step Setup Instructions */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <p className="font-mono text-xs font-medium text-blue-700">01</p>
          <h3 className="mt-2 font-serif text-lg font-semibold text-slate-900">
            {t.botConfig.step1Title}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {t.botConfig.step1Body}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <p className="font-mono text-xs font-medium text-blue-700">02</p>
          <h3 className="mt-2 font-serif text-lg font-semibold text-slate-900">
            {t.botConfig.step2Title}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {t.botConfig.step2Body}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <p className="font-mono text-xs font-medium text-blue-700">03</p>
          <h3 className="mt-2 font-serif text-lg font-semibold text-slate-900">
            {t.botConfig.step3Title}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {t.botConfig.step3Body}
          </p>
        </div>
      </div>
    </div>
  );
}
