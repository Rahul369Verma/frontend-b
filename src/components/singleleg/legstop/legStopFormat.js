/**
 * legStopFormat — the leg-stop buys pages' words and numbers (pure; tested).
 *
 * The rule, its refusals, a strategy's state and every verdict come from the server in words
 * (backend logic/multileg/legStopLink.js). These only pick, add up per lot and line up for a table and a chart.
 *
 * ₹ PER LOT. Strategies can buy different sizes, so what compares them is one lot: each buy's net ÷ its lots.
 * PAPER and LIVE are never added together.
 */
import { inr, istDayLabel, istTime } from '../../viz/tokens.js';

export const WINDOWS = Object.freeze([
    { v: 7, label: '7 days' }, { v: 30, label: '30 days' }, { v: 90, label: '90 days' }, { v: 0, label: 'All' },
]);
export const windowWords = (days) => (days ? `last ${days} days` : 'since it began');
export const MODES = Object.freeze([
    { v: 'PAPER', label: 'PAPER', hint: 'Simulated buys at live prices' },
    { v: 'LIVE', label: 'LIVE', hint: 'Buys made with real money' },
]);
/** How many lines the comparison draws at once: the app has six series colours. */
export const MAX_LINES = 6;

const fin = (v) => v != null && v !== '' && Number.isFinite(Number(v));
const r2 = (v) => Math.round(v * 100) / 100;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const buysWord = (n) => plural(n, 'buy');

/** A state's tone (the server's) → the badge that shows it. */
export const toneLevel = (tone) => ({ live: 'info', ok: 'good', wait: 'warning', stop: 'critical' }[tone] || 'info');

/** A state's name on its badge; its sentence and what ends it come from the server beside it. */
const STATE_WORD = {
    holding: 'holding', off: 'off', 'source-gone': 'no source', 'source-off': 'source stopped', 'cannot-fire': 'cannot buy', 'engines-off': 'engines off', 'engine-stopped': 'engine stopped',
    'source-engine-stopped': 'multi-leg stopped', halted: 'halted', closed: 'market closed', 'before-open': 'waiting', done: 'done today', watching: 'watching',
};
export const stateWord = (key) => STATE_WORD[key] || key || '—';

/**
 * A strategy's key as a person reads it: 'leg_stop_buy_x12' → 'Leg-stop buy · 1.2×' (the server's own label for it,
 * backend legStopLink.STRATEGIES). Any other key is returned as it is.
 */
export function strategyLabel(key) {
    const m = /^leg_stop_buy_(?:x(\d)(\d)|stop)$/.exec(String(key ?? ''));
    return m ? `Leg-stop buy · ${m[1] ? `${m[1]}.${m[2]}×` : 'stop hit'}` : key;
}
export const isLegStopKey = (key) => /^leg_stop_buy_/.test(String(key ?? ''));

/**
 * GET /api/deployments holds the leg-stop buys too. The lists of candle strategies (deployments panel, backtest, combiner,
 * stop cap) take `own` and say how many they left out: a leg-stop buy has no candles, and its settings are on its own card.
 */
export function splitDeployments(list) {
    const all = Array.isArray(list) ? list : [];
    const own = all.filter((d) => !d?.link?.trigger);
    return { own, linked: all.length - own.length };
}
/** 'n leg-stop buys …', or null when there is none. */
export const leftOutWords = (n, where) => (n ? `${plural(n, 'leg-stop buy')} ${n === 1 ? 'is' : 'are'} ${where}` : null);

/** The badge of a leg-stop buy among the Live Positions. */
export const LEG_STOP_BADGE = Object.freeze({ txt: '👣 Leg-stop buy', cls: 'bg-indigo-800/40 text-indigo-200', desc: 'Bought on a signal of a multi-leg strategy; sells by its own target, stop or time' });

/** 'NSE:NIFTY26D1525900PE' → 'NIFTY 25900 PE'. */
export function optionName(symbol) {
    const s = String(symbol || '').replace(/^[A-Z]+:/, '');
    const m = /^([A-Z]+)\d{2}(?:[A-Z]{3}|[1-9OND]\d{2})(\d+(?:\.\d+)?)(CE|PE)$/.exec(s);
    return m ? `${m[1]} ${m[2]} ${m[3]}` : s || '—';
}

// ── the engines ──────────────────────────────────────────────────────────────

/** What about the engines stops every strategy here from buying, worst first: [{ level, text }]. */
export function engineNotes(engine) {
    if (!engine) return [];
    const out = [];
    if (engine.off) out.push({ level: 'warning', text: 'The trading engines are switched off on this server, so nothing buys here. Strategies you create are saved; they buy on the server where the engines run.' });
    else {
        if (!engine.running) out.push({ level: 'critical', text: 'The single-leg engine is stopped. Signals are recorded and not bought until you start it (button at the top of this page).' });
        if (!engine.sourceRunning) out.push({ level: 'critical', text: 'The multi-leg engine is not running, so no signal can come.' });
        if (engine.halted) {
            out.push({ level: 'critical', text: `The single-leg engine is halted (${engine.haltReason || 'no reason given'}): signals are kept, not bought, ${engine.haltActor === 'auto' ? 'until the next trading day or until you resume it' : 'until you resume it'}.` });
        }
    }
    if (engine.realOrdersOff) out.push({ level: 'info', text: `No real order leaves this server: ${engine.realOrdersOff}` });
    return out;
}

// ── settings ─────────────────────────────────────────────────────────────────

/** What it does, in one line: 'Buys 1 lot (65) when …'. */
export function buysLine(s) {
    const size = s.lotLimit?.lotSize;
    return `Buys ${plural(s.settings.lots, 'lot')}${size ? ` (${s.settings.lots * size})` : ''} when ${s.when}`;
}
export const sellsLine = (s) => `sells: ${s.settings.sells}`;

/** The choices of one part of the exit, for a select. */
export function exitOptions(grid) {
    return {
        tp: (grid?.tp || []).map((v) => ({ v, label: v == null ? 'none' : `+${Math.round(v * 100)}%` })),
        sl: (grid?.sl || []).map((v) => ({ v, label: v == null ? 'none' : `−${Math.round(v * 100)}%` })),
        maxMin: (grid?.maxMin || []).map((v) => ({ v, label: v == null ? 'none (to 15:10)' : `${v} min` })),
    };
}

/** The changed settings only, as the server takes them; {} when nothing changed. `draft` values are what the form holds. */
export function settingsPatch(s, draft) {
    const now = { name: s.name, exit: s.settings.exit, lots: s.settings.lots, until: s.settings.until, waitS: s.settings.waitS };
    const out = {};
    for (const k of Object.keys(now)) if (k in draft && draft[k] !== now[k]) out[k] = draft[k];
    return out;
}

// ── signals ──────────────────────────────────────────────────────────────────

/** '3 signals today: 2 bought, 1 not bought' — or that none came. */
export function signalsToday(sig) {
    const t = sig?.today;
    if (!t?.n) return 'No signal today';
    const rest = t.skipped + t.failed;
    const parts = [t.bought ? `${t.bought} bought` : null, rest ? `${rest} not bought` : null, t.waiting ? `${t.waiting} waiting` : null].filter(Boolean);
    return `${plural(t.n, 'signal')} today: ${parts.join(', ')}`;
}
export const SIGNAL_STATUS = Object.freeze({
    BOUGHT: { level: 'good', text: 'bought' }, SKIPPED: { level: 'warning', text: 'not bought' }, FAILED: { level: 'critical', text: 'failed' },
    ORDERED: { level: 'info', text: 'order sent' }, RECEIVED: { level: 'info', text: 'received' },
});

// ── results ──────────────────────────────────────────────────────────────────

/** One mode's results for one lot, or null when it has no closed buy with a P&L. */
export function lotResults(res) {
    if (!res || !res.n || !res.perLot) return null;
    const days = (res.daily || []).map((d) => ({ day: d.day, v: Number(d.perLot) || 0 }));
    let cum = 0, peak = 0, dd = 0;
    for (const d of days) { cum += d.v; peak = Math.max(peak, cum); dd = Math.min(dd, cum - peak); }
    const worst = days.length ? days.reduce((a, d) => (d.v < a.v ? d : a)) : null;
    return {
        n: res.n, noPnl: res.noPnl || 0, days: days.length, from: res.from, to: res.to,
        avg: res.perLot.avg, win: res.perLot.win, total: res.perLot.total, A: res.perLot.A, B: res.perLot.B, verdict: res.perLot.verdict,
        // the biggest fall from a high, day by day, and the worst single day: for one lot, like the rest of the row
        drawdown: r2(dd), worstDay: worst && worst.v < 0 ? { day: worst.day, net: worst.v } : null,
        pf: res.profitFactor == null ? (res.grossProfit > 0 ? Infinity : null) : Number(res.profitFactor),
        booked: res.totalPnL,
    };
}
export const pfWords = (pf) => (pf == null ? '—' : pf === Infinity ? '∞' : pf.toFixed(2));

/** The comparison's rows: one per strategy that exists, whether or not it has a result yet. */
export function compareRows(strategies, mode) {
    return (strategies || []).map((s) => ({ _key: s.id, id: s.id, s, r: lotResults(s.results?.[mode]) }));
}

export const SORTS = Object.freeze([
    { v: 'avg', label: '₹ a buy' }, { v: 'total', label: 'Total' }, { v: 'steady', label: 'Steadiest', hint: 'By the weaker half of its days: one good stretch does not put it first' },
]);
const sortKey = (r, by) => {
    if (!r) return null;
    if (by === 'total') return r.total;
    if (by === 'steady') return r.A?.n && r.B?.n ? Math.min(r.A.avg, r.B.avg) : -Infinity;
    return r.avg;
};
/** Best first; strategies with too few buys after those with enough, and those with none last. */
export function sortRows(rows, by, minN = 10) {
    const rank = (x) => (!x.r ? 2 : x.r.n < minN ? 1 : 0);
    return rows.map((x, i) => ({ x, i })).sort((a, b) => rank(a.x) - rank(b.x) || (a.x.r && b.x.r ? sortKey(b.x.r, by) - sortKey(a.x.r, by) : 0) || a.i - b.i).map((o) => o.x);
}

/**
 * Which one is better, in one honest sentence → { tone, text }. A strategy with fewer than `minN` buys is never called
 * the best, and the best of several that all lose is said to lose.
 */
export function bestSentence(rows, { minN = 10, mode = 'PAPER' } = {}) {
    const some = rows.filter((x) => x.r);
    if (!some.length) return { tone: 'muted', text: `No ${mode} buy has closed in this window yet, so there is nothing to compare.` };
    const enough = some.filter((x) => x.r.n >= minN);
    if (!enough.length) {
        const most = Math.max(...some.map((x) => x.r.n));
        return { tone: 'warning', text: `Too early to say which is better: the most any one has is ${buysWord(most)}, and under ${minN} is mostly luck.` };
    }
    const top = enough.reduce((a, x) => (x.r.avg > a.r.avg ? x : a));
    const has = `${inr(top.r.avg, { sign: true, dp: 0 })} a buy per lot over ${buysWord(top.r.n)}`;
    const thin = some.length - enough.length;
    const rest = thin ? ` ${plural(thin, 'other')} ${thin === 1 ? 'has' : 'have'} under ${minN} buys and ${thin === 1 ? 'is' : 'are'} not ranked.` : '';
    if (!(top.r.avg > 0)) {
        // only those with enough buys are judged: one with fewer may stand in profit beside this sentence
        const text = enough.length === 1
            ? `The only one with ${minN} or more buys loses money so far: “${top.s.name}”, ${has}.`
            : `${enough.length === 2 ? 'Both' : `All ${enough.length}`} with ${minN} or more buys lose money so far. The least bad is “${top.s.name}”, ${has}.`;
        return { tone: 'critical', text: `${text}${rest}` };
    }
    const both = top.r.A?.n && top.r.B?.n && top.r.A.avg > 0 && top.r.B.avg > 0;
    return {
        tone: both ? 'good' : 'warning',
        text: `Best so far: “${top.s.name}”, ${has}. ${both ? 'Both halves of its days made money.' : 'Only one half of its days made money, so this can still be luck.'}${rest}`,
    };
}

// ── the chart ────────────────────────────────────────────────────────────────

export const LETTERS = 'ABCDEF';
/**
 * Which strategies are drawn, each with its own slot (colour and letter). A strategy keeps its slot while it is drawn;
 * a new one takes the lowest free slot; at most `max`. So hiding one never repaints the others.
 * @param {Object<string, number>} cur  { id: slot }
 */
export function toggleSlot(cur, id, max = MAX_LINES) {
    if (id in cur) { const next = { ...cur }; delete next[id]; return next; }
    const used = new Set(Object.values(cur));
    for (let i = 0; i < max; i++) if (!used.has(i)) return { ...cur, [id]: i };
    return cur;
}
/**
 * Which are drawn before anyone ticks: a strategy's slot is its place in the page's own order (when it was created), so a
 * strategy that gets its first result later does not repaint the others. Those past the sixth take the slots left free.
 */
export function firstSlots(rows, max = MAX_LINES) {
    const out = {};
    rows.slice(0, max).forEach((x, i) => { if (x.r) out[x.id] = i; });
    const free = Array.from({ length: max }, (_, i) => i).filter((i) => !Object.values(out).includes(i));
    for (const x of rows.slice(max)) if (x.r && free.length) out[x.id] = free.shift();
    return out;
}

const shortDay = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
/**
 * Running total for one lot, one row per day anything was closed. A line starts at ₹0 on the row before its first day,
 * and stays level on days it closed nothing. `lines`: [{ key, daily:[{day, perLot}] }].
 */
export function curveRows(lines) {
    const days = [...new Set(lines.flatMap((l) => (l.daily || []).map((d) => d.day)))].sort();
    if (!days.length) return [];
    const rows = [{ day: null, label: 'start' }, ...days.map((day) => ({ day, label: shortDay(day) }))];
    for (const l of lines) {
        const by = new Map((l.daily || []).map((d) => [d.day, Number(d.perLot) || 0]));
        const first = days.findIndex((d) => by.has(d));
        if (first < 0) continue;
        let cum = 0;
        rows[first][l.key] = 0;                        // rows are one ahead of days: this is the row before its first
        for (let i = first; i < days.length; i++) { cum += by.get(days[i]) || 0; rows[i + 1][l.key] = r2(cum); }
    }
    return rows;
}
/** Letters at the lines' ends: how many steps each moves right so two that end close together do not overlap. */
export function endSteps(rows, keys, gap = 0.06) {
    const last = rows[rows.length - 1] || {};
    const all = rows.flatMap((r) => keys.map((k) => r[k])).filter(fin);
    const range = Math.max(1, Math.max(0, ...all) - Math.min(0, ...all));
    const ends = keys.filter((k) => fin(last[k])).map((k) => ({ k, v: last[k] })).sort((a, b) => b.v - a.v);
    const out = {};
    ends.forEach((e, i) => { const p = ends[i - 1]; out[e.k] = p && (p.v - e.v) / range < gap ? out[p.k] + 1 : 0; });
    return out;
}

// ── evidence ─────────────────────────────────────────────────────────────────

/** { from, to } → 'Tue 15 Sep → Wed 23 Dec', or null. */
export const periodWords = (p) => (p?.from ? `${istDayLabel(p.from, { year: false })} → ${istDayLabel(p.to, { year: false })}` : null);

/** One source of evidence in words, or that it has none. `s` = { n, avg, win, A, B, control }. */
export function evidenceWords(s) {
    if (!s || !s.n) return null;
    const halves = s.A?.n && s.B?.n ? `1st half ${inr(s.A.avg, { sign: true, dp: 0 })}, 2nd half ${inr(s.B.avg, { sign: true, dp: 0 })}` : null;
    const ctl = fin(s.control) ? `buying with no trigger ${inr(s.control, { sign: true, dp: 0 })}` : null;
    return { avg: s.avg, head: `a buy, ${Math.round((s.win || 0) * 100)}% win, ${buysWord(s.n)}`, tail: [halves, ctl].filter(Boolean).join('; ') || null };
}

// ── creating ─────────────────────────────────────────────────────────────────

/** What came back from a create, for the toast and the dialog: { ok, text, refused:[{trigger, why}] }. */
export function createWords(res) {
    const n = res?.created?.length || 0, refused = res?.refused || [];
    const text = n ? `Created ${plural(n, 'leg-stop buy')} on PAPER` : `Nothing was created: ${res?.error || refused.map((r) => r.why).join('; ') || 'no reason given'}`;
    return { ok: n > 0, text, refused };
}

/** Is this open position a PAPER leg-stop buy? It is a record: the account's boxes and limits leave it out, as the server does. */
export const isPaperRecord = (pos) => !!pos?.link && pos.mode !== 'LIVE';
/** Open positions' P&L → { total, paper, n }: the account's own, and the PAPER leg-stop buys beside it, never added in. */
export function openTotals(positions) {
    const out = { total: 0, paper: 0, n: 0 };
    for (const p of positions || []) {
        if (isPaperRecord(p)) { out.n++; out.paper += Number(p.pnl) || 0; } else out.total += Number(p.pnl) || 0;
    }
    return out;
}

// ── its own page (pages/StrategyDetail.jsx) ──────────────────────────────────

/** Which results a stored trade belongs to: real money, or the simulation (the server's rule: only `isPaper: false` is LIVE). */
export const bookOf = (t) => (t?.isPaper === false ? 'LIVE' : 'PAPER');
export function booksOf(trades) {
    const out = { PAPER: 0, LIVE: 0 };
    for (const t of trades || []) if (t.entry_failed !== true) out[bookOf(t)]++;
    return out;
}
/** What the page shows first: what you picked, else LIVE for a strategy that has traded real money and is LIVE now. */
export function bookShown(picked, books, mode) {
    if (MODES.some((m) => m.v === picked)) return picked;
    return books.LIVE && (mode === 'LIVE' || !books.PAPER) ? 'LIVE' : 'PAPER';
}
/**
 * One mode's trades, as the server's results count them → { rows, failed, noPnl }: a buy order that never filled is not
 * a trade, and a sale saved without a P&L is not ₹0. Both are counted here and said on the page.
 */
export function bookTrades(trades, book) {
    const out = { rows: [], failed: 0, noPnl: 0 };
    for (const t of trades || []) {
        if (bookOf(t) !== book) continue;
        if (t.entry_failed === true) out.failed++;
        else if (t.status === 'CLOSED' && ![t.net_pnl, t.netPnl, t.pnl].some(fin)) out.noPnl++;
        else out.rows.push(t);
    }
    return out;
}
/** Signals in one line: '41 signals: 33 bought, 8 not bought', or null. `c` = the server's counts. */
export function signalsLine(c) {
    if (!c?.n) return null;
    const rest = (c.skipped || 0) + (c.failed || 0);
    return `${plural(c.n, 'signal')}: ${[`${c.bought || 0} bought`, rest ? `${rest} not bought` : null, c.waiting ? `${c.waiting} waiting` : null].filter(Boolean).join(', ')}`;
}

/** One option it holds, short: which, at what price, since when. */
export const openText = (o) => `${optionName(o.symbol)} at ₹${Number(o.entryPrice).toFixed(2)}, bought ${istTime(o.entryTime)}`;

/** The panel's one line while it is folded. */
export function panelSummary(o) {
    if (!o) return null;
    const list = o.strategies || [];
    if (!list.length) return 'None yet: buy the option a multi-leg strategy is losing on, as its own strategy';
    const on = list.filter((s) => s.isActive).length, live = list.filter((s) => s.mode === 'LIVE').length;
    const holding = list.reduce((a, s) => a + (s.open?.length || 0), 0), today = list.reduce((a, s) => a + (s.signals?.today?.n || 0), 0);
    return [`${plural(list.length, 'strategy', 'strategies')}, ${on} on`, live ? `${live} LIVE` : 'all PAPER', holding ? `holding ${plural(holding, 'option')}` : null, today ? `${plural(today, 'signal')} today` : null].filter(Boolean).join(' · ');
}

// ── the multi-leg strategy's side of the link ────────────────────────────────

/** GET /links → a Map: multi-leg strategy id → its leg-stop buys. */
export function linksBySource(links) {
    const by = new Map();
    for (const l of links || []) by.set(l.sourceId, [...(by.get(l.sourceId) || []), l]);
    return by;
}
/** Its leg-stop buys on the multi-leg strategy's card: { text, title, live } or null when it has none. */
export function linksChip(list) {
    if (!list?.length) return null;
    const live = list.filter((l) => l.mode === 'LIVE').length, on = list.filter((l) => l.isActive).length;
    return {
        live: live > 0,
        text: [`🔗 ${plural(list.length, 'leg-stop buy')}`, live ? `${live} LIVE` : null, on ? null : 'off'].filter(Boolean).join(' · '),
        title: `Buys the options this strategy is losing on, in the single-leg engine, as ${list.length === 1 ? 'a strategy of its own' : 'strategies of their own'}:\n${list.map((l) => `${l.name}: ${l.mode}${l.isActive ? '' : ', off'}`).join('\n')}`,
    };
}
