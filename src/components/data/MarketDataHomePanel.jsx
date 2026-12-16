/**
 * Data Manager → "Where market data lives" (16-Dec-2026, backend docs/MARKET_DATA_HOME.md, GET /api/data/home).
 * Production is the ONE home of downloaded market data: its nightly collector downloads (MCX expired candles and
 * 5-minute prices through the Fyers pool, Delta's marks, the exchanges' files) and dev MIRRORS it into its own
 * database. The same panel on both servers:
 *   • this server's role (home or mirror) and where recorded data is read from;
 *   • the collector's jobs — on production its own (Run now / Stop), on dev production's, read-only;
 *   • each downloaded collection here against production (count, newest), the mirror's last copy, "Sync now".
 */
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { HardDrive } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Card } from '../viz/primitives.jsx';
import { istDateTime, num } from '../viz/tokens.js';

const OUTCOME = {
    complete: { tone: 'text-success', text: 'complete — nothing left' },
    partial: { tone: 'text-fg-3', text: 'stopped early (market hours began, a LIVE position opened, or an allowance was used) — continues next night' },
    refused: { tone: 'text-warning', text: 'waited: another download held the Fyers pool' },
    failed: { tone: 'text-danger', text: 'failed' },
};

function roleLine(d) {
    if (d.role === 'home') return 'This server is the HOME of downloaded market data: it downloads it after market hours and keeps the only original.';
    return 'This server MIRRORS production: it never downloads this data itself; it copies what production has into its own database, so backtests read it locally.';
}

function JobRow({ j, canRun, onRun, onStop, busy }) {
    const o = j.lastOutcome ? OUTCOME[j.lastOutcome] || { tone: 'text-fg-4', text: j.lastOutcome } : null;
    return (
        <li className="py-1.5 border-b border-line last:border-0" data-testid="market-data-job">
            <div className="flex items-start gap-2 flex-wrap">
                <span className="text-xs text-fg-2">{j.label}</span>
                <span className="text-2xs text-fg-5">lane {j.lane}</span>
                {j.running && <span className="text-2xs text-primary-ink">running since {istDateTime(j.lastStart)}</span>}
                {canRun && !j.running && <button type="button" disabled={busy} onClick={() => onRun(j.id)} aria-label={`Run ${j.id} now`} className="text-2xs border border-line rounded px-1.5 py-0.5 text-fg-3 hover:text-fg-1 disabled:opacity-50">Run now</button>}
                {canRun && j.running && <button type="button" disabled={busy} onClick={() => onStop(j.id)} aria-label={`Stop ${j.id}`} className="text-2xs border border-line rounded px-1.5 py-0.5 text-danger disabled:opacity-50">Stop</button>}
            </div>
            <p className="text-2xs text-fg-5">
                {j.lastEnd ? <>last run {istDateTime(j.lastEnd)}{j.lastMinutes != null ? ` (${num(j.lastMinutes, 1)} min)` : ''}: <span className={o ? o.tone : ''}>{o ? o.text : '—'}</span></> : 'never run'}
                {j.lastCompleteAt && j.lastOutcome !== 'complete' ? ` · last complete ${istDateTime(j.lastCompleteAt)}` : ''}
                {j.next && !j.running ? ` · next: ${j.next}` : ''}
            </p>
            {j.lastError && <p className="text-2xs text-danger break-all">{j.lastError}</p>}
            {j.summary && j.summary.length > 0 && (
                <details className="text-2xs text-fg-5"><summary className="cursor-pointer">last output ({j.summary.length} lines)</summary>
                    <pre className="whitespace-pre-wrap break-all mt-1">{j.summary.join('\n')}</pre>
                </details>
            )}
        </li>
    );
}

function CollectionRow({ r, mirror }) {
    const l = r.local || {}, h = r.home || null;
    const behind = mirror && h && h.newest && (!l.newest || new Date(h.newest) > new Date(l.newest));
    return (
        <tr className="border-b border-line align-top" data-testid="market-data-collection">
            <td className="py-1 pr-3"><div className="text-fg-2">{r.label}</div><div className="text-2xs text-fg-5">{r.name} · {r.source}</div></td>
            <td className="py-1 px-2 whitespace-nowrap">{l.error ? <span className="text-danger">{l.error}</span> : <>{num(l.count || 0, 0)}<div className="text-2xs text-fg-5">{l.newest ? `newest ${istDateTime(l.newest)}` : 'empty'}</div></>}</td>
            {mirror && <td className="py-1 px-2 whitespace-nowrap">{!h ? '—' : h.error ? <span className="text-danger text-2xs">{h.error}</span> : <>{num(h.count || 0, 0)}<div className="text-2xs text-fg-5">{h.newest ? `newest ${istDateTime(h.newest)}` : 'empty'}</div></>}</td>}
            {mirror && <td className="py-1 px-2 text-2xs">{r.lastSyncAt ? <>copied {istDateTime(r.lastSyncAt)}{r.lastCopied != null ? ` (${num(r.lastCopied, 0)})` : ''}</> : 'not copied yet'}{behind && <div className="text-warning">production has newer documents</div>}</td>}
            <td className="py-1 pl-2 text-2xs text-fg-5">{r.backup === 'none' ? 'not backed up — ' : 'backed up weekly — '}{r.why}</td>
        </tr>
    );
}

export default function MarketDataHomePanel() {
    const [st, setSt] = useState({ data: null, err: null });
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const load = useCallback(() => axios.get(`${API_URL}/data/home`, { timeout: 60000 })
        .then((r) => setSt({ data: r.data, err: null }))
        .catch((e) => setSt((s) => ({ data: s.data, err: e.response?.data?.error || e.message }))), []);
    useEffect(() => { load(); }, [load]);
    const running = st.data && ((st.data.mirror && st.data.mirror.running) || (st.data.jobs || []).some((j) => j.running));
    useEffect(() => { if (!running) return undefined; const t = setInterval(load, 10000); return () => clearInterval(t); }, [running, load]);
    const act = (url, okText) => {
        setBusy(true); setMsg(null);
        axios.post(`${API_URL}${url}`).then(() => { setMsg(okText); return load(); })
            .catch((e) => setMsg(e.response?.data?.error || e.message)).finally(() => setBusy(false));
    };
    const d = st.data;
    const mirror = d && d.role === 'mirror';
    const rows = (d && d.rows) || [];
    const summary = d ? (mirror ? 'mirror of production' : 'home (downloads after market hours)') : null;
    return (
        <div id="market-data-home">
        <Card variant="panel" className="mb-8" title="Where market data lives" icon={HardDrive} docs="data-manager#market-data-home" summary={summary}
            right={<button type="button" onClick={load} className="text-xs px-3 py-1.5 rounded border border-line text-fg-3">Refresh</button>}>
            <div data-testid="market-data-home">
                {st.err && <p className="text-xs text-danger mb-2">Could not read it: {st.err}</p>}
                {!d && !st.err && <p className="text-xs text-fg-5">Reading…</p>}
                {d && (
                    <>
                        <p className="text-xs text-fg-3 mb-1">{roleLine(d)}</p>
                        <p className="text-2xs text-fg-5 mb-3">Recorded data (chain archive, quote tape) is read from: {d.source}.</p>

                        <h3 className="text-sm font-semibold text-fg-2">Nightly collector {d.jobsFrom ? <span className="text-2xs font-normal text-fg-5">({d.jobsFrom})</span> : null}</h3>
                        <p className="text-2xs text-fg-5 mb-1">
                            Downloads run only on production, after market hours (weekdays 00:00–08:30 IST, all weekend) and only while no LIVE position is open, with every connected Fyers account; one MCX job at a time (one Fyers pool), Delta and the exchange files beside it.
                            {d.collector && !d.collector.on && ` Not running here: ${d.collector.why}.`}
                            {d.collector && d.collector.on && d.collector.liveOpen === null && ' Open LIVE positions could not be read: nothing starts until they can.'}
                            {d.collector && d.collector.on && d.collector.liveOpen > 0 && ` ${d.collector.liveOpen} LIVE position${d.collector.liveOpen === 1 ? '' : 's'} open now: downloads wait.`}
                        </p>
                        {d.jobsError && <p className="text-2xs text-warning">Production's collector could not be read: {d.jobsError}</p>}
                        {d.jobs && d.jobs.length > 0 && (
                            <ul className="mb-4">{d.jobs.map((j) => (
                                <JobRow key={j.id} j={j} canRun={!!(d.collector && d.collector.on)} busy={busy}
                                    onRun={(id) => act(`/data/home/collector/${id}/run`, `${id} started`)} onStop={(id) => act(`/data/home/collector/${id}/stop`, `${id} stopping`)} />
                            ))}</ul>
                        )}

                        <h3 className="text-sm font-semibold text-fg-2">Downloaded collections</h3>
                        <p className="text-2xs text-fg-5 mb-1">
                            {mirror ? 'This server against production. The copy runs every 30 minutes (less in NSE hours) and replaces a document production downloaded again.' : 'What this server holds.'}
                            {mirror && d.mirror && d.mirror.lastRun && ` Last copy ${istDateTime(d.mirror.lastRun.at)}${d.mirror.lastRun.ok === false ? ' — with errors' : ''}.`}
                            {mirror && d.mirror && d.mirror.homeError && <span className="text-warning"> Production not reachable: {d.mirror.homeError}</span>}
                            {mirror && d.mirror && !d.mirror.on && ` The copy is off: ${d.mirror.why}.`}
                            {' '}
                            {mirror && d.mirror && d.mirror.on && (
                                <button type="button" disabled={busy || d.mirror.running} onClick={() => act('/data/home/mirror/sync', 'copying from production…')} className="text-primary-ink hover:underline disabled:opacity-50">
                                    {d.mirror.running ? `Copying${d.mirror.progress && d.mirror.progress.current ? ` ${d.mirror.progress.current}` : ''}…` : 'Sync now'}
                                </button>
                            )}
                        </p>
                        {msg && <p className="text-2xs text-fg-3">{msg}</p>}
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead>
                                    <tr className="text-left text-fg-5 border-b border-line">
                                        <th className="font-medium py-1 pr-3">Collection</th>
                                        <th className="font-medium py-1 px-2">{mirror ? 'Here' : 'Stored'}</th>
                                        {mirror && <th className="font-medium py-1 px-2">Production</th>}
                                        {mirror && <th className="font-medium py-1 px-2">Copy</th>}
                                        <th className="font-medium py-1 pl-2">Backup</th>
                                    </tr>
                                </thead>
                                <tbody>{rows.map((r) => <CollectionRow key={r.name} r={r} mirror={mirror} />)}</tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>
        </Card>
        </div>
    );
}
