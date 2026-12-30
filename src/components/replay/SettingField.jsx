/** One saved setting: its value, whether it is the default or yours, and the way back to the default. */
import React, { useId, useState } from 'react';

const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const say = (f, v, unit, words) => (f.kind === 'bool' ? (v ? 'on' : 'off') : `${unit === '₹' ? '₹' : ''}${f.kind === 'number' ? nf.format(v) : (words && words[v]) || v}${unit && unit !== '₹' ? ` ${unit}` : ''}`);
const box = 'bg-card-2 border border-line-2 rounded px-2 py-1 text-xs text-fg tabular-nums';

export default function SettingField({ field: f, name, label, unit = '', hint = '', words = null, onSave, disabled = false }) {
    const id = useId();
    const [text, setText] = useState(null), [why, setWhy] = useState(null), [busy, setBusy] = useState(false);
    if (!f) return null;
    const save = async (v) => {
        setBusy(true); setWhy(null);
        try { await onSave({ [name]: v }); setText(null); } catch (e) { setWhy(e.message); } finally { setBusy(false); }
    };
    const done = () => { if (text == null || text === String(f.value)) { setText(null); return; } save(f.kind === 'number' ? Number(text) : text); };
    const off = disabled || busy;
    return (
        <div className="py-2 border-b border-line-0/60 last:border-b-0">
            <div className="flex items-center justify-between gap-3">
                <label htmlFor={id} className="text-xs text-fg-2">{label}</label>
                {f.kind === 'bool' ? <input id={id} type="checkbox" checked={f.value} disabled={off} onChange={(e) => save(e.target.checked)} />
                    : f.kind === 'pick' ? <select id={id} value={f.value} disabled={off} onChange={(e) => save(f.options.find((o) => String(o) === e.target.value))} className={box}>{f.options.map((o) => <option key={o} value={o}>{say(f, o, unit, words)}</option>)}</select>
                        : (
                            <span className="inline-flex items-center gap-1">
                                {unit === '₹' && <span className="text-2xs text-fg-5">₹</span>}
                                <input id={id} type={f.kind === 'time' ? 'time' : 'number'} min={f.min} max={f.max} step={f.step} value={text ?? f.value} disabled={off} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={`${box} w-28 text-right`} />
                                {unit && unit !== '₹' && <span className="text-2xs text-fg-5 w-7">{unit}</span>}
                            </span>
                        )}
            </div>
            <p className="text-3xs text-fg-5 mt-0.5">
                {f.yours ? <>Yours. Default: {say(f, f.default, unit, words)}. <button type="button" disabled={off} onClick={() => save(null)} className="underline text-primary-ink">Back to default</button></> : 'Default.'}{hint ? ` ${hint}` : ''}
            </p>
            {why && <p role="alert" className="text-2xs text-danger mt-0.5">Not saved: {why}</p>}
        </div>
    );
}
