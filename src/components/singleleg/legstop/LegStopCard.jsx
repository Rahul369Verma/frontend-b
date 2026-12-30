/**
 * LegStopCard — one leg-stop buy, as a strategy of its own (user, 25-Dec-2026: "in the single leg engine I can see that
 * strategy which is taking the trades based on the signals from the multi-leg strategy … and I can make them live also
 * from their single leg dashboard").
 *
 * What it is doing now and until when, its settings (yours or the default) with their form, what it bought today and why
 * a signal was not bought, what it holds with a way to sell it, its results with PAPER and LIVE apart, and what past data
 * says. PAPER → LIVE is the go-live dialog every deployment uses; nothing here changes by itself.
 *
 * `own`: the card on the strategy's own page (LegStopOwnPage.jsx), where its results, trades and signals are below it.
 */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, History, Pencil, Trash2 } from 'lucide-react';
import { Card, Chip, StatusBadge } from '../../viz/primitives';
import { inr, istDayLabel, istTime, premium, useChartTheme } from '../../viz/tokens.js';
import { strategyDetailHref } from '../../../config/routes.js';
import NewTabLink from '../../NewTabLink.jsx';
import VersionHistory from '../../VersionHistory.jsx';
import { PromoteDialog } from '../../golive/goLiveShared.jsx';
import { useConfirm } from '../../confirmContext.js';
import { toast } from '../../toastStore.js';
import { errOf, removeStrategy, saveSettings, sellNow, setActive, toPaper } from './legStopApi.js';
import { BTN, BTN_MAIN, Evidence, ExitPicker, FIELD, Money, SignalsTable, Switch, VerdictChip } from './parts.jsx';
import { buysLine, buysWord, lotResults, openText, optionName, pfWords, settingsPatch, signalsToday, stateWord, toneLevel, windowWords } from './legStopFormat.js';

/** The running total for one lot, day by day: the shape of it at a glance (its page has the full chart). */
function Spark({ daily, total }) {
    const ct = useChartTheme();
    const W = 120, H = 28;
    if (!daily || daily.length < 2) return null;
    const cum = daily.reduce((a, d) => [...a, a[a.length - 1] + (Number(d.perLot) || 0)], [0]);
    const hi = Math.max(...cum), lo = Math.min(...cum), range = hi - lo || 1;
    const x = (i) => (i / (cum.length - 1)) * (W - 4) + 2, y = (v) => H - 3 - ((v - lo) / range) * (H - 6);
    return (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Running total per lot over ${daily.length} days, now ${inr(total, { sign: true, dp: 0 })}`} className="shrink-0">
            <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke={ct.grid} strokeWidth="1" />
            <polyline points={cum.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} fill="none" stroke={ct.mark.equity} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
    );
}

function ResultLine({ mode, results, days }) {
    const r = lotResults(results);
    const noPnl = results?.noPnl || 0;
    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs" data-testid={`result-${mode}`}>
            <Chip tone={mode === 'LIVE' ? 'live' : 'paper'}>{mode}</Chip>
            {r ? (
                <>
                    <span className="text-sm font-semibold"><Money v={r.total} /></span>
                    <span className="text-fg-4">per lot, {buysWord(r.n)}, {windowWords(days)}</span>
                    <span className="text-fg-4"><Money v={r.avg} /> a buy</span>
                    <span className="text-fg-4">{Math.round((r.win || 0) * 100)}% win</span>
                    <span className="text-fg-4">profit factor {pfWords(r.pf)}</span>
                    {r.drawdown < 0 && <span className="text-fg-4">deepest fall <Money v={r.drawdown} /></span>}
                    <VerdictChip v={r.verdict} />
                    <Spark daily={results.daily} total={r.total} />
                </>
            ) : <span className="text-fg-5">no {mode} buy closed {days ? `in the ${windowWords(days)}` : 'yet'}</span>}
            {noPnl > 0 && <span className="text-warning">{buysWord(noPnl)} closed without a P&L: not counted</span>}
        </div>
    );
}

/** Its settings: each says yours or the default; the next buy uses a change, an open one keeps what it was bought with. */
function SettingsForm({ s, rule, onClose, onSaved }) {
    const [draft, setDraft] = useState({ name: s.name, exit: s.settings.exit, lots: s.settings.lots, until: s.settings.until, waitS: s.settings.waitS });
    const [reason, setReason] = useState('');
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const confirm = useConfirm();
    const patch = settingsPatch(s, draft);
    const changed = Object.keys(patch).length > 0;
    const set = (k, v) => { setDraft((d) => ({ ...d, [k]: v })); setError(null); };
    const save = async (body) => {
        if (s.mode === 'LIVE' && !await confirm({ title: 'Change a LIVE strategy', danger: true, confirmLabel: 'Save', body: `“${s.name}” buys with real money. Its next buy uses the new settings${s.open.length ? '; the option it holds keeps the way of selling it was bought with' : ''}.` })) return;
        setBusy(true); setError(null);
        try { await saveSettings(s.id, { ...body, ...(reason.trim() ? { reason: reason.trim() } : {}) }); toast.success(`Saved “${s.name}”: its next buy uses it`); onSaved(); }
        catch (e) { setError(errOf(e)); }
        finally { setBusy(false); }
    };
    const origin = (yours, dflt, key) => (
        <>
            <Chip tone={yours ? 'live' : 'muted'} title={`The default is ${dflt}`}>{yours ? 'yours' : 'default'}</Chip>
            {yours && key && <button type="button" className="text-2xs text-fg-4 hover:text-fg hover:underline" disabled={busy} onClick={() => save({ [key]: null })}>back to {dflt}</button>}
        </>
    );
    const max = s.lotLimit?.maxLots ?? rule.lots.max;
    return (
        <div className="rounded-lg border border-line/60 bg-card-2/40 p-3 space-y-2" data-testid="leg-stop-settings">
            <label className="flex flex-wrap items-center gap-2 text-2xs text-fg-4">Name
                <input className={`${FIELD} flex-1 min-w-[14rem]`} value={draft.name} maxLength={120} onChange={(e) => set('name', e.target.value)} disabled={busy} />
            </label>
            <div className="flex flex-wrap items-center gap-2"><ExitPicker value={draft.exit} grid={rule.grid} onChange={(v) => set('exit', v)} disabled={busy} />{origin(s.settings.set.exit, rule.defaultSells)}</div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="inline-flex items-center gap-1 text-2xs text-fg-4">Lots
                    <input type="number" min={rule.lots.min} max={max} step="1" className={`${FIELD} w-16`} value={draft.lots} disabled={busy} onChange={(e) => set('lots', e.target.value === '' ? '' : Number(e.target.value))} />
                    <span className="text-fg-5">{s.lotLimit?.lotSize ? `= ${(Number(draft.lots) || 0) * s.lotLimit.lotSize} qty, ` : ''}at most {max}{s.lotLimit?.known ? ' in one order' : ''}</span>
                </label>
                <span className="inline-flex items-center gap-1.5">
                    <label className="inline-flex items-center gap-1 text-2xs text-fg-4">No buy from
                        <input type="time" min={rule.buyUntil.min} max={rule.buyUntil.max} className={FIELD} value={draft.until} disabled={busy} onChange={(e) => set('until', e.target.value)} />
                    </label>{origin(s.settings.set.until, rule.buyUntil.def, 'until')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <label className="inline-flex items-center gap-1 text-2xs text-fg-4" title="LIVE only: a buy order that did not fill in this time is cancelled. Filled much later it would be a different trade.">LIVE order waits
                        <input type="number" min={rule.buyWaitS.min} max={rule.buyWaitS.max} step="5" className={`${FIELD} w-16`} value={draft.waitS} disabled={busy} onChange={(e) => set('waitS', e.target.value === '' ? '' : Number(e.target.value))} /> s
                    </label>{origin(s.settings.set.waitS, `${rule.buyWaitS.def} s`, 'waitS')}
                </span>
            </div>
            <label className="flex flex-wrap items-center gap-2 text-2xs text-fg-4">Why (kept in its history)
                <input className={`${FIELD} flex-1 min-w-[14rem]`} value={reason} maxLength={200} placeholder="optional" onChange={(e) => setReason(e.target.value)} disabled={busy} />
            </label>
            {error && <p className="text-2xs text-danger" role="alert">Not saved: {error}</p>}
            <div className="flex items-center gap-2">
                <button type="button" className={BTN_MAIN} disabled={!changed || busy} onClick={() => save(patch)}>{busy ? 'Saving…' : 'Save'}</button>
                <button type="button" className={BTN} onClick={onClose}>Close</button>
                <span className="text-3xs text-fg-5">The next buy uses it. An option it already holds keeps the way of selling it was bought with. Its source and trigger never change: create another one for that.</span>
            </div>
        </div>
    );
}

function OpenBuy({ o, busy, onSell }) {
    return (
        <li className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg-3" data-testid="leg-stop-open">
            <Chip tone={o.mode === 'LIVE' ? 'live' : 'paper'}>{o.mode}</Chip>
            <span title={o.symbol}>{openText(o)} × {o.quantity}</span>
            <span>now {o.mark ? premium(o.mark) : 'no price'}{' '}<Money v={o.unrealized} /></span>
            <span className="text-fg-4">{o.target ? `target ${premium(o.target)}` : 'no target'} · {o.stop ? `stop ${premium(o.stop)}` : 'no stop'} · sold by {istTime(o.endsAt, { seconds: false })} at the latest</span>
            <button type="button" className={BTN} disabled={busy} onClick={() => onSell(o)}>Sell now</button>
        </li>
    );
}

export default function LegStopCard({ s, rule, days = 0, own = false, canEdit = true, onChanged, onRemoved = null, onStudy = null, studyBusy = false }) {
    const confirm = useConfirm();
    const [busy, setBusy] = useState(false);
    const [editing, setEditing] = useState(false);
    const [history, setHistory] = useState(false);
    const [promote, setPromote] = useState(false);
    const live = s.mode === 'LIVE';
    const href = strategyDetailHref({ symbol: s.symbol, deploymentId: s.id, strategyName: s.strategyName, label: s.name });

    const act = async (what, fn, then = onChanged) => {
        setBusy(true);
        let ok = true;
        try { await fn(); } catch (e) { ok = false; toast.error(`${what}: ${errOf(e)}`); } finally { setBusy(false); await (ok ? then : onChanged)?.(); }
    };
    const toggle = async (on) => {
        if (on && live && !await confirm({ title: 'Switch on a LIVE strategy', danger: true, confirmLabel: 'Switch on', body: `“${s.name}” buys with real money: ${s.settings.lots} lot(s) at each signal.` })) return;
        await act('Not switched', () => setActive(s.id, on));
    };
    const toLive = async (on) => {
        if (on) { setPromote(true); return; }
        if (!await confirm(`Switch “${s.name}” to PAPER? Its next buys are simulated.${s.open.length ? ' The option it holds now stays LIVE and is sold at the broker.' : ''}`)) return;
        await act('Not switched', () => toPaper(s.id));
    };
    const remove = async () => {
        if (!await confirm({ title: 'Delete this strategy', danger: true, confirmLabel: 'Delete', body: `Delete “${s.name}”? It stops buying. Its past trades stay in your results. It is refused while it holds an option.` })) return;
        await act('Not deleted', async () => { await removeStrategy(s.id); toast.success(`Deleted “${s.name}”`); }, onRemoved || onChanged);
    };
    const sell = async (o) => {
        if (!await confirm({ title: 'Sell now', danger: true, confirmLabel: 'Sell now', body: `Sell ${optionName(o.symbol)} × ${o.quantity} now${o.unrealized != null ? ` (${inr(o.unrealized, { sign: true, dp: 0 })} so far)` : ''}? ${o.mode === 'LIVE' ? 'This sends a real sell order to the broker.' : 'This closes the paper trade at the bid.'}` })) return;
        await act('Not sold', async () => { await sellNow(o.slot || s.id); toast.success(`Selling ${optionName(o.symbol)}`); });
    };

    const today = s.signals?.today;
    return (
        <article className={`rounded-lg border p-3 space-y-2 ${live ? 'border-danger/50' : 'border-line/60'} ${s.isActive ? '' : 'opacity-80'}`} aria-label={s.name} data-testid={`leg-stop-card-${s.id}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <Switch on={s.isActive} onChange={toggle} disabled={!canEdit || busy} label={`${s.name}: buying`} title={s.isActive ? 'On: click to stop it buying' : 'Off: click to let it buy'} />
                    {own ? <span className="text-sm font-semibold text-fg min-w-0">{s.name}</span> : (
                        <>
                            <Link to={href} className="text-sm font-semibold text-fg hover:text-primary-ink min-w-0" title="Its own page: equity curve, days, every trade and signal">{s.name}</Link>
                            <NewTabLink href={href} label={s.name} />
                        </>
                    )}
                    <Chip tone="info" title={`It buys when ${s.when}`}>{s.short === 'the stop' ? 'stop hit' : s.short}</Chip>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-3xs font-semibold mr-1">
                        <span className={live ? 'text-fg-5' : 'text-fg-2'}>PAPER</span>
                        <Switch on={live} danger onChange={toLive} disabled={!canEdit || busy} label={`${s.name}: LIVE trading`} title={live ? 'LIVE: real money. Click to go back to PAPER' : 'PAPER. Click to see the checks for LIVE'} />
                        <span className={live ? 'text-danger' : 'text-fg-5'}>LIVE</span>
                    </span>
                    {!own && <Link to={href} className={BTN}><BarChart3 className="w-3 h-3" aria-hidden="true" />Results</Link>}
                    {canEdit && <button type="button" className={BTN} aria-expanded={editing} onClick={() => setEditing((v) => !v)}><Pencil className="w-3 h-3" aria-hidden="true" />Edit</button>}
                    <button type="button" className={BTN} onClick={() => setHistory(true)}><History className="w-3 h-3" aria-hidden="true" />History</button>
                    {canEdit && <button type="button" className={BTN} disabled={busy} onClick={remove} aria-label={`Delete ${s.name}`}><Trash2 className="w-3 h-3" aria-hidden="true" /></button>}
                </div>
            </div>

            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-2xs text-fg-4" data-testid="leg-stop-state">
                <StatusBadge level={toneLevel(s.state.tone)}>{stateWord(s.state.key)}</StatusBadge>
                <span className="text-fg-3">{s.state.text}</span>
                {s.state.until && <span>· {s.state.until}</span>}
            </p>
            <p className="text-2xs text-fg-3">
                {buysLine(s)}, not from {s.settings.until}. It sells: <b>{s.settings.sells}</b>.{live ? ` An order not filled in ${s.settings.waitS} s is cancelled.` : ''}
                {s.canFire.can && s.canFire.text ? <span className="text-warning"> It can buy {s.canFire.text}.</span> : null}
            </p>
            {s.livePair && <p className={`text-2xs ${live ? 'text-danger' : 'text-fg-5'}`} data-testid="leg-stop-pair">{live ? '⚠ No LIVE buy is possible now' : 'It cannot go LIVE as things are'}: {s.livePair}.</p>}
            {s.lost > 0 && <p className="text-2xs text-danger">⚠ {buysWord(s.lost)} open in the records that the engine does not hold, so nothing will sell {s.lost === 1 ? 'it' : 'them'}: see Live Positions.</p>}
            {editing && <SettingsForm key={JSON.stringify(s.settings) + s.name} s={s} rule={rule} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); onChanged?.(); }} />}

            {s.open.length > 0 && <ul className="space-y-1 rounded border border-line/60 p-2">{s.open.map((o) => <OpenBuy key={o.slot || o.symbol} o={o} busy={!canEdit || busy} onSell={sell} />)}</ul>}

            {!own && (
                <div className="space-y-1">
                    <ResultLine mode="PAPER" results={s.results?.PAPER} days={days} />
                    {(live || s.results?.LIVE) && <ResultLine mode="LIVE" results={s.results?.LIVE} days={days} />}
                    {s.failedOrders > 0 && <p className="text-2xs text-warning">{s.failedOrders} buy order{s.failedOrders === 1 ? '' : 's'} never filled: not counted as trades.</p>}
                </div>
            )}
            <p className="text-2xs text-fg-4" data-testid="leg-stop-today">{signalsToday(s.signals)}{today?.reasons?.length ? <span className="text-fg-5"> ({today.reasons.map((r) => `${r.text}${r.n > 1 ? ` ×${r.n}` : ''}`).join('; ')})</span> : null}</p>

            <div className={own ? '' : 'grid grid-cols-1 xl:grid-cols-2 gap-2'}>
                <Card variant="inset" title="What past data says" storageKey={`fold:leg-stop|evidence|${s.id}`} defaultOpen={false}
                    summary={s.evidence?.study ? `${inr(s.evidence.study.avg, { sign: true, dp: 0 })} a buy over ${buysWord(s.evidence.study.n)}` : 'this way of selling is not in the study'}>
                    <Evidence e={s.evidence} onStudy={onStudy} studyBusy={studyBusy} />
                </Card>
                {!own && (
                    <Card variant="inset" title={`Last signals (${s.signals?.n || 0})`} storageKey={`fold:leg-stop|signals|${s.id}`} defaultOpen={false}
                        summary={s.signals?.last?.[0] ? `${istDayLabel(s.signals.last[0].day, { year: false })} ${istTime(s.signals.last[0].at)}` : 'none yet'}>
                        <SignalsTable rows={s.signals?.last || []} />
                        {s.signals?.n > (s.signals?.last?.length || 0) && <Link to={`${href}&tab=signals`} className="text-2xs text-primary-ink hover:underline">All {s.signals.n} signals</Link>}
                    </Card>
                )}
            </div>

            <VersionHistory kind="single-deployment" id={s.id} name={s.name} live={live} open={history} onClose={() => setHistory(false)} onRestored={onChanged} />
            <PromoteDialog open={promote} kind="single" id={s.id} name={s.name} onClose={() => setPromote(false)}
                onDone={(res) => { toast.success(`“${s.name}” is LIVE: first ${res.canary.trades} trades at ${res.canary.lots} lot(s)`); setPromote(false); onChanged?.(); }} />
        </article>
    );
}
