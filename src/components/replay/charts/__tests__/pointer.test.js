/** The hand on a chart: drawing, moving a drawing, dragging an order line, and what is left to the chart library. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pointer } from '../pointer.js';
import { hitLevel, layout } from '../levels.js';
import { indexOf } from '../scale.js';

const feed = { sec: 60, t: Array.from({ length: 100 }, (_, i) => 6000 + i * 60), length: 100 };
let el, on, v, ptr, shape;
/** 10 px a candle, ₹1 a px, ₹1000 at the top. */
function view() {
    const P = { w: 1000, h: 400, bar: 10, idx: (t) => indexOf(feed, t), p: (y) => 1000 - y };
    return {
        feed, tick_: 0.05, tool: null, style: { color: 'red' }, draft: null, ruler: null, dragging: null, selected: null, locked: false, hot: null, levels: [], repaint: vi.fn(),
        P: () => P, pane: () => ({ w: 1000, h: 400 }), inside: (x, y) => x >= 0 && y >= 0 && x <= 1000 && y <= 400, main: { coordinateToPrice: (y) => 1000 - y },
        toTick: (p) => Math.round(p * 20) / 20, snap: (x, y) => ({ t: feed.t[Math.round(x / 10)], p: 1000 - y }),
        hitLevel(x, y, o) { return hitLevel(layout(this.levels, { w: 1000, h: 400, y: (p) => 1000 - p }, (t) => t.length * 7), x, y, o); }, hitDrawing: () => shape,
    };
}
const send = (type, x, y, o = {}) => { const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0, ...o }); Object.defineProperty(e, 'pointerType', { value: o.pointerType || 'mouse' }); (type === 'pointerup' || type === 'pointercancel' ? window : el).dispatchEvent(e); return e; };
const drag = (from, to, o) => { send('pointerdown', ...from, o); send('pointermove', ...to, o); send('pointerup', ...to, o); };

beforeEach(() => {
    el = document.createElement('div'); document.body.append(el); shape = null; v = view();
    on = Object.fromEntries(['over', 'menu', 'select', 'changed', 'drawn', 'text', 'drop', 'pick', 'chip', 'remove', 'edit'].map((k) => [k, vi.fn()]));
    ptr = new Pointer(el, v, on);
});
afterEach(() => { ptr.destroy(); el.remove(); vi.useRealTimers(); });

describe('drawing', () => {
    it('two clicks make a line; one long drag makes it too', () => {
        v.tool = 'trend';
        drag([100, 50], [100, 50]); expect(on.drawn).not.toHaveBeenCalled();
        send('pointermove', 200, 80);
        expect(v.draft.pts).toEqual([{ t: feed.t[10], p: 950 }, { t: feed.t[20], p: 920 }]);
        drag([300, 100], [300, 100]);
        expect(on.drawn.mock.calls[0][0]).toMatchObject({ type: 'trend', color: 'red', pts: [{ t: feed.t[10], p: 950 }, { t: feed.t[30], p: 900 }] });
        expect(on.drawn.mock.calls[0][0].id).not.toBe('new');
        drag([100, 50], [400, 90]);
        expect(on.drawn.mock.calls[1][0].pts[1]).toEqual({ t: feed.t[40], p: 910 });
        expect(v.draft).toBe(null);
    });

    it('a horizontal line takes one click, a brush the whole stroke, words ask for the words', () => {
        v.tool = 'hline'; drag([100, 50], [100, 50]);
        expect(on.drawn.mock.calls[0][0]).toMatchObject({ type: 'hline', pts: [{ p: 950 }] });
        v.tool = 'brush'; send('pointerdown', 10, 10); for (let x = 20; x <= 60; x += 10) send('pointermove', x, x); send('pointerup', 60, 60);
        expect(on.drawn.mock.calls[1][0].pts).toHaveLength(6);
        drag([10, 10], [10, 10]);
        expect(on.drawn).toHaveBeenCalledTimes(2);                             // a dot is no stroke
        v.tool = 'text'; send('pointerdown', 50, 60); send('pointerup', 50, 60);
        expect(on.text).toHaveBeenCalledWith({ x: 50, y: 60, q: { t: feed.t[5], p: 940 } });
    });

    it('a planned long starts with twice the reward of its risk; a short the other way round', () => {
        v.tool = 'long'; drag([100, 200], [100, 200]);
        const [entry, target, stop] = on.drawn.mock.calls[0][0].pts;
        expect(target.p - entry.p).toBeCloseTo(2 * (entry.p - stop.p), 6); expect(target.p).toBeGreaterThan(entry.p); expect(target.t).toBe(stop.t);
        v.tool = 'short'; drag([100, 200], [100, 200]);
        const [e2, t2, s2] = on.drawn.mock.calls[1][0].pts;
        expect(t2.p).toBeLessThan(e2.p); expect(s2.p).toBeGreaterThan(e2.p);
    });

    it('the ruler stays on the screen only, and Escape drops what is half made', () => {
        v.tool = 'measure'; drag([100, 50], [200, 90]);
        expect(on.drawn).toHaveBeenCalledWith(null); expect(v.ruler).toBeTruthy();
        expect(ptr.drop()).toBe(true); expect(v.ruler).toBe(null); expect(ptr.drop()).toBe(false);
    });
});

describe('a drawing that is there', () => {
    const line = { id: 'a', type: 'trend', pts: [{ t: feed.t[10], p: 900 }, { t: feed.t[20], p: 880 }] };
    it('is chosen by a click, moved whole by its body and by one end by its handle', () => {
        shape = { d: line, part: 'body' };
        drag([150, 110], [150, 110]); expect(on.select).toHaveBeenCalledWith('a'); expect(on.changed).not.toHaveBeenCalled();
        drag([150, 110], [170, 100]);
        expect(on.changed.mock.calls[0][0].pts).toEqual([{ t: feed.t[12], p: 910 }, { t: feed.t[22], p: 890 }]);
        shape = { d: line, part: 1 }; drag([200, 120], [300, 150]);
        expect(on.changed.mock.calls[1][0].pts).toEqual([line.pts[0], { t: feed.t[30], p: 850 }]);
    });

    it('does not move when it is locked; a click beside it lets go of it; a double click edits it', () => {
        shape = { d: { ...line, locked: true }, part: 'body' }; drag([150, 110], [250, 60]); expect(on.changed).not.toHaveBeenCalled();
        send('dblclick', 150, 110); expect(on.edit.mock.calls[0][0].id).toBe('a');
        shape = null; v.selected = 'a'; send('pointerdown', 5, 5); expect(on.select).toHaveBeenLastCalledWith(null);
    });

    it('the target and stop of a planned trade share their right edge', () => {
        shape = { d: { id: 'p', type: 'long', pts: [{ t: feed.t[10], p: 900 }, { t: feed.t[20], p: 920 }, { t: feed.t[20], p: 890 }] }, part: 1 };
        drag([200, 80], [300, 70]);
        expect(on.changed.mock.calls[0][0].pts).toEqual([{ t: feed.t[10], p: 900 }, { t: feed.t[30], p: 930 }, { t: feed.t[30], p: 890 }]);
    });
});

describe('an order line', () => {
    const stop = { id: 'sl|k', price: 900, tone: 'stop', qty: '1', text: 'SL', x: true, drag: true }, pos = { id: 'pos|k', price: 800, tone: 'buy', qty: '1', text: '+₹10', x: true, chips: ['SL', 'TP'] };
    const pillOf = (l, part) => { const p = layout([l], { w: 1000, h: 400, y: (q) => 1000 - q }, (t) => t.length * 7)[0]; const q = p.parts.find((x) => x.id === part); return [q.x + q.w / 2, p.cy]; };
    it('is dragged to a price on the step and let go there; a click without a drag picks it', () => {
        v.levels = [stop];
        send('pointerdown', 50, 100); send('pointermove', 50, 120.03);
        expect(v.dragging).toMatchObject({ id: 'sl|k', price: 879.95 });
        send('pointerup', 50, 120.03); expect(on.drop).toHaveBeenCalledWith('sl|k', 879.95); expect(v.dragging).toBe(null);
        drag([50, 100], [50, 101]); expect(on.pick.mock.calls[0][0]).toBe('sl|k'); expect(on.drop).toHaveBeenCalledTimes(1);
        send('pointerdown', 50, 100); send('pointermove', 50, 5000); send('pointerup', 50, 5000); expect(on.drop.mock.calls[1][1]).toBe(600);   // not off the chart
    });

    it('its × removes it only when the press ends on the ×', () => {
        v.levels = [stop]; const x = pillOf(stop, 'x');
        drag(x, [x[0], x[1] + 90]); expect(on.remove).not.toHaveBeenCalled();
        drag(x, x); expect(on.remove).toHaveBeenCalledWith('sl|k');
    });

    it('SL and TP handles of a position: a click asks, a drag puts one', () => {
        v.levels = [pos]; const c = pillOf(pos, 'chip:SL');
        drag(c, c); expect(on.chip).toHaveBeenCalledWith('SL|pos|k');
        drag(c, [c[0], c[1] + 40]); expect(on.drop).toHaveBeenCalledWith('SL|pos|k', 760);
    });

    it('a cancelled touch leaves the line where it was', () => {
        v.levels = [stop]; send('pointerdown', 50, 100); send('pointermove', 50, 150); send('pointercancel', 0, 0); send('pointerup', 50, 150);
        expect(on.drop).not.toHaveBeenCalled(); expect(v.dragging).toBe(null);
    });

    it('shows by the cursor what can be done', () => {
        v.levels = [stop]; send('pointermove', 50, 100); expect(el.style.cursor).toBe('ns-resize'); expect(v.hot).toBe('sl|k');
        send('pointermove', ...pillOf(stop, 'x')); expect(el.style.cursor).toBe('pointer');
        send('pointermove', 50, 300); expect(el.style.cursor).toBe('default'); expect(v.hot).toBe(null);
        shape = { d: { id: 'a' }, part: 'body' }; send('pointermove', 50, 300); expect(el.style.cursor).toBe('move');
        v.tool = 'trend'; send('pointermove', 50, 300); expect(el.style.cursor).toBe('crosshair');
        send('pointerleave', 0, 0); expect(on.over).toHaveBeenLastCalledWith(null);
    });
});

describe('the menu', () => {
    it('a right click opens it at the price; so does a long press, but not a scroll', () => {
        expect(send('contextmenu', 120, 40).defaultPrevented).toBe(true);
        expect(on.menu).toHaveBeenCalledWith({ x: 120, y: 40, price: 960, t: feed.t[12], drawing: null });
        vi.useFakeTimers();
        const t = { pointerType: 'touch' };
        send('pointerdown', 120, 40, t); vi.advanceTimersByTime(600); expect(on.menu).toHaveBeenCalledTimes(2);
        send('pointerdown', 120, 40, t); send('pointermove', 160, 40, t); vi.advanceTimersByTime(600); expect(on.menu).toHaveBeenCalledTimes(2);
        send('contextmenu', 5000, 40); expect(on.menu).toHaveBeenCalledTimes(2);
    });

    it('the right button never starts a drag, and the library is kept out only while a press is ours', () => {
        v.levels = [{ id: 'sl|k', price: 900, tone: 'stop', qty: '1', text: 'SL', drag: true }];
        send('pointerdown', 50, 100, { button: 2 }); expect(ptr.press).toBe(null);
        expect(send('mousedown', 50, 100).defaultPrevented).toBe(false);
        send('pointerdown', 50, 100); expect(send('mousedown', 50, 100).defaultPrevented).toBe(true);
    });
});
