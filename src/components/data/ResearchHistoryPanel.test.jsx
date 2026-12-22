import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import ResearchHistoryPanel from './ResearchHistoryPanel.jsx';
import { routeText, todayText, strikesText, settingOrigin } from './researchHistoryFormat.js';

vi.mock('axios', () => { const api = { get: vi.fn(), put: vi.fn(), post: vi.fn() }; return { default: api, ...api }; });

// User, 22-Dec-2026: "why download is slow because we have fyers prime in Mohit please save that in your mind and
// always use that". Backend: logic/services/researchHistory.js, GET /api/data/research-history.
const settings = (o = {}) => ({
    on: { value: true, default: true, yours: false },
    perMin: { value: 200, default: 200, yours: false, min: 10, max: 450 },
    stopAfter: { value: 1, default: 1, yours: false, min: 1, max: 2 },
    ...o,
});
const strikes = (o = {}) => ({ home: 0, here: 0, together: 0, limit: 2, ownLimit: 1, fyersBlocksAfter: 3, ...o });
const viaMohit = (o = {}) => ({
    route: { via: 'mohit', client: 'FA…94', plan: 'prime', token: { origin: 'production', validUntil: '2026-12-23T00:30:00Z' }, pacePerMin: 200, perSec: 4, why: null },
    settings: settings(), today: { requests: 700, ok: 698, fallbacks: 2, refusals: [], strikes: strikes() }, logins: [], useAgain: { ok: false, why: 'research here is not stopped by its own refusals' }, rules: ['Live trading never uses it.'],
    ...o,
});
const offProd = viaMohit({
    route: { via: null, why: 'mohit stopped for today on production (refused at the per-minute limit 2× today) — back at 00:00 IST', account: { label: 'mohit', client: 'FA…94' }, backAt: '2099-01-01T18:30:00Z' },
    today: { requests: 0, ok: 0, fallbacks: 0, refusals: [], strikes: strikes({ home: 2, together: 2 }) },
});

describe('Research history: the route, its settings, today', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    it('shows the route through the Prime account and saves a new pace (default or yours)', async () => {
        axios.get.mockResolvedValue({ data: viaMohit() });
        axios.put.mockResolvedValue({ data: viaMohit({ settings: settings({ perMin: { value: 300, default: 200, yours: true, min: 10, max: 450 } }) }) });
        render(<ResearchHistoryPanel />);
        expect((await screen.findByTestId('research-route')).textContent).toMatch(/^Now through mohit \(Prime\) — token borrowed from production until .* · up to 200 a minute, 4 a second$/);
        expect(screen.getByTestId('research-today').textContent).toBe('Today here: 700 requests, 698 served, 2 fell back to the trading account.');
        const input = screen.getByLabelText('Research pace per minute');
        expect(input.value).toBe('200');
        fireEvent.change(input, { target: { value: '300' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/research-history\/settings$/), { perMin: 300 }));
        expect(await screen.findByRole('status')).toHaveTextContent('Pace 300 a minute.');
        expect(screen.getByTestId('research-settings')).toHaveTextContent('yours (default 200)');
    });

    it('a pace outside the server\'s limits cannot be saved and says the range', async () => {
        axios.get.mockResolvedValue({ data: viaMohit() });
        render(<ResearchHistoryPanel />);
        const input = await screen.findByLabelText('Research pace per minute');
        fireEvent.change(input, { target: { value: '600' } });
        expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
        expect(screen.getByTestId('research-settings')).toHaveTextContent('10–450 a minute');
    });

    it('off the Prime account: says why, production\'s and our refusals, and when it comes back', async () => {
        axios.get.mockResolvedValue({ data: offProd });
        render(<ResearchHistoryPanel />);
        expect((await screen.findByTestId('research-route')).textContent).toBe("Now through this server's trading account — mohit stopped for today on production (refused at the per-minute limit 2× today) — back at 00:00 IST");
        expect(screen.getByText(/Per-minute refusals today: production 2, here 0/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Use again now' })).toBeNull();   // production's stop is lifted on production
    });

    it('stopped here by its own refusal: Use again now asks first, then posts', async () => {
        const stoppedHere = viaMohit({
            route: { via: null, why: 'mohit stopped for today here after 1 per-minute refusal (your setting: stop after 1) — back at 00:00 IST, or Use again now', backAt: '2099-01-01T18:30:00Z' },
            today: { requests: 10, ok: 9, fallbacks: 1, refusals: [{ at: '2026-12-22T14:00:00Z', kind: 'per-minute limit', text: '{"code":-360}' }], strikes: strikes({ here: 1, together: 1 }) },
            useAgain: { ok: true },
        });
        axios.get.mockResolvedValue({ data: stoppedHere });
        axios.post.mockResolvedValue({ data: viaMohit() });
        const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
        render(<ResearchHistoryPanel />);
        fireEvent.click(await screen.findByRole('button', { name: 'Use again now' }));
        await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/data\/research-history\/use-again$/)));
        expect(ask).toHaveBeenCalled();
        ask.mockRestore();
    });

    it('switch off and back to the default', async () => {
        axios.get.mockResolvedValue({ data: viaMohit() });
        axios.put.mockResolvedValue({ data: viaMohit({ settings: settings({ on: { value: false, default: true, yours: true } }) }) });
        render(<ResearchHistoryPanel />);
        fireEvent.click(await screen.findByRole('button', { name: 'Stop using the Prime account for research' }));
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/settings$/), { on: false }));
        fireEvent.click(await screen.findByRole('button', { name: 'default' }));
        await waitFor(() => expect(axios.put).toHaveBeenLastCalledWith(expect.stringMatching(/\/settings$/), { on: null }));
    });

    it('an answer without a route (an older server) is said, not rendered half', async () => {
        axios.get.mockResolvedValue({ data: { rows: [] } });
        render(<ResearchHistoryPanel />);
        expect(await screen.findByText(/does not report research history/)).toBeInTheDocument();
        expect(screen.queryByTestId('research-route')).toBeNull();
    });

    it('words', () => {
        expect(routeText({ route: { via: null, why: null } })).toBe("Now through this server's trading account — no Prime account to use");
        expect(todayText(null)).toBe('No Prime account in use today.');
        expect(routeText({ route: { via: 'mohit', token: { origin: 'production' }, pacePerMin: 200, perSec: 3, beside: 'seconds-backfill' } }))
            .toBe('Now through mohit (Prime) — token borrowed from production · up to 200 a minute, 3 a second · beside production\'s "seconds-backfill" download (both within 90% of the minute)');
        expect(strikesText({ strikes: strikes({ home: 1, here: 1, together: 2 }) })).toBe("Per-minute refusals today: production 1, here 1 — this account's limit 2 a day (here: stop after 1); Fyers blocks the user for the day after 3.");
        expect(settingOrigin({ value: 1, default: 1, yours: false })).toBe('default');
    });
});
