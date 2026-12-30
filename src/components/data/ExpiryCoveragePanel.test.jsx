import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import ExpiryCoveragePanel from './ExpiryCoveragePanel.jsx';

vi.mock('axios', () => { const api = { get: vi.fn() }; return { default: api, ...api }; });
const store = (o) => ({ total: 66, whole: 66, short: 0, empty: 0, absent: 0, gap: false, lastDay: null, askedAt: null, next: { state: 'whole', count: 0, text: 'Nothing is missing.' }, ...o });
const older = { state: 'older', count: 63, text: 'Not asked for again by the version production runs. The new version asks for all 63 again at its first run.' };
const payload = (o = {}) => ({
    days: 45, gapShare: 0.9, gaps: 2, generatedAt: '2026-12-25T18:12:00Z', cached: false, secondsError: null,
    settings: { expiredGraceDays: 7, emptyRecheckStrikes: 2, secondsErrorNights: 3 },
    collector: { asksAgain: false, why: 'Production runs a version from before 23-Dec-2026: it asks for an expired contract once and never again.' },
    rows: [
        { u: 'NIFTY', expiry: '2026-12-22', gap: true, further: 392, minute: store({ whole: 3, short: 63, gap: true, next: older }), seconds: store({ whole: 3, short: 63, gap: true, next: older }) },
        { u: 'NIFTY', expiry: '2026-12-15', gap: true, further: 0, minute: store({ whole: 0, empty: 66, gap: true, next: older }), seconds: store({ whole: 0, absent: 66, gap: true, next: { state: 'waits', count: 66, text: 'Asked for once their 1-minute prices have arrived.' } }) },
        { u: 'NIFTY', expiry: '2026-12-08', gap: false, further: 0, minute: store(), seconds: store() },
    ],
    failures: [{ u: 'SENSEX', kind: 'future', state: 'none', count: 62, from: '2024-01-05', to: '2025-08-05', examples: ['BSE:SENSEX25805FUT'], error: { kind: 'server', code: -99, message: 'Something went wrong. Please contact support', plain: "Fyers' own server failed on that request" }, next: 'Saved at 1 minute at the next run.' }],
    ...o,
});

describe('Did the latest expiries arrive whole?', () => {
    beforeEach(() => { axios.get.mockReset(); localStorage.clear(); });
    it('each expiry at 1 minute and 5 seconds, what is missing, what happens next, and that production runs an older version', async () => {
        axios.get.mockResolvedValue({ data: payload() });
        render(<ExpiryCoveragePanel />);
        const rows = await screen.findAllByTestId('expiry-row');
        expect(rows).toHaveLength(3);
        expect(rows[0].textContent).toMatch(/NIFTYTue 22 Dec 20263 of 6663 stop earlier/);
        expect(rows[0].textContent).toMatch(/392 strikes farther out are not checked here/);
        expect(rows[0].textContent.match(/The new version asks for all 63/g)).toHaveLength(1);   // both stores say the same: once
        expect(rows[1].textContent).toMatch(/66 empty.*66 not asked for yet.*5 seconds: Asked for once/);
        expect(rows[2].textContent).toMatch(/All 66.*Nothing is missing\./);
        expect(screen.getByTestId('older-collector').textContent).toMatch(/asks for an expired contract once and never again/);
        expect(screen.getByTestId('expiry-coverage').textContent).toMatch(/2 of 3 expiries miss that day/);
        const f = screen.getByTestId('expiry-failures').textContent;
        expect(f).toMatch(/62 SENSEX futures, expiries 5 Jan 2024 to 5 Aug 2025/);
        expect(f).toMatch(/Fyers' own server failed on that request \(its code -99: “Something went wrong\. Please contact support”\)\. Saved at 1 minute/);
    });
    it('shows only the ones that miss their day, another span of days, and reads again', async () => {
        axios.get.mockResolvedValue({ data: payload() });
        render(<ExpiryCoveragePanel />);
        await screen.findAllByTestId('expiry-row');
        fireEvent.click(screen.getByText('Missing their last day (2)'));
        expect(screen.getAllByTestId('expiry-row')).toHaveLength(2);
        fireEvent.click(screen.getByText('4 months'));
        await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith(expect.stringMatching(/\/data\/expiries\?days=120$/), expect.anything()));
        fireEvent.click(await screen.findByText('Read again'));
        await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith(expect.stringMatching(/days=120&refresh=1$/), expect.anything()));
        expect(await screen.findByText('Read again')).toBeTruthy();
    });
    it('a slow answer for the span picked before never replaces the one picked now', async () => {
        axios.get.mockResolvedValueOnce({ data: payload() });
        render(<ExpiryCoveragePanel />);
        await screen.findAllByTestId('expiry-row');
        const late = [];
        axios.get.mockImplementation(() => new Promise((ok, no) => { late.push({ ok, no }); }));
        fireEvent.click(screen.getByText('4 months'));
        await waitFor(() => expect(late).toHaveLength(1));
        fireEvent.click(screen.getByText('2 weeks'));
        await waitFor(() => expect(late).toHaveLength(2));
        late[1].ok({ data: payload({ days: 14, rows: payload().rows.slice(0, 1), gaps: 1 }) });
        await waitFor(() => expect(screen.getAllByTestId('expiry-row')).toHaveLength(1));
        late[0].no(new Error('timeout of 60000ms exceeded'));                          // the four months, too late
        await new Promise((r) => setTimeout(r, 0));
        expect(screen.getByTestId('expiry-coverage').textContent).toMatch(/In the last 14 days/);
        expect(screen.queryByText(/Could not read it/)).toBeNull();
    });
    it('the 5-second store not readable: said, the 1-minute part still shows; an older server and a failure are told apart', async () => {
        axios.get.mockResolvedValue({ data: payload({ secondsError: 'the tunnel is down', failures: [], rows: [{ ...payload().rows[2], seconds: null }] }) });
        const one = render(<ExpiryCoveragePanel />);
        expect((await screen.findByTestId('expiry-row')).textContent).toMatch(/All 66.*could not be read/);
        expect(screen.getByText(/could not be read: the tunnel is down/)).toBeTruthy();
        one.unmount();
        axios.get.mockRejectedValue({ message: 'Request failed with status code 404', response: { status: 404, data: 'Cannot GET' } });
        const two = render(<ExpiryCoveragePanel />);
        expect(await screen.findByText(/needs a newer version of this server/)).toBeTruthy();
        two.unmount();
        axios.get.mockRejectedValue({ message: 'timeout of 60000ms exceeded' });
        render(<ExpiryCoveragePanel />);
        expect(await screen.findByText(/Could not read it: timeout/)).toBeTruthy();
    });
});
