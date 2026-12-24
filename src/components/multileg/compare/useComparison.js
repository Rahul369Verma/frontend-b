import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../../config/api.js';
import { basisNotes, comparable } from './compareFormat.js';

const errText = (e) => e?.response?.data?.error || e?.response?.data?.message || e?.message || 'request failed';

/**
 * GET /api/multileg/compare for these deployments: both compare screens read it, so they cannot
 * disagree. `deps` are the ones with something to show, in the order asked; `notes` say what their ₹
 * stand on (compareFormat.js).
 *
 * Each answer is stamped with the request it answered; "loading" is simply "the last answer is for
 * another request". A superseded request is dropped by the effect's cleanup, so a slow answer never
 * paints over a newer pick. The previous answer stays until the new one arrives (and after a failure):
 * it carries its own `basis` and `sharedOnly`, which is what a screen must label it by.
 *
 * The request is read back from its key, so what is asked depends on the values alone: a caller may
 * pass a new array or object on every render without asking again.
 *
 * @param {{ ids: string[], params?: object, basis: 'lot'|'traded', sharedOnly: boolean, nonce?: any }} q
 *   `params`: the window, the page's filters; a changed `nonce` asks again
 */
export default function useComparison({ ids, params, basis, sharedOnly, nonce = 0 }) {
    const idsKey = ids.join(',');
    const [again, setAgain] = useState(0);
    const reqKey = JSON.stringify([{ ...params, ids: idsKey, basis, ...(sharedOnly ? { shared: 1 } : {}) }, nonce, again]);
    const [res, setRes] = useState({ key: null, data: null, error: null, at: null });
    useEffect(() => {
        if (!idsKey) return undefined;
        let alive = true;
        axios.get(`${API_URL}/multileg/compare`, { params: JSON.parse(reqKey)[0] })
            .then((r) => { if (alive) setRes({ key: reqKey, data: r.data, error: null, at: new Date() }); })
            .catch((e) => { if (alive) setRes((c) => ({ ...c, key: reqKey, error: errText(e) })); });
        return () => { alive = false; };
    }, [idsKey, reqKey]);
    const loading = !!idsKey && res.key !== reqKey;
    const data = idsKey && res.data && res.data.deployments ? res.data : null;
    const deps = useMemo(() => comparable(data, idsKey.split(',')), [data, idsKey]);
    const notes = useMemo(() => basisNotes(data, deps), [data, deps]);
    return {
        data, deps, notes, at: res.at, loading, error: loading ? null : res.error,
        reload: () => setAgain((n) => n + 1),
    };
}
