import { useEffect, useRef, useState } from 'react';
import { Panel } from '../viz/primitives.jsx';
import { istDateTime, istTime } from '../viz/tokens';
import { toast } from '../toastStore.js';
import { useConfirm } from '../confirmContext.js';
import { ask, post, urlOf } from './rlApi.js';
import { barsOf, count, isActive, movesOf, oneMove, progressOf, stateOf, titleOf } from './rlModel.js';
import { auditedOn, verdictOf } from './auditModel.js';
import { Chip, Moves, Numbers } from './parts.jsx';
import { LINK, SMALL, TONE } from './styles.js';

const ENDED_SHOWN = 6;
const START_WITH = { train: 'steps', evaluate: null, parity: null };

/** The end of a run's log. It follows new lines while its end is on the screen, and stays where the reader scrolled to. */
export function Log({ run }) {
    const box = useRef(null), follow = useRef(true);
    useEffect(() => { const el = box.current; if (el && follow.current) el.scrollTop = el.scrollHeight; }, [run.logs]);
    return (
        <div className="mt-3">
            <div className="flex justify-between gap-2 text-2xs text-fg-5 mb-1">
                <span>{run.logCut ? 'The end of its log' : 'Its log'}</span>
                <a className={LINK} href={urlOf(`/logs?job_id=${encodeURIComponent(run.jobId)}`)} target="_blank" rel="noopener noreferrer">the whole log in a new tab</a>
            </div>
            <pre ref={box} tabIndex={0} aria-label={`Log of ${titleOf(run)}`} onScroll={(e) => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}
                className="max-h-64 overflow-auto bg-bg-2 border border-line rounded p-2 text-2xs font-mono text-fg-3 whitespace-pre-wrap break-words">{run.logs || 'Nothing yet.'}</pre>
        </div>
    );
}

export function RunCard({ run, open, onOpen, onStop }) {
    const s = stateOf(run), going = isActive(run), p = going ? progressOf(run) : null, m = run.progress?.moves, stuck = run.kind === 'train' && oneMove(m);
    const saves = run.kind === 'train' && !['collecting', 'starting'].includes(run.status), verdict = run.kind === 'parity' && run.status === 'completed' ? verdictOf(run) : null;
    return (
        <li className={`border rounded-lg p-3 ${going ? 'border-primary/50' : 'border-line'}`} data-testid={`rl-run-${run.jobId}`}>
            <div className="flex items-start gap-2 flex-wrap">
                <div className="min-w-0 flex-1 basis-56">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-sm text-fg break-all">{titleOf(run)}</span>
                        <Chip tone={s.tone}>{s.label}</Chip>
                        {run.engineMode && <Chip>{run.engineMode === 'NITRO' ? 'Nitro' : 'Standard'}</Chip>}
                        {run.kind === 'train' && run.profile && <Chip>{run.profile}</Chip>}
                        {run.card && <Chip>{run.card.name}</Chip>}
                    </div>
                    <p className="text-2xs text-fg-5 mt-1">{[START_WITH[run.kind] && run.timesteps && `${count(run.timesteps)} steps`, `started ${istDateTime(run.startedAt)}`, run.endedAt && `ended ${istDateTime(run.endedAt)}`, run.baseModel && `goes on from ${run.baseModel}`, run.agentVersion && `agent ${run.agentVersion}`].filter(Boolean).join(' · ')}</p>
                    {run.kind === 'train' && <p className="text-2xs text-fg-5">{barsOf(run)}</p>}
                    {run.kind === 'parity' && <p className="text-2xs text-fg-5">{auditedOn(run)}</p>}
                </div>
                <div className="flex gap-2 flex-shrink-0">
                    {going && run.status !== 'stopping' && <button type="button" className={SMALL} onClick={() => onStop(run, false)}>{saves ? 'Stop and save' : 'Stop'}</button>}
                    {run.status === 'stopping' && run.kind === 'train' && !run.stopping?.forced && <button type="button" className={SMALL} onClick={() => onStop(run, true)}>Stop now</button>}
                    <button type="button" className={SMALL} aria-expanded={open} onClick={onOpen}>{open ? 'Hide log' : 'Log'}</button>
                </div>
            </div>
            {run.status === 'stopping' && <p className="text-xs text-warning mt-2">{run.stopping?.forced ? 'It is being ended.' : `It finishes its step, saves and judges what it learned${run.stopping?.endAt ? `, until ${istTime(run.stopping.endAt, { seconds: false })} at the latest` : ''}.`}</p>}
            {p && (
                <div className="mt-2">
                    <div className="flex justify-between gap-3 flex-wrap text-2xs text-fg-4"><span>{p.text}</span><span>{[p.speed, p.left].filter(Boolean).join(' · ')}</span></div>
                    <div role="progressbar" aria-label={`Progress of ${titleOf(run)}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.percent)} className="mt-1 h-1.5 bg-slate-700 rounded-full overflow-hidden"><div className="h-full bg-primary rounded-full" style={{ width: `${p.percent}%` }} /></div>
                    {m && <div className="mt-1"><Moves moves={movesOf(m)} />{run.progress.val_win_rate !== undefined && run.progress.val_win_rate !== null && <span className="text-2xs text-fg-5"> · on the validation bars {(run.progress.val_win_rate * 100).toFixed(1)}% of its trades won</span>}</div>}
                </div>
            )}
            {going && run.doing && <p className="text-2xs text-fg-5 mt-1 break-words">Now: {run.doing}</p>}
            {stuck && <p className="text-2xs text-warning mt-1">{stuck.label} is {Number(stuck.pct).toFixed(0)}% of its moves: it has settled on one thing. More “Trying things out” at the start helps against that.</p>}
            {run.why && <p className={`text-xs mt-2 break-words ${run.status === 'failed' || run.status === 'interrupted' ? 'text-danger' : 'text-fg-4'}`}>{run.why}</p>}
            {run.kind === 'evaluate' && run.status === 'completed' && <p className="text-xs mt-2"><Numbers t={run.result} /></p>}
            {verdict && <p className={`text-xs mt-2 ${TONE[verdict.tone]}`}>{verdict.words}. The Parity Audit page has the details.</p>}
            {open && <Log run={run} />}
        </li>
    );
}

/** Every training, test and audit: what it does now, how it ended and why. */
export default function RunsPanel({ state, open, onOpen }) {
    const confirm = useConfirm(), [all, setAll] = useState(false);
    const { runs, error, api, loaded, reload } = state;
    const going = runs.filter(isActive), ended = runs.filter((r) => !isActive(r)), shown = all ? ended : ended.filter((r, i) => i < ENDED_SHOWN || r.jobId === open);
    const stop = async (run, force) => {
        const saves = run.kind === 'train' && !['collecting', 'starting'].includes(run.status);
        if (force && !await confirm({ title: 'Stop now', body: `End “${titleOf(run)}” now? What it learned since its last recovery copy is lost.`, danger: true, confirmLabel: 'Stop now' })) return;
        if (!force && saves && !await confirm({ title: 'Stop and save', body: `Stop “${titleOf(run)}”? It finishes its step, saves what it learned and judges it. A new run can go on from that model.`, confirmLabel: 'Stop and save' })) return;
        try { await post('/stop-training', { job_id: run.jobId, force }); } catch (e) { toast.error(`Not stopped: ${e.message}`); }
        reload();
    };
    return (
        <Panel title="Runs" docs="ai-manager#jobs" storageKey="rl.runs" summary={`${going.length} going, ${ended.length} ended`} right={<button type="button" className={SMALL} onClick={reload}>Refresh</button>}>
            {(error || (api && !api.ok)) && <p role="alert" className="text-xs text-danger mb-2">{error || api.error}</p>}
            {loaded && !error && runs.length === 0 && <p className="text-xs text-fg-5">No runs yet.</p>}
            <ul className="space-y-2">{[...going, ...shown].map((r) => <RunCard key={r.jobId} run={r} open={open === r.jobId} onOpen={() => onOpen(open === r.jobId ? null : r.jobId)} onStop={stop} />)}</ul>
            {ended.length > shown.length && <button type="button" className={`${LINK} text-xs mt-2`} onClick={() => setAll(true)}>Show all {count(ended.length)} ended runs</button>}
        </Panel>
    );
}

/** Runs that died on the way (a restart, no memory): go on from the last recovery copy, or throw it away. */
export function UnfinishedPanel({ state, onStarted }) {
    const confirm = useConfirm(), [busy, setBusy] = useState(null);
    const list = state.data?.checkpoints || [];
    if (!list.length) return null;
    const act = async (name, what) => { setBusy(name); try { await what(); } catch (e) { toast.error(e.message); } finally { setBusy(null); state.reload(); } };
    const goOn = (c) => act(c.model_name, async () => onStarted((await post('/resume', { model_name: c.model_name })).job_id));
    const drop = async (c) => { if (await confirm({ title: 'Delete the recovery copy', body: `Delete what the unfinished run “${c.model_name}” left at step ${count(c.step)}? It cannot go on after that.`, danger: true, confirmLabel: 'Delete' })) act(c.model_name, () => ask(`/checkpoints/${encodeURIComponent(c.model_name)}`, { method: 'DELETE' })); };
    return (
        <Panel title="Unfinished runs" docs="ai-manager#jobs" storageKey="rl.unfinished" summary={`${list.length} can go on or be deleted`}>
            <ul className="space-y-2">
                {list.map((c) => (
                    <li key={c.model_name} className="border border-line rounded-lg p-3 text-xs flex gap-2 flex-wrap items-start">
                        <div className="min-w-0 flex-1 basis-56">
                            <span className="font-semibold text-sm text-fg break-all">{c.model_name}</span> <Chip>{c.engine_mode === 'NITRO' ? 'Nitro' : 'Standard'}</Chip>
                            <p className="text-fg-5 mt-1">Saved at step {count(c.step)} of {count(c.total_timesteps)} ({c.pct_complete}%), {istDateTime(c.timestamp)}</p>
                            {c.problem && <p className="text-warning mt-1">{c.problem}</p>}
                        </div>
                        <button type="button" className={SMALL} disabled={!!c.problem || busy === c.model_name} onClick={() => goOn(c)}>Go on</button>
                        <button type="button" className={SMALL} disabled={busy === c.model_name} onClick={() => drop(c)}>Delete</button>
                    </li>
                ))}
            </ul>
        </Panel>
    );
}
