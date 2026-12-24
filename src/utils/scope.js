/**
 * WHOSE RECORDS THE PAGES SHOW (multi-user, backend docs/MULTI_USER_ARCHITECTURE.md §2.3).
 *
 * Everyone reads their own deployments, trades and results. An admin may switch to Everyone's: the
 * choice is remembered in this browser, sent on every API call (the X-Scope header, set by the axios
 * interceptor in context/AuthContext.jsx) and with every live connection (socketOptions below). The
 * server decides: a non-admin asking for everyone still gets their own.
 *
 * Switching reloads the page, so every panel and every live connection reads the new choice at once
 * rather than half the page showing one and half the other.
 */
const KEY = 'scope:view';

function read() {
    try { return localStorage.getItem(KEY) === 'all' ? 'all' : 'mine'; } catch { return 'mine'; }
}

/** 'mine' or 'all' (what this browser asked for; the server may answer with less). */
export function getScope() { return read(); }

/** Remember the choice; `reload` (default) makes every panel read it. */
export function setScope(v, { reload = true } = {}) {
    const next = v === 'all' ? 'all' : 'mine';
    try { localStorage.setItem(KEY, next); } catch { /* private mode: this tab only */ }
    if (reload && typeof window !== 'undefined' && window.location) window.location.reload();
    return next;
}

/** Headers for a fetch() call that should follow the choice (axios calls get it automatically). */
export function scopeHeaders() { return read() === 'all' ? { 'X-Scope': 'all' } : {}; }

/**
 * Options for socket.io-client: the session cookie, and the choice with each (re)connection.
 * `auth` as a function is read again on every reconnect.
 */
export function socketOptions(extra = {}) {
    return { withCredentials: true, ...extra, auth: (cb) => cb({ scope: read() }) };
}
