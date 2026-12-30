import { describe, it, expect } from 'vitest';
import { Market, MOVED_AFTER_MS } from '../market.js';
import { day, pack, sym, CE, PE, RULES, T0 } from './fake.js';

const open = (opts) => { const d = day(opts), m = new Market(d.base, d.rules); m.addPart('2024-06-06', d.opts); return m; };

describe('the market at the replay clock', () => {
    it('a slot is seen only once it has ended', () => {
        const m = open();
        expect(m.slotAt(T0)).toBe(-1);
        expect(m.slotAt(T0 + 4999)).toBe(-1);
        expect(m.slotAt(T0 + 5000)).toBe(0);
        expect(m.timeOf(0)).toBe(T0 + 5000);
        expect(m.slotAt(T0 + 1e9)).toBe(m.n - 1);
        for (const i of [0, 11, 12, 700]) expect(m.slotAt(m.timeOf(i))).toBe(i);
    });

    // The promise of the page: whatever happens later, nothing on screen now is different.
    it('NOTHING on screen depends on what comes later', () => {
        const at = 400, wave = (i) => 100 + 10 * Math.sin(i / 20);
        const later = (f, g) => (i) => (i <= at ? f(i) : g(i));
        const calm = open({ idx: { c: (i) => 23000 + wave(i) }, ce: { c: wave, bid: (i) => wave(i) - 1, ask: (i) => wave(i) + 1, bq: 100, aq: 100 }, pe: { c: wave } });
        const crash = open({ idx: { c: later((i) => 23000 + wave(i), () => 100) }, ce: { c: later(wave, () => 1), bid: later((i) => wave(i) - 1, () => 0.5), ask: later((i) => wave(i) + 1, () => 900), bq: 100, aq: 100 }, pe: { c: later(wave, () => 5000), v: later(() => 1000, () => 9) } });
        const seen = (m) => [CE, PE, 'IDX'].map((s) => [m.ltp(s, at), m.quote(s, at), m.day_(s, at), m.facts(s, at)]).concat([m.atm('2024-06-06', at), m.oiTotals('2024-06-06', at)]);
        expect(seen(crash)).toEqual(seen(calm));
    });

    it('day figures grow with the clock; the change is on yesterday\'s close', () => {
        const m = open({ ce: { c: (i) => [100, 120, 80, 110][Math.min(i, 3)], v: 10 } });
        expect(m.day_(CE, 1)).toMatchObject({ ltp: 120, high: 120, low: 100, volume: 20, prevClose: 100, changePct: 20 });
        expect(m.day_(CE, 3)).toMatchObject({ ltp: 110, high: 120, low: 80, volume: 40 });
    });

    it('an estimated quote is the last trade ± half the spread, on the price step, and says so', () => {
        const m = open({ ce: { c: () => 100.03, min: { hs: 1200 } } });       // 12 paise
        expect(m.quote(CE, 5)).toMatchObject({ kind: 'est', bid: 99.9, ask: 100.15, bq: null, moved: false });
        expect(m.quote('IDX', 5)).toMatchObject({ kind: null, bid: null, ask: null });
    });

    it('a contract quiet for over two minutes is quoted where the index has moved it', () => {
        const quiet = MOVED_AFTER_MS / 5000;
        const m = open({ idx: { c: (i) => (i < 20 ? 23000 : 22900) }, ce: { c: () => 100, v: (i) => (i <= 10 ? 5 : 0) } });
        expect(m.quote(CE, 10 + quiet)).toMatchObject({ moved: false, bid: 99.95 });
        expect(m.quote(CE, 11 + quiet)).toMatchObject({ moved: true, ltp: 100, bid: 49.95, ask: 50.05 });          // delta 0.5 × −100
    });

    it('a recorded quote wins; a side nobody quotes is empty; a slot without a record falls back to the estimate', () => {
        const m = open({ ce: { c: () => 100, bid: (i) => (i === 3 ? -0.01 : 99), ask: (i) => (i === 3 ? -0.01 : i === 4 ? 0 : 101), bq: 75, aq: 50 } });
        expect(m.quote(CE, 2)).toMatchObject({ kind: 'real', bid: 99, ask: 101, bq: 75, aq: 50, half: 1 });
        expect(m.quote(CE, 3).kind).toBe('est');
        expect(m.quote(CE, 4)).toMatchObject({ kind: 'real', bid: 99, ask: null });
    });

    it('an estimate says whether its gap was read a moment ago or is typical for the price', () => {
        const last = 10, holds = 150e3 / 5000;
        const m = open({ ce: { c: () => 100, bid: (i) => (i === last ? 99 : -0.01), ask: (i) => (i === last ? 101 : -0.01), bq: 75, aq: 50 } });
        expect(m.quote(CE, last)).toMatchObject({ kind: 'real' });
        expect(m.quote(CE, last - 1)).toMatchObject({ kind: 'est', gap: 'estimated' });          // a reading still to come is not known yet
        expect(m.quote(CE, last + holds)).toMatchObject({ kind: 'est', gap: 'recorded' });
        expect(m.quote(CE, last + holds + 1)).toMatchObject({ kind: 'est', gap: 'estimated' });
        expect(m.quote(PE, last + 1)).toMatchObject({ kind: 'est', gap: 'estimated' });
    });

    it('greeks and open interest are the minute\'s; unreadable ones are absent, not zero', () => {
        const m = open({ ce: { c: () => 100, min: { iv: 0, oi: -1 } }, pe: { c: () => 100, min: { oi: 60000 } } });
        expect(m.facts(CE, 5)).toMatchObject({ iv: null, delta: null, oi: null });
        expect(m.facts(PE, 5)).toMatchObject({ iv: 20, delta: -0.5, theta: -5, oi: 60000 });
        expect(m.oiTotals('2024-06-06', 5)).toEqual({ ce: null, pe: null, pcr: null });
    });

    it('knows the strike at the money, and when the money has left the stored strikes', () => {
        const strikes = [22900, 22950, 23000, 23050];
        const mk = (S) => { const base = pack({ n: 60, und: 'IDX' }, [sym({ sym: 'IDX', kind: 'index' }, 60, { c: () => S, v: 0 })]); const m = new Market(base, RULES); m.addPart('2024-06-06', pack({ n: 60, und: 'IDX' }, strikes.map((k) => sym({ sym: `C${k}`, kind: 'option', type: 'CE', k }, 60, { c: () => 10 })))); return m; };
        expect(mk(22960).atm('2024-06-06', 9)).toMatchObject({ at: 1, outside: false });
        expect(mk(22500).atm('2024-06-06', 9)).toMatchObject({ at: 0, outside: true });
        expect(mk(22960).strikes('2024-06-06')[0]).toEqual({ k: 22900, CE: 'C22900', PE: null });
    });

    it('names contracts, their lot and where it came from; parts of another clock are refused', () => {
        const m = open();
        expect(m.info(CE)).toMatchObject({ name: 'NIFTY 06 JUN 23000 CE', short: '23000 CE', lot: 25, tick: 0.05, tradable: true, expiry: '2024-06-06', undSym: 'IDX' });
        expect(m.info('IDX')).toMatchObject({ name: 'NIFTY 50', tradable: false });
        expect(m.info('nope')).toBeNull();
        expect(() => m.addPart('2024-06-13', pack({ n: 9, und: 'IDX' }, []))).toThrow(/different clock/);
    });
});
