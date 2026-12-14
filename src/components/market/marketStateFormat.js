/**
 * Words, tones and number formats for the market state (backend src/domain/market/marketState.js):
 * who is winning today, the option SELLERS or the BUYERS, and is the index trending or going
 * nowhere. One place, so the Dashboard card and the Backtest panel say the same thing.
 */

export const STATE_META = Object.freeze({
    trend_up: { label: 'Trending up', tone: 'good', order: 0 },
    trend_down: { label: 'Trending down', tone: 'critical', order: 1 },
    two_way: { label: 'Two-way', tone: 'info', order: 2 },
    sideways: { label: 'Sideways', tone: 'warning', order: 3 },
    early: { label: 'Too early', tone: 'muted', order: 4 },
    unmeasured: { label: 'Unmeasured', tone: 'muted', order: 5 },
    unstamped: { label: 'Not stamped', tone: 'muted', order: 6 },
});

export const ALIGNMENT_META = Object.freeze({
    with: { label: 'With the trend', tone: 'good' },
    against: { label: 'Against the trend', tone: 'critical' },
    none: { label: 'No trend at entry', tone: 'muted' },
});

export const GATE_CODE_TEXT = Object.freeze({
    ALLOW: 'allowed',
    BLOCK_AGAINST_TREND: 'against a trending market',
    BLOCK_SIDEWAYS: 'buying in a sideways market',
    EARLY: 'too early to judge (passed)',
    UNMEASURED: 'day not measurable (passed)',
    NO_VIEW: 'signal had no direction (passed)',
});

export const MODE_TEXT = Object.freeze({
    off: 'Off: measured and stamped on every trade, never blocks',
    shadow: 'Shadow: decides on every entry and records what it would block, never blocks',
    enforce: 'Enforce: blocks the entries its rules fire on',
});

const n = (v) => {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
    const x = Number(v);
    return Number.isFinite(x) ? x : null;
};

export function stateMeta(state) {
    return STATE_META[state] || STATE_META.unmeasured;
}

/** NSE:NIFTY50-INDEX → NIFTY, NSE:NIFTYBANK-INDEX → BANKNIFTY, BSE:SENSEX-INDEX → SENSEX. */
export function shortIndex(symbol) {
    const s = String(symbol || '').split(':').pop().replace(/-INDEX$/, '');
    if (s === 'NIFTY50') return 'NIFTY';
    if (s === 'NIFTYBANK') return 'BANKNIFTY';
    return s || '—';
}

/** A move in priced days, signed: +0.95× */
export function fmtMove(v) {
    const x = n(v);
    if (x === null) return '—';
    return `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(2)}×`;
}

/** A percentage with a sign; the minus is a real minus sign. */
export function fmtPct(v, { dp = 1, sign = true } = {}) {
    const x = n(v);
    if (x === null) return '—';
    const body = `${Math.abs(x).toFixed(dp)}%`;
    if (!sign) return `${x < 0 ? '−' : ''}${body}`;
    return `${x > 0 ? '+' : x < 0 ? '−' : ''}${body}`;
}

/** Efficiency 0..1 → "89% one-way" */
export function fmtOneWay(v) {
    const x = n(v);
    return x === null ? '—' : `${Math.round(x * 100)}% one-way`;
}

/** Vol points with a sign. */
export function fmtVol(v) {
    const x = n(v);
    if (x === null) return '—';
    return `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(2)} vol`;
}

/** Tone from the SELLERS' side: winning = warning (a sellers' day), losing = info (buyers are being paid). */
export function sellersTone(sellerPct) {
    const x = n(sellerPct);
    if (x === null) return 'muted';
    return x >= 0 ? 'warning' : 'info';
}

export function sellersWord(sellerPct) {
    const x = n(sellerPct);
    if (x === null) return 'sellers: no chain read';
    return x >= 0 ? `sellers up ${fmtPct(x, { sign: false })}` : `sellers down ${fmtPct(-x, { sign: false })}`;
}

/** Premium against time decay, in words. vsThetaPct < 0 = premium held up better than decay allows. */
export function premiumWord(vsThetaPct) {
    const x = n(vsThetaPct);
    if (x === null) return null;
    if (x <= -2) return 'premium gaining value (move or IV paying buyers)';
    if (x >= 2) return 'premium decaying faster than time alone';
    return 'premium decaying at about time-decay pace';
}

/** One line for a folded card: "NIFTY trending up · sellers down 18% | BANKNIFTY …" (first 3). */
export function summaryLine(indexes = [], max = 3) {
    const parts = (indexes || []).filter(Boolean).slice(0, max).map((x) => {
        const st = stateMeta(x.dayState && x.dayState.state).label.toLowerCase();
        const sp = x.seller && x.seller.ok ? ` · ${sellersWord(x.seller.sellerPct)}` : '';
        return `${shortIndex(x.symbol)} ${st}${sp}`;
    });
    return parts.join(' | ');
}

/** Rows of a summarizeByMarketState bucket map, in a stable order, with labels. */
export function bucketRows(map, meta) {
    return Object.entries(map || {})
        .map(([key, b]) => ({ _key: key, key, label: (meta[key] && meta[key].label) || key, tone: (meta[key] && meta[key].tone) || 'muted', order: meta[key] && meta[key].order != null ? meta[key].order : 99, ...b }))
        .filter((r) => r.trades > 0)
        .sort((a, b) => a.order - b.order);
}

/** The rules in words, with the numbers the run actually used. */
export function rulesText(rules) {
    if (!rules) return null;
    const blocks = [
        rules.blockAgainstTrend ? 'entries against a trending market' : null,
        rules.blockSideways ? 'buying options in a sideways market' : null,
    ].filter(Boolean);
    return `Trending = moved at least ${rules.trendMove}× the priced day with at least ${Math.round(rules.trendEfficiency * 100)}% of the range one-way; `
        + `sideways = moved less than ${rules.sidewaysMove}×; the first ${rules.minMinutes} min are not judged. `
        + (blocks.length ? `The gate's rules: block ${blocks.join(' and ')}.` : 'No block rule is switched on.');
}
