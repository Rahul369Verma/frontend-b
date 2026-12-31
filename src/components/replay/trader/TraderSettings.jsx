/** Every setting of the AI trader, with its default. Saved on the server for everyone; admins change them. */
import React, { useState } from 'react';
import { Modal } from '../../viz/primitives';
import SettingField from '../SettingField';
import PlansField from './PlansField';
import { TRADER_GROUPS } from './words';

/** One or more of a list, as buttons that switch on and off. At least one stays on. */
function ListField({ field: f, name, label, hint, names, onSave, disabled }) {
    const [why, setWhy] = useState(null), [busy, setBusy] = useState(false), off = disabled || busy;
    const save = async (v) => { setBusy(true); setWhy(null); try { await onSave({ [name]: v }); } catch (e) { setWhy(e.message); } finally { setBusy(false); } };
    return (
        <div className="py-2 border-b border-line-0/60" role="group" aria-label={label}>
            <p className="text-xs text-fg-2">{label}</p>
            <div className="flex gap-1 flex-wrap mt-1">{f.options.map((o) => {
                const on = f.value.includes(o), last = on && f.value.length === 1;
                return <button key={o} type="button" aria-pressed={on} disabled={off || last} title={last ? 'It needs at least one market' : undefined} onClick={() => save(on ? f.value.filter((x) => x !== o) : [...f.value, o])} className={`px-2 py-1 rounded border text-2xs ${on ? 'border-primary/40 text-primary-ink bg-primary/15 font-semibold' : 'border-line-2 text-fg-4 hover:text-fg disabled:opacity-40'}`}>{(names && names[o]) || o}</button>;
            })}</div>
            <p className="text-3xs text-fg-5 mt-1">{f.yours ? <>Yours. Default: {f.default.join(', ')}. <button type="button" disabled={off} onClick={() => save(null)} className="underline text-primary-ink">Back to default</button></> : 'Default.'} {hint}</p>
            {why && <p role="alert" className="text-2xs text-danger mt-0.5">Not saved: {why}</p>}
        </div>
    );
}

export default function TraderSettings({ open, onClose, fields, onSave, admin }) {
    return (
        <Modal open={open} onClose={onClose} title="AI trader: settings" width="max-w-3xl" docs="replay#ai-trader">
            {!admin && <p className="text-xs text-fg-4 mb-3">Only an admin can change these.</p>}
            {TRADER_GROUPS.map((g) => (
                <section key={g.title} className="mb-4">
                    <h3 className="text-xs font-semibold text-fg uppercase tracking-wide">{g.title}</h3>
                    {g.note && <p className="text-2xs text-fg-5">{g.note}</p>}
                    {g.fields.map(([name, label, unit, hint]) => {
                        const f = fields[name], p = { field: f, name, label, hint, onSave, disabled: !admin };
                        if (!f) return null;
                        return f.kind === 'plans' ? <PlansField key={name} {...p} /> : f.kind === 'list' ? <ListField key={name} {...p} /> : <SettingField key={name} {...p} unit={unit} />;
                    })}
                </section>
            ))}
        </Modal>
    );
}
