import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE } from '../../config/api.js';
import usePolling from '../../hooks/usePolling.js';
import { isActive } from './rlModel.js';

const BASE = `${API_BASE}/api/rl`;
export const OLD_SERVER = 'The server is older than this page and does not have this yet. Build it again: make up, or make nitro-deploy on the Nitro computer.';
export const urlOf = (path) => BASE + path;

/** One question to /api/rl. A refusal throws in the server's words, with its status; `old` = the route does not exist there. */
export async function ask(path, { method = 'GET', body, form, signal } = {}) {
    let r;
    try {
        r = await fetch(BASE + path, { method, signal, ...(form ? { body: form } : body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    } catch (e) {
        if (e.name === 'AbortError') throw e;
        throw Object.assign(new Error('The server does not answer.'), { status: 0 });
    }
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* not ours */ }
    if (r.ok && data !== null) return data;
    const old = r.status === 404 && !data?.error;
    throw Object.assign(new Error(data?.error || (old ? OLD_SERVER : `The server answered ${r.status}.`)), { status: r.status, old });
}
export const post = (path, body = {}) => ask(path, { method: 'POST', body });

/** What a path answers, read once and again on `reload()` (or every `everyMs`): { data, error, loading, reload }. */
export function useAnswer(path, { everyMs = null } = {}) {
    const [state, setState] = useState({ data: null, error: null, loading: true });
    const latest = useRef(0);
    const reload = useCallback(async () => {
        const mine = ++latest.current;
        try { const data = await ask(path); if (mine === latest.current) setState({ data, error: null, loading: false }); } catch (e) { if (mine === latest.current) setState((s) => ({ ...s, error: e.message, loading: false })); }
    }, [path]);
    useEffect(() => { const asked = latest; reload(); return () => { asked.current += 1; }; }, [reload]);
    usePolling(reload, everyMs, { enabled: !!everyMs, immediate: false });
    return { ...state, reload };
}

/** Every run, read every 2 s while one is going, else every 30 s. The log only of the run that is `open`: its id, or a choice among the runs. */
export function useRuns(choice) {
    const [state, setState] = useState({ runs: [], api: null, error: null, loaded: false });
    const open = typeof choice === 'function' ? choice(state.runs) : choice;
    const reload = useCallback(async () => {
        try {
            const d = await ask(`/status?logs=${encodeURIComponent(open || '')}`);
            const runs = (Array.isArray(d.jobs) ? d.jobs : []).map((j) => ({ kind: 'train', ...j }));
            setState({ runs, api: d.api || { ok: true, error: null }, error: null, loaded: true });
        } catch (e) { setState((s) => ({ ...s, error: e.message, loaded: true })); }
    }, [open]);
    const going = state.runs.some(isActive);
    usePolling(reload, going ? 2000 : 30000);
    useEffect(() => { reload(); }, [reload]);
    return { ...state, going, reload };
}

/** What a run on these saved bars would get, asked a moment after the last change. `about`: what the run needs them for. `error` in the server's words. */
export function useCoverage(form, about) {
    const on = form.source === 'saved' && !!form.item;
    const path = on ? `/saved/coverage?${new URLSearchParams({ symbol: form.symbol, series: form.series, seconds: form.seconds, ...(form.from ? { from: form.from } : {}), ...(form.to ? { to: form.to } : {}), ...about })}` : null;
    const [state, setState] = useState({ data: null, error: null, path: null });
    useEffect(() => {
        if (!path) return undefined;
        const stop = new AbortController();
        const wait = setTimeout(() => ask(path, { signal: stop.signal }).then((data) => setState({ data, error: null, path }), (e) => { if (e.name !== 'AbortError') setState({ data: null, error: e.message, path }); }), 350);
        return () => { clearTimeout(wait); stop.abort(); };
    }, [path]);
    // the answer to an earlier question is not an answer to this one
    return state.path === path && path ? state : { data: null, error: null, path: null };
}
