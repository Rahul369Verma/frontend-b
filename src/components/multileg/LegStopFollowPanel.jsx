/**
 * LegStopFollowPanel — "a short leg is losing: buy that option" on PAPER (14-Dec-2026).
 *
 * When any deployment's short leg reaches 1.2× / 1.3× / 1.4× what it was sold for, or its
 * leg stop fires, the engine opens a 1-lot PAPER buy of that same option and follows it to
 * 15:10, saving its price path. No order is ever placed. Each follow is booked at the
 * quick +15% target (else 15:10); every other exit is recorded on it too, and the grid
 * re-runs any target / stop / time exit on the saved paths — on the new trades here, and
 * on the recorded data in the study below (backend logic/multileg/legStopFollow.js).
 */
import React, { useCallback, useRef, useState } from 'react';
import axios from 'axios';
import { Footprints, Play, RefreshCw } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Card, Chip, Spinner, Placeholder, StatusBadge, DataTable } from '../viz/primitives';
import { inr, istDateTime, pnlTone, premium } from '../viz/tokens.js';
import { usePolling } from '../../hooks/usePolling.js';
import useCollapse from '../../hooks/useCollapse.js';
import useRemWidth from '../../hooks/useRemWidth.js';
import { toast } from '../toastStore.js';
import { shortOption, gridLabel, statText, triggerLabel, triggerShort, followState, alsoText } from './legStopFollowFormat.js';

const EXIT_ORDER = ['tp15', 'm15', 'm30', 'm60', 'eod', 'tp30sl20', 'tp50sl25'];

function Net({ v }) {
    return <span className={pnlTone(v)}>{inr(v, { sign: true })}</span>;
}

function FollowCards({ rows, rule }) {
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
                    <p className="text-fg-4">from {f.source?.name || '—'} {alsoText(f)} · bought {premium(f.entryPx)} ({f.entrySource})</p>
                    <p className="text-fg-3">booked {f.exitWhy || '—'}: <Net v={f.netPnl} /> · 60 min <Net v={f.exits?.m60?.net} /> · 15:10 <Net v={f.exits?.eod?.net} /> · {followState(f)}</p>
                </div>
            ))}
        </div>
    );
}

function ExitTable({ rows, exits, cell }) {
    return (
        <DataTable dense rows={rows}
            columns={[
                { key: 'label', header: '', render: (r) => <span className="text-fg-2 whitespace-normal">{r.label}</span> },
                ...exits.map((k) => ({ key: k, header: k === 'tp15' ? `${k} (booked)` : k, align: 'right', render: (r) => <span className="whitespace-nowrap">{cell(r, k)}</span> })),
            ]} />
    );
}

function StudyView({ study, rule, exits }) {
    const rep = study?.report;
    if (!rep) return <p className="text-2xs text-fg-5">No study yet — run it on the recorded data (a few minutes).</p>;
    const trig = (rule?.triggers || []).map((t) => t.key).filter((k) => rep.triggers?.[k]);
    return (
        <div className="space-y-3" data-testid="follow-study">
            <p className="text-3xs text-fg-5">
                Ran {istDateTime(study.ranAt)} on trades {rep.from} → {rep.to}: {rep.trades} trades, {rep.legs} short legs, {rep.follows} follows over {rep.days} days.
                Halves A {rep.halves?.A} · B {rep.halves?.B}. Each cell: average ₹ per lot after charges · share that won · trades.
            </p>
            <ExitTable exits={exits}
                rows={trig.map((k) => ({ _key: k, label: `${triggerShort(k)} (${rep.triggers[k].n})`, k }))}
                cell={(r, e) => {
                    const c = rep.triggers[r.k].named?.[e];
                    if (!c) return '—';
                    return (
                        <span title={`A ${statText(c.A)} · B ${statText(c.B)} · no-trigger control ${inr(c.control, { sign: true })}`}>
                            <Net v={c.all?.avg} /> <span className="text-fg-5">{c.all?.n ? `${Math.round(c.all.win * 100)}%` : ''}</span>
                            <span className="block text-3xs text-fg-5">A <Net v={c.A?.avg} /> · B <Net v={c.B?.avg} /> · ctl <Net v={c.control} /></span>
                        </span>
                    );
                }} />
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {trig.map((k) => {
                    const t = rep.triggers[k];
                    return (
                        <div key={k} className="rounded-lg border border-line/60 p-2 space-y-1" data-testid={`study-${k}`}>
                            <div className="text-xs font-semibold text-fg-2">{triggerLabel(rule, k)} — best exits (ranked by the worse half)</div>
                            {(t.best || []).slice(0, 6).map((g) => (
                                <p key={g.key} className="text-2xs text-fg-3">
                                    {gridLabel(g.key)}: <Net v={g.all?.avg} /> · {Math.round((g.all?.win || 0) * 100)}% win
                                    <span className="text-fg-5"> (A <Net v={g.A?.avg} /> · B <Net v={g.B?.avg} /> · control <Net v={g.control} />)</span>
                                </p>
                            ))}
                            <p className="text-3xs text-fg-5">
                                By entry time (booked exit): {Object.entries(t.byTime || {}).map(([b, v]) => `${b} ${statText(v.booked)}`).join(' · ')}
                            </p>
                            <p className="text-3xs text-fg-5">Expiry day: {statText(t.expiryDay)} · after 13:30: {statText(t.late)}</p>
                        </div>
                    );
                })}
            </div>
            {rep.skipped && Object.keys(rep.skipped).length > 0 && (
                <p className="text-3xs text-fg-5">Not followed: {Object.entries(rep.skipped).map(([why, n]) => `${n} ${why}`).join(' · ')}</p>
            )}
            <p className="text-3xs text-fg-5">{rep.method}</p>
        </div>
    );
}

export function LegStopFollowView({ data, onStudy, busy, narrow }) {
    if (!data) return null;
    const rule = data.rule || {};
    const exits = EXIT_ORDER.filter((k) => rule.exits?.[k]);
    const follows = (data.follows || []).map((f) => ({ ...f, _key: `${f.day}|${f.symbol}|${f.trigger}` }));
    const sum = data.summary || {};
    const job = data.studyJob || {};
    const trig = (rule.triggers || []).map((t) => t.key);
    return (
        <div className="space-y-3">
            <p className="text-2xs text-fg-4 max-w-3xl">
                When a deployment's short leg reaches 1.2×, 1.3× or 1.4× what it was sold for, or its leg stop fires, the engine buys
                that same option on <b>PAPER</b> (1 lot, at the ask) and follows it to 15:10. <b>No order is ever placed.</b> Each follow is
                booked at <b>{rule.exits?.[rule.bookedExit] || rule.bookedExit}</b>; every other exit is recorded on it too, and its price
                path is saved so any target, stop or time exit can be re-run on it.
            </p>
            {!data.enabled && <StatusBadge level="warning">Off on this server (MULTILEG_LEG_STOP_FOLLOW=off): no new follows.</StatusBadge>}
            {data.enabled && !data.engineRunning && <StatusBadge level="info">The multileg engine does not run on this server: follows are opened where it runs (production).</StatusBadge>}

            <div className="space-y-1">
                <div className="text-xs font-semibold text-fg-2">Follows since {data.since} ({follows.length}{sum.tracking ? `, ${sum.tracking} tracking now` : ''})</div>
                {narrow ? <FollowCards rows={follows} rule={rule} /> : (
                    <DataTable dense maxHeight={420} rows={follows} empty="No follows yet — they start with the next short leg that loses on any deployment"
                        columns={[
                            { key: 'at', header: 'When', render: (f) => <span className="whitespace-nowrap">{f.day} {f.entryHm}</span> },
                            { key: 'trigger', header: 'Trigger', render: (f) => <Chip tone="info" title={triggerLabel(rule, f.trigger)}>{triggerShort(f.trigger)}</Chip> },
                            { key: 'symbol', header: 'Option (PAPER buy)', render: (f) => <span title={`${f.symbol} · expiry ${f.expiry || '—'}`}>{shortOption(f.symbol)}{f.tags?.expiryDay ? <Chip tone="warning" className="ml-1">expiry day</Chip> : null}{f.tags?.late ? <Chip tone="muted" className="ml-1">after 13:30</Chip> : null}</span> },
                            { key: 'src', header: 'From', render: (f) => <span className="whitespace-normal" title={(f.alsoTriggeredBy || []).map((x) => x.name).join(', ')}>{f.source?.name || '—'} <span className="text-fg-5">{alsoText(f)}</span></span> },
                            { key: 'entry', header: 'Bought', align: 'right', render: (f) => <span title={f.entrySource}>{premium(f.entryPx)}</span> },
                            { key: 'booked', header: 'Booked', align: 'right', render: (f) => <span title={f.exitWhy || ''}><Net v={f.netPnl} /></span> },
                            { key: 'm60', header: '60 min', align: 'right', render: (f) => <Net v={f.exits?.m60?.net} /> },
                            { key: 'eod', header: '15:10', align: 'right', render: (f) => <Net v={f.exits?.eod?.net} /> },
                            { key: 'state', header: 'State', render: (f) => <span className="text-fg-4 whitespace-nowrap">{followState(f)}</span> },
                        ]} />
                )}
                {data.skipped?.total > 0 && (
                    <p className="text-3xs text-fg-5" data-testid="follow-skipped">
                        Not followed: {Object.entries(data.skipped.reasons || {}).map(([why, n]) => `${n} ${why}`).join(' · ')}
                    </p>
                )}
            </div>

            <div className="space-y-1" data-testid="follow-results">
                <div className="text-xs font-semibold text-fg-2">Results on the new trades (closed days only: {sum.closedDays ?? 0})</div>
                <ExitTable exits={exits}
                    rows={trig.map((k) => ({ _key: k, label: triggerShort(k), k }))}
                    cell={(r, e) => statText(sum.byTrigger?.[r.k]?.[e])} />
                {trig.some((k) => (data.grid?.[k] || []).some((g) => g.n)) && (
                    <p className="text-3xs text-fg-5">
                        Best re-run exits so far: {trig.map((k) => {
                            const g = (data.grid?.[k] || [])[0];
                            return g && g.n ? `${triggerShort(k)} ${gridLabel(g.key)} ${statText(g)}` : null;
                        }).filter(Boolean).join(' · ')}
                    </p>
                )}
            </div>

            <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-fg-2">The same rule on recorded data (study)</span>
                    <button type="button" onClick={onStudy} disabled={job.running || busy}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line-2 text-2xs text-fg-3 hover:text-fg disabled:opacity-50"
                        title="Every short leg of every recorded multileg trade, priced on the option-chain archive, with the no-trigger control (a few minutes)">
                        {job.running ? <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
                        {job.running ? `Running… ${job.progress?.done ?? 0}/${job.progress?.total ?? '?'} ${job.progress?.stage || ''}` : 'Run study'}
                    </button>
                </div>
                {job.error && <StatusBadge level="critical">Last study failed: {job.error}</StatusBadge>}
                <StudyView study={data.study} rule={rule} exits={exits} />
            </div>
        </div>
    );
}

export default function LegStopFollowPanel() {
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
        ? [data.enabled ? 'On · PAPER' : 'Off', `${(data.follows || []).length} follows since ${data.since}`, sum?.tracking ? `${sum.tracking} tracking` : null,
            data.study ? `study ${String(data.study.ranAt).slice(0, 10)}` : 'no study yet'].filter(Boolean).join(' · ')
        : null;
    const onStudy = async () => {
        setBusy(true);
        try { await axios.post(`${API_URL}/multileg/follows/study`, {}); toast.info('Leg-stop follow study started — a few minutes'); await load(); }
        catch (e) { toast.error(e?.response?.data?.error || e.message); }
        finally { setBusy(false); }
    };
    return (
        <div ref={ref} className="mb-4">
            <Card docs="multi-leg#deploy-leg-stop-follow" title={<span className="inline-flex items-center gap-2"><Footprints className="w-4 h-4" aria-hidden="true" />Leg-stop follow (PAPER)</span>}
                subtitle="A short leg losing → buy that option on paper; every exit recorded, any target re-run on the saved prices"
                open={open} onOpenChange={setOpen} summary={summary}>
                {err && <Placeholder>Could not load the follows: {err}</Placeholder>}
                {!data && !err && <Spinner label="Loading follows…" />}
                <LegStopFollowView data={data} onStudy={onStudy} busy={busy} narrow={rem != null && rem < 70} />
            </Card>
        </div>
    );
}
