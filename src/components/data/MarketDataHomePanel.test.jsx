import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import MarketDataHomePanel from './MarketDataHomePanel.jsx';

vi.mock('axios', () => { const api = { get: vi.fn(), post: vi.fn() }; return { default: api, ...api }; });

const job = (o) => ({ id: 'mcx-marks', label: 'MCX options — 5-minute real prices', lane: 'fyers', writes: ['mcx_option_marks'], running: false, lastStart: null, lastEnd: null, lastOutcome: null, lastMinutes: null, lastCompleteAt: null, lastError: null, summary: [], next: null, ...o });
const coll = (o) => ({ name: 'mcx_option_marks', label: 'MCX option prices (5-minute closes)', source: 'Fyers expired data (the download pool)', backup: 'weekly', why: 'Fyers serves expired contracts for 2 years only', local: { count: 532, newest: '2026-12-15T21:00:00Z' }, ...o });

describe('Where market data lives', () => {
    beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });

    it('on a mirror: says it copies production, shows production\'s collector read-only (no Run now), each collection here vs production, and Sync now posts', async () => {
        axios.get.mockResolvedValue({ data: {
            role: 'mirror', source: 'production database (SSH tunnel), db trading_bot, read-only', jobsFrom: 'production (read-only)',
            mirror: { on: true, running: false, lastRun: { at: '2026-12-16T03:00:00Z', ok: true }, homeError: null },
            jobs: [job({ lastEnd: '2026-12-16T02:00:00Z', lastOutcome: 'partial', lastMinutes: 330, next: 'downloads run only after market hours (weekdays 15:50–08:30 IST, all weekend)' }),
                job({ id: 'delta-marks', label: 'Delta options — 5-minute marks', lane: 'public', lastOutcome: 'failed', lastEnd: '2026-12-16T01:00:00Z', lastError: 'Delta 503' })],
            rows: [coll({ home: { count: 900, newest: '2026-12-16T02:00:00Z' }, lastSyncAt: '2026-12-16T03:00:00Z', lastCopied: 12 }),
                coll({ name: 'delta_option_marks', label: 'Delta option prices (5-minute marks)', backup: 'none', why: 'Delta keeps every listed option', local: { count: 145000, newest: '2026-12-16T00:00:00Z' }, home: { count: 145000, newest: '2026-12-16T00:00:00Z' } })],
        } });
        axios.post.mockResolvedValue({ data: { started: true } });
        render(<MarketDataHomePanel />);
        const box = await screen.findByTestId('market-data-home');
        expect(await screen.findByText(/MIRRORS production/)).toBeTruthy();
        expect(box.textContent).toMatch(/Nightly collector \(production \(read-only\)\)/);
        expect(screen.queryByLabelText('Run mcx-marks now')).toBeNull();
        const jobs = screen.getAllByTestId('market-data-job');
        expect(jobs[0].textContent).toMatch(/stopped early/);
        expect(jobs[1].textContent).toMatch(/Delta 503/);
        const rows = screen.getAllByTestId('market-data-collection');
        expect(rows[0].textContent).toMatch(/production has newer documents/);
        expect(rows[1].textContent).toMatch(/not backed up/);
        expect(rows[1].textContent).not.toMatch(/newer documents/);
        fireEvent.click(screen.getByText('Sync now'));
        expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/data\/home\/mirror\/sync$/));
    });

    it('on the home: its own collector with Run now / Stop, and no production column', async () => {
        axios.get.mockResolvedValue({ data: {
            role: 'home', source: 'default connection', jobsFrom: 'this server', collector: { on: true, why: 'the home (production)' },
            jobs: [job({ running: true, lastStart: '2026-12-16T00:05:00Z' }), job({ id: 'bhavcopy', label: 'NSE/BSE F&O end-of-day files', lane: 'public', lastOutcome: 'complete', lastEnd: '2026-12-15T20:00:00Z' })],
            rows: [coll()],
        } });
        axios.post.mockResolvedValue({ data: { ok: true } });
        render(<MarketDataHomePanel />);
        expect(await screen.findByText(/HOME of downloaded market data/)).toBeTruthy();
        expect(screen.queryByText('Production')).toBeNull();
        fireEvent.click(screen.getByLabelText('Stop mcx-marks'));
        expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/data\/home\/collector\/mcx-marks\/stop$/));
        await waitFor(() => expect(screen.getByLabelText('Run bhavcopy now').disabled).toBe(false));   // buttons wait while a request is out
        fireEvent.click(screen.getByLabelText('Run bhavcopy now'));
        expect(axios.post).toHaveBeenLastCalledWith(expect.stringMatching(/\/data\/home\/collector\/bhavcopy\/run$/));
        expect(screen.getAllByTestId('market-data-job')[1].textContent).toMatch(/complete — nothing left/);
        expect(screen.getByTestId('market-data-home').textContent).not.toMatch(/LIVE position.* open now/);
    });

    it('on the home: says when open LIVE positions hold the downloads, or could not be read (17-Dec-2026)', async () => {
        for (const [liveOpen, re] of [[2, /2 LIVE positions open now: downloads wait\./], [1, /1 LIVE position open now: downloads wait\./], [null, /Open LIVE positions could not be read: nothing starts until they can\./]]) {
            axios.get.mockResolvedValue({ data: {
                role: 'home', source: 'default connection', jobsFrom: 'this server', collector: { on: true, why: 'the home (production)', liveOpen },
                jobs: [job({ next: 'waits: LIVE' })], rows: [coll()],
            } });
            const { unmount } = render(<MarketDataHomePanel />);
            await screen.findByText(/HOME of downloaded market data/);
            expect(screen.getByTestId('market-data-home').textContent).toMatch(re);
            unmount();
        }
    });
});
