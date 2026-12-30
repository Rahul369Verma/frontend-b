/** The price lines of orders and positions: where their pills go, what is under the hand, and what is painted. */
import { describe, expect, it, vi } from 'vitest';
import { hitLevel, layout, paintLevels, paintMarks } from '../levels.js';

const box = { w: 600, h: 300, y: (p) => 400 - p }, w7 = (t) => t.length * 7;
const L = (id, price, o = {}) => ({ id, price, tone: 'buy', qty: '1', text: 'Buy limit', x: true, drag: true, ...o });
const LOOK = { buy: 'B', sell: 'S', stop: 'R', up: 'U', down: 'D', alert: 'A', text: 'T', muted: 'M', surface: 'F', onFill: 'W', font: '11px x' };
const ctx = () => { const said = []; const c = { said, set fillStyle(v) { c.fill_ = v; }, get fillStyle() { return c.fill_; }, measureText: (t) => ({ width: w7(t) }), fillText: (t, x, y) => said.push([t, c.fill_, x, y]) }; for (const k of ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill', 'closePath', 'setLineDash', 'fillRect', 'strokeRect']) c[k] = vi.fn(); return c; };

describe('where the pills go', () => {
    it('at the right end of their line; close prices side by side, never one over another', () => {
        const pills = layout([L('a', 300), L('b', 295), L('c', 290), L('far', 150)], box, w7);
        expect(pills.map((p) => p.id)).toEqual(['a', 'b', 'c', 'far']);
        expect(pills[0].x1).toBe(592); expect(pills[1].x1).toBeLessThan(pills[0].x0); expect(pills[3].x1).toBe(592);
        for (const a of pills) for (const b of pills) if (a !== b) expect(Math.abs(a.cy - b.cy) >= 20 || a.x1 <= b.x0 || b.x1 <= a.x0).toBe(true);
    });

    it('with no room beside each other, below each other', () => {
        const pills = layout(Array.from({ length: 5 }, (_, i) => L(`p${i}`, 300 + i)), { ...box, w: 170 }, w7);
        expect(new Set(pills.map((p) => Math.round(p.cy))).size).toBe(5);
    });

    it('a line off the screen keeps its pill at the edge with an arrow; one without a place is left out', () => {
        const [up, down] = layout([L('up', 900), L('down', 10), L('none', NaN)], box, w7);
        expect([up.off, up.cy, up.parts.find((p) => p.id === 'text').text]).toEqual(['↑', 12, '↑ Buy limit']);
        expect([down.off, down.cy]).toEqual(['↓', 288]);
    });
});

describe('what is under the hand', () => {
    const pills = layout([L('a', 300), L('pos', 200, { chips: ['SL', 'TP'], drag: false })], box, w7), mid = (p, id) => { const q = p.parts.find((x) => x.id === id); return [q.x + q.w / 2, p.cy]; };
    it('the ×, a handle, the pill, the line; a finger reaches further', () => {
        expect(hitLevel(pills, ...mid(pills[0], 'x')).part).toBe('x'); expect(hitLevel(pills, ...mid(pills[1], 'chip:TP')).part).toBe('chip:TP');
        expect(hitLevel(pills, ...mid(pills[0], 'text'))).toMatchObject({ level: { id: 'a' }, part: 'pill' });
        expect(hitLevel(pills, 20, 103)).toMatchObject({ level: { id: 'a' }, part: 'line' });
        expect(hitLevel(pills, 20, 110)).toBe(null); expect(hitLevel(pills, 20, 110, { fat: true }).part).toBe('line');
        expect(hitLevel(pills, 20, 200)).toBe(null);                         // a position's own line cannot be dragged
    });
});

describe('what is painted', () => {
    it('each pill in its tone, the money in its own colour, no line for one off the screen', () => {
        const c = ctx(), pills = layout([L('a', 300, { tone: 'stop', text: '-₹500', textTone: 'down' }), L('off', 900), L('pos', 200, { chips: ['SL', 'TP'], solid: true, text: '+₹20', textTone: 'up', tone: 'odd' })], box, w7);
        paintLevels(c, pills, 600, LOOK, { hot: 'a' });
        const ink = (t) => c.said.find((s) => s[0] === t)[1];
        expect([ink('-₹500'), ink('+₹20'), ink('SL'), ink('×')]).toEqual(['D', 'U', 'W', 'M']);
        expect(c.stroke).toHaveBeenCalledTimes(2); expect(c.setLineDash).toHaveBeenCalledWith([]);
    });

    it('fills: a triangle each, words only where they do not run into the last ones', () => {
        const c = ctx(), P = { w: 600, idx: (t) => t, xi: (k) => k * 10, y: (p) => 400 - p, close: () => 100 };
        paintMarks(c, [{ t: 5, p: 100, side: 'BUY', text: 'Buy 1' }, { t: 6, side: 'SELL', text: 'Sell 1' }, { t: 20, p: 100, side: 'SELL', text: 'Sell 1' }, { t: 900, p: 1, side: 'BUY', text: 'off' }, { t: 8, p: NaN, side: 'BUY' }], P, LOOK);
        expect(c.fill).toHaveBeenCalledTimes(3); expect(c.said.map((s) => s[0])).toEqual(['Buy 1', 'Sell 1']);
        expect(c.said[0][3]).toBe(314); expect(c.said[1][3]).toBe(286);      // under a buy, over a sell
    });
});
