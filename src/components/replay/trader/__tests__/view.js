/** The AI trader's state as the server sends it (backend logic/services/replayTrader/view.js), after two brains. */
const num = (value, def = value, o = {}) => ({ value, default: def, yours: value !== def, kind: 'number', min: 0, max: 1000, step: 1, ...o });
const bool = (value, def = value) => ({ value, default: def, yours: value !== def, kind: 'bool' });
const time = (value) => ({ value, default: value, yours: false, kind: 'time' });
const PLANS = [{ how: 'BUY', away: 0, wing: 0, next: false, sl: 15, tp: 25, trail: false, hold: 30 }, { how: 'BOTH', away: 1, wing: 1.5, next: false, sl: 40, tp: 0, trail: false, hold: 0 }];
export const FIELDS = () => ({
    markets: { value: ['NIFTY'], default: ['NIFTY'], yours: false, kind: 'list', options: ['NIFTY', 'SENSEX', 'CRUDEOIL'] }, plans: { value: PLANS, default: PLANS, yours: false, kind: 'plans' },
    capital: num(500000, 500000, { max: 1e9 }), brokerage: num(20), lots: num(2), lotsWild: num(1), wildShare: num(33), squareOffMin: num(20), staleSec: num(120), stopBufferPct: num(10), maxTakePct: num(25), depthCost: bool(true),
    every: num(10), from: time('09:20'), to: time('15:00'), mcxFrom: time('09:30'), mcxTo: time('22:30'), maxTrades: num(4), manage: bool(true), examMonths: num(12), firstMonths: num(24), learnEvery: num(50), sets: num(8), trees: num(60), depth: num(3),
    ideas: bool(true), ideaRestMin: num(5), lanes: num(0), readers: num(6), yieldTo: bool(true), quiet: bool(true), quietFrom: time('08:45'), quietTo: time('15:50'), cacheMb: num(30000, 30000, { max: 500000 }),
});
const exam = (o) => ({ days: 90, of: 248, mean: 120, low: -80, high: 320, sum: 10800, trades: 60, bp: 0.8, won: 34, lost: 20, maxDrawdown: 5200, ...o });
export const MARKET = (o = {}) => ({
    u: 'NIFTY', name: 'NIFTY 50', known: true, why: null, examFrom: '2025-12-30', study: { done: 98, of: 1785 }, exam: { done: 90, of: 248 }, left: { 'only one price a minute is stored': 3 }, skipped: 1, plays: [],
    failed: [{ day: '2024-01-05', why: 'the prices are broken', at: Date.parse('2026-12-31T06:00:00+05:30') }], refused: { 'The account could not carry the margin': 12 },
    practice: { of: 98, rows: [{ day: '2023-05-02', k: 98, brain: 2, net: -350.5, trades: 1 }, { day: '2021-02-01', k: 97, brain: 0, net: 0, trades: 0 }] },
    brains: [{ n: 1, at: 1, why: 'days', days: 40, bar: 2, ms: 300, early: null, wild: 1.1, left: { bp: 5.63, se: 2.41, net: 503, trades: 1 }, exam: exam({ mean: -40, low: -300, high: 220 }) }, { n: 2, at: 2, why: 'days', days: 96, bar: 0.5, ms: 900, early: { bar: 2, bp: 0.4, se: 0.15, closed: 31, used: true }, wild: 1.32, left: { bp: 1.2, se: 0.9, net: 90, trades: 0.7 }, exam: exam() }],
    verdict: { kind: 'luck', text: 'It makes ₹120 a day in the exam, which can still be luck.' },
    now: {
        n: 2, bar: 0.5, how: { sets: 8, trees: 60, depth: 3 }, early: { bar: 2, bp: 0.4, se: 0.15, closed: 31, used: true }, wild: 1.32,
        without: { size: { mean: 150, maxDrawdown: 6900, gain: -30, low: -70, high: 12, saved: 1700 }, hold: null }, guess: { median: -145, p95: 200, beaten: 0.9 }, stale: true, habit: { play: 1, study: 203, exam: 110, low: -10, high: 240, name: 'Sell the call and the put', exits: 'stop 40%, until the square-off', at: '11:10' },
        senses: [{ k: 'iv', name: 'Volatility priced in', share: 0.4 }, { k: 'tod', name: 'Time of day', share: 0.2 }], uses: [{ name: 'Sell the call and the put', exits: 'stop 40%, until the square-off', n: 60 }],
        days: [{ day: '2026-01-05', net: 1200, trades: 1 }, { day: '2026-01-06', net: -700, trades: 2 }, { day: '2026-01-07', net: 0, trades: 0 }],
    },
    ideas: { tried: 3, last: { at: Date.parse('2026-12-31T03:10:00+05:30'), how: { sets: 8, trees: 100, depth: 3 }, days: 90, bp: 0.2, t: 0.8, kept: false }, using: null }, ...o,
});
/** The long exam: `sat` of its three parts are done. */
export const LONG = (sat = 3) => {
    const year = (from, to, o) => ({ from, to, brain: `y${from}`, state: 'done', learned: 480, bar: 0.5, mean: 90, low: -60, high: 240, sum: 22320, maxDrawdown: 21000, days: 248, trades: 260, won: 140, lost: 90, ...o });
    const years = [year('2023-12-30', '2024-12-30', {}), year('2024-12-30', '2025-12-30', { learned: 730, mean: -45, low: -200, high: 110, sum: -11160 }), { ...year('2025-12-30', null, { learned: 96, brain: 2, mean: 120, sum: 10800, days: 90, trades: 60 }), newest: true }];
    return {
        of: 3, done: sat, all: sat === 3, from: '2023-12-30', days: 586, mean: 37, low: -52, high: 126, sum: 21960, maxDrawdown: 31400, trades: 580, won: 310, lost: 240, guess: { median: -130, p95: 25, beaten: 0.97 }, habit: { mean: 61, low: -60, high: 180, maxDrawdown: 30100 },
        years: years.map((y, k) => (k < sat - 1 || y.newest ? y : { from: y.from, to: y.to, days: y.days, state: k === sat - 1 ? 'now' : 'due' })), without: { size: { mean: 52, maxDrawdown: 39300, gain: -15, low: -40, high: 9, saved: 7900 }, hold: { mean: 21, maxDrawdown: 30100, gain: 16, low: -4, high: 37, saved: -1300 } },
    };
};
export const VIEW = (o = {}) => ({ on: false, refusal: null, wait: null, quietUntil: null, first: 40, perHour: null, doing: [], fields: FIELDS(), cache: { days: 188, bytes: 2e8 }, speed: { lanes: 8, auto: true, readers: 6 }, markets: [MARKET()], ...o });
