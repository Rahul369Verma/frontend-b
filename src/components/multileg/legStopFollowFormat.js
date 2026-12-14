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
