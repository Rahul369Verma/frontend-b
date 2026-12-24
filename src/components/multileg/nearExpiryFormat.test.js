/**
 * Words for "enter only near expiry" (max_dte_entry, 24-Dec-2026). The server owns the rule and its range
 * (backend logic/multileg/entryRules.js); these say what a value means and whether it is the default.
 */
import { describe, it, expect } from 'vitest';
import { nearExpiry, nearExpiryNow, nearExpiryText, MAX_DTE_ENTRY_MAX } from './nearExpiryFormat.js';

describe('nearExpiryFormat', () => {
    it('unset or empty is every day, the default', () => {
        for (const P of [{}, { max_dte_entry: '' }, { max_dte_entry: null }, undefined]) {
            expect(nearExpiry(P)).toEqual({ days: null, own: false, valid: true });
            expect(nearExpiryNow(P)).toBe('every day (default)');
            expect(nearExpiryText(P)).toBeNull();
        }
    });
    it('0 is the expiry day only; N is the expiry day and N trading days before', () => {
        expect(nearExpiryNow({ max_dte_entry: 0 })).toBe('expiry day only (yours)');
        expect(nearExpiryNow({ max_dte_entry: 1 })).toBe('expiry day + 1 trading day before (yours)');
        expect(nearExpiryNow({ max_dte_entry: '2' })).toBe('expiry day + 2 trading days before (yours)');
        expect(nearExpiryText({ max_dte_entry: 0 })).toBe('only on the expiry day');
        expect(nearExpiryText({ max_dte_entry: 1 })).toBe('only within 1 trading day of expiry');
        expect(nearExpiryText({ max_dte_entry: 3 })).toBe('only within 3 trading days of expiry');
    });
    it('a value the server refuses is said so, never shown as a window', () => {
        expect(MAX_DTE_ENTRY_MAX).toBe(30);
        for (const v of [1.5, -1, 31, 'abc']) {
            expect(nearExpiry({ max_dte_entry: v }).valid).toBe(false);
            expect(nearExpiryNow({ max_dte_entry: v })).toMatch(/is not a whole number of trading days 0–30: the server refuses it/);
            expect(nearExpiryText({ max_dte_entry: v })).toMatch(/invalid: no entry until it is fixed/);
        }
    });
});
