/**
 * Day types as a page-wide Results filter (user, 5-Dec-2026). Five groups of toggles — expiry, opening gap,
 * India VIX at entry, scheduled events, and the day's shape (labelled after the close, so it is hindsight:
 * said on the group). Choices live in the URL (dayTypeFilter.js) so a link keeps them.
 *
 * The labels and buckets are the server's (GET /api/market/day-types); a round trip whose day cannot be
 * labelled is LEFT OUT and counted (`info`, the server's dayFilter answer), never guessed.
 */
import React, { useEffect, useState } from 'react';
import { DAY_DIMS, dayFilterActive, dayFilterNote, describeDayFilter, toggleDayValue } from './dayTypeFilter.js';
import { loadDayTypeDims, cachedDayTypeDims } from './dayTypeDims.js';

export default function DayTypeFilter({ value = {}, onChange, info = null }) {
    const [dims, setDims] = useState(cachedDayTypeDims);
    useEffect(() => {
        let alive = true;
        loadDayTypeDims().then((d) => { if (alive && d) setDims(d); });
        return () => { alive = false; };
    }, []);
    const active = dayFilterActive(value);
    const note = active ? dayFilterNote(info) : null;
    if (!dims) {
        return <div className="text-3xs text-fg-5" data-testid="day-filter-loading">Day types loading…</div>;
    }
    return (
        <div className="w-full" data-testid="day-type-filter">
            <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                {DAY_DIMS.map((dim) => {
                    const d = dims[dim];
                    if (!d) return null;
                    const chosen = new Set(value[dim] || []);
                    const labelId = `day-dim-${dim}`;
                    return (
                        <div key={dim} className="min-w-0">
                            <div className="text-3xs text-fg-5 mb-0.5" id={labelId}>
                                {d.label} <span className="text-fg-5/80">· known {d.known}</span>
                            </div>
                            <div className="flex flex-wrap gap-1" role="group" aria-labelledby={labelId}>
                                {d.values.map(([k, label]) => (
                                    <button key={k} type="button" aria-pressed={chosen.has(k)}
                                        onClick={() => onChange(toggleDayValue(value, dim, k))}
                                        className={`px-1.5 py-0.5 rounded border text-2xs ${chosen.has(k)
                                            ? 'border-primary bg-primary/15 text-primary-ink'
                                            : 'border-line bg-slate-800 text-fg-4 hover:text-fg'}`}>
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>
            {active && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-2xs" data-testid="day-filter-active">
                    <span className="text-fg-3">Only days that were: <span className="text-fg-2">{describeDayFilter(value, dims)}</span></span>
                    {note && <span className="text-fg-5">({note})</span>}
                    <button type="button" onClick={() => onChange({})}
                        className="px-1.5 py-0.5 rounded border border-line bg-slate-800 text-fg-4 hover:text-fg">✕ every day</button>
                </div>
            )}
            {value.shape && value.shape.length > 0 && (
                <div className="mt-1 text-3xs text-warning">The day's shape is known only after the close — a filter on it explains results; it cannot pick trades in advance.</div>
            )}
        </div>
    );
}
