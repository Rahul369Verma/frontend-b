/**
 * Data Manager → "Fyers accounts for downloads" (16-Dec-2026): every connected Fyers user the research downloads
 * spread their requests over (backend logic/services/fyersPool.js, GET /api/data/fyers-accounts), the token each would
 * use (this server's own, or production's borrowed read-only), its plan, its pace right now and today's use.
 * Accounts are added in Settings → Broker accounts. Here: the plan mark, and whether an account downloads at all —
 * every account downloads by default, only after market hours (weekdays 15:50–08:30 IST, all weekend; a trading account from midnight) and only on
 * production while no LIVE position is open; a server's trading account (e.g. Main) keeps its day's cap for its
 * trades — weekday nights only once a day without a Fyers daily cap is measured (user, 17-Dec-2026). The row's
 * status shows the server's own reason (`paceWhy`) when an account may not download now.
 *
 * 20-Dec-2026 (user: "how much limit i can use"; "mohit already has two per-minute refusals today — this should also
 * show in the frontend"; "everything should be dynamic and visible on frontend and editable from frontend"): per
 * account the SHARE of its plan downloads use (PUT …/share), after how many per-minute refusals it stops for the day
 * (PUT …/stop-after), today's refusals with Fyers' own words, when a stopped account comes back, and "Use again now"
 * (POST …/use-again) — refused by the server when one more refusal could get the account blocked.
 */
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config/api.js';
import { istDateTime, istTime, num } from '../viz/tokens.js';
import { useConfirm } from '../confirmContext.js';
import { SHARE_CHOICES, backText, limitText, refusalLine, todayUse, confirmUseAgain } from './downloadControls.js';

const BTN = 'text-2xs border border-line rounded px-1.5 py-0.5 text-fg-3 hover:text-fg-1 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';
const SELECT = 'text-2xs bg-transparent border border-line rounded px-1 py-0.5 text-fg-3 disabled:opacity-50';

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

function allowanceText(r) {
    const t = r.today || {};
    if (t.expiredIntradayCap != null) return t.allowanceUsed ? 'expired-intraday allowance used' : `expired intraday ${t.expiredIntraday || 0}/${t.expiredIntradayCap}`;
    return t.expiredIntraday ? `expired intraday ${num(t.expiredIntraday, 0)}` : null;
}

function statusText(r) {
    if (r.off) return { tone: 'text-fg-4', text: `not used for downloads: ${r.off}` };
    if (!r.token) return { tone: 'text-fg-5', text: 'not usable' };
    if (r.today && r.today.retired) return { tone: 'text-danger', text: `stopped for today: ${r.today.retired}` };
    if (r.pacePerMin === 0 && r.paceWhy) return { tone: 'text-fg-4', text: r.paceWhy };
    if (r.pacePerMin === 0 && r.nightOnly) return { tone: 'text-fg-4', text: 'trading account — downloads only at night (weekdays 00:00–08:30 IST, all weekend)' };
    if (r.pacePerMin === 0) return { tone: 'text-fg-4', text: 'resting — no budget for downloads right now' };
    return { tone: 'text-fg-3', text: `up to ${num(r.pacePerMin, 0)} a minute now` };
}

function Notes({ r }) {
    return (
        <>
            {r.shared && <div className="text-2xs text-warning">trading account of {r.shared} — shares its budget</div>}
            {r.outsideUse && <div className="text-2xs text-warning">downloads only — someone else also uses it through their own app: their requests share this account's limits and are not visible here</div>}
            {r.loginBlocked && <div className="text-2xs text-fg-5">not logged in here: production holds a live session on that same app ({r.loginBlocked.join(', ')}) — its token is borrowed; a login here would end it</div>}
            {r.refusesOld && <div className="text-2xs text-fg-5">refused data older than 2 years today — not asked for it</div>}
            {r.refusesSeconds && <div className="text-2xs text-fg-5">refused 5-second bars today — its downloads use 1-minute bars</div>}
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
            <button type="button" disabled={busy} onClick={() => onSet(r, !on)} title={tip} className={BTN}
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
        <select aria-label={`Plan of ${r.label}`} className={`mt-1 ${SELECT}`}
            value={r.declaredPlan === 'prime' ? 'prime' : 'standard'} disabled={busy} onChange={(e) => onSet(r, e.target.value)}
            title="Your word that this account has FYERS Prime. Prime pace starts only once it has also served more than 10 expired-intraday requests in a day.">
            <option value="standard">marked Standard</option>
            <option value="prime">marked Prime</option>
        </select>
    );
}

/** How much of its plan downloads may use on this account (% of the minute and of the day). */
function ShareSelect({ r, onSet, busy }) {
    const l = r.limit || {};
    const saved = l.sharePct != null ? l.sharePct : null;
    const choices = saved != null && !SHARE_CHOICES.includes(saved) ? [...SHARE_CHOICES, saved] : SHARE_CHOICES;
    return (
        <label className="inline-flex items-center gap-1 mt-1">
            <span className="text-2xs text-fg-5">use</span>
            <select aria-label={`Share of ${r.label}'s limit`} className={SELECT} disabled={busy}
                value={saved == null ? '' : String(saved)} onChange={(e) => onSet(r, e.target.value === '' ? null : Number(e.target.value))}
                title="How much of this account's per-minute and daily limit downloads may use. Lower leaves room for anyone else on the account and makes a per-minute refusal less likely.">
                {choices.map((c) => <option key={c == null ? 'default' : c} value={c == null ? '' : String(c)}>{c == null ? `default (${l.defaultSharePct || 90}%)` : `${c}%`}</option>)}
            </select>
        </label>
    );
}

/** After how many per-minute refusals in a day the account stops downloading until 00:00 IST. */
function StopAfterSelect({ r, onSet, busy }) {
    const s = r.strikes || {};
    const blocks = s.fyersBlocksAfter || 3;
    return (
        <label className="inline-flex items-center gap-1">
            <span className="text-2xs text-fg-5">stop for the day after</span>
            <select aria-label={`Stop ${r.label} after refusals`} className={SELECT} disabled={busy}
                value={s.retireAfter == null ? '' : String(s.retireAfter)} onChange={(e) => onSet(r, e.target.value === '' ? null : Number(e.target.value))}
                title={`Fyers blocks the account's API for the rest of the day after more than ${blocks} per-minute refusals.${r.shared ? ' This is a trading account: a block would stop live trading.' : ''}`}>
                <option value="">{`default (${s.defaultLimit || 1})`}</option>
                {Array.from({ length: blocks }, (_, i) => i + 1).map((n) => <option key={n} value={String(n)}>{`${n} refusal${n === 1 ? '' : 's'}`}</option>)}
            </select>
        </label>
    );
}

/** Today's refusals, Fyers' own words (newest last). */
function RefusalLog({ list }) {
    if (!list || !list.length) return null;
    return (
        <details className="text-2xs text-fg-5 mt-0.5" data-testid="refusal-log">
            <summary className="cursor-pointer">today's refusals ({list.length})</summary>
            <ul className="mt-1 space-y-0.5">
                {list.map((x, i) => (
                    <li key={`${x.at}-${i}`} className="break-all">
                        <span className="tabular-nums text-fg-4">{istTime(x.at)}</span> {x.kind === 'rateLimit' ? 'per-minute limit' : x.kind === 'planLimit' ? 'daily allowance' : x.kind === 'auth' ? 'token refused' : x.kind}{x.what && x.what !== 'data' ? ` (${x.what})` : ''}: {x.text}
                    </li>
                ))}
            </ul>
        </details>
    );
}

/** A stopped account: when it comes back, and "Use again now" (the server refuses it when one more refusal could block the account). */
function StoppedLine({ r, onUseAgain, busy, editable }) {
    if (!r.today || !r.today.retired) return null;
    const back = backText(r.today.backAt);
    const u = r.useAgain || {};
    return (
        <div className="mt-0.5">
            {back && <div className="text-2xs text-fg-4">{back}</div>}
            {!editable ? null : u.ok
                ? <button type="button" disabled={busy} onClick={() => onUseAgain(r)} className={`${BTN} mt-0.5`} aria-label={`Use ${r.label} again now`}>Use again now</button>
                : u.why && <div className="text-2xs text-fg-5">can't be used again today: {u.why}</div>}
        </div>
    );
}

function TodayCell({ r, onSetStopAfter, busy, editable }) {
    const strikes = (r.today && r.today.strikes) || 0;
    const allowance = allowanceText(r);
    return (
        <>
            <div className="text-fg-3">{todayUse(r)}{allowance ? ` · ${allowance}` : ''}</div>
            <div className={`text-2xs ${strikes ? 'text-warning' : 'text-fg-5'}`} data-testid="refusal-line">{refusalLine(r)}</div>
            {r.id && <StopAfterSelect r={r} onSet={onSetStopAfter} busy={busy || !editable} />}
            <RefusalLog list={r.today && r.today.refusals} />
        </>
    );
}

export default function FyersDownloadAccounts({ wide = true }) {
    const [st, setSt] = useState({ data: null, err: null });
    const [busy, setBusy] = useState(null);
    const [msg, setMsg] = useState(null);
    const confirm = useConfirm();
    const load = useCallback(() => axios.get(`${API_URL}/data/fyers-accounts`, { timeout: 30000 })
        .then((r) => setSt({ data: r.data, err: null }))
        .catch((e) => setSt((s) => ({ data: s.data, err: e.response?.data?.error || e.message }))), []);
    useEffect(() => { load(); }, [load]);
    const send = (r, req, okText) => {
        setBusy(r.id); setMsg(null);
        req()
            .then((res) => { if (okText) setMsg(okText(res && res.data)); return load(); })
            .catch((e) => setSt((s) => ({ ...s, err: e.response?.data?.error || e.message })))
            .finally(() => setBusy(null));
    };
    const put = (r, what, body, okText) => send(r, () => axios.put(`${API_URL}/data/fyers-accounts/${r.id}/${what}`, body), okText);
    const setPlan = (r, plan) => put(r, 'plan', { plan });
    const setDownloads = (r, on) => put(r, 'downloads', { on });
    const setShare = (r, pct) => put(r, 'share', { pct }, () => `${r.label}: ${pct == null ? 'default share' : `${pct}% of its limit`} — used from its next run`);
    const setStopAfter = (r, n) => put(r, 'stop-after', { n }, () => `${r.label}: ${n == null ? 'default stop' : `stops for the day after ${n} refusal${n === 1 ? '' : 's'}`}`);
    const useAgain = async (r) => {
        if (!await confirm(confirmUseAgain(r))) return;
        send(r, () => axios.post(`${API_URL}/data/fyers-accounts/${r.id}/use-again`),
            (d) => `${r.label} ${d && d.why ? d.why : 'downloads again'} — the next run (within 5 minutes) uses it; Run now under "Where market data lives" starts one at once.`);
    };
    const d = st.data;
    const rows = d && Array.isArray(d.rows) ? d.rows : [];
    const usable = rows.filter((r) => r.token && !r.off && r.pacePerMin > 0 && !(r.today && r.today.retired)).length;
    const stopped = rows.filter((r) => r.today && r.today.retired);
    // the share / stop-after / Use again now settings act only where downloads run (production); older servers send no flag
    const editable = !d || d.settingsEditable !== false;
    return (
        <section className="mt-5" data-testid="fyers-download-accounts">
            <h3 className="text-sm font-semibold text-fg-2">Fyers accounts for downloads</h3>
            <p className="text-2xs text-fg-5 mb-2">
                Research downloads (expired options, history) spread their requests over every connected Fyers account, each at its share of its own limits.
                Add accounts in Settings → Broker accounts (each needs its own Fyers API app); an account that is not active is used for downloads only.
                {d && ` ${usable} of ${rows.length} usable now.`}
                {d && d.download && (d.download.running ? ` A download is running (${d.download.owner}).` : ' No download running.')}
                {' '}
                <button type="button" onClick={load} className="text-primary-ink hover:underline">Refresh</button>
            </p>
            {stopped.length > 0 && (
                <p className="text-2xs text-warning mb-2" data-testid="accounts-stopped">
                    Stopped for today: {stopped.map((r) => `${r.label} (${(r.today && r.today.strikes) || 0} per-minute refusal${(r.today && r.today.strikes) === 1 ? '' : 's'}${backText(r.today.backAt) ? `, ${backText(r.today.backAt)}` : ''})`).join('; ')}.
                </p>
            )}
            {msg && <p className="text-2xs text-fg-3 mb-2" role="status">{msg}</p>}
            {!editable && <p className="text-2xs text-fg-5 mb-2" data-testid="accounts-read-only">This server mirrors production and never downloads: the limit, stop-after and Use again now settings are production's — change them on production's Data Manager.</p>}
            {st.err && <p className="text-2xs text-danger">Could not do it: {st.err}</p>}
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
                                <th className="font-medium py-1 px-2">Limit for downloads</th>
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
                                        <td className="py-1 px-2 text-fg-3"><div data-testid="limit-line">{limitText(r)}</div>{r.id && <ShareSelect r={r} onSet={setShare} busy={busy === r.id || !editable} />}</td>
                                        <td className={`py-1 px-2 ${s.tone}`}>{s.text}<StoppedLine r={r} onUseAgain={useAgain} busy={busy === r.id} editable={editable} /></td>
                                        <td className="py-1 pl-2"><TodayCell r={r} onSetStopAfter={setStopAfter} busy={busy === r.id} editable={editable} /></td>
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
                                    <dt className="text-fg-5">Limit</dt><dd className="text-fg-3"><div data-testid="limit-line">{limitText(r)}</div>{r.id && <ShareSelect r={r} onSet={setShare} busy={busy === r.id || !editable} />}</dd>
                                    <dt className="text-fg-5">Now</dt><dd className={s.tone}>{s.text}<StoppedLine r={r} onUseAgain={useAgain} busy={busy === r.id} editable={editable} /></dd>
                                    <dt className="text-fg-5">Today</dt><dd><TodayCell r={r} onSetStopAfter={setStopAfter} busy={busy === r.id} editable={editable} /></dd>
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
