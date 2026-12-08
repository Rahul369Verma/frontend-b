/**
 * The Results day-type filter (user, 5-Dec-2026: "day types as a page-wide filter"): which kinds of day a
 * round trip was entered on — expiry / day before expiry, the opening gap, India VIX at entry, a scheduled
 * event, and (in hindsight) a trend or range day. The server decides every label
 * (backend logic/multileg/dayTypes.js); this file only carries the choice in the URL and to each request.
 *
 * URL / query params: dayExpiry, dayGap, dayVix, dayEvent, dayShape — comma-separated values.
 */

export const DAY_PARAM = Object.freeze({ expiry: 'dayExpiry', gap: 'dayGap', vix: 'dayVix', event: 'dayEvent', shape: 'dayShape' });
export const DAY_DIMS = Object.keys(DAY_PARAM);

/** { dim: [values] } from the page's URL search params. */
export function dayFilterFromSearch(search) {
    const out = {};
    for (const dim of DAY_DIMS) {
        const raw = search && typeof search.get === 'function' ? search.get(DAY_PARAM[dim]) : null;
        const vals = String(raw || '').split(',').map((s) => s.trim()).filter(Boolean);
        if (vals.length) out[dim] = [...new Set(vals)];
    }
    return out;
}

/** The query params of a filter ({} when nothing is chosen). Values sorted so equal filters ask the same. */
export function dayFilterParams(filter = {}) {
    const p = {};
    for (const dim of DAY_DIMS) {
        const vals = Array.isArray(filter[dim]) ? filter[dim].filter(Boolean) : [];
        if (vals.length) p[DAY_PARAM[dim]] = [...new Set(vals)].sort().join(',');
    }
    return p;
}

export const dayFilterActive = (filter = {}) => DAY_DIMS.some((d) => Array.isArray(filter[d]) && filter[d].length > 0);

/** One value switched on or off in a dimension. */
export function toggleDayValue(filter = {}, dim, value) {
    const cur = new Set(filter[dim] || []);
    if (cur.has(value)) cur.delete(value); else cur.add(value);
    const next = { ...filter };
    if (cur.size) next[dim] = [...cur]; else delete next[dim];
    return next;
}

/** The URL search params with the filter written in (other params kept). */
export function writeDayFilter(search, filter = {}) {
    const q = new URLSearchParams(search);
    for (const dim of DAY_DIMS) q.delete(DAY_PARAM[dim]);
    for (const [k, v] of Object.entries(dayFilterParams(filter))) q.set(k, v);
    return q;
}

/** "Expiry day or Day before expiry · VIX 14–17" from the dimensions' labels (the server's /market/day-types). */
export function describeDayFilter(filter = {}, dims = null) {
    const parts = [];
    for (const dim of DAY_DIMS) {
        const vals = filter[dim];
        if (!Array.isArray(vals) || !vals.length) continue;
        const labels = new Map(((dims && dims[dim] && dims[dim].values) || []).map(([k, l]) => [k, l]));
        parts.push(vals.map((v) => labels.get(v) || v).join(' or '));
    }
    return parts.join(' · ');
}

/** The server's answer about the filter (`dayFilter` on /trades/page, /analytics, /scorecard …) in a line. */
export function dayFilterNote(info) {
    if (!info) return null;
    const bits = [`${info.matched} of ${info.of} round trips match`];
    if (info.unknown) {
        const u = Object.entries(info.unknown).filter(([, n]) => n > 0).map(([dim, n]) => `${n} with no ${dim} label`);
        if (u.length) bits.push(`left out: ${u.join(', ')}`);
    }
    if (info.capped) bits.push('only the newest 20,000 round trips were labelled');
    if (Array.isArray(info.warnings) && info.warnings.length) bits.push(info.warnings.slice(0, 2).join('; '));
    return bits.join(' · ');
}
