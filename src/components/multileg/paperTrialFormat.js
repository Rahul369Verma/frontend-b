/**
 * The PAPER-twin trial and the Auto expiry-day check, in words (user, 5-Dec-2026: "Auto can search the expiry-day
 * time; a pick is checked on recorded data and trialled on a PAPER twin first"). Pure.
 * Every fact is the server's: POST /api/multileg/deployments/:id/paper-trial (backend logic/multileg/twins.js
 * trialPlan) and /api/multileg/optimize/:jobId/…/expiry-check(s) (backend logic/multileg/autoExpiryCheck.js).
 */
import { inr } from '../viz/tokens';
import { planWords } from './dayplan/dayPlanModel.js';

/** Not trialled on a twin: size, name and signal settings have their own paths. */
const NOT_TRIAL = new Set(['lots', 'name', 'signal_params']);
/** The settings by day: not set = off (backend dayRules). */
const DAY_RULE = new Set(['expiry_entry_time', 'expiry_square_off', 'dte_plan']);

/** The settings a trial puts on the twin, from the LIVE edit's dry run (its `changes`): settings only. */
export function trialSetFromChanges(changes = []) {
    const set = {};
    for (const c of changes || []) if (c && c.key && !NOT_TRIAL.has(c.key)) set[c.key] = c.after ?? null;
    return set;
}

/** The changes of that dry run a trial leaves out (lots, name, signal settings), by key. */
export const notTrialled = (changes = []) => (changes || []).filter((c) => c && NOT_TRIAL.has(c.key)).map((c) => c.key);

/** One value in words: not set → 'off' for the settings by day, 'not set' otherwise. */
export function trialValue(key, v) {
    if (v == null || v === '') return DAY_RULE.has(key) ? 'off' : 'not set';
    if (key === 'dte_plan') return planWords(v) ? `(${planWords(v)})` : 'off';
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

/** "expiry_entry_time: off → 10:30 (LIVE keeps off)" */
export const trialChangeLine = (c) => `${c.key}: ${trialValue(c.key, c.before)} → ${trialValue(c.key, c.after)} (LIVE keeps ${trialValue(c.key, c.live)})`;

/** "skip_gap_pct: LIVE 1, PAPER not set" */
export const otherDifferenceLine = (d) => `${d.key}: LIVE ${trialValue(d.key, d.live)}, PAPER ${trialValue(d.key, d.paper)}`;

/** Where the trial goes, in words. */
export function trialTwinLine(plan) {
    const t = plan && plan.twin;
    if (!t) return null;
    if (t.created && !t.id) return `No PAPER twin yet: “${t.name}” is made from the LIVE settings first, then the change goes on it.`;
    if (t.created) return `Made the PAPER twin “${t.name}” from the LIVE settings and put the change on it.`;
    return `On its PAPER twin “${t.name}”.`;
}

/** The expiry-day trial of an Auto champion: its two keys (a square-off it does not set is cleared: its pick exits at its every-day time). */
export function championTrialSet(sp = {}) {
    return { expiry_entry_time: sp.expiry_entry_time || null, expiry_square_off: sp.expiry_square_off || null };
}

/** The champion's expiry-day time when it picked one ('' is Auto's "off"), else null. */
export const championExpiryTime = (ch) => {
    const t = ch && ch.structure_params && ch.structure_params.expiry_entry_time;
    return t ? String(t) : null;
};

/** The LIVE deployments its pick can be trialled for: the same structure on the same index. */
export function liveFor(deployments = [], ch) {
    return (deployments || []).filter((d) => d && d.trade_mode === 'LIVE' && ch && d.symbol === ch.symbol && d.template === ch.template);
}

const signed = (v) => (v == null ? '—' : inr(v, { dp: 0, sign: true }));
const pairText = (p) => (p ? `${p.entry} → ${p.exit}` : '—');
const dayText = (d) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '?');

/**
 * A champion's check in words: { recorded, judged, warn } — the recorded days inside the Auto range (in-sample: real
 * prices for days the run saw on modelled ones) and the held-out verdict on the expiry days after it.
 */
export function checkLines(check) {
    if (!check) return null;
    const ins = check.inSample, j = check.judged;
    const rule = pairText(check.rule), base = pairText(check.baseline);
    const to = check.chosenOn && check.chosenOn.to;
    let recorded;
    if (!ins) recorded = null;
    else if (!ins.days) recorded = `No recorded expiry day falls inside the Auto range${to ? ` (to ${dayText(to)})` : ''}: the recordings start on 15 Sep 2026.`;
    else recorded = `On the recorded quotes, ${ins.days} expiry day(s) inside the Auto range: ${rule} made ${signed(ins.ruleNet)}, ${base} made ${signed(ins.baseNet)} — ${signed(ins.diff)} (better on ${ins.won ?? 0}, worse on ${ins.lost ?? 0}).`;
    const judged = j ? `Judged on the expiry days after ${to ? dayText(to) : 'the Auto range'}: ${j.days} so far${j.minDays ? ` (${j.minDays} needed for a verdict)` : ''}${j.days ? `, ${signed(j.diff)} against ${base}` : ''}.` : null;
    const warn = (ins && ins.days && ins.diff < 0) || check.verdict === 'fails'
        ? `On the recorded quotes it did worse than ${base} — the modelled prices favoured it, the real ones did not.`
        : null;
    return { recorded, judged, warn };
}
