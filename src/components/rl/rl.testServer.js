/** A stand-in for /api/rl in the tests of the RL tab and of the Parity Audit page: real answers, changed by the test, and every call kept. */
import { afterEach, beforeEach, vi } from 'vitest';
import { COVERAGE, DATA, HARDWARE, MODELS, OPTIONS, SAVED, SETTINGS } from './rl.fixture.js';

const fresh = () => ({
    'GET /options': OPTIONS, 'GET /saved': SAVED, 'GET /saved/coverage': COVERAGE, 'GET /hardware': HARDWARE, 'GET /settings': SETTINGS,
    'GET /models/info': MODELS, 'GET /checkpoints': { checkpoints: [] }, 'GET /data': DATA, 'GET /status': { jobs: [], api: { ok: true, error: null } }, 'POST /train': { job_id: 'NEW_1', message: 'Collecting the bars.' },
});
const reply = (status, body) => ({ ok: status < 400, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });

/** `answers['GET /path']`: a body, [status, body], or a function of the call ({ key, query, body }). A path without one is a 404 page. */
export const server = { answers: {}, asked: [] };
export const sent = (key) => server.asked.filter((a) => a.key === key);
export const lastCoverage = () => sent('GET /saved/coverage').at(-1)?.query;

/** Every test starts with real answers, an empty browser storage and a question that is answered with yes. */
export function serveRl() {
    beforeEach(() => {
        localStorage.clear();
        Object.assign(server, { answers: fresh(), asked: [] });
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        vi.stubGlobal('fetch', vi.fn(async (url, o = {}) => {
            const u = new URL(url), path = u.pathname.replace(/^\/api\/rl/, ''), key = `${o.method || 'GET'} ${path}`;
            server.asked.push({ key, query: Object.fromEntries(u.searchParams), body: o.body instanceof FormData ? Object.fromEntries(o.body) : o.body && JSON.parse(o.body) });
            const a = server.answers[key];
            if (a === undefined) return reply(404, '<!doctype html>Cannot GET');
            const got = typeof a === 'function' ? a(server.asked.at(-1)) : a;
            return Array.isArray(got) && typeof got[0] === 'number' ? reply(got[0], got[1]) : reply(200, got);
        }));
    });
    afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
}
