/**
 * Words for Data Manager → "Research history" (22-Dec-2026; backend logic/services/researchHistory.js,
 * GET /api/data/research-history). Pure.
 */
import { istDateTime, istTime, num } from '../viz/tokens.js';

/** The route now: through the Prime account, or the trading account and why. */
export function routeText(d) {
    const r = d && d.route;
    if (!r) return '';
    if (r.via) {
        const tok = r.token || {};
        const from = tok.origin === 'production' ? 'token borrowed from production' : "this server's own token";
        const beside = r.beside ? ` · beside production's "${r.beside}" download (both within 90% of the minute)` : '';
        return `Now through ${r.via} (Prime) — ${from}${tok.validUntil ? ` until ${istDateTime(tok.validUntil)}` : ''} · up to ${num(r.pacePerMin, 0)} a minute, ${num(r.perSec, 0)} a second${beside}`;
    }
    return `Now through this server's trading account — ${r.why || 'no Prime account to use'}`;
}

/** "default" or "yours (default N)" for one setting. */
export function settingOrigin(f, fmt = (v) => String(v)) {
    if (!f) return '';
    return f.yours ? `yours (default ${fmt(f.default)})` : 'default';
}

/** Today's use: requests, how many were served, how many fell back to the trading account. */
export function todayText(t) {
    if (!t) return 'No Prime account in use today.';
    return `Today here: ${num(t.requests || 0, 0)} request${t.requests === 1 ? '' : 's'}, ${num(t.ok || 0, 0)} served, ${num(t.fallbacks || 0, 0)} fell back to the trading account.`;
}

/** Per-minute refusals today, production's and ours, against the account's limit and Fyers' block. */
export function strikesText(t) {
    const s = t && t.strikes;
    if (!s) return '';
    return `Per-minute refusals today: production ${s.home}, here ${s.here} — this account's limit ${s.limit} a day (here: stop after ${s.ownLimit}); Fyers blocks the user for the day after ${s.fyersBlocksAfter}.`;
}

/** The last login of an account here. */
export function loginText(l) {
    if (!l) return '';
    return `Logged in here at ${istDateTime(l.at)}: ${l.ok ? 'worked' : `failed — ${l.why || 'see the server log'}`}`;
}

export const refusalTime = (x) => istTime(x.at);
