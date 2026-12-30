import { describe, expect, it, vi } from 'vitest';
import { candleAt, indexOf, timeAt } from '../scale.js';
import { FIB, TOOLS, hitOf, isDrawing, moved, paint, shapeOf } from '../drawings.js';

// two sessions of 5-minute candles with a night between them
const feed = { sec: 300, t: [1000, 1300, 1600, 90000, 90300, 90600] };

describe('time on the candles', () => {
    it('is a place with a fraction, across nights and past both ends', () => {
        expect([999, 1000, 1299, 1300, 95000].map((t) => candleAt(feed.t, t))).toEqual([-1, 0, 0, 1, 5]);
        expect(indexOf(feed, 1420)).toBeCloseTo(1.4, 9);
        expect(indexOf(feed, 50000)).toBeCloseTo(2.999, 9);                    // the night has no width
        expect(indexOf(feed, 90600 + 900)).toBe(8); expect(indexOf(feed, 700)).toBe(-1);
        for (const t of [700, 1000, 1420, 90450, 92000]) expect(timeAt(feed, indexOf(feed, t))).toBeCloseTo(t, 6);
    });

    it('a line keeps its instants when the time frame changes', () => {
        const hour = { sec: 3600, t: [0, 90000] };
        expect(indexOf(hour, 1420)).toBeCloseTo(1420 / 3600, 9);
    });
});

// 10 px a candle, 2 px a rupee, price 100 at y = 200
const P = { w: 400, h: 400, x: (t) => indexOf(feed, t) * 10 + 5, y: (p) => 200 - (p - 100) * 2, idx: (t) => indexOf(feed, t), fmt: (p) => p.toFixed(1) };
const d = (type, ...pts) => ({ id: 'd', type, pts: pts.map(([t, p]) => ({ t, p })) });

describe('shapes', () => {
    it('every tool draws something that can be grabbed where it is drawn', () => {
        for (const { id, n } of TOOLS) {
            const three = id === 'channel' || id === 'long' || id === 'short';
            const x = d(id, [1000, 100], [1600, 130], ...(three ? [[1600, 90]] : [])), s = shapeOf(id === 'text' ? { ...x, text: 'note' } : n === 1 && !three ? { ...x, pts: x.pts.slice(0, 1) } : x, P);
            const ctx = fakeCtx(); paint(ctx, s, x, LOOK, { active: true });
            expect(ctx.stroke.mock.calls.length + ctx.fillText.mock.calls.length, id).toBeGreaterThan(0);
            const on = s.segs[0] ? [(s.segs[0].a.x + s.segs[0].b.x) / 2, (s.segs[0].a.y + s.segs[0].b.y) / 2] : [s.labels[0].x0 + 2, s.labels[0].y - 3];
            expect(hitOf(s, ...on), id).not.toBeNull();
            expect(hitOf(s, 399, 399), id).toBeNull();
        }
    });

    it('rays and extended lines reach the edge; a level spans the pane', () => {
        const [r] = shapeOf(d('ray', [1000, 100], [1300, 100]), P).segs; expect(r.b.x).toBe(400);
        const [e] = shapeOf(d('extended', [1300, 100], [1600, 110]), P).segs; expect(e.a.x).toBeCloseTo(0, 9); expect(e.b.y).toBeCloseTo(0, 0);
        const h = shapeOf(d('hline', [1300, 110]), P); expect([h.segs[0].a.x, h.segs[0].b.x, h.segs[0].a.y, h.axis]).toEqual([0, 400, 180, 110]);
    });

    it('Fibonacci levels run from the end of the move back to its start', () => {
        const s = shapeOf(d('fib', [1000, 100], [1600, 200]), P);
        expect(s.labels.map((l) => l.text).slice(0, 7)).toEqual(['0 (200.0)', '0.236 (176.4)', '0.382 (161.8)', '0.5 (150.0)', '0.618 (138.2)', '0.786 (121.4)', '1 (100.0)']);
        expect(s.segs).toHaveLength(FIB.length + 1);
    });

    it('a channel stays parallel; the ruler and the position tool say the numbers', () => {
        const c = shapeOf(d('channel', [1000, 100], [1600, 130], [1300, 90]), P).segs;
        expect((c[0].b.y - c[0].a.y) / (c[0].b.x - c[0].a.x)).toBeCloseTo((c[1].b.y - c[1].a.y) / (c[1].b.x - c[1].a.x), 9);
        expect(shapeOf(d('measure', [1000, 100], [1600, 95]), P).labels[0].text).toBe('-5 (-5.00%) · 2 candles, 10m');
        const l = shapeOf(d('long', [1000, 100], [1600, 130], [1600, 90]), P).labels.map((x) => x.text);
        expect(l).toEqual(['Target 130.0 (+30, +30.00%)', 'Stop 90.0 (-10, -10.00%)', 'Risk 1 : reward 3.00']);
        expect(shapeOf(d('short', [1000, 100], [1600, 80], [1600, 95]), P).labels[2].text).toMatch(/wrong side/);
    });

    it('grabbing a point moves the point, grabbing the line moves all; a finger needs less aim', () => {
        const x = d('trend', [1000, 100], [1600, 130]), s = shapeOf(x, P);
        expect(hitOf(s, 6, 201)).toBe(0); expect(hitOf(s, 25, 141)).toBe(1); expect(hitOf(s, 15, 171)).toBe('body');
        expect(hitOf(s, 40, 141)).toBeNull(); expect(hitOf(s, 40, 141, { fat: true })).toBe(1);
        const by = { di: 1, dp: 5, idx: (t) => indexOf(feed, t), time: (i) => timeAt(feed, i) };
        expect(moved(x, 1, by).pts).toEqual([{ t: 1000, p: 100 }, { t: 90000, p: 135 }]);
        expect(moved(x, 'body', by).pts[0]).toEqual({ t: 1300, p: 105 });
    });

    it('a broken saved drawing is left out', () => {
        expect([d('trend', [1, 2], [3, 4]), d('nope', [1, 2]), d('trend', [1, null]), null, { type: 'trend' }].map(isDrawing)).toEqual([true, false, false, false, false]);
        expect(shapeOf(d('trend', [1000, 100], [1600, 130]), { ...P, y: () => null * NaN })).toBeNull();
    });
});

const LOOK = { color: '#39f', up: '#0a0', down: '#a00', text: '#fff', surface: '#000', font: '11px x', fontBig: '14px x', size: 11, sizeBig: 14 };
function fakeCtx() { const c = { measureText: (t) => ({ width: t.length * 6 }) }; for (const k of ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'fill', 'stroke', 'setLineDash', 'fillRect', 'fillText', 'arc']) c[k] = vi.fn(); return c; }
