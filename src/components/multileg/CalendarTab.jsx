/**
 * Multi-Leg → Calendar (user, 5-Dec-2026): three months at a time. Upcoming expiries of every index (a holiday-
 * moved one is marked), the day before each, scheduled events and exchange holidays; for today and later, which
 * ACTIVE deployments trade that day and on which times (the expiry-day times when the contract it trades expires
 * that day); for past days the P&L (all, LIVE or PAPER) and the day type, which can colour the days.
 *
 * Every fact is the server's (GET /api/multileg/calendar → backend logic/multileg/calendarPlan.js, the shared
 * contract rule for expiries, the market-events file, dayFacts for the day types). Nothing is guessed here: a day
 * the server could not label shows no label, and the omission is counted.
 */
import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Panel, DataTable, Chip, ModeChip, Segmented, Spinner, StatusBadge } from '../viz/primitives';
import { inr, istDayLabel, pnlTone, useChartTheme } from '../viz/tokens';
import { loadDayTypeDims } from './dayTypeDims.js';
import { daysWords } from './expiryDayFormat.js';
import { monthWindow, monthLabel, monthsOf, shiftMonth, pnlOf, maxAbsPnl, dayTypeOf, GAP_STEP, SHAPE_GLYPH, expiryTag } from './calendarModel.js';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const VIX_STEP = { lt12: 0.12, '12_14': 0.28, '14_17': 0.45, '17_20': 0.65, ge20: 0.9 };
const btn = 'h-7 px-2 inline-flex items-center gap-1 rounded border border-line bg-slate-800 text-xs text-fg-3 hover:text-fg';
const field = 'h-7 bg-slate-800 border border-line rounded px-1 text-xs text-fg-2';
const errText = (e) => e?.response?.data?.error || e?.message || 'request failed';
const signed = (v) => (v == null ? '—' : inr(v, { dp: 0, sign: true }));
const compact = (v) => (v == null ? '' : inr(v, { compact: true, sign: true }));
const todayIstMonth = () => new Date(Date.now() + 330 * 60e3).toISOString().slice(0, 7);

/** The fill a past day gets under the chosen colouring, or null (no fill). */
function useDayFill(colourBy, side, maxAbs) {
    const ct = useChartTheme();
    return (row) => {
        if (!row || !row.past && !row.today) return null;
        if (colourBy === 'pnl') {
            const v = pnlOf(row, side);
            return v == null || v === 0 ? null : ct.divergingFill(v, maxAbs);
        }
        if (colourBy === 'shape') {
            const s = dayTypeOf(row, 'shape');
            if (s === 'trend_up') return ct.divergingFill(2, 3);
            if (s === 'trend_down') return ct.divergingFill(-2, 3);
            if (s === 'range') return ct.alpha(ct.categorical[0], 0.3);
            return null;
        }
        if (colourBy === 'gap') {
            const g = dayTypeOf(row, 'gap');
            return g == null || !GAP_STEP[g] ? null : ct.divergingFill(GAP_STEP[g], 3);
        }
        if (colourBy === 'vix') {
            const v = dayTypeOf(row, 'vix');
            return v == null ? null : ct.alpha(ct.status.warning, VIX_STEP[v] ?? 0.2);
        }
        return null;
    };
}

/** The words for one day (a cell's accessible name and its tooltip). */
function dayWords(row, side, dims) {
    const bits = [istDayLabel(row.day)];
    if (row.holiday) bits.push(`closed: ${row.holiday}`);
    else if (!row.open) bits.push('closed');
    for (const x of row.expiries) bits.push(`${x.index} ${x.monthly ? 'monthly' : 'weekly'} expiry${x.moved ? ` (moved from its usual ${x.movedFrom})` : ''}`);
    if (row.preExpiry.length) bits.push(`day before expiry: ${row.preExpiry.join(', ')}`);
    for (const e of row.events) bits.push(e.title);
    const v = pnlOf(row, side);
    if (v != null) bits.push(`net ${signed(v)}`);
    const shape = dayTypeOf(row, 'shape');
    if (shape) bits.push(labelOf(dims, 'shape', shape));
    if (row.trading != null) bits.push(`${row.trading} deployment(s) trade${row.onExpiryTimes ? `, ${row.onExpiryTimes} on expiry-day times` : ''}`);
    return bits.join(' · ');
}

const labelOf = (dims, dim, v) => {
    const hit = dims && dims[dim] && dims[dim].values.find(([k]) => k === v);
    return hit ? hit[1] : v;
};

function DayCell({ row, selected, onSelect, fill, side, dims }) {
    if (!row) return <div className="min-h-[3rem] md:min-h-[5.5rem]" aria-hidden="true" />;
    const weekend = row.dow === 'Sat' || row.dow === 'Sun';
    const v = pnlOf(row, side);
    const shape = dayTypeOf(row, 'shape');
    const words = dayWords(row, side, dims);
    return (
        <button type="button" onClick={() => onSelect(row.day)} aria-pressed={selected} aria-label={words} title={words}
            style={fill ? { backgroundColor: fill } : undefined}
            className={`min-h-[3rem] md:min-h-[5.5rem] min-w-0 p-1 rounded border text-left align-top flex flex-col gap-0.5 overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary
                ${selected ? 'border-primary ring-1 ring-primary' : row.today ? 'border-primary/60' : 'border-line/60'}
                ${weekend ? 'opacity-50' : ''} ${row.holiday ? 'bg-card-2' : fill ? '' : 'bg-surface'}`}>
            <span className="flex items-center justify-between gap-1">
                <span className={`text-2xs tabular-nums ${row.today ? 'text-primary-ink font-semibold' : 'text-fg-4'}`}>{Number(row.day.slice(8))}</span>
                {shape && <span className="text-2xs text-fg-3" aria-hidden="true">{SHAPE_GLYPH[shape] || ''}</span>}
            </span>
            {row.holiday && <span className="text-3xs text-fg-5 truncate">closed<span className="hidden md:inline"> · {row.holiday}</span></span>}
            {row.expiries.length > 0 && (
                <span className="flex flex-wrap gap-0.5">
                    {row.expiries.map((x) => (
                        <span key={x.symbol} className={`px-0.5 rounded text-3xs leading-tight border ${x.moved ? 'border-warning/60 text-warning' : 'border-info/50 text-info'}`}>
                            <span className="md:hidden">E</span><span className="hidden md:inline">{expiryTag(x)}</span>
                        </span>
                    ))}
                </span>
            )}
            {row.preExpiry.length > 0 && <span className="hidden md:block text-3xs text-fg-5 truncate">before {row.preExpiry.join(' ')}</span>}
            {row.events.length > 0 && <span className="text-3xs text-fg-3 truncate">⚑<span className="hidden md:inline"> {row.events.map((e) => e.kind).join(' ')}</span></span>}
            {v != null && <span className={`hidden md:block text-3xs tabular-nums ${pnlTone(v)}`}>{compact(v)}</span>}
            {row.trading != null && row.open && (
                <span className="hidden md:block text-3xs text-fg-5">{row.trading} trade{row.onExpiryTimes ? ` · ${row.onExpiryTimes} exp` : ''}</span>
            )}
        </button>
    );
}

function MonthGrid({ month, selected, onSelect, fillOf, side, dims }) {
    return (
        <section aria-label={month.label} className="min-w-0">
            <h3 className="text-xs font-semibold text-fg-2 mb-1">{month.label}</h3>
            <div className="grid grid-cols-7 gap-0.5 md:gap-1">
                {WEEK.map((w) => <div key={w} className="text-3xs text-fg-5 text-center">{w}</div>)}
                {month.weeks.flat().map((row, i) => (
                    <DayCell key={row ? row.day : `b${i}`} row={row} selected={row && row.day === selected} onSelect={onSelect}
                        fill={fillOf(row)} side={side} dims={dims} />
                ))}
            </div>
        </section>
    );
}

function Legend({ colourBy, dims }) {
    const ct = useChartTheme();
    const sw = (bg, label) => (
        <span key={label} className="inline-flex items-center gap-1"><span className="inline-block w-3 h-3 rounded-sm border border-line" style={{ backgroundColor: bg }} />{label}</span>
    );
    let items = [];
    if (colourBy === 'pnl') items = [sw(ct.divergingFill(-1, 1), 'loss'), sw(ct.divergingFill(1, 1), 'profit'), <span key="n">deeper = larger (scaled to the largest day on screen)</span>];
    if (colourBy === 'shape') items = [sw(ct.divergingFill(2, 3), `${SHAPE_GLYPH.trend_up} ${labelOf(dims, 'shape', 'trend_up')}`), sw(ct.divergingFill(-2, 3), `${SHAPE_GLYPH.trend_down} ${labelOf(dims, 'shape', 'trend_down')}`), sw(ct.alpha(ct.categorical[0], 0.3), `${SHAPE_GLYPH.range} ${labelOf(dims, 'shape', 'range')}`), <span key="m">{SHAPE_GLYPH.mixed} {labelOf(dims, 'shape', 'mixed')}: no fill · hindsight (known after the close)</span>];
    if (colourBy === 'gap') items = Object.entries(GAP_STEP).map(([k, s]) => sw(ct.divergingFill(s, 3), labelOf(dims, 'gap', k)));
    if (colourBy === 'vix') items = Object.entries(VIX_STEP).map(([k, a]) => sw(ct.alpha(ct.status.warning, a), labelOf(dims, 'vix', k)));
    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-3xs text-fg-5">
            {items}
            <span className="inline-flex items-center gap-1"><span className="px-0.5 rounded border border-info/50 text-info">NIFTY</span>expiry (M = monthly)</span>
            <span className="inline-flex items-center gap-1"><span className="px-0.5 rounded border border-warning/60 text-warning">NIFTY*</span>moved by a holiday</span>
            <span>⚑ event</span>
        </div>
    );
}

function DayDetail({ row, plans, side, dims, labelsFor }) {
    if (!row) return <p className="text-xs text-fg-5">Pick a day.</p>;
    const deps = row.deployments || [];
    const on = deps.filter((d) => d.on);
    const off = deps.filter((d) => !d.on);
    const p = row.pnl;
    const L = row.labels;
    return (
        <div className="space-y-3 text-xs" data-testid="calendar-day">
            <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-fg">{istDayLabel(row.day)}</h3>
                {row.today && <Chip tone="live">today</Chip>}
                {row.holiday ? <Chip tone="warning">closed · {row.holiday}</Chip> : !row.open ? <Chip tone="muted">closed</Chip> : <Chip tone="good">exchange open</Chip>}
            </div>
            {(row.expiries.length > 0 || row.preExpiry.length > 0 || row.events.length > 0) && (
                <ul className="space-y-0.5 text-2xs">
                    {row.expiries.map((x) => (
                        <li key={x.symbol} className={x.moved ? 'text-warning' : 'text-fg-3'}>
                            {x.index} {x.monthly ? 'monthly' : 'weekly'} expiry ({x.dow}){x.moved ? ` — moved from its usual ${x.movedFrom} (a holiday)` : ''}
                        </li>
                    ))}
                    {row.preExpiry.length > 0 && <li className="text-fg-4">The day before the {row.preExpiry.join(', ')} expiry</li>}
                    {row.events.map((e) => (
                        <li key={e.id || e.title} className="text-fg-3">⚑ {e.title}{e.time ? ` · ${e.time} ${e.tz}` : ''}{e.assumed ? ' · time assumed' : ''}</li>
                    ))}
                </ul>
            )}
            {L && (
                <div className="flex flex-wrap gap-1 text-2xs" data-testid="calendar-day-labels">
                    <span className="text-fg-5">{labelsFor || 'Index'}:</span>
                    {['expiry', 'gap', 'vix', 'event', 'shape'].map((dim) => (L[dim] != null
                        ? <Chip key={dim} tone="neutral" title={dims?.[dim]?.label}>{labelOf(dims, dim, L[dim])}</Chip>
                        : <Chip key={dim} tone="muted" title="not labelled: its data was missing">{dims?.[dim]?.label || dim}: —</Chip>))}
                    {L.gapPct != null && <span className="text-fg-5">gap {Number(L.gapPct).toFixed(2)}%</span>}
                    {L.vixClose != null && <span className="text-fg-5">· VIX (previous close) {Number(L.vixClose).toFixed(2)}</span>}
                </div>
            )}
            {p && (
                <div className="space-y-1">
                    <p className="text-2xs">
                        <span className="text-fg-5">Booked that day: </span>
                        <span className={pnlTone(p.net)}>{signed(p.net)}</span> on {p.trades} round trip(s)
                        {' '}· LIVE <span className={pnlTone(p.live?.net)}>{signed(p.live?.net)}</span> ({p.live?.trades || 0})
                        {' '}· PAPER <span className={pnlTone(p.paper?.net)}>{signed(p.paper?.net)}</span> ({p.paper?.trades || 0})
                    </p>
                    <DataTable dense maxHeight={260}
                        columns={[
                            { key: 'name', header: 'Deployment', render: (x) => <span className="inline-flex items-center gap-1">{x.name || x.id}<ModeChip mode={x.mode} /></span> },
                            { key: 'trades', header: 'Round trips', align: 'right' },
                            { key: 'net', header: 'Net', align: 'right', render: (x) => <span className={pnlTone(x.net)}>{signed(x.net)}</span> },
                        ]}
                        rows={(p.byDeployment || []).filter((x) => side === 'all' || x.mode === side).map((x) => ({ ...x, _key: `${x.id}-${x.mode}` }))}
                        empty={`No ${side === 'all' ? '' : `${side} `}round trip that day.`} />
                    {p.deployments > (p.byDeployment || []).length && (
                        <p className="text-3xs text-fg-5">The {(p.byDeployment || []).length} largest of {p.deployments} deployments shown; the totals above count all of them.</p>
                    )}
                </div>
            )}
            {row.past && !p && row.open && <p className="text-2xs text-fg-5">No round trip closed that day.</p>}
            {deps.length > 0 && (
                <div className="space-y-1">
                    <p className="text-2xs text-fg-4">{on.length} of {deps.length} ACTIVE deployment(s) trade this day{row.onExpiryTimes ? `, ${row.onExpiryTimes} on their expiry-day times` : ''}. The day still decides each one's conditions (gap, VIX, IV percentile, a signal).</p>
                    <DataTable dense maxHeight={360}
                        columns={[
                            { key: 'name', header: 'Deployment', render: (x) => <span className="inline-flex items-center gap-1">{plans[x.i]?.name}<ModeChip mode={plans[x.i]?.mode} /></span> },
                            { key: 'index', header: 'Index', render: (x) => plans[x.i]?.index || '—' },
                            { key: 'on', header: 'Trades', render: (x) => (x.on ? 'yes' : 'no') },
                            { key: 'times', header: 'Times', render: (x) => (x.on ? <span className="tabular-nums">{x.entry} → {x.squareOff}</span> : '—') },
                            { key: 'rule', header: 'Day rule', render: (x) => (x.settings ? <span><StatusBadge level="info">{daysWords(String(x.days))}</StatusBadge> <span className="text-fg-4">{x.settings}</span></span> : x.rule === 'expiry' ? <StatusBadge level="info">expiry-day times</StatusBadge> : x.on ? 'every-day times' : '—') },
                            { key: 'why', header: 'Why / note', render: (x) => <span className="text-fg-5">{x.why || x.note || ''}</span> },
                        ]}
                        rows={[...on, ...off].map((x) => ({ ...x, _key: x.i }))} />
                </div>
            )}
        </div>
    );
}

export default function CalendarTab() {
    const [ym, setYm] = useState(todayIstMonth);
    const [labels, setLabels] = useState('NSE:NIFTY50-INDEX');
    const [side, setSide] = useState('all');
    const [colourBy, setColourBy] = useState('pnl');
    const [selected, setSelected] = useState(null);
    const [state, setState] = useState({ key: null, data: null, err: null });
    const [nonce, setNonce] = useState(0);
    const [dims, setDims] = useState(null);
    const win = useMemo(() => monthWindow(ym), [ym]);
    const key = `${win.from}|${win.to}|${labels}|${nonce}`;

    useEffect(() => { let alive = true; loadDayTypeDims().then((d) => { if (alive && d) setDims(d); }); return () => { alive = false; }; }, []);
    useEffect(() => {
        let alive = true;
        axios.get(`${API_URL}/multileg/calendar`, { params: { from: win.from, to: win.to, labels }, timeout: 60000 })
            .then((r) => { if (alive) setState({ key, data: r.data, err: null }); })
            .catch((e) => { if (alive) setState((s) => ({ key, data: s.data, err: errText(e) })); });
        return () => { alive = false; };
    }, [key, win.from, win.to, labels]);

    const data = state.data;
    const loading = state.key !== key;
    const days = useMemo(() => data?.days || [], [data]);
    const months = useMemo(() => monthsOf(days), [days]);
    const maxAbs = useMemo(() => maxAbsPnl(days, side), [days, side]);
    const fillOf = useDayFill(colourBy, side, maxAbs);
    const plans = useMemo(() => data?.plans || [], [data]);
    const pick = selected && days.find((d) => d.day === selected) ? selected : (data?.today && days.find((d) => d.day === data.today) ? data.today : null);
    const row = days.find((d) => d.day === pick) || null;
    const indexOptions = useMemo(() => [...new Set(['NSE:NIFTY50-INDEX', 'BSE:SENSEX-INDEX', ...plans.map((p) => p.symbol).filter((s) => s && !String(s).startsWith('DELTA:'))])], [plans]);
    const pastOpen = days.filter((d) => (d.past || d.today) && d.open);
    const unlabelled = pastOpen.filter((d) => d.past && !d.labels).length;

    return (
        <div className="space-y-4" data-testid="calendar-tab">
            <Panel title="Calendar" icon={CalendarDays} collapsible={false}
                right={(
                    <span className="inline-flex flex-wrap items-center gap-1">
                        <button type="button" className={btn} onClick={() => setYm((m) => shiftMonth(m, -1))} aria-label="One month back"><ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" /></button>
                        <button type="button" className={btn} onClick={() => { setYm(todayIstMonth()); setSelected(null); }}>Today</button>
                        <button type="button" className={btn} onClick={() => setYm((m) => shiftMonth(m, 1))} aria-label="One month on"><ChevronRight className="w-3.5 h-3.5" aria-hidden="true" /></button>
                        <button type="button" className={btn} onClick={() => setNonce((n) => n + 1)}><RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />Refresh</button>
                    </span>
                )}>
                <div className="space-y-3 text-xs">
                    <div className="flex flex-wrap items-end gap-3">
                        <div className="text-3xs text-fg-5 flex flex-col gap-0.5">Colour past days by
                            <Segmented value={colourBy} onChange={setColourBy} options={[{ v: 'pnl', label: 'P&L' }, { v: 'shape', label: 'Day shape' }, { v: 'gap', label: 'Opening gap' }, { v: 'vix', label: 'VIX' }]} />
                        </div>
                        <div className="text-3xs text-fg-5 flex flex-col gap-0.5">P&L of
                            <Segmented value={side} onChange={setSide} options={[{ v: 'all', label: 'All' }, { v: 'LIVE', label: 'LIVE' }, { v: 'PAPER', label: 'PAPER' }]} />
                        </div>
                        <label className="text-3xs text-fg-5 flex flex-col gap-0.5">Day types of
                            <select className={field} value={labels} onChange={(e) => setLabels(e.target.value)}>
                                {indexOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                        </label>
                        <span className="text-2xs text-fg-4">{monthLabel(shiftMonth(ym, -1))} – {monthLabel(shiftMonth(ym, 1))}</span>
                        {loading && <Spinner size="xs" label="Reading the calendar…" />}
                    </div>
                    {Array.isArray(data?.nextExpiries) && data.nextExpiries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-2xs" data-testid="next-expiries">
                            <span className="text-fg-5">Next expiry:</span>
                            {data.nextExpiries.map((x) => (
                                <Chip key={x.symbol} tone={x.next?.moved ? 'warning' : 'neutral'} title={x.next?.moved ? `moved from its usual ${x.next.movedFrom}` : undefined}>
                                    {x.index} {x.next ? `${istDayLabel(x.next.day, { year: false })}${x.next.monthly ? ' (monthly)' : ''}${x.next.moved ? ' *' : ''}` : 'none in the window'}
                                </Chip>
                            ))}
                        </div>
                    )}
                    <Legend colourBy={colourBy} dims={dims} />
                    {data?.counts && (
                        <p className="text-3xs text-fg-5">
                            {data.counts.open} open day(s), {data.counts.holidays} holiday(s), {data.counts.expiries} expiries ({data.counts.moved} moved by a holiday), {data.counts.events} event(s) in the window
                            {colourBy !== 'pnl' && unlabelled ? ` · ${unlabelled} past open day(s) without a day type (their data was missing) are left uncoloured` : ''}.
                        </p>
                    )}
                    {state.err && <p className="text-2xs text-danger" role="alert">Could not read the calendar: {state.err}</p>}
                    {Array.isArray(data?.warnings) && data.warnings.length > 0 && (
                        <ul className="text-3xs text-warning list-disc pl-4">{data.warnings.slice(0, 6).map((w) => <li key={w}>{w}</li>)}{data.warnings.length > 6 && <li>and {data.warnings.length - 6} more</li>}</ul>
                    )}
                </div>
            </Panel>
            {!data && !state.err && <Spinner label="Reading the calendar…" />}
            {data && (
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                    {months.map((m) => <MonthGrid key={m.ym} month={m} selected={pick} onSelect={setSelected} fillOf={fillOf} side={side} dims={dims} />)}
                </div>
            )}
            {data && (
                <Panel title={row ? `The day: ${istDayLabel(row.day)}` : 'The day'} storageKey="calendar-day" defaultOpen>
                    <DayDetail row={row} plans={plans} side={side} dims={dims} labelsFor={data.labelsFor} />
                </Panel>
            )}
            {data && (
                <Panel title={`Deployments' day rules · ${plans.length} ACTIVE`} storageKey="calendar-plans" defaultOpen={false}
                    summary="Each ACTIVE deployment's weekdays, its every-day times, its expiry-day times and the conditions the day still decides">
                    <DataTable dense maxHeight={480}
                        columns={[
                            { key: 'name', header: 'Deployment', render: (x) => <span className="inline-flex items-center gap-1">{x.name}<ModeChip mode={x.mode} /></span> },
                            { key: 'index', header: 'Index' },
                            { key: 'dowsText', header: 'Weekdays' },
                            { key: 'times', header: 'Every day', render: (x) => <span className="tabular-nums">{x.times?.entry} → {x.times?.squareOff}</span> },
                            { key: 'expiryTimes', header: 'Expiry day', render: (x) => (x.expiryTimes ? <span className="tabular-nums text-info">{x.expiryTimes.entry} → {x.expiryTimes.squareOff}</span> : <span className="text-fg-5">same</span>) },
                            { key: 'conditions', header: 'The day still decides', render: (x) => <span className="text-fg-5">{(x.conditions || []).join(' · ') || '—'}</span> },
                        ]}
                        rows={plans.map((x) => ({ ...x, _key: x.id }))}
                        empty="No ACTIVE deployment." />
                    {Array.isArray(data.notes) && <ul className="mt-2 text-3xs text-fg-5 list-disc pl-4 space-y-0.5">{data.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
                </Panel>
            )}
        </div>
    );
}
