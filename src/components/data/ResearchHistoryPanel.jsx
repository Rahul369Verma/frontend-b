/**
 * Data Manager → "Research history (Auto, backtests)" (22-Dec-2026, user: "why download is slow because we have fyers
 * prime in Mohit … always use that"). The Auto optimizer, backtests, sweeps and the single-leg optimizer load their
 * candles through the Prime account first (backend logic/services/researchHistory.js); what it cannot serve comes
 * through this server's trading account. Shows the route now and why, this server's settings (on/off, the pace, stop
 * after N refusals — default or yours, validated by the server), today's use and refusals, and "Use again now".
 */
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config/api.js';
import { num } from '../viz/tokens.js';
import { useConfirm } from '../confirmContext.js';
import { backText } from './downloadControls.js';
import { routeText, settingOrigin, todayText, strikesText, loginText, refusalTime } from './researchHistoryFormat.js';

const BTN = 'text-2xs border border-line rounded px-1.5 py-0.5 text-fg-3 hover:text-fg-1 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';
const SELECT = 'text-2xs bg-transparent border border-line rounded px-1 py-0.5 text-fg-3 disabled:opacity-50';

export default function ResearchHistoryPanel() {
    const [st, setSt] = useState({ data: null, err: null });
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const [pace, setPace] = useState('');
    const confirm = useConfirm();
    // an answer without a route (an older server without this endpoint) is said, never rendered half
    const take = useCallback((data) => {
        if (!data || !data.route || !data.settings) { setSt({ data: null, err: 'this server does not report research history (an older version?)' }); return; }
        setSt({ data, err: null });
        setPace(String(data.settings.perMin?.value ?? ''));
    }, []);
    const load = useCallback(() => axios.get(`${API_URL}/data/research-history`, { timeout: 30000 })
        .then((r) => take(r.data))
        .catch((e) => setSt((s) => ({ data: s.data, err: e.response?.data?.error || e.message }))), [take]);
    useEffect(() => { load(); }, [load]);
    const save = (body, okText) => {
        setBusy(true); setMsg(null);
        axios.put(`${API_URL}/data/research-history/settings`, body)
            .then((r) => { take(r.data); setMsg(okText); })
            .catch((e) => setSt((s) => ({ ...s, err: e.response?.data?.error || e.message })))
            .finally(() => setBusy(false));
    };
    const useAgain = async () => {
        const s = st.data?.today?.strikes;
        const ok = await confirm({
            title: 'Use the Prime account again today?',
            body: `Research here stopped after its own per-minute refusal${s && s.here === 1 ? '' : 's'}. It will run again until its next refusal. Production's and ours together: ${s ? s.together : '?'} today; Fyers blocks the user for the day after ${s ? s.fyersBlocksAfter : 3}, the account owner's own use included.`,
            confirmLabel: 'Use again now',
            danger: true,
        });
        if (!ok) return;
        setBusy(true); setMsg(null);
        axios.post(`${API_URL}/data/research-history/use-again`)
            .then((r) => { take(r.data); setMsg('Research uses the Prime account again until its next refusal.'); })
            .catch((e) => setSt((s2) => ({ ...s2, err: e.response?.data?.error || e.message })))
            .finally(() => setBusy(false));
    };
    const d = st.data;
    const set = d && d.settings;
    const t = d && d.today;
    const stoppedHere = d && d.route && !d.route.via && /stopped for today here/.test(d.route.why || '');
    const paceField = set && set.perMin;
    const paceNum = Number(pace);
    const paceValid = paceField && Number.isInteger(paceNum) && paceNum >= paceField.min && paceNum <= paceField.max;
    return (
        <section className="mt-5" data-testid="research-history">
            <h3 className="text-sm font-semibold text-fg-2">Research history (Auto, backtests)</h3>
            <p className="text-2xs text-fg-5 mb-2">
                The Auto optimizer, backtests, sweeps and the single-leg optimizer load their candles through the Prime account first (Fyers Prime: 500 requests a minute). What it cannot serve comes through this server's trading account as before. Live trading never uses it.
                {' '}
                <button type="button" onClick={load} className="text-primary-ink hover:underline">Refresh</button>
            </p>
            {st.err && <p className="text-2xs text-danger">Could not do it: {st.err}</p>}
            {msg && <p className="text-2xs text-fg-3 mb-2" role="status">{msg}</p>}
            {d && (
                <>
                    <p className={`text-xs mb-1 ${d.route.via ? 'text-success' : 'text-warning'}`} data-testid="research-route">{routeText(d)}</p>
                    {!d.route.via && backText(d.route.backAt) && <p className="text-2xs text-fg-4 mb-1">{backText(d.route.backAt)}</p>}
                    {stoppedHere && (d.useAgain && d.useAgain.ok
                        ? <button type="button" className={`${BTN} mb-2`} disabled={busy} onClick={useAgain}>Use again now</button>
                        : d.useAgain && d.useAgain.why && <p className="text-2xs text-fg-5 mb-2">can't be used again today: {d.useAgain.why}</p>)}
                    {set && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-fg-4 mb-2" data-testid="research-settings">
                            <span className="inline-flex items-center gap-1">
                                <button type="button" className={BTN} disabled={busy} aria-label={set.on.value ? 'Stop using the Prime account for research' : 'Use the Prime account for research'}
                                    onClick={() => save({ on: !set.on.value }, set.on.value ? 'Research history uses the trading account only.' : 'Research history uses the Prime account first.')}>
                                    {set.on.value ? 'On — switch off' : 'Off — switch on'}
                                </button>
                                <span className="text-fg-5">{settingOrigin(set.on, (v) => (v ? 'on' : 'off'))}</span>
                                {set.on.yours && <button type="button" className="text-primary-ink hover:underline" disabled={busy} onClick={() => save({ on: null }, 'On/off back to the default.')}>default</button>}
                            </span>
                            <label className="inline-flex items-center gap-1">
                                <span>pace</span>
                                <input type="number" aria-label="Research pace per minute" className={`${SELECT} w-16`} min={paceField.min} max={paceField.max} step={1}
                                    value={pace} disabled={busy} onChange={(e) => setPace(e.target.value)}
                                    title={`Requests a minute through the Prime account, ${paceField.min}–${paceField.max} (the most is 90% of Prime's 500: the account's owner uses it too).`} />
                                <span>a minute</span>
                                <button type="button" className={BTN} disabled={busy || !paceValid || paceNum === paceField.value} onClick={() => save({ perMin: paceNum }, `Pace ${num(paceNum, 0)} a minute.`)}>Save</button>
                                <span className="text-fg-5">{settingOrigin(paceField)}</span>
                                {paceField.yours && <button type="button" className="text-primary-ink hover:underline" disabled={busy} onClick={() => save({ perMin: null }, 'Pace back to the default.')}>default</button>}
                            </label>
                            {pace !== '' && !paceValid && <span className="text-danger">{paceField.min}–{paceField.max} a minute</span>}
                            <label className="inline-flex items-center gap-1">
                                <span>stop for the day after</span>
                                <select aria-label="Research stop after refusals" className={SELECT} disabled={busy}
                                    value={set.stopAfter.yours ? String(set.stopAfter.value) : ''}
                                    onChange={(e) => save({ stopAfter: e.target.value === '' ? null : Number(e.target.value) }, 'Saved.')}
                                    title="Per-minute refusals of research here after which it stops using the Prime account until 00:00 IST. Fyers blocks the user for the day after more than 3, production's and the owner's included.">
                                    <option value="">{`default (${set.stopAfter.default})`}</option>
                                    {Array.from({ length: set.stopAfter.max - set.stopAfter.min + 1 }, (_, i) => set.stopAfter.min + i).map((n) => <option key={n} value={String(n)}>{`${n} refusal${n === 1 ? '' : 's'}`}</option>)}
                                </select>
                            </label>
                        </div>
                    )}
                    <p className="text-2xs text-fg-4" data-testid="research-today">{todayText(t)}</p>
                    {t && t.strikes && <p className={`text-2xs ${t.strikes.together ? 'text-warning' : 'text-fg-5'}`}>{strikesText(t)}</p>}
                    {t && t.refusals && t.refusals.length > 0 && (
                        <details className="text-2xs text-fg-5 mt-0.5">
                            <summary className="cursor-pointer">today's refusals here ({t.refusals.length})</summary>
                            <ul className="mt-1 space-y-0.5">
                                {t.refusals.map((x, i) => <li key={`${x.at}-${i}`} className="break-all"><span className="tabular-nums text-fg-4">{refusalTime(x)}</span> {x.kind}: {x.text}</li>)}
                            </ul>
                        </details>
                    )}
                    {(d.logins || []).map((l) => <p key={l.id} className={`text-2xs ${l.ok ? 'text-fg-5' : 'text-warning'}`}>{loginText(l)}</p>)}
                    {Array.isArray(d.rules) && (
                        <details className="text-2xs text-fg-5 mt-1">
                            <summary className="cursor-pointer">how it works</summary>
                            <ul className="mt-1 list-disc pl-4 space-y-0.5">{d.rules.map((r) => <li key={r}>{r}</li>)}</ul>
                        </details>
                    )}
                </>
            )}
        </section>
    );
}
