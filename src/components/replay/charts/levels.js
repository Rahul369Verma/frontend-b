/**
 * The price lines a trader acts on: a position with its stop loss and target, waiting orders, alerts. Each is a line
 * across the chart with a pill at its right end: [lots][what it is · ₹][×], and on a bare position the handles SL and TP to
 * drag out. A line off the screen keeps its pill at the edge, with an arrow, so a stop far away can still be grabbed.
 *
 * PURE but for `paint`: `layout` places the pills, `hitLevel` reads the same places.
 *
 * A level: { id, price, tone: buy|sell|stop|target|alert, qty, text, textTone: up|down, x (can be removed), drag, chips: ['SL','TP'], solid }
 */
const H = 20, PAD = 7, GAP = 6, EDGE = 12;

/** @param {function} width  text → px */
export function layout(levels, { w, h, y }, width) {
    const out = [];
    const rows = levels.map((l) => ({ l, at: y(l.price) })).filter((r) => Number.isFinite(r.at)).sort((a, b) => a.at - b.at);
    for (const { l, at } of rows) {
        const off = at < 0 ? '↑' : at > h ? '↓' : null, cy = Math.max(EDGE, Math.min(h - EDGE, at));
        const parts = [];
        const add = (id, text, wide = 0) => { if (text) parts.push({ id, text, w: Math.ceil(width(text)) + PAD * 2 + wide }); };
        for (const c of l.chips || []) add(`chip:${c}`, c);
        add('qty', l.qty); add('text', `${off ? `${off} ` : ''}${l.text}`);
        if (l.x) add('x', '×');
        const total = parts.reduce((s, p) => s + p.w, 0);
        // pills of prices close together sit side by side; with no room left, one below the other
        let right = w - 8, top = cy;
        for (let guard = 0; guard < 40; guard++) {
            const hit = out.find((o) => Math.abs(o.cy - top) < H && right > o.x0 - GAP && right - total < o.x1 + GAP);
            if (!hit) break;
            if (hit.x0 - GAP - total > 4) right = hit.x0 - GAP; else { right = w - 8; top = Math.min(h - EDGE, top + H + 2); if (top >= h - EDGE) break; }
        }
        let x = right - total;
        for (const p of parts) { p.x = x; x += p.w; }
        out.push({ id: l.id, level: l, at, off, cy: top, x0: right - total, x1: right, parts });
    }
    return out;
}

/** What lies under the pointer: { level, part: 'x' | 'chip:SL' | 'pill' | 'line' } or null. */
export function hitLevel(pills, x, y, { fat = false } = {}) {
    const r = fat ? 8 : 0;
    for (const p of pills) {
        if (Math.abs(y - p.cy) > H / 2 + r || x < p.x0 - r || x > p.x1 + r) continue;
        const part = p.parts.find((q) => x >= q.x && x <= q.x + q.w);
        return { level: p.level, part: part && (part.id === 'x' || part.id.startsWith('chip:')) ? part.id : 'pill' };
    }
    const line = pills.filter((p) => !p.off && p.level.drag && Math.abs(y - p.at) <= (fat ? 12 : 4)).sort((a, b) => Math.abs(y - a.at) - Math.abs(y - b.at))[0];
    return line ? { level: line.level, part: 'line' } : null;
}

const tones = (look) => ({ buy: look.buy, sell: look.sell, stop: look.stop, target: look.up, alert: look.alert });

export function paintLevels(ctx, pills, w, look, { hot = null } = {}) {
    const T = tones(look);
    ctx.save();
    for (const p of pills) {
        const c = T[p.level.tone] || look.text;
        if (!p.off) {
            ctx.strokeStyle = c; ctx.lineWidth = hot === p.id ? 2 : 1;
            ctx.setLineDash(p.level.solid ? [] : [2, 3]);
            ctx.beginPath(); ctx.moveTo(0, Math.round(p.at) + 0.5); ctx.lineTo(w, Math.round(p.at) + 0.5); ctx.stroke();
            ctx.setLineDash([]);
        }
        ctx.font = look.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const top = Math.round(p.cy - H / 2);
        for (const q of p.parts) {
            const full = q.id === 'qty' || q.id.startsWith('chip:');
            ctx.fillStyle = q.id === 'chip:SL' ? look.stop : q.id === 'chip:TP' ? look.up : full ? c : look.surface;
            ctx.fillRect(Math.round(q.x), top, q.w, H);
            ctx.fillStyle = full ? look.onFill : q.id === 'text' && p.level.textTone ? (p.level.textTone === 'up' ? look.up : look.down) : q.id === 'x' ? look.muted : look.text;
            ctx.fillText(q.text, Math.round(q.x + q.w / 2), top + H / 2 + 0.5);
        }
        ctx.strokeStyle = c; ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(p.x0) + 0.5, top + 0.5, Math.round(p.x1 - p.x0) - 1, H - 1);
    }
    ctx.restore();
}

/** Fills on the candles: a triangle at the price paid, pointing the way of the trade; its words where there is room. */
export function paintMarks(ctx, marks, P, look) {
    ctx.save();
    ctx.font = look.font; ctx.textAlign = 'center';
    let free = -Infinity;
    for (const m of marks) {
        const k0 = Math.floor(P.idx(m.t)), x = P.xi(k0), y = P.y(m.p ?? P.close(k0)), up = m.side === 'BUY';
        if (!Number.isFinite(x) || !Number.isFinite(y) || x < -20 || x > P.w + 20) continue;
        const k = up ? 1 : -1;
        ctx.beginPath(); ctx.moveTo(x, y + k * 3); ctx.lineTo(x - 5, y + k * 12); ctx.lineTo(x + 5, y + k * 12); ctx.closePath();
        ctx.fillStyle = up ? look.buy : look.sell; ctx.fill(); ctx.strokeStyle = look.surface; ctx.lineWidth = 1; ctx.stroke();
        const w = m.text ? ctx.measureText(m.text).width : 0;
        if (w && x - w / 2 > free) { ctx.textBaseline = up ? 'top' : 'bottom'; ctx.fillStyle = up ? look.buy : look.sell; ctx.fillText(m.text, x, y + k * 14); free = x + w / 2 + 4; }
    }
    ctx.restore();
}
