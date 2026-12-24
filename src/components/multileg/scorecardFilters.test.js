import { describe, it, expect } from 'vitest';
import { DEFAULT_FILTERS, LIVE_CANDIDATES, passes, activeFilterCount, normaliseFilters, sortRows, marginNow, offerNewColumns } from './scorecardFilters.js';

const r = (over = {}) => ({
    name: 'x', verdict: 'on-track', status: 'ACTIVE', trades: 20, net: 9000, perTrade: 450, winRate: 70, profitFactor: 2.1,
    maxDrawdown: -3000, costPct: 30, romPct: 0.4, tStat: 2.2, flags: [], consistency: { score: 62 }, readiness: { status: 'not-ready', passed: 6, total: 8 }, ...over,
});

describe('scorecard filters', () => {
    it('nothing set: every row passes', () => {
        expect(passes(r(), DEFAULT_FILTERS)).toBe(true);
        expect(activeFilterCount(DEFAULT_FILTERS)).toBe(0);
    });
    it('minimums and maximums, typed as text; a drawdown limit is a positive depth', () => {
        expect(passes(r(), { ...DEFAULT_FILTERS, minConsistency: '60' })).toBe(true);
        expect(passes(r(), { ...DEFAULT_FILTERS, minConsistency: '63' })).toBe(false);
        expect(passes(r(), { ...DEFAULT_FILTERS, maxDrawdown: '3000' })).toBe(true);
        expect(passes(r(), { ...DEFAULT_FILTERS, maxDrawdown: '2999' })).toBe(false);
        expect(passes(r(), { ...DEFAULT_FILTERS, maxCostPct: 29 })).toBe(false);
        expect(passes(r(), { ...DEFAULT_FILTERS, minRom: 'abc' })).toBe(true, 'a nonsense bound is ignored, not applied as 0');
    });
    it('a row without the figure a minimum asks for is hidden by it', () => {
        expect(passes(r({ romPct: null }), { ...DEFAULT_FILTERS, minRom: 0 })).toBe(false);
        expect(passes(r({ consistency: null }), { ...DEFAULT_FILTERS, minConsistency: 0 })).toBe(false);
        expect(passes(r({ trades: 0, maxDrawdown: 0 }), { ...DEFAULT_FILTERS, maxDrawdown: 5000 })).toBe(false, 'no trades: no drawdown to judge');
    });
    it('verdicts, live check and the switches', () => {
        expect(passes(r(), { ...DEFAULT_FILTERS, verdicts: ['drifting', 'bleeding'] })).toBe(false);
        expect(passes(r({ verdict: 'drifting' }), { ...DEFAULT_FILTERS, verdicts: ['drifting', 'bleeding'] })).toBe(true);
        expect(passes(r(), { ...DEFAULT_FILTERS, readiness: 'ready' })).toBe(false);
        expect(passes(r({ net: -1 }), { ...DEFAULT_FILTERS, profitable: true })).toBe(false);
        expect(passes(r({ flags: ['fading'] }), { ...DEFAULT_FILTERS, hideFading: true })).toBe(false);
        expect(passes(r({ status: 'PAUSED' }), { ...DEFAULT_FILTERS, activeOnly: true })).toBe(false);
        expect(activeFilterCount({ ...DEFAULT_FILTERS, verdicts: ['drifting'], readiness: 'ready', minPf: '1.5', profitable: true })).toBe(4);
    });
    it('the Live candidates preset: a sample, consistent, profitable after charges, not fading', () => {
        expect(passes(r(), LIVE_CANDIDATES)).toBe(true);
        expect(passes(r({ trades: 12 }), LIVE_CANDIDATES)).toBe(false);
        expect(passes(r({ consistency: { score: 40 } }), LIVE_CANDIDATES)).toBe(false);
        expect(passes(r({ costPct: 60 }), LIVE_CANDIDATES)).toBe(false);
    });
    it('a remembered value of an older shape still opens', () => {
        expect(normaliseFilters({ minPf: 2, gone: 1, verdicts: 'x' })).toEqual({ ...DEFAULT_FILTERS, minPf: 2 });
        expect(normaliseFilters(null)).toEqual(DEFAULT_FILTERS);
    });
    it('sorting: missing figures sink, whichever way it runs', () => {
        const rows = [r({ name: 'a', consistency: { score: 10 } }), r({ name: 'b', consistency: null }), r({ name: 'c', consistency: { score: 70 } })];
        expect(sortRows(rows, { k: 'consistency', dir: 'desc' }).map(x => x.name)).toEqual(['c', 'a', 'b']);
        expect(sortRows(rows, { k: 'consistency', dir: 'asc' }).map(x => x.name)).toEqual(['a', 'c', 'b']);
        const ready = [r({ name: 'n', readiness: { status: 'not-ready', passed: 7, total: 8 } }), r({ name: 'y', readiness: { status: 'ready', passed: 6, total: 8 } })];
        expect(sortRows(ready, { k: 'ready', dir: 'desc' }).map(x => x.name)).toEqual(['y', 'n'], 'ready outranks any count of passed checks');
    });
    it('margin (23-Dec-2026): a trade at its size now; a maximum finds strategies a smaller account can run', () => {
        const gold = r({ name: 'gold', margin: { perLot: 2709850, basis: 'span', n: 6, perTrade: 2709850, atSize: { lots: 1, rupees: 2709850 } } });
        const goldm = r({ name: 'goldm', margin: { perLot: 277798, basis: 'span', n: 12, perTrade: 277798, atSize: { lots: 2, rupees: 555596 } } });
        const gone = r({ name: 'gone', margin: { perLot: 100000, basis: 'span', n: 3 } });
        expect([marginNow(gold), marginNow(goldm), marginNow(gone), marginNow(r({ margin: null }))]).toEqual([2709850, 555596, 100000, null]);
        expect(passes(goldm, { ...DEFAULT_FILTERS, maxMargin: '600000' })).toBe(true);
        expect(passes(gold, { ...DEFAULT_FILTERS, maxMargin: '600000' })).toBe(false);
        expect(passes(r({ margin: null }), { ...DEFAULT_FILTERS, maxMargin: '600000' })).toBe(false, 'no margin recorded: cannot be shown to fit');
        expect(sortRows([goldm, gone, gold], { k: 'margin', dir: 'desc' }).map((x) => x.name)).toEqual(['gold', 'goldm', 'gone']);
    });
    it('a column added after the list was saved shows once; hidden again, it stays hidden', () => {
        const COLS = [{ k: 'net', on: true }, { k: 'margin', on: true, since: '2026-12-23' }, { k: 'tStat', on: false }];
        expect(offerNewColumns(['net'], null, COLS)).toEqual({ cols: ['net', 'margin'], seen: ['net', 'margin', 'tStat'] });
        const saved = ['net'];
        expect(offerNewColumns(saved, ['net', 'margin', 'tStat'], COLS).cols).toBe(saved, 'already offered: left as the user set it');
        const fresh = ['net', 'margin'];
        expect(offerNewColumns(fresh, null, COLS).cols).toBe(fresh, 'a new user has it already');
    });
});
