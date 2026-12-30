/** The knobs of Replay Trading in words, and how they are written (GET /prefs, GET /settings give value, default and limits). */
export const valuesOf = (view) => Object.fromEntries(Object.entries(view || {}).map(([k, f]) => [k, f.value]));
/** Did the server answer with the practice account? */
export const okPrefs = (view) => !!(view && view.capital && view.startTime && view.speed);

export const PREF_GROUPS = Object.freeze([
    { title: 'Practice account', note: 'Capital and brokerage count from the next start on; a running session keeps its own.', fields: [
        ['capital', 'Capital', '₹', 'What every new session starts with.'], ['brokerage', 'Brokerage per order', '₹', 'Taxes and exchange fees come on top, as they were on that day.'],
        ['lots', 'Lots on a new ticket', ''], ['product', 'Product on a new ticket', '', 'Intraday is closed for you before the market closes; Overnight can be carried to the next day.', { INTRADAY: 'Intraday', NORMAL: 'Overnight' }],
        ['slPct', 'Stop loss with every entry', '%', '0 = none. Percent of the entry price.'], ['tpPct', 'Target with every entry', '%', '0 = none. Percent of the entry price.'],
        ['squareOffMin', 'Close Intraday this long before the end', 'min'],
    ] },
    { title: 'How orders fill', note: 'Changed while a session runs, they count from that moment.', fields: [
        ['depthCost', 'Large orders pay for depth', '', 'An order larger than what is quoted takes worse prices, as measured on recorded days.'], ['maxTakePct', 'Most of the traded units a waiting order gets', '%', 'A limit order fills only as fast as the market trades at its price.'],
        ['staleSec', 'Refuse a market order after this long without a trade', 's', 'Without a recorded quote an old price is not a real one.'], ['stopBufferPct', 'Limit of a stop order, past its trigger', '%', 'Exchanges take no stop-loss-market on options: a stop is a trigger with a limit. A price that jumps past the limit is not filled.'],
    ] },
    { title: 'Replay', fields: [
        ['startTime', 'Start time offered', ''], ['speed', 'Speed at the start', '×'], ['pauseOnFill', 'Pause when a waiting order fills', ''], ['confirmOrders', 'Ask before every order', ''],
        ['hideDate', 'Hide the date', '', 'So you cannot remember what happened that day.'], ['fineTicks', 'Second by second on recorded days', '', 'Smoother, but the day takes longer to load. Counts from the next start on.'],
    ] },
    { title: 'Charts and option chain', fields: [['historyDays', 'Earlier sessions on the charts', 'days'], ['chainStrikes', 'Strikes each side of the money', '']] },
]);

export const SERVER_FIELDS = Object.freeze([
    ['cacheMb', 'Disk for prepared days', 'MB', 'The day opened longest ago is deleted first; it is prepared again when needed.'], ['buildsAtOnce', 'Days prepared at the same time', ''],
    ['buildTimeoutSec', 'Stop preparing a day after', 's'], ['refreshHours', 'Read the list of days again every', 'h'],
]);
