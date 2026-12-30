import { useState } from 'react';
import useLocalStorage from '../hooks/useLocalStorage.js';
import DocLink from './DocLink.jsx';
import AuditResult from './rl/AuditResult.jsx';
import BarsPicker from './rl/BarsPicker.jsx';
import { MADE_UP, auditFields, auditForm, auditRequest, auditedOn, settingsOf, verdictOf } from './rl/auditModel.js';
import { Chip, NumberField, ProfileField } from './rl/parts.jsx';
import { post, useAnswer, useCoverage, useRuns } from './rl/rlApi.js';
import { blocks, isActive, numberProblem, stateOf } from './rl/rlModel.js';
import { LINK, SMALL, TONE } from './rl/styles.js';
import { toast } from './toastStore.js';
import { useConfirm } from './confirmContext.js';
import { Panel } from './viz/primitives.jsx';
import { istDateTime } from './viz/tokens';

const SHOWN = 8;
const isPicks = (p) => !!p && typeof p === 'object' && !Array.isArray(p);
const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const auditsOf = (runs) => runs.filter((r) => r.kind === 'parity');
/** The audit that was asked for, else the newest. */
const shownOf = (runs, picked) => { const all = auditsOf(runs); return all.find((a) => a.jobId === picked) || all[0] || null; };

function AuditForm({ options, saved, onStarted }) {
    const [picks, setPicks] = useLocalStorage('rl.audit.picks', {}, { validate: isPicks }), [starting, setStarting] = useState(false);
    const pick = (more) => setPicks((p) => ({ ...p, ...more }));
    const form = auditForm(picks, { options, saved, today: istToday() }), fields = auditFields(options, form);
    // what is typed and right counts for "are these bars enough", as in the request
    const typed = (key) => { const f = fields.find((x) => x.key === key), v = String(form.numbers[key] ?? '').replace(/[,\s]/g, ''); return f && v !== '' && !numberProblem(f, v) ? v : null; };
    const about = Object.entries({ window: typed('window_size'), indicators: form.indicators ? '1' : null, skip: typed('skip') }).filter(([, v]) => v !== null);
    const coverage = useCoverage(form, { purpose: 'audit', ...Object.fromEntries(about) });
    const asked = { ...form, from: form.from || coverage.data?.from || '', to: form.to || coverage.data?.to || '' };
    const why = [
        ...(form.source === MADE_UP.key ? (options.api?.ok === false ? [options.api.error] : []) : blocks({ ...asked, numbers: {} }, { options, saved, coverage, over: null })),
        ...fields.map((f) => [f, numberProblem(f, form.numbers[f.key])]).filter(([, p]) => p).map(([f, p]) => `${f.label}: ${p}.`),
    ];
    const numbers = (group) => fields.filter((f) => f.group === group).map((f) => <NumberField key={f.key} field={f} value={form.numbers[f.key] ?? ''} onChange={(v) => pick({ numbers: { ...form.numbers, [f.key]: v } })} />);
    const start = async () => {
        setStarting(true);
        try { onStarted((await post('/parity/start', auditRequest(asked, options))).job_id); } catch (e) { toast.error(`Not started: ${e.message}`); } finally { setStarting(false); }
    };
    return (
        <div className="space-y-4" data-testid="audit-form">
            <BarsPicker legend="Bars to compare on" form={form} options={options} saved={saved} coverage={coverage} freeMb={null} pick={pick} more={[MADE_UP]} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <ProfileField profiles={options.profiles} value={form.profile} onChange={(profile) => pick({ profile })} />
                {numbers('engines')}
            </div>
            <div className="p-3 rounded bg-slate-900 border border-line space-y-3">
                <div>
                    <label className="flex items-center gap-2 text-sm font-semibold text-fg-2 cursor-pointer">
                        <input type="checkbox" checked={form.indicators} onChange={(e) => pick({ indicators: e.target.checked })} className="w-4 h-4 accent-indigo-500 flex-shrink-0" />
                        Also compare the indicators written for JAX
                    </label>
                    <p className="text-2xs text-fg-5 mt-1">No training uses them, so they do not decide the result. It takes about twice as long.</p>
                </div>
                {form.indicators && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{numbers('indicators')}</div>}
            </div>
            <div>
                <button type="button" onClick={start} disabled={starting || why.length > 0} aria-describedby="audit-why" className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:cursor-not-allowed text-white py-3 rounded-lg font-bold">{starting ? 'Starting…' : 'Run the audit'}</button>
                <div id="audit-why" className="mt-2 text-xs space-y-1">{why.map((w) => <p key={w} className="text-warning">{w}</p>)}</div>
            </div>
        </div>
    );
}

/** Every audit that is kept, the newest first. The shown one's checks and log are read, of the others only how they ended. */
function AuditList({ audits, state, shown, onShow }) {
    const confirm = useConfirm(), [all, setAll] = useState(false), list = all ? audits : audits.slice(0, SHOWN);
    const act = async (words, what) => { try { await what(); } catch (e) { toast.error(`${words}: ${e.message}`); } state.reload(); };
    const drop = async (a) => { if (await confirm({ title: 'Delete this audit', body: `Delete the audit of ${istDateTime(a.startedAt)} with its log?`, danger: true, confirmLabel: 'Delete' })) act('Not deleted', () => post('/data/delete', { name: `jobs/${a.jobId}` })); };
    const problem = state.error || (state.api && !state.api.ok ? state.api.error : null);
    return (
        <>
            {problem && <p role="alert" className="text-xs text-danger mb-2">{problem}</p>}
            {state.loaded && !state.error && !audits.length && <p className="text-xs text-fg-5">No audits yet.</p>}
            <ul className="space-y-2">
                {list.map((a) => {
                    const v = verdictOf(a), s = stateOf(a), here = shown?.jobId === a.jobId;
                    return (
                        <li key={a.jobId} data-testid={`audit-${a.jobId}`} className={`border rounded-lg p-3 text-xs flex gap-2 flex-wrap items-start ${here ? 'border-primary' : 'border-line'}`}>
                            <div className="min-w-0 flex-1 basis-56">
                                <p className="flex items-center gap-1.5 flex-wrap"><Chip tone={s.tone}>{s.label}</Chip><span className="font-semibold text-fg break-words min-w-0">{auditedOn(a)}</span></p>
                                <p className="text-2xs text-fg-5 mt-1">{istDateTime(a.startedAt)} · {settingsOf(a)}</p>
                                {v && <p className={`mt-1 break-words ${TONE[v.tone]}`}>{v.words}</p>}
                            </div>
                            <button type="button" className={SMALL} aria-pressed={here} onClick={() => onShow(a.jobId)}>{here ? 'Shown' : 'Show'}</button>
                            {isActive(a) ? (a.status !== 'stopping' && <button type="button" className={SMALL} onClick={() => act('Not stopped', () => post('/stop-training', { job_id: a.jobId, force: false }))}>Stop</button>)
                                : <button type="button" className={SMALL} onClick={() => drop(a)}>Delete</button>}
                        </li>
                    );
                })}
            </ul>
            {audits.length > list.length && <button type="button" className={`${LINK} text-xs mt-2`} onClick={() => setAll(true)}>Show all {audits.length} audits</button>}
        </>
    );
}

/** Do the two training engines still play the same game? Measured on bars of your choice; nothing here is drawn that was not. */
export default function ParityAuditDashboard() {
    const options = useAnswer('/options'), saved = useAnswer('/saved');
    const [picked, setPicked] = useState(null), state = useRuns((runs) => shownOf(runs, picked)?.jobId);
    const audits = auditsOf(state.runs), shown = shownOf(state.runs, picked);
    const started = (jobId) => { setPicked(jobId); state.reload(); };
    return (
        <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
            <header>
                <h1 className="text-xl font-bold text-fg">Parity Audit <DocLink to="parity-audit" label="Guide" className="text-xs ml-1" /></h1>
                <p className="text-xs text-fg-5 mt-0.5">Two engines train the RL agent: Standard and Nitro. This checks, on bars of your choice, that they still play the same game.</p>
            </header>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                <Panel title="Compare the engines" docs="parity-audit#config" storageKey="rl.audit.form">
                    {options.error && !options.data && <p role="alert" className="text-xs text-danger">{options.error}</p>}
                    {!options.data && options.loading && <p className="text-xs text-fg-5">Loading the form…</p>}
                    {options.data && <AuditForm options={options.data} saved={saved.error && !saved.data ? { error: saved.error } : saved.data} onStarted={started} />}
                </Panel>
                <Panel title="Audits" docs="parity-audit#results" storageKey="rl.audit.list" summary={`${audits.length} kept`}>
                    <AuditList audits={audits} state={state} shown={shown} onShow={setPicked} />
                </Panel>
            </div>
            {shown && <AuditResult key={shown.jobId} run={shown} />}
        </div>
    );
}
