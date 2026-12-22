/**
 * Where a multi-leg run's option prices came from, in words (22-Dec-2026).
 *
 * The backend prices every leg through one reader of REAL stored prices when it has them
 * (backend src/domain/delta/markSeries.js REAL_PRICE_SOURCES), else on the model:
 *   delta-marks  Delta's own mark price of each contract
 *   mcx-real     MCX contracts' traded prices (Fyers expired data)
 *   index-real   NSE/BSE index options' traded prices (Fyers expired data, from Oct-2018; BSE from Aug-2023)
 * Before this file the page knew only Delta's marks, so an MCX run on real prices read "MODEL".
 */
export const REAL_PRICE_SOURCES = Object.freeze(['delta-marks', 'mcx-real', 'index-real']);

export const isRealPriceSource = (s) => REAL_PRICE_SOURCES.includes(String(s || ''));

/** 'real' | 'model' — what the Backtest and Auto forms send as price_source (the server's default is 'real'). */
export const PRICE_SOURCE_DEFAULT = 'real';
export const PRICE_SOURCE_OPTIONS = Object.freeze([
    { v: 'real', label: 'Real traded prices where stored' },
    { v: 'model', label: 'Model (Black-Scholes)' },
]);
export const PRICE_SOURCE_HELP = 'Real: every leg is entered, marked, stopped and closed at that option\'s own recorded price — NSE/BSE index options from Fyers\' expired-contract history (NSE from Oct-2018, BSE from Aug-2023), MCX the same, Delta its own marks. A strike or day with no stored price is refused and counted, never priced by the model. Model: Black-Scholes off the index future and the vol index (any dates; on MCX and Delta it priced sold premium 21–26% too rich).';

/** The source's name in a sentence. */
export function priceSourceName(source) {
    switch (source) {
        case 'delta-marks': return 'Delta\'s real marks';
        case 'mcx-real': return 'real MCX traded prices';
        case 'index-real': return 'real index option traded prices';
        default: return 'the model';
    }
}

/** A result box's heading for a run priced on stored real prices (null for any other chain source). */
export function realPriceHeading(source) {
    switch (source) {
        case 'delta-marks': return 'Delta\'s real option prices — every leg at the venue\'s own mark';
        case 'mcx-real': return 'Real MCX option prices — every leg at its contract\'s traded price';
        case 'index-real': return 'Real index option prices — every leg at its contract\'s traded price';
        default: return null;
    }
}

/** One symbol's line in a run's pricing summary: "NIFTY50 — real index option traded prices (7,974 contracts, settling …)". */
export function pricingText(sym, p) {
    const name = String(sym || '').replace(/^(DELTA|NSE|BSE|MCX):/, '').replace(/-INDEX$/, '');
    if (!p || !isRealPriceSource(p.source)) return `${name} — MODEL (${(p && p.reason) || 'no real prices'})`;
    const n = p.contracts != null ? `${Number(p.contracts).toLocaleString('en-IN')} contracts` : null;
    const span = p.firstSettle && p.lastSettle ? `settling ${p.firstSettle} → ${p.lastSettle}` : null;
    // zone structures read a real chain: open interest from the stored minutes (backend indexOptionMarks withOi)
    const oi = p.withOi != null ? `open interest on ${Number(p.withOi).toLocaleString('en-IN')}` : null;
    const extra = [n, span, oi].filter(Boolean).join(', ');
    return `${name} — ${priceSourceName(p.source)}${extra ? ` (${extra})` : ''}`;
}
