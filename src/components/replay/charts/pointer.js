/**
 * The pointer on a chart: drawing, moving drawings, dragging order lines. It listens before the library does (capture)
 * and keeps an event only when it has a use for it; everything else (scrolling, zooming, the crosshair) stays the library's.
 */
import { moved, newId, toolOf } from './drawings';
import { timeAt } from './scale';

const MOVE = 4;                    // px: less is a click
const LONG_PRESS_MS = 550;

export class Pointer {
    constructor(el, view, on) {
        Object.assign(this, { el, v: view, on, press: null, k: 0 });
        el.style.touchAction = 'none';
        const cap = { capture: true };
        this.off = [];
        const add = (t, name, f, o) => { t.addEventListener(name, f, o); this.off.push(() => t.removeEventListener(name, f, o)); };
        add(el, 'pointerdown', (e) => this.down(e), cap);
        add(el, 'pointermove', (e) => this.move(e), cap);
        add(window, 'pointerup', (e) => this.up(e), cap);
        add(window, 'pointercancel', () => this.cancel(), cap);
        add(el, 'pointerleave', () => { if (!this.press) this.over(null); }, cap);
        // the library starts scrolling on these; not when the press is ours
        const mine = (e) => { if (this.press) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } };
        add(el, 'mousedown', mine, cap);
        add(el, 'touchstart', mine, { capture: true, passive: false });
        add(el, 'touchmove', mine, { capture: true, passive: false });
        add(el, 'contextmenu', (e) => { e.preventDefault(); this.menu(this.at(e)); }, cap);
        add(el, 'dblclick', (e) => { const p = this.at(e), h = view.hitDrawing(p.x, p.y); if (h) { e.stopPropagation(); if (on.edit) on.edit(h.d, p); } }, cap);
    }

    destroy() { clearTimeout(this.long); for (const f of this.off) f(); }

    at(e) { const r = this.el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, fat: e.pointerType === 'touch' }; }

    menu(p) { const { v } = this, q = v.inside(p.x, p.y) && v.snap(p.x, p.y); if (q && this.on.menu) this.on.menu({ x: p.x, y: p.y, price: q.p, t: q.t, drawing: (v.hitDrawing(p.x, p.y) || {}).d || null }); }

    /** What the pointer rests on: its cursor, and where the "+" beside the price axis goes. */
    over(p) {
        const { v, on } = this;
        if (on.over) on.over(p && v.inside(p.x, p.y) ? { ...p, w: v.pane().w } : null);
        if (!p || v.tool) { this.cursor(null); return; }
        const L = v.inside(p.x, p.y) ? v.hitLevel(p.x, p.y) : null, D = !L && v.inside(p.x, p.y) ? v.hitDrawing(p.x, p.y) : null;
        const hot = L ? L.level.id : null;
        if (hot !== v.hot) { v.hot = hot; v.repaint(); }
        this.cursor(L ? (L.part === 'x' ? 'pointer' : L.level.drag || L.part.startsWith('chip:') ? 'ns-resize' : 'default') : D ? (D.part === 'body' ? 'move' : 'pointer') : null);
    }

    cursor(c) { this.el.style.cursor = c || (this.v.tool ? 'crosshair' : 'default'); }

    down(e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const { v, on } = this, p = this.at(e);
        if (v.ruler) { v.ruler = null; v.repaint(); }
        if (!v.inside(p.x, p.y)) return;
        const start = { x0: p.x, y0: p.y, far: false };
        if (v.tool) { this.press = { kind: 'draw', ...start }; this.click(p, true); return; }
        const L = v.hitLevel(p.x, p.y, p);
        if (L && (L.part === 'x' || L.part.startsWith('chip:') || L.level.drag)) {
            if (L.part === 'x') { this.press = { kind: 'x', id: L.level.id, ...start }; return; }
            const chip = L.part.startsWith('chip:') ? L.part.slice(5) : null;
            this.press = { kind: 'level', id: chip ? `${chip}|${L.level.id}` : L.level.id, level: L.level, chip, ...start };
            return;
        }
        const D = v.hitDrawing(p.x, p.y, p);
        if (D) { if (on.select) on.select(D.d.id); this.press = { kind: 'shape', d: D.d, part: D.part, from: v.snap(p.x, p.y), fixed: v.locked || D.d.locked, ...start }; return; }
        if (v.selected && on.select) on.select(null);
        if (p.fat) { clearTimeout(this.long); this.wait = p; this.long = setTimeout(() => { if (this.wait) this.menu(this.wait); }, LONG_PRESS_MS); }
    }

    move(e) {
        const p = this.at(e), { v, press: g } = this;
        if (this.wait && Math.hypot(p.x - this.wait.x, p.y - this.wait.y) > MOVE * 2) this.wait = null;
        if (!g) { if (v.draft && v.draft.id === 'new') this.follow(p); if (e.pointerType !== 'touch') this.over(p); return; }
        if (!g.far && Math.hypot(p.x - g.x0, p.y - g.y0) > MOVE) g.far = true;
        if (!g.far) return;
        if (g.kind === 'draw') this.follow(p, true);
        else if (g.kind === 'level') this.pull(p);
        else if (g.kind === 'shape' && !g.fixed) {
            const P = v.P(), q = v.snap(p.x, p.y);
            if (!P || !q || !g.from) return;
            const di = Math.round(P.idx(q.t) - P.idx(g.from.t));
            v.draft = g.part === 'body' ? moved(g.d, 'body', { di, dp: q.p - g.from.p, idx: P.idx, time: (i) => timeAt(v.feed, i) }) : { ...moved(g.d, g.part, { di: 0, dp: 0, idx: P.idx, time: (i) => i }), pts: this.point(g.d, g.part, q) };
            v.repaint();
        }
    }

    /** One point of a drawing put at `q`; a position's target and stop share their right edge. */
    point(d, k, q) {
        if ((d.type === 'long' || d.type === 'short')) return d.pts.map((x, i) => (i === k ? { t: k ? q.t : q.t, p: q.p } : k && i ? { ...x, t: q.t } : x));
        return d.pts.map((x, i) => (i === k ? q : x));
    }

    /** An order line under the pointer: its price, its words, and whether it may be left there. */
    pull(p) {
        const { v, on, press: g } = this, h = v.pane().h, raw = v.main.coordinateToPrice(Math.max(0, Math.min(h, p.y)));
        if (raw == null) return;
        const price = Math.max(v.tick_, v.toTick(raw));
        v.dragging = { id: g.id, price, level: { ...(g.chip ? { tone: g.chip === 'SL' ? 'stop' : 'target', qty: g.level.qty, drag: true } : g.level), id: g.id, price, ...(on.dragText ? on.dragText(g.id, price) : {}) } };
        v.repaint();
    }

    up(e) {
        this.wait = null; clearTimeout(this.long);
        const g = this.press, { v, on } = this;
        if (!g) return;
        this.press = null;
        const p = this.at(e);
        if (g.kind === 'x') { const L = v.hitLevel(p.x, p.y, p); if (L && L.level.id === g.id && L.part === 'x' && on.remove) on.remove(g.id); return; }
        if (g.kind === 'level') {
            const d = v.dragging; v.dragging = null; v.repaint();
            if (d && g.far) { if (on.drop) on.drop(d.id, d.price); } else if (g.chip && on.chip) on.chip(g.id); else if (on.pick) on.pick(g.id, p);
            return;
        }
        if (g.kind === 'shape') { const d = v.draft; v.draft = null; if (d && g.far && on.changed) on.changed(d); v.repaint(); return; }
        // drawn with the button held: letting go is the second click
        const T = toolOf(v.tool);
        if (T && v.draft && (T.n === 0 || (g.far && this.k === 1))) { if (T.n === 0) this.finish(); else this.click(p, false); }
    }

    cancel() { this.press = null; this.wait = null; this.v.dragging = null; if (this.v.draft && this.v.draft.id !== 'new') this.v.draft = null; this.v.repaint(); }

    // ── drawing ──────────────────────────────────────────────────────────────
    /** A click with a tool in hand: the next point, or the end of the drawing. */
    click(p) {
        const { v } = this, T = toolOf(v.tool), q = v.snap(p.x, p.y);
        if (!T || !q) return;
        if (!v.draft) {
            if (T.id === 'text') { this.press = null; if (this.on.text) this.on.text({ x: p.x, y: p.y, q }); return; }
            v.draft = { id: 'new', type: T.id, ...v.style, pts: T.n === 1 ? this.single(T, q) : T.n === 0 ? [q] : [q, q] };
            this.k = 1;
            if (T.n === 1) this.finish(); else v.repaint();
            return;
        }
        v.draft.pts[this.k] = q; this.k++;
        if (this.k >= T.n) this.finish(); else { v.draft.pts[this.k] = q; v.repaint(); }
    }

    /** A long or short position starts with twice the reward of its risk, sized to the screen. */
    single(T, q) {
        if (T.id !== 'long' && T.id !== 'short') return [q];
        const { v } = this, P = v.P(), dir = T.id === 'long' ? 1 : -1;
        const risk = Math.max(v.tick_, Math.abs((P.p(0) || q.p) - (P.p(P.h) || 0)) * 0.12), t = timeAt(v.feed, Math.round(P.idx(q.t)) + Math.max(8, Math.round(120 / P.bar)));
        return [q, { t, p: v.toTick(q.p + dir * 2 * risk) }, { t, p: Math.max(v.tick_, v.toTick(q.p - dir * risk)) }];
    }

    follow(p, held = false) {
        const { v } = this, d = v.draft, q = v.snap(p.x, p.y);
        if (!d || !q) return;
        if (toolOf(d.type).n === 0) { const z = d.pts[d.pts.length - 1]; if (held && (z.t !== q.t || z.p !== q.p) && d.pts.length < 2000) d.pts.push(q); } else d.pts[this.k] = q;
        v.repaint();
    }

    finish() {
        const { v, on } = this, d = v.draft;
        v.draft = null; this.k = 0;
        const flat = d.pts.length > 1 && d.pts.every((q) => q.t === d.pts[0].t && q.p === d.pts[0].p);
        if (toolOf(d.type).once) { if (!flat) v.ruler = d; if (on.drawn) on.drawn(null); } else if (!flat && !(d.type === 'brush' && d.pts.length < 2)) { if (on.drawn) on.drawn({ ...d, id: newId() }); }
        v.repaint();
    }

    /** Escape: the half-made drawing or drag goes first. True when there was one. */
    drop() {
        const { v } = this, had = !!(v.draft || v.dragging || v.ruler);
        v.draft = null; v.dragging = null; v.ruler = null; this.k = 0; this.press = null; v.repaint();
        return had;
    }
}
