/**
 * The words of the download controls (Data Manager), in one place so the two panels say the same thing — user,
 * 20-Dec-2026: "frontend should give all the access to start pause and how much limit i can use"; "The risk of
 * 'now': mohit already has two per-minute refusals today — this should also show in the frontend"; "everything
 * should be dynamic and visible on frontend and editable from frontend".
 *
 * The numbers come from the server (backend logic/services/fyersPool.js describe(), marketDataHome collectorSettings
 * / jobConfig); nothing here decides a limit.
 */
import { istDateTime, istTime, num } from '../viz/tokens.js';

/** The share choices offered per account (% of its plan); null = the server's default rule. */
export const SHARE_CHOICES = [null, 100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 5];

const planName = (p) => (p === 'prime' ? 'Prime' : 'Standard');

/** "350 a minute · 350,000 a day — 70% of Prime (500 a minute, 5,00,000 a day)" */
export function limitText(r) {
    const l = r && r.limit;
    if (!l) return '—';
    const share = l.sharePct != null ? `${l.sharePct}%` : `${l.defaultSharePct}% (default)`;
    const day = l.perDay == null ? 'no daily cap measured' : `${num(l.perDay, 0)} a day`;
    return `${num(l.perMin, 0)} a minute · ${day} — ${share} of ${planName(r.plan)} (${num(l.plan.perMin, 0)} a minute, ${num(l.plan.perDay, 0)} a day)`;
}

/** Today's use against the day's budget: "23 of 3,50,000 today". */
export function todayUse(r) {
    const n = (r && r.today && r.today.requests) || 0;
    const cap = r && r.limit && r.limit.perDay;
    return cap ? `${num(n, 0)} of ${num(cap, 0)} today` : `${num(n, 0)} today`;
}

/** "2 per-minute refusals today — stops at 2 (default); Fyers blocks the account after 3" */
export function refusalLine(r) {
    const n = (r && r.today && r.today.strikes) || 0;
    const s = (r && r.strikes) || {};
    if (s.limitToday == null) return n ? `${n} per-minute refusal${n === 1 ? '' : 's'} today` : 'no per-minute refusal today';
    const stop = `stops for the day at ${s.limitToday}${s.retireAfter == null && !s.allowedAgainToday ? ' (default)' : s.allowedAgainToday ? ' (used again today)' : ''}`;
    return `${n ? `${n} per-minute refusal${n === 1 ? '' : 's'}` : 'no per-minute refusal'} today — ${stop}; Fyers blocks the account for the day after ${s.fyersBlocksAfter}`;
}

/** "back at 00:00 IST, in 8 h 16 min" */
export function backText(backAt, nowMs = Date.now()) {
    if (!backAt) return null;
    const ms = new Date(backAt).getTime() - nowMs;
    if (!Number.isFinite(ms)) return null;
    if (ms <= 0) return `back at ${istTime(backAt, { seconds: false })} IST`;
    const h = Math.floor(ms / 3600e3), m = Math.round((ms % 3600e3) / 60e3);
    return `back at ${istTime(backAt, { seconds: false })} IST, in ${h ? `${h} h ` : ''}${m} min`;
}

/** The confirm dialog for "Use again now": what happens, and the risk, in plain words. */
export function confirmUseAgain(r) {
    const n = (r && r.today && r.today.strikes) || 0;
    const stopsAt = r && r.useAgain && r.useAgain.stopsAt;
    const blocks = (r && r.strikes && r.strikes.fyersBlocksAfter) || 3;
    const outside = r && r.outsideUse
        ? ' Someone else also uses this account through their own app: their refusals count toward the same limit, and they are not visible here.'
        : '';
    return {
        title: `Use ${r ? r.label : 'this account'} again today?`,
        body: `Fyers refused it ${n} time${n === 1 ? '' : 's'} today at the per-minute limit. It will download again until its next refusal (the ${stopsAt}${['th', 'st', 'nd', 'rd'][stopsAt] || 'th'} today), then stop until 00:00 IST. Fyers blocks the account's API for the rest of the day after more than ${blocks}.${outside} Lowering its share first makes a refusal less likely.`,
        confirmLabel: 'Use again now',
        danger: true,
    };
}

/** Minutes as "6 h", "30 min", "1 d 2 h". */
export function minutesText(m) {
    const n = Number(m);
    if (!Number.isFinite(n)) return '—';
    if (n < 60) return `${n} min`;
    const d = Math.floor(n / 1440), h = Math.floor((n % 1440) / 60), mm = n % 60;
    return [d ? `${d} d` : '', h ? `${h} h` : '', mm ? `${mm} min` : ''].filter(Boolean).join(' ');
}

const ISO = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z/g;
/** The server's reason a job is not running now, with its times in IST. */
export const reasonText = (s) => String(s || '').replace(ISO, (x) => `${istDateTime(x)} IST`);

/**
 * When a job runs next. `nextAt` = when its own wait ends (25-Dec-2026; an older server only has the words in `next`);
 * another reason (a pause, a LIVE position, market hours) is said as it is.
 */
export function nextRunText(j) {
    if (!j || j.running) return null;
    const waitsOnly = j.next && /next try after/.test(j.next);
    if (j.nextAt && (waitsOnly || !j.next)) return `next: looks again from ${istDateTime(j.nextAt)} IST`;
    return j.next ? `next: ${reasonText(j.next)}${j.nextAt ? `, and not before ${istDateTime(j.nextAt)} IST` : ''}` : null;
}

/** A job's schedule in minutes: what each number means. */
export const SCHEDULE_TEXT = Object.freeze({
    every: 'When nothing was left to download, look again after',
    retry: 'When a run stopped early, go on after',
    maxMin: 'Stop one run after',
});

/** The lanes, in words: jobs in one lane take turns, the lanes run side by side. */
export const LANE_TEXT = Object.freeze({
    fyers: { title: 'Through the Prime account', note: 'one after the other' },
    'fyers-standard': { title: 'Through the Standard accounts', note: 'beside the Prime downloads' },
    public: { title: 'From public sources', note: 'no Fyers request' },
});

/**
 * An account's last error in words (25-Dec-2026: "last refusal" showed Fyers' own server failure as if the account had
 * been refused). An older server sends only the raw text.
 */
export function lastErrorText(r) {
    const i = r && r.lastErrorInfo;
    if (!i) return r && r.lastError ? `last error from Fyers: ${String(r.lastError).slice(0, 90)}` : null;
    return `last error${i.at ? ` ${istDateTime(i.at)}` : ''}: ${i.plain}${i.code != null ? ` (code ${i.code})` : ''}. ${i.holdsAccount ? 'It counts against this account.' : 'It does not hold this account back.'}`;
}

/** The collector's three switches, their words and what each does. */
export const SETTING_TEXT = Object.freeze({
    autoNight: {
        label: 'Start downloads by themselves after market hours',
        hint: 'Weekdays from 5 minutes after the NSE/BSE close to 08:30 IST, and all weekend. Off: nothing starts until you press Run now.',
    },
    manualAnyHours: {
        label: 'Run now works at any hour',
        hint: 'A run you start is not stopped when market hours begin. In market hours it uses only accounts no server trades on; Main keeps its limit for live trading.',
    },
    waitForLive: {
        label: 'Wait while a LIVE position is open',
        hint: 'Nothing starts, and a run stops, while a LIVE position is open. Off: downloads go on beside live trading.',
    },
});

/**
 * The collector's settings that hold a number or a day (23-Dec-2026, backend marketDataHome SETTINGS_KIND; user: "None
 * of these get fixed on their own … please fix this"): their words, the unit after the box, and what each does.
 */
export const VALUE_SETTING_TEXT = Object.freeze({
    expiredGraceDays: {
        label: 'Ask again about a just-expired contract for',
        unit: 'days after its expiry',
        hint: 'Fyers sometimes answers a contract that has just expired with no bars, or with bars that stop before its expiry day (all 66 NIFTY 15-Dec-2026 contracts came back empty 2½ days after it). Each night until this many days after its expiry such a contract is asked again, and only a fuller answer replaces the stored one; after that it is final, with its reason in the job\'s output. The 1-minute and the 5-second downloads both use it.',
    },
    emptyRecheckStrikes: {
        label: 'Ask once more for an older empty contract within',
        unit: 'strikes of the money (0 = never)',
        hint: 'A contract this close to the money at some session of its life surely traded, so an empty answer is more likely Fyers\' gap than no trades: it is asked one more time, once. Farther ones stay final.',
    },
    errorRetries: {
        label: 'When Fyers\' own server fails, ask again at once',
        unit: 'times (0 = never)',
        hint: 'For an answer that is Fyers\' failure and not a refusal: no answer at all, a server error, or “Something went wrong. Please contact support”. It waits 2 seconds before the first new try, then 6, 12, 20 and 30. It costs a request each time and never counts toward an account\'s refusals.',
    },
    secondsErrorNights: {
        label: 'Try 5-second bars that Fyers\' server fails on for',
        unit: 'nights',
        hint: 'Such a contract is saved at 1 minute at once, so nothing is lost meanwhile. On 25-Dec-2026 Fyers\' server failed on the 5-second bars of 97 weekly SENSEX and BANKEX futures (Jan-2024 to Aug-2025) for every range asked, and served their 1-minute bars whole.',
    },
    spotHistoryFrom: {
        label: 'Save the indexes\' own 1-minute prices from',
        unit: '',
        hint: 'Once, through the Prime account (about 300 requests of 90 days each, newest first): NIFTY, BANKNIFTY, FINNIFTY, MIDCPNIFTY, NIFTYNXT50, INDIA VIX, SENSEX and BANKEX, from this day up to their first 5-second day. Research reads them from the store instead of asking Fyers each time. An earlier day fetches only the days still missing; if Fyers refuses the oldest days, the job\'s output says which and asks again the next day, and a later day here stops asking.',
    },
});

/**
 * What the platform records and keeps (23-Dec-2026, backend marketDataHome SETTINGS_KIND; user: "we need to save
 * everything index data OI volume bid ask and contaracts and commodities everything fyers have"). A number setting
 * whose kind has a `word` may also hold it: `wordLabel` is the tick box for it.
 */
export const RECORDING_SETTING_TEXT = Object.freeze({
    keepChainDays: {
        label: 'Keep the recorded NSE/BSE option chains for',
        unit: 'days',
        wordLabel: 'forever',
        hint: 'Every minute in market hours the server saves each index\'s option chain: bid, ask, last price, OI, volume and IV of every strike it asks for. Fyers keeps no history of bid/ask, so a deleted day can never be downloaded again. Forever is the default since 23-Dec-2026 (was 180 days): about 0.9 GB a year at 10 strikes a side, about 4.5 GB at 50. A shorter time is refused while older chains exist, and it says how many.',
    },
    keepMcxChainDays: {
        label: 'Keep the recorded MCX option chains for',
        unit: 'days',
        wordLabel: 'forever',
        hint: 'The same for MCX (every minute while MCX is open, and the next series every 5 minutes): about 4 GB a year at 10 strikes a side. Forever since 23-Dec-2026 (was 365 days).',
    },
    keepDeltaChainDays: {
        label: 'Keep the recorded Delta Exchange option chains for',
        unit: 'days',
        wordLabel: 'forever',
        hint: 'Crypto option chains recorded around the clock (not Fyers): about 12.5 GB a year, so they keep 365 days unless you choose more.',
    },
    chainStrikes: {
        label: 'Strikes each side of the money in each recorded NSE/BSE chain',
        unit: 'strikes (Fyers allows up to 50)',
        hint: 'Any width is the same one request a minute per index on the trading account; only the disk grows (about 0.9 GB a year at 10, 4.5 GB at 50). 50 since 23-Dec-2026 (was 10, which missed the wings of the iron condors). PCR, max pain and the OI walls stay measured on the 10 nearest strikes, so they compare with every chain since Sep-2026.',
    },
    mcxChainStrikes: {
        label: 'Strikes each side of the money in each recorded MCX chain',
        unit: 'strikes (Fyers allows up to 50)',
        hint: 'The same one request per commodity at any width. About 4 GB a year at 10; at 50 roughly three times that (most MCX chains list fewer than 100 strikes).',
    },
    marksWings: {
        label: 'Save expired index options at 1-minute within',
        unit: 'strikes of the money',
        wordLabel: 'every strike',
        hint: 'Prices, volume, OI and IV of expired NIFTY, BANKNIFTY, FINNIFTY, MIDCPNIFTY, SENSEX and BANKEX options through the Prime account at night. 12 saved 115,358 of the 442,151 listed contracts (26%, 23-Dec-2026). Every strike adds about 327,000 requests (about a week of nights at Mohit\'s share) and 5–10 GB; the other Prime downloads wait meanwhile.',
    },
    secondsWings: {
        label: 'Of those, save 5-second bars within',
        unit: 'strikes of the money',
        hint: 'The 5-second backfill takes only expired index options this near the money; farther ones keep their 1-minute prices (the job\'s output counts them). 5-second bars of every strike would need about 100 GB, and the disk has about 107 GB free. MCX options are not affected.',
    },
});

/** A setting's origin: "default", or "yours (default 7)". */
export const settingOrigin = (isSet, dflt) => (isSet ? `yours (default ${dflt})` : 'default');

/** A recording's retention in words: 'forever', '365 days', or '—' (no expiry index read). */
export const keepText = (v) => (v === 'forever' ? 'forever' : Number.isFinite(Number(v)) && v != null ? `${v} days` : '—');

/**
 * An account's daily pause in words (23-Dec-2026, backend fyersPool describe() → quiet: {window, set, off,
 * defaultWindow, now}).
 */
export function quietText(q) {
    if (!q) return null;
    if (q.off) return 'no daily pause (yours: switched off)';
    if (!q.window) return 'no daily pause';
    const w = `daily pause ${q.window.from}–${q.window.to} IST`;
    return q.set ? `${w} (yours)` : `${w} (the default for a "Downloads only" account)`;
}
