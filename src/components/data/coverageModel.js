/**
 * The coverage timeline's arithmetic (25-Dec-2026): what the inventory's datasets become on a time axis. Pure.
 * The families, how fine each dataset is and what it holds come from the server (backend datasetCatalog.js:
 * FAMILIES, STEPS, FIELDS); nothing here decides what we have.
 */

const DAY = 86400e3;
const IST = 330 * 60e3;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A stored moment as the IST day it falls on ('YYYY-MM-DD'), or null. */
export function dayOf(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'string' && DAY_RE.test(v)) return v;
    const t = new Date(v).getTime();
    return Number.isFinite(t) ? new Date(t + IST).toISOString().slice(0, 10) : null;
}
/** Days since 1970 of a 'YYYY-MM-DD'. */
export const dayNo = (day) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY);
export const dayAt = (n) => new Date(n * DAY).toISOString().slice(0, 10);
/** "10 Oct 2018" */
export const plainDay = (day) => { const [y, m, d] = String(day).split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };

export const RANGES = [
    { v: 'all', label: 'Everything' },
    { v: '1y', label: '1 year', days: 365 },
    { v: '3m', label: '3 months', days: 92 },
];

/**
 * The families with their datasets, finest first; each dataset with its first and last day.
 * @returns {{key, title, note, rows: {key, name, short, step, fields, first, last, state, text, d}[]}[]|null} null = an
 *          older server that does not say what each dataset is on a timeline
 */
export function familiesOf(data) {
    const t = data && data.timeline;
    if (!t || !Array.isArray(t.families)) return null;
    const steps = new Map(t.steps.map((s) => [s.key, s]));
    const all = (data.groups || []).flatMap((g) => g.datasets).filter((d) => d.family && steps.has(d.step));
    return t.families.map((f) => ({
        ...f,
        rows: all.filter((d) => d.family === f.key).map((d) => {
            const first = dayOf(d.first), last = dayOf(d.last);
            const state = d.error ? 'error' : d.absent || !first ? 'absent' : 'ok';
            return { key: d.key, name: d.name, short: d.short || d.name, step: steps.get(d.step), fields: new Set(d.fields || []), first, last, state,
                text: d.error ? `Could not measure it: ${d.error}` : state === 'absent' ? sentence(d.note || 'not saved yet') : null, d };
        }).sort((a, b) => a.step.seconds - b.step.seconds || String(a.first || '9').localeCompare(String(b.first || '9'))),
    })).filter((f) => f.rows.length);
}
const sentence = (s) => { const t = String(s).trim(); return t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.'); };

/** The axis' span in day numbers: from the first stored day of all (or the range's length back) to today. */
export function spanOf(families, range, today) {
    const to = dayNo(today);
    const r = RANGES.find((x) => x.v === range);
    if (r && r.days) return { from: to - r.days, to };
    let from = to - 365;
    for (const f of families || []) for (const x of f.rows) if (x.state === 'ok') from = Math.min(from, dayNo(x.first));
    return { from, to };
}

/** Where a day range sits on the axis, in percent; null when it lies outside. `cut` = it began before the axis does. */
export function placeBar(first, last, span) {
    if (!first) return null;
    const a = dayNo(first), b = dayNo(last || first) + 1;
    const width = span.to + 1 - span.from;
    if (b <= span.from || a > span.to) return null;
    const lo = Math.max(a, span.from), hi = Math.min(b, span.to + 1);
    return { left: ((lo - span.from) / width) * 100, width: ((hi - lo) / width) * 100, cut: a < span.from };
}

/** The axis' marks: years on a long span, months on a year, half-months on a quarter. */
export function ticksOf(span) {
    const days = span.to - span.from;
    const width = span.to + 1 - span.from;
    const out = [];
    const start = new Date(span.from * DAY);
    const y0 = start.getUTCFullYear();
    const push = (day, label) => { const n = dayNo(day); if (n >= span.from && n <= span.to) out.push({ day, label, at: ((n - span.from) / width) * 100 }); };
    if (days > 800) {
        for (let y = y0; y <= y0 + 60 && Date.UTC(y, 0, 1) / DAY <= span.to; y++) push(`${y}-01-01`, String(y));
        return out;
    }
    const every = days > 200 ? 2 : 1;
    let y = y0, m = start.getUTCMonth();
    for (let i = 0; i < 30; i++) {
        const mm = String(m + 1).padStart(2, '0');
        if (i % every === 0) push(`${y}-${mm}-01`, `${MONTHS[m]}${m === 0 || out.length === 0 ? ` ${y}` : ''}`);
        if (days <= 120) push(`${y}-${mm}-16`, `16 ${MONTHS[m]}`);
        m++; if (m > 11) { m = 0; y++; }
        if (Date.UTC(y, m, 1) / DAY > span.to) break;
    }
    return out;
}

/** Does a dataset hold this day? Within one instrument's range when its parts say so, else within its own. */
export function holds(row, day) {
    if (row.state !== 'ok') return false;
    const parts = (row.d.parts || []).filter((p) => p.first);
    if (!parts.length) return row.first <= day && day <= (row.last || row.first);
    return parts.some((p) => dayOf(p.first) <= day && day <= (dayOf(p.last) || dayOf(p.first)));
}
/** For one day: each family's finest dataset, or null. */
export const finestOn = (families, day) => (families || []).map((f) => ({ key: f.key, title: f.title, row: f.rows.find((r) => holds(r, day)) || null }));

/**
 * A step as a texture: the closer the stripes, the closer the prices in time. Solid = every change. The widths grow with
 * the step so the order reads without colour.
 */
export function textureOf(stepKey, color) {
    const w = { tick: null, '5s': [3, 1], '1m': [2, 3], '5m': [2, 6], '1d': [2, 11] }[stepKey];
    return w ? `repeating-linear-gradient(90deg, ${color} 0 ${w[0]}px, transparent ${w[0]}px ${w[0] + w[1]}px)` : color;
}

/** "10 Oct 2018 to 24 Dec 2026"; stored option prices end at an expiry, which the words say. */
export function spanText(first, last, basis = null) {
    if (!first) return '';
    if (!last || last === first) return plainDay(first);
    return basis === 'expiry' ? `${plainDay(first)}, last expiry ${plainDay(last)}` : `${plainDay(first)} to ${plainDay(last)}`;
}
