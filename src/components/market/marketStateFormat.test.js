/**
 * The words and numbers of the market state: one place, so the Dashboard card and the
 * Backtest panel say the same thing. A missing value is a dash, never a zero, and a minus
 * is a real minus sign.
 */
import { describe, it, expect } from 'vitest';
import {
    STATE_META, ALIGNMENT_META, stateMeta, shortIndex, fmtMove, fmtPct, fmtOneWay, fmtVol,
    sellersTone, sellersWord, premiumWord, summaryLine, bucketRows,
} from './marketStateFormat.js';

describe('marketStateFormat', () => {
    it('names the indexes the way traders do', () => {
        expect(shortIndex('NSE:NIFTY50-INDEX')).toBe('NIFTY');
        expect(shortIndex('NSE:NIFTYBANK-INDEX')).toBe('BANKNIFTY');
        expect(shortIndex('BSE:SENSEX-INDEX')).toBe('SENSEX');
        expect(shortIndex('')).toBe('—');
    });

    it('formats signed numbers with a real minus and a dash for missing (never 0)', () => {
        expect(fmtMove(0.953)).toBe('+0.95×');
        expect(fmtMove(-1.2)).toBe('−1.20×');
        expect(fmtMove(null)).toBe('—');
        expect(fmtMove('')).toBe('—');
        expect(fmtPct(-18.16)).toBe('−18.2%');
        expect(fmtPct(3.15, { dp: 2 })).toBe('+3.15%');
        expect(fmtPct(null)).toBe('—');
        expect(fmtOneWay(0.894)).toBe('89% one-way');
        expect(fmtOneWay(undefined)).toBe('—');
        expect(fmtVol(-1.34)).toBe('−1.34 vol');
        expect(fmtVol(true)).toBe('—');
    });

    it('says who is being paid, from the sellers\' side', () => {
        expect(sellersWord(-18.16)).toBe('sellers down 18.2%');
        expect(sellersWord(2.66)).toBe('sellers up 2.7%');
        expect(sellersWord(null)).toBe('sellers: no chain read');
        expect(sellersTone(-1)).toBe('info');
        expect(sellersTone(1)).toBe('warning');
        expect(sellersTone(null)).toBe('muted');
        expect(premiumWord(-21.3)).toMatch(/gaining value/);
        expect(premiumWord(5)).toMatch(/faster than time/);
        expect(premiumWord(0.5)).toMatch(/time-decay pace/);
        expect(premiumWord(null)).toBe(null);
    });

    it('an unknown state reads as unmeasured, not as a trend', () => {
        expect(stateMeta('trend_up').label).toBe('Trending up');
        expect(stateMeta('whatever')).toBe(STATE_META.unmeasured);
        expect(stateMeta(undefined)).toBe(STATE_META.unmeasured);
    });

    it('the folded summary names the first indexes and their sellers', () => {
        const line = summaryLine([
            { symbol: 'NSE:NIFTY50-INDEX', dayState: { state: 'trend_up' }, seller: { ok: true, sellerPct: -18.16 } },
            { symbol: 'NSE:NIFTYBANK-INDEX', dayState: { state: 'sideways' }, seller: { ok: false } },
            { symbol: 'NSE:FINNIFTY-INDEX', dayState: null, seller: null },
            { symbol: 'BSE:SENSEX-INDEX', dayState: { state: 'two_way' } },
        ]);
        expect(line).toBe('NIFTY trending up · sellers down 18.2% | BANKNIFTY sideways | FINNIFTY unmeasured');
    });

    it('bucket rows keep a stable order and drop only EMPTY buckets', () => {
        const rows = bucketRows({
            sideways: { trades: 2, net: -100 },
            trend_up: { trades: 3, net: 500 },
            unstamped: { trades: 1, net: 10 },
            two_way: { trades: 0, net: 0 },
        }, STATE_META);
        expect(rows.map((r) => r.key)).toEqual(['trend_up', 'sideways', 'unstamped']);
        expect(rows[0].label).toBe('Trending up');
        const al = bucketRows({ against: { trades: 1 }, with: { trades: 2 } }, ALIGNMENT_META);
        expect(al.map((r) => r.label).sort()).toEqual(['Against the trend', 'With the trend']);
    });
});
