/**
 * Where a moment lies on a chart's candles. Drawings are kept as { t (UTC seconds), p (price) }, never as pixels, so a
 * line stays on its candles through zoom, scroll and every time frame: 10:07 on a 5-minute chart is 2/5 into 10:05.
 * Between sessions there is no time on the axis; before the first and after the last candle it goes on at one candle's length.
 */
export const IST = 19800;          // the library prints UTC: every time handed to it is moved to India once, there

/** Index of the last candle that starts at or before `t` (−1 before the first). */
export function candleAt(ts, t) {
    let lo = 0, hi = ts.length;
    while (lo < hi) { const k = (lo + hi) >> 1; if (ts[k] <= t) lo = k + 1; else hi = k; }
    return lo - 1;
}

/** `t` → place on the candles, with a fraction. */
export function indexOf(feed, t) {
    const { t: ts, sec } = feed, n = ts.length;
    if (!n) return 0;
    const e = candleAt(ts, t);
    if (e < 0) return (t - ts[0]) / sec;
    const f = (t - ts[e]) / sec;
    return e === n - 1 ? e + f : e + Math.min(0.999, f);
}

/** The other way round: a place on the candles → `t`. */
export function timeAt(feed, idx) {
    const { t: ts, sec } = feed, n = ts.length;
    if (!n) return 0;
    if (idx < 0) return ts[0] + idx * sec;
    const e = Math.min(n - 1, Math.floor(idx));
    return ts[e] + (idx - e) * sec;
}
