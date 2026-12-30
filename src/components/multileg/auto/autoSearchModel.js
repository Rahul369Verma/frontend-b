/**
 * Auto's day windows and its search, for the page (25-Dec-2026). The server owns the choices, their numbers and what a
 * test costs (GET /api/multileg/optimize/options, backend logic/multileg/autoSearch.js); this turns them into an estimate
 * and words. `options` null = a server without them: nothing is offered and nothing is sent.
 */
import { estimateStageSizes, structuresOf, formatDuration } from '../runProgress.js';
import { daysWords, parseDays } from '../expiryDayFormat.js';

export const ALL_DAYS = 'all';

const count = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');
const isDelta = (symbol) => /^DELTA:/i.test(String(symbol || ''));
const isSet = (v) => v !== undefined && v !== null && v !== '';

export const searchOf = (options, key) => (options?.searches || []).find((s) => s.key === key) || null;
/** The search a new run starts with: the one the server recommends. */
export const recommendedSearch = (options) => (options?.searches || []).find((s) => s.recommended)?.key || 'full';

/** The numbers a run follows: the mode's own with the run's (`budget`) in their place; null = every combination. */
export function planOf(options, search, budget = {}) {
    const plan = searchOf(options, search)?.plan;
    if (!plan) return null;
    return Object.fromEntries(Object.entries(plan).map(([k, v]) => [k, k !== 'parts' && isSet(budget[k]) ? Number(budget[k]) : v]));
}

/** The saved limit a search follows, or null: only a search of every combination has one, and only on a server that saves it. */
export const limitOf = (options, search) => (search === 'full' && options?.limit?.value ? options.limit : null);
/** A new run's budget: its level's numbers, what was changed of them, and the saved limit where it rules. */
export const budgetOf = (level, custom, limit) => ({ ...level, ...custom, ...(limit ? { sweepCap: limit.value } : {}) });
/** The run's structures with more combinations than the limit: [{ key, name, size, tested, left }], the biggest first. */
export const overLimit = ({ options, templates, density, entryStyle, limit }) => (
    limit ? structuresOf(templates, { density, entryStyle, gridSizes: options?.grids, noGate: options?.gridsNoGate, limit: limit.value }).over : []);

/** What a structure over the limit is tuned without. */
const GIVEN_UP = { min_ivp: 'the IV-percentile gate', use_signal_exit: 'the signal-exit switch' };
const withoutText = (keys) => (keys || []).map((k) => GIVEN_UP[k] || k).join(' and ');
/** What the limit means for the run the form describes: [text, …]. */
export function overTexts(over) {
    if (!over.length) return ['Every structure of this run fits: each is tuned in full.'];
    const groups = new Map();
    for (const x of over) {
        const how = x.left ? `Tuned without ${withoutText(x.left)}` : 'Not tuned at all, on their default settings';
        groups.set(how, [...(groups.get(how) || []), `${x.name} (${count(x.size)})`]);
    }
    return [...groups].map(([how, who]) => `${how}: ${who.join(', ')}.`);
}

/** The windows as the server keeps them: every day first; nothing chosen = every day. */
const ordered = (list) => (list.length ? [...list].sort((a, b) => (a === ALL_DAYS ? -1 : b === ALL_DAYS ? 1 : 0)) : [ALL_DAYS]);
export const toggleWindow = (list, w) => ordered(list.includes(w) ? list.filter((x) => x !== w) : [...list, w]);
export const sameWindows = (a, b) => ordered(a).join('|') === ordered(b).join('|');

/** The typed days: { window } or { error }. */
export function readWindow(text, list, max) {
    const w = String(text || '').trim().replace(/\s*[–-]\s*/, '-').replace(/\s+/g, '');
    if (!parseDays(w)) return { error: `${w ? `“${text}” is not a day to expiry. ` : ''}Type a number of trading days (0 = the expiry day), a range like 2-4, or 5+` };
    if (list.includes(w)) return { error: `${daysWords(w)} is already chosen` };
    if (list.length >= max) return { error: `At most ${max} choices in one run` };
    return { window: w };
}

/** The symbols whose days are not told apart. */
export const notByDay = (windows, symbols) => (windows.some((w) => w !== ALL_DAYS) ? symbols.filter(isDelta) : []);

const minutesADay = (symbol) => (isDelta(symbol) ? 1440 : /^MCX:/i.test(String(symbol)) ? 870 : 375);
/** Bars of a range on an average symbol: its weekdays less holidays (every day on Delta) at the session's length. */
export function barsOf({ from, to, resolution = 5, symbols = [] }) {
    const days = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1) || 0;
    const each = symbols.map((s) => (days * (isDelta(s) ? 1 : 0.68) * minutesADay(s)) / Math.max(1, Number(resolution) || 5));
    return each.reduce((a, n) => a + n, 0) / Math.max(1, each.length);
}

/**
 * The run the form describes: { tests, combinations, secs }. A strategy's history is worked out once per setting and
 * shared by the structures that ride it, so the time counts histories and tests apart. Downloading the candles, once per
 * run, is not in it.
 */
export function estimateRun({ options, budget, symbols, strategies, templates, entryStyle, windows, search, from, to, resolution }) {
    const limit = limitOf(options, search) && budget.sweepCap;
    const S = structuresOf(templates, { density: budget.gridDensity, entryStyle, gridSizes: options?.grids, noGate: options?.gridsNoGate, limit });
    const shape = { budget, symbols: symbols.length, strategies, ...S, entryStyle, windows: windows.length };
    const sizes = estimateStageSizes({ ...shape, plan: planOf(options, search, budget) }), all = estimateStageSizes(shape);
    const sum = (x) => x[1] + x[2] + x[3] + x[4];
    const costs = options?.costs;
    let secs = sum(sizes) / 30;   // a server that does not say what a test costs: about what a 12-core computer does
    if (costs?.workers) {
        const riders = (entryStyle === 'signal-only' ? templates.length : S.directional) * Math.max(1, windows.length);
        const histories = riders ? sizes[1] / riders + sizes[2] : 0;
        const sweep = costs.sweepMsPerBar ?? costs.testMsPerBar;   // step 3 shares most of its trades; an older server has one number
        secs = (barsOf({ from, to, resolution, symbols }) * (histories * costs.signalMsPerBar + (sum(sizes) - sizes[3]) * costs.testMsPerBar + sizes[3] * sweep)) / 1000 / costs.workers;
    }
    return { tests: sum(sizes), combinations: sum(all), secs };
}
/** "≈ 6,120 of 60,400 backtests · est. 35 min" */
export const estimateText = ({ tests, combinations, secs }) => `≈ ${count(tests)}${tests < combinations * 0.95 ? ` of ${count(combinations)}` : ''} backtests · est. ${formatDuration(secs)}`;

/** One finished stage: "S3 structure sweep: 1,512 of 28,832 combinations in 6 rounds → kept 4". */
export function stageText(s) {
    if (s.stage === 4) return `S4 ${s.name}: ${count(s.combos)} full tests${s.evidence ? ` (${count(s.evidence.backtests)} of them neighbours and finalists for the evidence)` : ''}${s.aiCalls ? ` · ${s.aiCalls} AI calls` : ''}`;
    const g = s.guided;
    return `S${s.stage} ${s.name}: ${count(s.combos)}${g?.skipped > 0 ? ` of ${count(g.possible)}` : ''} ${g ? 'combinations' : 'combos'}${g ? ` in ${g.rounds} round${g.rounds === 1 ? '' : 's'}` : ''} → kept ${s.kept ?? 0}`;
}

/** Structures over the limit in a full search, and what was left out, each said once: [text, …]. */
export const leftOutTexts = (stages, nameOf = (k) => k, shortSym = (s) => s) => [...new Set((stages || []).flatMap((s) => s.notSwept || []).map((x) => {
    const who = `${nameOf(x.template)} on ${shortSym(x.symbol)}`;
    const said = Number(/> (\d+) combos/.exec(x.why || '')?.[1]);   // a run from before 30-Dec-2026 has its limit in the sentence only
    const why = x.combinations ? `${count(x.combinations)} combinations, over the limit of ${count(x.limit)}`
        : said ? `more combinations than the run’s limit of ${count(said)}` : `its grid is over the budget (${x.why})`;
    return x.all ? `${who} was not tuned at all: ${why}` : `${who} was tuned without ${withoutText(x.leftOut)}: ${why}`;
}))];

export const windowOf = (row) => row?.window || ALL_DAYS;
/** A result's day windows with how many finalists each has, or null when it searched every day only. */
export function resultWindows(result) {
    const W = result?.windows;
    if (!W?.asked) return null;
    return W.asked.map((w) => ({ w, label: W.labels?.[w] || daysWords(w), n: (result.champions || []).filter((c) => windowOf(c) === w).length }));
}

/** A finalist's settings without the days that lost in training: its own per-day settings kept, those days added. */
export const withoutLosingDays = (ch) => ({ dte_plan: { ...(ch.structure_params?.dte_plan || {}), ...ch.expiryDays.skip.plan } });

/** A run that was not started because others use the computer (optJobControl.js concurrencyRefusal), not one the resource guard stopped. */
export const waitsForTurn = (why) => /\bother Auto runs?\b/.test(String(why || ''));

/** What a listed run searched, when it was not every day and every combination: " · days: the expiry day, 2+ days before expiry · guided". */
export function runChoiceText(request, options = null) {
    const W = request?.day_windows || [], some = W.some((w) => w !== ALL_DAYS);
    const search = request?.search && request.search !== 'full' ? (searchOf(options, request.search)?.label || request.search).toLowerCase() : null;
    return `${some ? ` · days: ${W.map(daysWords).join(', ')}` : ''}${search ? ` · ${search} search` : ''}`;
}
