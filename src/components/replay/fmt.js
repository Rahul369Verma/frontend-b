/** How the replay writes numbers and times. Rupees and dates: the platform's own (viz/tokens). */
export { inr, istTime, istDayLabel, pnlTone } from '../viz/tokens';

const nf2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
export const DASH = '—';
/** 23,104.55 */
export const px = (x) => (x == null || !Number.isFinite(x) ? DASH : nf2.format(x));
export const whole = (x) => (x == null || !Number.isFinite(x) ? DASH : nf0.format(x));
/** +12.35 */
export const chg = (x) => (x == null || !Number.isFinite(x) ? DASH : `${x > 0 ? '+' : ''}${nf2.format(x)}`);
export const pctOf = (x, dp = 2) => (x == null || !Number.isFinite(x) ? DASH : `${x > 0 ? '+' : ''}${x.toFixed(dp)}%`);
/** Quantities as a trader reads them: 12.3L, 1.25Cr, 84.2K. */
export function qty(x) {
    if (x == null || !Number.isFinite(x)) return DASH;
    const a = Math.abs(x), s = x < 0 ? '-' : '';
    return a >= 1e7 ? `${s}${(a / 1e7).toFixed(2)}Cr` : a >= 1e5 ? `${s}${(a / 1e5).toFixed(2)}L` : a >= 1e4 ? `${s}${(a / 1e3).toFixed(1)}K` : `${s}${nf0.format(a)}`;
}
export const upDown = (x) => (x > 0 ? 'text-success' : x < 0 ? 'text-danger' : 'text-fg-3');
/** 90 s → '1 min', 3 h → '3 h 5 min'. */
export function ago(ms) { const m = Math.round(ms / 60e3); return ms < 60e3 ? `${Math.round(ms / 1000)} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; }
export const lotsText = (n) => `${n} lot${n === 1 ? '' : 's'}`;
/** What a shown bid and ask are (engine/market.js quote): [short words, the explanation]. */
export const quoteWords = (q) => (q.kind === 'real' ? ['recorded quote', 'Recorded from the market']
    : q.ageMs > 60e3 ? [`last trade ${ago(q.ageMs)} ago`, 'Nobody has traded it for a while: bid and ask are set around where the index has moved it since']
        : q.gap === 'recorded' ? ['recorded gap', 'The gap between bid and ask is the real one, read a moment ago, set around the last trade']
            : ['estimated gap', 'No quote was recorded around this moment: the last trade, plus and minus half the measured gap']);
