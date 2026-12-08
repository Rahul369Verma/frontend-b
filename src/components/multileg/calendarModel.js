/**
 * The Calendar tab's pure helpers (CalendarTab.jsx): the three-month window around a month, the month grids
 * (Monday first), a past day's P&L for one mode, and the day-type value a past day is coloured by.
 * Every fact is the server's (GET /api/multileg/calendar, backend logic/multileg/calendarPlan.js).
 */

const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'YYYY-MM' moved by n months. */
export function shiftMonth(ym, n) {
    const [y, m] = String(ym).split('-').map(Number);
    const t = y * 12 + (m - 1) + n;
    return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}

const lastDayOf = (ym) => {
    const [y, m] = ym.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** The month before, the month itself and the month after: { from, to } (at most 92 days; the server allows 200). */
export function monthWindow(ym) {
    const a = shiftMonth(ym, -1), b = shiftMonth(ym, 1);
    return { from: `${a}-01`, to: `${b}-${pad(lastDayOf(b))}` };
}

export const monthLabel = (ym) => {
    const [y, m] = String(ym).split('-').map(Number);
    return `${MONTHS[m - 1] || '?'} ${y}`;
};

/**
 * The server's days as month grids: [{ ym, label, weeks: [[row | null × 7]] }], Monday first. A day the
 * server did not send is null (a blank cell), never invented.
 */
export function monthsOf(days = []) {
    const byMonth = new Map();
    for (const d of days) {
        const ym = d.day.slice(0, 7);
        if (!byMonth.has(ym)) byMonth.set(ym, new Map());
        byMonth.get(ym).set(d.day, d);
    }
    return [...byMonth.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([ym, map]) => {
        const [y, m] = ym.split('-').map(Number);
        const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();   // 0 = Sunday
        const lead = (firstDow + 6) % 7;                                // Monday-first offset
        const cells = Array(lead).fill(null);
        for (let d = 1; d <= lastDayOf(ym); d++) cells.push(map.get(`${ym}-${pad(d)}`) || null);
        while (cells.length % 7) cells.push(null);
        const weeks = [];
        for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
        return { ym, label: monthLabel(ym), weeks };
    });
}

/** A past day's net for 'all' | 'LIVE' | 'PAPER' — null when that side booked nothing that day. */
export function pnlOf(row, side = 'all') {
    const p = row && row.pnl;
    if (!p) return null;
    if (side === 'LIVE') return p.live && p.live.trades ? p.live.net : null;
    if (side === 'PAPER') return p.paper && p.paper.trades ? p.paper.net : null;
    return p.trades ? p.net : null;
}

/** The largest |net| on screen, so one ramp colours every month alike. */
export function maxAbsPnl(days = [], side = 'all') {
    let m = 0;
    for (const d of days) {
        const v = pnlOf(d, side);
        if (v != null && Math.abs(v) > m) m = Math.abs(v);
    }
    return m;
}

/** The day-type value of a past day for one dimension (expiry, gap, vix, event, shape), or null (not labelled). */
export function dayTypeOf(row, dim) {
    const l = row && row.labels;
    return l && l[dim] != null ? l[dim] : null;
}

/** The opening gap as a signed step, for a diverging colour: down_large -3 … up_large +3. */
export const GAP_STEP = Object.freeze({ down_large: -3, down_medium: -2, down_small: -1, flat: 0, up_small: 1, up_medium: 2, up_large: 3 });
export const SHAPE_GLYPH = Object.freeze({ trend_up: '↗', trend_down: '↘', range: '↔', mixed: '~' });

/** The text a cell shows for its expiries: 'NIFTY' / 'NIFTY M' (monthly) / a moved one marked '*'. */
export function expiryTag(x) {
    return `${x.index}${x.monthly ? ' M' : ''}${x.moved ? '*' : ''}`;
}
