/**
 * The chart's indicators: each takes candles (bars.js: arrays o h l c v oi day) and returns lines of the same length,
 * NaN until it has enough candles. Textbook formulas, worked over whole arrays; a day of 5-second candles takes well
 * under a millisecond, so nothing here keeps state that could drift.
 *
 * `pane: 'price'` draws on the candles; `pane: 'own'` gets a strip below. `guide` lines are fixed levels (RSI 30 / 70).
 */
const nans = (n) => new Float64Array(n).fill(NaN);

export function sma(x, len) {
    const n = x.length, out = nans(n);
    let s = 0, bad = 0;
    for (let i = 0; i < n; i++) {
        if (x[i] === x[i]) s += x[i]; else bad++;
        if (i >= len) { if (x[i - len] === x[i - len]) s -= x[i - len]; else bad--; }
        if (i >= len - 1 && !bad) out[i] = s / len;
    }
    return out;
}

/** Exponential average, seeded with the simple average of its first `len` values; `k` its weight. */
export function ema(x, len, k = 2 / (len + 1)) {
    const n = x.length, out = nans(n);
    let p = NaN, s = 0, m = 0;
    for (let i = 0; i < n; i++) {
        if (x[i] !== x[i]) continue;
        if (p === p) p += k * (x[i] - p);
        else { s += x[i]; if (++m === len) p = s / len; }
        out[i] = p;
    }
    return out;
}

/** Wilder's average (RSI, ATR, ADX). */
export const wilder = (x, len) => ema(x, len, 1 / len);

export function wma(x, len) {
    const n = x.length, out = nans(n), w = (len * (len + 1)) / 2;
    for (let i = len - 1; i < n; i++) { let s = 0; for (let j = 0; j < len; j++) s += x[i - j] * (len - j); out[i] = s / w; }
    return out;
}

function stdev(x, len, mean) {
    const n = x.length, out = nans(n);
    for (let i = len - 1; i < n; i++) { let s = 0; for (let j = 0; j < len; j++) { const d = x[i - j] - mean[i]; s += d * d; } out[i] = Math.sqrt(s / len); }
    return out;
}

const highest = (x, len) => { const out = nans(x.length); for (let i = len - 1; i < x.length; i++) { let m = -Infinity; for (let j = 0; j < len; j++) if (x[i - j] > m) m = x[i - j]; out[i] = m; } return out; };
const lowest = (x, len) => { const out = nans(x.length); for (let i = len - 1; i < x.length; i++) { let m = Infinity; for (let j = 0; j < len; j++) if (x[i - j] < m) m = x[i - j]; out[i] = m; } return out; };
const map = (n, f) => { const out = new Float64Array(n); for (let i = 0; i < n; i++) out[i] = f(i); return out; };

export function trueRange(b) { return map(b.length, (i) => (i ? Math.max(b.h[i] - b.l[i], Math.abs(b.h[i] - b.c[i - 1]), Math.abs(b.l[i] - b.c[i - 1])) : b.h[i] - b.l[i])); }
export const atr = (b, len) => wilder(trueRange(b), len);

export function rsi(x, len) {
    const n = x.length;
    const up = nans(n), dn = nans(n);
    for (let i = 1; i < n; i++) { const d = x[i] - x[i - 1]; up[i] = d > 0 ? d : 0; dn[i] = d < 0 ? -d : 0; }
    const a = wilder(up, len), z = wilder(dn, len);
    return map(n, (i) => (a[i] !== a[i] ? NaN : z[i] === 0 ? (a[i] === 0 ? 50 : 100) : 100 - 100 / (1 + a[i] / z[i])));
}

/** Volume-weighted average price from each session's open, with bands of `k` weighted deviations. */
export function vwap(b, k = 0) {
    const n = b.length, mid = nans(n), hi = nans(n), lo = nans(n);
    let pv = 0, vv = 0, p2 = 0;
    for (let i = 0; i < n; i++) {
        if (i === 0 || b.day[i] !== b.day[i - 1]) { pv = 0; vv = 0; p2 = 0; }
        const p = (b.h[i] + b.l[i] + b.c[i]) / 3;
        pv += p * b.v[i]; vv += b.v[i]; p2 += p * p * b.v[i];
        if (vv > 0) { mid[i] = pv / vv; const s = Math.sqrt(Math.max(0, p2 / vv - mid[i] * mid[i])); hi[i] = mid[i] + k * s; lo[i] = mid[i] - k * s; }
    }
    return { mid, hi, lo };
}

export function supertrend(b, len, mult) {
    const n = b.length, A = atr(b, len), up = nans(n), dn = nans(n);
    let U = NaN, L = NaN, dir = 1;
    for (let i = 0; i < n; i++) {
        if (A[i] !== A[i]) continue;
        const m = (b.h[i] + b.l[i]) / 2, u = m + mult * A[i], l = m - mult * A[i], pc = b.c[i - 1];
        const nU = !(U === U) || u < U || pc > U ? u : U;
        const nL = !(L === L) || l > L || pc < L ? l : L;
        if (U === U) { if (dir > 0 && b.c[i] < nL) dir = -1; else if (dir < 0 && b.c[i] > nU) dir = 1; } else dir = b.c[i] >= m ? 1 : -1;
        U = nU; L = nL;
        if (dir > 0) up[i] = L; else dn[i] = U;
    }
    return { up, dn };
}

export function psar(b, step, max) {
    const n = b.length, out = nans(n);
    if (n < 2) return out;
    let up = b.c[1] >= b.c[0], ep = up ? b.h[0] : b.l[0], af = step, s = up ? b.l[0] : b.h[0];
    for (let i = 1; i < n; i++) {
        s += af * (ep - s);
        if (up) s = Math.min(s, b.l[i - 1], i > 1 ? b.l[i - 2] : b.l[i - 1]); else s = Math.max(s, b.h[i - 1], i > 1 ? b.h[i - 2] : b.h[i - 1]);
        if (up ? b.l[i] < s : b.h[i] > s) { up = !up; s = ep; ep = up ? b.h[i] : b.l[i]; af = step; }
        else if (up ? b.h[i] > ep : b.l[i] < ep) { ep = up ? b.h[i] : b.l[i]; af = Math.min(max, af + step); }
        out[i] = s;
    }
    return out;
}

export function adx(b, len) {
    const n = b.length, p = nans(n), m = nans(n);
    for (let i = 1; i < n; i++) { const u = b.h[i] - b.h[i - 1], d = b.l[i - 1] - b.l[i]; p[i] = u > d && u > 0 ? u : 0; m[i] = d > u && d > 0 ? d : 0; }
    const T = trueRange(b); T[0] = NaN;
    const tr = wilder(T, len), P = wilder(p, len), M = wilder(m, len);
    const plus = map(n, (i) => (100 * P[i]) / tr[i]), minus = map(n, (i) => (100 * M[i]) / tr[i]);
    const dx = map(n, (i) => (plus[i] + minus[i] > 0 ? (100 * Math.abs(plus[i] - minus[i])) / (plus[i] + minus[i]) : plus[i] === plus[i] ? 0 : NaN));
    return { adx: wilder(dx, len), plus, minus };
}

/** High, low and close of the session before, on every candle of a session (the first loaded session has none). */
function before(b) {
    const n = b.length, H = nans(n), L = nans(n), C = nans(n);
    let h = NaN, l = NaN, c = NaN, ph = NaN, pl = NaN, pc = NaN;
    for (let i = 0; i < n; i++) {
        if (i === 0 || b.day[i] !== b.day[i - 1]) { ph = h; pl = l; pc = c; h = b.h[i]; l = b.l[i]; }
        if (b.h[i] > h) h = b.h[i];
        if (b.l[i] < l) l = b.l[i];
        c = b.c[i];
        H[i] = ph; L[i] = pl; C[i] = pc;
    }
    return { H, L, C };
}

/** The first `min` minutes' high and low of each session, drawn once they are over. */
function openingRange(b, min) {
    const n = b.length, hi = nans(n), lo = nans(n);
    let H = 0, L = 0, t0 = 0, done = false;
    for (let i = 0; i < n; i++) {
        if (i === 0 || b.day[i] !== b.day[i - 1]) { H = -Infinity; L = Infinity; t0 = b.t[i]; done = false; }
        if (b.t[i] - t0 < min * 60) { H = Math.max(H, b.h[i]); L = Math.min(L, b.l[i]); } else done = true;
        if (done) { hi[i] = H; lo[i] = L; }
    }
    return { hi, lo };
}

const len = (def, min = 1, max = 500) => ({ key: 'len', name: 'Length', def, min, max, step: 1 });
const L = (key, name, values, extra = {}) => ({ key, name, values, ...extra });

/** The catalogue. `calc(bars, params)` → lines. `tone` picks a colour of the theme when the user has not chosen one. */
export const INDICATORS = Object.freeze({
    ema: { name: 'Moving average, exponential (EMA)', short: 'EMA', pane: 'price', many: true, params: [len(20)], calc: (b, p) => [L('ema', 'EMA', ema(b.c, p.len))] },
    sma: { name: 'Moving average, simple (SMA)', short: 'SMA', pane: 'price', many: true, params: [len(50)], calc: (b, p) => [L('sma', 'SMA', sma(b.c, p.len))] },
    wma: { name: 'Moving average, weighted (WMA)', short: 'WMA', pane: 'price', many: true, params: [len(20)], calc: (b, p) => [L('wma', 'WMA', wma(b.c, p.len))] },
    vwap: { name: 'VWAP (from the day\'s open)', short: 'VWAP', pane: 'price', volume: true, params: [{ key: 'k', name: 'Bands (deviations, 0 = none)', def: 0, min: 0, max: 5, step: 0.5 }], calc: (b, p) => { const v = vwap(b, p.k); return [L('vwap', 'VWAP', v.mid), ...(p.k > 0 ? [L('hi', 'Upper', v.hi, { soft: true }), L('lo', 'Lower', v.lo, { soft: true })] : [])]; } },
    bb: { name: 'Bollinger Bands', short: 'BB', pane: 'price', params: [len(20, 2), { key: 'k', name: 'Deviations', def: 2, min: 0.1, max: 10, step: 0.1 }], calc: (b, p) => { const m = sma(b.c, p.len), s = stdev(b.c, p.len, m), n = b.length; return [L('mid', 'Middle', m, { soft: true }), L('hi', 'Upper', map(n, (i) => m[i] + p.k * s[i])), L('lo', 'Lower', map(n, (i) => m[i] - p.k * s[i]))]; } },
    supertrend: { name: 'Supertrend', short: 'ST', pane: 'price', params: [len(10), { key: 'k', name: 'Factor', def: 3, min: 0.5, max: 20, step: 0.1 }], calc: (b, p) => { const s = supertrend(b, p.len, p.k); return [L('up', 'Up', s.up, { tone: 'up', gaps: true }), L('dn', 'Down', s.dn, { tone: 'down', gaps: true })]; } },
    psar: { name: 'Parabolic SAR', short: 'SAR', pane: 'price', params: [{ key: 'step', name: 'Step', def: 0.02, min: 0.001, max: 0.5, step: 0.005 }, { key: 'max', name: 'Maximum', def: 0.2, min: 0.01, max: 1, step: 0.01 }], calc: (b, p) => [L('sar', 'SAR', psar(b, p.step, p.max), { dots: true })] },
    keltner: { name: 'Keltner Channel', short: 'KC', pane: 'price', params: [len(20), { key: 'k', name: 'ATRs', def: 2, min: 0.1, max: 10, step: 0.1 }], calc: (b, p) => { const m = ema(b.c, p.len), a = atr(b, p.len), n = b.length; return [L('mid', 'Middle', m, { soft: true }), L('hi', 'Upper', map(n, (i) => m[i] + p.k * a[i])), L('lo', 'Lower', map(n, (i) => m[i] - p.k * a[i]))]; } },
    donchian: { name: 'Donchian Channel', short: 'DC', pane: 'price', params: [len(20)], calc: (b, p) => { const h = highest(b.h, p.len), l = lowest(b.l, p.len); return [L('hi', 'Upper', h), L('lo', 'Lower', l), L('mid', 'Middle', map(b.length, (i) => (h[i] + l[i]) / 2), { soft: true })]; } },
    ichimoku: { name: 'Ichimoku (conversion and base)', short: 'ICH', pane: 'price', params: [{ key: 'a', name: 'Conversion', def: 9, min: 1, max: 200, step: 1 }, { key: 'b', name: 'Base', def: 26, min: 1, max: 400, step: 1 }], calc: (b, p) => { const mid = (k) => { const h = highest(b.h, k), l = lowest(b.l, k); return map(b.length, (i) => (h[i] + l[i]) / 2); }; return [L('a', 'Conversion', mid(p.a)), L('b', 'Base', mid(p.b))]; } },
    pivots: { name: 'Pivot points (from yesterday)', short: 'Pivots', pane: 'price', params: [], calc: (b) => { const { H, L: Lo, C } = before(b), n = b.length, P = map(n, (i) => (H[i] + Lo[i] + C[i]) / 3); return [L('p', 'P', P), L('r1', 'R1', map(n, (i) => 2 * P[i] - Lo[i]), { tone: 'down', soft: true }), L('s1', 'S1', map(n, (i) => 2 * P[i] - H[i]), { tone: 'up', soft: true }), L('r2', 'R2', map(n, (i) => P[i] + H[i] - Lo[i]), { tone: 'down', soft: true }), L('s2', 'S2', map(n, (i) => P[i] - H[i] + Lo[i]), { tone: 'up', soft: true })]; } },
    cpr: { name: 'Central pivot range (CPR)', short: 'CPR', pane: 'price', params: [], calc: (b) => { const { H, L: Lo, C } = before(b), n = b.length, P = map(n, (i) => (H[i] + Lo[i] + C[i]) / 3), B = map(n, (i) => (H[i] + Lo[i]) / 2); return [L('p', 'Pivot', P), L('bc', 'BC', B, { soft: true }), L('tc', 'TC', map(n, (i) => 2 * P[i] - B[i]), { soft: true })]; } },
    prev: { name: 'Yesterday\'s high, low and close', short: 'Prev', pane: 'price', params: [], calc: (b) => { const { H, L: Lo, C } = before(b); return [L('h', 'High', H, { soft: true }), L('l', 'Low', Lo, { soft: true }), L('c', 'Close', C)]; } },
    orb: { name: 'Opening range', short: 'OR', pane: 'price', params: [{ key: 'min', name: 'Minutes', def: 15, min: 1, max: 240, step: 1 }], calc: (b, p) => { const r = openingRange(b, p.min); return [L('hi', 'High', r.hi, { gaps: true }), L('lo', 'Low', r.lo, { gaps: true })]; } },
    rsi: { name: 'Relative strength index (RSI)', short: 'RSI', pane: 'own', guides: [30, 70], params: [len(14, 2)], calc: (b, p) => [L('rsi', 'RSI', rsi(b.c, p.len))] },
    macd: { name: 'MACD', short: 'MACD', pane: 'own', guides: [0], params: [{ key: 'a', name: 'Fast', def: 12, min: 1, max: 200, step: 1 }, { key: 'b', name: 'Slow', def: 26, min: 2, max: 400, step: 1 }, { key: 's', name: 'Signal', def: 9, min: 1, max: 100, step: 1 }], calc: (b, p) => { const f = ema(b.c, p.a), s = ema(b.c, p.b), n = b.length, m = map(n, (i) => f[i] - s[i]), g = ema(m, p.s); return [L('hist', 'Histogram', map(n, (i) => m[i] - g[i]), { bars: true }), L('macd', 'MACD', m), L('sig', 'Signal', g)]; } },
    stoch: { name: 'Stochastic', short: 'Stoch', pane: 'own', guides: [20, 80], params: [{ key: 'k', name: '%K length', def: 14, min: 1, max: 200, step: 1 }, { key: 's', name: '%K smoothing', def: 3, min: 1, max: 50, step: 1 }, { key: 'd', name: '%D', def: 3, min: 1, max: 50, step: 1 }], calc: (b, p) => { const h = highest(b.h, p.k), l = lowest(b.l, p.k), k = sma(map(b.length, (i) => (h[i] > l[i] ? (100 * (b.c[i] - l[i])) / (h[i] - l[i]) : h[i] === h[i] ? 50 : NaN)), p.s); return [L('k', '%K', k), L('d', '%D', sma(k, p.d))]; } },
    atr: { name: 'Average true range (ATR)', short: 'ATR', pane: 'own', params: [len(14)], calc: (b, p) => [L('atr', 'ATR', atr(b, p.len))] },
    adx: { name: 'ADX and DI', short: 'ADX', pane: 'own', guides: [25], params: [len(14, 2)], calc: (b, p) => { const a = adx(b, p.len); return [L('adx', 'ADX', a.adx), L('plus', '+DI', a.plus, { tone: 'up', soft: true }), L('minus', '−DI', a.minus, { tone: 'down', soft: true })]; } },
    cci: { name: 'Commodity channel index (CCI)', short: 'CCI', pane: 'own', guides: [-100, 100], params: [len(20, 2)], calc: (b, p) => { const n = b.length, tp = map(n, (i) => (b.h[i] + b.l[i] + b.c[i]) / 3), m = sma(tp, p.len), out = nans(n); for (let i = p.len - 1; i < n; i++) { let d = 0; for (let j = 0; j < p.len; j++) d += Math.abs(tp[i - j] - m[i]); out[i] = d > 0 ? (tp[i] - m[i]) / ((0.015 * d) / p.len) : 0; } return [L('cci', 'CCI', out)]; } },
    mfi: { name: 'Money flow index (MFI)', short: 'MFI', pane: 'own', volume: true, guides: [20, 80], params: [len(14, 2)], calc: (b, p) => { const n = b.length, tp = map(n, (i) => (b.h[i] + b.l[i] + b.c[i]) / 3), out = nans(n); for (let i = p.len; i < n; i++) { let u = 0, d = 0; for (let j = i - p.len + 1; j <= i; j++) { const f = tp[j] * b.v[j]; if (tp[j] > tp[j - 1]) u += f; else if (tp[j] < tp[j - 1]) d += f; } out[i] = u + d > 0 ? (100 * u) / (u + d) : 50; } return [L('mfi', 'MFI', out)]; } },
    willr: { name: 'Williams %R', short: '%R', pane: 'own', guides: [-80, -20], params: [len(14)], calc: (b, p) => { const h = highest(b.h, p.len), l = lowest(b.l, p.len); return [L('r', '%R', map(b.length, (i) => (h[i] > l[i] ? (-100 * (h[i] - b.c[i])) / (h[i] - l[i]) : h[i] === h[i] ? -50 : NaN)))]; } },
    roc: { name: 'Rate of change', short: 'ROC', pane: 'own', guides: [0], params: [len(12)], calc: (b, p) => [L('roc', 'ROC %', map(b.length, (i) => (i >= p.len && b.c[i - p.len] > 0 ? (100 * (b.c[i] - b.c[i - p.len])) / b.c[i - p.len] : NaN)))] },
    obv: { name: 'On-balance volume (OBV)', short: 'OBV', pane: 'own', volume: true, params: [], calc: (b) => { const out = new Float64Array(b.length); for (let i = 1; i < b.length; i++) out[i] = out[i - 1] + (b.c[i] > b.c[i - 1] ? b.v[i] : b.c[i] < b.c[i - 1] ? -b.v[i] : 0); return [L('obv', 'OBV', out)]; } },
    oi: { name: 'Open interest', short: 'OI', pane: 'own', oi: true, params: [], calc: (b) => [L('oi', 'OI', map(b.length, (i) => (b.oi[i] > 0 ? b.oi[i] : NaN)))] },
});

/** A saved indicator's settings, with what is missing or out of range put back to the default. */
export function paramsOf(type, saved) {
    const d = INDICATORS[type];
    return d ? Object.fromEntries(d.params.map((p) => { const v = saved ? saved[p.key] : undefined; return [p.key, typeof v === 'number' && v >= p.min && v <= p.max ? v : p.def]; })) : {};
}

/** 'EMA 20', 'BB 20 2', 'VWAP'. */
export const labelOf = (type, params) => { const d = INDICATORS[type]; return d ? [d.short, ...d.params.map((p) => params[p.key]).filter((v, i) => !(type === 'vwap' && v === 0) && v !== undefined && i < 3)].join(' ') : type; };
