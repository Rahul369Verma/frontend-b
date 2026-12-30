import { describe, it, expect } from 'vitest';
import { backText, limitText, minutesText, refusalLine, todayUse, confirmUseAgain, SHARE_CHOICES, lastErrorText, nextRunText } from './downloadControls.js';

const mohit = {
    label: 'mohit', plan: 'prime', outsideUse: true,
    limit: { perSec: 7, perMin: 350, perDay: 350000, plan: { perSec: 10, perMin: 500, perDay: 500000 }, sharePct: 70, defaultSharePct: 90 },
    strikes: { retireAfter: null, defaultLimit: 2, limitToday: 2, fyersBlocksAfter: 3, allowedAgainToday: false },
    useAgain: { ok: true, stopsAt: 3 },
    today: { requests: 23, strikes: 2, retired: 'refused at the per-minute limit 2× today', backAt: '2026-12-20T18:30:00.000Z' },
};

describe('download controls: the words', () => {
    it('the limit: per minute and per day, the share and the plan beside it', () => {
        expect(limitText(mohit)).toBe('350 a minute · 3,50,000 a day — 70% of Prime (500 a minute, 5,00,000 a day)');
        expect(limitText({ ...mohit, limit: { ...mohit.limit, sharePct: null, perMin: 450, perDay: 450000 } })).toMatch(/^450 a minute · 4,50,000 a day — 90% \(default\) of Prime/);
        expect(limitText({})).toBe('—');
        expect(todayUse(mohit)).toBe('23 of 3,50,000 today');
    });
    it('today\'s refusals say when it stops and when Fyers blocks', () => {
        expect(refusalLine(mohit)).toBe('2 per-minute refusals today — stops for the day at 2 (default); Fyers blocks the account for the day after 3');
        expect(refusalLine({ ...mohit, today: { strikes: 0 } })).toMatch(/^no per-minute refusal today/);
        expect(refusalLine({ ...mohit, strikes: { ...mohit.strikes, limitToday: 3, allowedAgainToday: true } })).toMatch(/stops for the day at 3 \(used again today\)/);
    });
    it('when a stopped account comes back', () => {
        expect(backText('2026-12-20T18:30:00.000Z', Date.parse('2026-12-20T10:14:00Z'))).toBe('back at 00:00 IST, in 8 h 16 min');
        expect(backText(null)).toBeNull();
    });
    it('"Use again now" asks first, with the count, where it stops, the block and the other person\'s use', () => {
        const c = confirmUseAgain(mohit);
        expect(c.title).toBe('Use mohit again today?');
        expect(c.body).toMatch(/refused it 2 times today/);
        expect(c.body).toMatch(/until its next refusal \(the 3rd today\)/);
        expect(c.body).toMatch(/after more than 3/);
        expect(c.body).toMatch(/Someone else also uses this account/);
        expect(c.danger).toBe(true);
    });
    it('minutes read as hours and days', () => {
        expect(minutesText(30)).toBe('30 min');
        expect(minutesText(360)).toBe('6 h');
        expect(minutesText(1440 + 90)).toBe('1 d 1 h 30 min');
        expect(SHARE_CHOICES[0]).toBeNull();
    });
    it('when a job runs next, in IST; another reason is said as it is (25-Dec-2026)', () => {
        const next = 'complete — next try after 2026-12-26T10:30:23.989Z';
        expect(nextRunText({ nextAt: '2026-12-26T10:30:23.989Z', next })).toMatch(/^next: looks again from 26 Dec 2026, 16:00 IST$/);
        expect(nextRunText({ next })).toMatch(/^next: complete — next try after 26 Dec 2026, 16:00 IST$/);   // an older server
        expect(nextRunText({ nextAt: '2026-12-26T10:30:23.989Z', next: 'waits for the fyers lane' })).toMatch(/waits for the fyers lane, and not before 26 Dec 2026, 16:00 IST/);
        expect(nextRunText({ running: true, next: 'running' })).toBeNull();
    });
    it('an account\'s last error is not called a refusal, and says whether it holds the account back', () => {
        const info = { kind: 'server', code: -99, plain: "Fyers' own server failed on that request", holdsAccount: false, at: '2026-12-25T16:29:30Z' };
        expect(lastErrorText({ lastErrorInfo: info })).toBe("last error 25 Dec 2026, 21:59: Fyers' own server failed on that request (code -99). It does not hold this account back.");
        expect(lastErrorText({ lastErrorInfo: { ...info, holdsAccount: true } })).toMatch(/counts against this account/);
        expect(lastErrorText({ lastError: '{"code":-99}' })).toBe('last error from Fyers: {"code":-99}');
        expect(lastErrorText({})).toBeNull();
    });
});
