/**
 * The drawing tools. PURE: a tool is a function from its anchor points on the screen to shapes (segments, boxes, labels);
 * painting and "is the pointer on it" both read those shapes, so what can be seen and what can be grabbed never differ.
 *
 * A drawing: { id, type, pts: [{ t, p }], color, width, dash, text, locked }. A projection P: { x(t), y(p), w, h, idx(t), fmt(p) }.
 */
import { distanceToSegment } from '../../charts/trendLines';

/** `n`: clicks a tool needs (0 = drawn with the button held). `once`: gone with the next click (the ruler). */
export const TOOLS = Object.freeze([
    { id: 'trend', name: 'Trend line', n: 2, key: 'T' }, { id: 'ray', name: 'Ray', n: 2 }, { id: 'extended', name: 'Extended line', n: 2 }, { id: 'arrow', name: 'Arrow', n: 2 },
    { id: 'hline', name: 'Horizontal line', n: 1, key: 'H' }, { id: 'hray', name: 'Horizontal ray', n: 1 }, { id: 'vline', name: 'Vertical line', n: 1, key: 'V' },
    { id: 'channel', name: 'Parallel channel', n: 3 }, { id: 'rect', name: 'Rectangle', n: 2, key: 'R' }, { id: 'fib', name: 'Fib retracement', n: 2, key: 'F' },
    { id: 'long', name: 'Long position', n: 1 }, { id: 'short', name: 'Short position', n: 1 }, { id: 'brush', name: 'Brush', n: 0 }, { id: 'text', name: 'Text', n: 1 },
    { id: 'measure', name: 'Ruler', n: 2, once: true, key: 'M' },
]);
export const toolOf = (id) => TOOLS.find((t) => t.id === id) || null;
export const FIB = Object.freeze([0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618]);
const HANDLE = 5, HIT = 6;

const seg = (a, b, o) => ({ a, b, ...o });
const num = (x) => (Math.abs(x) >= 1000 ? Math.round(x).toLocaleString('en-IN') : (Math.round(x * 100) / 100).toLocaleString('en-IN'));
const pct = (x) => `${x > 0 ? '+' : ''}${x.toFixed(2)}%`;
const signed = (x) => `${x > 0 ? '+' : ''}${num(x)}`;
const span = (s) => { const m = Math.round(Math.abs(s) / 60); return m < 1 ? `${Math.round(Math.abs(s))}s` : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`; };

/** From a through b on to the edge of the pane. */
function beyond(a, b, P) {
    const dx = b.x - a.x, dy = b.y - a.y;
    if (!dx && !dy) return b;
    const far = [dx > 0 ? (P.w - a.x) / dx : dx < 0 ? -a.x / dx : Infinity, dy > 0 ? (P.h - a.y) / dy : dy < 0 ? -a.y / dy : Infinity].filter((k) => k > 0);
    const k = Math.max(1, far.length ? Math.min(...far) : 1);
    return { x: a.x + dx * k, y: a.y + dy * k };
}

/** pts: the drawing's points on screen; d: the drawing. → { segs, polys, labels } */
const SHAPE = {
    trend: ([a, b]) => ({ segs: [seg(a, b)] }),
    ray: ([a, b], d, P) => ({ segs: [seg(a, beyond(a, b, P))] }),
    extended: ([a, b], d, P) => ({ segs: [seg(beyond(b, a, P), beyond(a, b, P))] }),
    arrow: ([a, b]) => {
        const th = Math.atan2(b.y - a.y, b.x - a.x), w = (k) => ({ x: b.x - 11 * Math.cos(th + k), y: b.y - 11 * Math.sin(th + k) });
        return { segs: [seg(a, b), seg(b, w(0.45)), seg(b, w(-0.45))] };
    },
    hline: ([a], d, P) => ({ segs: [seg({ x: 0, y: a.y }, { x: P.w, y: a.y })], labels: [{ x: 6, y: a.y - 4, text: d.text || '' }], axis: d.pts[0].p }),
    hray: ([a], d, P) => ({ segs: [seg(a, { x: P.w, y: a.y })], labels: [{ x: a.x + 4, y: a.y - 4, text: P.fmt(d.pts[0].p) }] }),
    vline: ([a], d, P) => ({ segs: [seg({ x: a.x, y: 0 }, { x: a.x, y: P.h })] }),
    channel: ([a, b, c]) => {
        if (!c) return { segs: [seg(a, b)] };
        const k = b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x), off = c.y - (a.y + k * (c.x - a.x));
        const a2 = { x: a.x, y: a.y + off }, b2 = { x: b.x, y: b.y + off };
        return { segs: [seg(a, b), seg(a2, b2), seg({ x: a.x, y: a.y + off / 2 }, { x: b.x, y: b.y + off / 2 }, { faint: true })], polys: [{ pts: [a, b, b2, a2] }] };
    },
    rect: ([a, b]) => ({ segs: [seg(a, { x: b.x, y: a.y }), seg({ x: b.x, y: a.y }, b), seg(b, { x: a.x, y: b.y }), seg({ x: a.x, y: b.y }, a)], polys: [{ pts: [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }] }] }),
    fib: ([a, b], d, P) => {
        const [p0, p1] = d.pts.map((q) => q.p), x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
        const at = FIB.map((k) => ({ k, p: p1 + (p0 - p1) * k }));
        return { segs: [seg(a, b, { faint: true }), ...at.map((l) => seg({ x: x0, y: P.y(l.p) }, { x: x1, y: P.y(l.p) }, { faint: l.k === 0 || l.k === 1 ? false : undefined }))], labels: at.map((l) => ({ x: x0 + 3, y: P.y(l.p) - 3, text: `${l.k} (${P.fmt(l.p)})` })) };
    },
    text: ([a], d) => ({ labels: [{ x: a.x, y: a.y, text: d.text || 'Text', big: true }] }),
    brush: (pts) => ({ segs: pts.slice(1).map((b, i) => seg(pts[i], b)) }),
    long: (pts, d, P) => plan(pts, d, P, 1),
    short: (pts, d, P) => plan(pts, d, P, -1),
    measure: ([a, b], d, P) => {
        const [q, r] = d.pts, move = r.p - q.p, up = move >= 0;
        return {
            polys: [{ pts: [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], tone: up ? 'up' : 'down' }], segs: [seg({ x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }), seg({ x: a.x, y: (a.y + b.y) / 2 }, { x: b.x, y: (a.y + b.y) / 2 })],
            labels: [{ x: (a.x + b.x) / 2, y: up ? b.y - 8 : b.y + 18, center: true, box: true, text: `${signed(move)} (${pct((move / q.p) * 100)}) · ${Math.round(Math.abs(P.idx(r.t) - P.idx(q.t)))} candles, ${span(r.t - q.t)}` }],
        };
    },
};

/** Risk against reward: pts = entry, target, stop. */
function plan([e, t, s], d, P, dir) {
    const [pe, pt, ps] = d.pts.map((q) => q.p), x0 = e.x, x1 = Math.max(e.x + 20, t.x);
    const box = (y, tone) => ({ pts: [{ x: x0, y: e.y }, { x: x1, y: e.y }, { x: x1, y }, { x: x0, y }], tone });
    const gain = (pt - pe) * dir, risk = (pe - ps) * dir;
    return {
        polys: [box(t.y, 'up'), box(s.y, 'down')], segs: [seg({ x: x0, y: e.y }, { x: x1, y: e.y })],
        labels: [
            { x: (x0 + x1) / 2, y: t.y + (t.y < e.y ? -6 : 15), center: true, box: true, tone: 'up', text: `Target ${P.fmt(pt)} (${signed(gain)}, ${pct((gain / pe) * 100)})` },
            { x: (x0 + x1) / 2, y: s.y + (s.y > e.y ? 15 : -6), center: true, box: true, tone: 'down', text: `Stop ${P.fmt(ps)} (${signed(-risk)}, ${pct((-risk / pe) * 100)})` },
            { x: (x0 + x1) / 2, y: e.y - 5, center: true, box: true, text: risk > 0 ? `Risk 1 : reward ${(gain / risk).toFixed(2)}` : 'The stop is on the wrong side' },
        ],
    };
}

/** A drawing on the screen: { segs, polys, labels, handles, axis }, or null when it cannot be placed. */
export function shapeOf(d, P) {
    const make = SHAPE[d.type];
    if (!make || !d.pts.length) return null;
    const pts = d.pts.map((q) => ({ x: P.x(q.t), y: P.y(q.p) }));
    if (pts.some((q) => !Number.isFinite(q.x) || !Number.isFinite(q.y))) return null;
    if (pts.length < 2 && toolOf(d.type).n >= 2) return { segs: [], polys: [], labels: [], handles: pts };
    const s = make(pts, d, P);
    return { segs: s.segs || [], polys: s.polys || [], labels: (s.labels || []).filter((l) => l.text), axis: s.axis, handles: d.type === 'brush' ? [] : pts };
}

const inside = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };

/** What of a drawing lies under the pointer: its point's number, 'body', or null. `fat`: a finger instead of a mouse. */
export function hitOf(shape, x, y, { fat = false } = {}) {
    if (!shape) return null;
    const r = fat ? 16 : HANDLE + 3, tol = fat ? 14 : HIT;
    for (let k = shape.handles.length - 1; k >= 0; k--) if (Math.hypot(shape.handles[k].x - x, shape.handles[k].y - y) <= r) return k;
    if (shape.segs.some((s) => distanceToSegment(x, y, s.a.x, s.a.y, s.b.x, s.b.y) <= tol)) return 'body';
    if (shape.labels.some((l) => l.w && x >= l.x0 - 3 && x <= l.x0 + l.w + 3 && y >= l.y - l.h && y <= l.y + 4)) return 'body';
    return shape.polys.some((p) => inside(p.pts, x, y)) ? 'body' : null;
}

/** Points moved by `di` candles and `dp` of price (one point `k`, or the whole drawing). */
export function moved(d, k, { di, dp, idx, time }) {
    const go = (q) => ({ t: di ? time(idx(q.t) + di) : q.t, p: q.p + dp });
    const pts = d.pts.map((q, i) => (k === 'body' || k === i ? go(q) : q));
    if ((d.type === 'long' || d.type === 'short') && k === 0) { pts[1] = { t: d.pts[1].t, p: pts[1].p }; pts[2] = { t: d.pts[2].t, p: pts[2].p }; }
    return { ...d, pts };
}

/** Paint a shape. `look`: { color, up, down, text, surface, font, fontBig }. */
export function paint(ctx, shape, d, look, { active = false } = {}) {
    if (!shape) return;
    const color = d.color || look.color, tone = (t) => (t === 'up' ? look.up : t === 'down' ? look.down : color);
    ctx.save();
    for (const p of shape.polys) {
        ctx.globalAlpha = p.tone ? 0.18 : 0.12; ctx.fillStyle = tone(p.tone);
        ctx.beginPath(); p.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = color; ctx.lineWidth = d.width || 1.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash(d.dash ? [6, 5] : []);
    for (const s of shape.segs) { ctx.globalAlpha = s.faint ? 0.45 : 1; ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    for (const l of shape.labels) {
        ctx.font = l.big ? look.fontBig : look.font; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        l.w = ctx.measureText(l.text).width; l.h = l.big ? look.sizeBig : look.size; l.x0 = l.center ? l.x - l.w / 2 : l.x;
        if (l.box) { ctx.fillStyle = look.surface; ctx.globalAlpha = 0.85; ctx.fillRect(l.x0 - 4, l.y - l.h, l.w + 8, l.h + 5); ctx.globalAlpha = 1; }
        ctx.fillStyle = l.tone ? tone(l.tone) : l.box ? look.text : color; ctx.fillText(l.text, l.x0, l.y);
    }
    if (active) for (const h of shape.handles) { ctx.beginPath(); ctx.arc(h.x, h.y, HANDLE, 0, 2 * Math.PI); ctx.fillStyle = look.surface; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.stroke(); }
    ctx.restore();
}

let made = 0;
/** An id no other drawing or indicator on this page has. */
export const newId = (kind = 'd') => `${kind}${Date.now().toString(36)}${(++made).toString(36)}`;

/** Is a saved drawing usable? */
export const isDrawing = (d) => !!d && !!toolOf(d.type) && Array.isArray(d.pts) && d.pts.length > 0 && d.pts.every((q) => q && Number.isFinite(q.t) && Number.isFinite(q.p));
