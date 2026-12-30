/**
 * Days to expiry in words, for Auto's day windows, a finalist's record by day and the per-day settings (dte_plan). The
 * server owns the rule (backend logic/multileg/expiryDays.js): a day is named by its TRADING days to expiry, weekends and
 * exchange holidays not counted.
 *   "0" the expiry day · "1" the trading day before it · "2-4" two to four days before · "5+" five or more
 */
export const EXPIRY_DAYS_MAX = 60;

/** "0", "2-4", "5+" → { from, to } (to = Infinity for "+"), else null. */
export function parseDays(k) {
    const m = /^(\d{1,2})(?:(\+)|-(\d{1,2}))?$/.exec(String(k ?? '').trim());
    if (!m) return null;
    const from = Number(m[1]);
    const to = m[2] ? Infinity : m[3] != null ? Number(m[3]) : from;
    return to >= from && from <= EXPIRY_DAYS_MAX ? { from, to } : null;
}

export function daysWords(k) {
    if (k === 'all') return 'every day';
    const r = parseDays(k);
    if (!r) return String(k);
    if (r.from === 0 && r.to === 0) return 'the expiry day';
    if (r.from === 0 && r.to === 1) return 'the expiry day and the day before';
    if (r.from === 0 && r.to === Infinity) return 'every day';
    if (r.from === 0) return `the last ${r.to + 1} days to expiry`;
    if (r.to === Infinity) return `${r.from}+ days before expiry`;
    if (r.from === r.to) return r.from === 1 ? 'the day before expiry' : `${r.from} days before expiry`;
    return `${r.from}–${r.to} days before expiry`;
}

/** Two day keys that share a day. */
export function daysOverlap(a, b) {
    const x = parseDays(a), y = parseDays(b);
    return !!x && !!y && x.from <= y.to && y.from <= x.to;
}

const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const daysTitle = (k) => upper(daysWords(k));
