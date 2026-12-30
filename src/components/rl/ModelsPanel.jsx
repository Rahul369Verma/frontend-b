import { useState } from 'react';
import { Panel } from '../viz/primitives.jsx';
import { istDateTime } from '../viz/tokens';
import { toast } from '../toastStore.js';
import { useConfirm } from '../confirmContext.js';
import { ask, post, urlOf } from './rlApi.js';
import { count, isActive, movesOf, oneMove, span, stateOf, styleOf } from './rlModel.js';
import { Chip, Field, Moves, Numbers } from './parts.jsx';
import { INPUT, LINK, SMALL } from './styles.js';

const dayOf = (v) => (/^\d{4}-\d{2}-\d{2}/.test(v || '') ? v.slice(0, 10) : null);
const engineOf = (m) => m.engine || (/\.npz$/.test(m.model_file || m.best_model || '') ? 'NITRO' : 'STANDARD');
const LOOKED = 'It learned from higher-timeframe bars that were not over yet (repaired on 26 Dec 2026). Its test is too good, and in the live market it sees other numbers than it learned from. Train it again.';

/** The final or the best weights: their test, a new test, the file. */
function Weights({ label, file, kb, test, model, runs, onRun }) {
    const last = runs.find((r) => r.kind === 'evaluate' && r.modelFile === file), going = last && isActive(last);
    const again = async () => { try { await post('/evaluate', { model_file: file, metadata_file: model._metadata_file }); onRun(); } catch (e) { toast.error(`Not tested: ${e.message}`); } };
    return (
        <div className="text-xs">
            <span className="font-semibold text-fg-2">{label}</span> <Numbers t={test} days={!!model.intraday} />
            <div className="text-2xs text-fg-5 flex gap-x-3 gap-y-1 flex-wrap mt-0.5">
                <a className={LINK} href={urlOf(`/models/download/${encodeURIComponent(file)}`)}>{file}</a>{kb ? <span>{count(kb)} KB</span> : null}
                {model._metadata_file && <button type="button" className={LINK} disabled={going} onClick={again}>{going ? 'Testing…' : 'Test it again'}</button>}
            </div>
            {last && !going && <p className="text-2xs text-fg-4 mt-0.5">Tested again {istDateTime(last.endedAt)}: {last.status === 'completed' ? <Numbers t={last.result} days={!!model.intraday} /> : <span className="text-danger">{last.why || stateOf(last).label}</span>}</p>}
        </div>
    );
}

export function ModelCard({ model: m, runs, hub, onChange }) {
    const confirm = useConfirm();
    const name = m.model_name || m.symbol || 'Unnamed', training = runs.some((r) => r.kind === 'train' && isActive(r) && r.modelName === name && r.engineMode === engineOf(m));
    const users = m.used_by || [], files = (m.files || []).map((f) => f.name), from = dayOf(m.start_date), to = dayOf(m.end_date), stuck = oneMove(m.action_distribution);
    const best = m.best_model && m.best_model !== m.model_file ? m.best_model : null;
    const remove = async () => {
        const list = files.length ? files : [m.model_file, m.best_model, m._metadata_file].filter(Boolean);
        if (!await confirm({ title: `Delete the model “${name}”`, danger: true, confirmLabel: 'Delete', body: `Delete ${list.length} file${list.length === 1 ? '' : 's'}: ${list.join(', ')}?${hub ? ` A copy may be on Hugging Face (${hub}): it comes back when the training container starts, unless you delete it there too.` : ''}` })) return;
        try { await ask(`/models/${encodeURIComponent(m.model_file || m.best_model || m._metadata_file)}`, { method: 'DELETE' }); toast.success(`“${name}” is deleted.`); onChange(); } catch (e) { toast.error(`Not deleted: ${e.message}`); }
    };
    return (
        <li className="border border-line rounded-lg p-3 @container" data-testid={`rl-model-${name}`}>
            <div className="flex items-start gap-2 flex-wrap">
                <div className="min-w-0 flex-1 basis-56">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-sm text-fg break-all">{name}</span>
                        <Chip>{engineOf(m) === 'NITRO' ? 'Nitro' : 'Standard'}</Chip>
                        {m.profile && <Chip>{m.profile}</Chip>}
                        {training && <Chip tone="primary">being trained now</Chip>}
                        {!training && m.problem && <Chip tone="danger">cannot be asked</Chip>}
                        {!m.problem && m.can_predict && <Chip tone="success">ready for predictions</Chip>}
                        {m.looked_ahead && <Chip tone="warning">train it again</Chip>}
                        {users.map((d) => <Chip key={d.name} tone={d.active ? 'success' : 'muted'}>used by {d.name}{d.active ? ' (active)' : ''}</Chip>)}
                    </div>
                    <p className="text-2xs text-fg-5 mt-1">{[m.symbol, styleOf(m), m.features && `${m.features} features`].filter(Boolean).join(' · ')}</p>
                </div>
                <button type="button" className={SMALL} disabled={training || users.length > 0} title={users.length ? 'A deployment uses it. Choose another model there first.' : undefined} onClick={remove}>Delete</button>
            </div>
            {!training && m.problem && <p className="text-xs text-danger mt-2">{m.problem}</p>}
            {training && <p className="text-xs text-fg-4 mt-2">Its best weights so far are saved. Its test and what it learned from are written when the run ends.</p>}
            {m.looked_ahead && <p className="text-xs text-warning mt-2">{LOOKED}</p>}
            {!training && <div className="mt-2 grid gap-3 grid-cols-1 @2xl:grid-cols-[2fr_3fr]">
                <div className="text-2xs text-fg-4 space-y-0.5">
                    <p>Learned from {m.data_length ? `${count(m.data_length)} bars` : 'an unknown number of bars'}{from && to ? `, ${span(from, to)}` : ''}{m.data_source?.broker ? ` (${m.data_source.broker})` : ''}</p>
                    <p>{m.stopped ? `Stopped after ${count(m.stopped.at_step)} of ${count(m.stopped.of)} steps` : m.timesteps ? `${count(m.steps_done || m.timesteps)} steps` : 'Steps unknown'}{m.timestamp ? `, ${istDateTime(m.timestamp)}` : ''}{m.training_duration_human ? `, took ${m.training_duration_human}` : ''}</p>
                    {m.base_model && <p>Went on from {m.base_model}</p>}
                    {(m.agent_version || m.version) && <p>{m.agent_version ? `Agent ${m.agent_version}` : `Trainer ${m.version}`}</p>}
                    {m.description && <p>{m.description}</p>}
                    {m.action_distribution && <p>Its moves: <Moves moves={movesOf(m.action_distribution)} /></p>}
                    {stuck && <p className="text-warning">{stuck.label} is {Number(stuck.pct).toFixed(0)}% of its moves: it has settled on one thing.</p>}
                </div>
                <div className="space-y-2">
                    {m.model_file && <Weights label="Final:" file={m.model_file} kb={m.file_size_kb} test={m.tests?.final} model={m} runs={runs} onRun={onChange} />}
                    {best && <Weights label="Best on validation:" file={best} kb={m.best_model_size_kb} test={m.tests?.best} model={m} runs={runs} onRun={onChange} />}
                    {m._metadata_file && <p className="text-2xs"><a className={LINK} href={urlOf(`/models/download/${encodeURIComponent(m._metadata_file)}`)}>{m._metadata_file}</a> <span className="text-fg-5">(what it was trained on; an upload elsewhere needs it)</span></p>}
                </div>
            </div>}
        </li>
    );
}

/** A model trained elsewhere: its weights, and the metadata file beside them. */
export function UploadModel({ onDone }) {
    const [f, setF] = useState({ weights: null, metadata: null, symbol: '', replace: false }), [state, setState] = useState({ busy: false, error: null }), [round, setRound] = useState(0);
    const set = (more) => setF((x) => ({ ...x, ...more }));
    const send = async (e) => {
        e.preventDefault();
        const form = new FormData();
        form.append('model_file', f.weights);
        if (f.metadata) form.append('metadata_file', f.metadata);
        if (f.symbol.trim()) form.append('symbol', f.symbol.trim());
        if (f.replace) form.append('replace', 'true');
        setState({ busy: true, error: null });
        try {
            const r = await ask('/upload', { method: 'POST', form });
            toast.success(`“${r.file || f.weights.name}” is uploaded.${r.complete === false ? ' Without its metadata file it is only kept: it can be neither tested nor asked.' : ''}`);
            setF({ weights: null, metadata: null, symbol: '', replace: false }); setRound((n) => n + 1); setState({ busy: false, error: null }); onDone();
        } catch (err) { setState({ busy: false, error: err.message }); }
    };
    const FILE = `${INPUT} file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white`;
    return (
        <details className="mt-3 border-t border-line pt-3">
            <summary className="cursor-pointer text-xs text-fg-4 font-semibold select-none">Upload a model trained elsewhere</summary>
            <form key={round} onSubmit={send} className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="rl-upload">
                <Field label="Weights (.zip or .npz)" hint="A Standard model ends in .zip, a Nitro one in .npz.">{(id) => <input id={id} type="file" accept=".zip,.npz" onChange={(e) => set({ weights: e.target.files[0] || null })} className={FILE} />}</Field>
                <Field label="Its metadata file (.json)" hint="It says which features and window the model has. Without it nobody can test or ask it.">{(id) => <input id={id} type="file" accept=".json" onChange={(e) => set({ metadata: e.target.files[0] || null })} className={FILE} />}</Field>
                {!f.metadata && <Field label="Symbol" hint="Only needed without the metadata file.">{(id) => <input id={id} type="text" value={f.symbol} placeholder="NSE:NIFTY50-INDEX" onChange={(e) => set({ symbol: e.target.value })} className={INPUT} />}</Field>}
                <label className="flex items-start gap-2 text-xs text-fg-3 self-center"><input type="checkbox" checked={f.replace} onChange={(e) => set({ replace: e.target.checked })} className="mt-0.5 accent-indigo-500" /><span>Write over a model file with the same name<span className="block text-2xs text-fg-5">Refused while a deployment trades with that model or a run trains it.</span></span></label>
                {state.error && <p role="alert" className="text-xs text-danger sm:col-span-2">Not uploaded: {state.error}</p>}
                <div className="sm:col-span-2"><button type="submit" className={SMALL} disabled={!f.weights || state.busy}>{state.busy ? 'Uploading…' : 'Upload'}</button></div>
            </form>
        </details>
    );
}

/** Every trained model on this computer, with the test on days it never saw. */
export default function ModelsPanel({ models, runs, hub, onChange }) {
    const { data, error, loading, reload } = models, list = Array.isArray(data) ? data : [];
    const changed = () => { reload(); onChange?.(); };
    return (
        <Panel title="Trained models" docs="ai-manager#models" storageKey="rl.models" subtitle="The test runs on the last 15% of a model’s bars, which it never saw. Points are the traded symbol’s own, for one unit, after costs."
            summary={`${list.length} on this computer`} right={<button type="button" className={SMALL} onClick={reload}>Refresh</button>}>
            {error && <p role="alert" className="text-xs text-danger mb-2">{error}</p>}
            {!loading && !error && list.length === 0 && <p className="text-xs text-fg-5">No trained models on this computer.</p>}
            <ul className="space-y-2">{list.map((m) => <ModelCard key={`${engineOf(m)}|${m.model_name || m.symbol}|${m.model_file || m.best_model || m._metadata_file}`} model={m} runs={runs} hub={hub} onChange={changed} />)}</ul>
            <UploadModel onDone={changed} />
        </Panel>
    );
}
