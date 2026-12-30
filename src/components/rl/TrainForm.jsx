import { useState } from 'react';
import { formatDuration } from '../multileg/runProgress.js';
import { istDateTime } from '../viz/tokens';
import { toast } from '../toastStore.js';
import useLocalStorage from '../../hooks/useLocalStorage.js';
import BarsPicker from './BarsPicker.jsx';
import { post, useCoverage } from './rlApi.js';
import { blocks, count, estimateOf, fieldsOf, formOf, nameOf, numberIn, profileLabel, replaces, requestOf, sizeLabel, styleOf, underAMinute } from './rlModel.js';
import { Choices, Field, NumberField, ProfileField } from './parts.jsx';
import { INPUT, LINK } from './styles.js';

const isPicks = (p) => !!p && typeof p === 'object' && !Array.isArray(p);

/** The models of this engine a run can go on from: [{ file, label, model }]. */
const basesOf = (models, engine) => (models || []).filter((m) => (m.engine || (/\.npz$/.test(m.model_file || m.best_model || '') ? 'NITRO' : 'STANDARD')) === engine)
    .flatMap((m) => [[m.model_file, 'final'], [m.best_model, 'best']].filter(([f]) => f).map(([file, part]) => ({ file, model: m, label: `${m.model_name || m.symbol}, ${part}` })));

/** A new training run: which bars, which engine, what it sees, how it learns. Drawn from what the server allows. */
export default function TrainForm({ options, saved, hardware, runs, models, checkpoints, today, onStarted }) {
    const [picks, setPicks] = useLocalStorage('rl.train.picks', {}, { validate: isPicks });
    const [starting, setStarting] = useState(false);
    const pick = (more) => setPicks((p) => ({ ...p, ...more }));
    const form = formOf(picks, { options, saved, suggested: hardware?.suggested?.engine, today });
    const profile = (options?.profiles || []).find((p) => p.key === form.profile);
    const window = numberIn(form, options, 'window_size'), steps = numberIn(form, options, 'timesteps');
    const coverage = useCoverage(form, { window: window || 100, features: profile?.features || 76 });
    const bases = basesOf(models, form.engine), base = bases.find((b) => b.file === form.base)?.model || null;
    // what is shown is what is sent: the days the server proposed, and no model that is not there any more
    const asked = { ...form, from: form.from || coverage.data?.from || '', to: form.to || coverage.data?.to || '', base: base ? form.base : '' };
    const over = replaces(form, models, checkpoints), why = blocks(asked, { options, saved, coverage, over });
    const time = estimateOf(runs, form.engine, steps), nitro = hardware?.nitro;
    const auto = { nitro_n_envs: nitro?.auto?.n_envs, nitro_n_steps: nitro?.auto?.n_steps };
    const numbers = (group) => fieldsOf(options, form.engine, group).map((f) => <NumberField key={f.key} field={f} engine={form.engine} auto={auto[f.key]} value={form.numbers[f.key] ?? ''} onChange={(v) => pick({ numbers: { ...form.numbers, [f.key]: v } })} />);
    const accounts = numberIn(form, options, 'nitro_n_envs') || nitro?.auto?.n_envs, rounds = numberIn(form, options, 'nitro_n_steps') || nitro?.auto?.n_steps;
    const otherShape = base && ((base.profile && base.profile !== form.profile) || (base.window_size && base.window_size !== window));

    const start = async () => {
        setStarting(true);
        try {
            const { job_id } = await post('/train', requestOf(asked, options));
            pick({ replace: false });
            onStarted(job_id);
        } catch (e) { toast.error(`Not started: ${e.message}`); } finally { setStarting(false); }
    };

    return (
        <div className="space-y-5" data-testid="rl-form">
            <div className="space-y-3">
                <BarsPicker legend="Bars to learn from" form={form} options={options} saved={saved} coverage={coverage} freeMb={hardware?.memory?.available_mb ?? null} pick={pick} />
                {underAMinute(form.seconds) && <p className="text-2xs text-warning">Backtests and live trading load bars of 1 minute and longer. A model on {sizeLabel(form.seconds)} bars can be trained, tested on days it never saw and asked for predictions, but not backtested or traded yet.</p>}
            </div>

            <div className="space-y-3">
                <Choices legend="Engine" value={form.engine} onPick={(engine) => pick({ engine, base: '' })}
                    items={(options?.engines || []).map((e) => ({ ...e, label: hardware?.suggested?.engine === e.key ? `${e.label} (suggested here)` : e.label }))} />
                {hardware?.suggested && <p className="text-2xs text-fg-5">{hardware.suggested.why}</p>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{numbers('standard')}{numbers('nitro')}</div>
                {form.engine === 'NITRO' && accounts && rounds && <p className="text-2xs text-fg-5">One round: {count(accounts)} accounts × {count(rounds)} steps = {count(accounts * rounds)} steps to learn from.</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <ProfileField profiles={options?.profiles} value={form.profile} onChange={(key) => pick({ profile: key })} />
                {numbers('main')}
            </div>

            <div className="p-3 rounded bg-slate-900 border border-line">
                <label className="flex items-center gap-2 text-sm font-semibold text-fg-2 cursor-pointer">
                    <input type="checkbox" checked={form.intraday} disabled={form.seconds >= 86400} onChange={(e) => pick({ intraday: e.target.checked })} className="w-4 h-4 accent-indigo-500 flex-shrink-0" />
                    Close every day
                </label>
                <p className="text-2xs text-fg-5 mt-1">One episode is one trading session, and what is still open at its end is closed at a cost, so it learns to be out before the close. Without it a position may stay open overnight.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Name of the model" hint={form.name.trim() ? null : 'Without a name it is the symbol’s model.'}>
                    {(id) => <input id={id} type="text" value={form.name} placeholder={nameOf({ ...form, name: '' })} onChange={(e) => pick({ name: e.target.value, replace: false })} className={INPUT} />}
                </Field>
                <Field label="Go on from a model" hint={base ? `${base.symbol || 'Unknown symbol'}: ${[base.profile && profileLabel(base.profile), styleOf(base)].filter(Boolean).join(', ')}` : 'Or start from nothing.'}>
                    {(id) => (
                        <select id={id} value={base ? form.base : ''} onChange={(e) => pick({ base: e.target.value })} className={INPUT}>
                            <option value="">None: start from nothing</option>
                            {bases.map((b) => <option key={b.file} value={b.file}>{b.label}</option>)}
                        </select>
                    )}
                </Field>
            </div>
            {otherShape && <p className="text-2xs text-warning">That model has another profile or looks back on another number of bars. What does not fit starts from nothing, and other higher timeframes are refused. <button type="button" className={LINK} onClick={() => pick({ profile: base.profile || form.profile, numbers: { ...form.numbers, ...(base.window_size ? { window_size: String(base.window_size) } : {}) } })}>Take its settings</button></p>}
            {over && (
                <label className="flex items-start gap-2 text-xs text-warning p-3 rounded border border-amber-500/40 bg-amber-500/10 cursor-pointer">
                    <input type="checkbox" checked={form.replace} onChange={(e) => pick({ replace: e.target.checked })} className="mt-0.5 accent-indigo-500" />
                    <span>Write over {over.words}{over.at ? `, trained ${istDateTime(over.at)}` : ''}.{over.used_by.length > 0 && ` ${over.used_by.map((d) => `“${d.name}”${d.active ? ' (active)' : ''}`).join(', ')} trade${over.used_by.length === 1 ? 's' : ''} with it, and would trade with the new one.`}</span>
                </label>
            )}

            <details className="group">
                <summary className="cursor-pointer text-xs text-fg-4 font-semibold select-none">How it learns (the defaults suit most runs)</summary>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {numbers('learning')}
                    <Field label={options?.curriculum?.label || 'Steps of the three phases (%)'} hint={options?.curriculum?.help}>
                        {(id) => <select id={id} value={form.curriculum} onChange={(e) => pick({ curriculum: e.target.value })} className={INPUT}>{(options?.curriculum?.choices || []).map((c) => <option key={c} value={c}>{c.split('/').join(' / ')}{c === options.curriculum.def ? ' (default)' : ''}</option>)}</select>}
                    </Field>
                    <Field label="A second price to watch (CSV)" hint="Optional: a file inside the training container with a date and a close column, for example gold in dollars. Its bars count once they are over. Predictions, backtests and live trading have no such file: there the model sees 0 for it.">
                        {(id) => <input id={id} type="text" value={form.exo} placeholder="/app/training_data/XAUUSD_5m.csv" onChange={(e) => pick({ exo: e.target.value })} className={`${INPUT} font-mono`} />}
                    </Field>
                </div>
            </details>

            <div>
                <button type="button" onClick={start} disabled={starting || why.length > 0} aria-describedby="rl-why"
                    className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:cursor-not-allowed text-white py-3 rounded-lg font-bold">
                    {starting ? 'Starting…' : 'Start training'}
                </button>
                <div id="rl-why" className="mt-2 text-xs space-y-1">
                    {why.map((w) => <p key={w} className="text-warning">{w}</p>)}
                    {time && <p className="text-fg-5">About {formatDuration(time.seconds)} at the {count(Math.round(time.speed))} steps a second of “{time.name}”{time.going ? ', which is running now' : ''}. Another profile, window or bar size changes that.</p>}
                    <p className="text-fg-5">Several runs can go at once. They share the processor, the memory and the graphics card.</p>
                </div>
            </div>
        </div>
    );
}
