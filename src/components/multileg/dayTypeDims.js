/**
 * The day-type dimensions and their labels (GET /api/market/day-types, backend logic/multileg/dayTypes.js),
 * asked once per page load and shared by the Results day-type filter and the Calendar tab.
 */
import axios from 'axios';
import { API_URL } from '../../config/api.js';

let dimsCache = null;
let dimsPromise = null;

/** { expiry: { label, known, values: [[key, words]] }, gap, vix, event, shape } — or null when unreadable. */
export function loadDayTypeDims() {
    if (dimsCache) return Promise.resolve(dimsCache);
    if (!dimsPromise) {
        dimsPromise = axios.get(`${API_URL}/market/day-types`, { timeout: 15000 })
            .then((r) => { dimsCache = r.data?.dimensions || null; return dimsCache; })
            .catch(() => { dimsPromise = null; return null; });
    }
    return dimsPromise;
}

/** What is already loaded (for a first render without a flash). */
export const cachedDayTypeDims = () => dimsCache;
