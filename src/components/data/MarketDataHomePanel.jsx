/**
 * Data Manager → "Where market data lives" (16-Dec-2026, backend docs/MARKET_DATA_HOME.md, GET /api/data/home).
 * Production is the ONE home of downloaded market data: its nightly collector downloads (MCX expired candles and
 * 5-minute prices through the Fyers pool, Delta's marks, the exchanges' files) and dev MIRRORS it into its own
 * database. The same panel on both servers:
 *   • this server's role (home or mirror) and where recorded data is read from;
 *   • the collector's jobs — on production its own (Run now / Stop / Pause / Resume, each job's schedule), on dev
 *     production's, read-only;
 *   • the collector's settings (20-Dec-2026, user: "frontend should give all the access to start pause …"): start by
 *     themselves after market hours, Run now at any hour, wait while a LIVE position is open; and (23-Dec-2026) how
 *     long a just-expired contract is asked again, which older empty contracts are asked once more, and from which
 *     day the indexes' own 1-minute prices are saved — each with its default or yours; editable on production,
 *     shown read-only on a mirror; and (23-Dec-2026, user: "we need to save everything … everything fyers have")
 *     what is recorded and kept: how long the recorded option chains are kept (forever by default), how many strikes
 *     each recorded chain holds, and which expired index options are saved at 1-minute and at 5 seconds;
 *   • each downloaded collection here against production (count, newest), the mirror's last copy, "Sync now".
 */
import React, { useCallback, useEffect, useId, useState } from 'react';
import axios from 'axios';
import { HardDrive } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Card, Chip } from '../viz/primitives.jsx';
import { istDateTime, num } from '../viz/tokens.js';
import { RECORDING_SETTING_TEXT, SETTING_TEXT, VALUE_SETTING_TEXT, minutesText, settingOrigin } from './downloadControls.js';

const OUTCOME = {
    complete: { tone: 'text-success', text: 'complete — nothing left' },
    partial: { tone: 'text-fg-3', text: 'stopped early (market hours began, a LIVE position opened, an allowance was used, or you stopped it) — continues at its next run' },
    refused: { tone: 'text-warning', text: 'waited: another download held the Fyers pool' },
    failed: { tone: 'text-danger', text: 'failed' },
};

function roleLine(d) {
    if (d.role === 'home') return 'This server is the HOME of downloaded market data: it downloads it after market hours and keeps the only original.';
    return 'This server MIRRORS production: it never downloads this data itself; it copies what production has into its own database, so backtests read it locally.';
}

const BTN = 'text-2xs border border-line rounded px-1.5 py-0.5 text-fg-3 hover:text-fg-1 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';

/** An on/off setting: a real switch (keyboard, announced state), named by its visible label. */
function Switch({ on, disabled, onChange, label, hint, origin }) {
    const id = useId();
    return (
        <div className="flex items-start gap-2 py-1">
            <button type="button" role="switch" aria-checked={!!on} aria-labelledby={id} disabled={disabled} onClick={() => onChange(!on)}
                className={`mt-0.5 w-8 h-5 shrink-0 rounded-full p-0.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 ${on ? 'bg-success' : 'bg-slate-600'}`}>
                <span className={`block w-4 h-4 bg-white border border-gray-300 rounded-full transition-transform ${on ? 'translate-x-3' : 'translate-x-0'}`} />
            </button>
            <div>
                <span id={id} className="text-xs text-fg-2">{label}</span>
                {origin && <span className="text-2xs text-fg-5 ml-2">{origin}</span>}
                {hint && <p className="text-2xs text-fg-5">{hint}</p>}
            </div>
        </div>
    );
}

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

/**
 * A setting that holds a number or a day (23-Dec-2026): its value, yours or the default, saved through the server
 * (which checks it and says why when it refuses); "Use default" forgets yours. A number whose kind has a `word`
 * ('forever', 'all') shows a tick box for it (t.wordLabel).
 */
function ValueSetting({ k, t, value, kind, dflt, isSet, editable, busy, onSet }) {
    const shown = value == null ? '' : String(value);
    // the value being edited; a new value from the server remounts this (its key) and starts from it
    const [v, setV] = useState(shown);
    const day = !!kind && kind.type === 'day';
    const word = kind && kind.word ? kind.word : null;
    const isWord = !!word && v === word;
    const wordText = (x) => (word && x === word ? (t.wordLabel || word) : x);
    return (
        <div className="py-1" data-testid={`setting-${k}`}>
            <div className="flex items-center gap-2 flex-wrap text-xs text-fg-2">
                <span>{t.label}</span>
                <input type={day ? 'date' : 'number'} value={isWord ? '' : v} disabled={!editable || busy || isWord} onChange={(e) => setV(e.target.value)} aria-label={t.label}
                    min={kind ? kind.min : undefined} max={day ? istToday() : kind ? kind.max : undefined} step={day ? undefined : 1}
                    className={`${day ? 'w-36' : 'w-16'} bg-transparent border border-line rounded px-1 py-0.5 text-fg-2 disabled:opacity-60`} />
                {t.unit && !isWord && <span className="text-2xs text-fg-5">{t.unit}</span>}
                {word && (
                    <label className="inline-flex items-center gap-1 text-2xs text-fg-3">
                        <input type="checkbox" checked={isWord} disabled={!editable || busy} aria-label={`${t.label} ${t.wordLabel || word}`}
                            onChange={(e) => setV(e.target.checked ? word : '')} />
                        {t.wordLabel || word}
                    </label>
                )}
                <span className="text-2xs text-fg-5">{settingOrigin(isSet, wordText(dflt))}</span>
                {editable && v !== shown && v !== '' && (
                    <button type="button" className={BTN} disabled={busy} onClick={() => onSet({ [k]: day || v === word ? v : Number(v) })}>Save</button>
                )}
                {editable && isSet && <button type="button" className={BTN} disabled={busy} onClick={() => onSet({ [k]: null })}>Use default</button>}
            </div>
            {t.hint && <p className="text-2xs text-fg-5">{t.hint}</p>}
        </div>
    );
}

/** The collector's settings: editable on the home (production), read-only on a mirror. */
function CollectorSettings({ settings, settingsSet, range, editable, busy, onSet }) {
    if (!settings) return null;
    const set = new Set(settingsSet || []);
    const kinds = (range && range.kinds) || {};
    const defaults = (range && range.defaults) || {};
    return (
        <div className="rounded border border-line px-3 py-2 mb-3" data-testid="collector-settings">
            {Object.entries(SETTING_TEXT).map(([k, t]) => (
                <Switch key={k} on={settings[k]} disabled={!editable || busy} label={t.label} hint={t.hint}
                    origin={k in defaults ? settingOrigin(set.has(k), defaults[k] ? 'on' : 'off') : null}
                    onChange={(v) => onSet({ [k]: v })} />
            ))}
            {/* a server from before 23-Dec-2026 sends none of these */}
            {Object.entries(VALUE_SETTING_TEXT).filter(([k]) => settings[k] !== undefined).map(([k, t]) => (
                <ValueSetting key={`${k}:${String(settings[k])}`} k={k} t={t} value={settings[k]} kind={kinds[k]} dflt={defaults[k]} isSet={set.has(k)}
                    editable={editable} busy={busy} onSet={onSet} />
            ))}
            {Object.keys(RECORDING_SETTING_TEXT).some((k) => settings[k] !== undefined) && (
                <div className="mt-2 pt-2 border-t border-line-0" data-testid="recording-settings">
                    <p className="text-2xs font-semibold text-fg-3">What is recorded and kept</p>
                    {Object.entries(RECORDING_SETTING_TEXT).filter(([k]) => settings[k] !== undefined).map(([k, t]) => (
                        <ValueSetting key={`${k}:${String(settings[k])}`} k={k} t={t} value={settings[k]} kind={kinds[k]} dflt={defaults[k]} isSet={set.has(k)}
                            editable={editable} busy={busy} onSet={onSet} />
                    ))}
                </div>
            )}
            {!editable && <p className="text-2xs text-fg-5 mt-1">Production's settings, read-only here: change them on production's Data Manager.</p>}
        </div>
    );
}

/** A job's schedule (minutes): look again after a complete run, try again after an early stop, the time box. */
function ScheduleEditor({ j, busy, onSave }) {
    const sch = j.schedule;
    const [v, setV] = useState(() => ({ every: sch.every, retry: sch.retry, maxMin: sch.maxMin }));
    const rows = [
        ['every', 'After a complete run, look for new data again after'],
        ['retry', 'After a run that stopped early, try again after'],
        ['maxMin', 'Stop one run after (its time box)'],
    ];
    const changed = rows.some(([k]) => Number(v[k]) !== sch[k]);
    return (
        <details className="text-2xs text-fg-5 mt-0.5" data-testid="job-schedule">
            <summary className="cursor-pointer">schedule: again after {minutesText(sch.every)}, retry after {minutesText(sch.retry)}, at most {minutesText(sch.maxMin)} a run{Object.keys(sch.set || {}).length ? ' (your settings)' : ''}</summary>
            <div className="mt-1 space-y-1">
                {rows.map(([k, label]) => (
                    <label key={k} className="flex items-center gap-2 flex-wrap">
                        <span className="text-fg-4 w-72 max-w-full">{label}</span>
                        <input type="number" min="5" step="5" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })}
                            aria-label={`${j.id} ${k} minutes`} className="w-20 bg-transparent border border-line rounded px-1 py-0.5 text-fg-2" />
                        <span>min{sch.defaults && sch.defaults[k] !== Number(v[k]) ? ` (default ${minutesText(sch.defaults[k])})` : ''}</span>
                    </label>
                ))}
                <div className="flex gap-2">
                    <button type="button" className={BTN} disabled={busy || !changed} onClick={() => onSave(j.id, { every: Number(v.every), retry: Number(v.retry), maxMin: Number(v.maxMin) })}>Save schedule</button>
                    {Object.keys(sch.set || {}).length > 0 && (
                        <button type="button" className={BTN} disabled={busy} onClick={() => { setV({ ...sch.defaults }); onSave(j.id, { every: null, retry: null, maxMin: null }); }}>Use defaults</button>
                    )}
                </div>
            </div>
        </details>
    );
}

function JobRow({ j, canRun, onRun, onStop, onPause, onResume, onSchedule, busy }) {
    const o = j.lastOutcome ? OUTCOME[j.lastOutcome] || { tone: 'text-fg-4', text: j.lastOutcome } : null;
    return (
        <li className="py-1.5 border-b border-line last:border-0" data-testid="market-data-job">
            <div className="flex items-start gap-2 flex-wrap">
                <span className="text-xs text-fg-2">{j.label}</span>
                <span className="text-2xs text-fg-5">lane {j.lane}</span>
                {j.paused && <Chip tone="warning" title={j.pausedAt ? `paused ${istDateTime(j.pausedAt)}` : undefined}>paused</Chip>}
                {j.running && <span className="text-2xs text-primary-ink">running since {istDateTime(j.lastStart)}{j.trigger === 'manual' ? ' — started by you' : ''}{j.anyHours ? ', not stopped by market hours' : ''}</span>}
                {canRun && !j.running && <button type="button" disabled={busy} onClick={() => onRun(j.id)} aria-label={`Run ${j.id} now`} className={BTN}>Run now</button>}
                {canRun && j.running && <button type="button" disabled={busy} onClick={() => onStop(j.id)} aria-label={`Stop ${j.id}`} title="Stop this run; the schedule starts it again later" className={`${BTN} text-danger`}>Stop</button>}
                {canRun && !j.paused && <button type="button" disabled={busy} onClick={() => onPause(j.id)} aria-label={`Pause ${j.id}`} title="Stop it if it runs, and do not start it again until you resume it" className={BTN}>Pause</button>}
                {canRun && j.paused && <button type="button" disabled={busy} onClick={() => onResume(j.id)} aria-label={`Resume ${j.id}`} title="Back to its schedule" className={BTN}>Resume</button>}
            </div>
            <p className="text-2xs text-fg-5">
                {j.lastEnd ? <>last run {istDateTime(j.lastEnd)}{j.lastMinutes != null ? ` (${num(j.lastMinutes, 1)} min)` : ''}: <span className={o ? o.tone : ''}>{o ? o.text : '—'}</span>{j.stoppedFor && j.lastOutcome !== 'complete' ? ` — ${j.stoppedFor}` : ''}</> : 'never run'}
                {j.lastCompleteAt && j.lastOutcome !== 'complete' ? ` · last complete ${istDateTime(j.lastCompleteAt)}` : ''}
                {j.next && !j.running ? ` · next: ${j.next}` : ''}
            </p>
            {j.lastError && <p className="text-2xs text-danger break-all">{j.lastError}</p>}
            {j.running && j.tail && (
                <details className="text-2xs text-fg-5" open><summary className="cursor-pointer">live output</summary>
                    <pre className="whitespace-pre-wrap break-all mt-1 max-h-40 overflow-y-auto">{String(j.tail).split('\n').slice(-12).join('\n')}</pre>
                </details>
            )}
            {j.summary && j.summary.length > 0 && (
                <details className="text-2xs text-fg-5"><summary className="cursor-pointer">last output ({j.summary.length} lines)</summary>
                    <pre className="whitespace-pre-wrap break-all mt-1">{j.summary.join('\n')}</pre>
                </details>
            )}
            {canRun && j.schedule && <ScheduleEditor j={j} busy={busy} onSave={onSchedule} />}
            {!canRun && j.schedule && <p className="text-2xs text-fg-5">schedule: again after {minutesText(j.schedule.every)}, retry after {minutesText(j.schedule.retry)}, at most {minutesText(j.schedule.maxMin)} a run</p>}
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
    const act = (url, okText, { method = 'post', body } = {}) => {
        setBusy(true); setMsg(null);
        const req = method === 'put' ? axios.put(`${API_URL}${url}`, body) : body === undefined ? axios.post(`${API_URL}${url}`) : axios.post(`${API_URL}${url}`, body);
        // the server's notes ride along (a retention change: "kept forever (was 365d)", when deleting would start)
        req.then((r) => { setMsg([okText, ...((r && r.data && r.data.notes) || [])].join(' — ')); return load(); })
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
                            Downloads run only on production, through the connected Fyers accounts (each at the share of its limit set under Fyers accounts for downloads); one job at a time in each lane, the lanes side by side.
                            {d.collector && d.collector.on && (d.collector.night ? ' Now: after market hours.' : ' Now: market hours.')}
                            {d.collector && !d.collector.on && ` Not running here: ${d.collector.why}.`}
                            {d.collector && d.collector.on && d.collector.liveOpen === null && ' Open LIVE positions could not be read: nothing starts until they can.'}
                            {d.collector && d.collector.on && d.collector.liveOpen > 0 && ` ${d.collector.liveOpen} LIVE position${d.collector.liveOpen === 1 ? '' : 's'} open now: downloads wait.`}
                        </p>
                        {d.jobsError && <p className="text-2xs text-warning">Production's collector could not be read: {d.jobsError}</p>}
                        <CollectorSettings settings={d.settings} settingsSet={d.settingsSet} range={d.settingsRange} editable={!!(d.collector && d.collector.on)} busy={busy}
                            onSet={(patch) => act('/data/home/settings', 'setting saved', { method: 'put', body: patch })} />
                        {msg && !mirror && <p className="text-2xs text-fg-3 mb-1" role="status">{msg}</p>}
                        {d.jobs && d.jobs.length > 0 && (
                            <ul className="mb-4">{d.jobs.map((j) => (
                                <JobRow key={j.id} j={j} canRun={!!(d.collector && d.collector.on)} busy={busy}
                                    onRun={(id) => act(`/data/home/collector/${id}/run`, `${id} started`)} onStop={(id) => act(`/data/home/collector/${id}/stop`, `${id} stopping`)}
                                    onPause={(id) => act(`/data/home/collector/${id}/pause`, `${id} paused`)} onResume={(id) => act(`/data/home/collector/${id}/resume`, `${id} resumed`)}
                                    onSchedule={(id, cfg) => act(`/data/home/collector/${id}/schedule`, `${id}: schedule saved`, { method: 'put', body: cfg })} />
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
                        {msg && mirror && <p className="text-2xs text-fg-3" role="status">{msg}</p>}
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
