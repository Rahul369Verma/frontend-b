/**
 * What an order costs, on the page: the shared schedules arrive with the day (GET /day) as fixed + rate per part, with
 * worked examples. `costsDiffer` works those examples here first; when one does not come out to the paisa, the page
 * says so and takes no orders, instead of teaching wrong costs.
 */
export const PARTS = Object.freeze(['brokerage', 'tax', 'exchange', 'sebi', 'stamp', 'gst']);
const r2 = (x) => Math.round(x * 100) / 100;

/** The charges of `turnover` rupees on one side: { parts, total }. Nothing traded, nothing charged. */
export function chargesFor(rates, turnover) {
    const parts = {};
    let total = 0;
    for (const p of PARTS) { const k = rates[p]; const x = k ? r2(k.fixed + k.rate * turnover) : 0; parts[p] = x; total += x; }
    return { parts, total: r2(total) };
}

/**
 * How much worse than the best price an order of `lots` fills on average when `D` lots stand at each price step
 * (the shared rule: backend logic/multileg/liquidity.depthImpact).
 */
export function depthExtra({ lots, D, half, tick }) {
    if (!(D >= 1) || !(lots > D)) return 0;
    const w = Math.max(tick, 2 * half);
    let left = lots, k = 0, sum = 0;
    while (left > 0) { const take = Math.min(D, left); sum += k * take; left -= take; k++; }
    return (w * sum) / lots;
}

/** null, or why the page's costs are not the server's. */
export function costsDiffer(rules) {
    const { table, samples } = rules.charges;
    for (const s of samples) {
        const mine = chargesFor(table[s.kind][s.side], s.price * s.units).parts;
        for (const p of PARTS) if (Math.abs(mine[p] - s.parts[p]) > 0.0101) return `The page works out ${p} as ₹${mine[p]} where the server says ₹${s.parts[p]}`;
    }
    for (const s of (rules.depth && rules.depth.samples) || []) if (Math.abs(depthExtra({ lots: s.lots, D: rules.depth.lots, half: s.half, tick: s.tick }) - s.extra) > 1e-6) return 'The page works out the cost of a large order differently from the server';
    return null;
}
