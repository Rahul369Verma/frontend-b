/** What the AI trader's page says in words: its settings, what it is doing and why it waits (backend logic/services/replayTrader). */
import { inr, istDayLabel, istTime, whole } from '../fmt';

/** The settings in groups: [name, label, unit, hint]. Values, defaults and limits come from the server (GET /trader → fields). */
export const TRADER_GROUPS = Object.freeze([
    { title: 'What it practises', note: 'Changing the ways to trade, the times or the account makes it practise its days again: what it learned was about other trades. The prepared days stay, so that goes fast, and going back to earlier settings brings back what it had learned with them.', fields: [
        ['markets', 'Markets', '', 'Each market gets its own practice and its own brain.'],
        ['plans', 'Ways to trade', '', 'At each decision it chooses one of these, or waits.'],
        ['every', 'Minutes between two decisions', 'min'], ['maxTrades', 'Most trades a day', ''],
        ['manage', 'May close a trade early', '', 'At each decision it asks itself whether holding its open trade is still worth it. It only acts on that when it clearly paid on study days it had left out.'],
        ['from', 'First decision, indexes', ''], ['to', 'Last decision, indexes', ''], ['mcxFrom', 'First decision, commodities', ''], ['mcxTo', 'Last decision, commodities', ''],
    ] },
    { title: 'Its account and its orders', note: 'The same rules your own practice orders follow.', fields: [
        ['capital', 'Capital', '₹', 'A trade whose margin does not fit is refused.'], ['lots', 'Lots per trade', ''], ['lotsWild', 'Lots when it expects a wild day', '', 'For sold options: how many it sells then. Not fewer than "Lots per trade" switches this off.'], ['wildShare', 'Share of moments that count as wild', '%', 'The wildest ones, by how far it expects the market to move against what the options price in.'], ['brokerage', 'Brokerage per order', '₹', 'Taxes and exchange fees come on top, as they were on that day.'],
        ['squareOffMin', 'Close everything this long before the end', 'min'], ['staleSec', 'No market order after this long without a trade', 's'], ['stopBufferPct', 'Limit of a stop order, past its trigger', '%'],
        ['maxTakePct', 'Most of the traded units a waiting order gets', '%'], ['depthCost', 'Large orders pay for depth', ''],
    ] },
    { title: 'How it learns', note: 'Changing these, what counts as wild, or whether it may close early grows its brains again from the days it has practised, which takes minutes. The last three and the start of the long exam keep the brains it has.', fields: [
        ['examMonths', 'Months kept for the exam', 'mo', 'The newest months. It never learns from them, so they say what it would have made on days it knew nothing about.'],
        ['firstMonths', 'Months to learn from before the long exam starts', 'mo', 'Each later year is sat by a brain of its own that knows only the days before that year. A lower number adds an earlier year, sat by a brain that knew less.'],
        ['sets', 'Opinions it averages', '', 'It learns this many times, each time from another half of the days. More: steadier, slower.'], ['trees', 'Lessons per opinion', '', 'More can learn finer things, and also more noise.'], ['depth', 'Conditions per lesson', '', '"Early AND calm AND far from the high" is three.'],
        ['learnEvery', 'Learn again after this many more days', '%'], ['ideas', 'Try other ways to learn when all days are practised', '', 'Kept only when clearly better on study days it had left out. The exam never decides.'], ['ideaRestMin', 'Rest between two such tries', 'min'],
    ] },
    { title: 'This computer and the database', fields: [
        ['lanes', 'Days practised at the same time', '', 'Each keeps one processor core busy, after everything else that wants it. 0 = as many as this computer can spare.'], ['readers', 'Days read from the database at the same time', '', 'More is faster until the connection is full. Only days it has not read before.'], ['yieldTo', 'Wait while an optimizer runs here', ''],
        ['quiet', 'Read no new day while the market is open', '', 'The days come from the database production trades on. Days it already has go on.'], ['quietFrom', 'From, on trading days', ''], ['quietTo', 'Until', ''],
        ['cacheMb', 'Disk for its prepared days', 'MB', 'About 1.5 MB a day. While a day is here it is never read again, whatever you change. The day used longest ago is deleted first.'],
    ] },
]);

const n_ = (n, one, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
const PHASE = { trading: 'trying every trade of the day', reading: 'reading its prices', 'waiting to be read': 'waiting to be read' };

/** One thing under way, in words. */
export function doingWords(d, name) {
    if (d.what === 'day') return `${d.exam ? 'Exam day' : 'Practising'} ${istDayLabel(d.day)} of ${name}${d.phase ? `: ${PHASE[d.phase] || String(d.phase).toLowerCase()}` : ''}`;
    if (d.what === 'learn') return `${d.idea ? 'Trying another way to learn' : 'Learning'} from ${n_(d.days || 0, 'day')} of ${name}${d.pct != null ? ` (${Math.round(d.pct)}%)` : ''}`;
    if (d.what === 'year') return `Long exam, the year from ${istDayLabel(d.year)}: a brain that knows only the ${n_(d.days || 0, 'day')} before it${d.pct != null ? ` (${Math.round(d.pct)}%)` : ''}`;
    return d.what === 'exam' ? `Marking its ${name} exam against traders who only guess` : `Sitting the ${name} exam with its earlier brains`;
}

/** Everything under way, in a few lines: many days at once are counted, not listed. `names`: market → its name. */
export function doingLines(doing, names) {
    const at = (d) => names[d.u] || d.u, days = doing.filter((d) => d.what === 'day'), rest = doing.filter((d) => d.what !== 'day').map((d) => doingWords(d, at(d)));
    if (days.length < 3) return [...days.map((d) => doingWords(d, at(d))), ...rest];
    const count = (f) => days.filter(f).length, trading = count((d) => d.phase === 'trading'), waiting = count((d) => d.phase === 'waiting to be read'), reading = days.length - trading - waiting;
    const parts = [trading && `trying every trade of ${n_(trading, 'day')}`, reading && `reading ${reading}`, waiting && `${waiting} waiting to be read`].filter(Boolean).join(', ');
    return [`${parts[0].toUpperCase()}${parts.slice(1)} (${[...new Set(days.map(at))].join(', ')})`, ...rest];
}

/** 95 min → 'about 1.5 hours'. */
export function lasting(hours) {
    if (!(hours > 0) || !Number.isFinite(hours)) return null;
    if (hours < 1.5) return `about ${Math.max(1, Math.round(hours * 60))} minutes`;
    return hours < 36 ? `about ${Math.round(hours)} hours` : `about ${Math.round(hours / 24)} days`;
}

/** Its state in one line: { tone, name, text }. Every state says why, and what ends it. */
export function stateOf(v) {
    if (v.refusal) return { tone: 'muted', name: 'Not on this server', text: v.refusal };
    if (!v.on) return { tone: 'neutral', name: 'Off', text: 'It practises after you press Start, and goes on by itself after a restart until you pause it.' };
    if (v.doing.length) return { tone: 'good', name: 'Practising', text: null };
    if (v.wait) return { tone: 'warning', name: 'Waiting', text: `${v.wait.why}${v.wait.until ? ` It goes on at ${istTime(v.wait.until, { seconds: false })}.` : ''}` };
    return { tone: 'good', name: 'On', text: 'Choosing the next day…' };
}

export const TONES = { pays: 'good', loses: 'critical', luck: 'warning', waits: 'neutral', early: 'info', none: 'info' };
export const VERDICT = { pays: 'Better than guessing', loses: 'Does not pay', luck: 'Could be luck', waits: 'Waits', early: 'Too early', none: 'Not yet' };

const HOW = { sets: 'opinions', trees: 'lessons', depth: 'conditions', rate: 'learning speed', shrink: 'caution with few examples', leaf: 'fewest days behind a lesson', senseShare: 'share of what it sees per lesson', dayShare: 'share of the days per opinion', playsSeen: 'ways to trade a lesson is judged by', doubt: 'how much it doubts its best guess' };
/** The way of learning that was tried, against the one in use: 'lessons 60 → 100'. */
export function ideaWords(how, now) {
    const a = Object.keys(HOW).filter((k) => how && now && how[k] !== now[k]).map((k) => `${HOW[k]} ${now[k]} → ${how[k]}`);
    return a.length ? a.join(', ') : 'the way it learns now';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2023-12-30' → 'Dec 2023'; `shift` −1 day for the last month of a stretch that ends before this day. */
export function monthLabel(day, shift = 0) { const d = new Date(Date.parse(`${day}T00:00:00Z`) + shift * 86400e3); return Number.isNaN(d.getTime()) ? '—' : `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; }
export const money = (v) => (v == null || !Number.isFinite(v) ? '—' : inr(Math.round(v), { sign: true }));
export const days = (n) => n_(n, 'day');
export const trades = (n) => n_(n, 'trade');

/** The points of the learning curve: one per brain that has sat at least two exam days. */
export const curveRows = (brains) => brains.filter((b) => b.exam.days > 1).map((b) => ({ n: b.n, days: b.days, mean: b.exam.mean, band: [b.exam.low, b.exam.high], low: b.exam.low, high: b.exam.high, of: b.exam.days, trades: b.exam.trades, bar: b.bar }));

const what = (t) => `${t.name}, strike ${whole(t.k)}`;
/** 'It expects a wild day (1.6× what is priced in), so it sells 1 lot.' */
const sizeWords = (t) => (!t.lots ? '' : t.small && t.wild && t.wild.is ? ` It expects a wild day (${t.wild.times.toFixed(1)}× the move that is priced in), so only ${n_(t.lots, 'lot')}.` : t.small ? ` ${n_(t.lots, 'lot')}: more did not fit the account.` : ` ${n_(t.lots, 'lot')}.`);
/** A thought in a sentence. */
export function thoughtWords(t) {
    if (t.hold) return t.act ? `Closes its trade (${inr(t.now, { sign: true })} now): it expects holding on to change that by ${inr(t.expect, { sign: true })}.` : `Holds its trade (${inr(t.now, { sign: true })} now). Holding on is worth ${inr(t.expect, { sign: true })} to it${t.bar < 0 ? `; it closes below ${inr(t.bar, { sign: true })}` : ''}.`;
    if (t.act) return `${what(t)} (${t.exits}).${sizeWords(t)}${t.guess ? ' A guess: it had learned nothing yet.' : ` It expects ${inr(t.expect, { sign: true })} after charges.`}`;
    if (t.guess) return 'Waits. It had learned nothing yet and trades at random.';
    if (t.not) return `Would like to: ${what(t).toLowerCase()}, but ${t.not}.`;
    return `Waits. The best it sees, ${what(t).toLowerCase()}, is worth ${inr(t.expect, { sign: true })} to it${t.bar > 0 ? ` and it asks for ${inr(t.bar)}` : ''}.`;
}
