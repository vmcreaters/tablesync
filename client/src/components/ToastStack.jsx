import React from 'react';
import { AlertTriangle, Bell, CheckCircle2, Info, X } from 'lucide-react';
import { useRealtime } from '../context/RealtimeContext';

export default function ToastStack({ dark = false }) {
  const { toasts, dismissToast } = useRealtime();
  if (!toasts.length) return null;

  const iconMap = {
    success: <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />,
    warning: <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />,
    urgent: <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 animate-pulse" />,
    info: <Bell className="w-5 h-5 text-blue-500 shrink-0" />,
  };

  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2.5 w-[340px] max-w-[calc(100vw-2.5rem)] pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-float animate-slide-in-right ${
            dark
              ? 'bg-kitchen-elevated border-kitchen-border text-slate-100'
              : 'bg-white border-cream-300 text-ink-900'
          } ${t.severity === 'urgent' ? 'ring-2 ring-rose-500/40' : ''}`}
        >
          {iconMap[t.severity] || <Info className="w-5 h-5 text-brand-500 shrink-0" />}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-tight">{t.title}</p>
            {t.message && (
              <p className={`text-xs mt-1 leading-snug ${dark ? 'text-slate-300' : 'text-ink-600'}`}>{t.message}</p>
            )}
          </div>
          <button
            onClick={() => dismissToast(t.id)}
            className={`p-0.5 rounded ${dark ? 'text-slate-400 hover:text-white' : 'text-ink-400 hover:text-ink-900'}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
