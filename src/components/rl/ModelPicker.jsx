import { useId } from 'react';
import { choicesOf } from './rlModel.js';
import { INPUT, LABEL } from './styles.js';

/** What a chosen model says about the bars of this backtest, in words. */
function Fit({ choice, file }) {
    if (!choice) return <p className="text-2xs text-danger mt-1">{file} is not on this computer any more. Choose another model.</p>;
    if (choice.why) return <p className="text-2xs text-danger mt-1">{choice.name}: {choice.why}</p>;
    return choice.other && <p className="text-2xs text-warning mt-1">{choice.name} learned on {choice.other} bars and refuses any other length. Set the resolution to {choice.other}.</p>;
}

/** One trained model, on the Backtest page. A model that cannot be backtested is listed with its reason, not hidden. */
export function ModelSelect({ models, resolution, value = '', onChange }) {
    const id = useId(), all = choicesOf(models, resolution), able = all.filter((c) => !c.why), not = all.filter((c) => c.why);
    return (
        <div>
            <label htmlFor={id} className={LABEL}>Target RL model</label>
            <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={INPUT}>
                <option value="">{all.length ? 'Choose a model' : 'No trained models on this computer'}</option>
                {value && !all.some((c) => c.file === value) && <option value={value}>{value} (not here any more)</option>}
                {able.map((c) => <option key={c.file} value={c.file}>{c.name}, {c.tag.toLowerCase()}{c.other ? `, for ${c.other} bars` : ''}</option>)}
                {not.length > 0 && <optgroup label="Cannot be backtested">{not.map((c) => <option key={c.file} value={c.file} disabled>{c.name}, {c.tag.toLowerCase()}: {c.why}</option>)}</optgroup>}
            </select>
            {value && models?.length > 0 && <Fit choice={all.find((c) => c.file === value)} file={value} />}
            <p className="text-3xs text-fg-5 mt-1">The model decides entries, exits, the stop and the target. Train and compare models under AI Strategy Manager.</p>
        </div>
    );
}

/** Two or more trained models that vote. Those that can come first. */
export function ModelVotes({ models, resolution, value = [], onChange }) {
    const all = choicesOf(models, resolution), lost = models?.length ? value.filter((f) => !all.some((c) => c.file === f)) : [];
    const pick = (file, on) => onChange(on ? [...value, file] : value.filter((f) => f !== file));
    return (
        <fieldset>
            <legend className="block text-xs text-fg-4 mb-1">Two or more models that vote</legend>
            <div className="max-h-48 overflow-y-auto bg-slate-900 border border-line rounded p-2 space-y-1">
                {all.length === 0 && <p className="text-xs text-fg-5 italic">No trained models on this computer. Train or upload one under AI Strategy Manager.</p>}
                {[...all.filter((c) => !c.why), ...all.filter((c) => c.why)].map((c) => {
                    const on = value.includes(c.file);
                    return (
                        <label key={c.file} className={`flex items-start gap-2 text-xs p-1 rounded ${c.why && !on ? 'text-fg-5' : 'cursor-pointer hover:bg-slate-800 text-fg-3'} ${on ? 'bg-primary/15' : ''}`}>
                            <input type="checkbox" className="mt-0.5 accent-indigo-500" checked={on} disabled={!!c.why && !on} onChange={(e) => pick(c.file, e.target.checked)} />
                            <span className="min-w-0 break-words">{c.name} <span className="text-fg-5">({c.tag.toLowerCase()})</span>
                                {c.why && <span className="block text-2xs text-danger">{c.why}</span>}
                                {c.other && <span className={`block text-2xs ${on ? 'text-warning' : 'text-fg-5'}`}>For {c.other} bars only.</span>}
                            </span>
                        </label>
                    );
                })}
                {lost.map((f) => <label key={f} className="flex items-start gap-2 text-xs p-1 text-danger cursor-pointer"><input type="checkbox" className="mt-0.5 accent-indigo-500" checked onChange={() => pick(f, false)} /><span className="min-w-0 break-all">{f} is not on this computer any more.</span></label>)}
            </div>
            {value.length === 1 && <p className="text-3xs text-warning mt-1">One model alone is no vote: choose at least 2.</p>}
            <p className="text-3xs text-fg-5 mt-1">Every model answers on the same candles, and the direction with the most votes is traded.</p>
        </fieldset>
    );
}
