/**
 * Multi-Leg → Research (user, 5-Dec-2026): saved experiments. Each records the rule, the days it was chosen on
 * and the days it is judged on (only days after the chosen ones — a rule is never judged on the days that picked
 * it), the result and the verdict. The active ones re-run weekly on new data, through the research guard.
 *
 * Nothing here changes a deployment. A rule that holds is applied by a person (Backtest & update, or the
 * deployment's settings) — the platform never acts on a verdict.
 *
 * Server: GET/POST/PATCH/DELETE /api/research/experiments, POST /api/research/experiments/:key/run
 * (backend logic/services/research.js; verdict rules logic/multileg/researchVerdict.js).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Microscope, Play, Pause, Archive, Trash2, RefreshCw, Plus } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Panel, Card, DataTable, StatusBadge, StatTile, StatRow, Chip, EmptyState, Spinner } from '../viz/primitives';
import { istDateTime, pnlTone } from '../viz/tokens';
import { Fold, Tone, signed, day } from './research/parts.jsx';
import ExpiryDaysResult from './research/ExpiryDaysResult.jsx';
import ExpiryDaysForm from './research/ExpiryDaysForm.jsx';
import { draftOf } from './research/expiryDaysModel.js';
import { VERDICT_LEVEL, verdictText, slugOf, archivedColumns, groupExperiments, experimentDraftErrors, draftToBody, REVERSAL_INDICES, reversalSettingsRows } from './researchModel.js';

const errText = (e) => e?.response?.data?.error || e?.response?.data?.why || e?.message || 'request failed';
const btn = 'h-7 px-2 inline-flex items-center gap-1 rounded border border-line bg-slate-800 text-xs text-fg-3 hover:text-fg disabled:opacity-50 disabled:cursor-not-allowed';
const btnPrimary = 'h-7 px-2 inline-flex items-center gap-1 rounded border border-primary/50 bg-primary/15 text-xs text-primary-ink disabled:opacity-50 disabled:cursor-not-allowed';
const field = 'h-7 bg-slate-800 border border-line rounded px-1 text-xs text-fg-2';
const KIND_LABEL = { 'timing-day': 'entry / exit time', 'stop-anatomy': 'leg stops', 'reversal-patterns': 'book, trail or hold', 'expiry-days': 'each day to expiry', archived: 'finished study' };
/** A share of the credit (0.31) as "31%"; signed for what the rest of a day added. */
const pct = (v, { sign = false, dp = 0 } = {}) => (v == null || !Number.isFinite(Number(v)) ? '—' : `${sign && v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(dp)}%`);
const WINDOW_LABEL = { chosen: 'Chosen on', judged: 'Judged on' };
const KIND_WORDS = { expiry: 'expiry days', preExpiry: 'days before expiry', other: 'other days' };

export function VerdictBadge({ verdict }) {
    return <StatusBadge level={VERDICT_LEVEL[verdict] || 'info'}>{verdictText(verdict)}</StatusBadge>;
}

// ── results ──────────────────────────────────────────────────────────────────────────────────────────

function TimingResult({ r }) {
    const j = r.judged || {};
    const ins = r.inSample || {};
    const pair = (p) => (p ? `${p.entry} → ${p.exit}` : '—');
    return (
        <div className="space-y-3" data-testid="timing-result">
            <p className="text-xs text-fg-4">
                <span className="text-fg-2">{r.deployment?.name || 'deployment'}</span>
                {r.deployment?.lots ? ` · ${r.deployment.lots} lot${r.deployment.lots > 1 ? 's' : ''}` : ''}
                {' · '}on {r.viewLabel || 'every day'}: the rule <span className="text-fg-2 tabular-nums">{pair(r.rule)}</span> against
                {' '}<span className="text-fg-2 tabular-nums">{pair(r.baseline)}</span>
            </p>
            <StatRow cols={5}>
                <StatTile label="Judged days" value={j.days ?? 0} hint={j.minDays ? `${j.minDays} needed for a verdict` : undefined} />
                <StatTile label={`Rule ${pair(r.rule)}`} value={signed(j.ruleNet)} tone={j.ruleNet > 0 ? 'positive' : j.ruleNet < 0 ? 'negative' : 'neutral'} />
                <StatTile label={`Baseline ${pair(r.baseline)}`} value={signed(j.baseNet)} tone={j.baseNet > 0 ? 'positive' : j.baseNet < 0 ? 'negative' : 'neutral'} />
                <StatTile label="Rule − baseline" value={signed(j.diff)} tone={j.diff > 0 ? 'positive' : j.diff < 0 ? 'negative' : 'neutral'} />
                <StatTile label="Days better / worse" value={`${j.won ?? 0} / ${j.lost ?? 0}`} hint={j.same ? `${j.same} the same` : undefined} />
            </StatRow>
            <p className="text-2xs text-fg-5">
                On the days it was chosen on ({ins.days ?? 0}): rule {signed(ins.ruleNet)}, baseline {signed(ins.baseNet)},
                difference <Tone v={ins.diff} /> ({ins.won ?? 0} better, {ins.lost ?? 0} worse). In-sample — shown for comparison, never judged.
            </p>
            <DataTable dense maxHeight={320}
                columns={[
                    { key: 'day', header: 'Judged day', render: (x) => day(x.day) },
                    { key: 'kind', header: 'Day type' },
                    { key: 'rule', header: `Rule ${pair(r.rule)}`, align: 'right', render: (x) => <Tone v={x.rule} /> },
                    { key: 'base', header: `Baseline ${pair(r.baseline)}`, align: 'right', render: (x) => <Tone v={x.base} /> },
                    { key: 'diff', header: 'Difference', align: 'right', render: (x) => <Tone v={x.diff} /> },
                ]}
                rows={(j.rows || []).map((x) => ({ ...x, _key: x.day }))}
                empty="No judged day yet — the rule waits for days after the ones it was chosen on." />
            {Array.isArray(j.unjudged) && j.unjudged.length > 0 && (
                <details className="text-2xs text-fg-5">
                    <summary className="cursor-pointer">{j.unjudged.length} day(s) of this kind could not be judged — why</summary>
                    <ul className="mt-1 space-y-0.5">{j.unjudged.map((u) => <li key={u.day}>{day(u.day)}: {u.why}</li>)}</ul>
                </details>
            )}
            {r.replay && (
                <p className="text-3xs text-fg-5">
                    Replayed {r.replay.days} recorded day(s), {day(r.replay.from)} to {day(r.replay.to)}
                    {r.replay.gapSkipped ? ` · ${r.replay.gapSkipped} day(s) left out for gaps in the recording` : ''}
                    {r.replay.refused?.rule ? ' · the rule pair was refused by the deployment\'s own checks' : ''}
                    {r.replay.refused?.baseline ? ' · the baseline pair was refused by the deployment\'s own checks' : ''}.
                </p>
            )}
            {Array.isArray(r.caveats) && r.caveats.length > 0 && (
                <ul className="text-3xs text-warning list-disc pl-4">{r.caveats.map((c) => <li key={c}>{c}</li>)}</ul>
            )}
        </div>
    );
}

function AnatomyResult({ r }) {
    const j = r.judged || {};
    const ins = r.inSample || {};
    const f = r.filter || {};
    const bits = [f.symbol, f.deploymentName, f.mode, f.leg_sl_x ? `stop ${f.leg_sl_x}×` : null].filter(Boolean);
    return (
        <div className="space-y-3" data-testid="anatomy-result">
            <p className="text-xs text-fg-4">
                Leg stops of {bits.join(' · ') || 'every deployment'}: {r.trades ?? 0} trade(s) with a stop, {r.measured ?? 0} measured on the quote tape
                {r.notMeasured ? `, ${r.notMeasured} not measured yet` : ''}.
            </p>
            <StatRow cols={5}>
                <StatTile label="Judged stops" value={j.judged ?? 0} hint={j.minStops ? `${j.minStops} needed for a verdict` : undefined} />
                <StatTile label="Whipsaws" value={j.whipsaws ?? 0} hint="back under the stop within 30 min" />
                <StatTile label="Whipsaws net" value={signed(j.whipsawCost)} tone={j.whipsawCost > 0 ? 'positive' : j.whipsawCost < 0 ? 'negative' : 'neutral'} hint="+ those stops saved money, − they cost it" />
                <StatTile label="Trends" value={j.trends ?? 0} hint="still above the stop after 30 min" />
                <StatTile label="Stops net" value={signed(j.net)} tone={j.net > 0 ? 'positive' : j.net < 0 ? 'negative' : 'neutral'} hint={`trends net ${signed(j.trendSaved)}`} />
            </StatRow>
            {r.byMode && (
                <DataTable dense
                    columns={[
                        { key: 'mode', header: 'Mode' },
                        { key: 'judged', header: 'Judged', align: 'right' },
                        { key: 'whipsaws', header: 'Whipsaws', align: 'right' },
                        { key: 'trends', header: 'Trends', align: 'right' },
                        { key: 'net', header: 'Stops net', align: 'right', render: (x) => <Tone v={x.net} /> },
                    ]}
                    rows={Object.entries(r.byMode).map(([mode, v]) => ({ _key: mode, mode, ...v }))} />
            )}
            <p className="text-2xs text-fg-5">
                On the days it was chosen on: {ins.judged ?? 0} stop(s), {ins.whipsaws ?? 0} whipsaws, {ins.trends ?? 0} trends, net <Tone v={ins.net} />. In-sample — never judged.
                {j.unjudged ? ` ${j.unjudged} stop(s) in the judged window could not be judged (too few prices after the stop).` : ''}
            </p>
        </div>
    );
}

function ArchivedResult({ r }) {
    const cols = archivedColumns(r.rows);
    return (
        <div className="space-y-2" data-testid="archived-result">
            {r.unit && <p className="text-2xs text-fg-5">{r.unit}</p>}
            {cols.length > 0 && (
                <DataTable dense
                    columns={cols.map((c) => ({ key: c.key, header: c.header, align: c.money || c.count ? 'right' : undefined, render: (x) => (c.money ? <Tone v={x[c.key]} /> : x[c.key] ?? '—') }))}
                    rows={r.rows.map((x, i) => ({ ...x, _key: i }))} />
            )}
            {Array.isArray(r.notes) && r.notes.length > 0 && <ul className="text-2xs text-fg-4 list-disc pl-4 space-y-0.5">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        </div>
    );
}

/**
 * "Good mornings that give it back" (backend logic/multileg/reversalStudy.js): the base rates, holding when in
 * profit, what was knowable then, the rules against holding, other entry times, the give-back days it never saw,
 * every day left out and why, and the settings it ran with (default or yours).
 */
export function ReversalResult({ r, params }) {
    const j = r.judged || {};
    const ins = r.inSample || {};
    const P = r.settings || {};
    const w = r.window || {};
    const lots = P.lots ? `${P.lots} lots` : 'the lots';
    const rate = (rows) => rows.map((x, i) => ({ ...x, _key: `${x.window}-${x.u}-${x.kind || ''}-${i}` }));
    const rateCols = [
        { key: 'window', header: 'Window', render: (x) => WINDOW_LABEL[x.window] || x.window },
        { key: 'u', header: 'Index / day kind', render: (x) => (x.kind ? KIND_WORDS[x.kind] || x.kind : x.u) },
        { key: 'days', header: 'Days', align: 'right' },
        { key: 'good', header: `Good mornings (≥ ${P.goodPct ?? 25}%)`, align: 'right' },
        { key: 'gaveBack', header: `Gave back ≥ ${P.givePct ?? 70}%`, align: 'right' },
        { key: 'share', header: 'Share', align: 'right', render: (x) => pct(x.share) },
        { key: 'meanEnd', header: 'Mean day (of the credit)', align: 'right', render: (x) => <span className={pnlTone(x.meanEnd)}>{pct(x.meanEnd, { sign: true, dp: 1 })}</span> },
    ];
    const ruleRows = (r.rules || []).map((x) => ({ ...x, _key: x.name }));
    const settingsRows = reversalSettingsRows(P, params, r.defaults);
    return (
        <div className="space-y-3" data-testid="reversal-result">
            <p className="text-xs text-fg-4">
                The at-the-money straddle sold at <span className="text-fg-2 tabular-nums">{P.entry}</span> and held to <span className="text-fg-2 tabular-nums">{P.end}</span> on
                {' '}{w.days ?? 0} index-days ({(P.indices || []).join(', ')}), {day(w.from)} → {day(w.to)}, on the REAL 1-minute last trades of the contract the engine
                picks that day · {lots}, after charges{w.skipped ? ` · ${w.skipped} index-day(s) left out (listed below with the reason)` : ''}.
            </p>
            <StatRow cols={5}>
                <StatTile label="Judged index-days" value={j.days ?? 0} hint={j.minDays ? `${j.minDays} needed for a verdict` : undefined} />
                <StatTile label={`"${r.pick || 'the rule'}"`} value={signed(j.ruleNet)} tone={j.ruleNet > 0 ? 'positive' : j.ruleNet < 0 ? 'negative' : 'neutral'} hint="the best rule on the chosen days, on days it never saw" />
                <StatTile label="Holding" value={signed(j.baseNet)} tone={j.baseNet > 0 ? 'positive' : j.baseNet < 0 ? 'negative' : 'neutral'} />
                <StatTile label="Rule − holding" value={signed(j.diff)} tone={j.diff > 0 ? 'positive' : j.diff < 0 ? 'negative' : 'neutral'} />
                <StatTile label="Days better / worse" value={`${j.won ?? 0} / ${j.lost ?? 0}`} hint={j.same ? `${j.same} the same` : undefined} />
            </StatRow>
            <p className="text-2xs text-fg-5">
                On the days it was chosen on ({ins.days ?? 0}): the rule {signed(ins.ruleNet)}, holding {signed(ins.baseNet)}, difference <Tone v={ins.diff} />
                {' '}({ins.won ?? 0} better, {ins.lost ?? 0} worse). In-sample — shown for comparison, never judged.
                {' '}Every variant fills at the last trade (candles carry no bid or ask), holding included: the comparison is fair, the absolute ₹ is optimistic by the spread.
            </p>
            <Fold title="Rules against holding" hint={`₹ for ${lots} after charges; the picked rule is marked`} open testId="reversal-rules">
                <DataTable dense maxHeight={360}
                    columns={[
                        { key: 'name', header: 'Rule', render: (x) => (x.name === r.pick ? <span className="text-fg-2">{x.name} <Chip tone="info">picked</Chip></span> : x.name) },
                        { key: 'cd', header: 'Chosen: − holding', align: 'right', render: (x) => <Tone v={x.chosen?.diff} /> },
                        { key: 'cbw', header: 'better / worse', align: 'right', render: (x) => `${x.chosen?.better ?? 0} / ${x.chosen?.worse ?? 0}` },
                        { key: 'jd', header: 'Judged: − holding', align: 'right', render: (x) => <Tone v={x.judged?.diff} /> },
                        { key: 'jbw', header: 'better / worse', align: 'right', render: (x) => `${x.judged?.better ?? 0} / ${x.judged?.worse ?? 0}` },
                        { key: 'je', header: 'of it on expiry days', align: 'right', render: (x) => <Tone v={x.judged?.expiryDiff} /> },
                    ]}
                    rows={ruleRows} empty="No rule was measured." />
            </Fold>
            <Fold title="How often a good morning is given back" hint="by index and by day kind" testId="reversal-rates">
                <DataTable dense maxHeight={360} columns={rateCols} rows={rate(r.baseRates || [])} empty="No day measured." />
            </Fold>
            <Fold title="Holding when in profit" hint="at each check: what the rest of the day added, and how often half was given back">
                <DataTable dense maxHeight={360}
                    columns={[
                        { key: 'check', header: 'Check' },
                        { key: 'window', header: 'Window', render: (x) => WINDOW_LABEL[x.window] || x.window },
                        { key: 'n10', header: 'Days ≥ 10%', align: 'right' },
                        { key: 'rest10', header: 'Rest of the day', align: 'right', render: (x) => <span className={pnlTone(x.rest10)}>{pct(x.rest10, { sign: true, dp: 1 })}</span> },
                        { key: 'gaveHalf10', header: 'Gave half', align: 'right', render: (x) => pct(x.gaveHalf10) },
                        { key: 'n25', header: 'Days ≥ 25%', align: 'right' },
                        { key: 'rest25', header: 'Rest of the day', align: 'right', render: (x) => <span className={pnlTone(x.rest25)}>{pct(x.rest25, { sign: true, dp: 1 })}</span> },
                        { key: 'gaveHalf25', header: 'Gave half', align: 'right', render: (x) => pct(x.gaveHalf25) },
                    ]}
                    rows={(r.holding || []).map((x) => ({ ...x, _key: `${x.check}-${x.window}` }))} empty="No check measured." />
            </Fold>
            <Fold title="What was knowable at the first check in profit" hint={`Spearman IC against the rest of the day; p from ${P.shuffles ?? 1000} shuffles within each index; a feature matters only with a small p AND the same sign on the judged days`} testId="reversal-features">
                <DataTable dense maxHeight={420}
                    columns={[
                        { key: 'label', header: 'Feature' },
                        { key: 'icChosen', header: 'IC chosen', align: 'right', render: (x) => (x.icChosen == null ? '—' : x.icChosen.toFixed(3)) },
                        { key: 'p', header: 'p', align: 'right', render: (x) => (x.p == null ? '—' : <span className={x.p < 0.05 ? 'text-fg-2' : 'text-fg-5'}>{x.p.toFixed(3)}</span>) },
                        { key: 'icJudged', header: 'IC judged', align: 'right', render: (x) => (x.icJudged == null ? '—' : x.icJudged.toFixed(3)) },
                        { key: 'sameSign', header: 'Same sign', render: (x) => (x.sameSign == null ? '—' : x.sameSign ? 'yes' : <span className="text-warning">no</span>) },
                        { key: 'n', header: 'Days (chosen / judged)', align: 'right', render: (x) => `${x.nChosen} / ${x.nJudged}` },
                    ]}
                    rows={(r.features || []).map((x) => ({ ...x, _key: x.key }))} empty="Too few days in profit to rank anything." />
            </Fold>
            <Fold title="Entry times, held to the end" hint="mean ₹ per index-day and the worst 5% day">
                <DataTable dense
                    columns={[
                        { key: 'entry', header: 'Entry' },
                        ...['chosen', 'judged'].flatMap((wn) => [
                            { key: `${wn}e`, header: `${WINDOW_LABEL[wn]}: expiry days`, align: 'right', render: (x) => <Tone v={x[`${wn}_expiry`]?.mean} /> },
                            { key: `${wn}ew`, header: 'worst 5%', align: 'right', render: (x) => <Tone v={x[`${wn}_expiry`]?.worst5} /> },
                            { key: `${wn}o`, header: 'other days', align: 'right', render: (x) => <Tone v={x[`${wn}_other`]?.mean} /> },
                        ]),
                    ]}
                    rows={(r.entryTimes || []).map((x) => ({ ...x, _key: x.entry }))} empty="No entry time measured." />
            </Fold>
            <Fold title="The give-back days it never saw" hint={`good mornings that gave back ≥ ${P.givePct ?? 70}%, largest first`} testId="reversal-days">
                <DataTable dense maxHeight={320}
                    columns={[
                        { key: 'day', header: 'Day', render: (x) => day(x.day) },
                        { key: 'u', header: 'Index' },
                        { key: 'kind', header: 'Day kind', render: (x) => KIND_WORDS[x.kind] || x.kind },
                        { key: 'best', header: 'Best', align: 'right', render: (x) => pct(x.best) },
                        { key: 'end', header: 'End', align: 'right', render: (x) => <span className={pnlTone(x.end)}>{pct(x.end, { sign: true })}</span> },
                        { key: 'hold', header: 'Holding', align: 'right', render: (x) => <Tone v={x.hold} /> },
                        { key: 'rule', header: r.pick ? `"${r.pick}"` : 'The rule', align: 'right', render: (x) => <Tone v={x.rule} /> },
                    ]}
                    rows={(r.reversals || []).map((x) => ({ ...x, _key: `${x.day}-${x.u}` }))} empty="No give-back day on the judged window yet." />
            </Fold>
            <Fold title={`Left out: ${w.skipped ?? 0} index-day(s)`} hint="each with its reason — none is priced by a model" testId="reversal-skipped">
                <DataTable dense maxHeight={260}
                    columns={[
                        { key: 'u', header: 'Index' }, { key: 'why', header: 'Reason' }, { key: 'n', header: 'Days', align: 'right' },
                        { key: 'last', header: 'Last', render: (x) => day(x.last) }, { key: 'example', header: 'Example', render: (x) => <span className="text-fg-5">{x.example}</span> },
                    ]}
                    rows={(r.skipped || []).map((x, i) => ({ ...x, _key: `${x.u}-${i}` }))} empty="Nothing left out." />
                {(r.coverage || []).length > 0 && (
                    <p className="text-3xs text-fg-5">
                        Measured: {r.coverage.map((c) => `${c.u} ${c.days} day(s) ${day(c.first)} → ${day(c.last)}${c.shifted ? ` (${c.shifted} on the nearest stored strike, one step away)` : ''}`).join(' · ')}.
                    </p>
                )}
            </Fold>
            {settingsRows.length > 0 && (
                <div className="flex flex-wrap gap-1 text-3xs" data-testid="reversal-settings">
                    <span className="text-fg-5">Ran with:</span>
                    {settingsRows.map((x) => (
                        <Chip key={x.key} tone={x.yours ? 'info' : 'muted'} title={x.yours ? 'set by this experiment' : 'the server\'s default'}>{x.label} {x.value} · {x.yours ? 'yours' : 'default'}</Chip>
                    ))}
                </div>
            )}
        </div>
    );
}

function ResultBody({ x }) {
    const r = x.result;
    if (!r) return <p className="text-xs text-fg-5">No result yet — the first run fills this in.</p>;
    if (x.kind === 'timing-day') return <TimingResult r={r} />;
    if (x.kind === 'stop-anatomy') return <AnatomyResult r={r} />;
    if (x.kind === 'reversal-patterns') return <ReversalResult r={r} params={x.params} />;
    if (x.kind === 'expiry-days') return <ExpiryDaysResult key={x.lastRunAt || ''} r={r} experimentKey={x.key} />;
    return <ArchivedResult r={r} />;
}

function RunsTable({ runs }) {
    const summaryText = (s) => {
        if (!s) return '—';
        if (s.way) return `${s.days} index-day(s), ${s.structure}: ${signed(s.ruleNet)} vs today's settings every day ${signed(s.baseNet)} (${signed(s.diff)}; ${s.won ?? 0} better, ${s.lost ?? 0} worse)`;
        if (s.rule) return `${s.days} index-day(s): "${s.rule}" ${signed(s.ruleNet)} vs holding ${signed(s.baseNet)} (${signed(s.diff)}; ${s.won ?? 0} better, ${s.lost ?? 0} worse)`;
        if (s.days != null) return `${s.days} day(s): rule ${signed(s.ruleNet)} vs ${signed(s.baseNet)} (${signed(s.diff)}; ${s.won ?? 0} better, ${s.lost ?? 0} worse)`;
        if (s.stops != null) return `${s.stops} stop(s): ${s.whipsaws ?? 0} whipsaws, ${s.trends ?? 0} trends, net ${signed(s.net)}`;
        return '—';
    };
    return (
        <DataTable dense maxHeight={260}
            columns={[
                { key: 'at', header: 'Run', render: (x) => istDateTime(x.at) },
                { key: 'trigger', header: 'By', render: (x) => (x.trigger === 'schedule' ? 'weekly' : x.trigger || '—') },
                { key: 'verdict', header: 'Verdict', render: (x) => <VerdictBadge verdict={x.verdict} /> },
                { key: 'judged', header: 'Judged on', render: (x) => (x.judgedOn?.from ? `${day(x.judgedOn.from)} → ${day(x.judgedOn.to)}` : '—') },
                { key: 'summary', header: 'Result', render: (x) => <span className="text-fg-4">{summaryText(x.summary)}</span> },
                { key: 'why', header: 'Why', render: (x) => <span className="text-fg-5">{x.why || '—'}</span> },
            ]}
            rows={runs.map((x, i) => ({ ...x, _key: `${x.at}-${i}` }))}
            empty="Not run yet." />
    );
}

// ── one experiment ──────────────────────────────────────────────────────────────────────────────────

function ExperimentCard({ x, live, otherRunning, busy, onRun, onPatch, onDelete }) {
    const [allRuns, setAllRuns] = useState(null);
    const [runsErr, setRunsErr] = useState(null);
    const archived = x.kind === 'archived' || x.status === 'archived';
    const loadAllRuns = () => axios.get(`${API_URL}/research/experiments/${encodeURIComponent(x.key)}`, { timeout: 20000 })
        .then((r) => { setAllRuns(r.data?.runs || []); setRunsErr(null); })
        .catch((e) => setRunsErr(errText(e)));
    const runs = allRuns || x.runs || [];
    const progress = live?.progress;
    const summary = `${verdictText(x.verdict)}${x.verdictWhy ? ` — ${x.verdictWhy}` : ''}`;
    return (
        <Card title={x.title} storageKey={`research-exp-${x.key}`} defaultOpen={!archived} summary={summary}
            titleAfter={<span className="ml-2 align-middle"><VerdictBadge verdict={x.verdict} /></span>}
            right={(
                <span className="inline-flex flex-wrap items-center gap-1">
                    <Chip tone="neutral">{KIND_LABEL[x.kind] || x.kind}</Chip>
                    {x.source === 'auto' && <Chip tone="info" title={x.origin ? `Auto-optimize ${x.origin.jobId}, champion #${x.origin.rank}` : undefined}>from Auto</Chip>}
                    {!archived && <Chip tone={x.status === 'active' ? 'good' : 'muted'}>{x.status}</Chip>}
                    {!archived && <Chip tone="muted">{x.schedule === 'weekly' ? 'weekly' : 'run by hand'}</Chip>}
                </span>
            )}>
            <div className="space-y-3 text-xs" data-testid={`experiment-${x.key}`}>
                {x.question && <p className="text-fg-3">{x.question}</p>}
                {x.rule && <p className="text-fg-2"><span className="text-fg-5">Rule: </span>{x.rule}</p>}
                <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1 text-2xs">
                    <div><dt className="text-fg-5">Chosen on</dt><dd className="text-fg-3">{x.chosenOn?.from || x.chosenOn?.to ? `${day(x.chosenOn.from)} → ${day(x.chosenOn.to)}` : '—'}</dd></div>
                    <div><dt className="text-fg-5">Judged on</dt><dd className="text-fg-3">{x.judgedOn?.from ? `${day(x.judgedOn.from)} → ${x.judgedOn.to ? day(x.judgedOn.to) : 'every new day'}` : '—'}</dd></div>
                    <div><dt className="text-fg-5">Last run</dt><dd className="text-fg-3">{x.lastRunAt ? istDateTime(x.lastRunAt) : 'never'}{x.runCount ? ` · ${x.runCount} run(s)` : ''}</dd></div>
                    <div><dt className="text-fg-5">Next run</dt><dd className="text-fg-3">{archived ? 'not re-run' : x.nextRunAt ? istDateTime(x.nextRunAt) : x.schedule === 'weekly' ? (x.status === 'active' ? 'due' : 'paused') : 'by hand'}</dd></div>
                </dl>
                {(x.chosenOn?.note || x.judgedOn?.note) && (
                    <p className="text-2xs text-fg-5">{[x.chosenOn?.note, x.judgedOn?.note].filter(Boolean).join(' · ')}</p>
                )}
                <p className="text-2xs"><span className="text-fg-5">Verdict: </span><VerdictBadge verdict={x.verdict} /> <span className="text-fg-3">{x.verdictWhy || ''}</span></p>
                {live && (
                    <div className="text-2xs text-info" data-testid="experiment-progress">
                        <Spinner size="xs" label={`Running — ${progress?.phase || 'starting'}${progress?.total ? ` ${progress.done || 0}/${progress.total}` : ''}`} />
                    </div>
                )}
                <ResultBody x={x} />
                {!archived && (
                    <div className="space-y-1">
                        <div className="flex items-center gap-2">
                            <h3 className="text-2xs uppercase tracking-wide text-fg-5">Runs</h3>
                            {x.runCount > runs.length && <button type="button" className="text-3xs text-primary-ink hover:underline" onClick={loadAllRuns}>show all {x.runCount}</button>}
                            {runsErr && <span className="text-3xs text-danger">{runsErr}</span>}
                        </div>
                        <RunsTable runs={runs} />
                    </div>
                )}
                {x.notes && <p className="text-2xs text-fg-4 whitespace-pre-line">{x.notes}</p>}
                {x.sourceNote && <p className="text-3xs text-fg-5">{x.sourceNote}</p>}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                    {!archived && (
                        <button type="button" className={btnPrimary} disabled={busy || !!live || otherRunning} onClick={() => onRun(x.key)}
                            title={otherRunning ? 'One experiment runs at a time' : 'Replay it now on every recorded day (no deployment is changed)'}>
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />{live ? 'Running…' : 'Run now'}
                        </button>
                    )}
                    {!archived && (x.status === 'active'
                        ? <button type="button" className={btn} disabled={busy} onClick={() => onPatch(x.key, { status: 'paused' })}><Pause className="w-3.5 h-3.5" aria-hidden="true" />Pause weekly runs</button>
                        : <button type="button" className={btn} disabled={busy} onClick={() => onPatch(x.key, { status: 'active' })}><Play className="w-3.5 h-3.5" aria-hidden="true" />Resume</button>)}
                    {!archived && (
                        <button type="button" className={btn} disabled={busy} onClick={() => onPatch(x.key, { schedule: x.schedule === 'weekly' ? 'manual' : 'weekly' })}>
                            {x.schedule === 'weekly' ? 'Run only by hand' : 'Run weekly'}
                        </button>
                    )}
                    {!archived && (
                        <button type="button" className={btn} disabled={busy || !!live} onClick={() => onPatch(x.key, { status: 'archived', schedule: 'manual' })}
                            title="Keep it as it is now; it is not re-run"><Archive className="w-3.5 h-3.5" aria-hidden="true" />Archive</button>
                    )}
                    {!x.seeded && (
                        <button type="button" className={`${btn} hover:text-danger`} disabled={busy || !!live} onClick={() => onDelete(x)}>
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />Delete
                        </button>
                    )}
                </div>
            </div>
        </Card>
    );
}

// ── a new experiment ────────────────────────────────────────────────────────────────────────────────

/** A labelled field. Defined here, not inside the form: a component made during render remounts its input on
 *  every keystroke (the caret would leave the field). */
function L({ label, children, wide }) {
    return <label className={`text-3xs text-fg-5 flex flex-col gap-0.5 ${wide ? 'sm:col-span-2' : ''}`}>{label}{children}</label>;
}

const EMPTY_DRAFT = {
    kind: 'timing-day', title: '', key: '', keyTouched: false, question: '', rule: '', notes: '',
    chosenFrom: '', chosenTo: '', schedule: 'weekly',
    deploymentId: '', view: 'expiry', ruleEntry: '10:30', ruleExit: '15:10', baseEntry: '09:20', baseExit: '15:10', replayFrom: '2026-09-15',
    symbol: 'NSE:NIFTY50-INDEX', legSlX: '1.5', mode: '',
    revIndices: ['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'SENSEX'], revFrom: '2023-01-01', revEntry: '09:20', revEnd: '15:10', revLots: '2', revGood: '25', revGive: '70',
};

function NewExperiment({ deployments, forms, onCreated }) {
    const [d, setD] = useState(EMPTY_DRAFT);
    const [err, setErr] = useState(null);
    const [saving, setSaving] = useState(false);
    const set = (patch) => setD((cur) => {
        const next = { ...cur, ...patch };
        if (patch.title !== undefined && !cur.keyTouched) next.key = slugOf(patch.title);
        return next;
    });
    // the day-by-day study's fields start from the server's defaults (forms), each editable
    const daysForm = forms?.['expiry-days'] || null;
    const dd = d.kind === 'expiry-days' ? { ...d, days: d.days || draftOf(daysForm?.defaults) } : d;
    const problems = experimentDraftErrors(dd);
    const symbols = useMemo(() => [...new Set(['NSE:NIFTY50-INDEX', 'BSE:SENSEX-INDEX', ...deployments.map((x) => x.symbol).filter((s) => s && !String(s).startsWith('DELTA:'))])], [deployments]);
    const save = () => {
        if (problems.length) { setErr(problems.join('; ')); return; }
        setSaving(true); setErr(null);
        const dep = deployments.find((x) => String(x._id) === String(d.deploymentId));
        axios.post(`${API_URL}/research/experiments`, draftToBody(dd, dep, daysForm), { timeout: 20000 })
            .then(() => { setD(EMPTY_DRAFT); onCreated(); })
            .catch((e) => setErr(errText(e)))
            .finally(() => setSaving(false));
    };
    return (
        <Panel title="New experiment" icon={Plus} storageKey="research-new" defaultOpen={false}
            summary="A rule, the days it was chosen on, and what it is compared with">
            <div className="space-y-3 text-xs" data-testid="research-new">
                <p className="text-2xs text-fg-5">
                    Write down the rule BEFORE it is judged: the days you chose it on are its in-sample; it is judged only on the days after them.
                    An experiment never changes a deployment.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    <L label="Kind">
                        <select className={field} value={d.kind} onChange={(e) => set({ kind: e.target.value })}>
                            <option value="timing-day">Entry / exit time on a day type</option>
                            <option value="stop-anatomy">Leg stops: whipsaw or trend</option>
                            <option value="reversal-patterns">Good mornings given back: book, trail or hold</option>
                            {daysForm && <option value="expiry-days">Each day before expiry on its own</option>}
                        </select>
                    </L>
                    <L label="Title" wide><input className={field} value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. SENSEX straddle enters at 10:30 on expiry days" /></L>
                    <L label="Key (letters, digits, dashes)"><input className={field} value={d.key} onChange={(e) => set({ key: e.target.value, keyTouched: true })} /></L>
                    <L label="Question" wide><input className={field} value={d.question} onChange={(e) => set({ question: e.target.value })} /></L>
                    <L label="The rule, in words" wide><input className={field} value={d.rule} onChange={(e) => set({ rule: e.target.value })} /></L>
                    <L label="Chosen on: from"><input type="date" className={field} value={d.chosenFrom} max={d.chosenTo || undefined} onChange={(e) => set({ chosenFrom: e.target.value })} /></L>
                    <L label="Chosen on: to (judged after this)"><input type="date" className={field} value={d.chosenTo} min={d.chosenFrom || undefined} onChange={(e) => set({ chosenTo: e.target.value })} /></L>
                    <L label="Schedule">
                        <select className={field} value={d.schedule} onChange={(e) => set({ schedule: e.target.value })}>
                            <option value="weekly">Weekly (Saturday 09:00)</option>
                            <option value="manual">Only by hand</option>
                        </select>
                    </L>
                </div>
                {d.kind === 'expiry-days' && dd.days ? (
                    <ExpiryDaysForm value={dd.days} onChange={(patch) => set({ days: { ...dd.days, ...patch } })} form={daysForm} L={L} field={field} />
                ) : d.kind === 'timing-day' ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                        <L label="Deployment" wide>
                            <select className={field} value={d.deploymentId} onChange={(e) => set({ deploymentId: e.target.value })}>
                                <option value="">—</option>
                                {deployments.map((x) => <option key={x._id} value={x._id}>{x.name}{x.trade_mode ? ` (${x.trade_mode})` : ''}</option>)}
                            </select>
                        </L>
                        <L label="Judged on">
                            <select className={field} value={d.view} onChange={(e) => set({ view: e.target.value })}>
                                <option value="expiry">Expiry days</option>
                                <option value="preExpiry">Days before expiry</option>
                                <option value="other">Not expiry days</option>
                                <option value="all">Every day</option>
                            </select>
                        </L>
                        <L label="Rule entry"><input type="time" className={field} value={d.ruleEntry} onChange={(e) => set({ ruleEntry: e.target.value })} /></L>
                        <L label="Rule exit"><input type="time" className={field} value={d.ruleExit} onChange={(e) => set({ ruleExit: e.target.value })} /></L>
                        <L label="Baseline entry"><input type="time" className={field} value={d.baseEntry} onChange={(e) => set({ baseEntry: e.target.value })} /></L>
                        <L label="Baseline exit"><input type="time" className={field} value={d.baseExit} onChange={(e) => set({ baseExit: e.target.value })} /></L>
                        <L label="Replay from"><input type="date" className={field} value={d.replayFrom} onChange={(e) => set({ replayFrom: e.target.value })} /></L>
                    </div>
                ) : d.kind === 'reversal-patterns' ? (
                    <div className="space-y-2" data-testid="research-new-reversal">
                        <div className="flex flex-wrap items-center gap-3 text-2xs" role="group" aria-label="Indices">
                            <span className="text-fg-5">Indices</span>
                            {REVERSAL_INDICES.map((u) => (
                                <label key={u} className="inline-flex items-center gap-1 text-fg-3">
                                    <input type="checkbox" checked={d.revIndices.includes(u)}
                                        onChange={(e) => set({ revIndices: e.target.checked ? [...d.revIndices, u] : d.revIndices.filter((x) => x !== u) })} />{u}
                                </label>
                            ))}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                            <L label="Study from"><input type="date" className={field} value={d.revFrom} onChange={(e) => set({ revFrom: e.target.value })} /></L>
                            <L label="Entry"><input type="time" className={field} value={d.revEntry} onChange={(e) => set({ revEntry: e.target.value })} /></L>
                            <L label="End"><input type="time" className={field} value={d.revEnd} onChange={(e) => set({ revEnd: e.target.value })} /></L>
                            <L label="Lots (book half = half)"><input inputMode="numeric" className={field} value={d.revLots} onChange={(e) => set({ revLots: e.target.value })} /></L>
                            <L label="Good morning ≥ % of credit"><input inputMode="decimal" className={field} value={d.revGood} onChange={(e) => set({ revGood: e.target.value })} /></L>
                            <L label="Gave back ≥ % of the best"><input inputMode="decimal" className={field} value={d.revGive} onChange={(e) => set({ revGive: e.target.value })} /></L>
                        </div>
                        <p className="text-3xs text-fg-5">
                            The rules (book half at 10/20/30%, trailing locks, close at 12:00–14:30), the checks and the feature list are the server's defaults; the result lists every setting it ran with.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <L label="Index">
                            <select className={field} value={d.symbol} onChange={(e) => set({ symbol: e.target.value })}>
                                {symbols.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                        </L>
                        <L label="Leg stop (× entry premium)"><input inputMode="decimal" className={field} value={d.legSlX} onChange={(e) => set({ legSlX: e.target.value })} /></L>
                        <L label="Mode">
                            <select className={field} value={d.mode} onChange={(e) => set({ mode: e.target.value })}>
                                <option value="">PAPER and LIVE</option>
                                <option value="PAPER">PAPER</option>
                                <option value="LIVE">LIVE</option>
                            </select>
                        </L>
                    </div>
                )}
                <L label="Notes" wide><textarea className={`${field} h-14 py-1`} value={d.notes} onChange={(e) => set({ notes: e.target.value })} /></L>
                <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={btnPrimary} disabled={saving} onClick={save}><Plus className="w-3.5 h-3.5" aria-hidden="true" />Save experiment</button>
                    {problems.length > 0 && !err && <span className="text-2xs text-fg-5">Still needed: {problems.join('; ')}</span>}
                    {err && <span className="text-2xs text-danger" role="alert">{err}</span>}
                </div>
            </div>
        </Panel>
    );
}

// ── the tab ─────────────────────────────────────────────────────────────────────────────────────────

export default function ResearchTab() {
    const [state, setState] = useState({ data: null, err: null });
    const [nonce, setNonce] = useState(0);
    const [busyKey, setBusyKey] = useState(null);
    const [msg, setMsg] = useState(null);
    const [deployments, setDeployments] = useState([]);
    const reload = useCallback(() => setNonce((n) => n + 1), []);

    useEffect(() => {
        let alive = true;
        axios.get(`${API_URL}/research/experiments`, { timeout: 30000 })
            .then((r) => { if (alive) setState({ data: r.data, err: null }); })
            .catch((e) => { if (alive) setState((s) => ({ data: s.data, err: errText(e) })); });
        return () => { alive = false; };
    }, [nonce]);
    useEffect(() => {
        axios.get(`${API_URL}/multileg/deployments`, { params: { lite: 1 }, timeout: 20000 })
            .then((r) => setDeployments(Array.isArray(r.data?.deployments) ? r.data.deployments : []))
            .catch(() => {});
    }, []);

    const data = state.data;
    const running = data?.status?.running || null;
    const anyRunning = !!running || (data?.experiments || []).some((x) => x.running);
    useEffect(() => {   // poll while something runs
        if (!anyRunning) return undefined;
        const t = setTimeout(reload, 5000);
        return () => clearTimeout(t);
    }, [anyRunning, data, reload]);

    const act = (key, p) => {
        setBusyKey(key); setMsg(null);
        return p.then((r) => { if (r?.data?.ignored) setMsg({ tone: 'warning', text: `Not changed: ${r.data.ignored.join(', ')} — ${r.data.why}` }); })
            .catch((e) => setMsg({ tone: 'danger', text: `${key}: ${errText(e)}` }))
            .finally(() => { setBusyKey(null); reload(); });
    };
    const onRun = (key) => act(key, axios.post(`${API_URL}/research/experiments/${encodeURIComponent(key)}/run`, {}, { timeout: 30000 }));
    const onPatch = (key, body) => act(key, axios.patch(`${API_URL}/research/experiments/${encodeURIComponent(key)}`, body, { timeout: 20000 }));
    const onDelete = (x) => {
        if (!window.confirm(`Delete the experiment "${x.title}" and its ${x.runCount || 0} run(s)?`)) return;
        act(x.key, axios.delete(`${API_URL}/research/experiments/${encodeURIComponent(x.key)}`, { timeout: 20000 }));
    };

    const groups = useMemo(() => groupExperiments(data?.experiments || []), [data]);
    const guard = data?.guard;
    const lastSkip = data?.status?.lastSkip;

    return (
        <div className="space-y-4" data-testid="research-tab">
            <Panel title="Research" icon={Microscope} collapsible={false}
                right={<button type="button" className={btn} onClick={reload}><RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />Refresh</button>}>
                <div className="space-y-2 text-xs">
                    <p className="text-fg-3">
                        Every idea tested on the platform, kept with its rule, the days it was chosen on, the days it is judged on, its result and its verdict.
                        A verdict never changes a deployment — applying a rule that holds is your decision.
                    </p>
                    {data?.rules && <ul className="text-2xs text-fg-5 list-disc pl-4 space-y-0.5">{Object.values(data.rules).map((r) => <li key={r}>{r}</li>)}</ul>}
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-2xs">
                        {guard && <span className={guard.ok ? 'text-fg-4' : 'text-warning'}>{guard.ok ? 'Weekly runs may start now.' : `Weekly runs wait: ${guard.why || 'the research guard said no'}.`}</span>}
                        {running && <span className="text-info">Running: {running.key} — {running.progress?.phase || 'starting'}{running.progress?.total ? ` ${running.progress.done || 0}/${running.progress.total}` : ''}</span>}
                        {!running && lastSkip && <span className="text-fg-5">Last weekly check waited: {lastSkip}</span>}
                    </div>
                    {msg && <p className={`text-2xs ${msg.tone === 'danger' ? 'text-danger' : 'text-warning'}`} role="status">{msg.text}</p>}
                    {state.err && <p className="text-2xs text-danger" role="alert">Could not load the experiments: {state.err}</p>}
                </div>
            </Panel>
            {!data && !state.err && <Spinner label="Loading the experiments…" />}
            {data && !(data.experiments || []).length && (
                <EmptyState icon={Microscope} title="No experiment yet">The seeded experiments are added when the server starts; a new one is written below.</EmptyState>
            )}
            {groups.map((g) => (
                <section key={g.id} className="space-y-2" aria-label={g.label}>
                    <h2 className="text-2xs uppercase tracking-wide text-fg-5">{g.label} · {g.items.length}</h2>
                    {g.items.map((x) => (
                        <ExperimentCard key={x.key} x={x} live={running && running.key === x.key ? running : null}
                            otherRunning={!!running && running.key !== x.key} busy={busyKey === x.key}
                            onRun={onRun} onPatch={onPatch} onDelete={onDelete} />
                    ))}
                </section>
            ))}
            <NewExperiment deployments={deployments} forms={data?.forms} onCreated={reload} />
        </div>
    );
}
