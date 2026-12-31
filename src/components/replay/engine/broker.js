/**
 * The practice broker (backend/docs/REPLAY_TRADING.md, "How orders fill"). No clock, no network, no screen: it is given the
 * market of the day (market.js), one slot after another (`step`), and what the user did (`apply`). The same log always
 * gives the same book, which is how rewinding, resetting and reopening a saved session work.
 *
 * WHAT A REAL BROKER DOES, AND SO DOES THIS
 *   market   fills at once at the price on screen: a buy at the ask, a sell at the bid, worse for more units than stand
 *            there. Refused when nothing traded for a while and no quote was recorded: that price is not real.
 *   limit    fills at once when the other side is already there; else it waits, and fills at its own price once the
 *            market trades THROUGH it (or the other side's quote reaches it), a share of what traded at a time.
 *   stop     exchanges take no stop-loss-market on options: trigger + limit. The last trade sets it off; it fills a
 *            little past its level (measured on this platform's live stops), a gap fills at the gap. When the price jumps
 *            past the limit it is NOT filled: it waits there, as happens live.
 *   inside one slot the order of prices is unknown, so the worst comes first: the opening price, the stop, then the target.
 *   an order is judged only on slots that START after it was placed.
 */
import { chargesFor, depthExtra } from './costs.js';

export const PRODUCTS = Object.freeze({ INTRADAY: 'Intraday', NORMAL: 'Overnight' });
const P = (x) => Math.round(x * 100);
const sgn = (side) => (side === 'BUY' ? 1 : -1);
const other = (side) => (side === 'BUY' ? 'SELL' : 'BUY');
const INR = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const inr = (x) => INR.format(Number(x));
const mins = (ms) => (ms < 90e3 ? `${Math.round(ms / 1000)} seconds` : `${Math.round(ms / 60e3)} minutes`);
export const keyOf = (sym, product) => `${sym}|${product}`;
export const isLive = (o) => o.status === 'OPEN' || o.status === 'WAITING' || o.status === 'PART';

/** Round a price to the contract's step: towards `dir` (1 up, −1 down, 0 nearest), never below one step. */
export function toTick(x, tick, dir = 0) {
    const t = P(tick), p = x * 100, k = p / t;
    const r = dir > 0 ? Math.ceil(k - 1e-6) : dir < 0 ? Math.floor(k + 1e-6) : Math.round(k);
    return (Math.max(1, r) * t) / 100;
}

export function newBook(capital) {
    return { seq: 0, capital, orders: [], positions: {}, trades: [], realised: 0, charges: 0, curve: [], peak: 0, maxDrawdown: 0, news: [], fills: [] };
}

export class Broker {
    /** @param {object} a  { market, book, rules: practiceRules' values, fromI: the slot the session (or its day) starts after } */
    constructor({ market, book, rules, fromI = -1 }) {
        this.m = market;
        this.b = book;
        this.r = rules;
        this.i = fromI;
        this.touched = 0;                 // grows whenever orders, positions or money changed
    }

    get now() { return this.m.timeOf(this.i); }

    /** When intraday positions are closed: `squareOffMin` before the day's last slot. */
    get squareOffAt() { return this.m.endMs - this.r.squareOffMin * 60e3; }

    say(kind, text, extra = {}) { this.b.news.push({ t: this.now, kind, text: text[0].toUpperCase() + text.slice(1), ...extra }); this.touched++; }

    // ── what the user did ──
    /** One logged event. Unknown kinds are ignored (a log written by a newer page). */
    apply(ev) {
        if (ev.k === 'order') return this._place(ev);
        if (ev.k === 'mod') return this._modify(ev);
        if (ev.k === 'cancel') return this._cancelById(ev.id, ev.why || 'Cancelled by you');
        if (ev.k === 'prot') return this._protect(ev);
        if (ev.k === 'rules') { Object.assign(this.r, ev.set); this.touched++; return null; }
        if (ev.k === 'settle') return this._settle(ev);
        if (ev.k === 'close') return this._closeDay();
        if (ev.k === 'exit') { const p = this.b.positions[ev.key]; if (p && p.units) this._exitNow(p, ev.tag); return null; }
        return null;
    }

    /** Why this order cannot be placed now, or null. The page asks before it sends; a logged order is asked again. */
    refusal(o) {
        const { m, r, i } = this;
        const info = m.info(o.sym);
        if (!info) return 'This contract is not loaded.';
        if (!info.tradable) return info.kind === 'index' ? `${info.name} is an index: it cannot be bought or sold. Trade its options.` : `${info.name} is shown here, not traded.`;
        if (i >= m.n - 1) return 'The market has closed for the day.';
        if (info.expiryMs && this.now >= info.expiryMs) return `${info.name} has expired.`;
        if (!(Number.isInteger(o.lots) && o.lots >= 1)) return 'Lots must be a whole number, 1 or more.';
        const q = m.quote(o.sym, i), t = info.tick;
        const onTick = (x) => Math.abs(x / t - Math.round(x / t)) < 1e-6;
        if (o.type !== 'MARKET' && (!(o.price > 0) || !onTick(o.price))) return `The price must be a multiple of ₹${t}.`;
        if (o.type === 'STOP') {
            if (!(o.trigger > 0) || !onTick(o.trigger)) return `The trigger must be a multiple of ₹${t}.`;
            if (q && o.side === 'BUY' && o.trigger <= q.ltp) return `A buy stop waits above the price: its trigger must be above ₹${inr(q.ltp)}.`;
            if (q && o.side === 'SELL' && o.trigger >= q.ltp) return `A sell stop waits below the price: its trigger must be below ₹${inr(q.ltp)}.`;
            if (o.side === 'BUY' ? o.price < o.trigger : o.price > o.trigger) return `A ${o.side === 'BUY' ? 'buy stop\'s limit cannot be below' : 'sell stop\'s limit cannot be above'} its trigger.`;
        }
        if (o.type === 'MARKET') {
            if (!q) return `${info.name} has not traded yet today. Use a limit order.`;
            if (q.kind !== 'real' && q.ageMs > r.staleSec * 1000) return `The last trade was ${mins(q.ageMs)} ago and no quote was recorded, so ₹${inr(q.ltp)} is not a price you could have had. Use a limit order.`;
            if (o.side === 'BUY' ? q.ask == null : q.bid == null) return `Nobody is ${o.side === 'BUY' ? 'selling' : 'buying'} ${info.short} right now. Use a limit order.`;
        }
        if (o.product === 'INTRADAY' && !o.reduce && this.now >= this.squareOffAt) return `Intraday positions are being closed for the day (${r.squareOffMin} minutes before the close). Use Overnight.`;
        if (o.reduce) { const p = this.b.positions[keyOf(o.sym, o.product)]; if (!p || Math.sign(p.units) === sgn(o.side)) return 'There is no open position for this order to close.'; }
        return null;
    }

    /** Does an order add to a position on its own side (or turn one round)? Those need margin; closing orders do not. */
    opens(o) {
        if (o.reduce) return false;
        const p = this.b.positions[keyOf(o.sym, o.product)];
        const after = (p ? p.units : 0) + sgn(o.side) * o.lots * this.m.info(o.sym).lot;
        return after !== 0 && Math.sign(after) === sgn(o.side);
    }

    /**
     * The legs whose margin decides an order: every open position, every waiting order that would open one, and
     * `extra` (new orders). Netted per contract, as an exchange does.
     */
    legs(extra = []) {
        const by = new Map();
        const add = (sym, units, price) => {
            const info = this.m.info(sym), L = by.get(sym);
            if (!info || !units) return;
            if (!L) { by.set(sym, { sym, kind: info.kind, type: info.type, k: info.k, expiry: info.expiry, undSym: info.undSym, units, price }); return; }
            const u = L.units + units;
            if (Math.sign(L.units) === Math.sign(units)) L.price = (L.price * Math.abs(L.units) + price * Math.abs(units)) / Math.abs(u);
            else if (Math.abs(units) > Math.abs(L.units)) L.price = price;
            L.units = u;
        };
        for (const p of Object.values(this.b.positions)) if (p.units) add(p.sym, p.units, p.avg);
        const est = (o) => o.price || o.trigger || (this.m.quote(o.sym, this.i) || {}).ltp || 0;
        for (const o of this.b.orders) if (isLive(o) && !o.reduce && o.opening) add(o.sym, sgn(o.side) * (o.units - o.filled), est(o));
        for (const o of extra) { const info = this.m.info(o.sym); if (info && info.lot) add(o.sym, sgn(o.side) * o.lots * info.lot, est(o)); }
        return [...by.values()].filter((l) => l.units);
    }

    _place(ev) {
        const o = ev.o, info = this.m.info(o.sym);
        const order = {
            id: ++this.b.seq, t: this.now, i: this.i, sym: o.sym, side: o.side, type: o.type, product: o.product, lots: o.lots, lot: info ? info.lot : 0, units: info ? o.lots * info.lot : 0,
            price: o.type === 'MARKET' ? null : o.price, trigger: o.type === 'STOP' ? o.trigger : null, reduce: !!o.reduce, tag: o.tag || null, sl: o.sl || null, tp: o.tp || null, trail: o.trail || null,
            status: 'OPEN', filled: 0, avg: null, value: 0, charges: 0, brackets: !!(o.sl || o.tp), reason: null, doneT: null,
        };
        this.b.orders.push(order);
        this.touched++;
        const why = this.refusal(o) || (ev.m && ev.m.ok === false ? ev.m.why : null);
        if (why) { order.status = 'REJECTED'; order.reason = why; order.doneT = this.now; this.say('bad', `${this.words(order)} refused: ${why}`, { id: order.id }); return order; }
        order.opening = this.opens(o);
        if (order.reduce) { order.units = Math.min(order.units, Math.abs(this.b.positions[keyOf(o.sym, o.product)].units)); order.lots = order.units / order.lot; }
        if (o.type === 'STOP') { order.status = 'WAITING'; this.say('info', `${this.words(order)} is waiting for ₹${inr(order.trigger)}`, { id: order.id }); return order; }
        const q = this.m.quote(o.sym, this.i);
        if (o.type === 'MARKET') { this._fill(order, order.units, this._marketPrice(order, q)); return order; }
        const there = q && q.kind && (o.side === 'BUY' ? q.ask != null && o.price >= q.ask : q.bid != null && o.price <= q.bid);
        // a quote guessed around an old trade does not fill anything
        if (there && (q.kind === 'real' || q.ageMs <= this.r.staleSec * 1000)) {
            const x = this._marketPrice(order, q);
            this._fill(order, order.units, o.side === 'BUY' ? Math.min(o.price, x) : Math.max(o.price, x));
        } else this.say('info', `${this.words(order)} is waiting at ₹${inr(order.price)}`, { id: order.id });
        return order;
    }

    /** The average price an order gets against the book on screen (₹). */
    _marketPrice({ side, sym, units, lot }, q) {
        const info = this.m.info(sym), best = side === 'BUY' ? q.ask : q.bid;
        const x = best + sgn(side) * this._depth(side, q, units / lot, lot, info.tick);
        return toTick(x, info.tick, sgn(side));
    }

    /** What the units beyond the best price cost on average (₹): the quoted units when recorded, else the measured ones. */
    _depth(side, q, lots, lot, tick) {
        if (!this.r.depthCost) return 0;
        const there = side === 'BUY' ? q.aq : q.bq;
        const D = there > 0 ? Math.max(1, Math.floor(there / lot)) : this.m.rules.depth.lots;
        return depthExtra({ lots, D, half: q.half, tick });
    }

    _modify({ id, price, trigger, lots, m }) {
        const o = this.b.orders.find((x) => x.id === id);
        if (!o || !isLive(o)) return this.say('bad', 'That order is no longer waiting.');
        if (m && m.ok === false) return this.say('bad', `Order ${id} not changed: ${m.why}`, { id });
        const info = this.m.info(o.sym), q = this.m.quote(o.sym, this.i);
        const next = { ...o, price: price ?? o.price, trigger: trigger ?? o.trigger, lots: lots ?? o.lots };
        if (o.type === 'STOP' && o.status === 'WAITING') {
            const why = this.refusal({ ...next, type: 'STOP' });
            if (why) return this.say('bad', `Order ${id} not changed: ${why}`, { id });
        } else if (!(next.price > 0)) return this.say('bad', `Order ${id} not changed: it needs a price.`, { id });
        const units = next.lots * o.lot;
        if (units <= o.filled) return this.say('bad', `Order ${id} not changed: ${o.filled / o.lot} lots of it have already filled.`, { id });
        Object.assign(o, { price: next.price == null ? null : toTick(next.price, info.tick), trigger: next.trigger == null ? null : toTick(next.trigger, info.tick), lots: next.lots, units, i: this.i });
        this.say('info', `${this.words(o)} changed to ₹${inr(o.status === 'WAITING' ? o.trigger : o.price)}`, { id });
        // moved to where the other side already stands: it fills now, as a new order would
        const there = o.status !== 'WAITING' && q && q.kind && (q.kind === 'real' || q.ageMs <= this.r.staleSec * 1000) && (o.side === 'BUY' ? q.ask != null && o.price >= q.ask : q.bid != null && o.price <= q.bid);
        if (there) { const x = this._marketPrice({ ...o, units: o.units - o.filled }, q); this._fill(o, o.units - o.filled, o.side === 'BUY' ? Math.min(o.price, x) : Math.max(o.price, x)); }
        return o;
    }

    _cancelById(id, why) { const o = this.b.orders.find((x) => x.id === id); if (o && isLive(o)) this._cancel(o, why); return o || null; }

    _cancel(o, why) { o.status = 'CANCELLED'; o.reason = why; o.doneT = this.now; this.say('info', `${this.words(o)} cancelled: ${why}`, { id: o.id }); }

    /** Set, move or remove a position's stop loss and target. `sl`: { trigger, trail } | null; `tp`: price | null; left out = kept. */
    _protect({ key, sl, tp }) {
        const p = this.b.positions[key];
        if (!p || !p.units) return this.say('bad', 'That position is already closed.');
        const info = this.m.info(p.sym), ltp = this.m.ltp(p.sym, this.i), long = p.units > 0;
        if (sl !== undefined) {
            if (sl === null) p.sl = null;
            else {
                const trig = toTick(sl.trigger, info.tick);
                if (ltp != null && (long ? trig >= ltp : trig <= ltp)) return this.say('bad', `A stop loss ${long ? 'below' : 'above'} the price protects this position: ₹${inr(trig)} is already ${long ? 'at or above' : 'at or below'} ₹${inr(ltp)}.`);
                p.sl = { trigger: trig, trail: sl.trail > 0 ? toTick(sl.trail, info.tick) : null, best: ltp, i: this.i };
            }
        }
        if (tp !== undefined) {
            if (tp === null) p.tp = null;
            else {
                const x = toTick(tp, info.tick);
                if (ltp != null && (long ? x <= ltp : x >= ltp)) return this.say('bad', `A target ${long ? 'above' : 'below'} the price takes the profit: ₹${inr(x)} is already ${long ? 'at or below' : 'at or above'} ₹${inr(ltp)}.`);
                p.tp = { price: x, i: this.i };
            }
        }
        this.touched++;
        return p;
    }

    // ── the market moves on ──
    /** Judge everything that waits against slot `i`, which has just ended. Slots come one by one, in order. */
    step(i) {
        this.i = i;
        const { b, m } = this;
        if (m.timeOf(i) >= this.squareOffAt) this._squareOff();
        // positions' own stops and targets, then the free orders
        for (const p of Object.values(b.positions)) if (p.units) this._guard(p, i);
        for (const o of b.orders) if (isLive(o) && o.i < i) this._try(o, i);
        for (const p of Object.values(b.positions)) if (p.units) this._watch(p, i);
        if ((i + 1) % m.perMin === 0) this._curve();
    }

    /** Did anything trade in slot i? (A slot without a trade repeats the last price.) */
    _traded(s, i) { return s.c[i] > 0 && (s.v[i] > 0 || i === 0 || s.c[i] !== s.c[i - 1]); }

    /**
     * Where a stop on `side` fills in slot i, or null when it is not reached (₹).
     * phase 'open': only a slot that opened past it (a gap). 'range': the slot traded to it.
     */
    _stopPrice(side, trigger, s, info, i, phase) {
        const T = P(trigger), up = side === 'BUY';
        const gap = up ? s.o[i] >= T : s.o[i] <= T;
        if (phase === 'open' ? !gap : gap || !(up ? s.h[i] >= T : s.l[i] <= T)) return null;
        const { over } = this.m.facts(info.sym, i);
        const at = gap ? s.o[i] : up ? Math.min(s.h[i], T * (1 + over)) : Math.max(s.l[i], T * (1 - over));
        return at / 100;
    }

    /** The stop's level → the price paid: half the spread and the depth beyond it, on the contract's step. */
    _cross(side, at, info, i, units) {
        const q = this.m.quote(info.sym, i);
        const half = q ? q.half : info.tick / 2;
        return toTick(at + sgn(side) * (half + this._depth(side, q || { half }, units / info.lot, info.lot, info.tick)), info.tick, sgn(side));
    }

    /** Units a waiting limit order gets from slot i at its price: 0 = none. phase 'open' = the slot opened through it. */
    _limitUnits(side, price, left, s, info, i, phase = 'range') {
        const L = P(price), up = side === 'BUY';
        const through = phase === 'open' ? (up ? s.o[i] < L : s.o[i] > L) : (up ? s.l[i] < L : s.h[i] > L);
        const lot = info.lot;
        const cap = (units) => Math.min(left, Math.floor(units / lot) * lot);
        if (through && this._traded(s, i)) {
            const share = cap((s.v[i] * this.m.volUnit(info) * this.r.maxTakePct) / 100);
            // a trade through the price fills at least one lot: the order was first in line at a price the market left behind
            return Math.max(share, Math.min(left, lot));
        }
        if (phase === 'open') return 0;
        const q = this.m.quote(info.sym, i);
        if (q && q.kind === 'real' && (up ? q.ask != null && P(q.ask) <= L : q.bid != null && P(q.bid) >= L)) return cap((up ? q.aq : q.bq) || lot);
        return 0;
    }

    /** A position's own stop and target against slot i: the open first, then the stop, then the target. */
    _guard(p, i) {
        const s = this.m.sym(p.sym), info = this.m.info(p.sym);
        if (!s || !this._traded(s, i)) { if (p.tp && i > p.tp.i) this._target(p, s, info, i, 'range'); return; }
        const side = p.units > 0 ? 'SELL' : 'BUY';
        for (const phase of ['open', 'range']) {
            if (p.sl && i > p.sl.i) {
                const at = this._stopPrice(side, p.sl.trigger, s, info, i, phase);
                if (at != null) { this._stopped(p, side, at, info, i); return; }
            }
            if (p.tp && i > p.tp.i && this._target(p, s, info, i, phase)) return;
        }
    }

    _target(p, s, info, i, phase) {
        if (!s) return false;
        const side = p.units > 0 ? 'SELL' : 'BUY';
        const got = this._limitUnits(side, p.tp.price, Math.abs(p.units), s, info, i, phase);
        if (!got) return false;
        const o = this._own(p, side, got, 'LIMIT', p.tp.price, 'Target');
        this._fill(o, got, p.tp.price);
        return !this.b.positions[p.key] || !this.b.positions[p.key].units;
    }

    /** An order the book itself sends for a position (its stop, its target, the square-off). */
    _own(p, side, units, type, price, tag) {
        const lot = this.m.info(p.sym).lot;
        const o = { id: ++this.b.seq, t: this.now, i: this.i, sym: p.sym, side, type, product: p.product, lots: units / lot, lot, units, price, trigger: null, reduce: true, tag, sl: null, tp: null, status: 'OPEN', filled: 0, avg: null, value: 0, charges: 0, opening: false, reason: null, doneT: null };
        this.b.orders.push(o);
        return o;
    }

    _stopped(p, side, at, info, i) {
        const units = Math.abs(p.units), price = this._cross(side, at, info, i, units);
        const trig = p.sl.trigger, limit = toTick(trig * (1 + (sgn(side) * this.r.stopBufferPct) / 100), info.tick, sgn(side));
        const o = this._own(p, side, units, 'STOP', limit, p.sl.trail ? 'Trailing stop' : 'Stop loss');
        o.trigger = trig;
        p.sl = null; p.tp = null;                                   // the stop is the exit now; the target goes with it
        this._fire(o, price);
    }

    /** A triggered stop: filled when its limit allows the price, else left waiting at the limit. */
    _fire(o, price) {
        if (o.side === 'BUY' ? price <= o.price : price >= o.price) { this._fill(o, o.units - o.filled, price); return; }
        o.status = 'OPEN'; o.jumped = true; o.i = this.i;
        this.say('bad', `${this.words(o)} was triggered, but the price jumped past its limit of ₹${inr(o.price)}. It is NOT filled: it waits there until the price comes back, or you change it.`, { id: o.id, pause: true });
    }

    /** One free order against slot i. */
    _try(o, i) {
        const s = this.m.sym(o.sym), info = this.m.info(o.sym);
        if (!s) return;
        if (o.reduce) {
            const p = this.b.positions[keyOf(o.sym, o.product)];
            if (!p || !p.units || Math.sign(p.units) === sgn(o.side)) { this._cancel(o, 'the position it was to close is already closed'); return; }
            o.units = Math.min(o.units, o.filled + Math.abs(p.units));
        }
        if (o.status === 'WAITING') {
            if (!this._traded(s, i)) return;
            for (const phase of ['open', 'range']) {
                const at = this._stopPrice(o.side, o.trigger, s, info, i, phase);
                if (at != null) { o.triggeredT = this.now; this._fire(o, this._cross(o.side, at, info, i, o.units - o.filled)); return; }
            }
            return;
        }
        const left = o.units - o.filled;
        const got = this._limitUnits(o.side, o.price, left, s, info, i);
        if (got) this._fill(o, got, o.price);
    }

    /** After the slot: the trailing stop follows its closing price; the best and worst the position has seen. */
    _watch(p, i) {
        const s = this.m.sym(p.sym);
        if (!s || !(s.c[i] > 0) || i <= p.i) return;
        const long = p.units > 0, c = s.c[i] / 100;
        const hi = ((long ? s.h[i] : s.l[i]) / 100 - p.avg) * p.units, lo = ((long ? s.l[i] : s.h[i]) / 100 - p.avg) * p.units;
        if (hi > p.best) p.best = hi;
        if (lo < p.worst) p.worst = lo;
        const g = p.sl;
        if (g && g.trail && (g.best == null || (long ? c > g.best : c < g.best))) {
            g.best = c;
            const t = toTick(long ? c - g.trail : c + g.trail, this.m.info(p.sym).tick);
            if (long ? t > g.trigger : t < g.trigger) { g.trigger = t; this.touched++; }
        }
    }

    _squareOff() {
        for (const o of this.b.orders) if (isLive(o) && o.product === 'INTRADAY') this._cancel(o, `intraday orders end ${this.r.squareOffMin} minutes before the close`);
        for (const p of Object.values(this.b.positions)) if (p.units && p.product === 'INTRADAY') this._exitNow(p, 'Auto square-off');
    }

    /** What closing the whole position now gets (₹ a unit): the book on screen, or one price step when nobody is on the other side. */
    closingPrice(p, q = this.m.quote(p.sym, this.i)) {
        const side = p.units > 0 ? 'SELL' : 'BUY', { lot, tick } = this.m.info(p.sym);
        return q && (side === 'BUY' ? q.ask : q.bid) ? this._marketPrice({ side, sym: p.sym, units: Math.abs(p.units), lot }, q) : tick;
    }

    /** What the account would have made if every open position were closed now, after its charges (₹). */
    netIfClosed() {
        let { realised, charges } = this.b;
        for (const p of Object.values(this.b.positions)) {
            if (!p.units) continue;
            const x = this.closingPrice(p), units = Math.abs(p.units);
            realised += (x - p.avg) * p.units;
            charges += chargesFor(this.m.rules.charges.table[this.m.info(p.sym).kind][p.units > 0 ? 'SELL' : 'BUY'], units * x).total;
        }
        return realised - charges;
    }

    /** Close a position at the price on screen whatever its age: a broker's forced exit does not ask. */
    _exitNow(p, tag) {
        const side = p.units > 0 ? 'SELL' : 'BUY', units = Math.abs(p.units), q = this.m.quote(p.sym, this.i), x = this.closingPrice(p, q);
        const o = this._own(p, side, units, 'MARKET', null, tag);
        this._fill(o, units, x);
        if (q && q.kind === 'est' && q.ageMs > this.r.staleSec * 1000) o.reason = `estimated price: the last trade was ${mins(q.ageMs)} earlier`;
    }

    // ── fills ──
    _fill(o, units, price) {
        const { b } = this, table = this.m.rules.charges.table[this.m.info(o.sym).kind];
        const value = o.value + units * price;
        const before = o.charges;
        o.charges = chargesFor(table[o.side], value).total;       // one order pays its fixed part once, however many fills it takes
        o.value = value; o.filled += units; o.avg = value / o.filled;
        const cost = Math.round((o.charges - before) * 100) / 100;
        b.charges = Math.round((b.charges + cost) * 100) / 100;
        const done = o.filled >= o.units;
        o.status = done ? 'FILLED' : 'PART';
        if (done) o.doneT = this.now;
        b.fills.push({ id: o.id, t: this.now, i: this.i, sym: o.sym, side: o.side, units, price, tag: o.tag });
        this._book(o, units, price, cost);
        this.say(o.tag === 'Stop loss' || o.tag === 'Trailing stop' ? 'bad' : 'good', `${o.tag ? `${o.tag}: ` : ''}${o.side === 'BUY' ? 'bought' : 'sold'} ${units / o.lot} lot${units / o.lot === 1 ? '' : 's'} of ${this.m.info(o.sym).name} at ₹${inr(price)}${done ? '' : ` (${o.filled / o.lot} of ${o.units / o.lot} lots)`}`, { id: o.id, fill: true, waited: o.i < this.i || !!o.tag });
    }

    _book(o, units, price, cost) {
        const { b } = this, key = keyOf(o.sym, o.product), d = sgn(o.side) * units;
        let p = b.positions[key];
        if (!p || !p.units) p = b.positions[key] = this._open(o, key);
        const same = Math.sign(p.units) === Math.sign(d) || !p.units;
        const closing = same ? 0 : Math.min(Math.abs(p.units), units), opening = units - closing;
        if (closing) {
            const c = (cost * closing) / units, g = (price - p.avg) * closing * Math.sign(p.units);
            b.realised += g; p.gross += g; p.charges += c; p.exitValue += closing * price; p.exitUnits += closing;
            p.units += Math.sign(d) * closing;
            if (!p.units) {
                b.trades.push({ n: b.trades.length + 1, sym: p.sym, product: p.product, side: p.side, units: p.exitUnits, lots: p.exitUnits / o.lot, entry: p.entryValue / p.entryUnits, exit: p.exitValue / p.exitUnits, gross: p.gross, charges: p.charges, net: p.gross - p.charges, tIn: p.t, tOut: this.now, best: p.best, worst: p.worst, why: o.tag || 'You closed it', day: this.m.day });
                delete b.positions[key];
                for (const x of b.orders) if (x !== o && isLive(x) && x.reduce && keyOf(x.sym, x.product) === key) this._cancel(x, 'the position it was to close is already closed');
            }
        }
        if (opening) {
            if (!p.units && closing) p = b.positions[key] = this._open(o, key);
            const c = (cost * opening) / units;
            p.avg = (p.avg * Math.abs(p.units) + price * opening) / (Math.abs(p.units) + opening);
            p.units += Math.sign(d) * opening; p.entryUnits += opening; p.entryValue += opening * price; p.charges += c; p.side = p.units > 0 ? 'BUY' : 'SELL';
            if (o.sl || o.tp || o.trail) this._bracket(p, o);
        }
        if (p.units) { const u = this.pnlOf(p); if (u != null) { p.best = Math.max(p.best, u); p.worst = Math.min(p.worst, u); } }
        this._curve();
        this.touched++;
    }

    _open(o, key) { return { key, sym: o.sym, product: o.product, side: o.side, units: 0, lot: o.lot, avg: 0, t: this.now, i: this.i, gross: 0, charges: 0, entryUnits: 0, entryValue: 0, exitUnits: 0, exitValue: 0, best: 0, worst: 0, sl: null, tp: null }; }

    /** The stop and target placed with an entry: a level (₹), or a distance from its own average: { pct } or { rs }. */
    _bracket(p, o) {
        const info = this.m.info(p.sym), long = p.units > 0, k = long ? 1 : -1;
        const away = (x) => (x.pct != null ? (p.avg * x.pct) / 100 : x.rs);
        const from = (x, dir) => (x == null ? null : typeof x === 'object' ? toTick(p.avg + dir * k * away(x), info.tick) : x);
        const sl = from(o.sl, -1), tp = from(o.tp, 1), trail = o.trail == null ? 0 : typeof o.trail === 'object' ? toTick(away(o.trail), info.tick) : o.trail;
        if (sl > 0) p.sl = { trigger: sl, trail: trail > 0 ? trail : null, best: null, i: this.i };
        if (tp > 0) p.tp = { price: tp, i: this.i };
    }

    // ── the end of a day ──
    /** Day orders end; an expiring option is settled when the settlement price arrives (`settle`). */
    _closeDay() { for (const o of this.b.orders) if (isLive(o)) this._cancel(o, 'the market closed'); this._curve(); return null; }

    /** Expired options close at what they are worth against the settlement price: `prices` { underlying: ₹ }. */
    _settle({ prices }) {
        for (const p of Object.values(this.b.positions)) {
            const info = this.m.info(p.sym);
            if (!p.units || !info || info.kind !== 'option' || info.expiry > this.m.day) continue;
            const S = prices[info.undSym];
            if (!(S > 0)) continue;
            const worth = Math.max(0, info.type === 'CE' ? S - info.k : info.k - S);
            const o = this._own(p, p.units > 0 ? 'SELL' : 'BUY', Math.abs(p.units), 'MARKET', null, 'Expired');
            o.reason = `settled at ₹${inr(worth)}: ${(this.m.info(info.undSym) || { name: info.undSym }).name} closed at ${inr(S)}`;
            this._fill(o, o.units, Math.round(worth * 100) / 100);
        }
        return null;
    }

    // ── what the account is worth ──
    pnlOf(p) { const x = this.m.ltp(p.sym, this.i); return x == null ? null : (x - p.avg) * p.units; }

    /** { realised, open, charges, net, loss: losses still open on sold options and futures } */
    money() {
        let open = 0, loss = 0;
        for (const p of Object.values(this.b.positions)) {
            if (!p.units) continue;
            const u = this.pnlOf(p) || 0;
            open += u;
            if (u < 0 && (p.units < 0 || this.m.info(p.sym).kind === 'future')) loss += u;
        }
        const { realised, charges } = this.b;
        return { realised, open, charges, net: realised + open - charges, loss };
    }

    /** ₹ the account can still use beside `margin` (the server's figure for the legs above). */
    free(margin) { const x = this.money(); return this.b.capital + x.realised - x.charges + x.loss - (margin || 0); }

    _curve() {
        const { net } = this.money(), { curve } = this.b, t = this.now;
        if (curve.length && curve[curve.length - 1].t === t) curve[curve.length - 1].net = net; else curve.push({ t, net });
        if (net > this.b.peak) this.b.peak = net;
        if (this.b.peak - net > this.b.maxDrawdown) this.b.maxDrawdown = this.b.peak - net;
    }

    /** 'Buy 2 lots NIFTY 06 JUN 23000 CE limit'. */
    words(o) {
        const info = this.m.info(o.sym), n = o.lots;
        return `${o.tag && o.reduce ? `${o.tag} ` : ''}${o.side === 'BUY' ? 'Buy' : 'Sell'} ${n} lot${n === 1 ? '' : 's'} ${info ? info.name : o.sym} ${o.type === 'STOP' ? 'stop' : o.type.toLowerCase()}`;
    }
}

export { other as otherSide };
