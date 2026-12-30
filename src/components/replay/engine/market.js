/**
 * The market of one replayed day, as it stood at the replay clock (backend/docs/REPLAY_TRADING.md).
 *
 * Time is a grid of equal slots. `i` always means "the last slot that has ENDED": every reader below takes it and looks
 * at nothing after it. That is the whole no-look-ahead rule of the page, kept in this one file.
 *
 * A quote is one of
 *   real   recorded: every tick since 2-Nov-2026, about once a minute since 15-Sep-2026
 *   est    the last trade ± half the measured spread. A contract that has not traded for MOVED_AFTER_MS is quoted where
 *          the index has moved it since (its delta): measured on three tick days, that halves the error (₹12–63 → ₹6–22)
 */
export const MOVED_AFTER_MS = 120e3;

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** '2024-06-06' → '06 JUN'. */
export const shortDate = (iso) => (iso ? `${iso.slice(8, 10)} ${MONTHS[Number(iso.slice(5, 7)) - 1]}` : '');

/** How long a recorded gap between bid and ask is used (backend logic/services/replayTrading/minuteFacts.js CHAIN_SPREAD_MS). */
const GAP_HOLDS_MS = 150e3;

export class Market {
    /**
     * @param {object} base   the day's base pack (pack.js)
     * @param {object} rules  GET /day: expiries, lots, charges, limits
     */
    constructor(base, rules) {
        const { t0, stepMs, n } = base.header;
        this.rules = rules;
        this.u = rules.u;
        this.day = rules.day;
        this.kind = rules.kind;
        this.name = rules.name;
        this.header = base.header;
        this.t0 = t0; this.stepMs = stepMs; this.n = n;
        this.perMin = Math.round(60e3 / stepMs);
        this.endMs = t0 + n * stepMs;
        this.und = base.header.und;
        this.packs = [base];
        this.parts = new Map([['base', base]]);
        this.expiries = new Map(rules.expiries.map((e) => [e.expiry, e]));
        this._info = new Map();
        this._ext = new Map();
        this._strikes = new Map();
    }

    /** An expiry's options, once loaded. */
    addPart(expiry, pack) {
        if (pack.header.t0 !== this.t0 || pack.header.n !== this.n || pack.header.stepMs !== this.stepMs) throw new Error('This expiry was prepared for a different clock. Open the day again.');
        this.parts.set(expiry, pack);
        this.packs = [...this.parts.values()];
        this._info.clear();
    }

    has(expiry) { return this.parts.has(expiry); }

    // ── clock ──
    /** The last slot that has ended at `ms` (−1 before the first one ends). */
    slotAt(ms) { return Math.max(-1, Math.min(this.n, Math.floor((ms - this.t0) / this.stepMs)) - 1); }

    /** The instant slot `i` ends: what the clock shows when it is the last one seen. */
    timeOf(i) { return this.t0 + (i + 1) * this.stepMs; }

    minuteOf(i) { return Math.max(0, Math.min(this.header.minutes - 1, Math.floor((i + 1) / this.perMin))); }

    // ── symbols ──
    sym(sym) { for (const p of this.packs) if (p.has(sym)) return p.get(sym); return null; }

    /** What a contract is: names, lot, tick, which chart it hangs on. null = not loaded or unknown. */
    info(sym) {
        if (this._info.has(sym)) return this._info.get(sym);
        let out = null;
        for (const [part, p] of this.parts) {
            if (!p.has(sym)) continue;
            const { meta } = p.get(sym);
            const e = meta.kind === 'option' ? this.expiries.get(part) : null;
            const lot = meta.kind === 'option' ? (p.header.lot || (e && e.lot) || null) : meta.kind === 'future' ? this.rules.futLot : null;
            const tick = meta.tick || p.header.tick || 5;
            const days = e ? e.calendarDays : null;
            out = {
                sym, kind: meta.kind, type: meta.type || null, k: meta.k ?? null, expiry: meta.kind === 'option' ? part : meta.exp || null, expiryMs: e ? e.settlementMs : null, days,
                undSym: e ? e.undSym : null, lot: lot ? lot.size : null, lotSource: lot || null, tick: tick / 100, tickP: tick, first: meta.first, last: meta.last, src: meta.src || [],
                tradable: (meta.kind === 'option' && !!lot) || (meta.kind === 'future' && this.rules.futuresTradable && !!lot),
                name: meta.kind === 'option' ? `${this.u} ${shortDate(part)} ${meta.k} ${meta.type}` : meta.kind === 'future' ? `${this.u} ${shortDate(meta.exp)} FUT` : meta.kind === 'vix' ? 'INDIA VIX' : this.name,
                short: meta.kind === 'option' ? `${meta.k} ${meta.type}` : meta.kind === 'future' ? `${shortDate(meta.exp)} FUT` : meta.kind === 'vix' ? 'VIX' : this.name,
            };
            break;
        }
        this._info.set(sym, out);
        return out;
    }

    /** Units behind one unit of recorded volume and open interest: exchanges count index options in units, MCX in lots. */
    volUnit(info) { return this.kind === 'mcx' ? info.lot || 1 : 1; }

    /** Running high, low, units and last-trade slot of the day, up to and including each slot. */
    ext(sym) {
        if (this._ext.has(sym)) return this._ext.get(sym);
        const s = this.sym(sym);
        if (!s) return null;
        const { h, l, c, v } = s, n = this.n;
        const hi = new Int32Array(n), lo = new Int32Array(n), last = new Int32Array(n), vol = new Float64Array(n);
        let H = 0, L = 0, V = s.meta.vol0 || 0, T = -1;
        for (let i = 0; i < n; i++) {
            if (c[i] > 0) { if (h[i] > H) H = h[i]; if (!L || l[i] < L) L = l[i]; if (v[i] > 0 || i === 0 || c[i] !== c[i - 1]) T = i; }
            V += v[i]; hi[i] = H; lo[i] = L; vol[i] = V; last[i] = T;
        }
        const e = { hi, lo, vol, last };
        this._ext.set(sym, e);
        return e;
    }

    // ── prices (rupees) ──
    /** Last price at slot i, or null (nothing traded yet). */
    ltp(sym, i) { const s = i >= 0 ? this.sym(sym) : null; const c = s ? s.c[Math.min(i, this.n - 1)] : 0; return c > 0 ? c / 100 : null; }

    /** The underlying an option hangs on: its index, or a commodity's own future. */
    spot(i, sym = this.und) { return this.ltp(sym, i); }

    /** Price, change on yesterday's close, the day's range so far. */
    day_(sym, i) {
        const ltp = this.ltp(sym, i);
        if (ltp == null) return null;
        const s = this.sym(sym), e = this.ext(sym), pc = s.meta.pc ? s.meta.pc / 100 : null;
        const open = s.meta.first >= 0 && s.meta.first <= i ? s.o[s.meta.first] / 100 : null;
        return { ltp, prevClose: pc, change: pc ? ltp - pc : null, changePct: pc ? ((ltp - pc) / pc) * 100 : null, open, high: e.hi[i] / 100, low: e.lo[i] / 100, volume: e.vol[i], ageMs: e.last[i] < 0 ? null : (i - e.last[i]) * this.stepMs };
    }

    /** Was this contract's bid and ask recorded in the last GAP_HOLDS_MS? (The server uses that gap for just as long.) */
    _gapRead(s, i) {
        if (!s.bid || !s.ask) return false;
        for (let j = i, n = Math.floor(GAP_HOLDS_MS / this.stepMs); j >= 0 && n >= 0; j--, n--) if (s.bid[j] > 0 && s.ask[j] > 0) return true;
        return false;
    }

    /**
     * The book at slot i: { ltp, bid, ask, bq, aq, kind: 'real'|'est', ageMs, half, gap? } or null.
     * An estimated book whose `gap` is 'recorded' sets the real gap, read a moment ago, around the last trade.
     * A side nobody quotes is null (real books only).
     */
    quote(sym, i) {
        const s = i >= 0 ? this.sym(sym) : null;
        if (!s || !(s.c[i] > 0)) return null;
        const c = s.c[i], e = this.ext(sym), info = this.info(sym), m = this.minuteOf(i);
        const ageMs = e.last[i] < 0 ? Infinity : (i - e.last[i]) * this.stepMs;
        const hsA = s.min('hs');
        if (s.bid && s.ask && s.bid[i] >= 0 && s.ask[i] >= 0 && (s.bid[i] > 0 || s.ask[i] > 0)) {
            const bid = s.bid[i], ask = s.ask[i];
            return { ltp: c / 100, bid: bid > 0 ? bid / 100 : null, ask: ask > 0 ? ask / 100 : null, bq: s.bq ? s.bq[i] : null, aq: s.aq ? s.aq[i] : null, kind: 'real', ageMs, half: bid > 0 && ask > bid ? (ask - bid) / 200 : hsA ? hsA[m] / 1e4 : info.tick / 2 };
        }
        if (info.kind === 'index' || info.kind === 'vix') return { ltp: c / 100, bid: null, ask: null, bq: null, aq: null, kind: null, ageMs, half: 0 };
        const half = hsA ? hsA[m] / 100 : info.tickP / 2;          // paise
        let mid = c;
        if (ageMs > MOVED_AFTER_MS && e.last[i] >= 0 && info.kind === 'option') {
            const d = s.min('delta'), u = this.sym(info.undSym || this.und);
            if (d && d[m] && u && u.c[e.last[i]] > 0) mid = Math.max(info.tickP, c + (d[m] / 1e4) * (u.c[i] - u.c[e.last[i]]));
        }
        const t = info.tickP;
        const bid = Math.max(0, Math.floor((mid - half) / t + 1e-6) * t);
        const ask = Math.max(bid + t, Math.ceil((mid + half) / t - 1e-6) * t);
        return { ltp: c / 100, bid: bid > 0 ? bid / 100 : null, ask: ask / 100, bq: null, aq: null, kind: 'est', gap: this._gapRead(s, i) ? 'recorded' : 'estimated', moved: mid !== c, ageMs, half: half / 100 };
    }

    /** IV, greeks, open interest and stop overshoot as known at slot i (the start of its minute). */
    facts(sym, i) {
        const s = this.sym(sym);
        if (!s) return null;
        const m = this.minuteOf(i);
        const at = (name, scale) => { const a = s.min(name); return a ? a[m] / scale : null; };
        const iv = at('iv', 1e4), oi = at('oi', 1);
        const ok = iv > 0;
        return {
            iv: ok ? iv * 100 : null, delta: ok ? at('delta', 1e4) : null, gamma: ok ? at('gamma', 1e7) : null, theta: ok ? at('theta', 100) : null, vega: ok ? at('vega', 100) : null,
            oi: oi != null && oi >= 0 ? oi : null, oiChange: oi != null && oi >= 0 && s.meta.poi != null ? oi - s.meta.poi : null, over: at('os', 1e6) || 0,
        };
    }

    // ── option chain ──
    /** Strikes of a loaded expiry: [{ k, CE: sym|null, PE: sym|null }], low to high. */
    strikes(expiry) {
        if (this._strikes.has(expiry)) return this._strikes.get(expiry);
        const p = this.parts.get(expiry);
        if (!p) return [];
        const by = new Map();
        for (const s of p.metas) { if (s.kind !== 'option') continue; const r = by.get(s.k) || { k: s.k, CE: null, PE: null }; r[s.type] = s.sym; by.set(s.k, r); }
        const list = [...by.values()].sort((a, b) => a.k - b.k);
        this._strikes.set(expiry, list);
        return list;
    }

    /** What an expiry's options are priced off now: its index or future. */
    undOf(expiry) { const e = this.expiries.get(expiry); return e && e.undSym && this.sym(e.undSym) ? e.undSym : this.und; }

    /** The index in strikes() nearest the money, and whether the money lies outside the stored strikes. */
    atm(expiry, i) {
        const list = this.strikes(expiry), S = this.spot(i, this.undOf(expiry));
        if (!list.length || S == null) return { at: -1, spot: S, outside: false };
        let at = 0;
        for (let j = 1; j < list.length; j++) if (Math.abs(list[j].k - S) < Math.abs(list[at].k - S)) at = j;
        const step = list.length > 1 ? (list[list.length - 1].k - list[0].k) / (list.length - 1) : 0;
        return { at, spot: S, outside: S < list[0].k - step || S > list[list.length - 1].k + step };
    }

    /** Total open interest of the stored strikes: { ce, pe, pcr } (null while unknown). */
    oiTotals(expiry, i) {
        const m = this.minuteOf(i), key = `${expiry}|${m}`;
        if (this._oiKey === key) return this._oi;
        const p = this.parts.get(expiry);
        let ce = 0, pe = 0;
        if (p) for (const s of p.metas) { const a = p.get(s.sym).min('oi'); const x = a ? a[m] : -1; if (x > 0) { if (s.type === 'CE') ce += x; else pe += x; } }
        this._oiKey = key; this._oi = ce > 0 && pe > 0 ? { ce, pe, pcr: pe / ce } : { ce: null, pe: null, pcr: null };
        return this._oi;
    }

    /** The real sources behind a symbol so far, in plain words. */
    sourceAt(sym, i) { const s = this.sym(sym); if (!s) return null; for (const [a, b, c] of s.meta.src || []) if (i >= a && i <= b) return c; return null; }
}
