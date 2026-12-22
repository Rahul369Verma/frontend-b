/**
 * The words of the download controls (Data Manager), in one place so the two panels say the same thing — user,
 * 20-Dec-2026: "frontend should give all the access to start pause and how much limit i can use"; "The risk of
 * 'now': mohit already has two per-minute refusals today — this should also show in the frontend"; "everything
 * should be dynamic and visible on frontend and editable from frontend".
 *
 * The numbers come from the server (backend logic/services/fyersPool.js describe(), marketDataHome collectorSettings
 * / jobConfig); nothing here decides a limit.
 */
import { istTime, num } from '../viz/tokens.js';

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
