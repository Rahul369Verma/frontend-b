/**
 * The Auto champions' expiry-day checks of one run (GET /api/multileg/optimize/:jobId/expiry-checks, backend
 * logic/multileg/autoExpiryCheck.js), asked again every 5 s while one runs; `run(rank)` starts one (POST …/expiry-check).
 * Also the deployments' names (GET /multileg/deployments?lite=1) — the LIVE ones a pick can be trialled for.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config/api.js';

const errText = (e) => e?.response?.data?.why || e?.response?.data?.error || e?.message || 'request failed';

export function useExpiryChecks(jobId, enabled = true) {
    const on = !!(jobId && enabled);
    const [state, setState] = useState({ jobId: null, checks: {}, err: null });
    const [nonce, setNonce] = useState(0);
    const [asks, setAsks] = useState({});           // rank → { busy, why }
    const [deployments, setDeployments] = useState(null);

    useEffect(() => {
        if (!on) return undefined;
        let alive = true;
        axios.get(`${API_URL}/multileg/optimize/${encodeURIComponent(jobId)}/expiry-checks`, { timeout: 20000 })
            .then((r) => { if (alive) setState({ jobId, checks: r.data?.checks || {}, err: null }); })
            .catch((e) => { if (alive) setState((s) => ({ jobId, checks: s.jobId === jobId ? s.checks : {}, err: errText(e) })); });
        return () => { alive = false; };
    }, [on, jobId, nonce]);

    const checks = useMemo(() => (state.jobId === jobId ? state.checks : {}), [state, jobId]);
    const running = Object.values(checks).some((c) => c && c.running);
    useEffect(() => {
        if (!running) return undefined;
        const t = setTimeout(() => setNonce((n) => n + 1), 5000);
        return () => clearTimeout(t);
    }, [running, checks]);

    useEffect(() => {
        if (!on) return undefined;
        let alive = true;
        axios.get(`${API_URL}/multileg/deployments`, { params: { lite: 1 }, timeout: 20000 })
            .then((r) => { if (alive) setDeployments(Array.isArray(r.data?.deployments) ? r.data.deployments : []); })
            .catch(() => { if (alive) setDeployments([]); });
        return () => { alive = false; };
    }, [on]);

    const run = useCallback(async (rank) => {
        setAsks((a) => ({ ...a, [rank]: { busy: true, why: null } }));
        try {
            await axios.post(`${API_URL}/multileg/optimize/${encodeURIComponent(jobId)}/champions/${rank}/expiry-check`, {}, { timeout: 30000 });
            setAsks((a) => ({ ...a, [rank]: { busy: false, why: null } }));
        } catch (e) {
            setAsks((a) => ({ ...a, [rank]: { busy: false, why: errText(e) } }));
        } finally {
            setNonce((n) => n + 1);
        }
    }, [jobId]);

    return { checks, err: state.jobId === jobId ? state.err : null, run, asks, deployments: deployments || [], deploymentsLoaded: deployments != null };
}
