import { describe, it, expect } from 'vitest';
import { Market } from '../market.js';
import { Broker, newBook, keyOf, toTick } from '../broker.js';
import { chargesFor, costsDiffer, depthExtra } from '../costs.js';
import { day, sym, CE, PE, KNOBS, RULES, T0 } from './fake.js';

/** A broker standing after slot `at`; `to(i)` lets the market run on, slot by slot. */
function start(opts = {}, { at = 60, knobs = {} } = {}) {
    const d = day(opts), m = new Market(d.base, d.rules);
    m.addPart('2024-06-06', d.opts);
    const b = new Broker({ market: m, book: newBook(500000), rules: { ...KNOBS, ...knobs }, fromI: at });
    b.to = (i) => { for (let k = b.i + 1; k <= i; k++) b.step(k); };
    b.order = (o, check = { ok: true }) => b.apply({ k: 'order', o: { sym: CE, side: 'BUY', type: 'MARKET', lots: 1, product: 'INTRADAY', ...o }, m: check });
    b.pos = (s = CE, p = 'INTRADAY') => b.b.positions[keyOf(s, p)];
    return b;
}
const KEY = keyOf(CE, 'INTRADAY');
const last = (b) => b.b.orders[b.b.orders.length - 1];

describe('market orders', () => {
    it('buys at the ask and sells at the bid, on the price step', () => {
        const b = start();                                   // price 100, half spread 5 paise → 99.95 / 100.05
        b.order({});
        expect(last(b)).toMatchObject({ status: 'FILLED', avg: 100.05, units: 25 });
        b.order({ side: 'SELL', reduce: true });
        expect(last(b).avg).toBe(99.95);
        expect(b.pos()).toBeUndefined();
        const t = b.b.trades[0];
        expect(t).toMatchObject({ side: 'BUY', units: 25, entry: 100.05, exit: 99.95 });
        expect(t.gross).toBeCloseTo(-2.5, 6);
    });

    it('takes the recorded bid and ask when there are any', () => {
        const b = start({ ce: { c: () => 100, bid: () => 99.5, ask: () => 100.8, bq: 5000, aq: 5000 } });
        b.order({}); expect(last(b).avg).toBe(100.8);
        b.order({ side: 'SELL' }); expect(last(b).avg).toBe(99.5);
    });

    it('pays for depth beyond the units on offer', () => {
        const real = start({ ce: { c: () => 100, bid: () => 99.95, ask: () => 100.05, bq: 50, aq: 50 } });     // 2 lots there
        real.order({ lots: 2 }); expect(last(real).avg).toBe(100.05);
        real.order({ lots: 8 });                                                                              // 4 steps of 10 paise: 0,1,2,3 → +15
        expect(last(real).avg).toBe(100.2);
        const off = start({}, { knobs: { depthCost: false } });
        off.order({ lots: 40 }); expect(last(off).avg).toBe(100.05);
    });

    it('refuses a price nobody could have had: no trade for two minutes and no recorded quote', () => {
        const b = start({ ce: { c: () => 100, v: (i) => (i <= 10 ? 100 : 0) } });
        b.order({});
        expect(last(b).status).toBe('REJECTED');
        expect(last(b).reason).toMatch(/last trade was 4 minutes ago/);
        const quoted = start({ ce: { c: () => 100, v: (i) => (i <= 10 ? 100 : 0), bid: () => 101, ask: () => 102 } });
        quoted.order({}); expect(last(quoted)).toMatchObject({ status: 'FILLED', avg: 102 });
    });

    it('nobody selling: refused, not filled at zero', () => {
        const b = start({ ce: { c: () => 100, bid: () => 99, ask: () => 0 } });
        b.order({}); expect(last(b).reason).toMatch(/Nobody is selling/);
    });
});

describe('limit orders', () => {
    it('waits, and fills at its own price only when the market trades through it', () => {
        const path = (i) => (i < 70 ? 100 : i < 80 ? 98 : i < 90 ? 97.95 : 99);
        const b = start({ ce: { c: path, v: 100000 } });
        const o = b.order({ type: 'LIMIT', price: 98 });
        expect(o.status).toBe('OPEN');
        b.to(79); expect(o.status).toBe('OPEN');             // touched 98, never through: others were in the queue
        b.to(80); expect(o).toMatchObject({ status: 'FILLED', avg: 98 });
    });

    it('at or past the other side fills at once, never worse than its price', () => {
        const b = start();
        expect(b.order({ type: 'LIMIT', price: 105 })).toMatchObject({ status: 'FILLED', avg: 100.05 });
        expect(b.order({ type: 'LIMIT', price: 100.05, lots: 30 })).toMatchObject({ status: 'FILLED', avg: 100.05 });
    });

    it('takes only a share of what traded, over as many slots as it needs', () => {
        const b = start({ ce: { c: (i) => (i < 65 ? 100 : 97), v: 400 } });
        const o = b.order({ type: 'LIMIT', price: 98, lots: 10 });        // 25% of 400 = 100 units = 4 lots a slot
        b.to(65); expect(o).toMatchObject({ status: 'PART', filled: 100 });
        b.to(67); expect(o).toMatchObject({ status: 'FILLED', filled: 250, avg: 98 });
        // one order pays its fixed part once
        expect(o.charges).toBeCloseTo(chargesFor(RULES.charges.table.option.BUY, 250 * 98).total, 2);
        expect(b.b.charges).toBeCloseTo(o.charges, 2);
    });

    it('is not judged on the slot it was placed in', () => {
        const b = start({ ce: { c: () => 100, l: (i) => (i === 60 ? 90 : 100) } });
        const o = b.order({ type: 'LIMIT', price: 95 });
        b.to(100); expect(o.status).toBe('OPEN');
    });

    it('fills when the recorded quote on the other side reaches it', () => {
        const b = start({ ce: { c: () => 100, v: 0, bid: () => 99, ask: (i) => (i < 70 ? 101 : 99.5), bq: 500, aq: 500 } });
        const o = b.order({ type: 'LIMIT', price: 99.5 });
        b.to(69); expect(o.status).toBe('OPEN');
        b.to(70); expect(o.status).toBe('FILLED');
    });
});

describe('stop loss and target', () => {
    it('a stop fills past its level by the measured overshoot, and pays the spread', () => {
        const b = start({ ce: { c: (i) => (i < 70 ? 100 : 80) , o: (i) => (i <= 70 ? 100 : 80) } });
        b.order({ sl: 90 });
        expect(b.pos().sl.trigger).toBe(90);
        b.to(70);
        // 90 × (1 − 0.5%) = 89.55, less half the spread (5 paise) = 89.50
        expect(b.b.trades[0]).toMatchObject({ exit: 89.5, why: 'Stop loss' });
        expect(last(b)).toMatchObject({ tag: 'Stop loss', type: 'STOP', status: 'FILLED', trigger: 90 });
    });

    it('a gap fills at the gap, not at the stop', () => {
        const b = start({ ce: { c: (i) => (i < 70 ? 100 : 84), o: (i) => (i < 70 ? 100 : 85) } });
        b.order({ sl: 90 });
        b.to(70);
        expect(b.b.trades[0].exit).toBe(84.95);
    });

    it('when the price jumps past the stop\'s limit it is NOT filled; it waits at the limit', () => {
        const b = start({ ce: { c: (i) => (i < 70 ? 100 : i < 80 ? 60 : 85), o: (i) => (i < 70 ? 100 : i < 80 ? 60 : 85), v: 100000 } });
        b.order({ sl: 90 });                                 // limit 10% past 90 = 81
        b.to(75);
        expect(b.pos().units).toBe(25);
        expect(last(b)).toMatchObject({ status: 'OPEN', price: 81, jumped: true });
        expect(b.b.news.some((x) => x.pause && /NOT filled/.test(x.text))).toBe(true);
        b.to(80);                                            // back above 81: sold at the limit
        expect(b.b.trades[0].exit).toBe(81);
    });

    it('stop and target inside one slot: the stop comes first; a slot that OPENS past the target is the target', () => {
        const both = start({ ce: { c: () => 100, h: (i) => (i === 70 ? 125 : 100), l: (i) => (i === 70 ? 80 : 100), v: 1e6 } });
        both.order({ sl: 90, tp: 120 }); both.to(70);
        expect(both.b.trades[0].why).toBe('Stop loss');
        const gap = start({ ce: { c: () => 100, o: (i) => (i === 70 ? 121 : 100), h: (i) => (i === 70 ? 125 : 100), l: (i) => (i === 70 ? 80 : 100), v: 1e6 } });
        gap.order({ sl: 90, tp: 120 }); gap.to(70);
        expect(gap.b.trades[0]).toMatchObject({ why: 'Target', exit: 120 });
    });

    it('for a sold option the stop is above and the target below', () => {
        const b = start({ ce: { c: (i) => (i < 70 ? 100 : 112), o: (i) => (i <= 70 ? 100 : 112) } });
        b.order({ side: 'SELL', sl: 110, tp: 50 });
        b.to(70);
        // 110 × 1.005 = 110.55 + 5 paise
        expect(b.b.trades[0]).toMatchObject({ side: 'SELL', exit: 110.6, why: 'Stop loss' });
        expect(b.b.trades[0].gross).toBeCloseTo((99.95 - 110.6) * 25, 6);
    });

    it('percent brackets are measured from the entry\'s own average', () => {
        const b = start();
        b.order({ sl: { pct: 20 }, tp: { pct: 40 } });          // 100.05 × 0.8 = 80.04 · × 1.4 = 140.07
        expect(b.pos().sl.trigger).toBe(80.05); expect(b.pos().tp.price).toBe(140.05);
    });

    it('and rupee brackets too; a trail can be the stop\'s own percent', () => {
        const b = start();
        b.order({ side: 'SELL', sl: { rs: 12 }, tp: { rs: 30 }, trail: { pct: 12 } });      // sold at 99.95
        expect(b.pos().sl).toMatchObject({ trigger: 111.95, trail: 12 }); expect(b.pos().tp.price).toBe(69.95);
    });

    it('a trailing stop follows the closes up, never down', () => {
        const path = (i) => (i < 65 ? 100 : i < 70 ? 120 : i < 80 ? 112 : 105);
        const b = start({ ce: { c: path, o: path } });
        b.order({ sl: 90, trail: 10 });
        b.to(66); expect(b.pos().sl.trigger).toBe(110);
        b.to(75); expect(b.pos().sl.trigger).toBe(110);
        b.to(80); expect(b.b.trades[0].why).toBe('Trailing stop');
    });

    it('dragging: moved levels hold from the next slot on; a level on the wrong side is refused', () => {
        const b = start({ ce: { c: (i) => (i < 80 ? 100 : 94) , o: (i) => (i <= 80 ? 100 : 94) } });
        b.order({});
        b.apply({ k: 'prot', key: KEY, sl: { trigger: 95 }, tp: 130 });
        expect(b.pos()).toMatchObject({ sl: { trigger: 95 }, tp: { price: 130 } });
        b.apply({ k: 'prot', key: KEY, sl: { trigger: 101 } });
        expect(b.pos().sl.trigger).toBe(95);
        expect(b.b.news.at(-1)).toMatchObject({ kind: 'bad' });
        b.apply({ k: 'prot', key: KEY, tp: null });
        expect(b.pos().tp).toBeNull();
        b.to(80); expect(b.b.trades).toHaveLength(1);
    });
});

describe('the book', () => {
    it('averages adds, books part closes, turns round in one order', () => {
        const path = (i) => (i < 70 ? 100 : i < 80 ? 110 : 120);
        const b = start({ ce: { c: path } });
        b.order({ lots: 2 }); b.to(70); b.order({ lots: 2 });
        expect(b.pos().avg).toBeCloseTo((100.05 + 110.05) / 2, 6);
        b.to(80); b.order({ side: 'SELL', lots: 6, product: 'INTRADAY' });      // 4 closed, 2 sold short
        expect(b.pos()).toMatchObject({ units: -50, side: 'SELL' });
        // 6 lots where 4 stand: the last two cost one step more each → 120 − 0.05 − 0.0333 → on the step below
        expect(b.pos().avg).toBe(119.9);
        expect(b.b.trades[0]).toMatchObject({ units: 100 });
        const sum = b.b.trades.reduce((s, t) => s + t.charges, 0) + b.pos().charges;
        expect(sum).toBeCloseTo(b.b.charges, 6);
        const M = b.money();
        expect(M.net).toBeCloseTo(M.realised + M.open - M.charges, 6);
    });

    it('margin counts what is open and what waits, netted per contract; closing needs none', () => {
        const b = start();
        b.order({ side: 'SELL' }); b.order({ sym: PE, side: 'BUY', type: 'LIMIT', price: 90 });
        expect(b.legs()).toEqual([expect.objectContaining({ sym: CE, units: -25 }), expect.objectContaining({ sym: PE, units: 25, price: 90 })]);
        expect(b.opens({ sym: CE, side: 'BUY', lots: 1, product: 'INTRADAY' })).toBe(false);
        expect(b.opens({ sym: CE, side: 'BUY', lots: 2, product: 'INTRADAY' })).toBe(true);
        expect(b.legs([{ sym: CE, side: 'BUY', lots: 1 }])).toHaveLength(1);
    });

    it('an order the server refuses is kept with its reason', () => {
        const b = start();
        b.order({ side: 'SELL', lots: 90 }, { ok: false, why: 'Margin ₹20,00,000 needed, ₹5,00,000 there.' });
        expect(last(b)).toMatchObject({ status: 'REJECTED', reason: 'Margin ₹20,00,000 needed, ₹5,00,000 there.' });
        expect(b.pos()).toBeUndefined();
    });

    it('intraday positions are closed before the bell, overnight ones stay; day orders end with the day', () => {
        const b = start({ n: 720 });                          // an hour; square-off 20 minutes before its end
        b.order({}); b.order({ sym: PE, product: 'NORMAL' });
        const wait = b.order({ sym: PE, product: 'NORMAL', type: 'LIMIT', price: 50 });
        b.to(479); expect(b.pos()).toBeUndefined();
        expect(b.b.trades[0].why).toBe('Auto square-off');
        expect(b.order({}).reason).toMatch(/being closed for the day/);
        b.to(719); b.apply({ k: 'close' });
        expect(wait).toMatchObject({ status: 'CANCELLED', reason: 'the market closed' });
        expect(b.pos(PE, 'NORMAL').units).toBe(25);
        expect(b.order({ product: 'NORMAL' }).reason).toMatch(/has closed/);
    });

    it('on expiry day options settle at what they are worth', () => {
        const rules = { ...RULES, day: '2024-06-06', expiries: [{ ...RULES.expiries[0], calendarDays: 0 }] };
        const b = start({ n: 720, rules });
        b.order({ product: 'NORMAL' }); b.order({ sym: PE, product: 'NORMAL', side: 'SELL' });
        b.to(719); b.apply({ k: 'close' }); b.apply({ k: 'settle', prices: { IDX: 23140.35 } });
        expect(b.b.trades.map((t) => [t.sym, t.exit, t.why])).toEqual([[CE, 140.35, 'Expired'], [PE, 0, 'Expired']]);
    });

    it('the same log gives the same book', () => {
        const path = (i) => 100 + 8 * Math.sin(i / 9);
        const log = [[60, { lots: 3, sl: { pct: 5 }, tp: { pct: 4 } }], [90, { side: 'SELL', sym: PE, sl: 130 }], [140, { type: 'LIMIT', price: 95, lots: 9 }]];
        const run = () => { const b = start({ ce: { c: path, v: 900 }, pe: { c: (i) => 200 - path(i) } }); for (const [at, o] of log) { b.to(at); b.order(o); } b.to(900); return JSON.stringify(b.b); };
        expect(run()).toBe(run());
        expect(JSON.parse(run()).trades.length).toBeGreaterThan(0);
    });
});

describe('orders that make no sense are refused in words', () => {
    const cases = [
        [{ type: 'STOP', trigger: 95, price: 90 }, /buy stop waits above/], [{ type: 'STOP', side: 'SELL', trigger: 105, price: 100 }, /sell stop waits below/],
        [{ type: 'LIMIT', price: 100.03 }, /multiple of ₹0.05/], [{ lots: 0 }, /whole number/], [{ side: 'SELL', reduce: true }, /no open position/], [{ sym: 'IDX' }, /cannot be bought or sold/], [{ type: 'STOP', trigger: 105, price: 104 }, /cannot be below/],
    ];
    it.each(cases)('%o', (o, re) => { const b = start(); expect(b.order(o).reason).toMatch(re); expect(b.pos()).toBeUndefined(); });
});

describe('costs', () => {
    it('charges: fixed + rate per part, each rounded to the paisa', () => {
        const c = chargesFor(RULES.charges.table.option.SELL, 100 * 25);
        expect(c.parts).toEqual({ brokerage: 20, tax: 1.56, exchange: 1.24, sebi: 0, stamp: 0, gst: 3.82 });
        expect(c.total).toBe(26.62);
    });

    it('the page checks its arithmetic against the server\'s worked examples', () => {
        const ok = { charges: { table: RULES.charges.table, samples: [{ kind: 'option', side: 'SELL', price: 100, units: 25, parts: chargesFor(RULES.charges.table.option.SELL, 2500).parts }] }, depth: { lots: 4, samples: [{ lots: 14, half: 0.4, tick: 0.05, extra: 1.0285714285714287 }] } };
        expect(costsDiffer(ok)).toBeNull();
        expect(costsDiffer({ ...ok, charges: { ...ok.charges, samples: [{ ...ok.charges.samples[0], parts: { ...ok.charges.samples[0].parts, tax: 2.5 } }] } })).toMatch(/tax/);
        expect(costsDiffer({ ...ok, depth: { lots: 5, samples: ok.depth.samples } })).toMatch(/large order/);
        expect(depthExtra({ lots: 4, D: 4, half: 1, tick: 0.05 })).toBe(0);
    });

    it('prices land on the contract\'s step', () => { expect(toTick(100.03, 0.05, 1)).toBe(100.05); expect(toTick(100.03, 0.05, -1)).toBe(100); expect(toTick(0.01, 0.05, -1)).toBe(0.05); expect(sym({ sym: 'X' }, 2, { c: [1, 2] }).c[1]).toBe(200); expect(T0 % 1000).toBe(0); });
});
