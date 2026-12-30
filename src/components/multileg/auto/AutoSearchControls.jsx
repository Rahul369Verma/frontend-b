import { useState } from 'react';
import { ALL_DAYS, toggleWindow, sameWindows, readWindow, notByDay, searchOf, recommendedSearch, overTexts } from './autoSearchModel.js';
import { daysTitle } from '../expiryDayFormat.js';

const chipCls = (on) => `px-2 py-1 rounded border text-2xs ${on ? 'bg-primary/20 border-primary text-primary-ink' : 'bg-slate-800 border-line text-fg-4'}`;
const inputCls = 'w-full mt-1 bg-slate-800 border border-line rounded p-1.5 text-fg-2';

/** Which days to expiry the run searches apart: each choice gets a best strategy and best settings of its own. */
export function DayWindowsPicker({ options, windows, onChange, symbols = [], shortSym = (s) => s }) {
    const [text, setText] = useState('');
    const [error, setError] = useState(null);
    const W = options.windows;
    const shown = [...W.presets.map((p) => p.v), ...windows.filter((w) => !W.presets.some((p) => p.v === w))];
    const full = windows.length >= W.max;
    const excluded = notByDay(windows, symbols);
    const add = () => {
        const r = readWindow(text, windows, W.max);
        setError(r.error || null);
        if (r.window) { onChange(toggleWindow(windows, r.window)); setText(''); }
    };
    return (
        <fieldset data-testid="auto-day-windows">
            <legend className="text-fg-4 mb-1 font-semibold">Days to expiry</legend>
            <div className="flex gap-1 flex-wrap mb-1">
                {(W.sets || []).map((s) => (
                    <button key={s.label} type="button" onClick={() => { onChange(s.windows); setError(null); }} aria-pressed={sameWindows(s.windows, windows)}
                        className={`px-1.5 py-0.5 rounded text-2xs underline-offset-2 hover:underline ${sameWindows(s.windows, windows) ? 'text-primary-ink' : 'text-sky-400'}`}>{s.label}</button>
                ))}
            </div>
            <div className="flex gap-1 flex-wrap">
                {shown.map((w) => {
                    const on = windows.includes(w);
                    return (
                        <button key={w} type="button" aria-pressed={on} disabled={!on && full} title={!on && full ? `At most ${W.max} choices in one run` : undefined}
                            onClick={() => onChange(toggleWindow(windows, w))} className={`${chipCls(on)} disabled:opacity-40`}>{daysTitle(w)}</button>
                    );
                })}
                <span className="inline-flex items-center gap-1">
                    <input value={text} onChange={(e) => { setText(e.target.value); setError(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
                        placeholder="e.g. 2-4" aria-label="Other days to expiry" className="w-16 bg-slate-800 border border-line rounded px-1.5 py-1 text-2xs text-fg-2" />
                    <button type="button" onClick={add} className="px-2 py-1 rounded border border-line bg-slate-800 text-2xs text-fg-4 hover:text-fg">Add</button>
                </span>
            </div>
            {error && <div role="alert" className="mt-1 text-2xs text-danger">{error}</div>}
            <div className="mt-1 text-2xs text-fg-5">
                {windows.length === 1 && windows[0] === ALL_DAYS
                    ? 'Searched as one: entries on every trading day. Choose days to find the best strategy for those days alone.'
                    : 'Each choice gets its own finalists, which enter only on those days. Counted in trading days: 0 is the expiry day. A same-day structure answers every choice in one test; one held over days is tested once for each.'}
            </div>
            {excluded.length > 0 && <div className="mt-1 text-2xs text-warning">{excluded.map(shortSym).join(', ')}: {W.notFor} {windows.includes(ALL_DAYS) ? 'Searched on every day only.' : 'Not searched unless “Every day” is chosen too.'}</div>}
        </fieldset>
    );
}

/** How the combinations are searched: in rounds towards what earns, or every one of them. */
export function SearchPicker({ options, search, onChange }) {
    const picked = searchOf(options, search);
    return (
        <label className="text-fg-4 block">Search
            <select value={search} onChange={(e) => onChange(e.target.value)} className={inputCls} aria-label="Search" data-testid="auto-search">
                {options.searches.map((s) => <option key={s.key} value={s.key}>{s.label}{s.key === recommendedSearch(options) ? ' (default)' : ''}</option>)}
            </select>
            {picked && <span className="block text-2xs text-fg-5 mt-0.5">{picked.what}</span>}
        </label>
    );
}

const whole = (n) => Number(n).toLocaleString('en-IN');

/**
 * The limit of a search of every combination: the most combinations one structure may have. One setting, saved on the
 * server for every later run (`onSave(number)`, null = back to the default; it throws the server's refusal). `over` = the
 * run's structures with more than it; `opened` = the limit of the run shown on the page, when it had another one.
 */
export function SweepLimit({ limit, over = [], opened = null, onSave }) {
    const [text, setText] = useState(null);   // what is being typed; null = the saved one
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);
    const typed = text !== null && text.trim() !== '' && Number(text) !== limit.value;
    const save = async (v) => {
        setSaving(true); setError(null);
        try { await onSave(v); setText(null); } catch (e) { setError(e.response?.data?.error || e.message); }
        setSaving(false);
    };
    return (
        <div className="mt-2 text-xs" data-testid="auto-limit">
            <label className="text-fg-4 block">Combinations per structure, at most
                <span className="mt-1 flex gap-1.5">
                    <input type="number" min={limit.least} max={limit.most} value={text ?? limit.value} disabled={saving}
                        onChange={(e) => { setText(e.target.value); setError(null); }} onKeyDown={(e) => { if (e.key === 'Enter' && typed) { e.preventDefault(); save(Number(text)); } }}
                        className="w-full bg-slate-800 border border-line rounded p-1.5 text-fg-2" />
                    <button type="button" disabled={saving || !typed} onClick={() => save(Number(text))}
                        className="px-2.5 rounded border border-line bg-slate-800 text-fg-3 hover:text-fg disabled:opacity-40">Save</button>
                </span>
            </label>
            <span className="block text-2xs text-fg-5 mt-0.5">
                {limit.mine === null
                    ? `default · ${whole(limit.least)} to ${whole(limit.most)}`
                    : <span className="text-warning">yours{limit.mine === limit.default ? '' : <> · <button type="button" disabled={saving} onClick={() => save(null)} className="underline">back to {whole(limit.default)}</button></>}</span>}
                {typed && <span className="text-warning"> · not saved: a run started now uses {whole(limit.value)}</span>}
                {!typed && opened && opened !== limit.value ? ` · the run shown here had ${whole(opened)}` : ''}
            </span>
            {error && <span role="alert" className="block text-2xs text-danger">{error}</span>}
            {limit.error && <span className="block text-2xs text-warning">{limit.error}</span>}
            {overTexts(over).map((t) => <span key={t} className={`block text-2xs ${over.length ? 'text-warning' : 'text-fg-5'}`}>{t}</span>)}
        </div>
    );
}

/** The search's own numbers, each the mode's default or yours. `budget` holds only what was changed. */
export function SearchNumbers({ options, search, budget, onChange }) {
    const plan = searchOf(options, search)?.plan;
    if (!plan) return null;
    return (
        <div className="mt-2" data-testid="auto-search-numbers">
            <div className="text-2xs text-fg-4 mb-1">Search rounds ({searchOf(options, search).label})</div>
            <div className="grid grid-cols-2 gap-2">
                {Object.entries(options.planKeys).map(([k, r]) => {
                    const mine = budget[k] !== undefined && budget[k] !== '' && Number(budget[k]) !== plan[k];
                    return (
                        <label key={k} className="text-fg-5 text-2xs">{r.what}
                            <input type="number" min={r.least} max={r.most} value={budget[k] ?? plan[k]} aria-label={r.what}
                                onChange={(e) => onChange(k, e.target.value === '' ? '' : Number(e.target.value))}
                                className="w-full mt-0.5 bg-slate-800 border border-line rounded p-1 text-fg-2" />
                            {mine
                                ? <span className="text-3xs text-warning">yours · <button type="button" onClick={() => onChange(k, undefined)} className="underline">back to {plan[k]}</button></span>
                                : <span className="text-3xs">default · {r.least} to {r.most}</span>}
                        </label>
                    );
                })}
            </div>
        </div>
    );
}

