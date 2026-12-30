/**
 * The candles an Auto run stands on, in words (29-Dec-2026). The server saves them at the first start and reads them back at
 * every later one (backend logic/services/runBars.js); a run's record says per symbol how many there are, how many carry
 * their 1-minute bars, and where they came from.
 */
import { istDateTime } from '../../viz/tokens.js';

const count = (v) => Number(v || 0).toLocaleString('en-IN');
const short = (s) => String(s).replace(/^(NSE|BSE|MCX|DELTA):/, '').replace('-INDEX', '');
const mb = (bytes) => `${Math.max(1, Math.round((Number(bytes) || 0) / 1048576))} MB`;
/** Minutes are asked for on bars longer than a minute; Delta's marks have none. */
const wantsMinutes = (c) => !/^DELTA:/.test(String(c.symbol)) && /^\d+$/.test(String(c.resolution || '5')) && Number(c.resolution || 5) > 1;

/** One row per symbol: { key, name, bars, from, gap, error }. */
export const candleRows = (job) => (job?.candles || []).map((c) => {
    const missing = wantsMinutes(c) ? Math.max(0, (c.bars || 0) - (c.minutes || 0)) : 0;
    return {
        key: c.symbol, name: short(c.symbol), bars: `${count(c.bars)} bars`,
        from: c.reused ? 'read from its own copy' : 'downloaded',
        gap: missing ? `${missing === c.bars ? 'none carries its minutes' : `${count(missing)} without their minutes`}: a stop inside such a bar is judged on the whole bar` : null,
        error: c.error ? `not saved, so the next start downloads them again: ${c.error}` : null,
    };
});

/** What is on disk for a run: { symbols, savedAt, size } or null. */
export function keptCandles(job) {
    const kept = (job?.candles || []).filter((c) => c.savedAt);
    if (!kept.length) return null;
    const savedAt = kept.map((c) => c.savedAt).sort()[0];
    return { symbols: kept.length, savedAt, when: istDateTime(savedAt), size: mb(kept.reduce((n, c) => n + (c.bytes || 0), 0)) };
}
