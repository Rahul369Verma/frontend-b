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

    it('lists the Fyers accounts downloads use: borrowed or own token, plan, pace now and today\'s use', async () => {
        const accounts = {
            asOf: '2026-12-16T00:10:00Z', prodError: null, download: { running: false },
            rules: ['Every Fyers user is one budget, whichever app its token is from.'],
            rows: [
                { id: 'a1', refusesOld: false, label: 'Main (dev app)', client: 'YR…37', shared: 'this stack', token: { origin: 'this stack', label: 'Main (dev app)', appId: 'X-100', validUntil: '2026-12-17T00:30:00Z' }, plan: 'standard', pacePerMin: 15, today: { requests: 12, expiredIntraday: 10, expiredIntradayCap: 10, allowanceUsed: true, strikes: 0, retired: null } },
                { id: 'b2', label: 'sonia (production)', client: 'FA…89', shared: 'production', token: { origin: 'production', label: 'sonia', appId: 'Y-200', validUntil: '2026-12-17T00:30:00Z' }, plan: 'prime', declaredPlan: 'prime', noDailyCapDay: '2026-12-16', pacePerMin: 250, today: { requests: 900, expiredIntraday: 880, expiredIntradayCap: null, strikes: 0, retired: null } },
                { label: 'Spare', client: 'AB…45', shared: null, token: null, why: 'no valid token', plan: null, pacePerMin: 45, today: { requests: 0 } },
            ],
        };
        axios.get.mockImplementation((url) => Promise.resolve({ data: /fyers-accounts/.test(url) ? accounts : payload }));
        render(<DataInventoryPanel />);
        const sec = await screen.findByTestId('fyers-download-accounts');
        await screen.findAllByTestId('fyers-account-row');
        const rows = screen.getAllByTestId('fyers-account-row');
        expect(rows).toHaveLength(3);
        expect(rows[0].textContent).toMatch(/expired-intraday allowance used/);
        expect(rows[1].textContent).toMatch(/borrowed from production \("sonia"\)/);
        expect(rows[1].textContent).toMatch(/Prime \(proven 2026-12-16\)/);
        expect(rows[0].textContent).toMatch(/Standard/);
        axios.put = vi.fn().mockResolvedValue({ data: { id: 'a1', declaredPlan: 'prime' } });
        fireEvent.change(screen.getByLabelText('Plan of Main (dev app)'), { target: { value: 'prime' } });
        expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/fyers-accounts\/a1\/plan$/), { plan: 'prime' });
        expect(rows[1].textContent).toMatch(/trading account of production/);
        expect(rows[1].textContent).toMatch(/up to 250 a minute now/);
        expect(rows[2].textContent).toMatch(/not usable/);
        expect(sec.textContent).toMatch(/2 of 3 usable now/);
    });

    it('a trading account downloads only at night, an account switched off says so, and the switch turns downloads off or on', async () => {
        const accounts = {
            asOf: '2026-12-16T02:00:00Z', prodError: null, download: { running: false }, rules: [],
            rows: [
                { id: 'm1', label: 'Main (dev app)', client: 'YR…37', shared: 'this stack + production', off: null, nightOnly: true, night: false, downloads: null, token: { origin: 'this stack', label: 'Main (dev app)', appId: 'X-100', validUntil: '2026-12-17T00:30:00Z' }, plan: 'standard', pacePerMin: 0, today: { requests: 0 } },
                { id: 's1', label: 'sonia', client: 'FA…89', shared: null, off: null, nightOnly: false, downloads: null, token: { origin: 'this stack', label: 'sonia', appId: 'Y-200', validUntil: '2026-12-17T00:30:00Z' }, plan: 'standard', pacePerMin: 45, today: { requests: 3 } },
                { id: 'x1', label: 'Spare', client: 'AB…45', shared: null, off: 'turned off for downloads', nightOnly: false, downloads: false, token: { origin: 'this stack', label: 'Spare', appId: 'Z-200', validUntil: '2026-12-17T00:30:00Z' }, plan: 'standard', pacePerMin: 0, today: { requests: 0 } },
            ],
        };
        axios.get.mockImplementation((url) => Promise.resolve({ data: /fyers-accounts/.test(url) ? accounts : payload }));
        render(<DataInventoryPanel />);
        const sec = await screen.findByTestId('fyers-download-accounts');
        const rows = await screen.findAllByTestId('fyers-account-row');
        expect(rows[0].textContent).toMatch(/trading account — downloads only at night \(weekdays 00:00–08:30 IST, all weekend\)/);
        expect(rows[1].textContent).toMatch(/up to 45 a minute now/);
        expect(rows[2].textContent).toMatch(/not used for downloads: turned off for downloads/);
        expect(sec.textContent).toMatch(/1 of 3 usable now/);
        axios.put = vi.fn().mockResolvedValue({ data: { id: 'x1', downloads: true } });
        fireEvent.click(screen.getByLabelText('Start downloads on Spare'));
        expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/fyers-accounts\/x1\/downloads$/), { on: true });
        fireEvent.click(screen.getByLabelText('Stop downloads on sonia'));
        expect(axios.put).toHaveBeenLastCalledWith(expect.stringMatching(/\/data\/fyers-accounts\/s1\/downloads$/), { on: false });
    });

    it('an account that may not download now shows the server\'s reason; a measured trading account says weekday nights are allowed (17-Dec-2026)', async () => {
        const tok = (label) => ({ origin: 'this stack', label, appId: 'X-100', validUntil: '2026-12-17T00:30:00Z' });
        const accounts = {
            asOf: '2026-12-17T01:00:00Z', prodError: null, download: { running: false }, rules: [],
            rows: [
                { id: 'm1', label: 'Main', client: 'YR…37', shared: 'production', off: null, nightOnly: true, downloads: null, token: tok('Main'), plan: 'standard', pacePerMin: 0, today: { requests: 0 },
                    paceWhy: 'trading account: a weekday night spends that day\'s 5,000-request cap, which its trades need — waits for the weekend (no day measured yet in which Fyers did not cap it)' },
                { id: 'm2', label: 'Main2', client: 'YR…38', shared: 'production', off: null, nightOnly: true, downloads: null, token: tok('Main2'), plan: 'standard', pacePerMin: 45, today: { requests: 9 }, uncappedDay: '2026-12-16' },
                { id: 'o1', label: 'mohit (production)', client: 'FA…94', shared: null, outsideUse: true, off: null, nightOnly: false, downloads: null, token: tok('mohit'), plan: 'prime', pacePerMin: 450, today: { requests: 0 } },
                { id: 's1', label: 'sonia', client: 'FA…89', shared: null, off: null, nightOnly: false, downloads: null, token: tok('sonia'), plan: 'standard', pacePerMin: 0, today: { requests: 0 },
                    paceWhy: 'downloads run only after market hours (weekdays 15:50–08:30 IST, all weekend)' },
            ],
        };
        axios.get.mockImplementation((url) => Promise.resolve({ data: /fyers-accounts/.test(url) ? accounts : payload }));
        render(<DataInventoryPanel />);
        const rows = await screen.findAllByTestId('fyers-account-row');
        expect(rows[0].textContent).toMatch(/spends that day's 5,000-request cap, which its trades need — waits for the weekend/);
        expect(rows[1].textContent).toMatch(/up to 45 a minute now/);
        expect(rows[1].textContent).toMatch(/no Fyers daily cap measured \(its server sent more than the plan's daily cap on 2026-12-16\) — weekday nights allowed/);
        expect(rows[2].textContent).toMatch(/up to 450 a minute now/);
        // 20-Dec-2026: the share is the server's number in the Limit column (editable), not a fixed 90% in the note
        expect(rows[2].textContent).toMatch(/downloads only — someone else also uses it through their own app/);
        expect(rows[3].textContent).toMatch(/downloads run only after market hours/);
        expect(rows[3].textContent).not.toMatch(/daily cap measured|someone else/);
    });

    it('formats bytes and both kinds of dates', () => {
        expect(bytes(2.09e9)).toBe('2.09 GB');
        expect(bytes(34e6)).toBe('34 MB');
        expect(bytes(null)).toBe('—');
        expect(when('2024-01-01')).toBe('Mon 1 Jan 2024');
        expect(when(null)).toBe('—');
    });
});
