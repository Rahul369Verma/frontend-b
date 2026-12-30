/** Months as 'YYYY-MM'. */
export const pad = (x) => String(x).padStart(2, '0');
/** The month as rows of seven, Monday first; null outside it. */
export function monthRows(ym) {
    const [y, m] = ym.split('-').map(Number), lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, k) => `${ym}-${pad(k + 1)}`)];
    while (cells.length % 7) cells.push(null);
    return Array.from({ length: cells.length / 7 }, (_, r) => cells.slice(r * 7, r * 7 + 7));
}
export const addMonths = (ym, k) => { const [y, m] = ym.split('-').map(Number), t = y * 12 + (m - 1) + k; return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`; };
