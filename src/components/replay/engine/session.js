/**
 * One practice session (backend/docs/REPLAY_TRADING.md): the clock, the market of the day, the broker, and the log of
 * what the user did. The page draws what this says and calls its methods; nothing here knows about React or the DOM.
 *
 * THE LOG IS THE SESSION. Every action is an event { i, k, … } applied after slot `i`. Rewinding drops the events after
 * the moment gone back to and plays the rest again from the day's first book, so a book can never disagree with its past.
 *
 * WATCHING. A day the AI trader traded (backend logic/services/replayTrader/view.js) comes as a session whose events are not
 * yet done: they wait in `script`, and each is applied when the clock reaches it, as if someone placed it there. Whoever
 * watches can take over at any moment: the rest of the script goes, and the session is theirs from there.
 *
 * Channels (`subscribe[channel]`, `snap(channel)`): clock (a slot ended) · book (orders, positions, money) · ui (everything
 * else: playing, loading, margin, alerts) · sec (the seconds between two slots at slow speeds).
 */
import { Market } from './market.js';
import { Broker, isLive, newBook } from './broker.js';
import { costsDiffer } from './costs.js';

export const SPEEDS = Object.freeze([1, 2, 5, 10, 15, 30, 60, 120, 300]);
/** Rules of the practice broker that may change while a session runs. Capital and brokerage: from the next start on. */
export const LIVE_RULES = Object.freeze(['maxTakePct', 'staleSec', 'stopBufferPct', 'squareOffMin', 'depthCost']);
const FRAME_MS = 100;                 // at most ten screen updates a second, however fast the replay runs
const STALL_MS = 1000;                // a frame longer than this (tab hidden, laptop asleep) does not count as time gone by
const SAVE_EVERY_MS = 5e3;
const MARGIN_WAIT_MS = 200;
const MARGIN_AGAIN_MS = 5 * 60e3;     // of replay time, while margin is blocked and the price moves
const CHANNELS = ['clock', 'book', 'ui', 'sec'];
const copy = (x) => JSON.parse(JSON.stringify(x));
const pick = (o, ks) => Object.fromEntries(ks.map((k) => [k, o[k]]));
const raf = (f) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : setTimeout(() => f(Date.now()), 16));
const unraf = (id) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id));

export class ReplaySession {
    /**
     * @param {object} a.api      api.js (a fake in tests)
     * @param {object} a.values   the user's preferences in force { capital, brokerage, lots … } (GET /prefs)
     * @param {function} a.onNews called with { kind, text } for a toast
     */
    constructor({ api, values, onNews = () => {} }) {
        Object.assign(this, { api, values: { ...values }, onNews });
        this.v = Object.fromEntries(CHANNELS.map((c) => [c, 0]));
        this._subs = Object.fromEntries(CHANNELS.map((c) => [c, new Set()]));
        this.subscribe = Object.fromEntries(CHANNELS.map((c) => [c, (f) => { this._subs[c].add(f); return () => this._subs[c].delete(f); }]));
        this._snap = {};
        this.status = 'loading';          // loading · ready · ended · failed
        this.playing = false;
        this.speed = SPEEDS.includes(values.speed) ? values.speed : 1;
        this.hold = 0;                    // the clock waits while an order is being checked
        this.parts = {};                  // expiry → { state, pct, phase, error }
        this.margin = { rupees: 0, parts: [], state: 'ok', error: null };
        this.alerts = [];                 // { id, sym, price, dir, firedI }
        this.extra = {};                  // the page's own (drawings, chosen contracts), saved with the session
        this.note = ''; this.name = '';
        this.saved = { id: null, at: null, state: 'none', error: null };
        this.log = [];
        this.watch = null;                // the AI trader's day being watched: { on, brain, thoughts … }
        this.script = []; this._at = 0;   // its events still to come, from `_at` on
        this._acc = 0;
        this._past = new Map();           // earlier sessions' candles, by symbol
        this._stop = new AbortController();
    }

    // ── opening ──────────────────────────────────────────────────────────────
    /** Load a day and stand at `startMs`. `saved`: a stored session (GET /sessions/:id) to go on with. */
    async open({ u, day, startMs, saved = null, onProgress = () => {} }) {
        const all = (saved && saved.log) || [], head = all.find((e) => e.k === 'head') || {};
        // what a session was started with stays with it, whatever the preferences say today
        this.terms = { ...pick(this.values, ['capital', 'brokerage', 'fineTicks']), ...head.terms };
        const m = saved ? await this._loadDay(saved.u, saved.lastDay || saved.day, onProgress) : await this._loadDay(u, day, onProgress);
        this.first = saved ? { day: saved.day, startMs: saved.startMs } : { day, startMs };
        // slots saved on another clock (the day was prepared again) move to the same instants of this one
        const at = (i) => (head.grid && i >= 0 ? m.slotAt(head.grid.t0 + (i + 1) * head.grid.stepMs) : i);
        this.startI = Math.max(0, m.slotAt(head.startMs || this.first.startMs));
        this.watch = saved && saved.watch ? { ...saved.watch, thoughts: (saved.watch.thoughts || []).map((t) => ({ ...t, i: at(t.i) })), on: true } : null;
        const base = head.base ? { ...copy(head.base), i: at(head.base.i) } : { i: this.startI, book: newBook(this.terms.capital), rules: pick(this.values, LIVE_RULES) };
        if (saved) {
            if (saved.id) this.saved = { id: saved.id, at: Date.parse(saved.updatedAt) || null, state: 'saved', error: null };
            Object.assign(this, { note: saved.note || '', name: saved.name || '', alerts: head.alerts || [], extra: head.extra || {} });
        }
        this._setDay(m, base);
        const events = all.filter((e) => e.k !== 'head').map((e) => ({ ...e, i: at(e.i) }));
        // options the book holds or its orders name must be there before those orders are played again
        const syms = [...Object.values(base.book.positions).map((p) => p.sym), ...events.filter((e) => e.k === 'order').map((e) => e.o.sym)];
        for (const x of this._expiriesOf(syms)) if (!await this.loadExpiry(x, { onProgress })) throw new Error(this.parts[x].error || 'The options of this session could not be loaded.');
        if (this.watch) this.script = events; else this.log = events;
        this._rebuild(saved ? Math.max(base.i, m.slotAt(saved.clockMs)) : base.i);
        this._stand();
        this._touched = this.broker.touched;
        this._emit('clock', 'book', 'ui');
        this._refreshMargin(0);
        if (this.status === 'ended') this.settling = this._settle();
        return this;
    }

    async _loadDay(u, day, onProgress) {
        const rules = await this.api.day(u, day, this.terms.brokerage);
        this.step = this.terms.fineTicks && rules.fineTicks ? 1000 : 5000;
        const base = await this.api.pack({ u, day, part: 'base', step: this.step, signal: this._stop.signal, onProgress: (p) => onProgress({ ...p, part: 'base' }) });
        return new Market(base, rules);
    }

    _setDay(market, base) {
        this.market = market;
        this.base = base;                              // { i, book, rules }: where this day's book starts from
        this.costsWhy = costsDiffer(market.rules);     // null, or why this page may not take orders
        this.parts = {};
        this.log = [];
    }

    _stand() { this.status = this.i >= this.market.n - 1 ? 'ended' : 'ready'; }

    /** Which expiries these contracts belong to: read off the option symbols' prefixes. */
    _expiriesOf(syms) {
        const es = this.market.rules.expiries;
        return [...new Set(syms.map((s) => { const e = es.filter((x) => x.prefix && s.startsWith(x.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0]; return e && e.expiry; }).filter(Boolean))];
    }

    /** Load an expiry's options (once). Resolves true when they are there; the state is in `parts`. */
    loadExpiry(expiry, { onProgress = null } = {}) {
        const have = this.parts[expiry];
        if (have && have.state !== 'failed') return have.promise;
        const { market } = this;
        const set = (s) => { this.parts = { ...this.parts, [expiry]: { ...this.parts[expiry], ...s } }; this._emit('ui'); };
        const promise = this.api.pack({ u: market.u, day: market.day, part: expiry, step: this.step, signal: this._stop.signal, onProgress: (p) => { if (this.market !== market) return; set({ pct: p.pct || 0, phase: p.phase, queued: p.queued }); if (onProgress) onProgress({ ...p, part: expiry }); } })
            .then((pack) => { if (this.market !== market) return false; market.addPart(expiry, pack); set({ state: 'ready', pct: 100 }); this._emit('book', 'clock'); return true; })
            .catch((e) => { if (this.market === market && e.name !== 'AbortError') set({ state: 'failed', error: e.message }); return false; });
        this.parts = { ...this.parts, [expiry]: { state: 'loading', pct: 0, promise } };
        this._emit('ui');
        return promise;
    }

    /** A symbol's minutes over the sessions before this day (GET /history), read once; again while the server still prepares one. */
    history(sym, sessions) {
        const { market: m } = this, key = `${m.day}|${sym}|${sessions}`;
        const again = () => { this._past.delete(key); };
        if (!this._past.has(key)) this._past.set(key, this.api.history({ u: m.u, day: m.day, sym, sessions }).then((r) => { if (r && r.pending && r.pending.length) again(); return r; }, (e) => { again(); throw e; }));
        return this._past.get(key);
    }

    close() { this._stop.abort(); this.pause(); clearTimeout(this._marginT); clearTimeout(this._saveT); for (const s of Object.values(this._subs)) s.clear(); }

    // ── snapshots ────────────────────────────────────────────────────────────
    _emit(...channels) { for (const c of channels) { this.v[c]++; for (const f of [...this._subs[c]]) f(); } }

    /** An unchanging picture of a channel, new only when the channel moved. */
    snap(c) {
        const s = this._snap[c];
        if (s && s.v === this.v[c]) return s;
        return (this._snap[c] = { v: this.v[c], ...this[`_${c}Snap`]() });
    }

    _clockSnap() { const { market: m, i } = this; return m ? { i, ms: m.timeOf(i), spot: m.spot(i), ended: i >= m.n - 1 } : { i: -1, ms: null, spot: null, ended: false }; }

    _secSnap() { const { market: m, i, _acc } = this; return { ms: m ? m.timeOf(i) + (this.i < m.n - 1 ? Math.floor(Math.min(_acc, m.stepMs - 1) / 1000) * 1000 : 0) : null }; }

    _uiSnap() { const { status, playing, speed, parts, margin, alerts, saved, note, name, extra, costsWhy, watch } = this; return { status, playing, speed, busy: this.hold > 0, parts, margin, alerts, saved, note, name, extra, costsWhy, watch }; }

    _bookSnap() {
        const { broker: B } = this;
        if (!B) return { orders: [], positions: [], trades: [], fills: [], news: [], curve: [], money: { realised: 0, open: 0, charges: 0, net: 0, loss: 0 }, free: 0, capital: 0, live: 0, peak: 0, maxDrawdown: 0 };
        const b = B.b;
        // the lists change only with the book, not with every slot: a table of orders does not redraw because a price moved
        if (!this._lists || this._lists.broker !== B || this._lists.touched !== B.touched) this._lists = { broker: B, touched: B.touched, orders: b.orders.map((o) => ({ ...o })), trades: b.trades.slice(), fills: b.fills.slice(), news: b.news.slice(), live: b.orders.filter(isLive).length };
        const { orders, trades, fills, news, live } = this._lists;
        const positions = Object.values(b.positions).filter((p) => p.units).map((p) => ({ ...p, sl: p.sl && { ...p.sl }, tp: p.tp && { ...p.tp }, ltp: this.market.ltp(p.sym, this.i), pnl: B.pnlOf(p) }));
        return { positions, orders, trades, fills, news, live, curve: b.curve.slice(), money: B.money(), free: B.free(this.margin.rupees), capital: b.capital, peak: b.peak, maxDrawdown: b.maxDrawdown };
    }

    // ── the clock ────────────────────────────────────────────────────────────
    get i() { return this.broker ? this.broker.i : -1; }

    get now() { return this.market.timeOf(this.i); }

    play() {
        if (this.playing || this.status !== 'ready') return;
        this.playing = true; this._last = null; this._shown = 0;
        const frame = (t) => { if (!this.playing) return; this._frame(t); if (this.playing) this._raf = raf(frame); };
        this._raf = raf(frame);
        this._emit('ui');
    }

    pause() {
        if (!this.playing) return;
        this.playing = false; unraf(this._raf);
        this._acc = 0;
        this._emit('ui', 'sec');
        this._saveSoon(0);
    }

    toggle() { if (this.playing) this.pause(); else this.play(); }

    setSpeed(x) { if (SPEEDS.includes(x)) { this.speed = x; this._emit('ui'); } }

    /** One animation frame: real time gone by × speed → whole slots, shown at most ten times a second. */
    _frame(t) {
        const dt = this._last == null ? 0 : t - this._last;
        this._last = t;
        if (this.hold || dt > STALL_MS) return;
        const sec = Math.floor(this._acc / 1000);
        this._acc += dt * this.speed;
        const k = Math.floor(this._acc / this.market.stepMs);
        if (k > 0 && t - this._shown >= FRAME_MS) {
            this._shown = t;
            this._acc -= k * this.market.stepMs;
            this._advance(k);
        } else if (this.speed <= 5 && Math.floor(this._acc / 1000) !== sec) this._emit('sec');
    }

    /** Let `k` slots go by (fewer when something pauses the replay). Returns how many did. */
    _advance(k) {
        const { market: m, broker: B } = this;
        let n = 0, stop = false;
        while (n < k && !stop && B.i < m.n - 1) {
            B.step(B.i + 1); n++;
            this._perform();
            stop = this._heard() || this._ring();
        }
        if (stop) { this._acc = 0; if (this.playing) this.pause(); }
        if (B.i >= m.n - 1) this._endDay();
        this._changed(n > 0);
        return n;
    }

    /** Forward by `k` slots while standing still. */
    step_(k) { if (this.status === 'ready' && !this.hold) this._advance(Math.max(1, Math.round(k))); }

    /** Forward to an instant: every slot on the way is played, so orders fill as they would have. */
    forwardTo(ms) { const to = this.market.slotAt(ms); if (this.status === 'ready' && !this.hold && to > this.i) this._advance(to - this.i); }

    /** What going back to `ms` takes away: the user's own orders and changes after it. */
    lostBy(ms) { if (this.watching) return 0; const to = this.market.slotAt(ms); return this.log.filter((e) => e.i > to && !['close', 'settle'].includes(e.k)).length; }

    /** Back to an instant of this day, never before the session's start. Later events are dropped. */
    rewindTo(ms, { before = null } = {}) {
        if (this.hold) return;
        this.pause();
        const to = Math.max(0, this.base.i, Math.min(this.i, this.market.slotAt(ms)));
        const cut = before != null ? before : this.log.findIndex((e) => e.i > to);
        if (cut >= 0) this.log = this.log.slice(0, cut);
        this._at = this.script.findIndex((e) => e.i > to);
        if (this._at < 0) this._at = this.script.length;
        this._rebuild(to);
        this._stand();
        this.alerts = this.alerts.map((a) => (a.firedI != null && a.firedI > to ? { ...a, firedI: null } : a));
        this._changed(true);
        this._emit('ui', 'sec');
        this._refreshMargin(0);
    }

    /** Back to the moment order `id` was placed, with it and everything after it undone. False for an order of an earlier day, or one the book sent itself (a stop, a target). */
    undoOrder(id) {
        const at = this.log.findIndex((e) => e.k === 'order' && e.id === id);
        if (at < 0) return false;
        this.takeOver();
        this.rewindTo(this.market.timeOf(this.log[at].i), { before: at });
        return true;
    }

    /** The book as the log makes it, up to slot `to`. */
    _rebuild(to) {
        const B = new Broker({ market: this.market, book: copy(this.base.book), rules: { ...this.base.rules }, fromI: this.base.i });
        let e = 0;
        const run = () => { while (e < this.log.length && this.log[e].i <= B.i) B.apply(this.log[e++]); };
        run();
        while (B.i < to) { B.step(B.i + 1); run(); }
        this.broker = B;
        this._news = B.b.news.length;                 // what was said then is not said again
        this._acc = 0;
    }

    /** News of the book since last heard: toasts, and whether the replay should stop for it. */
    _heard() {
        const { news } = this.broker.b;
        let stop = false;
        for (; this._news < news.length; this._news++) {
            const x = news[this._news];
            if (!this.watching) this.onNews({ kind: x.kind, text: x.text });      // a watched day's orders are told by the strip over it
            if (!this.watching && (x.pause || (x.fill && x.waited && this.values.pauseOnFill))) stop = true;
        }
        return stop;
    }

    // ── watching the AI trader ───────────────────────────────────────────────
    get watching() { return !!(this.watch && this.watch.on); }

    /** The trader's own orders whose moment has come. */
    _perform() {
        for (; this._at < this.script.length && this.script[this._at].i <= this.i; this._at++) {
            const e = { ...copy(this.script[this._at]), i: this.i, by: 'ai' };
            this.log.push(e);
            const out = this.broker.apply(e);
            if (e.k === 'order' && out) e.id = out.id;
        }
    }

    /** From here on the session is the user's: the trader's later orders are dropped, its open positions stay. */
    takeOver() {
        if (!this.watching) return;
        this.watch = { ...this.watch, on: false };
        this.script = []; this._at = 0;
        this.name = this.name || `Taken over from the AI trader at ${new Date(this.now + 330 * 60e3).toISOString().slice(11, 16)}`;
        this._dirty = true;
        this.onNews({ kind: 'info', text: 'You trade from here on. What the AI trader did so far stays in the book.' });
        this._emit('ui');
        this._saveSoon();
    }

    // ── alerts ───────────────────────────────────────────────────────────────
    addAlert(sym, price) {
        const now = this.market.ltp(sym, this.i);
        if (now == null || !(price > 0) || price === now) return null;
        const a = { id: `a${Date.now().toString(36)}${this.alerts.length}`, sym, price, dir: price > now ? 1 : -1, firedI: null };
        this.alerts = [...this.alerts, a]; this._dirty = true;
        this._emit('ui'); this._saveSoon();
        return a;
    }

    setAlert(id, price) { const now = (a) => this.market.ltp(a.sym, this.i); this.alerts = this.alerts.map((a) => (a.id === id ? { ...a, price, dir: price > now(a) ? 1 : -1, firedI: null } : a)); this._dirty = true; this._emit('ui'); this._saveSoon(); }

    removeAlert(id) { this.alerts = this.alerts.filter((a) => a.id !== id); this._dirty = true; this._emit('ui'); this._saveSoon(); }

    /** Alerts the last slot reached. */
    _ring() {
        const { market: m, i } = this;
        let rang = false;
        for (const a of this.alerts) {
            if (a.firedI != null) continue;
            const s = m.sym(a.sym);
            if (!s || !(s.c[i] > 0) || (a.dir > 0 ? s.h[i] / 100 < a.price : s.l[i] / 100 > a.price)) continue;
            this.alerts = this.alerts.map((x) => (x.id === a.id ? { ...x, firedI: i } : x));
            this.onNews({ kind: 'info', text: `Alert: ${m.info(a.sym).name} reached ${a.price.toLocaleString('en-IN')}.` });
            rang = true;
        }
        if (rang) this._emit('ui');
        return rang;
    }

    // ── orders ───────────────────────────────────────────────────────────────
    /** The body of a margin check for the book with `extra` orders in it. */
    _checkBody(extra = [], order = null) {
        const { market: m, broker: B, i } = this;
        const legs = B.legs(extra).map((l) => ({ ...l, price: l.price || 0 }));
        const prices = Object.fromEntries([...new Set(legs.map((l) => l.undSym).filter(Boolean))].map((s) => [s, m.ltp(s, i)]).filter(([, p]) => p));
        const info = order && m.info(order.sym);
        return { u: m.u, day: m.day, atMs: m.timeOf(i), spot: m.spot(i), prices, legs, ...(info ? { order: { lots: order.lots, lotSize: info.lot, kind: info.kind } } : {}) };
    }

    /** Would the account carry this order? → { ok, why, margin, extra } (₹). Asks the server's rules. */
    async askMargin(o) {
        const r = await this.api.check(this._checkBody([o], o));
        const needs = r.margin.rupees, B = this.broker;
        const extra = Math.max(0, needs - this.margin.rupees);
        if (r.order && r.order.ok === false) return { ok: false, why: r.order.reason, margin: needs, extra };
        const free = B.free(needs);
        const rs = (x) => `₹${Math.round(x).toLocaleString('en-IN')}`;
        if (B.opens(o) && free < 0) return { ok: false, why: `Not enough funds: the account would need ${rs(needs)} and has ${rs(needs + free)}.`, margin: needs, extra };
        return { ok: true, margin: needs, extra, free };
    }

    /** Place an order. The clock waits for the answer. Resolves to the order as the book holds it. */
    async order(o) {
        if (this.status !== 'ready' || this.costsWhy) { this.onNews({ kind: 'bad', text: this.costsWhy || 'The market is closed.' }); return null; }
        let m = null;
        if (!this.broker.refusal(o)) {
            const { broker } = this;
            this.hold++; this._emit('ui');
            try { m = await this.askMargin(o); } catch (e) { m = { ok: false, why: `The margin could not be checked: ${e.message}` }; } finally { this.hold--; this._emit('ui'); }
            if (this.broker !== broker) return null;             // reset or gone back meanwhile
        }
        return this.do({ k: 'order', o, m: m && { ok: m.ok, ...(m.why ? { why: m.why } : {}) } });
    }

    /** Change a waiting order (price, trigger, lots). More lots are checked like a new order. */
    async modify(id, set) {
        const o = this.broker.b.orders.find((x) => x.id === id);
        let m = null;
        if (o && set.lots > o.lots && !o.reduce) {
            this.hold++; this._emit('ui');
            try { m = await this.askMargin({ ...o, ...set, lots: set.lots - o.lots }); } catch (e) { m = { ok: false, why: e.message }; } finally { this.hold--; this._emit('ui'); }
        }
        return this.do({ k: 'mod', id, ...set, ...(m ? { m: { ok: m.ok, why: m.why } } : {}) });
    }

    cancel(id) { return this.do({ k: 'cancel', id }); }

    cancelAll() { for (const o of this.broker.b.orders.filter(isLive)) this.cancel(o.id); }

    /** Set, move or remove (null) a position's stop loss and target. */
    protect(key, set) { return this.do({ k: 'prot', key, ...set }); }

    /** Close a position, or `lots` of it, at the market. */
    exit(key, lots = null) {
        const p = this.broker.b.positions[key];
        if (!p || !p.units) return null;
        return this.order({ sym: p.sym, side: p.units > 0 ? 'SELL' : 'BUY', type: 'MARKET', lots: lots || Math.abs(p.units) / p.lot, product: p.product, reduce: true });
    }

    async exitAll() { this.cancelAll(); for (const k of Object.keys(this.broker.b.positions)) await this.exit(k); }

    /** Log an event at the clock and apply it. */
    do(ev) {
        if (this.watching && !['close', 'settle', 'rules'].includes(ev.k)) this.takeOver();
        const e = { i: this.i, ...ev };
        this.log.push(e);
        const out = this.broker.apply(e);
        if (e.k === 'order' && out) e.id = out.id;
        this._heard();
        this._changed(false);
        return out;
    }

    /** New preferences. The broker's rules change now (and in the log); capital, brokerage and tick detail with the next start. */
    setValues(values) {
        this.values = { ...values };
        if (!this.broker) return;
        if (this.watching) { this._emit('ui'); return; }              // the trader's day keeps the rules it was traded by
        const set = pick(values, LIVE_RULES.filter((k) => this.broker.r[k] !== values[k]));
        if (Object.keys(set).length) this.do({ k: 'rules', set });
        this._emit('ui');
    }

    /** Something changed: tell the page, price the margin again, keep the session saved. */
    _changed(moved) {
        const B = this.broker, touched = B.touched !== this._touched;
        this._touched = B.touched;
        if (moved) this._emit('clock', 'sec');
        if (moved || touched) this._emit('book');
        if (touched) { this._dirty = true; this._refreshMargin(); this._saveSoon(); } else if (moved && this.margin.rupees > 0 && Math.abs(this.now - (this.margin.at || 0)) > MARGIN_AGAIN_MS) this._refreshMargin();
    }

    // ── margin ───────────────────────────────────────────────────────────────
    _refreshMargin(ms = MARGIN_WAIT_MS) {
        clearTimeout(this._marginT);
        this._marginT = setTimeout(async () => {
            const { broker } = this, at = this.now, body = this._checkBody();
            if (!body.legs.length) { this.margin = { rupees: 0, parts: [], state: 'ok', error: null, at }; this._emit('ui', 'book'); return; }
            try {
                const r = await this.api.check(body);
                if (this.broker !== broker) return;
                this.margin = { rupees: r.margin.rupees, parts: r.margin.parts, state: 'ok', error: null, at };
            } catch (e) { this.margin = { ...this.margin, state: 'failed', error: e.message, at }; }
            this._emit('ui', 'book');
        }, ms);
    }

    // ── the end of a day, and the next ───────────────────────────────────────
    /** The bell: day orders end, expired options are settled. */
    _endDay() {
        if (this.status === 'ended') return;
        this.status = 'ended';
        this.playing = false; unraf(this._raf);
        this.do({ k: 'close' });
        this._emit('ui');
        this.settling = this._settle().then(() => { this._emit('ui', 'book'); this._saveSoon(0); });
    }

    async _settle() {
        const { market: m, broker } = this;
        const due = Object.values(broker.b.positions).filter((p) => { const x = p.units && m.info(p.sym); return x && x.kind === 'option' && x.expiry <= m.day; });
        if (!due.length) return;
        const prices = {};
        let from = null;
        if (m.kind === 'index') { try { const r = await this.api.close({ u: m.u, day: m.day, atMs: m.endMs }); if (r.price > 0) { prices[m.und] = r.price; from = r.source; } } catch (_) { /* the last price stands in, and says so */ } }
        for (const p of due) { const u = m.info(p.sym).undSym || m.und; if (!prices[u]) prices[u] = m.ltp(u, m.n - 1); }
        if (this.broker !== broker || this.status !== 'ended') return;       // gone back meanwhile
        this.do({ k: 'settle', prices });
        this.onNews({ kind: 'info', text: `Expired options were settled at ${from || 'the last price of the day'}.` });
    }

    /**
     * On to the next stored day. The rest of this one is played out first; Overnight positions come along. A contract
     * the next day has no prices for is closed at today's last price, and says so.
     */
    async nextDay({ onProgress = () => {} } = {}) {
        this.pause();
        const day = this.market.rules.nextDay;
        if (!day) throw new Error('There is no later day stored.');
        this.takeOver();
        const keep = this.values.pauseOnFill;
        this.values.pauseOnFill = false;
        while (this.status === 'ready' && this.i < this.market.n - 1) this._advance(this.market.n);
        this.values.pauseOnFill = keep;
        await this.settling;
        const held = Object.values(this.broker.b.positions).filter((p) => p.units);
        const next = await this._loadDay(this.market.u, day, onProgress);
        const old = this.market, packs = new Map();
        for (const x of [...new Set(held.map((p) => old.info(p.sym)).filter((q) => q.kind === 'option').map((q) => q.expiry))]) {
            if (!next.rules.expiries.some((e) => e.expiry === x)) continue;
            packs.set(x, await this.api.pack({ u: next.u, day, part: x, step: this.step, signal: this._stop.signal, onProgress: (p) => onProgress({ ...p, part: x }) }));
        }
        for (const [x, p] of packs) next.addPart(x, p);
        for (const p of held) if (!next.info(p.sym)) this.do({ k: 'exit', key: p.key, tag: 'No prices stored for the next day' });
        const book = copy(this.broker.b);
        // slots are counted anew each day: nothing that came along waits for a slot of yesterday
        for (const p of Object.values(book.positions)) { p.i = -1; for (const g of [p.sl, p.tp]) if (g) g.i = -1; }
        const said = book.news.length;
        this._setDay(next, { i: -1, book, rules: { ...this.broker.r } });
        for (const x of packs.keys()) this.parts[x] = { state: 'ready', pct: 100, promise: Promise.resolve(true) };
        this.startI = 0;
        this._rebuild(0);                              // the opening slot: a stop that gapped over fills here
        this.alerts = this.alerts.filter((a) => a.firedI == null);
        this._stand();
        this._news = said; this._heard();
        this._dirty = true; this._touched = -1;
        this._changed(true);
        this._emit('ui');
    }

    /** Everything back to the start of this day: clock, orders, positions, money. The old attempt stays saved. */
    async reset({ startMs = null, keepDrawings = true } = {}) {
        this.pause();
        if (this.watching) { this.rewindTo(this.market.timeOf(this.base.i)); return; }      // the trader's day from its start again
        await this.save();
        const m = this.market;
        this.terms = { ...pick(this.values, ['capital', 'brokerage']), fineTicks: this.terms.fineTicks };
        m.rules = await this.api.day(m.u, m.day, this.terms.brokerage);
        this.costsWhy = costsDiffer(m.rules);
        this.startI = Math.max(0, m.slotAt(startMs || m.timeOf(this.startI)));
        this.first = { day: m.day, startMs: m.timeOf(this.startI) };
        this.base = { i: this.startI, book: newBook(this.terms.capital), rules: pick(this.values, LIVE_RULES) };
        this.log = []; this.alerts = []; this.note = ''; this.name = '';
        if (!keepDrawings) this.extra = { ...this.extra, drawings: {} };
        this.saved = { id: null, at: null, state: 'none', error: null };
        this.margin = { rupees: 0, parts: [], state: 'ok', error: null };
        this._rebuild(this.startI);
        this._stand();
        this._touched = this.broker.touched; this._dirty = false;
        this._emit('clock', 'book', 'ui', 'sec');
    }

    // ── saving ───────────────────────────────────────────────────────────────
    setExtra(set) { this.extra = { ...this.extra, ...set }; this._dirty = this._dirty || this.log.length > 0; this._emit('ui'); if (this._dirty) this._saveSoon(); }

    setNote(note) { this.note = note; this._dirty = true; this._emit('ui'); this._saveSoon(); }

    setName(name) { this.name = name; this._dirty = true; this._emit('ui'); this._saveSoon(); }

    summary() {
        const b = this.broker.b, x = this.broker.money(), done = b.trades;
        return { net: x.net, gross: x.realised + x.open, charges: x.charges, trades: done.length, wins: done.filter((t) => t.net > 0).length, orders: b.orders.length, maxDrawdown: b.maxDrawdown, open: Object.values(b.positions).filter((p) => p.units).length, capital: b.capital, days: new Set(done.map((t) => t.day).concat(this.market.day)).size };
    }

    toSave() {
        const { market: m, first, base, startI, alerts, extra } = this;
        return {
            u: m.u, day: first.day, startMs: first.startMs, lastDay: m.day, clockMs: this.now, name: this.name, note: this.note, summary: this.summary(),
            log: [{ k: 'head', v: 1, grid: { t0: m.t0, stepMs: m.stepMs }, startMs: m.timeOf(startI), terms: this.terms, base, alerts, extra }, ...this.log],
        };
    }

    /** Is there anything worth keeping? A day only looked at is not stored. */
    get worthSaving() { return !this.watching && (this.log.length > 0 || !!this.note || !!this.name || this.alerts.length > 0 || this.broker.b.trades.length > 0); }

    _saveSoon(ms = null) {
        if (!this._dirty) return;
        // the first save gives the session its address: at once, so a reload finds it
        const due = ms != null ? ms : !this.saved.id ? 0 : Math.max(500, (this.saved.at || 0) + SAVE_EVERY_MS - Date.now());
        clearTimeout(this._saveT);
        this._saveT = setTimeout(() => this.save(), due);
    }

    /** Save now, if something changed. One save at a time; what changed meanwhile is saved after it. `last`: the page may be closing. */
    async save({ last = false } = {}) {
        if (!this.broker || !this._dirty || !this.worthSaving) return;
        if (this._saving && !(last && this.saved.id)) { await this._saving; return this.save(); }
        this._dirty = false;
        const doc = this.toSave(), mine = this.saved;
        this.saved = { ...mine, state: 'saving' }; this._emit('ui');
        this._saving = (mine.id ? this.api.updateSession(mine.id, doc, { last }) : this.api.createSession(doc, { last }))
            .then((r) => ({ id: r.id, at: Date.now(), state: 'saved', error: null }), (e) => { this._dirty = true; return { ...mine, state: 'failed', error: e.message }; });
        const got = await this._saving;
        this._saving = null;
        this.saved = got; this._emit('ui');
        if (got.state === 'failed') { clearTimeout(this._saveT); this._saveT = setTimeout(() => this.save(), SAVE_EVERY_MS); }
    }
}
