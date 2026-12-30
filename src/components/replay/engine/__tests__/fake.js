/** A hand-made day for the engine's tests: the shape of an opened pack (pack.js) without the bytes. */
export const T0 = Date.parse('2024-06-04T09:15:00+05:30');
const A = (n, x, d = 0) => { const a = new Int32Array(n).fill(d); if (x) for (let i = 0; i < n; i++) a[i] = Math.round((typeof x === 'function' ? x(i) : x[Math.min(i, x.length - 1)]) * 100); return a; };

/** One symbol from rupee prices: c (array or function of the slot); o, h, l default to a straight path between closes. */
export function sym(meta, n, { c, o, h, l, v = 1000, bid, ask, bq, aq, min = {} }) {
    const C = A(n, c), prev = (i) => (i ? C[i - 1] : C[0]);
    const O = o ? A(n, o) : Int32Array.from(C, (_, i) => prev(i));
    const H = h ? A(n, h) : Int32Array.from(C, (x, i) => Math.max(x, O[i])), Lw = l ? A(n, l) : Int32Array.from(C, (x, i) => Math.min(x, O[i]));
    const V = new Int32Array(n); for (let i = 0; i < n; i++) V[i] = typeof v === 'function' ? v(i) : Array.isArray(v) ? v[i] ?? 0 : v;
    const minutes = Math.ceil(n / 12);
    const M = Object.fromEntries(Object.entries({ iv: 2000, delta: meta.type === 'PE' ? -5000 : 5000, gamma: 100, theta: -500, vega: 900, hs: 500, os: 5000, oi: 100000, ...min }).map(([k, x]) => [k, new Float64Array(minutes).fill(x)]));
    return {
        meta: { first: 0, last: n - 1, pc: C[0], src: [[0, n - 1, 'bars5']], ...meta }, n, o: O, h: H, l: Lw, c: C, v: V,
        bid: bid ? A(n, bid) : null, ask: ask ? A(n, ask) : null, bq: bq ? new Int32Array(n).fill(bq) : null, aq: aq ? new Int32Array(n).fill(aq) : null, min: (k) => (meta.kind === 'option' || k === 'hs' || k === 'oi' ? M[k] || null : null),
    };
}

export function pack(header, symbols) {
    const by = new Map(symbols.map((s) => [s.meta.sym, s]));
    return { header: { t0: T0, stepMs: 5000, minutes: Math.ceil(header.n / 12), tick: 5, notes: [], ...header }, syms: [...by.keys()], metas: symbols.map((s) => s.meta), has: (s) => by.has(s), get: (s) => by.get(s) || null };
}

const flat = (rate, fixed = 0) => ({ fixed, rate });
const side = (tax, stamp) => ({ brokerage: flat(0, 20), tax: flat(tax), exchange: flat(0.000495), sebi: flat(0.000001), stamp: flat(stamp), gst: flat(0.00008928, 3.6) });
export const RULES = {
    u: 'NIFTY', day: '2024-06-04', kind: 'index', name: 'NIFTY 50', symbol: 'NSE:NIFTY50-INDEX', exchange: 'NSE', spotSym: 'IDX', futuresTradable: false, futLot: null,
    expiries: [{ expiry: '2024-06-06', undSym: 'IDX', settlementMs: Date.parse('2024-06-06T15:30:00+05:30'), calendarDays: 2, lot: { size: 25 } }],
    depth: { lots: 4, measured: true, samples: [] }, charges: { table: { option: { BUY: side(0, 0.00003), SELL: side(0.000625, 0) } }, samples: [], taxName: 'STT' },
};
export const KNOBS = { capital: 500000, brokerage: 20, maxTakePct: 25, staleSec: 120, stopBufferPct: 10, squareOffMin: 20, depthCost: true };
export const CE = 'CE23000', PE = 'PE23000';

/** A day of `n` slots with an index, a call and a put. `ce` / `pe`: sym() columns. */
export function day({ n = 4500, idx = { c: () => 23000 }, ce = { c: () => 100 }, pe = { c: () => 100 }, rules = RULES } = {}) {
    const base = pack({ n, und: 'IDX' }, [sym({ sym: 'IDX', kind: 'index' }, n, { v: 0, ...idx })]);
    const opts = pack({ n, und: 'IDX', expiry: '2024-06-06' }, [sym({ sym: CE, kind: 'option', type: 'CE', k: 23000 }, n, ce), sym({ sym: PE, kind: 'option', type: 'PE', k: 23000 }, n, pe)]);
    return { base, opts, rules };
}
