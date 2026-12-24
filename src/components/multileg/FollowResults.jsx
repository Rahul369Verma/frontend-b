/**
 * FollowResults — the leg-stop follow PAPER test reported like a single-leg backtest (user, 23-Dec-2026: "tell me
 * where are we making consistent money and how much we have made? give me a detailed table how many trades win rate
 * everything which single leg backtester gives in results").
 *
 * GET /api/multileg/follows/results (backend logic/services/legStopFollowJob.js followsResults). Per trigger, every
 * way of selling priced over the SAME buys: each buy as it was booked, your setting, the best ways, and every
 * recorded exit. Each row carries what a single-leg backtest reports (src/domain/research/tradeMetrics.js: trades,
 * win rate, P&L, average win and loss, profit factor, drawdown, Sharpe, consistency, best and worst trade and day,
 * charges), both halves of the period, the no-trigger control (past data only) and the verdict. Above the table:
 * what the paper buys made, and where the money was steady (backend legStopFollow.steadyOf: the page only shows it).
 * The whole book (Research → Leg-stop follow) or one strategy at its own buys (Results → Leg-stop follow).
 * Nothing here trades.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { RefreshCw } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Chip, Spinner, Placeholder, DataTable, Segmented } from '../viz/primitives';
import { inr, pnlTone } from '../viz/tokens.js';
import { consistencyVerdict } from '../viz/consistencyFormat.js';
import useLocalStorage from '../../hooks/useLocalStorage.js';
import useRemWidth from '../../hooks/useRemWidth.js';
import { gridLabel, triggerPlain, triggerShort, roleWords, pfText, verdictTone } from './legStopFollowFormat.js';

export const FOLLOW_RESULTS_PATH = '/api/multileg/follows/results';
const DAY_OPTIONS = [7, 30, 90];
const VERDICT_SHORT = { 'worth-testing': 'Worth testing more', mixed: 'Mixed', loses: 'Loses', thin: 'Too few to judge', none: 'No buys' };
const ROLE_TONE = { 'as booked': 'paper', 'your setting': 'live', 'booked in the study': 'neutral' };
const fin = (v) => v != null && Number.isFinite(Number(v));

/** Signed rupees, coloured; '—' for a value that is not there (never ₹0). */
function Net({ v }) {
    if (!fin(v)) return <span className="text-fg-5">—</span>;
    return <span className={pnlTone(v)}>{inr(v, { sign: true })}</span>;
}

const Head = ({ children, title }) => <span title={title} className="inline-block min-w-[4.5rem] max-w-[8rem] whitespace-normal leading-tight">{children}</span>;

function VerdictChip({ v }) {
    if (!v) return <span className="text-fg-5">—</span>;
    return <Chip tone={verdictTone(v.key)} title={v.text}>{VERDICT_SHORT[v.key] || v.key}</Chip>;
}

function RoleChips({ roles }) {
    const words = roleWords(roles);
    if (!words.length) return null;
    return <>{words.map((w) => <Chip key={w} tone={ROLE_TONE[w] || 'good'} className="ml-1">{w}</Chip>)}</>;
}

const winText = (r) => (r ? `${Math.round(r.winRate)}%` : '—');
const ddText = (r) => (r ? `${inr(r.maxDrawdownRupees)} · ${r.maxDrawdown}%` : '—');
const consText = (r) => (r && fin(r.consistency?.score) ? String(Math.round(r.consistency.score)) : '—');
// A line whose balance reached zero lost more than the capital could carry: the server says so (`ruined`) and a
// Sharpe on it describes nothing, so it is shown as n/a with why and where to change the capital.
const sharpeText = (r) => (!r ? '—' : r.ruined ? 'n/a' : fin(r.sharpeRatio) ? r.sharpeRatio.toFixed(2) : '—');
const sharpeWhy = (r) => (r && r.ruined
    ? `Lost more than the ${inr(r.capital)} capital (lowest balance ${inr(r.minBalance)}): a Sharpe on that line means nothing. Raise Capital under When to sell → Your setting to measure it.`
    : undefined);
function consTitle(r) {
    const c = r?.consistency;
    if (!c) return 'No trades: nothing to measure';
    const word = c.bucket === 'month' ? 'months' : 'weeks';
    return `${consistencyVerdict(c.score)} · profitable ${word}: ${c.profitable} of ${c.profitable + c.losing}${c.idle ? ` (${c.idle} with no buy)` : ''} · balance line straightness ${fin(c.r2) ? c.r2.toFixed(2) : '—'}`;
}
function chargesText(r) {
    if (!r) return '—';
    if (r.totalCharges == null) return 'in the net';
    return r.chargesKnown < r.totalTrades ? `${inr(r.totalCharges)} (${r.chargesKnown} of ${r.totalTrades})` : inr(r.totalCharges);
}
/** Every number of a row in one line (the label's tooltip, and the narrow cards' footnote). */
function rowTitle(row) {
    const r = row.results;
    if (!r) return `${row.label}: no buy priced`;
    return [
        `${row.label}`,
        `${r.totalTrades} trades, ${r.winningTrades} won, ${r.losingTrades} lost`,
        `total ${inr(r.totalPnL, { sign: true })}, ${inr(r.avgPnL, { sign: true })} a trade`,
        `gross profit ${inr(r.grossProfit)}, gross loss ${inr(r.grossLoss)}`,
        `Sharpe ${sharpeText(r)}${r.ruined ? ` (lost more than the ${inr(r.capital)} capital)` : ''}`,
        `${r.activeDays} day${r.activeDays === 1 ? '' : 's'} with a sale`,
        row.missing ? `${row.missing} buy${row.missing === 1 ? '' : 's'} this exit cannot price (an older path)` : null,
    ].filter(Boolean).join(' · ');
}

/** The columns by room: `wide` everything, else the ones a decision needs (the rest are in the label's tooltip). */
function columnsFor({ wide, study }) {
    const cols = [
        { key: 'label', header: 'Way of selling', render: (row) => (
            <span className="inline-block min-w-[11rem] max-w-[16rem] whitespace-normal text-fg-2" title={rowTitle(row)}>
                {row.label}<RoleChips roles={row.roles} />
            </span>
        ) },
        { key: 'n', header: <Head title="Buys sold this way (1 lot each). Not priced: buys whose saved prices cannot re-run this exit (an older follow).">Trades</Head>, align: 'right', render: (row) => (
            <span>{row.results?.totalTrades ?? 0}{row.missing ? <span className="block text-3xs text-fg-5">{row.missing} not priced</span> : null}</span>
        ) },
        { key: 'win', header: <Head title="Share of trades that made money after charges">Win rate</Head>, align: 'right', render: (row) => winText(row.results) },
        { key: 'total', header: <Head title="All trades added up, after charges">Total P&amp;L</Head>, align: 'right', render: (row) => <Net v={row.results?.totalPnL} /> },
        { key: 'avg', header: <Head title="Total ÷ trades">Avg / trade</Head>, align: 'right', render: (row) => <Net v={row.results?.avgPnL} /> },
    ];
    if (wide) {
        cols.push(
            { key: 'avgWin', header: <Head title="The average winning trade">Avg win</Head>, align: 'right', render: (row) => <Net v={row.results?.avgWin} /> },
            { key: 'avgLoss', header: <Head title="The average losing trade">Avg loss</Head>, align: 'right', render: (row) => <Net v={row.results?.avgLoss} /> },
        );
    }
    cols.push(
        { key: 'pf', header: <Head title="Gross profit ÷ gross loss. ∞: nothing lost.">Profit factor</Head>, align: 'right', render: (row) => pfText(row.results) },
        { key: 'dd', header: <Head title="The deepest fall from a high, in ₹ and in % of the balance at that high (the capital setting plus the profit so far)">Max drawdown</Head>, align: 'right', render: (row) => ddText(row.results) },
    );
    if (wide) cols.push({ key: 'sharpe', header: <Head title="Daily balance returns, mean ÷ spread × √252, on the capital setting (as the single-leg backtest)">Sharpe</Head>, align: 'right', render: (row) => <span title={sharpeWhy(row.results)}>{sharpeText(row.results)}</span> });
    cols.push({ key: 'cons', header: <Head title="0–100: the share of profitable weeks (months over a long period) × how straight the balance line rises. 60+ steady.">Consistency</Head>, align: 'right', render: (row) => <span title={consTitle(row.results)}>{consText(row.results)}</span> });
    if (wide) {
        cols.push(
            { key: 'bestTrade', header: <Head>Best / worst trade</Head>, align: 'right', render: (row) => <span><Net v={row.results?.bestTrade} /><span className="block"><Net v={row.results?.worstTrade} /></span></span> },
            { key: 'bestDay', header: <Head title="The day's trades added up">Best / worst day</Head>, align: 'right', render: (row) => (row.results ? (
                <span title={`${row.results.bestDay?.day} · ${row.results.worstDay?.day}`}><Net v={row.results.bestDay?.pnl} /><span className="block"><Net v={row.results.worstDay?.pnl} /></span></span>
            ) : '—') },
            { key: 'charges', header: <Head title="Brokerage, STT and fees of the listed trades. A re-priced exit keeps only its net: its charges are inside it, not listed.">Charges</Head>, align: 'right', render: (row) => chargesText(row.results) },
        );
    }
    cols.push({ key: 'halves', header: <Head title="The period cut in two: the average a trade in each half. A rule worth keeping makes money in both.">1st / 2nd half</Head>, align: 'right', render: (row) => (
        <span title={`1st half ${row.A?.n || 0} trades · 2nd half ${row.B?.n || 0}`}><Net v={row.A?.avg} /><span className="block"><Net v={row.B?.avg} /></span></span>
    ) });
    if (study) cols.push({ key: 'ctl', header: <Head title="The at-the-money option of the same side, bought at the same time of day on every recorded day and sold the same way: a trigger only helps if it beats this">No-trigger buy</Head>, align: 'right', render: (row) => <Net v={row.control} /> });
    cols.push({ key: 'verdict', header: 'Verdict', render: (row) => <VerdictChip v={row.verdict} /> });
    return cols;
}

function RowCards({ rows, study }) {
    return (
        <div className="space-y-2">
            {rows.map((row) => {
                const r = row.results;
                return (
                    <div key={row._key} className="rounded-lg border border-line/60 p-2 space-y-1 text-2xs">
                        <div className="flex flex-wrap items-center gap-1"><span className="text-xs font-medium text-fg-2">{row.label}</span><RoleChips roles={row.roles} /><VerdictChip v={row.verdict} /></div>
                        {!r ? <p className="text-fg-5">No buy priced{row.missing ? ` (${row.missing} cannot be)` : ''}.</p> : (
                            <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                                <dt className="text-fg-5">Trades · win rate</dt><dd className="text-right">{r.totalTrades} · {winText(r)}</dd>
                                <dt className="text-fg-5">Total · a trade</dt><dd className="text-right"><Net v={r.totalPnL} /> · <Net v={r.avgPnL} /></dd>
                                <dt className="text-fg-5">Avg win · avg loss</dt><dd className="text-right"><Net v={r.avgWin} /> · <Net v={r.avgLoss} /></dd>
                                <dt className="text-fg-5">Profit factor</dt><dd className="text-right">{pfText(r)}</dd>
                                <dt className="text-fg-5">Max drawdown</dt><dd className="text-right">{ddText(r)}</dd>
                                <dt className="text-fg-5">Sharpe · consistency</dt><dd className="text-right"><span title={sharpeWhy(r)}>{sharpeText(r)}</span> · <span title={consTitle(r)}>{consText(r)}</span></dd>
                                <dt className="text-fg-5">Best · worst trade</dt><dd className="text-right"><Net v={r.bestTrade} /> · <Net v={r.worstTrade} /></dd>
                                <dt className="text-fg-5">Best · worst day</dt><dd className="text-right"><Net v={r.bestDay?.pnl} /> · <Net v={r.worstDay?.pnl} /></dd>
                                <dt className="text-fg-5">1st · 2nd half</dt><dd className="text-right"><Net v={row.A?.avg} /> · <Net v={row.B?.avg} /></dd>
                                {study && <><dt className="text-fg-5">No-trigger buy</dt><dd className="text-right"><Net v={row.control} /></dd></>}
                                <dt className="text-fg-5">Charges</dt><dd className="text-right">{chargesText(r)}</dd>
                            </dl>
                        )}
                        {row.missing ? <p className="text-3xs text-fg-5">{row.missing} not priced (an older path cannot re-run this exit)</p> : null}
                    </div>
                );
            })}
        </div>
    );
}

/** One trigger's table: every way of selling over the same buys. */
export function FollowExitTable({ table, study = false, layout = 'wide', testid = 'follow-exit-table' }) {
    if (!table) return null;
    const rows = (table.rows || []).map((row) => ({ ...row, _key: row.key }));
    const unpriced = Object.entries(table.unpriced || {});
    return (
        <div className="space-y-1" data-testid={testid}>
            {layout === 'cards' ? <RowCards rows={rows} study={study} /> : (
                <DataTable dense rows={rows} empty="No buy on this trigger" columns={columnsFor({ wide: layout === 'wide', study })} />
            )}
            {unpriced.length > 0 && <p className="text-3xs text-fg-5">Not priced: {unpriced.map(([why, n]) => `${n} ${why}`).join(' · ')}</p>}
        </div>
    );
}

/** What the paper buys made: per trigger at the exit each buy was booked at, and all of them together. */
function MadeTable({ live, layout }) {
    const trig = Object.keys(live?.tables || {});
    const rows = trig.map((k) => {
        const asBooked = (live.tables[k].rows || []).find((x) => x.key === 'asBooked');
        return { _key: k, label: triggerPlain(k), results: asBooked?.results || null, missing: asBooked?.missing || 0, buys: live.tables[k].buys };
    });
    if (live?.made?.results) rows.push({ _key: 'all', label: 'All triggers together (every paper buy)', results: live.made.results, missing: live.made.unpriced || 0, all: true });
    if (!rows.length) return <p className="text-2xs text-fg-5">No closed paper buy yet.</p>;
    if (layout === 'cards') {
        return (
            <div className="space-y-1" data-testid="follow-made">
                {rows.map((x) => (
                    <p key={x._key} className={`text-2xs ${x.all ? 'text-fg-2 font-medium' : 'text-fg-3'}`}>
                        {x.label}: {x.results ? <><Net v={x.results.totalPnL} /> over {x.results.totalTrades} · {winText(x.results)} win · profit factor {pfText(x.results)} · max drawdown {ddText(x.results)} · consistency {consText(x.results)}</> : 'nothing priced'}
                    </p>
                ))}
            </div>
        );
    }
    return (
        <div data-testid="follow-made">
            <DataTable dense rows={rows} columns={[
                { key: 'label', header: 'Paper buys', render: (x) => <span className={x.all ? 'font-semibold text-fg-2' : 'text-fg-2'}>{x.label}</span> },
                { key: 'n', header: 'Trades', align: 'right', render: (x) => <span>{x.results?.totalTrades ?? 0}{x.missing ? <span className="block text-3xs text-fg-5">{x.missing} not priced</span> : null}</span> },
                { key: 'win', header: 'Win rate', align: 'right', render: (x) => winText(x.results) },
                { key: 'total', header: 'Total P&L', align: 'right', render: (x) => <Net v={x.results?.totalPnL} /> },
                { key: 'avg', header: 'Avg / trade', align: 'right', render: (x) => <Net v={x.results?.avgPnL} /> },
                { key: 'pf', header: 'Profit factor', align: 'right', render: (x) => pfText(x.results) },
                { key: 'dd', header: 'Max drawdown', align: 'right', render: (x) => ddText(x.results) },
                { key: 'cons', header: 'Consistency', align: 'right', render: (x) => <span title={consTitle(x.results)}>{consText(x.results)}</span> },
                { key: 'best', header: 'Best / worst day', align: 'right', render: (x) => (x.results ? <span><Net v={x.results.bestDay?.pnl} /> · <Net v={x.results.worstDay?.pnl} /></span> : '—') },
            ]} />
        </div>
    );
}

/** Where the money was steady (the server's list, legStopFollow.steadyOf): one line each. */
function SteadyList({ list, minN, testid, none }) {
    if (!list?.length) return <p className="text-2xs text-fg-5" data-testid={testid}>{none}</p>;
    return (
        <ul className="space-y-1 text-2xs text-fg-3" data-testid={testid}>
            {list.map((s) => (
                <li key={`${s.trigger}|${s.key}`}>
                    <span className="text-fg-2">{triggerPlain(s.trigger)}</span> → <b>{s.label}</b>: <Net v={s.results.totalPnL} /> over {s.results.totalTrades} buys
                    {' '}(<Net v={s.all.avg} /> a buy, {Math.round(s.results.winRate)}% win) · 1st half <Net v={s.A.avg} /> · 2nd half <Net v={s.B.avg} />
                    {' '}· consistency <span title={consTitle(s.results)}>{consText(s.results)}</span> · profit factor {pfText(s.results)} · max drawdown {inr(s.results.maxDrawdownRupees)}
                    {fin(s.control) ? <> · no-trigger buy <Net v={s.control} /></> : null}
                    {' '}<VerdictChip v={s.verdict} />
                </li>
            ))}
            <li className="text-3xs text-fg-5 list-none">Listed: at least {minN} buys, money overall and in both halves of the period; the most consistent first.</li>
        </ul>
    );
}

/**
 * The view, given GET /multileg/follows/results. `layout`: 'wide' (every column), 'medium' (the deciding ones), 'cards'.
 */
export function FollowResultsView({ data, layout = 'wide', days = null, onDays = null, onRefresh = null, loading = false }) {
    const [source, setSource] = useLocalStorage('ml.followResults.source', 'study', { validate: (v) => v === 'study' || v === 'live' });
    const [trig, setTrig] = useLocalStorage('ml.followResults.trigger', 'stop', { validate: (v) => typeof v === 'string' });
    if (!data) return null;
    const live = data.live || {};
    const study = data.study || null;
    const minN = data.minN || 10;
    const src = source === 'study' && study?.tables ? 'study' : 'live';
    const tables = src === 'study' ? study.tables : live.tables || {};
    const keys = ['x1.2', 'x1.3', 'x1.4', 'stop'].filter((k) => tables?.[k]);
    const k = keys.includes(trig) ? trig : keys[keys.length - 1] || null;
    const one = !!data.deploymentId;
    const capital = data.settings?.capital;
    const stale = src === 'study' && study?.ranWith?.booked
        ? keys.filter((t) => study.ranWith.booked[t] && data.settings?.booked?.[t] && study.ranWith.booked[t] !== data.settings.booked[t]) : [];
    return (
        <div className="space-y-3" data-testid="follow-results-view">
            <div className="flex flex-wrap items-center gap-2 text-2xs text-fg-5">
                {onDays && <Segmented options={DAY_OPTIONS.map((d) => ({ v: d, label: `${d} days`, hint: `New paper buys of the last ${d} days` }))} value={days} onChange={onDays} />}
                <span>New paper buys since {data.since}: {live.closedDays || 0} finished day{live.closedDays === 1 ? '' : 's'}{one ? ' (this strategy\'s own buys)' : ''}.</span>
                <span>Capital for drawdown % and Sharpe: {inr(capital)} (a setting, under When to sell).</span>
                {onRefresh && (
                    <button type="button" onClick={onRefresh} disabled={loading} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-line-2 text-fg-3 hover:text-fg disabled:opacity-50">
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />Refresh
                    </button>
                )}
            </div>

            <div className="space-y-1">
                <div className="text-xs font-semibold text-fg-2">How much the paper buys made{one ? ' (this strategy)' : ''}</div>
                <p className="text-3xs text-fg-5 max-w-3xl">Each buy at the exit it was booked at, 1 lot, after charges, days that are over. A trader would follow one trigger; the last row adds every paper buy of every trigger.</p>
                <MadeTable live={live} layout={layout} />
            </div>

            <div className="space-y-1">
                <div className="text-xs font-semibold text-fg-2">Where the money was steady</div>
                <div className="text-2xs text-fg-4">Past data{study ? ` (study ${study.from} → ${study.to}, ${study.days} days)` : ''}:</div>
                <SteadyList list={study?.steady} minN={minN} testid="follow-steady-study"
                    none={!study ? 'No study yet: run it under Past-data study.' : !study.tables ? 'The latest study was run before these tables existed: run it again to fill them in.' : `None: no way of selling made money in both halves of the period with at least ${minN} buys.`} />
                <div className="text-2xs text-fg-4">New paper buys ({live.closedDays || 0} days):</div>
                <SteadyList list={live.steady} minN={minN} testid="follow-steady-live"
                    none={`None yet: no way of selling made money in both halves with at least ${minN} buys. ${live.closedDays || 0} day${live.closedDays === 1 ? '' : 's'} is a small sample.`} />
            </div>

            <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-fg-2">Every way of selling, like a single-leg backtest</span>
                    <Segmented options={[
                        { v: 'study', label: 'Past data (study)', hint: study?.tables ? `The study's buys, ${study.from} → ${study.to}` : 'No study tables yet: run the study again' },
                        { v: 'live', label: 'New paper buys', hint: 'The engine\'s paper buys, days that are over' },
                    ]} value={src} onChange={setSource} />
                    {keys.length > 0 && (
                        <Segmented options={keys.map((t) => ({ v: t, label: `${triggerShort(t)} (${tables[t].buys})`, hint: triggerPlain(t) }))} value={k} onChange={setTrig} />
                    )}
                </div>
                {source === 'study' && !study?.tables && (
                    <p className="text-2xs text-warning" data-testid="follow-results-no-study">
                        {study ? 'The latest study was run before these tables existed: run it again (Past-data study) to see them. Showing the new paper buys.' : 'No study yet: showing the new paper buys.'}
                    </p>
                )}
                {stale.length > 0 && (
                    <p className="text-2xs text-fg-4" data-testid="follow-results-stale">
                        The study booked {stale.map((t) => `${triggerShort(t)} at "${gridLabel(study.ranWith.booked[t])}"`).join(', ')}; your setting differs now.
                        Its rows below are the study's. Run the study again to book at your setting; When to sell shows what your setting made on past data.
                    </p>
                )}
                {!k ? <p className="text-2xs text-fg-5">No buy {src === 'study' ? 'in the study' : 'on days that are over'} yet.</p> : (
                    <>
                        <p className="text-3xs text-fg-5 max-w-3xl">
                            {triggerPlain(k)}: {tables[k].buys} buy{tables[k].buys === 1 ? '' : 's'}. Every row is the same buys sold another way.
                            {src === 'live' ? ' "as booked" is what the test made (each buy at the exit set when it was bought).' : ' The study has no "as booked" row: it booked every buy at the settings it ran with ("booked in the study").'}
                            {' '}Hover a way of selling for all its numbers.
                        </p>
                        <FollowExitTable table={tables[k]} study={src === 'study'} layout={layout} testid={`follow-results-${src}-${k}`} />
                    </>
                )}
            </div>
        </div>
    );
}

/** The view with its data: the whole book, or one strategy (`deploymentId`). */
export default function FollowResults({ deploymentId = null, days: daysProp = null }) {
    const ref = useRef(null);
    const rem = useRemWidth(ref);
    const layout = rem == null ? 'wide' : rem < 70 ? 'cards' : rem < 120 ? 'medium' : 'wide';
    const [daysOwn, setDaysOwn] = useLocalStorage('ml.followResults.days', 30, { validate: (v) => DAY_OPTIONS.includes(v) });
    const days = daysProp || daysOwn;
    const [state, setState] = useState({ key: null, data: null, err: null, loading: false });
    const key = `${days}|${deploymentId || 'all'}`;
    const load = useCallback(async () => {
        setState((s) => ({ ...s, loading: true }));
        try {
            const r = await axios.get(`${API_URL}/multileg/follows/results`, { params: { days, ...(deploymentId ? { deploymentId } : {}) }, timeout: 60000 });
            setState({ key, data: r.data, err: null, loading: false });
        } catch (e) { setState((s) => ({ ...s, key, err: e?.response?.data?.error || e.message, loading: false })); }
    }, [days, deploymentId, key]);
    useEffect(() => { load(); }, [load]);
    return (
        <div ref={ref} data-testid="follow-results">
            {state.err && <Placeholder>Could not load the results: {state.err}</Placeholder>}
            {!state.data && !state.err && <Spinner label="Working out the results…" />}
            {state.data && (
                <div className={state.key === key ? '' : 'opacity-60'}>
                    <FollowResultsView data={state.data} layout={layout} days={days} onDays={daysProp ? null : setDaysOwn} onRefresh={load} loading={state.loading} />
                </div>
            )}
        </div>
    );
}
