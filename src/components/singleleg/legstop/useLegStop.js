import { useCallback, useEffect, useRef, useState } from 'react';
import { usePolling } from '../../../hooks/usePolling.js';
import { errOf, getDetail } from './legStopApi.js';

const NONE = Object.freeze({ data: null, err: null, gone: false });

/**
 * One leg-stop buy for its own page: { data, err, gone, reload }. Asked again every 15 s while the page is open, because
 * its state, its open option and its signals change by themselves. `gone` = it was deleted (its trades are kept).
 * `id` null = not a leg-stop buy: nothing is asked.
 */
export default function useLegStop(id, days = 0) {
    const [st, setSt] = useState({ id: null, ...NONE });
    const seq = useRef(0);
    const load = useCallback(async () => {
        if (!id) return;
        const mine = ++seq.current;                                 // a slow answer for an earlier window is dropped
        try {
            const data = await getDetail(id, days);
            if (mine === seq.current) setSt({ id, data, err: null, gone: false });
        } catch (e) {
            const gone = e?.response?.status === 404;
            if (mine === seq.current) setSt((p) => ({ id, data: !gone && p.id === id ? p.data : null, err: gone ? null : errOf(e), gone }));
        }
    }, [id, days]);
    const mine = st.id === id ? st : NONE;
    useEffect(() => { load(); }, [load]);
    usePolling(load, 15000, { enabled: !!id && !mine.gone, immediate: false });
    return { data: mine.data, err: mine.err, gone: mine.gone, reload: load };
}
