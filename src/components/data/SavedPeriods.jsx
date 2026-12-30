/**
 * Data Manager → "Where market data lives" → Downloaded collections (26-Dec-2026; user: "why are we not showing from to
 * in this which can tell us from how long we have the data and how much is pending like line from sep 2018 to dec 2021 is
 * pending and from dec 2021 to dec 2026 is downloaded").
 * Every collection on one time axis: solid = saved, dashed outline = pending, striped = saved in part. The dates and the
 * reason a period is pending are written beside it, so no colour or shape has to be decoded. Then how much is stored here
 * and at production, and (folded) each index, what cannot be downloaded at all, and the backup.
 * Data: GET /api/data/home (counts) + GET /api/data/home/coverage (periods; measured apart because it takes longer).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { ChevronRight } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Chip } from '../viz/primitives.jsx';
import { istDateTime, num, useChartTheme } from '../viz/tokens.js';
import useRemWidth from '../../hooks/useRemWidth.js';
import { placeBar, ticksOf } from './coverageModel.js';
import { amount, axisOf, marksOf, pendingLines, pendingText, savedText, tracksOf } from './savedPeriodsModel.js';

const WIDE_REM = 56;
const COLS = 'grid grid-cols-[11rem_minmax(10rem,1fr)_18rem] gap-x-4';

/** The three marks. Pending is an empty box and part-saved is striped, so they differ without colour too. */
function markStyle(state, ct) {
    if (state === 'saved') return { background: ct.categorical[0] };
    if (state === 'part') return { background: `repeating-linear-gradient(135deg, ${ct.status.warning} 0 3px, ${ct.surface} 3px 6px)`, boxShadow: `0 0 0 1px ${ct.surface}` };
    return { background: ct.surface, border: `1px dashed ${ct.status.warning}`, boxShadow: `0 0 0 1px ${ct.surface}` };
}
function Line({ t, span, ticks, ct, thin = false }) {
    return (
        <span className={`relative block ${thin ? 'h-1.5' : 'h-3'}`} data-testid="saved-line">
            <span aria-hidden="true" className="absolute -inset-y-1.5 inset-x-0 pointer-events-none">
                {!thin && ticks.map((k) => <span key={k.day} className="absolute inset-y-0 w-px bg-line-0" style={{ left: `${k.at}%` }} />)}
            </span>
            {marksOf(t).map((m) => {
                const p = placeBar(m.from, m.to, span);
                return p && (
                    <span key={`${m.state}${m.from}`} data-state={m.state} className="absolute top-0 h-full rounded-[2px]"
                        style={{ left: `min(${p.left}%, calc(100% - ${m.state === 'pending' ? 4 : 7}px))`, width: `max(${p.width}%, ${m.state === 'pending' ? 4 : 7}px)`, ...markStyle(m.state, ct) }} />
                );
            })}
        </span>
    );
}

function Legend({ ct }) {
    return (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-2xs text-fg-3" aria-label="What the lines show">
            {[['saved', 'Saved'], ['part', 'Saved in part'], ['pending', 'Pending']].map(([s, l]) => (
                <li key={s} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-2.5 w-7 rounded-[2px]" style={markStyle(s, ct)} />{l}</li>
            ))}
        </ul>
    );
}

function Track({ t, span, ticks, ct, wide }) {
    const [open, setOpen] = useState(false);
    const parts = t.parts && t.parts.length > 1 ? t.parts : null;
    const pending = pendingText(t);
    const lines = pendingLines(t);
    const title = (
        <>
            <span className="block text-xs text-fg-2">{t.title}</span>
            <span className="block text-2xs text-fg-5">{[t.step, t.saved != null ? amount(t.saved, t.unit, t.plural) : null].filter(Boolean).join(', ')}</span>
        </>
    );
    const head = parts ? (
        <button type="button" aria-expanded={open} aria-label={`${t.title}: ${open ? 'hide' : 'show'} each one`} onClick={() => setOpen(!open)}
            className="flex items-start gap-1 -ml-1 text-left rounded hover:text-primary-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
            <ChevronRight aria-hidden="true" className={`w-3.5 h-3.5 mt-0.5 shrink-0 text-fg-5 transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} /><span>{title}</span>
        </button>
    ) : <div className={wide ? 'pl-3.5' : ''}>{title}</div>;
    const words = (
        <dl className="text-2xs grid grid-cols-[3.25rem_1fr] gap-x-2">
            <dt className="text-fg-5">Saved</dt><dd className="text-fg-2 tabular-nums">{savedText(t)}</dd>
            <dt className="text-fg-5">Pending</dt><dd className={`tabular-nums ${pending ? 'text-warning' : 'text-fg-4'}`}>{pending || 'nothing'}</dd>
        </dl>
    );
    return (
        <li className="py-1.5" data-testid={`saved-track-${t.key}`}>
            {wide ? (
                <div className={`${COLS} items-start`}>{head}<div className="pt-1.5"><Line t={t} span={span} ticks={ticks} ct={ct} /></div>{words}</div>
            ) : (
                <div className="space-y-1.5">{head}<Line t={t} span={span} ticks={ticks} ct={ct} />{words}</div>
            )}
            {lines.length > 0 && (
                <ul className={`mt-1 space-y-0.5 text-2xs text-fg-3 max-w-4xl ${wide ? 'ml-[12rem]' : ''}`} data-testid="pending-why">
                    {lines.map((l) => <li key={l}>{l}</li>)}
                </ul>
            )}
            {open && parts && (
                <ul className="mt-1.5 space-y-1" data-testid="saved-parts">
                    {parts.map((p) => {
                        const pt = { segments: p.first ? [{ from: p.first, to: p.last, state: 'saved' }] : [], pending: [], first: p.first, last: p.last, basis: t.basis };
                        return (
                            <li key={p.name} className={wide ? `${COLS} items-center` : 'space-y-0.5'}>
                                <span className={`text-2xs text-fg-4 ${wide ? 'pl-3.5' : ''}`}>{p.name}</span>
                                <Line t={pt} span={span} ticks={ticks} ct={ct} thin />
                                <span className="text-2xs text-fg-4 tabular-nums">{p.first ? savedText(pt) : 'not saved yet'}{p.rows != null && p.first ? ` (${num(p.rows, 0)})` : ''}</span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </li>
    );
}

const stored = (x) => `${num(x.count || 0, 0)} ${x.newest ? `(newest ${istDateTime(x.newest)})` : 'documents'}`;

/** How much is stored, here and at production. A collection that is never copied says so instead of looking behind. */
function Counts({ r, mirror }) {
    const l = r.local || {}, h = r.home || null;
    if (!mirror) return <>{l.error ? <span className="text-danger">{l.error}</span> : `Stored ${stored(l)}.`}</>;
    const home = !h ? 'Production not read.' : h.error ? <span className="text-danger">Production: {h.error}</span> : `Production ${stored(h)}.`;
    if (r.mirrored === false) return <>{home} Kept on production only: too large to copy, and this server reads it there.</>;
    const behind = h && h.newest && (!l.newest || new Date(h.newest) > new Date(l.newest));
    return (
        <>
            {home} {l.error ? <span className="text-danger">Here: {l.error}</span> : `Here ${stored(l)}`}, {r.lastSyncAt ? `copied ${istDateTime(r.lastSyncAt)}${r.lastCopied != null ? ` (${num(r.lastCopied, 0)})` : ''}` : 'not copied yet'}.
            {behind && <span className="text-warning"> production has newer documents</span>}
        </>
    );
}

function CollectionRow({ r, mirror, coverage, labels, ...draw }) {
    const c = tracksOf(coverage, r.name);
    const tracks = (c && c.tracks) || [];
    const waits = tracks.filter((t) => (t.pending || []).length > 0).length;
    const notes = tracks.flatMap((t) => (t.notes || []).map((n) => (tracks.length > 1 ? `${t.title}: ${n}` : n)));
    return (
        <li className="py-3 border-b border-line last:border-0" data-testid="market-data-collection">
            <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
                <span className="text-xs font-medium text-fg">{r.label}</span>
                {tracks.length > 0 && (waits ? <Chip tone="warning">some pending</Chip> : <Chip tone="good">nothing pending</Chip>)}
            </div>
            {c && c.sameAs && <p className="text-2xs text-fg-4 mt-0.5">The same periods as “{labels[c.sameAs] || c.sameAs}”: it lists which days that one holds.</p>}
            {tracks.length > 0 && <ul className="mt-1">{tracks.map((t) => <Track key={t.key} t={t} {...draw} />)}</ul>}
            <p className="text-2xs text-fg-4 mt-1"><Counts r={r} mirror={mirror} /></p>
            <details className="text-2xs text-fg-5 mt-0.5">
                <summary className="cursor-pointer">{notes.length ? 'What cannot be downloaded, source and backup' : 'Source and backup'}</summary>
                <div className="mt-1 space-y-1 max-w-prose">
                    {notes.map((n) => <p key={n}>{n}</p>)}
                    <p>Source: {r.source} ({r.name}).</p>
                    <p>{r.backup === 'none' ? 'not backed up — ' : 'backed up weekly — '}{r.why}</p>
                </div>
            </details>
        </li>
    );
}

export default function SavedPeriods({ rows, mirror }) {
    const ct = useChartTheme();
    const box = useRef(null);
    const rem = useRemWidth(box);
    const wide = rem == null ? true : rem >= WIDE_REM;
    const [st, setSt] = useState({ data: null, err: null, busy: true });
    const read = useCallback((refresh) => axios.get(`${API_URL}/data/home/coverage${refresh ? '?refresh=1' : ''}`, { timeout: 120000 })
        .then((r) => setSt({ data: r.data, err: null, busy: false }))
        .catch((e) => setSt((s) => ({ data: s.data, busy: false, err: e.response?.status === 404 ? 'old' : e.response?.data?.error || e.message }))), []);
    useEffect(() => { read(false); }, [read]);
    const again = () => { setSt((s) => ({ ...s, busy: true })); read(true); };
    const cov = st.data && st.data.collections ? st.data : null;
    const old = st.err === 'old' || (st.data && !cov);
    const span = cov ? axisOf(cov) : null;
    const ticks = span ? ticksOf(span) : [];
    const waits = (r) => ((tracksOf(cov, r.name) || {}).tracks || []).some((t) => (t.pending || []).length > 0);
    const ordered = [...(rows || [])].sort((a, b) => waits(b) - waits(a));   // what is pending first; else the server's order
    const labels = Object.fromEntries((rows || []).map((r) => [r.name, r.label]));
    return (
        <div ref={box} data-testid="saved-periods">
            {old && <p className="rounded border border-dashed border-line-2 px-3 py-2 my-2 text-xs text-fg-3">Which period is saved and which is pending needs a newer version of this server than the one running. Deploy it (or restart it on dev).</p>}
            {!old && st.err && <p className="text-2xs text-danger my-1">Could not measure the periods: {st.err}</p>}
            {!cov && !st.err && !old && <p className="text-2xs text-fg-5 my-1" role="status">Measuring which periods are saved. On a mirror it reads production and takes about 20 seconds.</p>}
            {cov && (
                <div className="sticky top-0 z-10 pt-2 pb-1 border-b border-line" style={{ background: ct.surface }}>
                    <div className="flex items-center justify-between gap-x-4 gap-y-1 flex-wrap mb-1.5">
                        <Legend ct={ct} />
                        <span className="text-2xs text-fg-5">measured {istDateTime(cov.generatedAt)}
                            <button type="button" onClick={again} disabled={st.busy} className="ml-2 text-primary-ink hover:underline disabled:opacity-50">{st.busy ? 'Measuring…' : 'Measure again'}</button>
                        </span>
                    </div>
                    {wide && (
                        <div className={COLS}>
                            <span />
                            <span className="relative h-4 text-2xs text-fg-5 tabular-nums">{ticks.map((k) => (k.at < 96 ? <span key={k.day} className="absolute whitespace-nowrap" style={{ left: `${k.at}%` }}>{k.label}</span> : null))}</span>
                            <span />
                        </div>
                    )}
                </div>
            )}
            <ul>{ordered.map((r) => <CollectionRow key={r.name} r={r} mirror={mirror} coverage={cov} labels={labels} span={span} ticks={ticks} ct={ct} wide={wide} />)}</ul>
        </div>
    );
}
