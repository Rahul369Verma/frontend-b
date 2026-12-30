/** Moving a backtest or optimizer form between Delta (open day and night) and the exchanges with a session. */
const DELTA_ONLY = /^delta_/;

/** To Delta: the whole day, holding allowed, one contract to start. */
export const toDelta = (settings) => ({
    ...settings, symbol: 'DELTA:BTCUSD', trade_start_time: '00:00', trade_end_time: '23:59', holding_enabled: true,
    lots: settings.lots || 1, delta_leverage: settings.delta_leverage ?? 10,
});

/**
 * Back to NSE / BSE / MCX: Delta's all-day window and overnight holding must not stay behind. `session` is the window to
 * put in; without one the keys go, and the run takes the exchange's own.
 */
export function fromDelta(settings, symbol, { lotSize = null, session = null } = {}) {
    const s = Object.fromEntries(Object.entries(settings).filter(([k]) => !DELTA_ONLY.test(k)));
    for (const k of ['trade_start_time', 'trade_end_time', 'holding_enabled']) delete s[k];
    return { ...s, symbol, ...(lotSize ? { lot_size: lotSize } : {}), ...(session ? { trade_start_time: session.start, trade_end_time: session.end, holding_enabled: false } : {}) };
}
