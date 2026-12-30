/** The new-experiment fields of the day-by-day study. Every one starts at the server's default and can be changed. */
import React from 'react';
import { REVERSAL_INDICES } from '../researchModel.js';

export default function ExpiryDaysForm({ value: f, onChange, form, L, field }) {
    const text = (label, key, props = {}, wide = false) => <L label={label} wide={wide}><input className={field} value={f[key]} onChange={(e) => onChange({ [key]: e.target.value })} {...props} /></L>;
    return (
        <div className="space-y-2" data-testid="research-new-days">
            <div className="flex flex-wrap items-center gap-3 text-2xs" role="group" aria-label="Indices">
                <span className="text-fg-5">Indices</span>
                {REVERSAL_INDICES.map((u) => (
                    <label key={u} className="inline-flex items-center gap-1 text-fg-3">
                        <input type="checkbox" checked={f.indices.includes(u)} onChange={(e) => onChange({ indices: e.target.checked ? [...f.indices, u] : f.indices.filter((x) => x !== u) })} />{u}
                    </label>
                ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {text('Study from', 'from', { type: 'date' })}
                <L label="Verdict on">
                    <select className={field} value={f.structure} onChange={(e) => onChange({ structure: e.target.value })}>
                        {form.defaults.structures.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
                    </select>
                </L>
                <L label="Judge this way of using it" wide>
                    <select className={field} value={f.judge} onChange={(e) => onChange({ judge: e.target.value })}>
                        {form.ways.map((w) => <option key={w.key} value={w.key}>{w.label}</option>)}
                    </select>
                </L>
            </div>
            <p className="text-3xs text-fg-5">Today&apos;s settings, which everything is compared with:</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {text('Entry', 'liveEntry', { type: 'time' })}
                {text('Leg stop ×', 'liveLeg', { inputMode: 'decimal' })}
                {text('Structure stop × (empty = none)', 'liveSl', { inputMode: 'decimal' })}
                {text('Target % (empty = none)', 'liveTp', { inputMode: 'decimal' })}
                {text('Square-off', 'square_off', { type: 'time' })}
                {text('No entry on a gap of % (empty = off)', 'skip_gap_pct', { inputMode: 'decimal' })}
                {text('Lots', 'lots', { inputMode: 'numeric' })}
            </div>
            <p className="text-3xs text-fg-5">What is tried on every day, with commas (&quot;none&quot; = without that stop or target):</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {text('Entry times', 'entries', {}, true)}
                {text('Leg stops ×', 'leg_sl_x')}
                {text('Structure stops ×', 'sl_x_credit')}
                {text('Targets %', 'tp_pct_credit')}
                {text('Days to expiry', 'days')}
                {text('Days needed to choose', 'minChosen', { inputMode: 'numeric' })}
                {text('Asked again with the choice made up to', 'cuts')}
            </div>
        </div>
    );
}
