/**
 * Candles of any time frame for one symbol, growing with the replay clock (backend/docs/REPLAY_TRADING.md).
 *
 * Built from the day's slots seen so far plus the earlier sessions' minutes (GET /history). Candles are counted from
 * the session's opening bell, as Indian charts do: an hour candle starts at 09:15, not 09:00.
 * The candle being formed is real: it holds only what has traded by the clock.
 * Where only one price a minute was recorded (the source 'chain'), a candle opens at the price before it: else every
 * minute would be a dash without a body, and the way from one price to the next would not be seen.
 */
export const TIMEFRAMES = Object.freeze([
    { id: '5s', sec: 5, label: '5s' }, { id: '15s', sec: 15, label: '15s' }, { id: '30s', sec: 30, label: '30s' },
    { id: '1m', sec: 60, label: '1m' }, { id: '2m', sec: 120, label: '2m' }, { id: '3m', sec: 180, label: '3m' }, { id: '5m', sec: 300, label: '5m' },
    { id: '10m', sec: 600, label: '10m' }, { id: '15m', sec: 900, label: '15m' }, { id: '30m', sec: 1800, label: '30m' },
    { id: '1h', sec: 3600, label: '1h' }, { id: '2h', sec: 7200, label: '2h' }, { id: '1D', sec: 86400, label: '1D' },
]);
export const timeframe = (id) => TIMEFRAMES.find((t) => t.id === id) || TIMEFRAMES[3];
/** One second candles exist only where the day replays second by second. */
export const timeframesFor = (stepMs) => (stepMs < 5000 ? [{ id: '1s', sec: 1, label: '1s' }, ...TIMEFRAMES] : TIMEFRAMES);

const DAY_SEC = 86400;

/** Earlier sessions worth asking for at a time frame: enough candles for a 200-period average to mean something. */
export const sessionsFor = (sec, base) => (sec < 60 ? 0 : sec >= 3600 ? 30 : sec >= 900 ? Math.max(base, 15) : base);

/**
 * Sessions inside a chart's past that are not in it: { missing, pending } (ISO days). Days before the first stored one are
 * no gap: a chart that starts later shows that itself, and a contract need not have existed yet.
 */
export function gapsOf(H, sec) {
    if (!H || sec < 60 || (sec >= DAY_SEC && H.daily && H.daily.length)) return { missing: [], pending: [] };
    const first = H.days && H.days.length ? H.days[0].day : null;
    return { missing: first ? (H.missing || []).filter((d) => d > first) : [], pending: H.pending || [] };
}

export class BarFeed {
    /** @param {object} a  { market, sym, sec, history: GET /history's reply or null } */
    constructor({ market, sym, sec, history = null }) {
        Object.assign(this, { market, sym, sec });
        this.t = []; this.o = []; this.h = []; this.l = []; this.c = []; this.v = []; this.oi = [];
        this.day = [];                    // the session each candle belongs to, for session-anchored indicators
        this.i = -1;                      // the last slot folded in
        this.src = market.sym(sym);
        this.isIndex = this.src ? this.src.meta.kind !== 'option' && this.src.meta.kind !== 'future' : false;
        // an index has no volume of its own in older days: its future's stands in, and the page says so
        const vf = this.src && this.src.meta.volFrom ? market.sym(this.src.meta.volFrom) : null;
        this.vol = vf ? vf.v : this.src ? this.src.v : null;
        this.volFrom = this.src ? this.src.meta.volFrom || null : null;
        this.once = ((this.src && this.src.meta.src) || []).filter((x) => x[2] === 'chain');
        this._past(history);
        this.past = this.t.length;        // candles before the replayed day
    }

    get length() { return this.t.length; }

    _push(t, o, h, l, c, v, oi, day) { this.t.push(t); this.o.push(o); this.h.push(h); this.l.push(l); this.c.push(c); this.v.push(v); this.oi.push(oi); this.day.push(day); }

    _past(H) {
        if (!H || this.sec < 60) return;
        if (this.sec >= DAY_SEC && H.daily && H.daily.length) {
            for (const [d, o, h, l, c] of H.daily) this._push(Date.parse(`${d}T09:15:00+05:30`) / 1000, o || c, h, l, c, 0, 0, d);
            return;
        }
        for (const D of H.days) {
            // volumes of another source than today's are left out, not mixed
            const volOk = (D.volFrom || null) === null ? !this.volFrom : !!this.volFrom;
            let k = -1;
            for (let j = 0; j < D.m.length; j++) {
                const b = this.sec >= DAY_SEC ? 0 : Math.floor((D.m[j] * 60) / this.sec);
                const v = volOk ? D.v[j] : 0, oi = D.oi ? D.oi[j] : 0, e = this.t.length - 1;
                if (b !== k) { this._push(D.t0 / 1000 + b * this.sec, D.o[j] / 100, D.h[j] / 100, D.l[j] / 100, D.c[j] / 100, v, oi, D.day); k = b; }
                else { if (D.h[j] / 100 > this.h[e]) this.h[e] = D.h[j] / 100; if (D.l[j] / 100 < this.l[e]) this.l[e] = D.l[j] / 100; this.c[e] = D.c[j] / 100; this.v[e] += v; if (oi) this.oi[e] = oi; }
            }
        }
    }

    /**
     * Fold the slots up to `i` in. → { from, reset }: candles from index `from` on changed; `reset` = everything did
     * (the clock went back). A stretch without a trade makes no candle, as on any live chart (an index always moves).
     */
    advance(i) {
        const { market: M, src: s } = this;
        const to = Math.min(i, M.n - 1);
        let reset = false;
        if (to < this.i) {
            for (const a of ['t', 'o', 'h', 'l', 'c', 'v', 'oi', 'day']) this[a].length = this.past;
            this.i = -1; reset = true;
        }
        const before = this.t.length;
        let from = before;
        if (!s || to <= this.i) return { from, reset };
        const { o, h, l, c } = s, v = this.vol, per = this.sec * 1000 / M.stepMs, oiA = s.min('oi');
        const t0 = M.t0 / 1000, daily = this.sec >= DAY_SEC;
        for (let k = this.i + 1; k <= to; k++) {
            if (!(c[k] > 0)) continue;
            const traded = this.isIndex || v[k] > 0 || k === s.meta.first || c[k] !== (k ? c[k - 1] : 0) || o[k] !== c[k];
            if (!traded) continue;
            const T = daily ? t0 : t0 + Math.floor(k / per) * this.sec;
            const e = this.t.length - 1;
            const oi = oiA ? Math.max(0, oiA[M.minuteOf(k)]) : 0;
            if (e >= this.past && this.t[e] === T) {
                if (h[k] / 100 > this.h[e]) this.h[e] = h[k] / 100;
                if (l[k] / 100 < this.l[e]) this.l[e] = l[k] / 100;
                this.c[e] = c[k] / 100; this.v[e] += v[k]; if (oi) this.oi[e] = oi;
                if (e < from) from = e;
            } else {
                const was = e >= this.past && this.once.some(([a, b]) => k >= a && k <= b) ? this.c[e] : null;
                if (was == null) this._push(T, o[k] / 100, h[k] / 100, l[k] / 100, c[k] / 100, v[k], oi, M.day);
                else this._push(T, was, Math.max(was, h[k] / 100), Math.min(was, l[k] / 100), c[k] / 100, v[k], oi, M.day);
            }
        }
        this.i = to;
        return { from: reset ? 0 : from, reset };
    }
}

/** Heikin-Ashi candles of a feed (each from its own candle and the Heikin-Ashi one before). */
export function heikinAshi(b) {
    const n = b.length, o = new Float64Array(n), h = new Float64Array(n), l = new Float64Array(n), c = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        c[i] = (b.o[i] + b.h[i] + b.l[i] + b.c[i]) / 4;
        o[i] = i ? (o[i - 1] + c[i - 1]) / 2 : (b.o[i] + b.c[i]) / 2;
        h[i] = Math.max(b.h[i], o[i], c[i]);
        l[i] = Math.min(b.l[i], o[i], c[i]);
    }
    return { o, h, l, c };
}
