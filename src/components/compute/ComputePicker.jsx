import { useState } from 'react';
import DocLink from '../DocLink.jsx';
import { machineText, modeInForce, modeOf, settingRows, workersText } from './computeModel.js';

const BTN = 'text-2xs border border-line rounded px-1.5 py-0.5 text-fg-3 hover:text-fg-1 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary';
const chipCls = (on) => `flex-1 min-w-[7rem] text-left px-2 py-1.5 rounded border ${on ? 'bg-primary/20 border-primary text-primary-ink' : 'bg-slate-800 border-line text-fg-4'} disabled:opacity-50`;

/** One setting of the Nitro mode: automatic until the user types a number, saved for this computer. */
function SettingRow({ row, saving, onSave }) {
    const [text, setText] = useState(row.yours ? String(row.value) : '');
    const n = Number(text);
    const ok = text.trim() !== '' && Number.isInteger(n) && n > 0;
    return (
        <div className="text-2xs text-fg-5">
            <label className="flex items-center gap-1.5 flex-wrap">
                <span className="text-fg-4">{row.label}</span>
                <input type="number" min={row.min || 1} max={row.max || undefined} value={text} placeholder={row.automatic} aria-label={`${row.label} (${row.unit})`}
                    onChange={(e) => setText(e.target.value)} className="w-24 bg-slate-800 border border-line rounded px-1 py-0.5 text-fg-2" />
                <span>{row.unit}</span>
                <button type="button" className={BTN} disabled={saving || !ok || (row.yours && n === row.value)} onClick={() => onSave({ [row.key]: n })}>Save</button>
            </label>
            {row.yours
                ? <span className="text-3xs text-warning">yours · <button type="button" disabled={saving} className="underline" onClick={async () => { if (await onSave({ [row.key]: null })) setText(''); }}>back to automatic ({row.automatic})</button></span>
                : <span className="text-3xs">default · automatic ({row.automatic})</span>}
            <span className="block text-3xs">{row.help}</span>
        </div>
    );
}

/**
 * Standard or Nitro for a run, with what each comes to on this computer, and this computer's own default and settings.
 * `picked` is the choice for this one run (null = this computer's mode).
 */
export default function ComputePicker({ compute, picked = null, onPick, storageOpen = false }) {
    const [open, setOpen] = useState(storageOpen);
    const { status, error, saving, save } = compute;
    if (!status) return null;
    const own = status.settings.mode, mode = modeInForce(status, picked), chosen = modeOf(status, mode);
    const rows = settingRows(status.settings);
    return (
        <fieldset data-testid="compute-picker" className="text-xs">
            <legend className="text-fg-4 mb-1 font-semibold">Computer power <DocLink to="optimizer#computer-power" /></legend>
            <div className="flex gap-1.5 flex-wrap">
                {status.modes.map((m) => (
                    <button key={m.key} type="button" aria-pressed={mode === m.key} disabled={!!m.refused} title={m.what}
                        onClick={() => onPick(m.key === own.value ? null : m.key)} className={chipCls(mode === m.key)}>
                        <span className="block font-semibold">{m.label}</span>
                        <span className="block text-2xs">{m.refused ? 'not on this server' : workersText(m)}</span>
                    </button>
                ))}
            </div>
            {chosen && <div className="mt-1 text-2xs text-fg-5" data-testid="compute-why">{chosen.what} {chosen.why}.</div>}
            {status.modes.filter((m) => m.refused).map((m) => <div key={m.key} className="mt-1 text-2xs text-warning">{m.label}: {m.refused}</div>)}
            <div className="mt-1 text-2xs text-fg-5">
                {picked && picked !== own.value ? 'For this run only. ' : ''}
                This computer: {modeOf(status, own.value)?.label} <span className={own.yours ? 'text-warning' : ''}>({own.yours ? 'yours' : 'default'})</span>
                {mode !== own.value && <> · <button type="button" disabled={saving} className="underline text-sky-400" onClick={async () => { if (await save({ mode })) onPick(null); }}>always use {chosen?.label} here</button></>}
                {own.yours && own.value !== own.default && <> · <button type="button" disabled={saving} className="underline text-sky-400" onClick={() => save({ mode: null })}>back to {modeOf(status, own.default)?.label}</button></>}
            </div>
            <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="mt-1 text-2xs text-sky-400 hover:text-sky-300">{open ? '▾ Hide' : '▸ This computer and Nitro’s settings'}</button>
            {open && (
                <div className="mt-1 space-y-1.5" data-testid="compute-settings">
                    <div className="text-2xs text-fg-4">{machineText(status.machine)}</div>
                    {rows.map((r) => <SettingRow key={`${r.key}-${r.value}`} row={r} saving={saving} onSave={save} />)}
                    <div className="text-3xs text-fg-5">{status.gpu}</div>
                    {status.settingsError && <div className="text-2xs text-warning">The saved settings could not be read ({status.settingsError}): the last known ones are used.</div>}
                </div>
            )}
            {error && <div role="alert" className="mt-1 text-2xs text-danger">Not saved: {error}</div>}
        </fieldset>
    );
}
