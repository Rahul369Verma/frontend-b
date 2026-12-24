/**
 * Words for "enter only near expiry" (max_dte_entry, 24-Dec-2026, user: "please make that setting"). The server owns
 * the rule and its range (backend logic/multileg/entryRules.js maxDteRefusal / maxDteEntryError, asked by live, the
 * kernel, the replays and the Calendar tab); these only say what a value means and whether it is the default.
 *
 *   max_dte_entry   enter only when the contract it trades expires within this many TRADING days
 *                   (0 = only on the expiry day, 1 = the expiry day and the day before; weekends and exchange
 *                   holidays do not count). Empty = every day, the default.
 */
export const MAX_DTE_ENTRY_MAX = 30;

const isSet = (v) => v !== undefined && v !== null && v !== '';

/** The window the engine runs with: { days: number|null (null = every day), own, valid }. */
export function nearExpiry(P = {}) {
    const v = P ? P.max_dte_entry : undefined;
    if (!isSet(v)) return { days: null, own: false, valid: true };
    const n = Number(v);
    const valid = Number.isInteger(n) && n >= 0 && n <= MAX_DTE_ENTRY_MAX;
    return { days: valid ? n : null, own: true, valid };
}

/** "every day (default)" · "expiry day only (yours)" · "expiry day + 1 trading day before (yours)" */
export function nearExpiryNow(P = {}) {
    const { days, own, valid } = nearExpiry(P);
    if (!valid) return `"${P.max_dte_entry}" is not a whole number of trading days 0–${MAX_DTE_ENTRY_MAX}: the server refuses it`;
    if (days == null) return 'every day (default)';
    if (days === 0) return `expiry day only (${own ? 'yours' : 'default'})`;
    return `expiry day + ${days} trading day${days === 1 ? '' : 's'} before (${own ? 'yours' : 'default'})`;
}

/** For a deployment card: null when it trades every day. */
export function nearExpiryText(P = {}) {
    const { days, valid } = nearExpiry(P);
    if (!valid) return `max_dte_entry "${P.max_dte_entry}" is invalid: no entry until it is fixed`;
    if (days == null) return null;
    return days === 0 ? 'only on the expiry day' : `only within ${days} trading day${days === 1 ? '' : 's'} of expiry`;
}
