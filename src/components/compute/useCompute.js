import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config/api.js';
import { isComputeStatus } from './computeModel.js';

/**
 * This computer's compute modes for a run of `bars` bars (`kind: 'single'`: the single-leg optimizer's pool, `bars` of its
 * longest symbol and how many `symbols`), read while `on` (and again when the size of the run changes, or
 * every minute: free memory moves). `status` stays null on a server without them: nothing is offered and nothing is sent.
 */
export default function useCompute({ bars = 0, on = true, kind = 'auto', symbols = 1 } = {}) {
    const [status, setStatus] = useState(null);
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);
    const size = Math.round(bars / 1000) * 1000;   // a day more or less does not ask again
    const latest = useRef(0);
    const load = useCallback(() => {
        const ask = ++latest.current;
        return axios.get(`${API_URL}/research/compute`, { params: kind === 'single' ? { bars: size, kind, symbols } : { bars: size }, timeout: 20000 })
            .then((r) => { if (ask === latest.current && isComputeStatus(r.data)) setStatus(r.data); })
            .catch(() => { /* an older server: the form works without it */ });
    }, [size, kind, symbols]);
    useEffect(() => {
        if (!on) return undefined;
        const first = setTimeout(load, 250);
        const every = setInterval(() => { if (!document.hidden) load(); }, 60e3);
        return () => { clearTimeout(first); clearInterval(every); };
    }, [on, load]);
    const save = useCallback(async (body) => {
        setSaving(true); setError(null);
        try {
            await axios.put(`${API_URL}/research/compute`, body);
            await load();
            return true;
        } catch (e) { setError(e.response?.data?.error || e.message); return false; }
        finally { setSaving(false); }
    }, [load]);
    return { status, error, saving, save, reload: load };
}
