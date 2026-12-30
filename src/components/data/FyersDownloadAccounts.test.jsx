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

// 23-Dec-2026, user: "fix this also" — mohit was refused twice just after its 06:00 IST token change and stopped for the
// day; each account has a daily pause (default 05:45–06:45 IST for a "Downloads only" account), shown and editable
const quiet = (o) => ({ window: { from: '05:45', to: '06:45' }, set: false, off: false, defaultWindow: { from: '05:45', to: '06:45' }, now: null, maxHours: 12, ...o });

describe('Fyers accounts for downloads: the daily pause', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    it('shows the pause that applies (the default here) and that it is on now, with when it ends', async () => {
        axios.get.mockResolvedValue({ data: { rows: [row({ pacePerMin: 0, paceWhy: 'mohit pauses 05:45–06:45 IST every day', quiet: quiet({ now: { until: '2099-01-01T01:15:00Z', why: 'pauses' } }) })], rules: [] } });
        render(<FyersDownloadAccounts />);
        const q = await screen.findByTestId('quiet-control');
        expect(q.textContent).toMatch(/^daily pause 05:45–06:45 IST \(the default for a "Downloads only" account\) — paused now, back at 06:45 IST/);
        expect(screen.getByTestId('fyers-account-row').textContent).toMatch(/mohit pauses 05:45–06:45 IST every day/);
    });

    it('saves new times, switches the pause off, and goes back to the default — each one PUT with the server\'s check', async () => {
        axios.get.mockResolvedValue({ data: { rows: [row({ quiet: quiet() })], rules: [] } });
        axios.put.mockResolvedValue({ data: {} });
        render(<FyersDownloadAccounts />);
        await screen.findByTestId('quiet-control');
        expect(screen.getByText('Save pause').disabled).toBe(true);   // nothing changed yet
        fireEvent.change(screen.getByLabelText('mohit daily pause from'), { target: { value: '05:30' } });
        fireEvent.change(screen.getByLabelText('mohit daily pause to'), { target: { value: '07:00' } });
        fireEvent.click(screen.getByText('Save pause'));
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/fyers-accounts\/moh1\/quiet$/), { window: { from: '05:30', to: '07:00' } }));
        expect(await screen.findByRole('status')).toHaveTextContent('mohit: pauses 05:30–07:00 IST every day — used from its next run');
        await waitFor(() => expect(screen.getByText('No pause').disabled).toBe(false));
        fireEvent.click(screen.getByText('No pause'));
        await waitFor(() => expect(axios.put).toHaveBeenLastCalledWith(expect.stringMatching(/\/quiet$/), { window: 'off' }));
    });

    it('yours is marked, and "default" forgets it; switched off says so', async () => {
        axios.get.mockResolvedValue({ data: { rows: [row({ quiet: quiet({ window: null, set: true, off: true }) })], rules: [] } });
        axios.put.mockResolvedValue({ data: {} });
        render(<FyersDownloadAccounts />);
        expect((await screen.findByTestId('quiet-control')).textContent).toMatch(/^no daily pause \(yours: switched off\)/);
        expect(screen.queryByText('No pause')).toBeNull();
        fireEvent.click(screen.getByText('default'));
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/fyers-accounts\/moh1\/quiet$/), { window: null }));
    });

    it('a refused pause shows the server\'s words', async () => {
        axios.get.mockResolvedValue({ data: { rows: [row({ quiet: quiet() })], rules: [] } });
        axios.put.mockRejectedValue({ response: { data: { error: 'a daily pause is at most 12 hours — switch the account\'s downloads off instead' } } });
        render(<FyersDownloadAccounts />);
        await screen.findByTestId('quiet-control');
        fireEvent.change(screen.getByLabelText('mohit daily pause to'), { target: { value: '20:00' } });
        fireEvent.click(screen.getByText('Save pause'));
        expect(await screen.findByText(/Could not do it: a daily pause is at most 12 hours/)).toBeTruthy();
    });

    it('on a mirror the pause is shown, not editable; a server from before the pause shows nothing', async () => {
        axios.get.mockResolvedValue({ data: { role: 'mirror', settingsEditable: false, rows: [row({ quiet: quiet({ set: true, window: { from: '05:30', to: '06:30' } }) })], rules: [] } });
        const { unmount } = render(<FyersDownloadAccounts />);
        expect((await screen.findByTestId('quiet-control')).textContent).toBe('daily pause 05:30–06:30 IST (yours)');
        expect(screen.queryByLabelText('mohit daily pause from')).toBeNull();
        expect(screen.getByTestId('accounts-read-only').textContent).toMatch(/daily pause/);
        unmount();
        axios.get.mockResolvedValue({ data: { rows: [row()], rules: [] } });
        render(<FyersDownloadAccounts />);
        await screen.findByTestId('fyers-account-row');
        expect(screen.queryByTestId('quiet-control')).toBeNull();
    });
});

describe('Fyers accounts for downloads: an error is not a refusal (25-Dec-2026)', () => {
    beforeEach(() => { vi.clearAllMocks(); });
    const raw = '{"code":-99,"message":"Something went wrong. Please contact support","s":"error"}';
    it('Fyers\' own server failure: in words, with its time, that it does not hold the account back, and today\'s count', async () => {
        axios.get.mockResolvedValue({ data: { rules: [], rows: [row({ lastError: raw,
            lastErrorInfo: { kind: 'server', code: -99, message: 'Something went wrong. Please contact support', plain: "Fyers' own server failed on that request", holdsAccount: false, at: '2026-12-25T16:29:30Z' },
            today: { requests: 394, strikes: 0, retired: null, backAt: null, refusals: [], errors: [{ kind: 'server', code: -99, message: 'Something went wrong. Please contact support', plain: "Fyers' own server failed on that request", n: 97, lastAt: '2026-12-25T16:29:30Z', example: 'BSE:SENSEX25805FUT at 5S' }] } })] } });
        render(<FyersDownloadAccounts />);
        const last = await screen.findByTestId('last-error');
        expect(last.textContent).toMatch(/last error 25 Dec 2026, 21:59: Fyers' own server failed on that request \(code -99\)\. It does not hold this account back\./);
        expect(last.textContent).not.toMatch(/refusal/);
        const log = screen.getByTestId('error-log');
        expect(log.textContent).toMatch(/today's other errors \(97\)/);
        expect(log.textContent).toMatch(/97 times, last 21:59.*for example BSE:SENSEX25805FUT at 5S/);
    });
    it('an older server sends only the text: shown as an error from Fyers', async () => {
        axios.get.mockResolvedValue({ data: { rules: [], rows: [row({ lastError: raw })] } });
        render(<FyersDownloadAccounts />);
        expect((await screen.findByTestId('last-error')).textContent).toMatch(/^last error from Fyers: \{"code":-99/);
        expect(screen.queryByTestId('error-log')).toBeNull();
    });
});
