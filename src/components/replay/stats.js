/** What the closed trades say about the trader. PURE. */
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

/** { n, wins, winRate, avgWin, avgLoss, factor: ₹ won per ₹ lost (null without a loss), held (ms), kept: % of their best the winners took } */
export function statsOf(trades) {
    const won = trades.filter((t) => t.net > 0), lost = trades.filter((t) => t.net <= 0), n = trades.length;
    const gain = won.reduce((s, t) => s + t.net, 0), loss = -lost.reduce((s, t) => s + t.net, 0), best = won.reduce((s, t) => s + Math.max(t.best, t.gross), 0);
    return { n, wins: won.length, winRate: n ? (100 * won.length) / n : 0, avgWin: mean(won.map((t) => t.net)), avgLoss: mean(lost.map((t) => t.net)), factor: loss > 0 ? gain / loss : null, held: mean(trades.map((t) => t.tOut - t.tIn)), kept: best > 0 ? (100 * won.reduce((s, t) => s + t.gross, 0)) / best : null };
}

const ist = (ms) => new Date(ms + 19800e3).toISOString().slice(0, 19).replace('T', ' ');
const cell = (x) => { const s = String(x ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function tradesCsv(trades, market) {
    const rows = trades.map((t) => [t.n, (market.info(t.sym) || { name: t.sym }).name, t.side === 'BUY' ? 'Bought' : 'Sold', t.lots, t.units, ist(t.tIn), t.entry.toFixed(2), ist(t.tOut), t.exit.toFixed(2), t.why, t.best.toFixed(2), t.worst.toFixed(2), t.gross.toFixed(2), t.charges.toFixed(2), t.net.toFixed(2)]);
    return [['#', 'Contract', 'Side', 'Lots', 'Units', 'In', 'In price', 'Out', 'Out price', 'Closed by', 'Best ₹', 'Worst ₹', 'Gross ₹', 'Charges ₹', 'Net ₹'], ...rows].map((r) => r.map(cell).join(',')).join('\n');
}
