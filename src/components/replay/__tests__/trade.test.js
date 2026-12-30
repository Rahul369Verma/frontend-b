import { describe, expect, it } from 'vitest';
import { Market } from '../engine/market';
import { Broker, keyOf, newBook } from '../engine/broker';
import { day, CE, PE, KNOBS } from '../engine/__tests__/fake';
import { dragWords, dropped, levelsOf, marksOf, orderFrom, partOf, removed, stopLimit } from '../trade';
import { hitLevel, layout } from '../charts/levels';

function setup() {
    const d = day(), m = new Market(d.base, d.rules); m.addPart('2024-06-06', d.opts);
    const B = new Broker({ market: m, book: newBook(5e5), rules: { ...KNOBS }, fromI: 60 });
    const put = (o) => B.apply({ k: 'order', o: { sym: CE, side: 'BUY', type: 'MARKET', lots: 2, product: 'INTRADAY', ...o }, m: { ok: true } });
    const book = () => ({ positions: Object.values(B.b.positions).map((p) => ({ ...p, pnl: B.pnlOf(p) })), orders: B.b.orders, fills: B.b.fills });
    return { m, B, put, book };
}
const KEY = keyOf(CE, 'INTRADAY');
const width = (t) => t.length * 6;

describe('the lines of a chart', () => {
    it('a position with what is waiting, each removable by its ×', () => {
        const { m, put, book } = setup();
        put({ sl: 90.05 }); put({ type: 'LIMIT', price: 85, lots: 1 }); put({ type: 'STOP', side: 'SELL', trigger: 95, price: 92, lots: 1 }); put({ sym: PE });
        const L = levelsOf({ book: book(), alerts: [{ id: 'a1', sym: CE, price: 130, dir: 1, firedI: null }, { id: 'a2', sym: CE, price: 70, dir: -1, firedI: 5 }], sym: CE, market: m });
        expect(L.map((l) => [l.id, l.price, l.qty, l.text])).toEqual([[`pos|${KEY}`, 100.05, '2', '-₹2.5'], [`sl|${KEY}`, 90.05, '2', 'SL -₹500'], ['ord|2', 85, '1', 'Buy limit'], ['ord|3', 95, '1', 'Sell stop'], ['al|a1', 130, null, 'Alert ↑']]);
        expect(L[0].chips).toEqual(['TP']);
        expect(L.map((l) => removed(l))).toEqual([{ call: 'exit', args: [KEY] }, { call: 'protect', args: [KEY, { sl: null }] }, { call: 'cancel', args: [2] }, { call: 'cancel', args: [3] }, { call: 'removeAlert', args: ['a1'] }]);
    });

    it('dragging says what it would earn or lose, and that a level is on the wrong side', () => {
        const { put, book } = setup(); put({});
        expect(partOf(`SL|pos|${KEY}`)).toMatchObject({ kind: 'sl', key: KEY });
        expect(dragWords({ id: `SL|pos|${KEY}`, price: 90.05, book: book(), ltp: 100 })).toEqual({ text: 'SL -₹500 (-10.00%)', textTone: 'down' });
        expect(dragWords({ id: `tp|${KEY}`, price: 95, book: book(), ltp: 100 }).text).toBe('Target: must be above 100.00');
        expect(dragWords({ id: 'ord|9', price: 95, book: book(), ltp: 100 })).toEqual({ text: '95.00' });
    });

    it('letting go moves the stop (its trail stays), the target, the order, the alert', () => {
        const { put, book } = setup(); put({ sl: 90, trail: 5 }); put({ type: 'STOP', side: 'SELL', trigger: 95, price: 85.5, lots: 1 }); put({ type: 'LIMIT', price: 80, lots: 1 });
        const at = (id, price) => dropped({ id, price, book: book(), tick: 0.05 });
        expect(at(`sl|${KEY}`, 93)).toEqual({ call: 'protect', args: [KEY, { sl: { trigger: 93, trail: 5 } }] });
        expect(at(`TP|pos|${KEY}`, 140)).toEqual({ call: 'protect', args: [KEY, { tp: 140 }] });
        expect(at('ord|2', 97)).toEqual({ call: 'modify', args: [2, { trigger: 97, price: 87.3 }] });
        expect(at('ord|3', 82)).toEqual({ call: 'modify', args: [3, { price: 82 }] });
        expect(at('al|x', 82)).toEqual({ call: 'setAlert', args: ['x', 82] });
        expect(at('ord|77', 82)).toBeNull();
    });
});

describe('a ticket becomes an order', () => {
    const info = { sym: CE, tick: 0.05 }, t = { lots: 3, product: 'NORMAL', type: 'MARKET', sl: 10, tp: 20, unit: 'pct', trail: false };
    it('market with percent distances; limit with rupee distances from its own price', () => {
        expect(orderFrom({ ticket: t, info, side: 'BUY', bufferPct: 10 })).toEqual({ sym: CE, side: 'BUY', type: 'MARKET', lots: 3, product: 'NORMAL', sl: { pct: 10 }, tp: { pct: 20 }, trail: null });
        expect(orderFrom({ ticket: { ...t, unit: 'rs', trail: true }, info, side: 'SELL', type: 'LIMIT', price: 100, bufferPct: 10 })).toMatchObject({ price: 100, sl: 110, tp: 80, trail: 10 });
        expect(orderFrom({ ticket: { ...t, unit: 'rs' }, info, side: 'SELL', bufferPct: 10 })).toMatchObject({ sl: { rs: 10 }, tp: { rs: 20 } });
        expect(orderFrom({ ticket: { ...t, sl: 0, tp: null }, info, side: 'BUY', type: 'STOP', price: 120, bufferPct: 10 })).toMatchObject({ trigger: 120, price: 132, sl: null, tp: null });
        expect(stopLimit('SELL', 33.35, 10, 0.05)).toBe(30);
    });
});

describe('pills', () => {
    const P = { w: 600, h: 300, y: (p) => 300 - p };
    it('close prices sit side by side, a far one keeps its pill at the edge', () => {
        const L = [{ id: 'a', price: 100, text: 'SL', x: true, drag: true }, { id: 'b', price: 104, text: 'Buy limit', x: true, drag: true }, { id: 'c', price: 900, text: 'Target', drag: true }];
        const got = Object.fromEntries(layout(L, P, width).map((p) => [p.id, p]));
        expect(got.b.x1).toBe(592); expect(got.a.x1).toBeLessThan(got.b.x0);
        expect(got.c).toMatchObject({ off: '↑', cy: 12 }); expect(got.c.parts[0].text).toBe('↑ Target');
        const pills = Object.values(got), x = got.a.parts.at(-1);
        expect(hitLevel(pills, x.x + 3, got.a.cy)).toMatchObject({ part: 'x', level: { id: 'a' } });
        expect(hitLevel(pills, 50, 201)).toMatchObject({ part: 'line', level: { id: 'a' } });
        expect(hitLevel(pills, 50, 230)).toBeNull();
    });
    it('on a narrow chart they go one below the other, and none is lost', () => {
        const L = Array.from({ length: 5 }, (_, k) => ({ id: String(k), price: 100 + k, text: 'Sell limit', x: true, drag: true }));
        const got = layout(L, { ...P, w: 130 }, width);
        expect(new Set(got.map((p) => p.cy)).size).toBe(5);
    });
});

it('fills mark their own chart at their price and the index\'s chart with the contract', () => {
    const { m, put, book } = setup(); put({}); put({ sym: PE, side: 'SELL' });
    expect(marksOf({ fills: book().fills, sym: CE, market: m })).toEqual([{ t: m.timeOf(60) / 1000 - 1, p: 100.05, side: 'BUY', text: 'B 2' }]);
    expect(marksOf({ fills: book().fills, sym: 'IDX', market: m }).map((x) => [x.p, x.text])).toEqual([[null, 'B 23000 CE'], [null, 'S 23000 PE']]);
});
