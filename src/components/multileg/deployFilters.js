/**
 * The Deploy tab's card filters (user, 15-Dec-2026: "in multileg cards can we filter them for easy
 * view with types and consistency", after 25 commodity PAPER deployments joined ~70 index ones).
 *
 *   book         all | LIVE | PAPER | open                       (the filter the toolbar always had)
 *   type         all | a template key (short_straddle, …)
 *   market       all | index | commodity | crypto | u:<UNDERLYING>
 *   consistency  all | min60 | min50 | below50 | few            on the deployment's OWN booked trades
 *                tierA | tierB | tierC | tierNone              the Auto steadiness tier of its saved strategy
 *
 * Every figure is someone else's: consistency, win rate and the live check come from
 * GET /api/multileg/scorecard (backend logic/analytics/multilegScorecard.js, the Results →
 * Strategies card's own numbers); the tier from the saved strategy's optimizer.paperTier
 * (backend logic/multileg/paperTiers.js). This file only decides which cards show and in what order.
 * A card that lacks the figure a filter asks for is hidden, and the panel title counts the hidden.
 * PURE.
 */

/** Under this many booked trades a consistency score is noise: the card says "too few trades" instead. */
export const MIN_TRADES_FOR_CONSISTENCY = 10;

export const DEFAULT_DEPLOY_FILTERS = Object.freeze({ book: 'all', type: 'all', market: 'all', consistency: 'all' });

const MARKET_GROUPS = Object.freeze([
    { key: 'index', label: 'Index options (NSE/BSE)' },
    { key: 'commodity', label: 'Commodities (MCX)' },
    { key: 'crypto', label: 'Crypto (Delta)' },
]);

/** Which market a deployment trades, and its underlying as the cards write it. */
export function marketOf(symbol) {
    const s = String(symbol || '').toUpperCase();
    const group = s.startsWith('MCX:') ? 'commodity' : s.startsWith('DELTA:') ? 'crypto' : 'index';
    const underlying = s.replace(/^(NSE|BSE|MCX|DELTA)\s*:/, '').replace(/-INDEX$/, '') || '—';
    return { group, underlying };
}

/** The consistency bands, in the order the select lists them. */
export const CONSISTENCY_OPTIONS = Object.freeze([
    { key: 'min60', label: 'Steady: consistency ≥ 60', on: 'own' },
    { key: 'min50', label: 'Consistency ≥ 50 (the live check’s bar)', on: 'own' },
    { key: 'below50', label: 'Consistency < 50', on: 'own' },
    { key: 'few', label: `Too few trades to tell (< ${MIN_TRADES_FOR_CONSISTENCY})`, on: 'own' },
    { key: 'tierA', label: 'Auto tier A: every market + out-of-sample', on: 'tier' },
    { key: 'tierB', label: 'Auto tier B: one steadiness check', on: 'tier' },
    { key: 'tierC', label: 'Auto tier C: a tier-A copy on the mini', on: 'tier' },
    { key: 'tierNone', label: 'No Auto tier (saved by hand or before tiers)', on: 'tier' },
]);

/**
 * One deployment's consistency, as the card shows it.
 * @param {object|null} row  its scorecard row ({ trades, winRate, consistency:{score}, readiness })
 * @returns {{ band:'min60'|'fair'|'below50'|'few', score:number|null, trades:number, winRate:number|null, text:string }}
 */
export function consistencyOfRow(row) {
    const trades = Number(row?.trades) || 0;
    const raw = row?.consistency?.score;
    const score = trades >= MIN_TRADES_FOR_CONSISTENCY && Number.isFinite(Number(raw)) ? Math.round(Number(raw)) : null;
    const winRate = Number.isFinite(Number(row?.winRate)) && trades > 0 ? Math.round(Number(row.winRate)) : null;
    if (score == null) {
        return { band: 'few', score: null, trades, winRate, text: trades ? `too few trades to tell (${trades})` : 'no trades yet' };
    }
    const band = score >= 60 ? 'min60' : score >= 50 ? 'fair' : 'below50';
    return { band, score, trades, winRate, text: `consistency ${score}${winRate != null ? ` · win ${winRate}%` : ''} · ${trades} trades` };
}

/** Does one card pass the consistency select? */
function passesConsistency(key, c, tier) {
    switch (key) {
        case 'all': return true;
        case 'min60': return c.score != null && c.score >= 60;
        case 'min50': return c.score != null && c.score >= 50;
        case 'below50': return c.score != null && c.score < 50;
        case 'few': return c.score == null;
        case 'tierA': return tier === 'A';
        case 'tierB': return tier === 'B';
        case 'tierC': return tier === 'C';
        case 'tierNone': return !tier;
        default: return true;
    }
}

const isOpen = (d) => ['OPEN', 'ENTERING', 'EXITING'].includes(d?.position?.state);

/**
 * @param {object} ctx  { rowById: Map(id → scorecard row), tierById: Map(id → 'A'|'B'|'C') }
 */
export function passesDeployFilters(d, f = DEFAULT_DEPLOY_FILTERS, ctx = {}) {
    const book = f.book || 'all';
    if (book === 'open' ? !isOpen(d) : book !== 'all' && d.trade_mode !== book) return false;
    if (f.type && f.type !== 'all' && d.template !== f.type) return false;
    if (f.market && f.market !== 'all') {
        const m = marketOf(d.symbol);
        if (f.market.startsWith('u:') ? m.underlying !== f.market.slice(2) : m.group !== f.market) return false;
    }
    const id = String(d._id);
    const c = consistencyOfRow(ctx.rowById?.get(id) || null);
    return passesConsistency(f.consistency || 'all', c, ctx.tierById?.get(id) || null);
}

/**
 * What each select can offer, from the deployments there are, each with its count —
 * an option that would show nothing is not listed (the one selected always is).
 */
export function deployFilterOptions(deps = [], f = DEFAULT_DEPLOY_FILTERS, ctx = {}, templateName = (k) => k) {
    const types = new Map(), groups = new Map(), unders = new Map();
    for (const d of deps) {
        types.set(d.template, (types.get(d.template) || 0) + 1);
        const m = marketOf(d.symbol);
        groups.set(m.group, (groups.get(m.group) || 0) + 1);
        const u = unders.get(m.underlying) || { n: 0, group: m.group };
        u.n++; unders.set(m.underlying, u);
    }
    const cons = new Map();
    for (const o of CONSISTENCY_OPTIONS) cons.set(o.key, deps.filter((d) => passesConsistency(o.key, consistencyOfRow(ctx.rowById?.get(String(d._id)) || null), ctx.tierById?.get(String(d._id)) || null)).length);
    const keep = (key, n, sel) => n > 0 || key === sel;
    return {
        types: [...types.entries()].map(([key, n]) => ({ key, n, label: templateName(key) || key }))
            .sort((a, b) => b.n - a.n || String(a.label).localeCompare(String(b.label))),
        marketGroups: MARKET_GROUPS.filter((g) => keep(g.key, groups.get(g.key) || 0, f.market)).map((g) => ({ ...g, n: groups.get(g.key) || 0 })),
        underlyings: MARKET_GROUPS.map((g) => ({
            group: g.key, label: g.label,
            items: [...unders.entries()].filter(([, u]) => u.group === g.key).map(([key, u]) => ({ key: `u:${key}`, label: key, n: u.n }))
                .sort((a, b) => a.label.localeCompare(b.label)),
        })).filter((g) => g.items.length),
        consistency: CONSISTENCY_OPTIONS.filter((o) => keep(o.key, cons.get(o.key), f.consistency)).map((o) => ({ ...o, n: cons.get(o.key) })),
    };
}

/** How many of the four selects narrow the list (the Clear button shows when any does). */
export function activeDeployFilterCount(f = DEFAULT_DEPLOY_FILTERS) {
    return ['book', 'type', 'market', 'consistency'].filter((k) => f[k] && f[k] !== 'all').length;
}

/**
 * Sort keys for the cards. LIVE always first (real money on top), then the key;
 * a card without the figure (no trades yet) sinks, whichever key is chosen.
 */
export const DEPLOY_SORTS = Object.freeze([
    { k: 'state', label: 'Sort: state' },
    { k: 'mtm', label: 'Sort: MTM' },
    { k: 'pnl', label: 'Sort: total P&L' },
    { k: 'consistency', label: 'Sort: consistency' },
    { k: 'winrate', label: 'Sort: win %' },
    { k: 'name', label: 'Sort: name' },
]);

export function sortDeployments(list = [], sortKey = 'state', ctx = {}) {
    const c = (d) => consistencyOfRow(ctx.rowById?.get(String(d._id)) || null);
    const key = {
        state: (d) => (isOpen(d) ? 0 : d.status === 'ACTIVE' ? 1 : 2),
        mtm: (d) => -(d.position?.lastMtmRupees || 0),
        pnl: (d) => -(d.totals?.netPnl || 0),
        consistency: (d) => { const s = c(d).score; return s == null ? null : -s; },
        winrate: (d) => { const x = c(d); return x.winRate == null || x.trades < MIN_TRADES_FOR_CONSISTENCY ? null : -x.winRate; },
        name: (d) => String(d.name || ''),
    };
    const k = key[sortKey] || key.state;
    return [...list].sort((a, b) => {
        if ((a.trade_mode === 'LIVE') !== (b.trade_mode === 'LIVE')) return a.trade_mode === 'LIVE' ? -1 : 1;
        const ka = k(a), kb = k(b);
        if (ka == null || kb == null) return ka == null && kb == null ? 0 : ka == null ? 1 : -1;
        return typeof ka === 'string' ? ka.localeCompare(kb) : ka - kb;
    });
}
