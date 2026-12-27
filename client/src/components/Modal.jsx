import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export default function Modal({ open, onClose, title, subtitle, size = 'md', dark = false, children }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sizes = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
      />
      <div
        className={`relative w-full ${sizes[size]} max-h-[90vh] flex flex-col rounded-2xl shadow-float animate-slide-in overflow-hidden border ${
          dark ? 'bg-kitchen-surface border-kitchen-border text-slate-100' : 'bg-white border-cream-200 text-ink-900'
        }`}
      >
        <div
          className={`flex items-start justify-between gap-4 px-6 py-4 border-b ${
            dark ? 'border-kitchen-border' : 'border-cream-200'
          }`}
        >
          <div>
            <h3 className="text-lg font-bold tracking-tight">{title}</h3>
            {subtitle && (
              <p className={`text-xs mt-0.5 ${dark ? 'text-slate-400' : 'text-ink-400'}`}>{subtitle}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors ${
              dark ? 'text-slate-400 hover:bg-kitchen-elevated hover:text-white' : 'text-ink-400 hover:bg-cream-100 hover:text-ink-900'
            }`}
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto scrollbar-thin px-6 py-5 flex-1">{children}</div>
      </div>
    </div>,
    document.body
  );
}
