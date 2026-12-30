/**
 * Leg-stop buys: every call the pages make (backend controllers/legStopStrategiesController.js). A linked strategy is an
 * ordinary deployment, so on/off, delete, closing and LIVE use the routes every single-leg strategy uses.
 */
import axios from 'axios';
import { API_URL } from '../../../config/api.js';
import { GOLIVE } from '../../golive/goLiveApi.js';

export const LEG_STOP = `${API_URL}/leg-stop-strategies`;
/** As the access policy names it (useAuthMaybe().can). */
export const LEG_STOP_PATH = '/api/leg-stop-strategies';
export const errOf = (e) => e?.response?.data?.error || e?.message || 'request failed';

const data = (p) => p.then((r) => r.data);
const daysParam = (days) => (days ? { days } : {});

/** The rule, the engines, every possible source and every linked strategy with its state, signals, results and evidence. */
export const getOverview = (days = 0) => data(axios.get(LEG_STOP, { params: daysParam(days), timeout: 60000 }))
    .then((o) => { if (!o?.rule) throw new Error('the server sent an empty answer'); return o; });
/** Which multi-leg strategy has which leg-stop buys: one small read, for the Multi-Leg page. */
export const getLinks = () => data(axios.get(`${LEG_STOP}/links`, { timeout: 30000 })).then((r) => (Array.isArray(r?.links) ? r.links : []));
export const getDetail = (id, days = 0) => data(axios.get(`${LEG_STOP}/${id}`, { params: daysParam(days), timeout: 60000 }));
export const getSignals = (id, { limit = 200, days = 0 } = {}) => data(axios.get(`${LEG_STOP}/${id}/signals`, { params: { limit, ...daysParam(days) }, timeout: 30000 }));

/** What would be created, before it is. choices: [{ trigger, exit?, lots? }]; an exit key has a dash and a bar, so it is encoded. */
export function getPreview(sourceId, choices) {
    const q = new URLSearchParams({ sourceId });
    for (const c of choices) q.append('t', [c.trigger, c.exit || '', c.lots ?? ''].join('~'));
    return data(axios.get(`${LEG_STOP}/preview?${q}`, { timeout: 60000 }));
}

/** → { created, refused, error? }: a refusal is an answer in words, not a failure. */
export const createStrategies = (body) => data(axios.post(LEG_STOP, body, { timeout: 60000, validateStatus: (s) => s < 500 }));
export const saveSettings = (id, patch) => data(axios.put(`${LEG_STOP}/${id}`, patch));

export const setActive = (id, isActive) => data(axios.post(`${API_URL}/deployments/${id}/toggle`, { isActive }));
export const removeStrategy = (id) => data(axios.delete(`${API_URL}/deployments/${id}`));
export const toPaper = (id) => data(axios.post(`${GOLIVE}/deployments/single/${id}/demote`, { reason: 'manual (Leg-stop buys panel)' }));
/** One option it holds (`slot`), sold now. */
export const sellNow = (slot) => data(axios.post(`${API_URL}/engine/close-position`, { deploymentId: slot }));
/** The past-data study, on its own worker; its progress is in the overview's `studyJob`. */
export const runStudy = () => data(axios.post(`${API_URL}/multileg/follows/study`, {}));
