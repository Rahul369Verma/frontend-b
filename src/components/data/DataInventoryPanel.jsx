/**
 * What data we have (15-Dec-2026) — every dataset the platform holds, from GET /api/data/inventory
 * (backend src/domain/data/datasetCatalog.js + logic/services/dataInventory.js):
 *   what it is · its resolution (every tick / minute / daily) · what it covers · first → last ·
 *   sessions · how much is stored · size · how long it is kept — per instrument on demand —
 *   and the broker plan it is fetched under (Fyers Standard against Prime, with production's
 *   limit replies per day).
 * 25-Dec-2026: the coverage timeline first (which prices, how fine, from when; CoverageTimeline.jsx), then each group's
 * table as a section that folds. A folded section says what it holds and what could not be measured.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Database } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Card } from '../viz/primitives.jsx';
import { istDateTime, istDayLabel, num } from '../viz/tokens.js';
import { bytes, when } from './inventoryFormat.js';
import useRemWidth from '../../hooks/useRemWidth.js';
import CoverageTimeline from './CoverageTimeline.jsx';
import FyersDownloadAccounts from './FyersDownloadAccounts.jsx';
import ResearchHistoryPanel from './ResearchHistoryPanel.jsx';

const WIDE_REM = 64;
const stored = (d) => (d.rows == null ? '—' : `${num(d.rows, 0)} ${d.unit || ''}`.trim());

function Status({ d }) {
    if (d.error) return <p className="text-2xs text-danger mt-0.5">Could not measure: {d.error}</p>;
    if (d.absent) return <p className="text-2xs text-fg-5 mt-0.5">{d.note || 'not on this server'}</p>;
    if (!d.stored && d.limits) return <p className="text-2xs text-warning mt-0.5">Limits: {d.limits}</p>;
    return null;
}

function Parts({ parts }) {
    return (
        <ul className="mt-1 space-y-0.5 text-2xs text-fg-4" data-testid="inventory-parts">
            {parts.map((p) => (
                <li key={p.name || 'all'}>
                    <span className="text-fg-2">{p.name || 'all'}</span>
                    {' · '}{when(p.first)} → {when(p.last)}
                    {p.rows != null && <> · {num(p.rows, 0)}</>}
                    {p.sessions != null && <> · {p.sessions} sessions</>}
                    {p.sizeBytes != null && <> · {bytes(p.sizeBytes)}</>}
                    {p.note && <> · {p.note}</>}
                </li>
            ))}
        </ul>
    );
}

function DatasetName({ d, open, onToggle }) {
    return (
        <>
            <div className="font-medium text-fg-2">{d.name}</div>
            <p className="text-2xs text-fg-5 mt-0.5 max-w-prose">{d.what}</p>
            <Status d={d} />
            {d.parts.length > 0 && (
                <button type="button" onClick={onToggle} aria-expanded={open}
                    className="text-2xs text-primary-ink hover:underline mt-0.5">
                    {open ? 'Hide' : 'Show'} per instrument ({d.parts.length})
                </button>
            )}
            {open && d.parts.length > 0 && <Parts parts={d.parts} />}
        </>
    );
}

function GroupTable({ rows }) {
    const [open, setOpen] = useState({});
    const toggle = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-xs">
                <thead>
                    <tr className="text-left text-fg-5 border-b border-line">
                        <th className="font-medium py-1.5 pr-3 w-[34%]">Dataset</th>
                        <th className="font-medium py-1.5 px-2">Resolution</th>
                        <th className="font-medium py-1.5 px-2">Covers</th>
                        <th className="font-medium py-1.5 px-2 whitespace-nowrap">From → to</th>
                        <th className="font-medium py-1.5 px-2 text-right">Sessions</th>
                        <th className="font-medium py-1.5 px-2 text-right">Stored</th>
                        <th className="font-medium py-1.5 px-2 text-right">Size</th>
                        <th className="font-medium py-1.5 pl-2">Kept</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((d) => (
                        <tr key={d.key} className="align-top border-b border-line/50" data-testid={`inventory-row-${d.key}`}>
                            <td className="py-2 pr-3"><DatasetName d={d} open={!!open[d.key]} onToggle={() => toggle(d.key)} /></td>
                            <td className="py-2 px-2 text-fg-3">{d.resolution}</td>
                            <td className="py-2 px-2 text-fg-4 text-2xs">{d.covers}</td>
                            <td className="py-2 px-2 text-fg-3 whitespace-nowrap">{d.stored ? <>{when(d.first)}<br />→ {when(d.last)}</> : 'not stored'}</td>
                            <td className="py-2 px-2 text-right tabular-nums text-fg-3">{d.sessions ?? '—'}</td>
                            <td className="py-2 px-2 text-right tabular-nums text-fg-3 whitespace-nowrap">{d.stored ? stored(d) : '—'}</td>
                            <td className={`py-2 px-2 text-right tabular-nums text-fg-3 ${d.sizeNote ? 'text-2xs' : 'whitespace-nowrap'}`}>{d.sizeNote || bytes(d.sizeBytes)}</td>
                            <td className="py-2 pl-2 text-fg-4 text-2xs">{d.retention}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function GroupCards({ rows }) {
    const [open, setOpen] = useState({});
    return (
        <div className="space-y-2">
            {rows.map((d) => (
                <div key={d.key} className="rounded-lg border border-line/60 p-3 text-xs" data-testid={`inventory-row-${d.key}`}>
                    <DatasetName d={d} open={!!open[d.key]} onToggle={() => setOpen((o) => ({ ...o, [d.key]: !o[d.key] }))} />
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 mt-2 text-2xs">
                        <dt className="text-fg-5">Resolution</dt><dd className="text-fg-3">{d.resolution}</dd>
                        <dt className="text-fg-5">Covers</dt><dd className="text-fg-3">{d.covers}</dd>
                        <dt className="text-fg-5">From → to</dt><dd className="text-fg-3">{d.stored ? `${when(d.first)} → ${when(d.last)}` : 'not stored'}</dd>
                        {d.sessions != null && <><dt className="text-fg-5">Sessions</dt><dd className="text-fg-3">{d.sessions}</dd></>}
                        {d.stored && <><dt className="text-fg-5">Stored</dt><dd className="text-fg-3">{stored(d)} · {d.sizeNote || bytes(d.sizeBytes)}</dd></>}
                        <dt className="text-fg-5">Kept</dt><dd className="text-fg-3">{d.retention}</dd>
                    </dl>
                </div>
            ))}
        </div>
    );
}

/** What a folded group holds: how many datasets, their size, and anything that could not be measured. */
function groupSummary(g) {
    const have = g.datasets.filter((d) => d.stored && !d.absent && !d.error);
    const failed = g.datasets.filter((d) => d.error).length, none = g.datasets.filter((d) => d.stored && d.absent).length;
    const size = have.reduce((n, d) => n + (d.sizeBytes || 0), 0);
    return [
        have.length ? `${have.length} dataset${have.length === 1 ? '' : 's'}${size ? `, ${bytes(size)}` : ''}` : none || failed ? null : `${g.datasets.length} source${g.datasets.length === 1 ? '' : 's'}, nothing stored`,
        none ? `${have.length ? `${none} ` : 'nothing '}${g.key === 'files' || !have.length ? 'saved here yet' : 'not saved yet'}` : null,
        failed ? `${failed} could not be measured` : null,
    ].filter(Boolean).join('; ');
}

function FyersPlan({ fyers, wide }) {
    if (!fyers) return null;
    const u = fyers.usage || {};
    const days = (u.limitDays || []).filter((d) => d.limited > 0);
    return (
        <section data-testid="inventory-fyers">
            <p className="text-2xs text-fg-5 mb-2">Fyers&apos; published limits as of {istDayLabel(fyers.asOf)}. Facts, not settings: the request budget on this server is configured separately.</p>
            <div className="overflow-x-auto">
                <table className="w-full text-xs">
                    <thead>
                        <tr className="text-left text-fg-5 border-b border-line">
                            <th className="font-medium py-1 pr-3">What</th>
                            <th className="font-medium py-1 px-2">Standard (now)</th>
                            <th className="font-medium py-1 pl-2">Prime</th>
                        </tr>
                    </thead>
                    <tbody>
                        {fyers.rows.map((r) => (
                            <tr key={r.what} className="border-b border-line/50 align-top">
                                <td className={`py-1 pr-3 text-fg-3 ${wide ? 'whitespace-nowrap' : ''}`}>{r.what}</td>
                                <td className="py-1 px-2 text-fg-2">{r.standard}</td>
                                <td className="py-1 pl-2 text-fg-2">{r.prime}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <ul className="list-disc ml-4 mt-2 text-2xs text-fg-4 space-y-0.5">
                {(fyers.rules || []).map((r) => <li key={r}>{r}</li>)}
            </ul>
            <div className="mt-3 text-xs">
                <h4 className="font-semibold text-fg-2">Limit replies from Fyers, production, last 14 days</h4>
                {u.error && <p className="text-2xs text-danger">Could not read: {u.error}</p>}
                {!u.error && days.length === 0 && <p className="text-2xs text-fg-5">None recorded.</p>}
                {days.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1">
                        {days.map((d) => (
                            <span key={d.day} className={`text-2xs px-2 py-0.5 rounded border ${d.limited >= 20 ? 'border-red-700 text-danger' : 'border-line text-fg-3'}`}
                                title={`${d.limited} times Fyers refused requests (per-minute limit); ${d.pressure} warnings at 70% of the budget`}>
                                {istDayLabel(d.day, { year: false })} · {d.limited}
                            </span>
                        ))}
                    </div>
                )}
                {u.budget && (
                    <p className="text-2xs text-fg-5 mt-1">
                        This server now: {u.budget.lastMinute} requests in the last minute (its own budget allows {u.budget.perMinuteBudget});
                        {' '}{num(u.budget.grantedTotal, 0)} since it started; {u.budget.limitReplies} limit replies.
                    </p>
                )}
            </div>
            <p className="text-2xs text-fg-5 mt-2">
                Sources:{' '}
                {fyers.sources.map((s, i) => (
                    <React.Fragment key={s.url}>
                        {i > 0 && ' · '}
                        <a href={s.url} target="_blank" rel="noreferrer" className="text-primary-ink hover:underline">{s.label}</a>
                    </React.Fragment>
                ))}
            </p>
        </section>
    );
}

const planSummary = (f) => {
    const n = ((f.usage && f.usage.limitDays) || []).filter((x) => x.limited > 0).length;
    return n ? `Fyers refused requests at a limit on ${n} of the last 14 days` : 'No limit reply from Fyers in the last 14 days';
};

export default function DataInventoryPanel() {
    const ref = useRef(null);
    const rem = useRemWidth(ref);
    const wide = rem == null ? true : rem >= WIDE_REM;
    const [st, setSt] = useState({ data: null, err: null, loading: true });
    const fetchInv = useCallback((refresh = false) => axios.get(`${API_URL}/data/inventory${refresh ? '?refresh=1' : ''}`, { timeout: 120000 })
        .then((r) => setSt({ data: r.data, err: null, loading: false }))
        .catch((e) => setSt((s) => ({ data: s.data, err: e.response?.data?.error || e.message, loading: false }))), []);
    useEffect(() => { fetchInv(false); }, [fetchInv]);
    const d = st.data;
    const all = d ? d.groups.flatMap((g) => g.datasets) : [];
    const storedCount = all.filter((x) => x.stored && !x.absent).length;
    const summary = d ? `${storedCount} stored datasets · ${all.filter((x) => x.granularity === 'tick' && !x.absent).length ? 'every tick, ' : ''}minute and daily data · measured ${istDateTime(d.generatedAt)}` : null;
    return (
        <Card ref={ref} variant="panel" className="mb-8" title="What data we have" icon={Database} docs="data-manager#inventory" summary={summary}
            right={(
                <span className="inline-flex items-center gap-2 flex-wrap">
                    {d && <span className="text-2xs text-fg-5">measured {istDateTime(d.generatedAt)}{d.cached ? ' (saved copy, up to 15 min old)' : ''}</span>}
                    <button type="button" onClick={() => { setSt((s) => ({ ...s, loading: true })); fetchInv(true); }} disabled={st.loading}
                        className="text-xs px-3 py-1.5 rounded border border-line text-fg-3 disabled:opacity-40">
                        {st.loading ? 'Measuring…' : 'Measure again'}
                    </button>
                </span>
            )}>
            <div data-testid="data-inventory">
                {st.err && <p className="text-xs text-danger mb-2">Inventory failed: {st.err}</p>}
                {!d && st.loading && <p className="text-xs text-fg-5">Measuring every store… (up to a minute the first time)</p>}
                {d && (
                    <>
                        {d.researchSource && (
                            <p className="text-2xs text-fg-5 mb-3">Recorded data read from: {d.researchSource.source}. This server: {d.server}.</p>
                        )}
                        <CoverageTimeline data={d} wide={wide} />
                        <div className="space-y-2 mb-5">
                            {/* with the timeline above, the tables start folded; an older server sends no timeline and they stay open */}
                            {d.groups.map((g) => (
                                <Card key={g.key} title={g.title} storageKey={`inventory-group-${g.key}${d.timeline ? '' : '-open'}`} defaultOpen={!d.timeline} summary={groupSummary(g)}>
                                    <p className="text-2xs text-fg-5 mb-1.5 max-w-prose">{g.note}</p>
                                    {wide ? <GroupTable rows={g.datasets} /> : <GroupCards rows={g.datasets} />}
                                </Card>
                            ))}
                            {d.fyers && (
                                <Card title={`Broker plan: Fyers ${d.fyers.current}, and what Prime changes`} storageKey={`inventory-plan${d.timeline ? '' : '-open'}`} defaultOpen={!d.timeline}
                                    summary={planSummary(d.fyers)}>
                                    <FyersPlan fyers={d.fyers} wide={wide} />
                                </Card>
                            )}
                        </div>
                        <FyersDownloadAccounts wide={wide} />
                        <ResearchHistoryPanel />
                    </>
                )}
            </div>
        </Card>
    );
}
