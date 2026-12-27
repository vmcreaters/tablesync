import React, { useEffect, useRef, useState } from 'react';
import { Palette, Check } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export default function ThemeSwitcher({ dark = false, compact = false }) {
  const { themeId, setThemeId, activeTheme, themes } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {themes.map((t) => {
          const active = t.id === themeId;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setThemeId(t.id)}
              title={`${t.name} — ${t.desc}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-all ${
                active
                  ? 'border-brand-500 bg-brand-50 text-brand-700 ring-2 ring-brand-500/20'
                  : 'border-cream-200 bg-white text-ink-600 hover:border-cream-300'
              }`}
            >
              <span className="flex -space-x-1">
                {t.swatches.map((hex) => (
                  <span
                    key={hex}
                    className="w-2.5 h-2.5 rounded-full border border-white/80"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </span>
              <span>{t.name}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
          dark
            ? 'border-kitchen-border bg-kitchen-elevated text-slate-200 hover:bg-slate-700'
            : 'border-cream-200 bg-white text-ink-800 hover:bg-cream-100'
        }`}
        title="Switch restaurant theme"
        aria-label="Switch theme"
      >
        <Palette className="w-4 h-4 text-brand-500" />
        <span className="hidden xl:inline">{activeTheme.name}</span>
      </button>

      {open && (
        <div
          className={`absolute right-0 mt-2 w-72 rounded-2xl border shadow-float z-50 overflow-hidden animate-slide-in ${
            dark ? 'bg-kitchen-surface border-kitchen-border text-slate-100' : 'bg-white border-cream-200 text-ink-900'
          }`}
        >
          <div className={`px-4 py-3 border-b ${dark ? 'border-kitchen-border' : 'border-cream-200'}`}>
            <p className="text-xs font-bold">Restaurant Theme</p>
            <p className={`text-[11px] ${dark ? 'text-slate-400' : 'text-ink-400'}`}>
              Applies instantly across every dashboard
            </p>
          </div>
          <div className="p-2 space-y-1">
            {themes.map((t) => {
              const active = t.id === themeId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setThemeId(t.id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-all ${
                    active
                      ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-500/40'
                      : dark
                      ? 'hover:bg-kitchen-elevated text-slate-200'
                      : 'hover:bg-cream-100 text-ink-800'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex -space-x-1.5 shrink-0">
                      {t.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="w-4 h-4 rounded-full border-2 border-white shadow-sm"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold flex items-center gap-1.5">
                        <span>{t.name}</span>
                        <span
                          className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded ${
                            t.mode === 'dark' ? 'bg-slate-800 text-slate-200' : 'bg-cream-200 text-ink-700'
                          }`}
                        >
                          {t.mode}
                        </span>
                      </p>
                      <p className={`text-[11px] truncate ${dark ? 'text-slate-400' : 'text-ink-400'}`}>{t.desc}</p>
                    </div>
                  </div>
                  {active && <Check className="w-4 h-4 text-brand-500 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
