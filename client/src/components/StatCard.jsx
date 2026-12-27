import React from 'react';

export default function StatCard({ label, value, sublabel, icon: Icon, tone = 'neutral', onClick }) {
  const tones = {
    neutral: 'bg-cream-100 text-ink-800',
    brand: 'bg-brand-50 text-brand-600',
    green: 'bg-emerald-50 text-emerald-600',
    blue: 'bg-blue-50 text-blue-600',
    orange: 'bg-orange-50 text-orange-600',
    rose: 'bg-rose-50 text-rose-600',
    amber: 'bg-amber-50 text-amber-600',
    violet: 'bg-violet-50 text-violet-600',
  };

  return (
    <div
      onClick={onClick}
      className={`group bg-white border border-cream-200 rounded-2xl p-4 sm:p-5 shadow-card animate-card-pop hover-lift ${
        onClick ? 'cursor-pointer hover:border-brand-500/40' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-ink-400 uppercase tracking-wider truncate">{label}</p>
          <p className="mt-1.5 text-2xl sm:text-[26px] font-bold font-display text-ink-900 leading-none">{value}</p>
          {sublabel && <p className="mt-1.5 text-xs text-ink-600 truncate">{sublabel}</p>}
        </div>
        {Icon && (
          <div className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3 ${tones[tone] || tones.neutral}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </div>
  );
}
