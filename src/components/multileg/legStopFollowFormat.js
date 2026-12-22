/**
 * legStopFollowFormat — labels for the leg-stop follow panel (pure; tested).
 * The rule itself lives in the backend (logic/multileg/legStopFollow.js); the panel only
 * reads what the API sends, including the exit and trigger labels.
 */
import { inr } from '../viz/tokens.js';

/** 'NSE:NIFTY26D1525900PE' → 'NIFTY 25900 PE' (the expiry is shown separately). */
export function shortOption(symbol) {
    const s = String(symbol || '').replace(/^(NSE|BSE):/, '');
    const m = /^([A-Z]+)\d{2}(?:[A-Z]{3}|[1-9OND]\d{2})(\d+(?:\.\d+)?)(CE|PE)$/.exec(s);
    return m ? `${m[1]} ${m[2]} ${m[3]}` : s || '—';
}

/** A grid key 'tp15|sl—|eod' → '+15% target · no stop · to 15:10'. */
export function gridLabel(key) {
    const [tp, sl, t] = String(key || '').split('|');
    const n = (x, p) => (x && x !== `${p}—` ? x.slice(p.length) : null);
    const tpv = n(tp, 'tp'), slv = n(sl, 'sl');
    return [
        tpv ? `+${tpv}% target` : 'no target',
        slv ? `−${slv}% stop` : 'no stop',
        t === 'eod' ? 'to 15:10' : t ? `max ${t.replace('m', ' min')}` : '',
    ].filter(Boolean).join(' · ');
}

/** { n, avg, win } → '+₹232 · 69% win · 615' (or '—'). */
export function statText(s, { n = true } = {}) {
    if (!s || !s.n) return '—';
    return `${inr(s.avg, { sign: true })} · ${Math.round((s.win || 0) * 100)}% win${n ? ` · ${s.n}` : ''}`;
}

/** The trigger's label from the rule the API sent, else the key. */
export function triggerLabel(rule, key) {
    const t = (rule?.triggers || []).find((x) => x.key === key);
    return t ? t.label : key;
}

/** 'x1.4' → '1.4×', 'stop' → 'leg stop'. */
export function triggerShort(key) {
    if (key === 'stop') return 'leg stop';
    const m = /^x(\d+(?:\.\d+)?)$/.exec(String(key || ''));
    return m ? `${m[1]}×` : String(key || '—');
}

/** A follow's state in words. */
export function followState(f) {
    if (!f) return '—';
    if (f.tracking && f.status === 'OPEN') return 'open';
    if (f.tracking) return 'booked · tracking to 15:10';
    return 'day closed';
}

/** How many other deployments reached the same option on the same trigger. */
export function alsoText(f) {
    const n = Array.isArray(f?.alsoTriggeredBy) ? f.alsoTriggeredBy.length : 0;
    return n ? `+${n} more` : '';
}

// ── plain words (user, 17-Dec-2026: "a trader who is not having so much knowledge — everyone should
//    understand the data clearly"). The card used to speak in keys: tp15, m60, eod, A/B, ctl. ──────────

/** 'x1.2' → 'Sold option up 20% (1.2×)'; 'stop' → 'Its stop-loss fired'. */
export function triggerPlain(key) {
    if (key === 'stop') return 'Its stop-loss fired';
    const m = /^x(\d+(?:\.\d+)?)$/.exec(String(key || ''));
    if (!m) return String(key || '—');
    const up = Math.round((Number(m[1]) - 1) * 100);
    return `Sold option up ${up}% (${m[1]}×)`;
}

/** An exit's column heading, from the label the server sends; the booked one says so. */
export function exitHeader(rule, key) {
    const label = String(rule?.exits?.[key] || key || '—');
    const text = label.charAt(0).toUpperCase() + label.slice(1);
    return key && key === rule?.bookedExit ? `${text} · booked` : text;
}

/**
 * Did a study cell make money in both halves of the period? → { tone, text } or null.
 * The halves are the study's own guard against one lucky stretch.
 */
export function halvesVerdict(cell) {
    const a = cell?.A?.n ? cell.A.avg : null;
    const b = cell?.B?.n ? cell.B.avg : null;
    if (a == null || b == null) return null;
    if (a > 0 && b > 0) return { tone: 'good', text: 'Made money in both halves' };
    if (a <= 0 && b <= 0) return { tone: 'critical', text: 'Lost in both halves' };
    return { tone: 'warning', text: a <= 0 ? 'Lost in the 1st half' : 'Lost in the 2nd half' };
}

/** Follows grouped by day, newest first: [{ day, rows, n, booked, bookedN, open }]. */
export function followDays(follows = []) {
    const by = new Map();
    for (const f of follows) {
        const d = f?.day || '—';
        if (!by.has(d)) by.set(d, { day: d, rows: [], n: 0, booked: 0, bookedN: 0, open: 0 });
        const g = by.get(d);
        g.rows.push(f);
        g.n += 1;
        if (Number.isFinite(f.netPnl)) { g.booked += f.netPnl; g.bookedN += 1; }
        if (f.status === 'OPEN') g.open += 1;
    }
    for (const g of by.values()) g.rows.sort((x, y) => String(y.entryHm || '').localeCompare(String(x.entryHm || '')));
    return [...by.values()].sort((x, y) => String(y.day).localeCompare(String(x.day)));
}

/** How many follows each trigger has: { all, 'x1.2': n, … }. */
export function triggerCounts(follows = []) {
    const out = { all: follows.length };
    for (const f of follows) { const k = f?.trigger || 'stop'; out[k] = (out[k] || 0) + 1; }
    return out;
}
