import React, { useMemo, useState } from 'react';
import { Clock, Users, ChefHat, CheckCircle2, Sparkles, UserCheck } from 'lucide-react';
import { TABLE_STATUS_META, elapsedMinutes, formatCurrency } from '../lib/constants';

export default function FloorPlan({
  tables = [],
  selectedTableId = null,
  onSelectTable,
  currency = '₹',
  compact = false,
}) {
  const [zoneFilter, setZoneFilter] = useState('All');

  const zones = useMemo(() => {
    const unique = [...new Set(tables.map((t) => t.zone))];
    return ['All', ...unique];
  }, [tables]);

  const counts = useMemo(() => {
    const c = { available: 0, occupied: 0, reserved: 0, in_progress: 0, ready: 0 };
    tables.forEach((t) => {
      if (c[t.status] !== undefined) c[t.status] += 1;
    });
    return c;
  }, [tables]);

  const grouped = useMemo(() => {
    const filtered = zoneFilter === 'All' ? tables : tables.filter((t) => t.zone === zoneFilter);
    const map = new Map();
    for (const t of filtered) {
      if (!map.has(t.zone)) map.set(t.zone, []);
      map.get(t.zone).push(t);
    }
    return [...map.entries()];
  }, [tables, zoneFilter]);

  return (
    <div className="space-y-4">
      {/* Legend + zone filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {Object.entries(TABLE_STATUS_META).map(([key, meta]) => (
            <div
              key={key}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-white border border-cream-200 text-ink-700"
            >
              <span className={`w-2.5 h-2.5 rounded-full ${meta.dot}`} />
              <span>{meta.label}</span>
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-cream-100 text-ink-900 font-bold text-[11px]">
                {counts[key]}
              </span>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-cream-200">
          {zones.map((z) => (
            <button
              key={z}
              onClick={() => setZoneFilter(z)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                zoneFilter === z ? 'bg-ink-900 text-white' : 'text-ink-600 hover:bg-cream-100'
              }`}
            >
              {z}
            </button>
          ))}
        </div>
      </div>

      {/* Zones Floor Map */}
      <div className="space-y-5">
        {grouped.map(([zoneName, zoneTables]) => (
          <div key={zoneName} className="bg-white border border-cream-200 rounded-2xl p-4 sm:p-5 shadow-card">
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-4 rounded-full bg-brand-500" />
                <h3 className="text-sm font-bold text-ink-900 uppercase tracking-wider">{zoneName}</h3>
              </div>
              <span className="text-xs text-ink-400">{zoneTables.length} tables</span>
            </div>

            <div className={`grid gap-3.5 ${compact ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'}`}>
              {zoneTables.map((t, idx) => {
                const meta = TABLE_STATUS_META[t.status] || TABLE_STATUS_META.available;
                const isSelected = selectedTableId === t.id;
                const active = t.active_order;
                const isReady = t.status === 'ready';
                const mins = active?.created_at ? elapsedMinutes(active.created_at) : 0;

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTable?.(t)}
                    style={{ animationDelay: `${Math.min(idx * 45, 360)}ms` }}
                    className={`group relative text-left rounded-2xl border-2 p-4 animate-card-pop transition-all duration-200 ${meta.card} ${
                      isSelected ? `ring-4 ${meta.ring} scale-[1.02]` : 'hover:-translate-y-1 hover:shadow-lg'
                    } ${isReady ? 'animate-pulse-danger' : ''}`}
                  >
                    {/* Header row */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xl font-extrabold font-display tracking-tight">{t.table_number}</span>
                          {t.label && <span className="text-xs font-medium opacity-75 truncate max-w-[110px]">{t.label}</span>}
                        </div>
                        <span className={`mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold border ${meta.badge}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${meta.dot} ${isReady ? 'animate-ping' : ''}`} />
                          {meta.short}
                        </span>
                      </div>

                      <div className="flex flex-col items-end">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold opacity-85">
                          <Users className="w-3.5 h-3.5" />
                          {t.guest_count > 0 ? `${t.guest_count}/${t.capacity}` : `${t.capacity} seats`}
                        </span>
                        {active && (
                          <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold opacity-75">
                            <Clock className="w-3 h-3" />
                            {mins}m
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Visual seat dots */}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {Array.from({ length: Math.min(t.capacity, 10) }).map((_, idx) => (
                        <span
                          key={idx}
                          className={`w-2.5 h-2.5 rounded-full transition-colors ${
                            idx < t.guest_count ? meta.dot : 'bg-black/10'
                          }`}
                        />
                      ))}
                    </div>

                    {/* Footer info */}
                    <div className="mt-3 pt-2.5 border-t border-black/10 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 opacity-80 truncate">
                          <UserCheck className="w-3.5 h-3.5 shrink-0" />
                          {t.assigned_waiter_name || 'Unassigned'}
                        </span>
                        {active && (
                          <span className="font-bold">{formatCurrency(active.total_amount, currency)}</span>
                        )}
                      </div>

                      {active ? (
                        <div className="flex items-center justify-between gap-1 text-[11px] font-medium">
                          <span className="inline-flex items-center gap-1">
                            <ChefHat className="w-3 h-3" />
                            {active.order_code} • {active.item_count} dish{active.item_count === 1 ? '' : 'es'}
                          </span>
                          {active.ready_count > 0 ? (
                            <span className="px-1.5 py-0.5 rounded bg-orange-500 text-white font-bold">
                              {active.ready_count} ready
                            </span>
                          ) : active.preparing_count > 0 ? (
                            <span className="text-blue-700 font-semibold">{active.preparing_count} cooking</span>
                          ) : active.received_count > 0 ? (
                            <span className="opacity-75">{active.received_count} queued</span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700">
                              <CheckCircle2 className="w-3 h-3" /> served
                            </span>
                          )}
                        </div>
                      ) : t.status === 'reserved' ? (
                        <p className="text-[11px] font-semibold flex items-center gap-1 truncate">
                          <Sparkles className="w-3 h-3" />
                          {t.reserved_for || 'Reserved party'}
                        </p>
                      ) : (
                        <p className="text-[11px] opacity-60">Tap to seat or start order</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
