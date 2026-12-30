/**
 * What GET /api/leg-stop-strategies answers, for the tests only (never imported by the app). Same keys as the server's
 * own answer (backend logic/services/legFollowStrategies.js overview/strategyView), small numbers a reader can add up.
 */
export const EOD15 = 'tp15|sl—|eod', M60 = 'tp—|sl—|60m', M30 = 'tp—|sl—|30m';

export const RULE = {
    triggers: [
        { trigger: 'x1.2', name: 'leg_stop_buy_x12', label: 'Leg-stop buy · 1.2×', short: '1.2×', when: 'a sold leg reaches 1.2× its sold price' },
        { trigger: 'x1.3', name: 'leg_stop_buy_x13', label: 'Leg-stop buy · 1.3×', short: '1.3×', when: 'a sold leg reaches 1.3× its sold price' },
        { trigger: 'x1.4', name: 'leg_stop_buy_x14', label: 'Leg-stop buy · 1.4×', short: '1.4×', when: 'a sold leg reaches 1.4× its sold price' },
        { trigger: 'stop', name: 'leg_stop_buy_stop', label: 'Leg-stop buy · stop hit', short: 'the stop', when: 'a sold leg hits its stop and is bought back' },
    ],
    grid: { tp: [0.05, 0.1, 0.15, 0.2, 0.3, 0.5, null], sl: [0.1, 0.15, 0.2, 0.25, null], maxMin: [5, 10, 15, 30, 60, null] },
    defaultExit: EOD15, defaultSells: '+15% target, by 15:10', booked: { 'x1.2': EOD15, 'x1.3': EOD15, 'x1.4': EOD15, stop: EOD15 }, capital: 100000, minN: 10,
    lots: { min: 1, max: 500 }, buyWaitS: { def: 60, min: 10, max: 300 }, buyUntil: { def: '15:00', min: '09:30', max: '15:00' },
    hours: { firstEntry: '09:15', lastEntry: '15:00', dayEnd: '15:10' },
};
export const ENGINE = { off: false, running: true, sourceRunning: true, halted: false, haltReason: null, haltActor: null, realOrdersOff: null };
const SELLS = { [EOD15]: '+15% target, by 15:10', [M60]: 'after 60 min', [M30]: 'after 30 min' };
const VERDICT = { thin: 'too few to judge (10 needed)', loses: 'loses money', 'worth-testing': 'made money in both halves' };

/** One mode's results from its days: [['2026-12-21', netForOneLot, buys?], …]. `lots`: what it traded. */
export function results(days, { lots = 1, win = 0.5, verdict = 'thin' } = {}) {
    const daily = days.map(([day, v, n = 1]) => ({ day, n, net: v * lots, perLot: v }));
    const n = daily.reduce((a, d) => a + d.n, 0), total = daily.reduce((a, d) => a + d.perLot, 0);
    const mid = Math.ceil(daily.length / 2);
    const half = (list) => { const m = list.reduce((a, d) => a + d.n, 0), t = list.reduce((a, d) => a + d.perLot, 0); return { n: m, avg: m ? t / m : null, win, total: t }; };
    const up = daily.reduce((a, d) => a + Math.max(0, d.net), 0), down = daily.reduce((a, d) => a + Math.max(0, -d.net), 0);
    return {
        totalTrades: n, winRate: win * 100, totalPnL: total * lots, avgPnL: (total * lots) / n, profitFactor: down ? Math.round((up / down) * 100) / 100 : null, grossProfit: up, grossLoss: down,
        n, noPnl: 0, days: daily.length, from: daily[0]?.day, to: daily.at(-1)?.day,
        perLot: { n, avg: Math.round((total / n) * 100) / 100, win, total, A: half(daily.slice(0, mid)), B: half(daily.slice(mid)), verdict: { key: verdict, text: VERDICT[verdict] } },
        daily, byExit: null,
    };
}
export const evidence = (over) => ({
    study: { n: 739, avg: 307, win: 0.47, total: 226873, A: { n: 369, avg: 551 }, B: { n: 370, avg: 136 }, control: 12, verdict: { key: 'worth-testing', text: VERDICT['worth-testing'] } },
    own: null, record: null, period: { ranAt: '2026-12-23T16:00:00.000Z', from: '2026-09-15', to: '2026-12-23', days: 66, halves: null }, recordPeriod: null, needsStudy: false, ...over,
});
const NO_SIGNALS = { n: 0, bought: 0, skipped: 0, failed: 0, waiting: 0, reasons: [], today: { n: 0, bought: 0, skipped: 0, failed: 0, waiting: 0, reasons: [] }, last: [] };

/** One strategy. `trigger`, `exit`, `lots`, `mode` shape it; anything else is laid over. */
export function strategy(id, { trigger = 'stop', exit = EOD15, lots = 1, mode = 'PAPER', source = 'src-live', name, settings = {}, ...over } = {}) {
    const t = RULE.triggers.find((x) => x.trigger === trigger);
    return {
        id, name: name || `nifty → buy at ${t.short} (${SELLS[exit]})`, strategyName: t.name, symbol: 'NSE:NIFTY50-INDEX', trigger, label: t.label, short: t.short, when: t.when,
        isActive: true, mode, createdAt: '2026-11-21T04:00:00.000Z', updatedAt: '2026-12-23T04:00:00.000Z',
        source: { id: source, name: source === 'src-live' ? 'nifty straddle (LIVE)' : 'sensex straddle (PAPER)', mode: source === 'src-live' ? 'LIVE' : 'PAPER', status: 'ACTIVE', exists: true },
        settings: { exit, sells: SELLS[exit], lots, until: '15:00', waitS: 60, ...settings, set: { exit: exit !== EOD15, lots: lots !== 1, until: false, waitS: false, ...settings.set } },
        lotLimit: { known: true, maxLots: 27, lotSize: 65, freezeQty: 1755, note: null }, canFire: { can: true, text: null }, livePair: null,
        state: { key: 'watching', tone: 'ok', text: 'Watching “nifty straddle (LIVE)”', until: `buys when ${t.when}` },
        open: [], lost: 0, results: { PAPER: null, LIVE: null }, failedOrders: 0, truncated: false, signals: NO_SIGNALS, evidence: evidence(), canary: null, ...over,
    };
}
export const signal = (id, over) => ({
    id, at: '2026-12-24T05:55:07.000Z', day: '2026-12-24', symbol: 'NSE:NIFTY26D2925650CE', right: 'CE', strike: 25650, trigger: 'stop', mode: 'PAPER', status: 'BOUGHT', reason: null,
    legEntry: 84, legStopX: 1.5, stopFill: 125.6, sourceMode: 'LIVE', quote: { bid: 125.7, ask: 126, ltp: 125.9 }, entryPrice: 126, quantity: 65, tradeId: `t-${id}`, ...over,
});

const PAIR = (x) => `“nifty straddle (LIVE)” is LIVE and still holds the sold leg when it reaches ${x}: every LIVE buy would be refused`;
export function source(id, { strategies = [], ...over } = {}) {
    const live = id === 'src-live';
    return {
        id, name: live ? 'nifty straddle (LIVE)' : 'sensex straddle (PAPER)', symbol: live ? 'NSE:NIFTY50-INDEX' : 'BSE:SENSEX-INDEX', mode: live ? 'LIVE' : 'PAPER', status: 'ACTIVE', template: 'short_straddle',
        covered: true, why: null, legStops: [{ x: 1.4, when: 'the other days' }],
        triggers: RULE.triggers.map((t) => {
            const can = t.trigger !== 'x1.4';                       // its leg stop is 1.4×, so 1.4× can never be reached first
            return {
                trigger: t.trigger, can, text: can ? null : 'its leg stop is 1.4×, so a leg is bought back before it goes past 1.4×', exit: EOD15,
                livePair: live && t.trigger !== 'stop' ? PAIR(t.short) : null,
                strategies: strategies.filter((s) => s.source.id === id && s.trigger === t.trigger).map((s) => ({ id: s.id, name: s.name, exit: s.settings.exit, mode: s.mode, isActive: s.isActive })),
            };
        }),
        book: strategies.some((s) => s.source.id === id) ? { since: '2026-11-25T04:00:00.000Z', PAPER: null, LIVE: null } : null, ...over,
    };
}
export const UNCOVERED = { ...source('src-btc', {}), name: 'btc straddle (PAPER)', symbol: 'DELTA:BTCUSD', mode: 'PAPER', covered: false, why: 'leg-stop buys cover NSE and BSE index options only' };

export function overview({ strategies = [], sources = null, engine = {}, ...over } = {}) {
    return {
        at: '2026-12-24T06:00:00.000Z', days: 30, tradingDay: true, engine: { ...ENGINE, ...engine }, rule: RULE,
        study: { ranAt: '2026-12-23T16:00:00.000Z', from: '2026-09-15', to: '2026-12-23', hasGrid: true },
        studyJob: { running: false, startedAt: null, progress: null, error: null, finishedAt: null },
        strategies, sources: sources || [source('src-live', { strategies }), source('src-paper', { strategies }), UNCOVERED], ...over,
    };
}

/** GET /preview for the ticked choices ([{ trigger, exit, lots }]); `rows`: what to change, by trigger. */
export function preview(choices, { rows = {} } = {}) {
    return {
        source: source('src-live'), lotLimit: { known: true, maxLots: 27, lotSize: 65, freezeQty: 1755, note: null },
        rows: choices.map((c) => ({
            trigger: c.trigger, exit: c.exit, sells: SELLS[c.exit] || c.exit, lots: c.lots, name: `nifty → buy at ${c.trigger} (${SELLS[c.exit] || c.exit})`, refusal: null, canFire: { can: true, text: null }, livePair: null,
            evidence: evidence(),
            hints: { best: [{ exit: M60, sells: SELLS[M60], n: 739, avg: 307, win: 0.47, total: 226873, A: { n: 369, avg: 551 }, B: { n: 370, avg: 136 }, control: 12, verdict: { key: 'worth-testing', text: '' } }], byTime: [{ from: '09:20', to: '10:30', n: 210, avg: 88 }, { from: '13:30', to: '15:00', n: 108, avg: -212 }], bookedSells: SELLS[EOD15] },
            ...rows[c.trigger],
        })),
    };
}
