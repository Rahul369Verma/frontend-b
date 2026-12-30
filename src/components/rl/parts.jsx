import { useId, useState } from 'react';
import { num, pnlTone } from '../viz/tokens';
import { count, defaultOf, numberProblem, profileLabel, testOf } from './rlModel.js';
import { INPUT, LABEL, LINK, SMALL, TONE } from './styles.js';

const EDGE = { warning: 'border-amber-500/40 bg-amber-500/10', danger: 'border-rose-500/40 bg-rose-500/10', success: 'border-emerald-500/40 bg-emerald-500/10', primary: 'border-primary/50 bg-primary/10', muted: 'border-line bg-slate-800' };

/** A small state or fact beside a title: always a word, never colour alone. */
export function Chip({ tone = 'muted', children, title }) {
    return <span title={title} className={`text-2xs px-1.5 py-0.5 rounded border font-semibold whitespace-nowrap ${EDGE[tone]} ${TONE[tone]}`}>{children}</span>;
}

/** Label, control and what it means. `children` gets the control's id. */
export function Field({ label, hint = null, problem = null, className = '', children }) {
    const id = useId();
    return (
        <div className={className}>
            <label htmlFor={id} className={LABEL}>{label}</label>
            {children(id)}
            {(problem || hint) && <p className={`text-2xs mt-1 ${problem ? 'text-danger' : 'text-fg-5'}`}>{problem || hint}</p>}
        </div>
    );
}

export function Choices({ legend, items, value, onPick }) {
    return (
        <fieldset>
            <legend className={LABEL}>{legend}</legend>
            <div className="flex gap-2 flex-wrap">
                {items.map((c) => (
                    <button key={c.key} type="button" aria-pressed={value === c.key} disabled={c.disabled} onClick={() => onPick(c.key)}
                        className={`flex-1 min-w-[9rem] text-left px-3 py-2 rounded border disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${value === c.key ? 'bg-primary/20 border-primary text-primary-ink' : 'bg-slate-800 border-line text-fg-4 hover:border-line-2'}`}>
                        <span className="block text-sm font-semibold">{c.label}</span>
                        {c.what && <span className="block text-2xs mt-0.5">{c.what}</span>}
                    </button>
                ))}
            </div>
        </fieldset>
    );
}

const plain = (n) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 10 });

/** One number of a run: empty is the default, which it names. `auto`: what Auto comes to on this computer. */
export function NumberField({ field, engine, value = '', auto = null, onChange }) {
    const typed = String(value).trim() !== '', def = field.auto !== undefined ? (auto ? `Auto (${count(auto)})` : 'Auto') : plain(defaultOf(field, engine));
    return (
        <Field label={field.label} problem={numberProblem(field, value)} hint={<>{field.help}{typed && <> <span className="text-warning">Yours.</span> <button type="button" className={LINK} onClick={() => onChange('')}>Back to {def}</button></>}</>}>
            {(id) => <input id={id} type="text" inputMode="decimal" value={value} placeholder={def} onChange={(e) => onChange(e.target.value)} aria-invalid={!!numberProblem(field, value)} className={INPUT} />}
        </Field>
    );
}

/** What a model sees: one of the feature profiles the training container offers. */
export function ProfileField({ profiles = [], value, onChange }) {
    return (
        <Field label="What it sees (feature profile)" hint={profiles.find((p) => p.key === value)?.description}>
            {(id) => <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={INPUT}>{profiles.map((p) => <option key={p.key} value={p.key}>{profileLabel(p.key)}, {p.features} features</option>)}</select>}
        </Field>
    );
}

/** One saved setting: its value, whether it is the default or yours, and saving a change. */
export function SettingRow({ field, onSave }) {
    const [text, setText] = useState(String(field.value)), [state, setState] = useState({ busy: false, error: null });
    const send = async (value) => {
        setState({ busy: true, error: null });
        try { const saved = await onSave({ [field.key]: value }); setText(String(saved.fields.find((f) => f.key === field.key).value)); setState({ busy: false, error: null }); } catch (e) { setState({ busy: false, error: e.message }); }
    };
    return (
        <Field label={`${field.label}${field.unit ? ` (${field.unit})` : ''}`} problem={state.error && `Not saved: ${state.error}`}
            hint={<>{field.what} {field.yours ? <><span className="text-warning">Yours.</span> <button type="button" disabled={state.busy} className={LINK} onClick={() => send(null)}>Back to {field.def}</button></> : `This is the default. Allowed: ${field.min} to ${field.max}.`}</>}>
            {(id) => (
                <span className="flex gap-2">
                    <input id={id} type="text" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} className={INPUT} />
                    <button type="button" className={SMALL} disabled={state.busy || text.trim() === '' || Number(text) === field.value} onClick={() => send(text.trim())}>Save</button>
                </span>
            )}
        </Field>
    );
}

/** Percentages as one bar with its words beside it. */
export function Moves({ moves }) {
    if (!moves.length) return null;
    return <span className="text-2xs text-fg-4">{moves.map((m) => `${m.label} ${Number(m.pct).toFixed(m.pct >= 10 ? 0 : 1)}%`).join(' · ')}</span>;
}

/** One test's numbers in a line. The points are the traded symbol's own, for one unit, after costs. `days`: its episodes are sessions. */
export function Numbers({ t, days = false }) {
    const r = testOf(t);
    if (!r) return <span className="text-fg-5">not tested</span>;
    if (r.error) return <span className="text-danger">{r.error}</span>;
    const over = days && r.sessions ? ` in ${count(r.sessions)} session${r.sessions === 1 ? '' : 's'}` : '', cut = r.cut && <span className="text-warning"> ({r.cut})</span>;
    if (!r.trades) return <span className="text-warning">it made no trade{over}{cut}</span>;
    return (
        <span className="text-fg-3">
            {count(r.trades)} trade{r.trades === 1 ? '' : 's'}{over}, {(r.winRate * 100).toFixed(1)}% won, <span className={pnlTone(r.pnl)}>{r.pnl > 0 ? '+' : ''}{num(r.pnl, 1)} points</span>{r.avg !== undefined && r.avg !== null && ` (${r.avg > 0 ? '+' : ''}${num(r.avg, 2)} a trade)`}
            {r.sharpe !== undefined && r.sharpe !== null && `, Sharpe ${num(r.sharpe, 2)}`}{r.hold ? `, held ${num(r.hold, 1)} bars` : ''}{cut}
        </span>
    );
}
