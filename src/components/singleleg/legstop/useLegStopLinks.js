import { useCallback, useState } from 'react';
import { useAuthMaybe } from '../../../context/authState.js';
import { usePolling } from '../../../hooks/usePolling.js';
import { errOf, getLinks, LEG_STOP_PATH } from './legStopApi.js';
import { linksBySource } from './legStopFormat.js';

/**
 * Which multi-leg strategy has which leg-stop buys, for the Multi-Leg page: { allowed, bySource, error }.
 * `bySource` is a Map (multi-leg strategy id → its leg-stop buys), null until read. Once a minute: it changes only when a
 * person creates, switches or deletes one. A user who may not open them gets `allowed` false, and nothing is asked.
 */
export default function useLegStopLinks({ enabled = true } = {}) {
    const auth = useAuthMaybe();
    const allowed = auth ? auth.can('GET', LEG_STOP_PATH) : true;
    const [st, setSt] = useState({ bySource: null, error: null });
    const load = useCallback(async () => {
        try { const links = await getLinks(); setSt({ bySource: linksBySource(links), error: null }); }
        catch (e) { setSt((s) => ({ ...s, error: errOf(e) })); }
    }, []);
    usePolling(load, 60000, { enabled: enabled && allowed });
    return { allowed, bySource: st.bySource, error: st.error };
}
