import { describe, it, expect } from 'vitest';
import { Market } from '../market.js';
import { BarFeed, heikinAshi, sessionsFor, timeframesFor, gapsOf } from '../bars.js';
import { INDICATORS, atr, ema, labelOf, paramsOf, psar, rsi, sma, supertrend, vwap, wma } from '../indicators.js';
import { day, CE, T0 } from './fake.js';

const market = (opts) => { const d = day(opts), m = new Market(d.base, d.rules); m.addPart('2024-06-06', d.opts); return m; };
const wave = (i) => 100 + 10 * Math.sin(i / 7) + (i % 5) * 0.05;

describe('candles', () => {
    const history = { days: [{ day: '2024-06-03', t0: T0 - 86400e3, from: 'bars', m: [0, 1, 2, 60, 61], o: [100, 110, 120, 130, 140].map((x) => x * 100), h: [115, 125, 126, 145, 150].map((x) => x * 100), l: [90, 108, 119, 129, 138].map((x) => x * 100), c: [110, 120, 125, 140, 145].map((x) => x * 100), v: [1, 2, 3, 4, 5] }], daily: [] };

    it('grow slot by slot: the last candle holds only what traded by the clock', () => {
        const m = market({ ce: { c: wave, v: 10 } }), f = new BarFeed({ market: m, sym: CE, sec: 60 });
        expect(f.advance(11)).toEqual({ from: 0, reset: false });
        expect(f.length).toBe(1);
        expect(f.advance(12).from).toBe(1);
        expect(f.length).toBe(2); expect(f.v).toEqual([120, 10]);
        expect(f.advance(14).from).toBe(1);
        expect(f.c[1]).toBeCloseTo(m.ltp(CE, 14), 9);
        expect(f.t).toEqual([T0 / 1000, T0 / 1000 + 60]);
    });

    it('any order of steps gives the same candles, and going back drops the later ones', () => {
        const m = market({ ce: { c: wave, v: 10 } });
        const all = (f) => [f.t, f.o, f.h, f.l, f.c, f.v].map((a) => [...a]);
        const once = new BarFeed({ market: m, sym: CE, sec: 300, history }); once.advance(777);
        const bits = new BarFeed({ market: m, sym: CE, sec: 300, history }); for (const i of [3, 60, 61, 400, 1500]) bits.advance(i);
        expect(bits.advance(777)).toEqual({ from: 0, reset: true });
        expect(all(bits)).toEqual(all(once));
    });

    it('counts candles from the opening bell and puts earlier sessions before', () => {
        const m = market({ ce: { c: wave, v: 10 } }), f = new BarFeed({ market: m, sym: CE, sec: 3600, history });
        expect(f.past).toBe(2);
        expect(f.t).toEqual([T0 / 1000 - 86400, T0 / 1000 - 86400 + 3600]);
        expect([f.o[0], f.h[0], f.l[0], f.c[0], f.v[0]]).toEqual([100, 126, 90, 125, 6]);
        f.advance(0); expect(f.t[2]).toBe(T0 / 1000);
        const d = new BarFeed({ market: m, sym: CE, sec: 86400, history: { days: [], daily: [['2024-05-31', 1, 3, 0.5, 2], ['2024-06-03', 0, 5, 1, 4]] } });
        d.advance(5); expect(d.length).toBe(3); expect(d.o[1]).toBe(4);
    });

    it('with one price a minute recorded, a candle opens at the price before it', () => {
        const c = (i) => 100 + Math.floor(i / 12) * 2, flat = { c, o: c, h: c, l: c };
        const feed = (src) => { const m = market({ ce: { ...flat, v: 10 } }); m.sym(CE).meta.src = [[0, 4499, src]]; const f = new BarFeed({ market: m, sym: CE, sec: 60 }); f.advance(30); return f; };
        const f = feed('chain');
        expect([f.o, f.h, f.l, f.c]).toEqual([[100, 100, 102], [100, 102, 104], [100, 100, 102], [100, 102, 104]]);
        expect(feed('bars5').o).toEqual([100, 102, 104]);
    });

    it('a stretch without a trade makes no candle for a contract, but does for an index', () => {
        const m = market({ idx: { c: () => 23000 }, ce: { c: () => 100, v: (i) => (i < 12 || i >= 36 ? 5 : 0) } });
        const f = new BarFeed({ market: m, sym: CE, sec: 60 }); f.advance(47);
        expect(f.t).toEqual([0, 180].map((x) => T0 / 1000 + x));
        const g = new BarFeed({ market: m, sym: 'IDX', sec: 60 }); g.advance(47);
        expect(g.length).toBe(4);
    });

    it('offers one-second candles only where the day replays by the second; asks for enough history', () => {
        expect(timeframesFor(5000)[0].id).toBe('5s'); expect(timeframesFor(1000)[0].id).toBe('1s');
        expect([5, 60, 900, 3600].map((s) => sessionsFor(s, 5))).toEqual([0, 5, 15, 30]);
    });

    it('Heikin-Ashi', () => {
        const b = { length: 2, o: [10, 12], h: [13, 15], l: [9, 11], c: [12, 14] };
        const h = heikinAshi(b);
        expect([...h.c]).toEqual([11, 13]); expect([...h.o]).toEqual([11, 11]); expect(h.h[1]).toBe(15); expect(h.l[1]).toBe(11);
    });
});

describe('indicators', () => {
    it('averages against hand-worked numbers', () => {
        const x = [1, 2, 3, 4, 5, 6];
        expect([...sma(x, 3)]).toEqual([NaN, NaN, 2, 3, 4, 5]);
        expect([...ema(x, 3)]).toEqual([NaN, NaN, 2, 3, 4, 5]);
        expect([...wma(x, 3)].slice(2).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([2.333333, 3.333333, 4.333333, 5.333333]);
    });

    it('RSI on Wilder\'s own example', () => {
        // the 14-period table printed in most textbooks (StockCharts): first value 70.53, then 66.32, 66.55
        const c = [44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931, 46.0328, 45.6140, 46.2820, 46.2820, 46.0028, 46.0328];
        const r = rsi(c, 14);
        expect(r[13]).toBeNaN();
        expect([r[14], r[15], r[16]].map((v) => Math.round(v * 100) / 100)).toEqual([70.53, 66.32, 66.55]);
        expect(rsi([1, 1, 1, 1], 2)[3]).toBe(50);
    });

    it('VWAP starts again each session', () => {
        const b = { length: 3, h: [10, 20, 30], l: [10, 20, 30], c: [10, 20, 30], v: [1, 3, 2], day: ['a', 'a', 'b'] };
        expect([...vwap(b).mid]).toEqual([10, 17.5, 30]);
    });

    it('supertrend flips when the close crosses it; SAR stays on the other side of the price', () => {
        const c = Array.from({ length: 80 }, (_, i) => (i < 40 ? 100 + i : 140 - (i - 40) * 1.5));
        const b = { length: 80, c, h: c.map((x) => x + 1), l: c.map((x) => x - 1), o: c, day: c.map(() => 'a') };
        const s = supertrend(b, 10, 3);
        expect(s.up[30]).toBeLessThan(c[30]); expect(s.dn[30]).toBeNaN();
        expect(s.dn[70]).toBeGreaterThan(c[70]); expect(s.up[70]).toBeNaN();
        const p = psar(b, 0.02, 0.2);
        expect(p[30]).toBeLessThan(b.l[30]); expect(p[70]).toBeGreaterThan(b.h[70]);
        expect(atr(b, 14)[79]).toBeGreaterThan(1.9);
    });

    // An indicator that peeks at a later candle would teach a trade nobody could make.
    it.each(Object.keys(INDICATORS))('%s: right length, and the same whatever comes later', (id) => {
        const N = 400, at = 250;
        const mk = (f) => { const c = Array.from({ length: N }, (_, i) => f(i)); return { length: N, c, o: c.map((x, i) => (i ? c[i - 1] : x)), h: c.map((x, i) => Math.max(x, i ? c[i - 1] : x) + 0.5), l: c.map((x, i) => Math.min(x, i ? c[i - 1] : x) - 0.5), v: c.map((_, i) => 100 + (i % 9) * 10), oi: c.map((_, i) => 1000 + i), t: c.map((_, i) => i * 60), day: c.map((_, i) => `d${Math.floor(i / 75)}`) }; };
        const p = paramsOf(id), a = INDICATORS[id].calc(mk(wave), p), b = INDICATORS[id].calc(mk((i) => (i <= at ? wave(i) : 10)), p);
        expect(a.length).toBeGreaterThan(0);
        a.forEach((line, j) => {
            expect(line.values.length).toBe(N);
            expect([...line.values].slice(0, at + 1)).toEqual([...b[j].values].slice(0, at + 1));
            // drawn all along, but for the two that are meant to have gaps (each morning's opening range, the other side of a trend)
            if (!line.gaps) expect([...line.values].slice(200, at).every(Number.isFinite), line.name).toBe(true);
            else expect([...line.values].slice(200, at).some(Number.isFinite), line.name).toBe(true);
        });
    });

    it('saved settings out of range go back to the default; labels read as on any chart', () => {
        expect(paramsOf('ema', { len: 9 })).toEqual({ len: 9 }); expect(paramsOf('ema', { len: -4 })).toEqual({ len: 20 });
        expect([labelOf('ema', { len: 9 }), labelOf('bb', { len: 20, k: 2 }), labelOf('vwap', { k: 0 }), labelOf('gone', {})]).toEqual(['EMA 9', 'BB 20 2', 'VWAP', 'gone']);
    });
});

describe('sessions missing from a chart\'s past', () => {
    const H = { days: [{ day: '2024-05-29' }, { day: '2024-06-03' }], missing: ['2024-05-28', '2024-05-31'], pending: ['2024-06-03'], daily: [] };
    it('names those between stored ones, not those before the first', () => expect(gapsOf(H, 60)).toEqual({ missing: ['2024-05-31'], pending: ['2024-06-03'] }));
    it('has nothing to say where they are not shown: under a minute, or official daily candles', () => {
        expect(gapsOf(H, 5)).toEqual({ missing: [], pending: [] });
        expect(gapsOf({ ...H, daily: [['2024-05-31', 1, 1, 1, 1]] }, 86400)).toEqual({ missing: [], pending: [] });
        expect(gapsOf(null, 60)).toEqual({ missing: [], pending: [] });
    });
});
