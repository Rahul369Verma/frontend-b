import { describe, it, expect } from 'vitest';
import { stopWait, stopWaitText, marginSpare, fundsCheckText } from './stopWaitFormat.js';

describe('the bid-only stop wait and the margin spare, in words', () => {
    it('says the value and whether it is the default or the deployment\'s own', () => {
        expect(stopWait({})).toEqual({ seconds: 60, own: false });
        expect(stopWaitText({})).toBe('bid-only stop waits 60 s (default)');
        expect(stopWaitText({ book_stop_hold_s: 20 })).toBe('bid-only stop waits 20 s (yours)');
        expect(stopWaitText({ book_stop_hold_s: 0 })).toBe('bid-only stop fires at once (yours)');
        expect(stopWaitText({ book_stop_hold_s: '' })).toBe('bid-only stop waits 60 s (default)');
        expect(marginSpare({})).toEqual({ pct: 0, own: false });
        expect(marginSpare({ margin_buffer_pct: 2.5 })).toEqual({ pct: 2.5, own: true });
    });
    it('the funds check reads as the server wrote it, with its IST time and verdict', () => {
        expect(fundsCheckText(null)).toBe(null);
        expect(fundsCheckText({ verdict: 'fits' })).toBe(null);
        const fc = { at: '2026-12-21T04:45:05.200Z', verdict: 'refused', line: 'needed ₹2,52,066, Fyers margin calculator ₹2,60,000 free (₹7,39,000 in use), Fyers funds ₹2,28,435 available, room ₹2,28,435 (by the funds)' };
        expect(fundsCheckText(fc)).toBe(`funds check 10:15 refused: ${fc.line}`);
        expect(fundsCheckText({ ...fc, verdict: 'fits' })).toMatch(/^funds check 10:15 fitted: /);
        expect(fundsCheckText({ ...fc, verdict: 'sized' })).toMatch(/^funds check 10:15 fitted fewer lots: /);
    });
});
