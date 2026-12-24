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

// ── per strategy (23-Dec-2026: "in results for each strategy it should show the results and best strategy
//    in each study and what timeframe and how can we make profit") ───────────────────────────────────────

/** The verdict's chip tone (the words come from the server: logic/multileg/legStopFollow.js verdictOf). */
export function verdictTone(key) {
    return { 'worth-testing': 'good', mixed: 'warning', loses: 'critical', thin: 'muted', none: 'muted' }[key] || 'muted';
}

/** How long a way of selling holds the option: 'up to 30 min', 'to 15:10'. From a grid row or key. */
export function holdText(g) {
    const t = g && typeof g === 'object' ? g.maxMin : String(g || '').split('|')[2];
    if (t == null || t === 'eod') return 'to 15:10 at most';
    const m = typeof t === 'number' ? t : Number(String(t).replace('m', ''));
    return Number.isFinite(m) ? `up to ${m} min` : 'to 15:10 at most';
}

/** The time-of-day bucket that did best under the best way of selling (≥ `minN` buys), else null. */
export function bestTimeOf(byTime, { minN = 3 } = {}) {
    const rows = Object.entries(byTime || {})
        .map(([bucket, v]) => ({ bucket, s: v?.best?.n ? v.best : v?.booked }))
        .filter((r) => r.s && r.s.n >= minN && Number.isFinite(r.s.avg));
    if (!rows.length) return null;
    return rows.sort((a, b) => b.s.avg - a.s.avg)[0];
}

/**
 * The past-data answer for one trigger of one strategy, in one sentence:
 * 'Buy when its stop-loss fires, sell at +20% target · −15% stop · max 60 min: +₹410 a buy, 66% win (1st half
 * +₹380, 2nd half +₹440; buying with no trigger −₹50).'
 */
export function howToProfit(trigger, best) {
    if (!best || !best.all?.n) return null;
    const when = trigger === 'stop' ? 'when its stop-loss fires' : `when a sold option is up ${Math.round((Number(String(trigger).slice(1)) - 1) * 100)}% (${String(trigger).slice(1)}×)`;
    const halves = best.A?.n && best.B?.n ? `1st half ${inr(best.A.avg, { sign: true })}, 2nd half ${inr(best.B.avg, { sign: true })}` : null;
    const ctl = Number.isFinite(best.control) ? `buying with no trigger ${inr(best.control, { sign: true })}` : null;
    const extra = [halves, ctl].filter(Boolean).join('; ');
    return `Buy that option ${when}, sell at ${gridLabel(best.key)}: ${inr(best.all.avg, { sign: true })} a buy, ${Math.round((best.all.win || 0) * 100)}% win over ${best.all.n}${extra ? ` (${extra})` : ''}.`;
}

/**
 * A Deploy card's chip from its row of GET /multileg/follows/by-deployment → { text, title, tone } or null
 * (nothing to say: no follow, no skip, no study section).
 */
export function followChip(row, { days = 30, bookedLabel = 'the booked exit' } = {}) {
    if (!row) return null;
    const L = row.live || {};
    const S = row.study || null;
    if (!L.follows && !(L.skipped?.total) && !S) return null;
    const closedN = L.booked?.n || 0;
    const money = closedN ? ` ${inr(L.booked.total, { sign: true })}` : '';
    const text = L.follows ? `👣 ${L.follows} follow${L.follows === 1 ? '' : 's'}${money}` : S ? '👣 follow: past data' : `👣 ${L.skipped.total} not followed`;
    const lines = [
        'Leg-stop follow (PAPER test): when an option this strategy sold was losing, the test bought that same option on paper (1 lot). No order is ever sent.',
        `Last ${days} days: ${L.follows || 0} paper buy${L.follows === 1 ? '' : 's'}${L.joined ? ` (${L.joined} joined another strategy's buy)` : ''}${L.open ? `, ${L.open} being followed now` : ''}${L.unclosed ? `, ${L.unclosed} never closed (engine off at 15:10)` : ''}.`,
        closedN ? `Booked (${bookedLabel}): ${inr(L.booked.total, { sign: true })} over ${closedN} (${inr(L.booked.avg, { sign: true })} a buy, ${Math.round((L.booked.win || 0) * 100)}% win).` : null,
        L.results ? `Like a backtest: profit factor ${pfText(L.results)} · max drawdown ${inr(L.results.maxDrawdownRupees)} · consistency ${Number.isFinite(L.results.consistency?.score) ? Math.round(L.results.consistency.score) : '—'}.` : null,
        S?.steady ? `Steady on past data: ${triggerShort(S.steady.trigger)} sold at ${S.steady.label}: ${inr(S.steady.results?.totalPnL, { sign: true })} over ${S.steady.results?.totalTrades} buys, money in both halves.` : null,
        L.best ? `Best way to sell so far: ${L.best.label} → ${inr(L.best.avg, { sign: true })} a buy over ${L.best.n} (${L.best.verdict?.text || ''}).` : null,
        S?.best ? `Past data: ${howToProfit(S.best.trigger, S.best)} ${S.best.verdict?.text ? `Verdict: ${S.best.verdict.text}.` : ''}` : null,
        L.skipped?.total ? `Not followed: ${L.skipped.total} (open Results → Leg-stop follow for the reasons).` : null,
        'Click: this strategy\'s leg-stop follow results.',
    ];
    const tone = !closedN ? 'muted' : L.booked.total > 0 ? 'good' : 'critical';
    return { text, title: lines.filter(Boolean).join('\n'), tone };
}

const istToday = () => new Date(Date.now() + 330 * 60e3).toISOString().slice(0, 10);
const lagText = (s) => (Number(s) >= 60 ? `${Math.round(Number(s) / 60)} min` : `${Math.round(Number(s) || 0)} s`);

/** Whose buy a strategy's follow row is, in words (a row of GET /multileg/follows/by-deployment's `follows`). */
export function roleText(f) {
    if (!f) return '—';
    const first = f.firstName || 'the first strategy';
    if (f.role === 'first') return f.others ? `opened it (${f.others} other strateg${f.others === 1 ? 'y' : 'ies'} reached it too)` : 'opened it';
    if (f.sameBuy) return `same buy as ${first} (${lagText(f.lagS)} later)`;
    if (f.priced) return `its own buy, ${lagText(f.lagS)} after ${first}`;
    if (f.tracking !== false) return `its own buy, ${lagText(f.lagS)} after ${first}: priced when the day closes`;
    return `not priced: ${f.why || 'no reason recorded'}`;
}

/** A strategy's follow row's state: closed, open today, or an earlier day never closed. */
export function buyState(f, today = istToday()) {
    if (!f) return '—';
    if (f.tracking === false) return 'day closed';
    if (String(f.day) < today) return 'never closed (engine off at 15:10)';
    return f.status === 'OPEN' ? 'open' : 'booked · tracking to 15:10';
}

/**
 * Which strategy did best: Results → Leg-stop follow's table order. 'buys' keeps the server's (most new buys,
 * then most past-data follows). 'booked' = the booked total of the new buys. 'past' ranks as the study picks a
 * strategy's best: at least `minN` buys first, then the weaker half of its best way to sell, then its average.
 * 'steady' = where its past-data money was steady (the server's study.steady): the most consistent, then the most
 * money. A row with nothing to rank by goes last, in the server's order.
 */
export function sortStrategies(rows, by, minN = 10) {
    if (by !== 'booked' && by !== 'past' && by !== 'steady') return rows;
    const num = (v) => (Number.isFinite(v) ? v : -Infinity);
    const keyOf = by === 'booked'
        ? (r) => (r.live?.booked?.n ? [num(r.live.booked.total)] : null)
        : by === 'steady'
            ? (r) => { const s = r.study?.steady; return s ? [num(s.consistency), num(s.results?.totalPnL)] : null; }
            : (r) => { const b = r.study?.best; return b ? [(b.all?.n || 0) >= minN ? 1 : 0, num(b.worseHalf), num(b.all?.avg)] : null; };
    return rows.map((r, i) => ({ r, i, k: keyOf(r) })).sort((a, b) => {
        if (!a.k || !b.k) return a.k ? -1 : b.k ? 1 : a.i - b.i;
        for (let j = 0; j < a.k.length; j++) if (a.k[j] !== b.k[j]) return b.k[j] > a.k[j] ? 1 : -1;
        return a.i - b.i;
    }).map((x) => x.r);
}

// ── the booked exit per trigger, and the detailed tables (23-Dec-2026: "make the booked exit a setting per
//    trigger … a detailed table how many trades win rate everything which single leg backtester gives") ──

/** A trigger's booked exit in words: the setting the server sent (rule.booked), else the single old exit. */
export function bookedLabelOf(rule, trigger) {
    const b = rule?.booked?.[trigger];
    if (b?.label) return b.label;
    return rule?.exits?.[rule?.bookedExit] || rule?.bookedExit || 'the booked exit';
}

/** One label when every trigger is booked the same way, else 'the exit set for each trigger'. */
export function bookedSummaryLabel(rule) {
    const keys = (rule?.triggers || []).map((t) => t.key);
    const labels = [...new Set(keys.map((k) => bookedLabelOf(rule, k)))];
    return labels.length === 1 ? labels[0] : 'the exit set for each trigger';
}

/** A grid exit's key from its parts (the backend's legStopFollow.keyOfSpec): { tp: 0.15, sl: null, maxMin: 60 } → 'tp15|sl—|60m'. */
export function keyOfParts({ tp = null, sl = null, maxMin = null } = {}) {
    return `${tp == null ? 'tp—' : `tp${Math.round(tp * 100)}`}|${sl == null ? 'sl—' : `sl${Math.round(sl * 100)}`}|${maxMin == null ? 'eod' : `${maxMin}m`}`;
}

/** 'tp15|sl—|60m' → { tp: 0.15, sl: null, maxMin: 60 }. */
export function partsOfKey(key) {
    const [tp, sl, t] = String(key || '').split('|');
    const n = (x, p) => (x && x.startsWith(p) && x !== `${p}—` && Number.isFinite(Number(x.slice(p.length))) ? Number(x.slice(p.length)) / 100 : null);
    const m = /^(\d+)m$/.exec(t || '');
    return { tp: n(tp, 'tp'), sl: n(sl, 'sl'), maxMin: m ? Number(m[1]) : null };
}

/** The study's compact cell for one exit, [n, avg, win, 1st-half avg, its n, 2nd-half avg, its n] → { all, A, B } or null. */
export function gridCell(a) {
    if (!Array.isArray(a) || !a[0]) return null;
    return { all: { n: a[0], avg: a[1], win: a[2] }, A: { n: a[4] || 0, avg: a[3] }, B: { n: a[6] || 0, avg: a[5] } };
}

/** A detailed-table row's special roles in words (a plain recorded exit has none). */
const ROLE_WORDS = { asBooked: 'as booked', setting: 'your setting', booked: 'booked in the study', best1: 'best', best2: '2nd best', best3: '3rd best' };
export function roleWords(roles = []) {
    return (roles || []).filter((r) => ROLE_WORDS[r]).map((r) => ROLE_WORDS[r]);
}

/** Profit factor as the single-leg results write it: '∞' when nothing lost (the server's JSON turns ∞ into null), '—' with no trade. */
export function pfText(r) {
    if (!r) return '—';
    if (r.profitFactor == null) return r.grossProfit > 0 ? '∞' : '—';
    return Number(r.profitFactor).toFixed(2);
}

// Where the money was steady is the server's list (backend legStopFollow.steadyOf): the page only shows it.
