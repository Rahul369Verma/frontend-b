/**
 * Data Manager → "Fyers accounts for downloads" (16-Dec-2026): every connected Fyers user the research downloads
 * spread their requests over (backend logic/services/fyersPool.js, GET /api/data/fyers-accounts), the token each would
 * use (this server's own, or production's borrowed read-only), its plan, its pace right now and today's use.
 * Accounts are added in Settings → Broker accounts. Here: the plan mark, and whether an account downloads at all —
 * every account downloads by default, only after market hours (weekdays 15:50–08:30 IST, all weekend; a trading account from midnight) and only on
 * production while no LIVE position is open; a server's trading account (e.g. Main) keeps its day's cap for its
 * trades — weekday nights only once a day without a Fyers daily cap is measured (user, 17-Dec-2026). The row's
 * status shows the server's own reason (`paceWhy`) when an account may not download now.
 */
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config/api.js';
import { istDateTime, num } from '../viz/tokens.js';

function planText(r) {
    if (r.plan === 'prime') return `Prime (proven ${r.noDailyCapDay})`;
    if (r.declaredPlan === 'prime') return 'Prime marked — paced as Standard until proven';
    return 'Standard';
}

function tokenText(r) {
    if (!r.token) return r.why || 'no valid token';
    const from = r.token.origin === 'production' ? `borrowed from production ("${r.token.label}")` : `this server ("${r.token.label}")`;
    return `${from}${r.token.validUntil ? ` · valid until ${istDateTime(r.token.validUntil)}` : ''}`;
}

function todayText(r) {
    const t = r.today || {};
    const parts = [`${num(t.requests || 0, 0)} requests`];
    if (t.expiredIntradayCap != null) parts.push(t.allowanceUsed ? 'expired-intraday allowance used' : `expired intraday ${t.expiredIntraday || 0}/${t.expiredIntradayCap}`);
    else if (t.expiredIntraday) parts.push(`expired intraday ${num(t.expiredIntraday, 0)}`);
    if (t.strikes) parts.push(`${t.strikes} per-minute refusal${t.strikes === 1 ? '' : 's'}`);
    return parts.join(' · ');
}

function statusText(r) {
    if (r.off) return { tone: 'text-fg-4', text: `not used for downloads: ${r.off}` };
    if (!r.token) return { tone: 'text-fg-5', text: 'not usable' };
    if (r.today && r.today.retired) return { tone: 'text-danger', text: `retired for today: ${r.today.retired}` };
    if (r.pacePerMin === 0 && r.paceWhy) return { tone: 'text-fg-4', text: r.paceWhy };
    if (r.pacePerMin === 0 && r.nightOnly) return { tone: 'text-fg-4', text: 'trading account — downloads only at night (weekdays 00:00–08:30 IST, all weekend)' };
    if (r.pacePerMin === 0) return { tone: 'text-fg-4', text: 'resting — no budget for downloads right now' };
    return { tone: 'text-fg-3', text: `up to ${num(r.pacePerMin, 0)} a minute now` };
}

function Notes({ r }) {
    return (
        <>
            {r.shared && <div className="text-2xs text-warning">trading account of {r.shared} — shares its budget</div>}
            {r.outsideUse && <div className="text-2xs text-warning">downloads only — someone else also uses it: 90% of its minute and of its daily cap; pauses at its first per-minute refusal, stops for the day at the second</div>}
            {r.loginBlocked && <div className="text-2xs text-fg-5">not logged in here: production trades on that same app ({r.loginBlocked.join(', ')})</div>}
            {r.refusesOld && <div className="text-2xs text-fg-5">refused data older than 2 years today — not asked for it</div>}
            {r.noDailyCapDay && r.plan !== 'prime' && <div className="text-2xs text-fg-5">no daily cap on expired intraday (served more than 10 on {r.noDailyCapDay})</div>}
            {r.nightOnly && r.uncappedDay && <div className="text-2xs text-fg-5">no Fyers daily cap measured (its server sent more than the plan's daily cap on {r.uncappedDay}) — weekday nights allowed</div>}
            {r.lastError && <div className="text-2xs text-fg-5 break-all" title={r.lastError}>last refusal: {r.lastError.slice(0, 90)}</div>}
        </>
    );
}

/** On/off for downloads. `downloads` null = the default rule: every account on (a trading account only at night). */
function DownloadsSwitch({ r, onSet, busy }) {
    const on = !r.off;
    const tip = on ? 'Stop using this account for research downloads.' : 'Use this account for research downloads. Downloads run only after market hours (weekdays 15:50–08:30 IST, all weekend; a trading account from midnight); a server\'s trading account keeps its day\'s cap for its trades.';
    return (
        <span className="inline-flex items-center gap-2 mt-1">
            <button type="button" disabled={busy} onClick={() => onSet(r, !on)} title={tip}
                className="text-2xs border border-line rounded px-1.5 py-0.5 text-fg-3 hover:text-fg-1 disabled:opacity-50"
                aria-label={`${on ? 'Stop' : 'Start'} downloads on ${r.label}`}>
                {on ? 'Stop downloads' : 'Use for downloads'}
            </button>
            {r.downloads != null && (
                <button type="button" disabled={busy} onClick={() => onSet(r, null)} className="text-2xs text-primary-ink hover:underline"
                    title="Forget your choice: every account downloads after market hours (a trading account keeps its day's cap for its trades).">default</button>
            )}
        </span>
    );
}

function PlanSelect({ r, onSet, busy }) {
    return (
        <select aria-label={`Plan of ${r.label}`} className="mt-1 text-2xs bg-transparent border border-line rounded px-1 py-0.5 text-fg-3"
            value={r.declaredPlan === 'prime' ? 'prime' : 'standard'} disabled={busy} onChange={(e) => onSet(r, e.target.value)}
            title="Your word that this account has FYERS Prime. Prime pace starts only once it has also served more than 10 expired-intraday requests in a day.">
            <option value="standard">marked Standard</option>
            <option value="prime">marked Prime</option>
        </select>
    );
}

export default function FyersDownloadAccounts({ wide = true }) {
    const [st, setSt] = useState({ data: null, err: null });
    const [busy, setBusy] = useState(null);
    const load = useCallback(() => axios.get(`${API_URL}/data/fyers-accounts`, { timeout: 30000 })
        .then((r) => setSt({ data: r.data, err: null }))
        .catch((e) => setSt((s) => ({ data: s.data, err: e.response?.data?.error || e.message }))), []);
    useEffect(() => { load(); }, [load]);
    const put = (r, what, body) => {
        setBusy(r.id);
        axios.put(`${API_URL}/data/fyers-accounts/${r.id}/${what}`, body)
            .then(load)
            .catch((e) => setSt((s) => ({ ...s, err: e.response?.data?.error || e.message })))
            .finally(() => setBusy(null));
    };
    const setPlan = (r, plan) => put(r, 'plan', { plan });
    const setDownloads = (r, on) => put(r, 'downloads', { on });
    const d = st.data;
    const rows = d && Array.isArray(d.rows) ? d.rows : [];
    const usable = rows.filter((r) => r.token && !r.off && r.pacePerMin > 0 && !(r.today && r.today.retired)).length;
    return (
        <section className="mt-5" data-testid="fyers-download-accounts">
            <h3 className="text-sm font-semibold text-fg-2">Fyers accounts for downloads</h3>
            <p className="text-2xs text-fg-5 mb-2">
                Research downloads (expired options, history) spread their requests over every connected Fyers account, each at its own limits.
                Add accounts in Settings → Broker accounts (each needs its own Fyers API app); an account that is not active is used for downloads only.
                {d && ` ${usable} of ${rows.length} usable now.`}
                {d && d.download && (d.download.running ? ` A download is running (${d.download.owner}).` : ' No download running.')}
                {' '}
                <button type="button" onClick={load} className="text-primary-ink hover:underline">Refresh</button>
            </p>
            {st.err && <p className="text-2xs text-danger">Could not read the accounts: {st.err}</p>}
            {d && d.prodError && <p className="text-2xs text-warning">{d.prodError}</p>}
            {d && Array.isArray(d.rows) && rows.length === 0 && <p className="text-2xs text-fg-5">No Fyers account is connected.</p>}
            {rows.length > 0 && (wide ? (
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead>
                            <tr className="text-left text-fg-5 border-b border-line">
                                <th className="font-medium py-1 pr-3">Account</th>
                                <th className="font-medium py-1 px-2">Token used</th>
                                <th className="font-medium py-1 px-2">Plan</th>
                                <th className="font-medium py-1 px-2">Now</th>
                                <th className="font-medium py-1 pl-2">Today</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => {
                                const s = statusText(r);
                                return (
                                    <tr key={`${r.client}-${r.label}`} className="border-b border-line/50 align-top" data-testid="fyers-account-row">
                                        <td className="py-1 pr-3"><div className="text-fg-2">{r.label} <span className="font-mono text-fg-5">{r.client}</span></div><Notes r={r} />{r.id && <DownloadsSwitch r={r} onSet={setDownloads} busy={busy === r.id} />}</td>
                                        <td className="py-1 px-2 text-fg-3">{tokenText(r)}</td>
                                        <td className="py-1 px-2 text-fg-2">{planText(r)}{r.id && <div><PlanSelect r={r} onSet={setPlan} busy={busy === r.id} /></div>}</td>
                                        <td className={`py-1 px-2 ${s.tone}`}>{s.text}</td>
                                        <td className="py-1 pl-2 text-fg-3">{todayText(r)}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            ) : (
                <div className="space-y-2">
                    {rows.map((r) => {
                        const s = statusText(r);
                        return (
                            <div key={`${r.client}-${r.label}`} className="rounded-lg border border-line/60 p-3 text-xs" data-testid="fyers-account-row">
                                <div className="text-fg-2 font-medium">{r.label} <span className="font-mono text-fg-5">{r.client}</span></div>
                                <Notes r={r} />
                                {r.id && <DownloadsSwitch r={r} onSet={setDownloads} busy={busy === r.id} />}
                                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 mt-1 text-2xs">
                                    <dt className="text-fg-5">Token</dt><dd className="text-fg-3">{tokenText(r)}</dd>
                                    <dt className="text-fg-5">Plan</dt><dd className="text-fg-3">{planText(r)}{r.id && <div><PlanSelect r={r} onSet={setPlan} busy={busy === r.id} /></div>}</dd>
                                    <dt className="text-fg-5">Now</dt><dd className={s.tone}>{s.text}</dd>
                                    <dt className="text-fg-5">Today</dt><dd className="text-fg-3">{todayText(r)}</dd>
                                </dl>
                            </div>
                        );
                    })}
                </div>
            ))}
            {d && Array.isArray(d.rules) && (
                <ul className="list-disc ml-4 mt-2 text-2xs text-fg-4 space-y-0.5">
                    {d.rules.map((x) => <li key={x}>{x}</li>)}
                </ul>
            )}
        </section>
    );
}
