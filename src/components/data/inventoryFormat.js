/** Formatting for the data inventory panel: day strings ('YYYY-MM-DD') and instants, and storage sizes. */
import { istDateTime, istDayLabel } from '../viz/tokens.js';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A stored moment: an IST session day shows as the day, an instant as IST date and time. */
export const when = (v) => {
    if (v == null || v === '') return '—';
    if (typeof v === 'string' && DAY_RE.test(v)) return istDayLabel(v);
    return istDateTime(v);
};

/** Bytes as GB / MB / kB (decimal, as disks are sold). */
export const bytes = (b) => {
    const n = Number(b);
    if (!Number.isFinite(n) || n <= 0) return '—';
    return n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(0)} MB` : `${Math.max(1, Math.round(n / 1e3))} kB`;
};
