/**
 * LegStopFollowPanel — "a short leg is losing: buy that option" on PAPER (14-Dec-2026).
 *
 * When any deployment's short leg reaches 1.2× / 1.3× / 1.4× what it was sold for, or its
 * leg stop fires, the engine opens a 1-lot PAPER buy of that same option and follows it to
 * 15:10, saving its price path. No order is ever placed. Each follow is booked at the
 * quick +15% target (else 15:10); every other exit is recorded on it too, and the grid
 * re-runs any target / stop / time exit on the saved paths — on the new trades here, and
 * on the recorded data in the study (backend logic/multileg/legStopFollow.js).
 *
 * Layout (user, 17-Dec-2026: "think like a product designer … a trader who is not having so
 * much knowledge … by seeing so much data all together it is very difficult to understand"):
 * one question per view instead of four tables on one screen —
 *   Is it working?   one row per trigger: new paper buys, the study, both halves, the control
 *   Paper buys       one DAY at a time, filterable by trigger, in plain column names
 *   When to sell     each trigger's booked exit (a setting: FollowSettings, with the study's best and
 *                    "Use this"), every recorded exit on the new buys, and the best re-run ones
 *   Full results     every way of selling like a single-leg backtest (FollowResults): how much the paper
 *                    buys made, where the money was steady, trades, win rate, profit factor, drawdown…
 *   Past-data study  the same rule on every recorded day, with its halves and control
 * and "What the words mean" for the vocabulary. It lives on Multi-Leg → Research.
 * Each trigger's buys are booked at its own exit (23-Dec-2026): the labels come from rule.booked.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { Footprints, Play, RefreshCw } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Card, Chip, Spinner, Placeholder, StatusBadge, DataTable, Tabs, Segmented } from '../viz/primitives';
import { inr, istDateTime, istDayLabel, pnlTone, premium } from '../viz/tokens.js';
import { usePolling } from '../../hooks/usePolling.js';
import useCollapse from '../../hooks/useCollapse.js';
import useLocalStorage from '../../hooks/useLocalStorage.js';
import useRemWidth from '../../hooks/useRemWidth.js';
import { toast } from '../toastStore.js';
import {
    shortOption, gridLabel, statText, triggerLabel, triggerShort, followState, alsoText,
    triggerPlain, exitHeader, halvesVerdict, followDays, triggerCounts, bookedLabelOf, bookedSummaryLabel,
} from './legStopFollowFormat.js';
import { ROUTES } from '../../config/routes.js';
import { useAuthMaybe } from '../../context/authState.js';
import { LEG_STOP_PATH } from '../singleleg/legstop/legStopApi.js';
import FollowSettings from './FollowSettings.jsx';
import FollowResults from './FollowResults.jsx';

const EXIT_ORDER = ['tp15', 'm15', 'm30', 'm60', 'eod', 'tp30sl20', 'tp50sl25'];
const VIEW_IDS = ['summary', 'buys', 'exits', 'results', 'study'];
const num = (n) => (Number.isFinite(Number(n)) ? Number(n).toLocaleString('en-IN') : '—');
const pct = (w) => `${Math.round((Number(w) || 0) * 100)}%`;

function Net({ v }) {
    return <span className={pnlTone(v)}>{inr(v, { sign: true })}</span>;
}

/** "+₹232 · 69% win · 615" with the money coloured; '—' when there is nothing. */
function StatCell({ s }) {
    if (!s || !s.n) return <span className="text-fg-5">—</span>;
    return <span className="whitespace-nowrap"><Net v={s.avg} /> <span className="text-fg-5">· {pct(s.win)} win · {num(s.n)}</span></span>;
}

/** A column heading that may wrap (the table's own headings never do). */
const Head = ({ children, title }) => <span title={title} className="inline-block min-w-[5.5rem] max-w-[9rem] whitespace-normal leading-tight">{children}</span>;

// ── Is it working? ───────────────────────────────────────────────────────────────────────────────

function SummaryView({ data, rule, narrow }) {
    const old = rule.bookedExit;   // the exit every buy was booked at before the setting (23-Dec-2026)
    const rep = data.study?.report;
    const sum = data.summary || {};
    const closed = sum.closedDays || 0;
    const rows = (rule.triggers || []).map((t) => t.key).map((k) => {
        // the study's buys at the exit it booked them at (a study from before the setting: the old exit)
        const st = rep?.triggers?.[k]?.booked || rep?.triggers?.[k]?.named?.[old] || null;
        return { _key: k, k, live: sum.byTrigger?.[k]?.booked || sum.byTrigger?.[k]?.[old] || null, st, halves: halvesVerdict(st), best: rep?.triggers?.[k]?.best?.[0] || null };
    });
    return (
        <div className="space-y-3" data-testid="follow-summary">
            <p className="text-2xs text-fg-4 max-w-3xl">
                Each number is the average result of <b>one paper buy</b> (1 lot, after charges), sold the way the test counts it:
                {' '}<b>{bookedSummaryLabel(rule)}</b> (each trigger&apos;s exit is a setting: When to sell). <b>Win</b> is the share of buys that made money.
            </p>
            {narrow ? (
                <div className="space-y-2">
                    {rows.map((r) => (
                        <div key={r.k} className="rounded-lg border border-line/60 p-2 space-y-1 text-2xs">
                            <div className="text-xs font-medium text-fg-2">{triggerPlain(r.k)}</div>
                            <p className="text-fg-3">New paper buys: <StatCell s={r.live} /></p>
                            <p className="text-fg-3">Past data: <StatCell s={r.st?.all} /></p>
                            <p className="text-fg-4">{r.halves ? <Chip tone={r.halves.tone}>{r.halves.text}</Chip> : null} {r.st ? <>· buying with no trigger <Net v={r.st.control} /></> : null}</p>
                        </div>
                    ))}
                </div>
            ) : (
                <DataTable dense rows={rows}
                    columns={[
                        { key: 'k', header: 'When it buys', render: (r) => <span className="text-fg-2 whitespace-normal" title={triggerLabel(rule, r.k)}>{triggerPlain(r.k)}<span className="block text-3xs text-fg-5">booked at {bookedLabelOf(rule, r.k)}</span></span> },
                        { key: 'live', header: <Head title="The paper buys made by the engine, on days that are over">New paper buys ({closed} finished day{closed === 1 ? '' : 's'})</Head>, align: 'right', render: (r) => <StatCell s={r.live} /> },
                        { key: 'st', header: <Head title="The same rule run on every recorded day before (Past-data study)">Past data (study)</Head>, align: 'right', render: (r) => <StatCell s={r.st?.all} /> },
                        { key: 'halves', header: <Head title="The study's period cut in two. A result that works in only one half is probably luck.">Both halves of the study?</Head>, render: (r) => (r.halves ? <Chip tone={r.halves.tone}>{r.halves.text}</Chip> : <span className="text-fg-5">—</span>) },
                        { key: 'control', header: <Head title="The at-the-money option of the same side, bought at the same time of day on days with no trigger. A trigger only helps if it beats this.">Buying with no trigger</Head>, align: 'right', render: (r) => (r.st ? <Net v={r.st.control} /> : <span className="text-fg-5">—</span>) },
                    ]} />
            )}
            {closed < 10 && (
                <p className="text-2xs text-warning" data-testid="follow-too-early">
                    Only {closed} finished day{closed === 1 ? '' : 's'} of new paper buys: too few to judge on their own.
                    {rep ? ` The study (${num(rep.days)} days) is the bigger sample; the new buys are there to confirm or contradict it.` : ''}
                </p>
            )}
            {rows.some((r) => r.best) && (
                <div className="space-y-1" data-testid="follow-best">
                    <div className="text-xs font-semibold text-fg-2">The best way to sell each one, on past data</div>
                    <ul className="space-y-0.5 text-2xs text-fg-3">
                        {rows.filter((r) => r.best).map((r) => (
                            <li key={r.k}>
                                <span className="text-fg-2">{triggerPlain(r.k)}:</span> {gridLabel(r.best.key)} → <Net v={r.best.all?.avg} /> a buy, {pct(r.best.all?.win)} win
                                <span className="text-fg-5"> (1st half <Net v={r.best.A?.avg} /> · 2nd half <Net v={r.best.B?.avg} /> · no-trigger buy <Net v={r.best.control} />)</span>
                            </li>
                        ))}
                    </ul>
                    <p className="text-3xs text-fg-5">Ranked by the weaker half: a way of selling has to work in both halves of the period to come first. Nothing here is applied by itself; going LIVE stays your decision.</p>
                </div>
            )}
            {!rep && <p className="text-2xs text-fg-5">No study yet: open <b>Past-data study</b> and run it to compare with the days before.</p>}
        </div>
    );
}

// ── Paper buys ───────────────────────────────────────────────────────────────────────────────────

function BuyCards({ rows, rule }) {
    return (
        <div className="space-y-2">
            {rows.map((f) => (
                <div key={f._key} className="rounded-lg border border-line/60 p-2 space-y-1 text-2xs">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-fg-2">{shortOption(f.symbol)}</span>
                        <Chip tone="info" title={triggerLabel(rule, f.trigger)}>{triggerShort(f.trigger)}</Chip>
                        <Chip tone="paper">PAPER</Chip>
                        <span className="text-fg-5">{f.day} {f.entryHm}</span>
                    </div>
                    <p className="text-fg-4">losing strategy: {f.source?.name || '—'} {alsoText(f)} · paid {premium(f.entryPx)} ({f.entrySource})</p>
                    <p className="text-fg-3">booked {f.exitWhy || '—'}: <Net v={f.netPnl} /> · sold after 60 min <Net v={f.exits?.m60?.net} /> · held to 15:10 <Net v={f.exits?.eod?.net} /> · {followState(f)}</p>
                </div>
            ))}
        </div>
    );
}

function BuysView({ follows, rule, skipped, narrow }) {
    const days = useMemo(() => followDays(follows), [follows]);
    const [day, setDay] = useState(null);           // null → the newest day
    const [trig, setTrig] = useState('all');
    const g = days.find((d) => d.day === day) || days[0] || null;
    const counts = triggerCounts(g ? g.rows : []);
    const keys = (rule.triggers || []).map((t) => t.key).filter((k) => counts[k]);
    const shown = g ? g.rows.filter((f) => trig === 'all' || (f.trigger || 'stop') === trig) : [];
    return (
        <div className="space-y-2" data-testid="follow-buys">
            {days.length === 0 ? <p className="text-xs text-fg-5">No paper buys yet: they start with the next short leg that loses on any deployment.</p> : (
                <>
                    <div className="flex flex-wrap items-center gap-2">
                        <label className="text-2xs text-fg-5 inline-flex items-center gap-1">Day
                            <select aria-label="Day of the paper buys" value={g?.day || ''} onChange={(e) => { setDay(e.target.value); setTrig('all'); }}
                                className="bg-slate-800 border border-line rounded px-1 py-0.5 text-xs text-fg-2">
                                {days.map((d) => <option key={d.day} value={d.day}>{istDayLabel(d.day, { year: false })} · {d.n} buy{d.n === 1 ? '' : 's'}</option>)}
                            </select>
                        </label>
                        <Segmented options={[{ v: 'all', label: `All (${counts.all || 0})` }, ...keys.map((k) => ({ v: k, label: `${triggerShort(k)} (${counts[k]})`, hint: triggerPlain(k) }))]}
                            value={keys.includes(trig) ? trig : 'all'} onChange={setTrig} />
                    </div>
                    {g && (
                        <p className="text-2xs text-fg-4" data-testid="follow-day-line">
                            {istDayLabel(g.day)}: {g.n} paper buy{g.n === 1 ? '' : 's'}
                            {g.bookedN ? <> · booked result of all of them <Net v={g.booked} /></> : null}
                            {g.open ? ` · ${g.open} still open` : ''}
                        </p>
                    )}
                    {narrow ? <BuyCards rows={shown} rule={rule} /> : (
                        <DataTable dense maxHeight={480} rows={shown} empty="No paper buy of this kind on this day"
                            columns={[
                                { key: 'at', header: 'Time', render: (f) => <span className="whitespace-nowrap">{f.entryHm}</span> },
                                { key: 'trigger', header: <Head title="What made it buy: the sold option's price reached 1.2× / 1.3× / 1.4× its sale price, or the strategy's stop-loss on it fired">Why it bought</Head>, render: (f) => <Chip tone="info" title={triggerPlain(f.trigger)}>{triggerShort(f.trigger)}</Chip> },
                                { key: 'symbol', header: 'Option bought', render: (f) => <span title={`${f.symbol} · expiry ${f.expiry || '—'}`}>{shortOption(f.symbol)}{f.tags?.expiryDay ? <Chip tone="warning" className="ml-1">expiry day</Chip> : null}{f.tags?.late ? <Chip tone="muted" className="ml-1">after 13:30</Chip> : null}</span> },
                                { key: 'src', header: <Head title="The deployment whose sold option was losing. +N more: other deployments that reached the same option on the same trigger">Losing strategy</Head>, render: (f) => <span className="whitespace-normal" title={(f.alsoTriggeredBy || []).map((x) => x.name).join(', ')}>{f.source?.name || '—'} <span className="text-fg-5">{alsoText(f)}</span></span> },
                                { key: 'entry', header: <Head title="The price paid: the ask when it bought">Paid</Head>, align: 'right', render: (f) => <span title={f.entrySource}>{premium(f.entryPx)}</span> },
                                { key: 'booked', header: <Head title="What the test counts: the buy sold at the exit set for its trigger when it was bought, 1 lot, after charges">Result</Head>, align: 'right', render: (f) => <span title={`booked at ${f.booked?.key ? gridLabel(f.booked.key) : rule.exits?.[rule.bookedExit] || ''}: ${f.exitWhy || ''}`}><Net v={f.netPnl} /></span> },
                                { key: 'm60', header: <Head title="The same buy, had it been sold 60 minutes later">If sold after 60 min</Head>, align: 'right', render: (f) => <Net v={f.exits?.m60?.net} /> },
                                { key: 'eod', header: <Head title="The same buy, had it been held to 15:10">If held to 15:10</Head>, align: 'right', render: (f) => <Net v={f.exits?.eod?.net} /> },
                                { key: 'state', header: 'Status', render: (f) => <span className="text-fg-4 whitespace-nowrap">{followState(f)}</span> },
                            ]} />
                    )}
                </>
            )}
            {skipped?.total > 0 && (
                <p className="text-3xs text-fg-5" data-testid="follow-skipped">
                    Not followed: {Object.entries(skipped.reasons || {}).map(([why, n]) => `${n} ${why}`).join(' · ')}
                </p>
            )}
        </div>
    );
}

// ── When to sell ─────────────────────────────────────────────────────────────────────────────────

function ExitTable({ rule, rows, exits, cell, testid }) {
    return (
        <div data-testid={testid}>
            <DataTable dense rows={rows}
                columns={[
                    { key: 'label', header: '', render: (r) => <span className="inline-block min-w-[9rem] max-w-[12rem] text-fg-2 whitespace-normal">{r.label}</span> },
                    ...exits.map((k) => ({ key: k, header: <Head>{exitHeader(rule, k)}</Head>, align: 'right', render: (r) => cell(r, k) })),
                ]} />
        </div>
    );
}

function ExitsView({ data, rule, exits, onSaved }) {
    const sum = data.summary || {};
    const trig = (rule.triggers || []).map((t) => t.key);
    const best = trig.map((k) => ({ k, g: (data.grid?.[k] || [])[0] })).filter((x) => x.g && x.g.n);
    return (
        <div className="space-y-3" data-testid="follow-results">
            <Card variant="inset" title="Your setting: the exit each trigger's buys are booked at" storageKey="fold:multi-leg|follow-settings"
                summary={trig.map((k) => `${triggerShort(k)}: ${bookedLabelOf(rule, k)}`).join(' · ')}>
                <FollowSettings onSaved={onSaved} />
            </Card>
            <p className="text-2xs text-fg-4 max-w-3xl">
                Every paper buy is sold at the exit set for its trigger (now: {trig.map((k) => `${triggerShort(k)} ${bookedLabelOf(rule, k)}`).join('; ')}): that is the result the test counts.
                The same buys are also priced at the other exits below, so you can see which way of selling would have done best.
                Only days that are over count ({sum.closedDays ?? 0} so far). Every way of selling with all its numbers: <b>Full results</b>.
            </p>
            <ExitTable rule={rule} exits={exits}
                rows={trig.map((k) => ({ _key: k, label: triggerPlain(k), k }))}
                cell={(r, e) => {
                    const s = sum.byTrigger?.[r.k]?.[e];
                    if (!s || !s.n) return <span className="text-fg-5">—</span>;
                    return <span title={statText(s)}><Net v={s.avg} /><span className="block text-3xs text-fg-5">{pct(s.win)} win · {num(s.n)}</span></span>;
                }} />
            {best.length > 0 && (
                <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-fg-2">Best re-run so far (any target, stop and time limit, on the saved prices)</div>
                    <ul className="text-2xs text-fg-3 space-y-0.5">
                        {best.map(({ k, g }) => <li key={k}><span className="text-fg-2">{triggerPlain(k)}:</span> {gridLabel(g.key)} → {statText(g)}</li>)}
                    </ul>
                </div>
            )}
            {data.gridExcluded?.total > 0 && (
                <p className="text-3xs text-fg-5 max-w-3xl" data-testid="follow-grid-excluded">
                    Left out of the re-run: {Object.entries(data.gridExcluded.reasons || {}).map(([why, n]) => `${n} buy${n === 1 ? '' : 's'} ${why}`).join(' · ')}.
                    {' '}Their booked results in the table above still count.
                </p>
            )}
        </div>
    );
}

// ── Past-data study ──────────────────────────────────────────────────────────────────────────────

function StudyView({ study, rule, exits, job, busy, onStudy }) {
    const rep = study?.report;
    const trig = rep ? (rule?.triggers || []).map((t) => t.key).filter((k) => rep.triggers?.[k]) : [];
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-2xs text-fg-4 max-w-3xl">
                    The same rule run on every short leg of every recorded multi-leg trade, priced on the recorded option chains:
                    what would these paper buys have made on the days before?
                </p>
                <button type="button" onClick={onStudy} disabled={job.running || busy}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line-2 text-2xs text-fg-3 hover:text-fg disabled:opacity-50"
                    title="Every short leg of every recorded multileg trade, priced on the option-chain archive, with the no-trigger control (a few minutes)">
                    {job.running ? <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
                    {job.running ? `Running… ${job.progress?.done ?? 0}/${job.progress?.total ?? '?'} ${job.progress?.stage || ''}` : 'Run study'}
                </button>
            </div>
            {job.error && <StatusBadge level="critical">Last study failed: {job.error}</StatusBadge>}
            {!rep ? <p className="text-2xs text-fg-5">No study yet — run it on the recorded data (a few minutes).</p> : (
                <div className="space-y-3" data-testid="follow-study">
                    <p className="text-3xs text-fg-5">
                        Ran {istDateTime(study.ranAt)} on trades {rep.from} → {rep.to}: {num(rep.trades)} trades, {num(rep.legs)} short legs, {num(rep.follows)} paper buys over {num(rep.days)} days.
                        {' '}The period is cut in two halves (1st {rep.halves?.A} · 2nd {rep.halves?.B}): a result that works in only one half is probably luck.
                        {' '}<b>No-trigger buy</b> is the comparison: the at-the-money option bought at the same time of day on days with no trigger.
                        {' '}Each cell: average ₹ per buy after charges · share that won.
                    </p>
                    <ExitTable rule={rule} exits={exits} testid="follow-study-grid"
                        rows={trig.map((k) => ({ _key: k, label: <>{triggerPlain(k)} <span className="text-fg-5">· {num(rep.triggers[k].n)} buys</span></>, k }))}
                        cell={(r, e) => {
                            const c = rep.triggers[r.k].named?.[e];
                            if (!c) return <span className="text-fg-5">—</span>;
                            return (
                                <span title={`1st half ${statText(c.A)} · 2nd half ${statText(c.B)} · no-trigger buy ${inr(c.control, { sign: true })}`}>
                                    <Net v={c.all?.avg} /> <span className="text-fg-5">{c.all?.n ? pct(c.all.win) : ''}</span>
                                    <span className="block text-3xs text-fg-5">1st <Net v={c.A?.avg} /> · 2nd <Net v={c.B?.avg} /></span>
                                    <span className="block text-3xs text-fg-5">no trigger <Net v={c.control} /></span>
                                </span>
                            );
                        }} />
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                        {trig.map((k) => {
                            const t = rep.triggers[k];
                            return (
                                <div key={k} className="rounded-lg border border-line/60 p-2 space-y-1" data-testid={`study-${k}`}>
                                    <div className="text-xs font-semibold text-fg-2">{triggerPlain(k)}: best ways to sell <span className="font-normal text-fg-5">(ranked by the weaker half)</span></div>
                                    {(t.best || []).slice(0, 6).map((g) => (
                                        <p key={g.key} className="text-2xs text-fg-3">
                                            {gridLabel(g.key)}: <Net v={g.all?.avg} /> · {pct(g.all?.win)} win
                                            <span className="text-fg-5"> (1st half <Net v={g.A?.avg} /> · 2nd half <Net v={g.B?.avg} /> · no-trigger buy <Net v={g.control} />)</span>
                                        </p>
                                    ))}
                                    <p className="text-3xs text-fg-5">
                                        By time of day (booked exit): {Object.entries(t.byTime || {}).map(([b, v]) => `${b} ${statText(v.booked)}`).join(' · ')}
                                    </p>
                                    <p className="text-3xs text-fg-5">On an expiry day: {statText(t.expiryDay)} · bought after 13:30: {statText(t.late)}</p>
                                </div>
                            );
                        })}
                    </div>
                    {rep.skipped && Object.keys(rep.skipped).length > 0 && (
                        <p className="text-3xs text-fg-5">Not followed: {Object.entries(rep.skipped).map(([why, n]) => `${n} ${why}`).join(' · ')}</p>
                    )}
                    <p className="text-3xs text-fg-5">{rep.method}</p>
                </div>
            )}
        </div>
    );
}

// ── the vocabulary, once ─────────────────────────────────────────────────────────────────────────

const W = ({ t, children }) => <li><b className="text-fg-2">{t}</b> — {children}</li>;

function Words({ rule }) {
    return (
        <Card variant="inset" title="What the words mean" storageKey="fold:multi-leg|follow-words" defaultOpen={false} summary="1.2×, stop-loss, booked, win %, halves, no-trigger buy">
            <ul className="space-y-1 text-2xs text-fg-3 max-w-3xl" data-testid="follow-words">
                <W t="1.2× / 1.3× / 1.4×">the option a strategy SOLD now costs 1.2 / 1.3 / 1.4 times what it was sold for (up 20 / 30 / 40%): that strategy is losing on it.</W>
                <W t="Stop-loss fired">the strategy's own stop on that option closed it.</W>
                <W t="Booked">how the test counts a buy: sold at the exit set for its trigger when it was bought (now: {bookedSummaryLabel(rule)}; a setting under When to sell).</W>
                <W t="After 15 / 30 / 60 min, held to 15:10, target / stop">the same buy priced as if it had been sold that way instead.</W>
                <W t="Win %">the share of buys that made money after charges.</W>
                <W t="1st half / 2nd half">the study's period cut in two. A rule worth keeping makes money in both.</W>
                <W t="No-trigger buy">the at-the-money option of the same side, bought at the same time of day on days with no trigger. A trigger only helps if it beats it.</W>
                <W t="PAPER">simulated with live market prices: no order is ever sent to the broker.</W>
            </ul>
        </Card>
    );
}

export function LegStopFollowView({ data, onStudy, busy, narrow, onPerStrategy = null, onSettingsSaved = null, ownBuys = null }) {
    const [view, setView] = useLocalStorage('ml.follow.view', 'summary', { validate: (v) => VIEW_IDS.includes(v) });
    if (!data) return null;
    const rule = data.rule || {};
    const exits = EXIT_ORDER.filter((k) => rule.exits?.[k]);
    const follows = (data.follows || []).map((f) => ({ ...f, _key: `${f.day}|${f.symbol}|${f.trigger}` }));
    const sum = data.summary || {};
    const job = data.studyJob || {};
    const days = followDays(follows);
    const span = days.length ? (days.length === 1 ? istDayLabel(days[0].day, { year: false }) : `${istDayLabel(days[days.length - 1].day, { year: false })} → ${istDayLabel(days[0].day, { year: false })}`) : null;
    const tabs = [
        { id: 'summary', label: 'Is it working?', hint: 'One line per trigger: the new paper buys next to the past-data study' },
        { id: 'buys', label: `Paper buys (${follows.length})`, hint: 'Every paper buy, one day at a time' },
        { id: 'exits', label: 'When to sell', hint: 'Each trigger\'s booked exit (your setting), and the same buys priced at every exit' },
        { id: 'results', label: 'Full results', hint: 'Every way of selling like a single-leg backtest: how much the paper buys made, where the money was steady, trades, win rate, profit factor, drawdown, consistency' },
        { id: 'study', label: 'Past-data study', hint: 'The same rule run on every recorded day before' },
    ];
    return (
        <div className="space-y-3">
            <p className="text-xs text-fg-3 max-w-3xl">
                <b>What this tests.</b> When an option one of your strategies <b>sold</b> starts losing (its price reaches 1.2×, 1.3× or 1.4× what
                it was sold for, or its stop-loss fires), the sellers on that side are losing. The test then <b>buys that same option on paper</b> (1 lot)
                to see whether riding the move makes money. <b>No order is ever placed</b>, and nothing here changes your strategies.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
                <Chip tone="paper">PAPER only</Chip>
                <Chip tone={data.enabled ? 'good' : 'warning'}>{data.enabled ? 'On' : 'Off'}</Chip>
                <Chip>{follows.length} paper buy{follows.length === 1 ? '' : 's'}{span ? ` · ${span}` : ''}</Chip>
                {sum.tracking ? <Chip tone="info">{sum.tracking} being followed now</Chip> : null}
                <Chip>{data.study ? `study: ${num(data.study.report?.days)} days, ran ${String(data.study.ranAt).slice(0, 10)}` : 'no study yet'}</Chip>
            </div>
            {!data.enabled && <StatusBadge level="warning">Off on this server (MULTILEG_LEG_STOP_FOLLOW=off): no new follows.</StatusBadge>}
            {data.enabled && !data.engineRunning && <StatusBadge level="info">The multileg engine does not run on this server: follows are opened where it runs (production).</StatusBadge>}
            {onPerStrategy && (
                <p className="text-2xs text-fg-4" data-testid="follow-per-strategy-link">
                    This is the whole book. Each strategy's own paper buys, its best way to sell on past data, how long to hold and when:{' '}
                    <button type="button" onClick={onPerStrategy} className="text-primary-ink hover:underline">Results → Leg-stop follow</button>.
                </p>
            )}
            {ownBuys}

            <Tabs size="sm" ariaLabel="Leg-stop follow views" tabs={tabs} value={view} onChange={setView} />
            {view === 'summary' && <SummaryView data={data} rule={rule} narrow={narrow} />}
            {view === 'buys' && <BuysView follows={follows} rule={rule} skipped={data.skipped} narrow={narrow} />}
            {view === 'exits' && <ExitsView data={data} rule={rule} exits={exits} onSaved={onSettingsSaved} />}
            {view === 'results' && <FollowResults />}
            {view === 'study' && <StudyView study={data.study} rule={rule} exits={exits} job={job} busy={busy} onStudy={onStudy} />}
            <Words rule={rule} />
        </div>
    );
}

export default function LegStopFollowPanel({ onPerStrategy = null }) {
    const auth = useAuthMaybe();
    const ownAllowed = auth ? auth.can('GET', LEG_STOP_PATH) : true;
    const [data, setData] = useState(null);
    const [err, setErr] = useState(null);
    const [busy, setBusy] = useState(false);
    const ref = useRef(null);
    const rem = useRemWidth(ref);
    const load = useCallback(async () => {
        try { const r = await axios.get(`${API_URL}/multileg/follows`); setData(r.data); setErr(null); }
        catch (e) { setErr(e?.response?.data?.error || e.message); }
    }, []);
    const { open, setOpen } = useCollapse({ storageKey: 'fold:multi-leg|leg-stop-follow', defaultOpen: true });
    usePolling(load, data?.studyJob?.running ? 5000 : open ? 30000 : 300000);
    const sum = data?.summary;
    const summary = data
        ? [data.enabled ? 'On · PAPER' : 'Off', `${(data.follows || []).length} paper buys`, sum?.tracking ? `${sum.tracking} being followed` : null,
            data.study ? `study ${String(data.study.ranAt).slice(0, 10)}` : 'no study yet'].filter(Boolean).join(' · ')
        : null;
    const onStudy = async () => {
        setBusy(true);
        try { await axios.post(`${API_URL}/multileg/follows/study`, {}); toast.info('Leg-stop follow study started — a few minutes'); await load(); }
        catch (e) { toast.error(e?.response?.data?.error || e.message); }
        finally { setBusy(false); }
    };
    return (
        <div ref={ref}>
            <Card docs="multi-leg#deploy-leg-stop-follow" title={<span className="inline-flex items-center gap-2"><Footprints className="w-4 h-4" aria-hidden="true" />Leg-stop follow (PAPER test)</span>}
                subtitle="When an option a strategy sold starts losing, does buying that option pay?"
                open={open} onOpenChange={setOpen} summary={summary}>
                {err && <Placeholder>Could not load the follows: {err}</Placeholder>}
                {!data && !err && <Spinner label="Loading follows…" />}
                <LegStopFollowView data={data} onStudy={onStudy} busy={busy} narrow={rem != null && rem < 70} onPerStrategy={onPerStrategy} onSettingsSaved={load}
                    ownBuys={ownAllowed ? (
                        <p className="text-2xs text-fg-4" data-testid="follow-own-buys-link">
                            Want one of these as a strategy of its own, with its own results, chart and LIVE switch? <Link to={ROUTES.legStopBuys} className="text-primary-ink hover:underline">Leg-stop buys on the Dashboard</Link>.
                        </p>
                    ) : null} />
            </Card>
        </div>
    );
}
