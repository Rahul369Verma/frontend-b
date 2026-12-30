/**
 * The settings by day to expiry (dte_plan) as the editor's rows (DayPlanEditor.jsx). Pure. The server owns the rule and
 * the ranges (backend logic/multileg/dayRules.js: GET /multileg/day-plan lists what a row may set; a save, an edit, a
 * deploy and a backtest refuse a wrong one).
 *
 *   dte_plan = { "<days>": { trade?, entry_time?, square_off?, skip_gap_pct?, leg_sl_x?, … }, … }
 *   <days>   = trading days to the expiry of the contract it trades: "0" the expiry day, "1", "2-4", "5+"
 * A value a row leaves out, and a day no row covers, keep the every-day setting.
 */
import { parseDays, daysWords, daysOverlap } from '../expiryDayFormat.js';

const isSet = (v) => v !== undefined && v !== null && v !== '';

/** The plan's rows in day order; a key the server would refuse is kept, last, so it can be seen and removed. */
export function planRows(plan) {
    if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return [];
    const at = (k) => parseDays(k)?.from ?? Infinity;
    return Object.keys(plan).map((days) => ({ days, set: plan[days] || {} })).sort((a, b) => at(a.days) - at(b.days));
}

/** What is typed as a day → { days } or { error } in words (not a day, or one a row already covers). */
export function readDay(text, plan = {}) {
    const days = String(text || '').trim().replace(/\s*[–-]\s*/, '-').replace(/\s+/g, '');
    if (!parseDays(days)) return { error: `${days ? `“${text}” is not a day to expiry. ` : ''}Type a number of trading days (0 = the expiry day), a range like 2-4, or 5+` };
    const taken = Object.keys(plan || {}).find((k) => daysOverlap(k, days));
    return taken ? { error: `${taken === days ? daysWords(days) : `${daysWords(days)}: ${daysWords(taken)}`} already has a row` } : { days };
}

/** The settings with the plan changed; an empty plan takes the key away (every day the same, as before). */
export function withPlan(params, plan) {
    const out = { ...params };
    if (plan && Object.keys(plan).length) out.dte_plan = plan; else delete out.dte_plan;
    return out;
}
export const addRow = (plan, days, set = {}) => ({ ...(plan || {}), [days]: set });
export function removeRow(plan, days) {
    const out = { ...(plan || {}) };
    delete out[days];
    return out;
}
/** One value of a row; '' or null takes it out: the every-day value holds again. */
export function setValue(plan, days, key, value) {
    const set = { ...((plan || {})[days] || {}) };
    if (isSet(value)) set[key] = value; else delete set[key];
    return { ...(plan || {}), [days]: set };
}

/** The settings worth a column: always when to enter and leave, and each stop or target these settings use or a row sets. */
export function columnsOf(fields = [], params = {}) {
    const rows = planRows(params.dte_plan);
    const always = new Set(['trade', 'entry_time', 'square_off', 'skip_gap_pct']);
    return fields.filter((f) => always.has(f.key) || isSet(params[f.key]) || rows.some((r) => isSet(r.set[f.key])));
}

/** What is wrong with a number typed in a row, in the server's words, or null. */
export function valueProblem(field, v) {
    if (!isSet(v) || field.kind !== 'number') return null;
    const n = Number(v);
    const ok = Number.isFinite(n) && (field.above != null ? n > field.above : n >= field.min) && n <= field.max;
    return ok ? null : field.range;
}

/** One row in words ("no trade", "entry 11:00, leg stop 1.3×"), as the server says it. */
const WORDS = [['entry_time', 'entry '], ['square_off', 'square-off '], ['skip_gap_pct', 'no entry on a gap of ', '%'], ['leg_sl_x', 'leg stop ', '×'], ['sl_x_credit', 'structure stop ', '× credit'],
    ['tp_pct_credit', 'target ', '% of credit'], ['sl_pct_debit', 'structure stop ', '% of debit'], ['tp_pct_max_profit', 'target ', '% of max profit']];
export function rowWords(set = {}) {
    if (set.trade === false) return 'no trade';
    const parts = WORDS.filter(([k]) => isSet(set[k])).map(([k, before, unit = '']) => {
        if (k.startsWith('tp_') && Number(set[k]) === 0) return 'no target';
        if (k === 'skip_gap_pct' && Number(set[k]) === 0) return 'every opening gap';
        return `${before}${set[k]}${unit}`;
    });
    return parts.join(', ') || 'the every-day settings';
}
/** The plan in a line ("the expiry day: entry 11:00; 3+ days before expiry: no trade"), or null when there is none. */
export function planWords(plan) {
    const rows = planRows(plan);
    return rows.length ? rows.map((r) => `${daysWords(r.days)}: ${rowWords(r.set)}`).join('; ') : null;
}

/** A row that already takes no trade on every one of these days. */
const offAlready = (plan, days) => Object.keys(plan).some((k) => {
    const a = parseDays(k), b = parseDays(days);
    return plan[k]?.trade === false && !!a && !!b && a.from <= b.from && b.to <= a.to;
});
/** The study's days that lost and still trade here. */
export const lostStillOn = (plan, advice) => Object.keys(advice || {}).filter((days) => !offAlready(plan || {}, days));
/**
 * The study's days that lost, switched off on top of the plan as it is: a row for the same days keeps its values, days
 * another row covers are left to that row and named (unless that row takes no trade on them already).
 */
export function withoutLostDays(plan = {}, advice = {}) {
    let out = { ...(plan || {}) };
    const kept = [];
    for (const days of lostStillOn(out, advice)) {
        if (out[days]) { out = setValue(out, days, 'trade', false); continue; }
        if (Object.keys(out).some((k) => daysOverlap(k, days))) kept.push(days); else out = addRow(out, days, { trade: false });
    }
    return { plan: out, kept };
}
