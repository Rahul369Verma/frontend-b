import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import axios from 'axios';
import DataInventoryPanel from './DataInventoryPanel.jsx';
import { bytes, when } from './inventoryFormat.js';

vi.mock('axios', () => { const api = { get: vi.fn() }; return { default: api, ...api }; });

const row = (o) => ({ stored: true, ok: true, error: null, first: null, last: null, sessions: null, rows: null, unit: null, sizeBytes: null, parts: [], absent: false, note: null, limits: null, ...o });
const payload = {
    generatedAt: '2026-12-15T03:30:00Z', server: 'development', cached: false,
    researchSource: { source: 'production database (SSH tunnel), db trading_bot, read-only' },
    groups: [
        { key: 'recorded', title: 'Recorded by the platform', note: 'Production records these.', datasets: [
            row({ key: 'quote-tape', name: 'Quote tape (every tick)', what: 'Every price change.', resolution: 'every tick (several a second)', granularity: 'tick', covers: '5 indices', retention: 'kept forever',
                first: '2026-11-02T03:44:00Z', last: '2026-12-14T10:16:00Z', sessions: 29, rows: 67674, unit: 'chunks', sizeBytes: 2.09e9,
                parts: [{ name: 'NIFTY50', first: '2026-11-02T03:44:00Z', last: '2026-12-14T10:16:00Z', rows: 11322, sessions: 29 }] }),
            row({ key: 'mcx-option-snapshots', name: 'MCX option snapshots', what: 'MCX chains.', resolution: 'about 1 minute', granularity: 'minute', covers: '8 commodities', retention: '365 days',
                error: 'The production database is not reachable from this stack' }),
        ] },
        { key: 'downloaded', title: 'Downloaded history', note: 'Fetched once.', datasets: [
            row({ key: 'fo-bhavcopy', name: 'NSE/BSE F&O bhavcopy', what: 'End-of-day file.', resolution: 'daily', granularity: 'daily', covers: '6 indices', retention: 'kept',
                first: '2024-01-01', last: '2026-12-11', sessions: 726, rows: 4356, unit: 'sessions', sizeBytes: 34e6 }),
        ] },
        { key: 'broker', title: 'Asked from the broker when needed', note: 'Nothing is stored.', datasets: [
            row({ key: 'fyers-expired', name: 'Fyers Expired F&O Data API', what: 'Expired candles.', resolution: 'daily, 1 minute', granularity: 'minute', covers: 'NSE, BSE, MCX', retention: 'not stored', stored: false,
                limits: 'Standard: daily candles for the last 2 years; intraday only 10 requests a day.' }),
        ] },
    ],
    fyers: {
        asOf: '2026-12-15', current: 'Standard',
        rows: [{ what: 'Expired F&O, intraday', standard: '10 requests a day', prime: 'within the limits above' }, { what: 'Brokerage per executed order', standard: '₹20', prime: '₹15' }],
        rules: ['A request over any limit is refused (error 429).'],
        sources: [{ label: 'Fyers API: plans and limits', url: 'https://fyers.in/api-docs/v3/getting-started/plans-and-limits/' }],
        usage: { budget: { lastMinute: 3, perMinuteBudget: 180, grantedTotal: 4545, limitReplies: 0 }, limitDays: [{ day: '2026-12-11', limited: 95, pressure: 1 }, { day: '2026-12-10', limited: 0, pressure: 1 }], error: null },
    },
};

describe('What data we have (inventory panel)', () => {
    beforeEach(() => { axios.get.mockReset(); });

    it('lists each dataset with its resolution, range, sessions, amount and size, and says plainly what failed', async () => {
        axios.get.mockResolvedValue({ data: payload });
        render(<DataInventoryPanel />);
        expect(await screen.findByText('Quote tape (every tick)')).toBeTruthy();
        expect(screen.getByText('every tick (several a second)')).toBeTruthy();
        const tape = screen.getByTestId('inventory-row-quote-tape');
        expect(tape.textContent).toMatch(/29/);
        expect(tape.textContent).toMatch(/67,674 chunks/);
        expect(tape.textContent).toMatch(/2\.09 GB/);
        expect(screen.getByTestId('inventory-row-fo-bhavcopy').textContent).toMatch(/Mon 1 Jan 2024/);
        expect(screen.getByText(/Could not measure: The production database is not reachable/)).toBeTruthy();
        expect(screen.getByTestId('inventory-row-fyers-expired').textContent).toMatch(/not stored/);
        expect(screen.getByText(/Limits: Standard: daily candles for the last 2 years/)).toBeTruthy();
    });

    it('opens the per-instrument breakdown on demand', async () => {
        axios.get.mockResolvedValue({ data: payload });
        render(<DataInventoryPanel />);
        fireEvent.click(await screen.findByText('Show per instrument (1)'));
        expect(screen.getByTestId('inventory-parts').textContent).toMatch(/NIFTY50/);
        expect(screen.getByTestId('inventory-parts').textContent).toMatch(/29 sessions/);
    });

    it('shows the broker plan, the days Fyers refused requests, and measures again on request', async () => {
        axios.get.mockResolvedValue({ data: payload });
        render(<DataInventoryPanel />);
        const plan = await screen.findByTestId('inventory-fyers');
        expect(plan.textContent).toMatch(/10 requests a day/);
        expect(plan.textContent).toMatch(/₹15/);
        expect(plan.textContent).toMatch(/Fri 11 Dec · 95/);
        expect(plan.textContent).not.toMatch(/10 Dec · 0/);   // a day with no refusals is not a chip
        fireEvent.click(screen.getByText('Measure again'));
        expect(axios.get).toHaveBeenLastCalledWith(expect.stringMatching(/\/data\/inventory\?refresh=1$/), expect.anything());
        expect(await screen.findByText('Measure again')).toBeTruthy();   // the second measurement landed
    });

    it('formats bytes and both kinds of dates', () => {
        expect(bytes(2.09e9)).toBe('2.09 GB');
        expect(bytes(34e6)).toBe('34 MB');
        expect(bytes(null)).toBe('—');
        expect(when('2024-01-01')).toBe('Mon 1 Jan 2024');
        expect(when(null)).toBe('—');
    });
});
