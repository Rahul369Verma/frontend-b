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
import { inr, istDayLabel, istDateTime, pnlTone } from '../viz/tokens';
import { VERDICT_LEVEL, verdictText, slugOf, archivedColumns, groupExperiments, experimentDraftErrors, draftToBody } from './researchModel.js';

const signed = (v) => (v == null ? '—' : inr(v, { dp: 0, sign: true }));
const day = (d) => (d ? istDayLabel(d) : '—');
const errText = (e) => e?.response?.data?.error || e?.response?.data?.why || e?.message || 'request failed';
const btn = 'h-7 px-2 inline-flex items-center gap-1 rounded border border-line bg-slate-800 text-xs text-fg-3 hover:text-fg disabled:opacity-50 disabled:cursor-not-allowed';
const btnPrimary = 'h-7 px-2 inline-flex items-center gap-1 rounded border border-primary/50 bg-primary/15 text-xs text-primary-ink disabled:opacity-50 disabled:cursor-not-allowed';
const field = 'h-7 bg-slate-800 border border-line rounded px-1 text-xs text-fg-2';
const Tone = ({ v }) => <span className={pnlTone(v)}>{signed(v)}</span>;
const KIND_LABEL = { 'timing-day': 'entry / exit time', 'stop-anatomy': 'leg stops', archived: 'finished study' };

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
                <StatTile label="They cost" value={signed(j.whipsawCost)} tone={j.whipsawCost < 0 ? 'negative' : 'neutral'} />
                <StatTile label="Trends" value={j.trends ?? 0} hint="still above the stop after 30 min" />
                <StatTile label="Stops net" value={signed(j.net)} tone={j.net > 0 ? 'positive' : j.net < 0 ? 'negative' : 'neutral'} hint={`trends saved ${signed(j.trendSaved)}`} />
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

function ResultBody({ x }) {
    const r = x.result;
    if (!r) return <p className="text-xs text-fg-5">No result yet — the first run fills this in.</p>;
    if (x.kind === 'timing-day') return <TimingResult r={r} />;
    if (x.kind === 'stop-anatomy') return <AnatomyResult r={r} />;
    return <ArchivedResult r={r} />;
}

function RunsTable({ runs }) {
    const summaryText = (s) => {
        if (!s) return '—';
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
};

function NewExperiment({ deployments, onCreated }) {
    const [d, setD] = useState(EMPTY_DRAFT);
    const [err, setErr] = useState(null);
    const [saving, setSaving] = useState(false);
    const set = (patch) => setD((cur) => {
        const next = { ...cur, ...patch };
        if (patch.title !== undefined && !cur.keyTouched) next.key = slugOf(patch.title);
        return next;
    });
    const problems = experimentDraftErrors(d);
    const symbols = useMemo(() => [...new Set(['NSE:NIFTY50-INDEX', 'BSE:SENSEX-INDEX', ...deployments.map((x) => x.symbol).filter((s) => s && !String(s).startsWith('DELTA:'))])], [deployments]);
    const save = () => {
        if (problems.length) { setErr(problems.join('; ')); return; }
        setSaving(true); setErr(null);
        const dep = deployments.find((x) => String(x._id) === String(d.deploymentId));
        axios.post(`${API_URL}/research/experiments`, draftToBody(d, dep), { timeout: 20000 })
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
                {d.kind === 'timing-day' ? (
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
            <NewExperiment deployments={deployments} onCreated={reload} />
        </div>
    );
}
