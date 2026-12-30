/**
 * From the book to the lines on a chart, and from a drag back to an order. PURE: the terminal calls these and sends what
 * they return to the session.
 *
 * A line's id says what it is: pos|key · sl|key · tp|key · ord|id · al|id, and SL|pos|key, TP|pos|key while a handle is
 * dragged off a position. key = symbol|product.
 */
import { isLive, toTick } from './engine/broker';
import { chg, inr, px } from './fmt';

export const partOf = (id) => { const at = id.indexOf('|'), kind = id.slice(0, at), rest = id.slice(at + 1); return kind === 'SL' || kind === 'TP' ? { kind: kind.toLowerCase(), key: rest.replace(/^pos\|/, ''), fresh: true } : { kind, key: rest }; };

/** The lines of `sym`'s chart. `book`: session.snap('book'); `alerts`: the session's. */
export function levelsOf({ book, alerts, sym, market }) {
    const out = [];
    for (const p of book.positions) {
        if (p.sym !== sym) continue;
        const lots = String(Math.abs(p.units) / p.lot), money = (price) => inr((price - p.avg) * p.units, { sign: true });
        out.push({ id: `pos|${p.key}`, price: p.avg, tone: p.units > 0 ? 'buy' : 'sell', solid: true, qty: lots, text: p.pnl == null ? px(p.avg) : inr(p.pnl, { sign: true }), textTone: p.pnl > 0 ? 'up' : p.pnl < 0 ? 'down' : null, x: true, chips: [...(p.sl ? [] : ['SL']), ...(p.tp ? [] : ['TP'])] });
        if (p.sl) out.push({ id: `sl|${p.key}`, price: p.sl.trigger, tone: 'stop', qty: lots, text: `${p.sl.trail ? 'Trailing SL' : 'SL'} ${money(p.sl.trigger)}`, x: true, drag: true });
        if (p.tp) out.push({ id: `tp|${p.key}`, price: p.tp.price, tone: 'target', qty: lots, text: `Target ${money(p.tp.price)}`, x: true, drag: true });
    }
    for (const o of book.orders) {
        if (o.sym !== sym || !isLive(o)) continue;
        const wait = o.status === 'WAITING';
        out.push({ id: `ord|${o.id}`, price: wait ? o.trigger : o.price, tone: o.side === 'BUY' ? 'buy' : 'sell', qty: String((o.units - o.filled) / o.lot), text: o.jumped ? `${o.tag || 'Stop'}: waiting` : `${o.side === 'BUY' ? 'Buy' : 'Sell'} ${wait ? 'stop' : 'limit'}`, x: true, drag: true });
    }
    for (const a of alerts) if (a.sym === sym && a.firedI == null) out.push({ id: `al|${a.id}`, price: a.price, tone: 'alert', qty: null, text: `Alert ${a.dir > 0 ? '↑' : '↓'}`, x: true, drag: true });
    return market.info(sym) ? out : [];
}

/** The words on a line while it is dragged to `price`: { text, textTone }. */
export function dragWords({ id, price, book, ltp }) {
    const { kind, key } = partOf(id), p = kind === 'sl' || kind === 'tp' ? book.positions.find((x) => x.key === key) : null;
    if (!p) return { text: px(price) };
    const long = p.units > 0, wrong = ltp != null && (kind === 'sl' ? (long ? price >= ltp : price <= ltp) : (long ? price <= ltp : price >= ltp));
    const move = (price - p.avg) * p.units;
    return { text: wrong ? `${kind === 'sl' ? 'SL' : 'Target'}: must be ${(kind === 'sl') === long ? 'below' : 'above'} ${px(ltp)}` : `${kind === 'sl' ? 'SL' : 'Target'} ${inr(move, { sign: true })} (${chg(((price - p.avg) / p.avg) * 100 * Math.sign(p.units))}%)`, textTone: move >= 0 ? 'up' : 'down' };
}

/** A line let go at `price` → what to ask the session: { call: 'protect' | 'modify' | 'setAlert', args }. */
export function dropped({ id, price, book, tick }) {
    const { kind, key } = partOf(id);
    if (kind === 'sl') { const p = book.positions.find((x) => x.key === key); return { call: 'protect', args: [key, { sl: { trigger: price, trail: (p && p.sl && p.sl.trail) || null } }] }; }
    if (kind === 'tp') return { call: 'protect', args: [key, { tp: price }] };
    if (kind === 'al') return { call: 'setAlert', args: [key, price] };
    const o = book.orders.find((x) => String(x.id) === key);
    if (!o) return null;
    // a stop's limit keeps its distance from the trigger
    return { call: 'modify', args: [o.id, o.status === 'WAITING' ? { trigger: price, price: toTick((price * o.price) / o.trigger, tick, o.side === 'BUY' ? 1 : -1) } : { price }] };
}

/** The × of a line. */
export function removed({ id }) {
    const { kind, key } = partOf(id);
    return kind === 'pos' ? { call: 'exit', args: [key] } : kind === 'sl' ? { call: 'protect', args: [key, { sl: null }] } : kind === 'tp' ? { call: 'protect', args: [key, { tp: null }] } : kind === 'al' ? { call: 'removeAlert', args: [key] } : { call: 'cancel', args: [Number(key)] };
}

/** A stop order at a trigger: its limit sits `bufferPct` past it, as this broker's own stops do. */
export const stopLimit = (side, trigger, bufferPct, tick) => toTick(trigger * (1 + ((side === 'BUY' ? 1 : -1) * bufferPct) / 100), tick, side === 'BUY' ? 1 : -1);

/**
 * The order a ticket describes. `ticket`: { lots, product, type, sl, tp, trail, unit: 'pct' | 'rs' } with sl and tp as
 * distances from the entry (percent or ₹); `price`: the limit, or a stop's trigger.
 */
export function orderFrom({ ticket: t, info, side, price = null, type = null, bufferPct }) {
    const kind = type || t.type, ref = kind === 'MARKET' ? null : price;
    const level = (x, dir) => (!(x > 0) ? null : t.unit === 'pct' ? { pct: x } : ref ? toTick(ref + dir * (side === 'BUY' ? 1 : -1) * x, info.tick) : { rs: x });
    return {
        sym: info.sym, side, type: kind, lots: t.lots, product: t.product, sl: level(t.sl, -1), tp: level(t.tp, 1), trail: t.sl > 0 && t.trail ? (t.unit === 'pct' ? { pct: t.sl } : t.sl) : null,
        ...(kind === 'LIMIT' ? { price } : kind === 'STOP' ? { trigger: price, price: stopLimit(side, price, bufferPct, info.tick) } : {}),
    };
}

/** Fills as marks: on their own chart at the price paid, on the index's chart at the index (p: null) with the contract named. */
export function marksOf({ fills, sym, market }) {
    const own = (market.info(sym) || {}).kind;
    return fills.filter((f) => f.sym === sym || own === 'index' || (own === 'future' && f.sym !== sym && (market.info(f.sym) || {}).undSym === sym))
        .map((f) => { const lots = f.units / ((market.info(f.sym) || {}).lot || f.units); return f.sym === sym ? { t: f.t / 1000 - 1, p: f.price, side: f.side, text: `${f.side === 'BUY' ? 'B' : 'S'} ${lots}` } : { t: f.t / 1000 - 1, p: null, side: f.side, text: `${f.side === 'BUY' ? 'B' : 'S'} ${(market.info(f.sym) || { short: '' }).short}` }; });
}
