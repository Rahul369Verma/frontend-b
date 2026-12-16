'use strict';
/**
 * slownessReporter — the browser's half of "a notification for every slowness"
 * (user, 17-Oct-2026). The server cannot see a page freeze or how long an answer
 * took to arrive over the network, so every open page reports:
 *
 *   longtask  the page's main thread was blocked ≥ 500 ms (a frozen screen) — and,
 *             where the browser has the Long Animation Frames API (Chrome 123+), WHAT
 *             blocked it: the script time and its biggest script (bundle chunk, function,
 *             what started it), plus the style/layout time. A bare "froze 506 ms" on
 *             21-Oct-2026 could not say whether it was a render, a chart or a layout.
 *             A frame that spans a moment the page was HIDDEN (background tab, closed
 *             lid) is not reported: the browser simply did not paint an unseen page.
 *   api       an API answer took ≥ 5 s end to end (network + server), axios or fetch —
 *             with the server's OWN time for it (its Server-Timing header, app;dur=N), so a
 *             slow page can be told apart: a slow server, or a fast answer that sat in the
 *             network / the browser's connection queue (23-Oct-2026: /multi-leg waited 6–60 s
 *             with no slow request on the server).
 *
 * Batched and sent every 30 s to POST /api/telemetry/slow, where the server's
 * slowness watch turns them into notifications (bell + Telegram), one per
 * page + cause. Never throws, never retries, never reports its own request.
 */
const LONGTASK_MS = 500;
const API_MS = 5000;
const FLUSH_MS = 30_000;
const MAX_QUEUE = 50;

/** /strategy/NSE:NIFTY → /strategy/:id — one key per PAGE, not per URL. */
export function routeKey(pathname) {
    const segs = String(pathname || '/').split('?')[0].split('/').filter(Boolean);
    if (!segs.length) return '/';
    return `/${segs[0]}${segs.length > 1 ? '/:id' : ''}`;
}

/** The API path without query or ids: /api/multileg/deployments/abc123/max-loss → /api/multileg/deployments/:id/max-loss */
export function apiKey(url) {
    try {
        const u = new URL(url, 'http://x');
        return u.pathname.split('/').map((s) => (/^[0-9a-f]{12,}$|^\d{3,}$/i.test(s) ? ':id' : s)).join('/').slice(0, 80);
    } catch { return String(url).split('?')[0].slice(0, 80); }
}

/** "https://host/assets/MultiLeg-Ab12Cd34.js?v=1" → "MultiLeg" (the Vite chunk = the source file). */
export function chunkName(url) {
    const file = String(url || '').split(/[?#]/)[0].split('/').pop() || '';
    if (!file) return null;
    return file.replace(/\.(m?js|jsx|tsx?)$/i, '').replace(/[-.][A-Za-z0-9_]{6,}$/, '') || file;
}

/**
 * One long animation frame → what blocked it, in under ~150 characters:
 * "script 420 ms (MultiLeg.Xe via BUTTON.onclick 380 ms) · layout 60 ms (forced 40 ms)".
 * Pure: takes a PerformanceLongAnimationFrameTiming-shaped object.
 */
export function describeFrame(e) {
    const scripts = Array.isArray(e && e.scripts) ? e.scripts : [];
    const scriptMs = Math.round(scripts.reduce((a, x) => a + (Number(x.duration) || 0), 0));
    const forced = Math.round(scripts.reduce((a, x) => a + (Number(x.forcedStyleAndLayoutDuration) || 0), 0));
    const end = (Number(e && e.startTime) || 0) + (Number(e && e.duration) || 0);
    const layoutMs = Number(e && e.styleAndLayoutStart) > 0 ? Math.max(0, Math.round(end - e.styleAndLayoutStart)) : null;
    const top = scripts.slice().sort((a, b) => (Number(b.duration) || 0) - (Number(a.duration) || 0))[0];
    const parts = [];
    if (top) {
        const where = [chunkName(top.sourceURL), top.sourceFunctionName].filter(Boolean).join('.') || 'unknown script';
        const via = top.invoker ? ` via ${String(top.invoker).slice(0, 40)}` : '';
        parts.push(`script ${scriptMs} ms (${where}${via} ${Math.round(Number(top.duration) || 0)} ms)`);
    } else {
        parts.push('no script attributed (rendering/browser work)');
    }
    if (layoutMs != null) parts.push(`layout ${layoutMs} ms${forced ? ` (forced ${forced} ms)` : ''}`);
    return parts.join(' · ');
}

/** The server's own time from a Server-Timing value ("app;dur=123.4") → 123, or null. */
export function serverMsFrom(value) {
    const m = /(?:^|,)\s*app\s*;[^,]*?\bdur=([\d.]+)/.exec(String(value || ''));
    const n = m ? Number(m[1]) : NaN;
    return Number.isFinite(n) ? Math.round(n) : null;
}

/** The Server-Timing header from an axios or fetch response (either kind of headers object). */
function serverTimingOf(headers) {
    if (!headers) return null;
    try {
        return serverMsFrom(typeof headers.get === 'function' ? headers.get('server-timing') : headers['server-timing']);
    } catch { return null; }
}

/**
 * Was the page hidden at any moment of [start, end]? A frame that spans a hidden
 * stretch (a background tab, a closed lid) is the browser not painting an unseen
 * page, not the app freezing: 16-Dec-2026 a "125 s frozen screen" carried 54 ms of
 * script. `spans` are closed [from, to] stretches; `hiddenAt` an open one, or null.
 * Pure: all times on the performance.now() clock.
 */
export function overlapsHidden(start, end, spans, hiddenAt) {
    const s = Number(start) || 0;
    const e = Math.max(s, Number(end) || 0);
    if (hiddenAt != null && e >= hiddenAt) return true;
    return (spans || []).some(([a, b]) => s <= b && e >= a);
}

export function installSlownessReporter({ axios, apiUrl, fetchImpl = null, getPath = () => window.location.pathname, now = () => performance.now(), PerfObserver = typeof PerformanceObserver !== 'undefined' ? PerformanceObserver : null, every = FLUSH_MS, doc = typeof document !== 'undefined' ? document : null } = {}) {
    const queue = [];
    const push = (s) => { if (queue.length < MAX_QUEUE) queue.push(s); };
    const isOwn = (url) => /\/telemetry\/slow/.test(String(url || ''));

    // 0. when the page was hidden — frames across those stretches are not freezes
    const hiddenSpans = [];
    let hiddenAt = doc && doc.visibilityState === 'hidden' ? 0 : null;   // hidden since load
    const onVisibility = () => {
        if (doc.visibilityState === 'hidden') { if (hiddenAt == null) hiddenAt = now(); return; }
        if (hiddenAt == null) return;
        hiddenSpans.push([hiddenAt, now()]);
        if (hiddenSpans.length > 20) hiddenSpans.shift();
        hiddenAt = null;
    };
    try { if (doc && doc.addEventListener) doc.addEventListener('visibilitychange', onVisibility); } catch { /* no document */ }

    // 1. frozen screens — attributed when the browser can say what blocked them
    try {
        const loaf = !!(PerfObserver && Array.isArray(PerfObserver.supportedEntryTypes) && PerfObserver.supportedEntryTypes.includes('long-animation-frame'));
        if (PerfObserver) {
            new PerfObserver((list) => {
                for (const e of list.getEntries()) {
                    if (e.duration < LONGTASK_MS) continue;
                    if (overlapsHidden(e.startTime, (Number(e.startTime) || 0) + e.duration, hiddenSpans, hiddenAt)) continue;
                    push({ type: 'longtask', route: routeKey(getPath()), ms: Math.round(e.duration), ...(loaf ? { what: describeFrame(e) } : {}) });
                }
            }).observe({ type: loaf ? 'long-animation-frame' : 'longtask', buffered: true });
        }
    } catch { /* long tasks not supported in this browser */ }

    // 2. slow answers through axios
    const noteApi = (url, t0, headers) => {
        if (t0 == null || isOwn(url)) return;
        const ms = now() - t0;
        if (ms < API_MS) return;
        const serverMs = serverTimingOf(headers);
        push({ type: 'api', route: routeKey(getPath()), api: apiKey(url), ms: Math.round(ms), ...(serverMs != null ? { serverMs } : {}) });
    };
    if (axios && axios.interceptors) {
        axios.interceptors.request.use((cfg) => { cfg.__slowT0 = now(); return cfg; });
        axios.interceptors.response.use(
            (r) => { noteApi(r.config && r.config.url, r.config && r.config.__slowT0, r.headers); return r; },
            (e) => { if (e && e.config) noteApi(e.config.url, e.config.__slowT0, e.response && e.response.headers); return Promise.reject(e); },
        );
    }

    // 3. …and through fetch (some pages use it directly)
    let wrappedFetch = null;
    if (fetchImpl) {
        wrappedFetch = async (input, init) => {
            const url = typeof input === 'string' ? input : input && input.url;
            const t0 = now();
            let res = null;
            try { res = await fetchImpl(input, init); return res; }
            finally { if (/\/api\//.test(String(url || ''))) noteApi(url, t0, res && res.headers); }
        };
    }

    async function flush() {
        if (!queue.length || !axios) return 0;
        const samples = queue.splice(0, queue.length);
        try { await axios.post(`${apiUrl}/telemetry/slow`, { samples }); } catch { /* best-effort: never retry */ }
        return samples.length;
    }
    const timer = every ? setInterval(() => { flush(); }, every) : null;
    const stop = () => {
        if (timer) clearInterval(timer);
        try { if (doc && doc.removeEventListener) doc.removeEventListener('visibilitychange', onVisibility); } catch { /* no document */ }
    };
    return { flush, queue, fetch: wrappedFetch, stop };
}
