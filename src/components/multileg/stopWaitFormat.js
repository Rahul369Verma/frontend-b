/**
 * Words for two deployment settings (21-Dec-2026, user: "everything dynamic and visible on frontend and
 * editable from frontend"). The server owns both rules and their ranges; these only say what a value means
 * and whether it is the default or the deployment's own.
 *
 *   book_stop_hold_s   how long a stop only the bid shows (no trade past it) must stand before it fires
 *                      — backend logic/multileg/exitRules.js bookStopHoldMs (default 60 s, 0–600)
 *   margin_buffer_pct  spare kept on top of the margin a LIVE entry needs
 *                      — backend logic/multileg/fundsGate.js marginBufferPct (default 0%, 0–50)
 */
export const BOOK_STOP_HOLD_DEFAULT_S = 60;
export const BOOK_STOP_HOLD_MAX_S = 600;
export const MARGIN_BUFFER_DEFAULT_PCT = 0;
export const MARGIN_BUFFER_MAX_PCT = 50;

const isSet = (v) => v !== undefined && v !== null && v !== '';

/** The wait the engine runs with: the deployment's own, else the default. */
export function stopWait(P = {}) {
    const own = isSet(P?.book_stop_hold_s) && Number.isFinite(Number(P.book_stop_hold_s));
    return { seconds: own ? Number(P.book_stop_hold_s) : BOOK_STOP_HOLD_DEFAULT_S, own };
}

/** "bid-only stop waits 60 s (default)" · "bid-only stop fires at once (yours)" */
export function stopWaitText(P = {}) {
    const { seconds, own } = stopWait(P);
    const what = seconds === 0 ? 'bid-only stop fires at once' : `bid-only stop waits ${seconds} s`;
    return `${what} (${own ? 'yours' : 'default'})`;
}

/** The spare a LIVE entry keeps on top of its margin: the deployment's own, else the default. */
export function marginSpare(P = {}) {
    const own = isSet(P?.margin_buffer_pct) && Number.isFinite(Number(P.margin_buffer_pct));
    return { pct: own ? Number(P.margin_buffer_pct) : MARGIN_BUFFER_DEFAULT_PCT, own };
}

/** What the LIVE funds check saw before the first order, as the server wrote it, with its time. */
export function fundsCheckText(fc) {
    if (!fc || !fc.line) return null;
    const t = fc.at ? new Date(fc.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) : null;
    const verdict = fc.verdict === 'refused' ? 'refused' : fc.verdict === 'sized' ? 'fitted fewer lots' : 'fitted';
    return `funds check${t ? ` ${t}` : ''} ${verdict}: ${fc.line}`;
}
