import { describe, it, expect } from 'vitest';
import { OPTIONS } from './autoOptions.fixture.js';
import {
    planOf, recommendedSearch, toggleWindow, sameWindows, readWindow, notByDay, barsOf, estimateRun, estimateText,
    stageText, leftOutTexts, resultWindows, withoutLosingDays, runChoiceText, waitsForTurn, limitOf, budgetOf, overLimit, overTexts,
} from './autoSearchModel.js';
import { daysWords, daysTitle, parseDays, daysOverlap } from '../expiryDayFormat.js';

const NIFTY = 'NSE:NIFTY50-INDEX';
const STRADDLE = { key: 'short_straddle', outlook: 'neutral', intraday: true }, SPREAD = { key: 'bull_put_spread', outlook: 'bullish' };
const BUDGET = { survivors1: 10, explore: 9, signalSamples: 100, survivors2: 10, champions: 5, sweepCap: 20000, gridDensity: 2 };
const run = (more = {}) => estimateRun({
    options: OPTIONS, budget: BUDGET, symbols: [NIFTY], strategies: 10, templates: [STRADDLE, SPREAD], entryStyle: 'both', windows: ['all'], search: 'full',
    from: '2025-01-01', to: '2025-12-31', resolution: '5', ...more,
});

describe('days to expiry in words (the same as the server)', () => {
    it('names a day, a range, an open end and every day', () => {
        const words = { 0: 'the expiry day', 1: 'the day before expiry', 2: '2 days before expiry', '0-1': 'the expiry day and the day before', '0-4': 'the last 5 days to expiry', '2-4': '2–4 days before expiry', '5+': '5+ days before expiry', '0+': 'every day', all: 'every day' };
        for (const [k, v] of Object.entries(words)) expect(daysWords(k)).toBe(v);
        expect(daysTitle('0')).toBe('The expiry day');
        expect(daysWords('tuesday')).toBe('tuesday');
    });
    it('reads only what the server reads, and sees two that share a day', () => {
        expect(parseDays('2-4')).toEqual({ from: 2, to: 4 });
        expect(parseDays('5+')).toEqual({ from: 5, to: Infinity });
        for (const bad of ['4-2', '-1', 'x', '', null, '61', '2 - 4']) expect(parseDays(bad)).toBeNull();
        expect(daysOverlap('0-2', '2+')).toBe(true);
        expect(daysOverlap('0-1', '2+')).toBe(false);
    });
});

describe('the day windows', () => {
    it('keeps every day first, and never none', () => {
        expect(toggleWindow(['all'], '0-1')).toEqual(['all', '0-1']);
        expect(toggleWindow(['0-1', '2+'], 'all')).toEqual(['all', '0-1', '2+']);
        expect(toggleWindow(['0-1'], '0-1')).toEqual(['all']);
        expect(sameWindows(['2+', 'all'], ['all', '2+'])).toBe(true);
    });
    it('reads typed days, or says what is wrong', () => {
        expect(readWindow(' 2 – 4 ', ['all'], 6)).toEqual({ window: '2-4' });
        expect(readWindow('tue', ['all'], 6).error).toMatch(/“tue” is not a day to expiry/);
        expect(readWindow('', ['all'], 6).error).toMatch(/^Type a number of trading days/);
        expect(readWindow('0', ['0'], 6).error).toMatch(/already chosen/);
        expect(readWindow('9', ['0', '1'], 2).error).toMatch(/At most 2/);
    });
    it('knows Delta has no days to tell apart', () => {
        expect(notByDay(['all', '0'], [NIFTY, 'DELTA:BTCUSD'])).toEqual(['DELTA:BTCUSD']);
        expect(notByDay(['all'], ['DELTA:BTCUSD'])).toEqual([]);
    });
});

describe('the estimate', () => {
    it('full: every draw and the whole grid of the structures chosen', () => {
        const e = run();
        // broad 10 strategies × 10 draws on the spread + 1 clock row; signal 10 × 100; sweep 10 × the mean of 3,600 and 3,600 × 2; 5 finalists
        expect(e.tests).toBe(101 + 1000 + 10 * 5400 + 5);
        expect(e.combinations).toBe(e.tests);
    });
    it('guided: a part of it, and the time falls with it', () => {
        const full = run(), guided = run({ search: 'guided' }), fast = run({ search: 'fast' });
        expect(guided.tests).toBeLessThan(full.tests * 0.1);
        expect(fast.tests).toBeLessThan(guided.tests);
        expect(guided.combinations).toBe(full.combinations);
        expect(guided.secs).toBeLessThan(full.secs);
        expect(estimateText(guided)).toMatch(/^≈ [\d,]+ of [\d,]+ backtests · est\. /);
        expect(estimateText(full)).toMatch(/^≈ [\d,]+ backtests · est\. /);
    });
    it('step 3 has a cost of its own; an older server has one for every test', () => {
        const at = (costs, more) => run({ options: { ...OPTIONS, costs: { signalMsPerBar: 0.01, testMsPerBar: 0.002, workers: 10, ...costs } }, ...more });
        const one = at({}), own = at({ sweepMsPerBar: 0.0005 }), bars = barsOf({ from: '2025-01-01', to: '2025-12-31', resolution: '5', symbols: [NIFTY] });
        expect(one.secs - own.secs).toBeCloseTo((bars * 10 * 5400 * 0.0015) / 1000 / 10, 5);   // the sweep's 54,000 tests, 0.0015 ms a bar less each
        expect(at({ sweepMsPerBar: 0.002 }).secs).toBeCloseTo(one.secs, 8);
        expect(own.tests).toBe(one.tests);
    });
    it('uses the run’s own numbers where it has them', () => {
        expect(planOf(OPTIONS, 'guided', { gridFirst: 500, gridStep: '' }).gridFirst).toBe(500);
        expect(planOf(OPTIONS, 'guided', { gridFirst: 500, gridStep: '' }).gridStep).toBe(40);
        expect(planOf(OPTIONS, 'full')).toBeNull();
        expect(run({ search: 'guided', budget: { ...BUDGET, gridFirst: 1000 } }).tests).toBeGreaterThan(run({ search: 'guided' }).tests);
    });
    it('more day windows cost a structure held over days, not a same-day one', () => {
        const only = (templates, windows) => run({ templates, windows, strategies: 10 }).tests;
        expect(only([SPREAD], ['all', '0-1', '2+'])).toBeGreaterThan(only([SPREAD], ['all']));
        expect(only([STRADDLE], ['all', '0-1', '2+'])).toBe(only([STRADDLE], ['all']));
    });
    it('a server without the choices still gets an estimate', () => {
        expect(recommendedSearch(null)).toBe('full');
        const e = run({ options: null, search: recommendedSearch(null) });
        expect(e.secs).toBeCloseTo(e.tests / 30, 5);
        expect(barsOf({ from: '2025-01-01', to: '2025-01-10', resolution: 5, symbols: ['DELTA:BTCUSD'] })).toBe(2880);
    });
});

describe('the limit of a search of every combination', () => {
    const T = [{ key: 'zone_strangle', name: 'Zone Strangle', outlook: 'neutral', intraday: true }, { key: 'short_strangle', name: 'Short Strangle', outlook: 'neutral', intraday: true }, { key: 'bull_put_spread', name: 'Bull Put', outlook: 'bullish' }];
    const over = (value, entryStyle = 'both', density = 3) => overLimit({ options: OPTIONS, templates: T, density, entryStyle, limit: { ...OPTIONS.limit, value } });

    it('rules only that search, and only where the server saves it', () => {
        expect(limitOf(OPTIONS, 'full').value).toBe(200000);
        expect([limitOf(OPTIONS, 'guided'), limitOf({ ...OPTIONS, limit: undefined }, 'full'), limitOf(null, 'full')]).toEqual([null, null, null]);
        const level = { sweepCap: 516, champions: 9 };
        expect(budgetOf(level, { champions: 4 }, OPTIONS.limit)).toEqual({ sweepCap: 200000, champions: 4 });
        expect(budgetOf(level, { sweepCap: 900 }, null)).toEqual({ sweepCap: 900, champions: 9 });
    });
    it('every structure entered on the clock fits the default; on a signal the zone structures give up one setting', () => {
        expect(over(200000)).toEqual([]);
        expect(overTexts(over(200000))).toEqual(['Every structure of this run fits: each is tuned in full.']);
        expect(over(200000, 'signal-only')).toEqual([{ key: 'zone_strangle', name: 'Zone Strangle', size: 388800, tested: 129600, left: ['min_ivp'] }]);
        expect(overTexts(over(200000, 'signal-only'))).toEqual(['Tuned without the IV-percentile gate: Zone Strangle (3,88,800).']);
    });
    it('names what a small limit costs, the biggest first', () => {
        expect(overTexts(over(20000))).toEqual(['Not tuned at all, on their default settings: Zone Strangle (1,94,400), Short Strangle (97,200).', 'Tuned without the IV-percentile gate: Bull Put (31,104).']);
        expect(over(70000, 'signal-only').map((x) => [x.key, x.tested, x.left])).toEqual([['zone_strangle', 64800, ['min_ivp', 'use_signal_exit']], ['short_strangle', 64800, ['min_ivp']]]);
    });
    it('the estimate counts what is really tested', () => {
        const run = (value) => estimateRun({ options: { ...OPTIONS, limit: { ...OPTIONS.limit, value } }, budget: { survivors1: 0, explore: 0, signalSamples: 0, survivors2: 3, champions: 0, sweepCap: value, gridDensity: 3 },
            symbols: [NIFTY], strategies: 0, templates: T, entryStyle: 'both', windows: ['all'], search: 'full', from: '2025-01-01', to: '2025-12-31', resolution: 5 }).tests;
        const clock = 2;   // the two neutral structures' own tests in the broad race
        expect(run(200000)).toBe(194400 + 97200 + 31104 + clock + 3);
        expect(run(20000)).toBe(0 + 0 + 10368 + clock + 3);
    });
});

describe('a finished run in words', () => {
    it('says how much of each step was tested', () => {
        expect(stageText({ stage: 3, name: 'structure sweep', combos: 1512, kept: 4, guided: { rounds: 6, possible: 28832, skipped: 27320 } })).toBe('S3 structure sweep: 1,512 of 28,832 combinations in 6 rounds → kept 4');
        expect(stageText({ stage: 1, name: 'broad race', combos: 65044, kept: 44 })).toBe('S1 broad race: 65,044 combos → kept 44');
        expect(stageText({ stage: 4, name: 'full tests', combos: 24, evidence: { backtests: 12 }, aiCalls: 3 })).toBe('S4 full tests: 24 full tests (12 of them neighbours and finalists for the evidence) · 3 AI calls');
    });
    it('names a structure the budget could not sweep', () => {
        const stages = [{ stage: 3, notSwept: [{ symbol: NIFTY, template: 'zone', all: true, why: 'grid too big' }, { symbol: NIFTY, template: 'x', leftOut: ['min_ivp'], why: 'over 20000' }] }];
        expect(leftOutTexts(stages, (k) => k.toUpperCase(), () => 'NIFTY')).toEqual(['ZONE on NIFTY was not tuned at all: its grid is over the budget (grid too big)', 'X on NIFTY was tuned without the IV-percentile gate: its grid is over the budget (over 20000)']);
        expect(leftOutTexts([{ stage: 1 }])).toEqual([]);
    });
    it('says how many combinations were over which limit, and each structure once', () => {
        const zone = { symbol: NIFTY, template: 'zone', combinations: 388800, limit: 200000, leftOut: ['min_ivp'] };
        const stages = [{ stage: 3, notSwept: [zone, { ...zone }, { symbol: NIFTY, template: 'x', combinations: 97200, limit: 20000, all: true }] }];
        expect(leftOutTexts(stages, (k) => k, () => 'NIFTY')).toEqual([
            'zone on NIFTY was tuned without the IV-percentile gate: 3,88,800 combinations, over the limit of 2,00,000',
            'x on NIFTY was not tuned at all: 97,200 combinations, over the limit of 20,000']);
    });
    it('an older run, which has its limit in a sentence only, reads the same way', () => {
        const old = { symbol: NIFTY, template: 'zone', all: true, why: 'sweep too large (> 20000 combos)' };
        expect(leftOutTexts([{ stage: 3, notSwept: [old, { ...old, template: 'x', all: undefined, leftOut: ['min_ivp'] }] }], (k) => k, () => 'NIFTY')).toEqual([
            'zone on NIFTY was not tuned at all: more combinations than the run’s limit of 20,000',
            'x on NIFTY was tuned without the IV-percentile gate: more combinations than the run’s limit of 20,000']);
    });
    it('counts each day window’s finalists; null when it searched every day only', () => {
        const result = { windows: { asked: ['all', '0-1'], labels: { '0-1': 'the expiry day and the day before' } }, champions: [{ window: '0-1' }, { window: 'all' }, { window: '0-1' }] };
        expect(resultWindows(result)).toEqual([{ w: 'all', label: 'every day', n: 1 }, { w: '0-1', label: 'the expiry day and the day before', n: 2 }]);
        expect(resultWindows({ windows: null, champions: [{}] })).toBeNull();
    });
    it('leaves the losing days out beside the per-day settings a finalist already has', () => {
        const ch = { structure_params: { dte_plan: { 0: { leg_sl_x: 1.3 } } }, expiryDays: { skip: { plan: { '3-4': { trade: false } } } } };
        expect(withoutLosingDays(ch)).toEqual({ dte_plan: { 0: { leg_sl_x: 1.3 }, '3-4': { trade: false } } });
    });
    it('tells a run that waits for its turn from one the resource guard stopped', () => {
        expect(['1 other Auto run is using this machine — it runs 1 at a time here', '2 other Auto runs are using this machine', 'waits for the other Auto run on this machine'].map(waitsForTurn)).toEqual([true, true, true]);
        expect(['LOW_MEMORY: 300 MB free', '', null, undefined].map(waitsForTurn)).toEqual([false, false, false, false]);
    });
    it('a listed run says what it searched, and nothing when it is the old kind', () => {
        expect(runChoiceText({ day_windows: ['all', '0'], search: 'guided' }, OPTIONS)).toBe(' · days: every day, the expiry day · guided search');
        expect(runChoiceText({})).toBe('');
        expect(runChoiceText({ day_windows: ['all'], search: 'full' }, OPTIONS)).toBe('');
    });
});
