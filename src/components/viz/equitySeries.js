'use strict';
/**
 * equitySeries — the arithmetic behind <EquityChart>, kept pure so it is tested once.
 *
 * An equity chart is a running total over points in order: trades, structures or days. A caller
 * may hand over either the running total (`cum`) or each point's own result (`net`), or both;
 * whichever is missing is derived from the other, so every chart type can draw from the same rows:
 *
 *   net       each point's own result (a dot's colour, a bar)
 *   cum       the running total after that point (the line)
 *   up/down   net split by sign, so bars are two stacked series and never per-bar <Cell>s
 *             (ZoomableChart hands the chart a SLICE of the rows; cells built from the full
 *             array would paint the wrong bars the moment anyone zooms)
 *   drawdown  how far the running total sits below its highest point so far (≤ 0)
 *
 * `cumKey` names the caller's running-total field when it is not `cum` (a day series' `equity`).
 * `base` is where the running total starts: 0 for a P&L series. For a series that is a balance
 * (capital plus P&L) pass the first balance, so the first point has no "own result" and the
 * drawdown is measured from the money it started with.
 */

/** The chart types every equity chart offers (user, 13-Dec-2026: "multiple chart types everywhere";
 *  the dotted one is the default). */
export const EQUITY_TYPES = Object.freeze([
    { v: 'dots', label: 'Dots', hint: 'The running total, with a dot on every point coloured by its own result' },
    { v: 'line', label: 'Line', hint: 'The running total only' },
    { v: 'drawdown', label: 'Drawdown', hint: 'The running total, with its fall from the previous peak shaded beneath' },
    { v: 'area', label: 'Area', hint: 'The running total, filled down to zero' },
    { v: 'bars', label: 'Bars', hint: "Each point's own result as a bar, with the running total over it on the same scale" },
]);
export const EQUITY_TYPE_IDS = Object.freeze(EQUITY_TYPES.map((t) => t.v));
export const DEFAULT_EQUITY_TYPE = 'dots';

const finite = (v) => (v == null || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));

/**
 * Rows ready to draw. Each input row is kept (its own fields travel to the tooltip) and gains
 * i (1-based position, unless it has one), net, cum, up, down and drawdown.
 */
export function equityRows(points, { base = 0, cumKey = 'cum' } = {}) {
    const list = Array.isArray(points) ? points : [];
    const b = finite(base) ?? 0;
    let prev = b;
    let peak = b;
    let running = b;
    return list.map((p, k) => {
        const row = p && typeof p === 'object' ? p : {};
        let cum = finite(row[cumKey]);
        let net = finite(row.net);
        if (cum == null && net != null) cum = running + net;
        if (net == null && cum != null) net = k === 0 && b !== 0 && cum === b ? null : cum - prev;
        if (cum != null) { running = cum; prev = cum; peak = Math.max(peak, cum); }
        return {
            ...row,
            i: row.i ?? k + 1,
            net, cum,
            up: net != null && net >= 0 ? net : null,
            down: net != null && net < 0 ? net : null,
            drawdown: cum == null ? null : cum - peak,
        };
    });
}

/** The colour of one point's dot: an open position, then win, loss or nothing to say. */
export function dotTone(row) {
    if (!row) return 'none';
    if (row.open) return 'open';
    if (row.net == null) return 'none';
    return row.net >= 0 ? 'win' : 'loss';
}

/** How many of the points are wins, losses and open — for the line under a dotted chart. */
export function dotCounts(rows) {
    const c = { win: 0, loss: 0, open: 0, none: 0 };
    for (const r of rows || []) c[dotTone(r)]++;
    return c;
}

/** A remembered chart type that no longer exists falls back to the default. */
export const validEquityType = (v, allowed = EQUITY_TYPE_IDS) => typeof v === 'string' && allowed.includes(v);
