/**
 * Each day before expiry with its own settings (dte_plan; user, 25-Dec-2026: "can have settings for each day"): the
 * Builder's editor, used for a new strategy and for a running deployment's Edit alike. A row is a day (or a range) by
 * trading days to expiry; an empty box is the every-day value, shown greyed in it. The server lists what a row may set
 * and refuses a wrong plan (GET /multileg/day-plan, backend logic/multileg/dayRules.js).
 *
 * Under it, what the day-by-day study says about this index and structure (Research → "Each day before expiry on its
 * own"): what every day made on the days it was chosen on and on the later ones, and a button that switches off the days
 * that lost. It only fills the rows: nothing changes until the settings are saved.
 */
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../../config/api.js';
import { inr, pnlTone } from '../../viz/tokens';
import { daysTitle, daysWords } from '../expiryDayFormat.js';
import { planRows, readDay, addRow, removeRow, setValue, withPlan, columnsOf, valueProblem, rowWords, withoutLostDays, lostStillOn } from './dayPlanModel.js';

const box = 'w-full bg-slate-800 border rounded px-1 py-0.5 text-fg-2 disabled:opacity-40';
const small = 'px-2 py-0.5 rounded border border-line bg-slate-800 text-2xs text-fg-3 hover:text-fg disabled:opacity-40';
const QUICK = ['0', '1', '2', '3', '4', '5+'];
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** One setting of one day. */
function Cell({ field, row, everyDay, onChange }) {
    const v = row.set[field.key];
    const label = `${upper(field.label)}${field.unit ? ` (${field.unit})` : ''}, ${daysWords(row.days)}`;
    const off = row.set.trade === false;
    if (field.kind === 'switch') {
        return (
            <select aria-label={label} value={off ? 'no' : 'yes'} onChange={(e) => onChange(e.target.value === 'no' ? false : null)} className={`${box} border-line`}>
                <option value="yes">trades</option>
                <option value="no">no trade</option>
            </select>
        );
    }
    const wrong = valueProblem(field, v);
    const input = (
        <input type={field.kind === 'time' ? 'time' : 'number'} step={field.kind === 'time' ? undefined : 'any'} value={v ?? ''} disabled={off} aria-label={label} aria-invalid={!!wrong}
            title={wrong ? `Must be ${wrong}` : `${v == null ? `Empty: the every-day value${everyDay != null && everyDay !== '' ? ` (${everyDay})` : ''}` : 'Yours for these days'} · ${field.range}`}
            placeholder={everyDay != null && everyDay !== '' ? String(everyDay) : 'off'}
            onChange={(e) => onChange(e.target.value === '' ? null : field.kind === 'time' ? e.target.value : Number(e.target.value))}
            className={`${box} ${wrong ? 'border-danger' : v == null ? 'border-line' : 'border-info/60'}`} />
    );
    // a browser shows no placeholder in an empty time box: its every-day time goes under it
    return field.kind === 'time' && v == null && !off ? <>{input}<span className="block text-fg-5">{everyDay || 'every-day time'}</span></> : input;
}

/** What the study found for this index and structure, day by day. */
function StudyAdvice({ study, plan, onApply, note }) {
    if (!study) return null;
    if (!study.ok) return <p className="text-3xs text-fg-5" data-testid="day-plan-study">The day-by-day study says nothing here: {study.why}. It is on the Research tab.</p>;
    const lost = study.rows.filter((r) => r.lost), S = study.settings, on = lostStillOn(plan, study.plan);
    const Money = ({ s }) => (s.n ? <><span className={pnlTone(s.net)}>{inr(s.net, { dp: 0, sign: true })}</span> <span className="text-fg-5">/ {s.n}</span></> : <span className="text-fg-5">—</span>);
    return (
        <details className="text-2xs text-fg-4" data-testid="day-plan-study">
            <summary className="cursor-pointer">What the study found for {study.u.join(' + ')}, day by day{lost.length ? <span className="text-warning"> · {lost.length} kind{lost.length === 1 ? '' : 's'} of day lost</span> : ''}</summary>
            <table className="w-full mt-1 text-3xs">
                <thead><tr className="text-fg-5 text-left"><th className="font-normal">Entered</th><th className="font-normal text-right">Up to {study.chosenTo} / days</th><th className="font-normal text-right">After it / days</th></tr></thead>
                <tbody>
                    {study.rows.map((r) => (
                        <tr key={r.days} className="border-t border-line-0">
                            <td>{upper(r.label)}{r.lost && <span className="text-danger"> lost</span>}{r.few && <span className="text-fg-5"> too few days to say</span>}</td>
                            <td className="text-right tabular-nums"><Money s={r.chosen} /></td>
                            <td className="text-right tabular-nums"><Money s={r.judged} /></td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="mt-1 text-3xs text-fg-5">
                {upper(study.structure)} at {S.entry}, leg stop {S.leg_sl_x}×, structure stop {S.sl_x_credit == null ? 'off' : `${S.sl_x_credit}×`}, target {S.tp_pct_credit == null ? 'off' : `${S.tp_pct_credit}%`}, square-off {S.square_off}, {S.lots} lot{S.lots === 1 ? '' : 's'}, after charges.
                {study.verdict ? ` Leaving out the days that lost, on every index of the study: ${inr(study.verdict.diff, { dp: 0, sign: true })} on ${study.verdict.days} later index-days (${study.verdict.verdict}).` : ''}
            </p>
            {on.length > 0 && <button type="button" className={`${small} mt-1`} onClick={() => onApply(study.plan)}>Switch those days off here</button>}
            {lost.length > 0 && !on.length && !note && <p className="mt-1 text-3xs text-fg-5">Those days take no trade here already.</p>}
            {note && <p className="mt-1 text-3xs text-warning" role="status">{note}</p>}
        </details>
    );
}

export default function DayPlanEditor({ params, setParams, symbol, template, help = null }) {
    const [info, setInfo] = useState({ key: null, data: null, err: null });
    const [text, setText] = useState('');
    const [error, setError] = useState(null);
    const [note, setNote] = useState(null);
    const delta = String(symbol || '').startsWith('DELTA:');
    const key = delta || !template ? null : `${symbol}|${template}`;
    useEffect(() => {
        if (!key) return undefined;
        let alive = true;
        axios.get(`${API_URL}/multileg/day-plan`, { params: { symbol, template }, timeout: 20000 })
            .then((r) => { if (alive) setInfo({ key, data: Array.isArray(r.data?.fields) ? r.data : null, err: Array.isArray(r.data?.fields) ? null : 'this server does not list them' }); })
            .catch((e) => { if (alive) setInfo({ key, data: null, err: e?.response?.data?.error || e.message }); });
        return () => { alive = false; };
    }, [key, symbol, template]);

    const plan = params.dte_plan, rows = planRows(plan);
    const change = (fn) => { setError(null); setParams((p) => withPlan(p, fn(p.dte_plan || {}))); };
    const add = (d) => {
        const r = readDay(d, plan);
        setError(r.error || null);
        if (r.days) { change((x) => addRow(x, r.days)); setText(''); }
    };
    const apply = (advice) => {
        const { plan: next, kept } = withoutLostDays(plan, advice);
        setParams((p) => withPlan(p, next));
        setNote(kept.length ? `Left as they are, because a row of yours covers part of them: ${kept.map(daysWords).join('; ')}.` : 'Switched off above. Backtest it, then save.');
    };
    if (delta && !rows.length) return null;     // Delta lists an expiry every day: there is nothing to tell apart
    const data = info.key === key ? info.data : null;
    const cols = data ? columnsOf(data.fields, params) : [];
    return (
        <fieldset className="col-span-2 min-w-0 border border-line/60 rounded p-2 space-y-2" data-testid="day-plan">
            <legend className="px-1 text-fg-4">Settings by day to expiry{help}</legend>
            <p className="text-3xs text-fg-5" data-testid="day-plan-now">
                {rows.length ? 'On these days the values below stand in for the every-day ones. An empty box keeps the every-day value shown in it.' : 'Off (the default): every day uses the settings above. Add a day to give it its own times, stops and target, or no trade.'}
                {' '}Counted in trading days: 0 is the expiry day, 1 the day before.
            </p>
            {delta && <p className="text-3xs text-warning">Not used on Delta: it lists an expiry every day.</p>}
            {rows.length > 0 && cols.length > 0 && (
                <ul className="space-y-1.5">
                    {rows.map((r) => (
                        <li key={r.days} className="border-t border-line-0 pt-1.5 text-3xs">
                            <div className="flex items-center gap-2">
                                <span className="flex-1 min-w-0 text-2xs text-fg-2">{daysTitle(r.days)}</span>
                                {cols.filter((f) => f.kind === 'switch').map((f) => <span key={f.key} className="w-20"><Cell field={f} row={r} onChange={(v) => change((x) => setValue(x, r.days, f.key, v))} /></span>)}
                                <button type="button" className={small} aria-label={`Remove ${daysWords(r.days)}`} onClick={() => change((x) => removeRow(x, r.days))}>Remove</button>
                            </div>
                            <div className="mt-1 grid grid-cols-2 sm:grid-cols-3 gap-x-2 gap-y-1">
                                {/* a day off shows only the values it keeps for when it trades again */}
                                {cols.filter((f) => f.kind !== 'switch' && (r.set.trade !== false || r.set[f.key] != null)).map((f) => (
                                    <div key={f.key} className="min-w-0" title={f.range}>
                                        <span className="block truncate text-fg-5">{upper(f.label)}{f.unit ? ` ${f.unit}` : ''}</span>
                                        <Cell field={f} row={r} everyDay={params[f.key]} onChange={(v) => change((x) => setValue(x, r.days, f.key, v))} />
                                    </div>
                                ))}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {rows.length > 0 && !cols.length && <ul className="text-3xs text-fg-3 list-disc pl-4">{rows.map((r) => <li key={r.days}>{daysTitle(r.days)}: {rowWords(r.set)}</li>)}</ul>}
            {info.key === key && info.err && <p className="text-3xs text-danger" role="alert">The settings a day may have could not be read: {info.err}</p>}
            {data && (
                <div className="flex flex-wrap items-center gap-1">
                    <span className="text-3xs text-fg-5">Add</span>
                    {QUICK.filter((d) => readDay(d, plan).days).map((d) => <button key={d} type="button" className={small} onClick={() => add(d)}>{daysTitle(d)}</button>)}
                    <input value={text} onChange={(e) => { setText(e.target.value); setError(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(text); } }}
                        placeholder="e.g. 2-4" aria-label="Another day to expiry" className="w-16 bg-slate-800 border border-line rounded px-1.5 py-0.5 text-2xs text-fg-2" />
                    <button type="button" className={small} onClick={() => add(text)}>Add</button>
                </div>
            )}
            {error && <p role="alert" className="text-2xs text-danger">{error}</p>}
            {data?.intraday === false && <p className="text-3xs text-fg-5">This structure is held over days, so a day may only change its entry: whether it trades, its time and its gap rule.</p>}
            {data && <StudyAdvice study={data.study} plan={plan} onApply={apply} note={note} />}
        </fieldset>
    );
}
