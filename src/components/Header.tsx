import { Upload } from 'lucide-react';
import { getCopy } from '../lib/i18n';
import type { UiLanguage } from '../shared/types';

export type AppView = 'studio' | 'narrators' | 'library' | 'whatsapp';

interface HeaderProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  onTriggerUpload: () => void;
  libraryCount: number;
  uiLang: UiLanguage;
}

export function Header({
  activeView,
  onSelectView,
  onTriggerUpload,
  libraryCount,
  uiLang,
}: HeaderProps) {
  const t = getCopy(uiLang);

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'studio', label: t.nav.studio },
    { id: 'narrators', label: t.nav.narrators },
    {
      id: 'library',
      label: libraryCount > 0 ? `${t.nav.library} (${libraryCount})` : t.nav.library,
    },
    { id: 'whatsapp', label: t.nav.botConfig },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('studio')}
          className="font-serif text-xl font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          Pdf-to-Ear
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
                  isActive
                    ? 'text-slate-900 font-semibold underline decoration-blue-700 decoration-2 underline-offset-8'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.nav.uploadPdf}</span>
          </button>
        </div>
      </div>

      {/* Compact mobile nav bar */}
      <nav className="flex md:hidden items-center gap-5 overflow-x-auto border-t border-slate-100 px-6 py-2.5 text-xs font-medium">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 ${
                isActive ? 'text-blue-700 font-semibold' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
