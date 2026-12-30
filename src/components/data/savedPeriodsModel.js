/**
 * The words and shapes of "which period is saved, which is pending" (26-Dec-2026, GET /api/data/home/coverage). Pure.
 * What is saved or pending is decided by the server (backend src/domain/data/savedPeriods.js); this only says and places it.
 */
import { num } from '../viz/tokens.js';
import { dayNo, plainDay } from './coverageModel.js';

/** "8 indexes", "1 expiry", "97 futures" */
export const amount = (n, unit, plural) => `${num(n, 0)} ${Number(n) === 1 ? unit : plural || `${unit}s`}`;
const range = (a, b) => (!b || a === b ? plainDay(a) : `${plainDay(a)} to ${plainDay(b)}`);

/** "10 Oct 2018 to 24 Dec 2026"; stored expiries say so. */
export function savedText(t) {
    if (!t.first) return 'nothing yet';
    return t.basis === 'expiry' ? `expiries ${range(t.first, t.last)}` : range(t.first, t.last);
}
/** The pending period in a few words: its own dates, or how many there are and between which days. */
export function pendingText(t) {
    const l = t.pending || [];
    if (!l.length) return null;
    const gaps = l.filter((p) => p.name), rest = l.filter((p) => !p.name);
    const from = l.map((p) => p.from).sort()[0], to = l.map((p) => p.to).sort().pop();
    if (l.length === 1 && !gaps.length) return `${l[0].state === 'part' ? 'parts of ' : ''}${range(from, to)}`;
    if (gaps.length === l.length) return `${amount(gaps.length, 'expiry', 'expiries')}, ${range(from, to)}`;
    return `${rest.length ? 'parts of ' : ''}${range(from, to)}`;
}
const end = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** Why each pending period is pending, one line a reason; expiries that wait for the same thing share one. */
export function pendingLines(t) {
    const out = [], same = new Map();
    for (const p of t.pending || []) {
        if (p.name) {
            const g = same.get(p.text) || { text: p.text, items: [] };
            if (!g.items.length) out.push(g);
            g.items.push(`${p.name} ${plainDay(p.from)} (${num(p.count, 0)} of ${num(p.of, 0)} contracts)`);
            same.set(p.text, g);
        } else out.push({ text: p.text, items: [`${range(p.from, p.to)} (${amount(p.count, p.unit, p.plural)})`] });
    }
    return out.map((g) => `${g.items.join(', ')}: ${end(g.text)}`);
}

/** The collection a row belongs to: its tracks, or the ones of the collection it is an index of. */
export function tracksOf(coverage, name) {
    const c = coverage && coverage.collections && coverage.collections[name];
    return c ? { tracks: c.tracks || null, sameAs: c.sameAs || null } : null;
}

/** One axis for every row: from the first day saved or pending anywhere to today. */
export function axisOf(coverage) {
    const days = [];
    for (const c of Object.values((coverage && coverage.collections) || {})) for (const t of c.tracks || []) days.push(t.first, ...(t.pending || []).map((p) => p.from));
    const from = days.filter(Boolean).sort()[0];
    return { from: from ? dayNo(from) : dayNo(coverage.today) - 365, to: dayNo(coverage.today) };
}

/**
 * What to draw, in order: the saved periods solid, then the pending ones over them. Pending periods less than a month
 * apart are one mark (on an eight-year line they are the same few pixels); the words name each.
 * @returns {{from, to, state: 'saved'|'part'|'pending'}[]}
 */
export function marksOf(t) {
    const saved = (t.segments || []).filter((s) => s.state !== 'pending').map((s) => ({ from: s.from, to: s.to, state: 'saved' }));
    const joined = [];
    for (const s of saved) {
        const prev = joined[joined.length - 1];
        if (prev && dayNo(s.from) - dayNo(prev.to) <= 1) prev.to = s.to; else joined.push({ ...s });
    }
    const over = [];
    for (const p of [...(t.pending || [])].sort((a, b) => a.from.localeCompare(b.from))) {
        const prev = over[over.length - 1];
        if (prev && dayNo(p.from) - dayNo(prev.to) <= 31) { if (p.to > prev.to) prev.to = p.to; if (prev.state !== p.state) prev.state = 'part'; continue; }
        over.push({ from: p.from, to: p.to, state: p.state });
    }
    return [...joined, ...over];
}
