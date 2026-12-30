import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config/api.js';

const why = (e) => e?.response?.data?.error || e.message;

/** The settings, and `save(patch, said)` which shows what the server saved or why it refused. */
export function useAccountSettings(enabled, onMessage) {
  const [state, setState] = useState({ s: null, err: null });
  const load = useCallback(async () => {
    try { const r = await axios.get(`${API_URL}/settings`); setState({ s: r.data, err: null }); }
    catch (e) { setState((x) => ({ s: x.s, err: why(e) })); }
  }, []);
  useEffect(() => { if (enabled) load(); }, [enabled, load]);
  const save = async (patch, said) => {
    try {
      const r = await axios.post(`${API_URL}/settings`, patch);
      if (r.data?.ignored?.length) throw new Error(`the server does not know ${r.data.ignored.join(', ')}`);
      onMessage({ type: 'success', text: said });
      await load();
      return true;
    } catch (e) { onMessage({ type: 'error', text: `Not saved: ${why(e)}` }); return false; }
  };
  return { ...state, load, save };
}
