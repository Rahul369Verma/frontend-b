import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import FyersDownloadAccounts from './FyersDownloadAccounts.jsx';

vi.mock('axios', () => { const api = { get: vi.fn(), put: vi.fn(), post: vi.fn() }; return { default: api, ...api }; });

// User, 20-Dec-2026: "how much limit i can use"; "mohit already has two per-minute refusals today — this should also
// show in the frontend"; "everything should be dynamic and visible on frontend and editable from frontend".
const row = (o) => ({
    id: 'moh1', label: 'mohit', client: 'FA…94', plan: 'prime', declaredPlan: 'prime', noDailyCapDay: '2026-12-18', outsideUse: true, shared: null,
    token: { origin: 'this stack', label: 'mohit', validUntil: '2026-12-21T00:30:00Z' }, pacePerMin: 450,
    limit: { perSec: 8, perMin: 450, perDay: 450000, plan: { perSec: 10, perMin: 500, perDay: 500000 }, sharePct: null, defaultSharePct: 90 },
    strikes: { retireAfter: null, defaultLimit: 2, limitToday: 2, fyersBlocksAfter: 3, allowedAgainToday: false },
    useAgain: { ok: false, why: 'it is not stopped for today' },
    today: { requests: 23, strikes: 0, retired: null, backAt: null, refusals: [] },
    ...o,
});
const stopped = row({
    useAgain: { ok: true, stopsAt: 3 },
    today: { requests: 23, strikes: 2, retired: 'refused at the per-minute limit 2× today', backAt: '2099-01-01T18:30:00Z',
        refusals: [{ at: '2026-12-20T03:10:00Z', kind: 'rateLimit', what: 'expiredIntraday', text: '{"code":-360,"message":"You\'ve reached your API request limit"}' }] },
});

describe('Fyers accounts for downloads: limits, refusals, Use again now', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    it('shows each account\'s limit for downloads (share of its plan) and saves a new share', async () => {
        axios.get.mockResolvedValue({ data: { rows: [row()], rules: [] } });
        axios.put.mockResolvedValue({ data: { id: 'moh1', sharePct: 70 } });
        render(<FyersDownloadAccounts />);
        expect((await screen.findByTestId('limit-line')).textContent).toBe('450 a minute · 4,50,000 a day — 90% (default) of Prime (500 a minute, 5,00,000 a day)');
        fireEvent.change(screen.getByLabelText("Share of mohit's limit"), { target: { value: '70' } });
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/fyers-accounts\/moh1\/share$/), { pct: 70 }));
        expect(await screen.findByRole('status')).toHaveTextContent(/mohit: 70% of its limit — used from its next run/);
        fireEvent.change(screen.getByLabelText("Share of mohit's limit"), { target: { value: '' } });
        await waitFor(() => expect(axios.put).toHaveBeenLastCalledWith(expect.stringMatching(/\/share$/), { pct: null }));
    });

    it('a stopped account: how many refusals, when it comes back, Fyers\' words, and Use again now after a confirm', async () => {
        axios.get.mockResolvedValue({ data: { rows: [stopped], rules: [] } });
        axios.post.mockResolvedValue({ data: { stopsAt: 3, why: 'downloads again until its next per-minute refusal (the 3rd today), then stops until 00:00 IST' } });
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
        render(<FyersDownloadAccounts />);
        const banner = await screen.findByTestId('accounts-stopped');
        expect(banner.textContent).toMatch(/Stopped for today: mohit \(2 per-minute refusals, back at 00:00 IST, in /);
        const r = screen.getByTestId('fyers-account-row');
        expect(r.textContent).toMatch(/stopped for today: refused at the per-minute limit 2× today/);
        expect(screen.getByTestId('refusal-line').textContent).toBe('2 per-minute refusals today — stops for the day at 2 (default); Fyers blocks the account for the day after 3');
        expect(screen.getByTestId('refusal-log').textContent).toMatch(/per-minute limit \(expiredIntraday\): .*API request limit/);
        fireEvent.click(screen.getByLabelText('Use mohit again now'));
        await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/data\/fyers-accounts\/moh1\/use-again$/)));
        expect(confirm.mock.calls[0][0]).toMatch(/refused it 2 times today.*\(the 3rd today\)/);
        expect(await screen.findByRole('status')).toHaveTextContent(/Run now under "Where market data lives" starts one at once/);
        confirm.mockRestore();
    });

    it('Use again now is not offered when one more refusal could block the account — the reason is shown', async () => {
        axios.get.mockResolvedValue({ data: { rows: [row({ useAgain: { ok: false, why: 'it was refused 3× today: one more refusal would block this Fyers user\'s API for the rest of the day (Fyers blocks after 3)' }, today: { requests: 50, strikes: 3, retired: 'refused at the per-minute limit 3× today', backAt: '2099-01-01T18:30:00Z', refusals: [] } })], rules: [] } });
        render(<FyersDownloadAccounts />);
        await screen.findByTestId('accounts-stopped');
        expect(screen.queryByLabelText('Use mohit again now')).toBeNull();
        expect(screen.getByTestId('fyers-account-row').textContent).toMatch(/can't be used again today: it was refused 3× today: one more refusal would block/);
    });

    it('the user sets after how many refusals an account stops for the day (1–3), or the default', async () => {
        axios.get.mockResolvedValue({ data: { rows: [row()], rules: [] } });
        axios.put.mockResolvedValue({ data: {} });
        render(<FyersDownloadAccounts />);
        const sel = await screen.findByLabelText('Stop mohit after refusals');
        expect(Array.from(sel.options).map((o) => o.textContent)).toEqual(['default (2)', '1 refusal', '2 refusals', '3 refusals']);
        fireEvent.change(sel, { target: { value: '1' } });
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/fyers-accounts\/moh1\/stop-after$/), { n: 1 }));
    });

    it('a refused change says what went wrong', async () => {
        axios.get.mockResolvedValue({ data: { rows: [row()], rules: [] } });
        axios.put.mockRejectedValue({ response: { data: { error: 'share must be 5–100 (%) or null for the default (90%)' } } });
        render(<FyersDownloadAccounts />);
        fireEvent.change(await screen.findByLabelText("Share of mohit's limit"), { target: { value: '5' } });
        expect(await screen.findByText(/Could not do it: share must be 5–100/)).toBeTruthy();
    });

    it('on a mirror (dev) the download settings are production\'s: shown, not editable, and the page says where to change them', async () => {
        axios.get.mockResolvedValue({ data: { role: 'mirror', settingsEditable: false, rows: [stopped], rules: [] } });
        render(<FyersDownloadAccounts />);
        expect((await screen.findByTestId('accounts-read-only')).textContent).toMatch(/change them on production's Data Manager/);
        expect(screen.getByLabelText("Share of mohit's limit").disabled).toBe(true);
        expect(screen.getByLabelText('Stop mohit after refusals').disabled).toBe(true);
        expect(screen.queryByLabelText('Use mohit again now')).toBeNull();
        expect(screen.getByTestId('accounts-stopped').textContent).toMatch(/Stopped for today: mohit/);
    });
});
