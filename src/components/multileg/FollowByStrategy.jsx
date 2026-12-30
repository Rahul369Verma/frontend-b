/**
 * FollowByStrategy — Multi-Leg → Results → Leg-stop follow: the leg-stop follow PAPER test, strategy by
 * strategy (user, 23-Dec-2026: "are we showing this in results for each strategy … it should show the
 * results and best strategy in this each study and what timeframe and how can we make profit").
 *
 * A follow buys, on paper, an option a strategy SOLD once it is losing (1.2× / 1.3× / 1.4× its sold price,
 * or its stop-loss firing). Each strategy here gets ITS OWN buys: one that reached the same option later
 * than the strategy that opened the follow is priced at its own moment (backend
 * logic/multileg/legStopFollow.js sourceResults), so a late twin is never credited with an early buy.
 *   New paper buys  the engine's follows of the last N days (GET /multileg/follows/by-deployment)
 *   Past data       the study on the recorded days, per strategy (its report's byDeployment)
 * Every strategy → one row each. One strategy (the Results filter) → how it could make money: per
 * trigger the best way to sell on past data (ranked by its weaker half), how long that holds the option,
 * the best time of day and the verdict (its rules are shown under it), then its buys one by one.
 * The whole-book panel stays on Multi-Leg → Research → Leg-stop follow.
 * 23-Dec-2026: each trigger's booked exit is a setting (labels from rule.booked); each strategy's row carries its
 * booked buys as a single-leg backtest reports them (live.results) and where its past-data money was steady
 * (study.steady); one strategy gets the full tables (FollowResults, at its own buys).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Play, RefreshCw } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Card, Chip, Spinner, Placeholder, StatusBadge, DataTable, Segmented } from '../viz/primitives';
import { inr, istDayLabel, pnlTone, premium } from '../viz/tokens.js';
import { usePolling } from '../../hooks/usePolling.js';
import useLocalStorage from '../../hooks/useLocalStorage.js';
import useRemWidth from '../../hooks/useRemWidth.js';
import { toast } from '../toastStore.js';
import {
    shortOption, gridLabel, statText, triggerPlain, triggerShort, exitHeader, halvesVerdict,
    verdictTone, holdText, bestTimeOf, howToProfit, roleText, buyState, sortStrategies, bookedLabelOf, bookedSummaryLabel, pfText,
} from './legStopFollowFormat.js';
import FollowResults from './FollowResults.jsx';
import { LegStopBuyLink, LegStopBuysLine } from '../singleleg/legstop/LegStopLinks.jsx';
import useLegStopLinks from '../singleleg/legstop/useLegStopLinks.js';

export const FOLLOW_BY_DEP_PATH = '/api/multileg/follows/by-deployment';
const EXIT_ORDER = ['tp15', 'm15', 'm30', 'm60', 'eod', 'tp30sl20', 'tp50sl25'];
const DAY_OPTIONS = [7, 30, 90];
const VERDICT_SHORT = { 'worth-testing': 'Worth testing more', mixed: 'Mixed', loses: 'Loses', thin: 'Too few to judge', none: 'No buys' };
const pct = (w) => `${Math.round((Number(w) || 0) * 100)}%`;
const day10 = (v) => String(v || '').slice(0, 10);

function Net({ v }) {
    return <span className={pnlTone(v)}>{inr(v, { sign: true })}</span>;
}

/** "+₹232 a buy · 69% win · 615" with the money coloured; '—' when there is nothing. */
function Stat({ s }) {
    if (!s || !s.n) return <span className="text-fg-5">—</span>;
    return <span className="whitespace-nowrap"><Net v={s.avg} /> <span className="text-fg-5">a buy · {pct(s.win)} win · {s.n}</span></span>;
}

const Head = ({ children, title }) => <span title={title} className="inline-block min-w-[5.5rem] max-w-[10rem] whitespace-normal leading-tight">{children}</span>;

function VerdictChip({ v }) {
    if (!v) return <span className="text-fg-5">—</span>;
    return <Chip tone={verdictTone(v.key)} title={v.text}>{VERDICT_SHORT[v.key] || v.key}</Chip>;
}

function ModeChip({ mode }) {
    if (!mode) return null;
    return <Chip tone={mode === 'LIVE' ? 'live' : 'paper'} className="ml-1">{mode}</Chip>;
}

function StudyButton({ job, busy, onStudy }) {
    if (!onStudy) return null;
    return (
        <button type="button" onClick={onStudy} disabled={job.running || busy}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-line-2 text-2xs text-fg-3 hover:text-fg disabled:opacity-50"
            title="Re-run the study on every recorded multi-leg trade (a few minutes): it fills in each strategy's past data">
            {job.running ? <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
            {job.running ? `Study running… ${job.progress?.done ?? 0}/${job.progress?.total ?? '?'}` : 'Run study'}
        </button>
    );
}

// ── every strategy ──────────────────────────────────────────────────────────────────────────────────

/** Which strategy did best: the table's order (legStopFollowFormat.sortStrategies). */
const SORTS = [
    { v: 'buys', label: 'Most buys', hint: 'The strategies with the most new paper buys first' },
    { v: 'booked', label: 'Booked result', hint: 'The best booked result of the new paper buys first (days that are over); none yet → last' },
    { v: 'past', label: 'Past data', hint: 'The best past-data result first, as the study ranks: enough buys first, then the weaker half of the best way to sell; none → last' },
    { v: 'steady', label: 'Steadiest', hint: 'Where the money was steady on past data (enough buys, money in both halves): the most consistent first; none → last' },
];

/** A strategy's booked buys like a single-leg backtest, in one line (the booked cell's tooltip). */
function resultsLine(r) {
    if (!r) return '';
    const c = r.consistency && Number.isFinite(r.consistency.score) ? Math.round(r.consistency.score) : '—';
    return `${r.totalTrades} trades · ${Math.round(r.winRate)}% win · total ${inr(r.totalPnL, { sign: true })} · profit factor ${pfText(r)} · max drawdown ${inr(r.maxDrawdownRupees)} · consistency ${c}`;
}

/** Where its past-data money was steady (the server's pick, legStopFollow.steadyOf). */
function SteadyCell({ s }) {
    if (!s) return <span className="text-fg-5" title="No way of selling made money in both halves of the study with enough buys">—</span>;
    const c = Number.isFinite(s.consistency) ? Math.round(s.consistency) : '—';
    return (
        <span className="whitespace-normal" title={resultsLine(s.results)}>
            <span className="text-fg-2">{triggerShort(s.trigger)}</span> · {s.label}: <Net v={s.results?.totalPnL} />
            <span className="block text-3xs text-fg-5">{s.results?.totalTrades} buys · {Math.round(s.results?.winRate || 0)}% win · consistency {c}</span>
        </span>
    );
}

function AllStrategies({ data, rule, onPick, narrow }) {
    const [by, setBy] = useLocalStorage('ml.followByStrategy.sort', 'buys', { validate: (v) => SORTS.some((s) => s.v === v) });
    const rows = sortStrategies((data.rows || []).map((r) => ({ ...r, _key: r.deploymentId })), by, rule.verdict?.minN ?? 10);
    const bookedLabel = bookedSummaryLabel(rule);
    const sortBar = (
        <div className="flex flex-wrap items-center gap-1.5 text-2xs text-fg-5" data-testid="follow-by-strategy-sort">
            <span>Sort by</span><Segmented options={SORTS} value={by} onChange={setBy} />
        </div>
    );
    if (!rows.length) {
        return <p className="text-xs text-fg-5" data-testid="follow-by-strategy-empty">No strategy reached a follow in the last {data.days} days{data.study?.hasByDeployment ? ', and the study found none on the recorded days' : ''}.</p>;
    }
    const name = (r) => (
        <span className="whitespace-normal">
            <span className="text-fg-2">{r.name || r.deploymentId}</span><ModeChip mode={r.trade_mode} />
            {!r.exists && <Chip tone="muted" className="ml-1" title="No deployment has this id any more: its follows are kept">deleted</Chip>}
        </span>
    );
    const buys = (r) => {
        const L = r.live || {};
        if (!L.follows) return <span className="text-fg-5">{L.skipped?.total ? `0 · ${L.skipped.total} not followed` : '0'}</span>;
        const bits = [L.joined ? `${L.joined} joined` : null, L.open ? `${L.open} open now` : null, L.unclosed ? `${L.unclosed} never closed` : null, L.skipped?.total ? `${L.skipped.total} not followed` : null].filter(Boolean);
        return <span>{L.follows}{bits.length ? <span className="block text-3xs text-fg-5">{bits.join(' · ')}</span> : null}</span>;
    };
    const past = (r) => {
        const b = r.study?.best;
        if (!b) return <span className="text-fg-5">{data.study?.hasByDeployment ? 'none on the recorded days' : '—'}</span>;
        return (
            <span className="whitespace-normal">
                <span className="text-fg-2">{triggerPlain(b.trigger)}</span> → {gridLabel(b.key)}: <Net v={b.all?.avg} /> a buy
                <span className="text-fg-5"> · {b.all?.n} · {holdText(b)}</span>
            </span>
        );
    };
    const open = (r) => (onPick ? (
        <button type="button" onClick={() => onPick(r.deploymentId)} className="text-2xs text-primary-ink hover:underline whitespace-nowrap"
            aria-label={`Open the leg-stop follow results of ${r.name || r.deploymentId}`}>Open ›</button>
    ) : null);
    if (narrow) {
        return (
            <div className="space-y-2">
                {sortBar}
                <div className="space-y-2" data-testid="follow-by-strategy-table">
                    {rows.map((r) => (
                        <div key={r._key} className="rounded-lg border border-line/60 p-2 space-y-1 text-2xs">
                            <div className="flex items-center justify-between gap-2">{name(r)}{open(r)}</div>
                            <p className="text-fg-3">New paper buys: {buys(r)} · booked <Stat s={r.live?.booked} /></p>
                            <p className="text-fg-3">Best way so far: {r.live?.best ? <>{r.live.best.label}: <Net v={r.live.best.avg} /> a buy</> : '—'}</p>
                            <p className="text-fg-3">Past data: {past(r)} <VerdictChip v={r.study?.best?.verdict} /></p>
                            <p className="text-fg-3">Steady on past data: <SteadyCell s={r.study?.steady} /></p>
                        </div>
                    ))}
                </div>
            </div>
        );
    }
    return (
        <div className="space-y-2">
            {sortBar}
            <div data-testid="follow-by-strategy-table">
                <DataTable dense maxHeight={560} rows={rows}
                    columns={[
                        { key: 'name', header: 'Strategy', render: name },
                        { key: 'buys', header: <Head title={`Paper buys of options this strategy sold, in the last ${data.days} days. Joined: another strategy opened the same buy first.`}>New paper buys ({data.days} days)</Head>, align: 'right', render: buys },
                        { key: 'booked', header: <Head title={`What the test counts: ${bookedLabel}, 1 lot, after charges. Only days that are over. Hover a result for its trades, profit factor, drawdown and consistency.`}>Booked result</Head>, align: 'right', render: (r) => (r.live?.booked?.n ? <span className="whitespace-nowrap" title={resultsLine(r.live.results)}><Net v={r.live.booked.total} /><span className="block text-3xs text-fg-5">{inr(r.live.booked.avg, { sign: true })} a buy · {pct(r.live.booked.win)} win{r.live.results ? ` · PF ${pfText(r.live.results)}` : ''}</span></span> : <span className="text-fg-5">—</span>) },
                        { key: 'best', header: <Head title="Of the recorded ways of selling (15 / 30 / 60 min, to 15:10, targets), the one with the best average on these new buys">Best way to sell so far</Head>, render: (r) => (r.live?.best ? <span className="whitespace-normal">{r.live.best.label}: <Net v={r.live.best.avg} /> <span className="text-fg-5">· {r.live.best.n}</span></span> : <span className="text-fg-5">—</span>) },
                        { key: 'past', header: <Head title="The study on the recorded days: this strategy's best trigger and way of selling, ranked by its weaker half">Past data: best way</Head>, render: past },
                        { key: 'verdict', header: <Head title="The past-data verdict (its rules are under the table)">Verdict</Head>, render: (r) => <VerdictChip v={r.study?.best?.verdict} /> },
                        { key: 'steady', header: <Head title="Where its money was steady on past data: the trigger and way of selling with enough buys that made money in both halves, the most consistent">Steady on past data</Head>, render: (r) => <SteadyCell s={r.study?.steady} /> },
                        { key: 'open', header: '', render: open },
                    ]} />
            </div>
        </div>
    );
}

// ── one strategy ────────────────────────────────────────────────────────────────────────────────────

/** The past-data answer per trigger: the sentence, the hold, the best time, the verdict. `ownLink(trigger)` = its leg-stop buy. */
function HowToProfit({ sec, rule, study, ownLink = null }) {
    const trig = (rule.triggers || []).map((t) => t.key).filter((k) => sec?.triggers?.[k]);
    if (!sec) {
        return (
            <p className="text-2xs text-fg-5" data-testid="follow-how-none">
                {!study ? 'No study yet: run it to see this strategy on the recorded days.'
                    : !study.hasByDeployment ? 'The latest study was run before per-strategy results existed: run it again to see this strategy\'s past data.'
                        : `The study (${study.from} → ${study.to}) found no follow for this strategy: its sold options never reached a trigger on the recorded days, or it was not running then.`}
            </p>
        );
    }
    const ranked = trig.map((k) => ({ k, t: sec.triggers[k] })).sort((a, b) => (b.t.best?.[0]?.worseHalf ?? -Infinity) - (a.t.best?.[0]?.worseHalf ?? -Infinity));
    return (
        <div className="space-y-2" data-testid="follow-how">
            {ranked.map(({ k, t }) => {
                const best = t.best?.[0] || null;
                const time = bestTimeOf(t.byTime);
                const unpriced = Object.entries(t.unpriced || {});
                return (
                    <div key={k} className="rounded-lg border border-line/60 p-2 space-y-1 text-2xs" data-testid={`follow-how-${k}`}>
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-fg-2">{triggerPlain(k)}</span>
                            <VerdictChip v={t.verdict} />
                            <span className="text-fg-5">{t.priced} buy{t.priced === 1 ? '' : 's'} over {t.days} day{t.days === 1 ? '' : 's'}{t.first < t.n ? ` · ${t.n - t.first} joined another strategy's` : ''}</span>
                            {ownLink && <span className="ml-auto">{ownLink(k)}</span>}
                        </div>
                        {best ? (
                            <>
                                <p className="text-fg-3">{howToProfit(k, best)}</p>
                                <p className="text-fg-4">
                                    <b>How long it holds:</b> {holdText(best)}
                                    {time ? <> · <b>best time to buy:</b> {time.bucket} (<Net v={time.s.avg} /> a buy over {time.s.n})</> : null}
                                </p>
                                {(t.best || []).length > 1 && (
                                    <p className="text-3xs text-fg-5">Next best: {t.best.slice(1).map((g) => `${gridLabel(g.key)} ${statText(g.all, { n: false })}`).join(' · ')}</p>
                                )}
                            </>
                        ) : <p className="text-fg-5">No priced buy on this trigger.</p>}
                        <p className="text-3xs text-fg-5">
                            Booked ({t.booked?.label || bookedLabelOf(rule, k)}): {statText(t.booked?.all || t.named?.[rule.bookedExit]?.all)}
                            {' · '}on an expiry day: {statText(t.expiryDay)} · bought after 13:30: {statText(t.late)}
                            {unpriced.length ? ` · not priced: ${unpriced.map(([why, n]) => `${n} ${why}`).join(' · ')}` : ''}
                        </p>
                    </div>
                );
            })}
        </div>
    );
}

/** Rows = triggers, columns = the recorded ways of selling; `cell(trigger, exit)` → node. */
function ExitTable({ rule, rows, cell, testid }) {
    const exits = EXIT_ORDER.filter((k) => rule.exits?.[k]);
    return (
        <div data-testid={testid}>
            <DataTable dense rows={rows}
                columns={[
                    { key: 'label', header: '', render: (r) => <span className="inline-block min-w-[9rem] max-w-[12rem] text-fg-2 whitespace-normal">{r.label}</span> },
                    ...exits.map((k) => ({ key: k, header: <Head>{exitHeader(rule, k)}</Head>, align: 'right', render: (r) => cell(r.k, k) })),
                ]} />
        </div>
    );
}

function OneStrategy({ data, id, rule, narrow, links = null }) {
    const row = (data.rows || []).find((r) => r.deploymentId === id) || null;
    const canFollow = !!links && row?.exists !== false;              // a deleted strategy gives no signal any more
    const own = canFollow ? links.get(id) || [] : [];
    const sec = data.deployment?.study || null;
    const L = row?.live || null;
    const trig = (rule.triggers || []).map((t) => t.key);
    const liveRows = trig.filter((k) => L?.byTrigger?.[k]).map((k) => ({ _key: k, k, label: <>{triggerPlain(k)} <span className="text-fg-5">· {L.byTrigger[k].n}</span></>, t: L.byTrigger[k] }));
    const pastRows = sec ? trig.filter((k) => sec.triggers?.[k]).map((k) => ({ _key: k, k, label: <>{triggerPlain(k)} <span className="text-fg-5">· {sec.triggers[k].priced}</span></> })) : [];
    const buys = (data.follows || []).map((f) => ({ ...f, _key: `${f.day}|${f.symbol}|${f.trigger}` }));
    const skipped = Object.entries(L?.skipped?.reasons || {});
    const unpriced = Object.entries(L?.unpriced || {});
    return (
        <div className="space-y-3" data-testid="follow-one-strategy">
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-fg-2">{row?.name || id}</span>
                <ModeChip mode={row?.trade_mode} />
                {row && !row.exists && <Chip tone="muted">deleted</Chip>}
                {L ? <span className="text-2xs text-fg-4">{L.follows} paper buy{L.follows === 1 ? '' : 's'} in {data.days} days{L.joined ? ` (${L.joined} joined another strategy's)` : ''}{L.open ? ` · ${L.open} being followed now` : ''}</span> : null}
            </div>
            {canFollow && <LegStopBuysLine sourceId={id} list={own} />}
            <Card variant="inset" title="How this strategy's losing legs could make money (past data)" storageKey="fold:multi-leg|follow-by-strategy-how"
                summary={sec?.best ? `${triggerPlain(sec.best.trigger)} → ${gridLabel(sec.best.key)}` : 'no past data'}>
                <HowToProfit sec={sec} rule={rule} study={data.study} ownLink={canFollow ? (k) => <LegStopBuyLink sourceId={id} trigger={k} list={own} /> : null} />
            </Card>
            <Card variant="inset" title={`New paper buys (${data.days} days): every way of selling`} storageKey="fold:multi-leg|follow-by-strategy-live"
                summary={L?.booked?.n ? `booked ${inr(L.booked.total, { sign: true })} over ${L.booked.n}` : 'none closed yet'}>
                {!liveRows.length ? <p className="text-2xs text-fg-5">No paper buy from this strategy in the last {data.days} days.</p> : (
                    <div className="space-y-2">
                        <p className="text-2xs text-fg-4 max-w-3xl">
                            Each buy is booked at the exit set for its trigger (now: {trig.map((k) => `${triggerShort(k)} ${bookedLabelOf(rule, k)}`).join('; ')}); the same buys are also priced at the other exits, so you can see which way of selling did best. Only days that are over count ({L.closedDays} so far).
                            {L.best ? <> Best so far: <b>{L.best.label}</b>, <Net v={L.best.avg} /> a buy over {L.best.n} ({L.best.verdict?.text}).</> : null}
                        </p>
                        <ExitTable rule={rule} rows={liveRows} testid="follow-one-live"
                            cell={(k, e) => {
                                const s = L.byTrigger[k]?.named?.[e];
                                if (!s || !s.n) return <span className="text-fg-5">—</span>;
                                return <span title={statText(s)}><Net v={s.avg} /><span className="block text-3xs text-fg-5">{pct(s.win)} win · {s.n}</span></span>;
                            }} />
                    </div>
                )}
                {unpriced.length > 0 && <p className="text-3xs text-fg-5 mt-1" data-testid="follow-one-unpriced">Not priced: {unpriced.map(([why, n]) => `${n} ${why}`).join(' · ')}</p>}
                {L?.unclosed ? <p className="text-3xs text-warning mt-1">{L.unclosed} buy{L.unclosed === 1 ? ' was' : 's were'} never closed: the engine was not running at its 15:10 (it closes them when it starts).</p> : null}
                {skipped.length > 0 && <p className="text-3xs text-fg-5 mt-1" data-testid="follow-one-skipped">Not followed: {skipped.map(([why, n]) => `${n} ${why}`).join(' · ')}</p>}
            </Card>
            <Card variant="inset" title="Full results, like a single-leg backtest" storageKey="fold:multi-leg|follow-by-strategy-full" defaultOpen={false}
                summary={L?.results ? `booked ${inr(L.results.totalPnL, { sign: true })} over ${L.results.totalTrades} · ${Math.round(L.results.winRate)}% win · PF ${pfText(L.results)}` : 'trades, win rate, profit factor, drawdown, consistency'}>
                <FollowResults deploymentId={id} days={data.days} />
            </Card>
            {pastRows.length > 0 && (
                <Card variant="inset" title="Past data: every way of selling" storageKey="fold:multi-leg|follow-by-strategy-past" defaultOpen={false}
                    summary={`${data.study?.from} → ${data.study?.to}`}>
                    <p className="text-3xs text-fg-5 mb-1">Average ₹ per buy after charges and its win %; under it each half of the period, then buying the same option with no trigger at the same time of day.</p>
                    <ExitTable rule={rule} rows={pastRows} testid="follow-one-past"
                        cell={(k, e) => {
                            const c = sec.triggers[k]?.named?.[e];
                            if (!c || !c.all?.n) return <span className="text-fg-5">—</span>;
                            const h = halvesVerdict(c);
                            return (
                                <span title={`1st half ${statText(c.A)} · 2nd half ${statText(c.B)} · no-trigger buy ${inr(c.control, { sign: true })}${h ? ` · ${h.text}` : ''}`}>
                                    <Net v={c.all.avg} /> <span className="text-fg-5">{pct(c.all.win)}</span>
                                    <span className="block text-3xs text-fg-5">1st <Net v={c.A?.avg} /> · 2nd <Net v={c.B?.avg} /></span>
                                    <span className="block text-3xs text-fg-5">no trigger <Net v={c.control} /></span>
                                </span>
                            );
                        }} />
                </Card>
            )}
            <Card variant="inset" title={`Its paper buys (${data.followsTotal ?? buys.length})`} storageKey="fold:multi-leg|follow-by-strategy-buys" defaultOpen={false}
                summary={buys.length ? `newest ${istDayLabel(buys[0].day, { year: false })}` : 'none'}>
                {!buys.length ? <p className="text-2xs text-fg-5">None in the last {data.days} days.</p> : narrow ? (
                    <div className="space-y-2">
                        {buys.map((f) => (
                            <div key={f._key} className="rounded-lg border border-line/60 p-2 space-y-0.5 text-2xs">
                                <p className="text-fg-2">{istDayLabel(f.day, { year: false })} {f.entryHm} · {shortOption(f.symbol)} · {triggerShort(f.trigger)}</p>
                                <p className="text-fg-4">{roleText(f)} · paid {premium(f.entryPx)}</p>
                                <p className="text-fg-3">result <Net v={f.booked} /> · 60 min <Net v={f.nets?.m60} /> · 15:10 <Net v={f.nets?.eod} /> · {buyState(f)}</p>
                            </div>
                        ))}
                    </div>
                ) : (
                    <DataTable dense maxHeight={480} rows={buys} empty="No paper buy"
                        columns={[
                            { key: 'at', header: 'When', render: (f) => <span className="whitespace-nowrap">{istDayLabel(f.day, { year: false })} {f.entryHm}</span> },
                            { key: 'trigger', header: <Head title="What made it buy">Why it bought</Head>, render: (f) => <Chip tone="info" title={triggerPlain(f.trigger)}>{triggerShort(f.trigger)}</Chip> },
                            { key: 'symbol', header: 'Option bought', render: (f) => <span title={f.symbol}>{shortOption(f.symbol)}{f.tags?.expiryDay ? <Chip tone="warning" className="ml-1">expiry day</Chip> : null}</span> },
                            { key: 'role', header: <Head title="Opened it: this strategy reached the option first. Same buy: it reached it within 15 s of the first. Its own buy: it reached it later, so it is priced at its own moment.">Whose buy</Head>, render: (f) => <span className="whitespace-normal text-fg-4">{roleText(f)}</span> },
                            { key: 'entry', header: 'Paid', align: 'right', render: (f) => <span title={f.entrySource || ''}>{premium(f.entryPx)}</span> },
                            { key: 'booked', header: <Head title="Sold at the exit set for its trigger when it was bought, 1 lot, after charges">Result</Head>, align: 'right', render: (f) => <Net v={f.booked} /> },
                            { key: 'm60', header: <Head>If sold after 60 min</Head>, align: 'right', render: (f) => <Net v={f.nets?.m60} /> },
                            { key: 'eod', header: <Head>If held to 15:10</Head>, align: 'right', render: (f) => <Net v={f.nets?.eod} /> },
                            { key: 'state', header: 'Status', render: (f) => <span className="text-fg-4 whitespace-nowrap">{buyState(f)}</span> },
                        ]} />
                )}
                {data.followsTotal > buys.length && <p className="text-3xs text-fg-5 mt-1">The newest {buys.length} of {data.followsTotal} are listed.</p>}
            </Card>
        </div>
    );
}

function VerdictRules({ rule }) {
    const n = rule.verdict?.minN ?? 10;
    return (
        <p className="text-3xs text-fg-5 max-w-3xl" data-testid="follow-verdict-rules">
            <b>Verdict rules.</b> <i>Worth testing more</i>: at least {n} buys on past data, a profit in both halves of the period, and more than buying the
            same option with no trigger. <i>Mixed</i>: made money but missed one of those. <i>Loses</i>: lost money. <i>Too few to judge</i>: under {n} buys.
            Ways of selling are ranked by their weaker half, so one lucky stretch cannot put a rule first. Nothing here trades, and nothing changes a strategy:
            going further stays your decision.
        </p>
    );
}

/** `links`: a Map (strategy id → its leg-stop buys) shows the way to them; null hides it (not allowed, or not read). */
export function FollowByStrategyView({ data, one = null, days, onDays, onPick = null, onStudy = null, busy = false, narrow = false, links = null }) {
    if (!data) return null;
    const rule = data.rule || {};
    const study = data.study;
    const job = data.studyJob || {};
    return (
        <div className="space-y-3">
            <p className="text-xs text-fg-3 max-w-3xl">
                <b>What this tests.</b> When an option a strategy <b>sold</b> starts losing (its price up 20, 30 or 40%, or its stop-loss firing), the test
                <b> buys that same option on paper</b> (1 lot) to see whether riding the move pays. Each strategy gets <b>its own buys</b>: one that reached
                the same option after another strategy is priced at its own moment. <b>No order is ever placed.</b> The whole book is on Research → Leg-stop follow.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
                <Chip tone="paper">PAPER only</Chip>
                <Chip tone={data.enabled ? 'good' : 'warning'}>{data.enabled ? 'On' : 'Off'}</Chip>
                {onDays && <Segmented options={DAY_OPTIONS.map((d) => ({ v: d, label: `${d} days`, hint: `New paper buys of the last ${d} days` }))} value={days} onChange={onDays} />}
                <Chip>{study ? `past data: ${study.days} days, study ran ${day10(study.ranAt)}` : 'no study yet'}</Chip>
                <StudyButton job={job} busy={busy} onStudy={onStudy} />
            </div>
            {!data.enabled && <StatusBadge level="warning">Off on this server (MULTILEG_LEG_STOP_FOLLOW=off): no new follows.</StatusBadge>}
            {data.enabled && !data.engineRunning && <StatusBadge level="info">The multileg engine does not run on this server: new follows are opened where it runs (production).</StatusBadge>}
            {study && !study.hasByDeployment && (
                <StatusBadge level="info">
                    The latest study ({day10(study.ranAt)}) was run before per-strategy results existed, so no strategy has past data here yet. Run the study again (a few minutes) to fill it in.
                </StatusBadge>
            )}
            {job.error && <StatusBadge level="critical">Last study failed: {job.error}</StatusBadge>}
            {data.noSource > 0 && <p className="text-3xs text-fg-5">{data.noSource} follow record{data.noSource === 1 ? '' : 's'} name no strategy and are left out.</p>}
            {one ? <OneStrategy data={data} id={one} rule={rule} narrow={narrow} links={links} /> : <AllStrategies data={data} rule={rule} onPick={onPick} narrow={narrow} />}
            <VerdictRules rule={rule} />
        </div>
    );
}

/**
 * The view with its data. `deploymentId` 'all' → every strategy; an id → that one.
 * `onPickDeployment(id)` narrows Results to one strategy (the page's own filter).
 */
export default function FollowByStrategy({ deploymentId = 'all', onPickDeployment = null }) {
    const ref = useRef(null);
    const rem = useRemWidth(ref);
    const narrow = rem != null && rem < 70;
    const [days, setDays] = useLocalStorage('ml.followByStrategy.days', 30, { validate: (v) => DAY_OPTIONS.includes(v) });
    const [state, setState] = useState({ key: null, data: null, err: null });
    const [busy, setBusy] = useState(false);
    const buys = useLegStopLinks();
    const one = deploymentId && deploymentId !== 'all' ? String(deploymentId) : null;
    const key = `${days}|${one || 'all'}`;
    const load = useCallback(async () => {
        try {
            const r = await axios.get(`${API_URL}/multileg/follows/by-deployment`, { params: { days, ...(one ? { deploymentId: one } : {}) }, timeout: 30000 });
            setState({ key, data: r.data, err: null });
        } catch (e) { setState((s) => ({ ...s, key, err: e?.response?.data?.error || e.message })); }
    }, [days, one, key]);
    useEffect(() => { load(); }, [load]);   // a new strategy or window: now, not at the next poll
    usePolling(load, state.data?.studyJob?.running ? 5000 : 120000, { immediate: false });
    const onStudy = async () => {
        setBusy(true);
        try { await axios.post(`${API_URL}/multileg/follows/study`, {}); toast.info('Leg-stop follow study started: a few minutes'); await load(); }
        catch (e) { toast.error(e?.response?.data?.error || e.message); }
        finally { setBusy(false); }
    };
    const fresh = state.key === key;
    return (
        <div ref={ref} data-testid="follow-by-strategy">
            {state.err && <Placeholder>Could not load the leg-stop follow results: {state.err}</Placeholder>}
            {!fresh && !state.err && <Spinner label="Loading leg-stop follows…" />}
            {state.data && (
                <div className={fresh ? '' : 'opacity-60'}>
                    <FollowByStrategyView data={state.data} one={fresh ? one : (state.data.deployment?.deploymentId || null)} days={days} onDays={setDays}
                        onPick={onPickDeployment} onStudy={onStudy} busy={busy} narrow={narrow} links={buys.bySource} />
                </div>
            )}
        </div>
    );
}
