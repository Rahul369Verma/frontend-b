/**
 * An audit of the two training engines without React (26-Dec-2026): the checks the container sent → groups, words, and how
 * much of its limit each one used. The rows are backend/python_engine/rl_env/nitro/validate_parity.py's: { name, metric,
 * value, threshold, bars, passed, note, about: 'engines' | 'indicators' | 'speed' }. `passed` null = nothing was judged.
 * The engines alone decide how an audit ended: no training uses the indicators written for JAX.
 */
import { num } from '../viz/tokens';
import { barsOf, count, formOf, isActive, profileLabel, readNumber, requestOf, stateOf } from './rlModel.js';

export const MADE_UP = { key: 'made_up', label: 'Made-up bars', what: '5,000 random bars, made on the spot. They need no data.' };

/** The bars and the settings an audit runs on: as in training, or on made-up bars. */
export const auditForm = (picks, known) => ({ ...formOf(picks, known), ...(picks.source === MADE_UP.key ? { source: MADE_UP.key } : {}), indicators: !!picks.indicators });

/** The numbers that count now: those of the indicators only while these are compared too. */
export const auditFields = (options, form) => (options?.audit || []).filter((f) => f.group !== 'indicators' || form.indicators);

/** The body of POST /api/rl/parity/start. Without days the audit makes its own bars. */
export function auditRequest(form, options) {
    const typed = Object.fromEntries(auditFields(options, form).filter((f) => String(form.numbers[f.key] ?? '').trim() !== '').map((f) => [f.key, readNumber(form.numbers[f.key])]));
    const about = { profile: form.profile, indicators: form.indicators, ...typed };
    if (form.source === MADE_UP.key) return about;
    const { symbol, source, series, bar_seconds, start_date, end_date, broker, dataSource } = requestOf({ ...form, numbers: {} }, options);
    return JSON.parse(JSON.stringify({ symbol, source, series, bar_seconds, start_date, end_date, broker, dataSource, ...about }));
}

/** What an audit ran on, in one line. */
export const auditedOn = (run) => (run.source === 'made up' ? '5,000 made-up bars' : barsOf({ ...run, modelName: null }));
/** … and how: "MTF Full, looks back 60 bars, Nitro on the processor". */
export const settingsOf = (run) => [run.profile && profileLabel(run.profile), run.windowSize && `looks back ${run.windowSize} bars`, `Nitro on ${run.card ? run.card.name : 'the processor'}`].filter(Boolean).join(', ');

const PLAYED = /^same_(rewards|observations|ends|moves)_(sessions|one_stretch)$/;
const PART = { rewards: 'What it was paid', observations: 'What it was shown', ends: 'When it was over', moves: 'The comparison itself' };
const MODES = [['sessions', 'Closed every day'], ['one_stretch', 'Positions kept overnight']];
/** "What it was paid"; an indicator keeps the name of its column. */
export const nameOfCheck = (name) => { const m = PLAYED.exec(name); return m ? PART[m[1]] : name; };

const matches = (r) => /match/.test(r.metric);
const small = (x) => (x === 0 ? '0' : Math.abs(x) < 1e-6 ? 'under 0.000001' : x.toLocaleString('en-IN', { maximumSignificantDigits: 2 }));

/** What was measured and what was allowed, in words: { value, limit }. */
export function measured(r) {
    if (!Number.isFinite(r.value) || r.metric === 'skip' || r.metric === 'not_run') return { value: '—', limit: '—' };
    if (matches(r)) return { value: `${num(r.value, 2)}% alike`, limit: `${num(r.threshold, 1)}% or more` };
    if (r.metric === 'different_bars') return { value: r.value ? `at ${count(r.value)} bar${r.value === 1 ? '' : 's'}` : 'nowhere', limit: 'nowhere' };
    if (r.metric === 'non_finite_count') return { value: r.value ? `${num(r.value, 0)} not a number` : 'every value is a number', limit: 'none' };
    return { value: small(r.value), limit: `up to ${small(r.threshold)}` };
}

/** The part of the allowed difference that was used: 0.42 = 42% of it. Null where nothing is allowed. */
export function usedOf(r) {
    if (r.passed === null || !Number.isFinite(r.value)) return null;
    if (matches(r)) return r.threshold < 100 ? (100 - r.value) / (100 - r.threshold) : null;
    return r.metric === 'max_abs_diff' && r.threshold > 0 ? r.value / r.threshold : null;
}

/** { label, tone, look }: `look` = worth a look, because it failed, came close or was not compared. */
export function stateOfCheck(r) {
    if (r.metric === 'not_run') return { label: 'Did not run', tone: 'danger', look: true };
    if (r.passed === null) return { label: 'Not compared', tone: 'warning', look: true };
    if (!r.passed) return { label: 'Differs', tone: 'danger', look: true };
    return usedOf(r) > 0.5 ? { label: 'Close to the limit', tone: 'warning', look: true } : { label: 'Alike', tone: 'success', look: false };
}

/** The checks by what they mean: both ways the engines were played ({ mode, label, bars, note, rows }), the indicators, the time. */
export function groupsOf(checks) {
    const of = (about) => (checks || []).filter((r) => r.about === about), engines = of('engines');
    return {
        engines, indicators: of('indicators'), speed: of('speed')[0] || null,
        modes: MODES.map(([mode, label]) => { const rows = engines.filter((r) => r.name.endsWith(`_${mode}`)); return { mode, label, rows, bars: rows[0]?.bars, note: rows[0]?.note }; }).filter((m) => m.rows.length),
    };
}

/** "72 of 74 alike, 1 differs, 1 not compared" */
export function sumOf(rows) {
    const differs = rows.filter((r) => r.passed === false).length, none = rows.filter((r) => r.passed === null).length;
    return [`${rows.length - differs - none} of ${rows.length} alike`, differs && `${differs} differ${differs === 1 ? 's' : ''}`, none && `${none} not compared`].filter(Boolean).join(', ');
}

/** How an audit ended: { words, tone, differs }, or null while it is going. */
export function verdictOf(run) {
    if (isActive(run)) return null;
    const r = run.result?.engines;
    if (run.status === 'completed' && !r) return { words: 'It ended without an answer', tone: 'warning', differs: false };
    if (!r || run.status !== 'completed') return { words: run.why || stateOf(run).label, tone: run.status === 'stopped' ? 'warning' : 'danger', differs: false };
    const all = r.alike + r.differ;
    return r.differ ? { words: `The engines differ in ${r.differ} of ${all} checks`, tone: 'danger', differs: true } : { words: `The engines are alike in all ${all} checks`, tone: 'success', differs: false };
}
