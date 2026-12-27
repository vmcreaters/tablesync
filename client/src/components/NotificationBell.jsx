import React, { useEffect, useRef, useState } from 'react';
import { Bell, Check, CheckCheck, Volume2, VolumeX, AlertTriangle, Megaphone } from 'lucide-react';
import { useRealtime } from '../context/RealtimeContext';
import { formatRelativeTime } from '../lib/constants';

export default function NotificationBell({ dark = false }) {
  const { notifications, unreadCount, acknowledgeNotification, acknowledgeAll, soundOn, toggleSound, announcements } =
    useRealtime();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const severityStyle = (sev) => {
    if (sev === 'urgent') return dark ? 'border-l-4 border-l-rose-500 bg-rose-500/10' : 'border-l-4 border-l-rose-500 bg-rose-50/70';
    if (sev === 'warning') return dark ? 'border-l-4 border-l-amber-400 bg-amber-500/10' : 'border-l-4 border-l-amber-400 bg-amber-50/60';
    if (sev === 'success') return dark ? 'border-l-4 border-l-emerald-400 bg-emerald-500/10' : 'border-l-4 border-l-emerald-500 bg-emerald-50/60';
    return dark ? 'border-l-4 border-l-blue-400' : 'border-l-4 border-l-blue-400';
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={`relative p-2 rounded-xl border transition-colors ${
          dark
            ? 'border-kitchen-border bg-kitchen-elevated text-slate-200 hover:bg-slate-700'
            : 'border-cream-200 bg-white text-ink-800 hover:bg-cream-100'
        }`}
        aria-label="Notifications"
      >
        <Bell className={`w-[18px] h-[18px] origin-top ${unreadCount > 0 ? 'animate-bell-ring text-brand-500' : ''}`} />
        {unreadCount > 0 && (
          <span
            key={unreadCount}
            className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-brand-500 text-white text-[11px] font-bold flex items-center justify-center shadow-sm animate-badge-pop"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className={`absolute right-0 mt-2 w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl border shadow-float z-50 overflow-hidden animate-slide-in ${
            dark ? 'bg-kitchen-surface border-kitchen-border text-slate-100' : 'bg-white border-cream-200 text-ink-900'
          }`}
        >
          <div className={`flex items-center justify-between px-4 py-3 border-b ${dark ? 'border-kitchen-border' : 'border-cream-200'}`}>
            <div>
              <h4 className="text-sm font-bold">Notifications</h4>
              <p className={`text-[11px] ${dark ? 'text-slate-400' : 'text-ink-400'}`}>
                {unreadCount} pending acknowledgment
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={toggleSound}
                title={soundOn ? 'Mute alert chimes' : 'Enable alert chimes'}
                className={`p-1.5 rounded-lg transition-colors ${
                  dark ? 'hover:bg-kitchen-elevated text-slate-300' : 'hover:bg-cream-100 text-ink-600'
                }`}
              >
                {soundOn ? <Volume2 className="w-4 h-4 text-emerald-500" /> : <VolumeX className="w-4 h-4 text-rose-500" />}
              </button>
              {unreadCount > 0 && (
                <button
                  onClick={acknowledgeAll}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors ${
                    dark ? 'bg-kitchen-elevated hover:bg-slate-700 text-slate-200' : 'bg-cream-100 hover:bg-cream-200 text-ink-800'
                  }`}
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Ack All
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[420px] overflow-y-auto scrollbar-thin divide-y divide-cream-200/60 dark:divide-kitchen-border">
            {announcements.length > 0 && (
              <div className={`px-4 py-2.5 ${dark ? 'bg-brand-500/10' : 'bg-brand-50/60'}`}>
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-brand-600 uppercase tracking-wider">
                  <Megaphone className="w-3.5 h-3.5" />
                  Latest Broadcast
                </div>
                <p className="text-xs font-semibold mt-1">{announcements[0].title}</p>
                <p className={`text-[11px] mt-0.5 ${dark ? 'text-slate-300' : 'text-ink-600'}`}>{announcements[0].message}</p>
              </div>
            )}

            {notifications.length === 0 ? (
              <div className={`py-10 text-center text-sm ${dark ? 'text-slate-400' : 'text-ink-400'}`}>
                All caught up — no notifications yet.
              </div>
            ) : (
              notifications.slice(0, 20).map((n) => (
                <div
                  key={n.id}
                  className={`px-4 py-3 transition-opacity ${severityStyle(n.severity)} ${n.acknowledged_at ? 'opacity-65' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {n.severity === 'urgent' && <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />}
                        <p className="text-xs font-bold leading-snug">{n.title}</p>
                      </div>
                      <p className={`text-xs mt-0.5 leading-snug ${dark ? 'text-slate-300' : 'text-ink-600'}`}>{n.message}</p>
                      <p className={`text-[10px] mt-1 ${dark ? 'text-slate-500' : 'text-ink-400'}`}>
                        {formatRelativeTime(n.created_at)}
                        {n.acknowledged_by_name ? ` • Ack by ${n.acknowledged_by_name}` : ''}
                      </p>
                    </div>
                    {!n.acknowledged_at && (
                      <button
                        onClick={() => acknowledgeNotification(n.id)}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-semibold transition-colors"
                      >
                        <Check className="w-3 h-3" />
                        Ack
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
