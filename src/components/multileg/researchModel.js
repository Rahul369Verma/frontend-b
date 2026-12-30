/**
 * The Research tab's pure helpers (ResearchTab.jsx): a verdict's words and colour, the key made from a title,
 * a finished study's table columns, the active / paused / archived groups, and the new-experiment form turned
 * into the server's body. The server checks everything again (backend logic/services/research.js validate()).
 */
import { draftErrors as expiryDaysErrors, paramsOf as expiryDaysParams, ruleOf as expiryDaysRule } from './research/expiryDaysModel.js';

/** StatusBadge level of a verdict — the badge carries an icon and the word too, never colour alone. */
export const VERDICT_LEVEL = Object.freeze({ holds: 'good', fails: 'critical', mixed: 'warning', 'too early': 'info', error: 'critical', archived: 'info' });
const VERDICT_TEXT = Object.freeze({ holds: 'holds', fails: 'fails', mixed: 'mixed', 'too early': 'too early', error: 'run failed', archived: 'archived' });
export const verdictText = (v) => (v ? VERDICT_TEXT[v] || String(v) : 'not run yet');

/** 'SENSEX straddle at 10:30!' -> 'sensex-straddle-at-10-30' (the server's key: 3–80 of a–z, 0–9, '-'). */
export function slugOf(title) {
    return String(title || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

const COLUMN_LABEL = Object.freeze({ cell: 'Setup', idea: 'Idea', outcome: 'Outcome', days: 'Days', heldOut: 'Held out', inSample: 'In sample' });
const COUNT_KEYS = new Set(['days', 'n', 'trades', 'stops', 'events', 'cells']);
/**
 * A finished study's table: every key any row has, first-seen order. A number is rupees unless its key counts
 * something (days, trades …). 'at1030' reads 'Entry 10:30'.
 */
export function archivedColumns(rows) {
    if (!Array.isArray(rows) || !rows.length) return [];
    const keys = [];
    for (const r of rows) for (const k of Object.keys(r || {})) if (!keys.includes(k)) keys.push(k);
    return keys.map((k) => {
        const numeric = rows.some((r) => typeof r?.[k] === 'number');
        const count = numeric && COUNT_KEYS.has(k);
        const at = /^at(\d{2})(\d{2})$/.exec(k);
        return { key: k, header: COLUMN_LABEL[k] || (at ? `Entry ${at[1]}:${at[2]}` : k), money: numeric && !count, count };
    });
}

/** Active, then paused, then the finished and archived — empty groups left out. */
export function groupExperiments(list = []) {
    const g = { active: [], paused: [], archived: [] };
    for (const x of list) {
        const id = x.kind === 'archived' || x.status === 'archived' ? 'archived' : x.status === 'paused' ? 'paused' : 'active';
        g[id].push(x);
    }
    return [
        { id: 'active', label: 'Active', items: g.active },
        { id: 'paused', label: 'Paused', items: g.paused },
        { id: 'archived', label: 'Finished studies and archived experiments', items: g.archived },
    ].filter((x) => x.items.length);
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const VIEW_WORDS = Object.freeze({ all: 'every day', expiry: 'expiry days', preExpiry: 'days before expiry', other: 'days that are not expiry days' });

/** What the form still needs, in words (the same rules as the server's validate()). */
export function experimentDraftErrors(d = {}) {
    const e = [];
    if (!String(d.title || '').trim()) e.push('a title');
    if (!/^[a-z0-9][a-z0-9-]{2,79}$/.test(String(d.key || ''))) e.push('a key of 3–80 lower-case letters, digits or dashes');
    if (!ISO_DAY.test(String(d.chosenTo || ''))) e.push('the last day it was chosen on');
    if (d.chosenFrom && ISO_DAY.test(String(d.chosenTo || '')) && d.chosenFrom > d.chosenTo) e.push('a "chosen on" start before its end');
    if (d.kind === 'timing-day') {
        if (!d.deploymentId) e.push('a deployment');
        if (!HHMM.test(String(d.ruleEntry || '')) || !HHMM.test(String(d.ruleExit || '')) || d.ruleEntry >= d.ruleExit) e.push('the rule: an entry before its exit');
        if (!HHMM.test(String(d.baseEntry || '')) || !HHMM.test(String(d.baseExit || '')) || d.baseEntry >= d.baseExit) e.push('the baseline: an entry before its exit');
        if (d.ruleEntry === d.baseEntry && d.ruleExit === d.baseExit) e.push('a rule different from the baseline');
        if (d.replayFrom && !ISO_DAY.test(String(d.replayFrom))) e.push('a replay start as a date');
    } else if (d.kind === 'stop-anatomy') {
        if (!d.symbol) e.push('an index');
        if (d.legSlX !== '' && d.legSlX != null && !(Number(d.legSlX) > 1)) e.push('a leg stop above 1×');
    } else if (d.kind === 'reversal-patterns') {
        if (!Array.isArray(d.revIndices) || !d.revIndices.length) e.push('at least one index');
        if (!ISO_DAY.test(String(d.revFrom || ''))) e.push('the first day to study, as a date');
        if (!HHMM.test(String(d.revEntry || '')) || !HHMM.test(String(d.revEnd || '')) || d.revEntry >= d.revEnd) e.push('an entry before the end');
        if (!(Number.isInteger(Number(d.revLots)) && Number(d.revLots) >= 2 && Number(d.revLots) <= 50)) e.push('2–50 lots ("book half" books half of them)');
        for (const [k, w] of [['revGood', 'a good-morning profit'], ['revGive', 'a give-back share']]) if (!(Number(d[k]) > 0 && Number(d[k]) < 100)) e.push(`${w} between 0 and 100%`);
        if (ISO_DAY.test(String(d.revFrom || '')) && ISO_DAY.test(String(d.chosenTo || '')) && d.chosenTo < d.revFrom) e.push('a "chosen on" end after the first day studied');
    } else if (d.kind === 'expiry-days') {
        e.push(...expiryDaysErrors(d.days, ISO_DAY.test(String(d.chosenTo || '')) ? d.chosenTo : null));
    } else {
        e.push('a kind');
    }
    return e;
}

/** The indices whose options the server stores (backend src/domain/data/indexOptionMarks.js). */
export const REVERSAL_INDICES = Object.freeze(['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'SENSEX', 'BANKEX']);

/**
 * A reversal study's settings as the server ran them (result.settings), each marked "yours" or "default". The server
 * owns the defaults (backend logic/multileg/reversalStudy.js) and saves them with the result (result.defaults): a
 * setting is yours when it differs from them, so a value the experiment only wrote down unchanged (the seeded one
 * lists the defaults) reads "default". A result saved before the defaults went with it falls back to the params.
 */
export function reversalSettingsRows(settings, params = {}, defaults = null) {
    if (!settings) return [];
    const norm = (k, v) => JSON.stringify(k === 'indices' && Array.isArray(v) ? [...v].sort() : (v ?? null));
    const isYours = (k) => (defaults ? norm(k, settings[k]) !== norm(k, defaults[k]) : Object.prototype.hasOwnProperty.call(params || {}, k));
    const text = (k, v) => {
        if (Array.isArray(v)) return v.map((x) => (Array.isArray(x) ? `${x[0]}%→${x[1]}%` : x)).join(', ');
        if (['goodPct', 'givePct', 'featurePct'].includes(k)) return `${v}%`;
        if (k === 'to') return v || 'yesterday';
        return String(v);
    };
    const LABEL = {
        indices: 'Indices', from: 'From', to: 'To', entry: 'Entry', end: 'End', lots: 'Lots', checks: 'Checks', goodPct: 'Good morning ≥', givePct: 'Gave back ≥',
        bookAt: 'Book half at', trail: 'Trailing locks (arm → keep)', closeAt: 'Close at', entries: 'Other entries', featureFrom: 'Features from', featureTo: 'Features to',
        featurePct: 'Features when profit ≥', shuffles: 'Shuffles for p',
    };
    return Object.keys(LABEL).filter((k) => k in settings || k === 'to').map((k) => ({
        key: k, label: LABEL[k], value: text(k, settings[k]), yours: isYours(k),
    }));
}

/** The POST body for the form (the rule's words written for it when left empty). */
export function draftToBody(d, dep = null, daysForm = null) {
    const body = {
        key: String(d.key || '').trim(), title: String(d.title || '').trim(), question: d.question || '', notes: d.notes || '',
        kind: d.kind, schedule: d.schedule === 'manual' ? 'manual' : 'weekly',
        chosenOn: { from: d.chosenFrom || null, to: d.chosenTo },
    };
    if (d.kind === 'timing-day') {
        body.params = {
            deploymentId: d.deploymentId, ...(dep && dep.name ? { deploymentName: dep.name } : {}),
            view: d.view || 'all', rule: { entry: d.ruleEntry, exit: d.ruleExit }, baseline: { entry: d.baseEntry, exit: d.baseExit },
            ...(d.replayFrom ? { replayFrom: d.replayFrom } : {}),
        };
        body.rule = String(d.rule || '').trim()
            || `Enter at ${d.ruleEntry} and exit at ${d.ruleExit} on ${VIEW_WORDS[d.view || 'all']}, against ${d.baseEntry} → ${d.baseExit}.`;
    } else if (d.kind === 'expiry-days') {
        body.params = expiryDaysParams(d.days, daysForm?.defaults);
        body.rule = String(d.rule || '').trim() || expiryDaysRule(d.days, daysForm?.ways);
    } else if (d.kind === 'reversal-patterns') {
        body.params = {
            indices: [...d.revIndices], from: d.revFrom, entry: d.revEntry, end: d.revEnd, lots: Number(d.revLots),
            goodPct: Number(d.revGood), givePct: Number(d.revGive),
        };
        body.rule = String(d.rule || '').trim()
            || `The booking, trailing or early-close rule that did best on the chosen days, against holding the ${d.revEntry} straddle to ${d.revEnd} (${d.revIndices.join(', ')}; ${d.revLots} lots, after charges).`;
    } else {
        const x = d.legSlX === '' || d.legSlX == null ? null : Number(d.legSlX);
        body.params = { symbol: d.symbol, leg_sl_x: x, mode: d.mode || null };
        body.rule = String(d.rule || '').trim()
            || `A short leg is bought back at ${x ? `${x}×` : 'its own multiple of'} its entry premium (${d.symbol}${d.mode ? `, ${d.mode}` : ''}); it holds if the stops save more than they cost.`;
    }
    return body;
}
