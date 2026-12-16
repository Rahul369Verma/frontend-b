import { describe, it, expect } from 'vitest';
import {
    marketOf, consistencyOfRow, passesDeployFilters, deployFilterOptions, sortDeployments,
    activeDeployFilterCount, DEFAULT_DEPLOY_FILTERS, MIN_TRADES_FOR_CONSISTENCY,
} from './deployFilters.js';

const dep = (id, over = {}) => ({ _id: id, name: id, template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX', trade_mode: 'PAPER', status: 'ACTIVE', position: { state: 'IDLE' }, totals: { trades: 0, netPnl: 0 }, ...over });
const row = (trades, score, winRate = 60) => ({ trades, winRate, consistency: score == null ? null : { score } });

const DEPS = [
    dep('nifty-live', { trade_mode: 'LIVE' }),
    dep('nifty-steady'),
    dep('bn-weak', { symbol: 'NSE:NIFTYBANK-INDEX', template: 'short_strangle' }),
    dep('crude-a', { symbol: 'MCX:CRUDEOIL' }),
    dep('goldm-b', { symbol: 'MCX:GOLDM', template: 'long_straddle', position: { state: 'OPEN' } }),
    dep('crudem-c', { symbol: 'MCX:CRUDEOILM' }),
    dep('btc', { symbol: 'DELTA:BTCUSD', template: 'short_strangle' }),
];
const CTX = {
    rowById: new Map([
        ['nifty-live', row(37, 28, 70)], ['nifty-steady', row(56, 69, 71)], ['bn-weak', row(56, 45, 64)],
        ['crude-a', row(0, null)], ['goldm-b', row(3, 90, 100)], ['crudem-c', row(12, 55, 58)],
    ]),
    tierById: new Map([['crude-a', 'A'], ['goldm-b', 'B'], ['crudem-c', 'C']]),
};
const names = (f) => DEPS.filter((d) => passesDeployFilters(d, { ...DEFAULT_DEPLOY_FILTERS, ...f }, CTX)).map((d) => d._id);

describe('deployFilters', () => {
    it('places each symbol in its market and names the underlying as the cards do', () => {
        expect(marketOf('NSE:NIFTY50-INDEX')).toEqual({ group: 'index', underlying: 'NIFTY50' });
        expect(marketOf('BSE:SENSEX-INDEX')).toEqual({ group: 'index', underlying: 'SENSEX' });
        expect(marketOf('MCX:NATGASMINI')).toEqual({ group: 'commodity', underlying: 'NATGASMINI' });
        expect(marketOf('DELTA:BTCUSD')).toEqual({ group: 'crypto', underlying: 'BTCUSD' });
    });

    it('never scores a deployment on fewer trades than the floor', () => {
        expect(MIN_TRADES_FOR_CONSISTENCY).toBe(10);
        expect(consistencyOfRow(row(3, 90, 100))).toMatchObject({ band: 'few', score: null, text: 'too few trades to tell (3)' });
        expect(consistencyOfRow(null)).toMatchObject({ band: 'few', score: null, trades: 0, text: 'no trades yet' });
        expect(consistencyOfRow(row(56, 69.4, 71))).toMatchObject({ band: 'min60', score: 69, text: 'consistency 69 · win 71% · 56 trades' });
        expect(consistencyOfRow(row(12, 55)).band).toBe('fair');
        expect(consistencyOfRow(row(56, 0)).band).toBe('below50');
    });

    it('filters by book, type and market as before plus the new selects', () => {
        expect(names({})).toHaveLength(DEPS.length);
        expect(names({ book: 'LIVE' })).toEqual(['nifty-live']);
        expect(names({ book: 'open' })).toEqual(['goldm-b']);
        expect(names({ type: 'short_strangle' })).toEqual(['bn-weak', 'btc']);
        expect(names({ market: 'commodity' })).toEqual(['crude-a', 'goldm-b', 'crudem-c']);
        expect(names({ market: 'crypto' })).toEqual(['btc']);
        expect(names({ market: 'u:CRUDEOIL' })).toEqual(['crude-a']); // not the mini
        expect(names({ market: 'commodity', type: 'short_straddle' })).toEqual(['crude-a', 'crudem-c']);
    });

    it('filters by the deployment’s own consistency, a short record counted as too few', () => {
        expect(names({ consistency: 'min60' })).toEqual(['nifty-steady']);           // goldm-b's 90 is 3 trades
        expect(names({ consistency: 'min50' })).toEqual(['nifty-steady', 'crudem-c']);
        expect(names({ consistency: 'below50' })).toEqual(['nifty-live', 'bn-weak']);
        expect(names({ consistency: 'few' })).toEqual(['crude-a', 'goldm-b', 'btc']); // btc: no scorecard row
    });

    it('filters by the saved strategy’s Auto tier', () => {
        expect(names({ consistency: 'tierA' })).toEqual(['crude-a']);
        expect(names({ consistency: 'tierC' })).toEqual(['crudem-c']);
        expect(names({ consistency: 'tierNone' })).toEqual(['nifty-live', 'nifty-steady', 'bn-weak', 'btc']);
    });

    it('offers only options that show something, each with its count, and keeps the selected one', () => {
        const o = deployFilterOptions(DEPS, DEFAULT_DEPLOY_FILTERS, CTX, (k) => ({ short_straddle: 'Short Straddle' }[k]));
        expect(o.types[0]).toEqual({ key: 'short_straddle', n: 4, label: 'Short Straddle' });
        expect(o.types.find((t) => t.key === 'long_straddle').label).toBe('long_straddle'); // no name → its key
        expect(o.marketGroups.map((g) => [g.key, g.n])).toEqual([['index', 3], ['commodity', 3], ['crypto', 1]]);
        expect(o.underlyings.find((g) => g.group === 'commodity').items.map((i) => i.key)).toEqual(['u:CRUDEOIL', 'u:CRUDEOILM', 'u:GOLDM']);
        expect(Object.fromEntries(o.consistency.map((c) => [c.key, c.n]))).toEqual({ min60: 1, min50: 2, below50: 2, few: 3, tierA: 1, tierB: 1, tierC: 1, tierNone: 4 });
        const noCrypto = deployFilterOptions(DEPS.filter((d) => d._id !== 'btc'), { ...DEFAULT_DEPLOY_FILTERS, market: 'crypto' }, CTX);
        expect(noCrypto.marketGroups.map((g) => g.key)).toContain('crypto'); // selected: still listed (at 0)
        expect(deployFilterOptions(DEPS.filter((d) => d._id !== 'btc'), DEFAULT_DEPLOY_FILTERS, CTX).marketGroups.map((g) => g.key)).not.toContain('crypto');
    });

    it('sorts LIVE first, then by the key, cards without the figure last', () => {
        expect(sortDeployments(DEPS, 'consistency', CTX).map((d) => d._id)).toEqual(['nifty-live', 'nifty-steady', 'crudem-c', 'bn-weak', 'crude-a', 'goldm-b', 'btc']);
        expect(sortDeployments(DEPS, 'winrate', CTX).map((d) => d._id).slice(0, 4)).toEqual(['nifty-live', 'nifty-steady', 'bn-weak', 'crudem-c']);
        expect(sortDeployments(DEPS, 'state', CTX).map((d) => d._id).slice(0, 2)).toEqual(['nifty-live', 'goldm-b']);
    });

    it('counts the selects that narrow the list', () => {
        expect(activeDeployFilterCount(DEFAULT_DEPLOY_FILTERS)).toBe(0);
        expect(activeDeployFilterCount({ book: 'PAPER', type: 'all', market: 'commodity', consistency: 'min60' })).toBe(3);
    });
});
