/** Replay Trading's requests (backend/logic/services/replayTrading/routes.js). Every failure is an Error in plain words. */
import axios from 'axios';
import { API_URL } from '../../config/api';
import { openPack } from './engine/pack';

const R = `${API_URL}/replay-trading`;

export function errorText(e) {
    const d = e && e.response && e.response.data;
    if (d && typeof d === 'object' && d.error) return d.error;
    if (e && e.response) return `The server answered ${e.response.status}.`;
    return e && e.message === 'Network Error' ? 'The server cannot be reached.' : (e && e.message) || 'Something went wrong.';
}

const said = (p) => p.then((r) => r.data, (e) => { throw Object.assign(new Error(errorText(e)), { status: e.response && e.response.status }); });
const text = { headers: { 'Content-Type': 'text/plain' }, transformRequest: [(b) => JSON.stringify(b)] };
const wait = (ms, signal) => new Promise((ok, no) => {
    const t = setTimeout(ok, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('stopped', 'AbortError')); }, { once: true });
});

/** The bytes of one part of a day. While the server prepares it, `onProgress({ pct, phase, queued })` tells how far it is. */
async function pack({ u, day, part = 'base', step = 5000, onProgress = null, signal }) {
    for (let k = 0; ; k++) {
        const r = await axios.get(`${R}/pack`, { params: { u, day, part, step }, responseType: 'arraybuffer', validateStatus: () => true, signal })
            .catch((e) => { throw e.name === 'CanceledError' ? new DOMException('stopped', 'AbortError') : new Error(errorText(e)); });
        if (r.status === 200) return openPack(new Uint8Array(r.data));
        let d = {};
        try { d = JSON.parse(new TextDecoder().decode(r.data)); } catch (_) { /* not JSON: the status says it */ }
        if (r.status !== 202) throw Object.assign(new Error(d.error || `The server answered ${r.status}.`), { status: r.status });
        if (onProgress) onProgress(d);
        await wait(k < 3 ? 500 : 1000, signal);
    }
}

/** Save a session. `last`: the page may be closing, so the browser is asked to finish the request without it (it does so up to 64 KB). */
function store(method, url, doc, { last = false } = {}) {
    const body = last ? JSON.stringify(doc) : null;
    if (last && body.length < 60e3 && typeof fetch === 'function') return fetch(url, { method, body, keepalive: true, credentials: 'include', headers: { 'Content-Type': 'text/plain' } }).then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || `The server answered ${r.status}.`); return d; });
    return said(axios[method.toLowerCase()](url, doc, text));
}

export const api = {
    pack,
    instruments: () => said(axios.get(`${R}/instruments`)).then((d) => (d && d.instruments) || []),
    days: (u, fresh = false) => said(axios.get(`${R}/days`, { params: { u, ...(fresh ? { fresh: 1 } : {}) } })),
    /** `brokerage`: ₹ an order, when a session keeps another than today's preference. */
    day: (u, day, brokerage) => said(axios.get(`${R}/day`, { params: { u, day, ...(brokerage != null ? { brokerage } : {}) } })),
    history: (q) => said(axios.get(`${R}/history`, { params: q })),
    check: (body) => said(axios.post(`${R}/check`, body)),
    close: (q) => said(axios.get(`${R}/close`, { params: q })),
    prefs: () => said(axios.get(`${R}/prefs`)),
    savePrefs: (set) => said(axios.put(`${R}/prefs`, set)),
    settings: () => said(axios.get(`${R}/settings`)),
    saveSettings: (set) => said(axios.put(`${R}/settings`, set)),
    clearCache: () => said(axios.delete(`${R}/cache`)),
    sessions: (limit = 100) => said(axios.get(`${R}/sessions`, { params: { limit } })),
    session: (id) => said(axios.get(`${R}/sessions/${id}`)),
    createSession: (doc, how) => store('POST', `${R}/sessions`, doc, how),
    updateSession: (id, doc, how) => store('PUT', `${R}/sessions/${id}`, doc, how),
    // the AI trader that practises by itself (backend logic/services/replayTrader)
    trader: () => said(axios.get(`${R}/trader`)),
    traderExam: (u) => said(axios.get(`${R}/trader/exam`, { params: { u } })),
    traderDay: (q) => said(axios.get(`${R}/trader/session`, { params: q })),
    traderSettings: (set) => said(axios.put(`${R}/trader/settings`, set)),
    traderDo: (what, body = {}) => said(axios.post(`${R}/trader/${what}`, body)),
    deleteSession: (id) => said(axios.delete(`${R}/sessions/${id}`)),
};
