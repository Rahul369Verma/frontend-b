/**
 * The candles an Auto run stands on (29-Dec-2026): how many, what they lack, where they came from, and the copy that lets
 * its next start go on without downloading them again.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RunCandles from './RunCandles.jsx';
import { candleRows, keptCandles } from './runCandles.js';

const N = { symbol: 'NSE:NIFTY50-INDEX', resolution: '5', bars: 54770, minutes: 54770, savedAt: '2026-12-29T05:41:00.000Z', bytes: 6.2 * 1048576 };
const B = { ...N, symbol: 'NSE:NIFTYBANK-INDEX', minutes: 48518, savedAt: '2026-12-29T05:57:00.000Z', reused: true };
const job = (candles, status = 'running') => ({ jobId: 'j1', status, candles });
const show = (j) => render(<MemoryRouter><RunCandles job={j} /></MemoryRouter>);

describe('the candles of an Auto run', () => {
    it('says per index how many bars there are, where they came from and what they lack', () => {
        show(job([N, B]));
        const [nifty, bank] = screen.getAllByRole('listitem').map((x) => x.textContent);
        expect(nifty).toBe('NIFTY50 · 54,770 bars · downloaded');
        expect(bank).toMatch(/^NIFTYBANK · 54,770 bars · read from its own copy · 6,252 without their minutes: a stop inside such a bar is judged on the whole bar$/);
        expect(screen.getByTestId('run-candles').textContent).toMatch(/Kept on the server since 29 Dec.* \(12 MB\)\. If this run stops, its next start goes on with the same candles and downloads nothing/);
    });

    it('a copy that could not be saved is said, with the reason and what follows from it', () => {
        show(job([{ ...N, savedAt: null, bytes: 0, error: 'no space left on device' }]));
        expect(screen.getByRole('listitem').textContent).toMatch(/not saved, so the next start downloads them again: no space left on device/);
        expect(screen.getByTestId('run-candles').textContent).not.toMatch(/Kept on the server/);
    });

    it('a finished run has no copy any more and says nothing of one', () => {
        show(job([N], 'done'));
        expect(screen.getByTestId('run-candles').textContent).not.toMatch(/Kept on the server/);
    });

    it('a run from before this shows nothing', () => {
        for (const j of [null, {}, job([])]) { const { container, unmount } = show(j); expect(container.textContent).toBe(''); unmount(); }
    });

    it('minutes are not missed where none are asked for: one-minute bars, and Delta', () => {
        const gaps = candleRows(job([{ ...N, resolution: '1', minutes: 0 }, { ...N, symbol: 'DELTA:BTCUSD', minutes: 0 }, { ...N, minutes: 0 }])).map((r) => r.gap);
        expect(gaps.slice(0, 2)).toEqual([null, null]);
        expect(gaps[2]).toMatch(/^none carries its minutes/);
    });

    it('what is kept counts only what was saved, from the oldest', () => {
        expect(keptCandles(job([N, B, { ...N, savedAt: null }]))).toMatchObject({ symbols: 2, savedAt: N.savedAt, size: '12 MB' });
        expect(keptCandles(job([{ ...N, savedAt: null }]))).toBeNull();
        expect(keptCandles(null)).toBeNull();
    });
});
