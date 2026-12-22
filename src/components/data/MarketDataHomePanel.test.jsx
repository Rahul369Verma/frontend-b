import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import MarketDataHomePanel from './MarketDataHomePanel.jsx';

vi.mock('axios', () => { const api = { get: vi.fn(), post: vi.fn(), put: vi.fn() }; return { default: api, ...api }; });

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

    // 20-Dec-2026, user: "if i want to start download now, frontend should give all the access to start pause …";
    // "everything should be dynamic and visible on frontend and editable from frontend"
    const schedule = { every: 360, retry: 5, maxMin: 480, set: {}, defaults: { every: 360, retry: 5, maxMin: 480 } };
    const home = (o = {}) => ({ data: {
        role: 'home', source: 'default connection', jobsFrom: 'this server', collector: { on: true, why: 'the home (production)', liveOpen: 0, night: false },
        settings: { autoNight: true, manualAnyHours: true, waitForLive: true },
        jobs: [job({ id: 'seconds-backfill', label: 'Every expired option and future — 5-second bars', schedule }), job({ id: 'day-bars', label: 'Each finished day', lane: 'fyers-standard', paused: true, pausedAt: '2026-12-20T09:00:00Z', schedule, next: 'paused by you — Resume or Run now' })],
        rows: [coll()], ...o,
    } });

    it('on the home: the three settings are switches you can change; each PUTs the one setting', async () => {
        axios.get.mockResolvedValue(home());
        axios.put.mockResolvedValue({ data: { ok: true } });
        render(<MarketDataHomePanel />);
        const box = await screen.findByTestId('collector-settings');
        const sw = screen.getAllByRole('switch');
        expect(sw.map((x) => x.getAttribute('aria-checked'))).toEqual(['true', 'true', 'true']);
        expect(box.textContent).toMatch(/Start downloads by themselves after market hours/);
        expect(box.textContent).toMatch(/Run now works at any hour/);
        expect(box.textContent).toMatch(/Wait while a LIVE position is open/);
        expect(screen.getByRole('switch', { name: 'Wait while a LIVE position is open' })).toBeTruthy();
        fireEvent.click(screen.getByRole('switch', { name: 'Start downloads by themselves after market hours' }));
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/home\/settings$/), { autoNight: false }));
        expect(screen.getByTestId('market-data-home').textContent).toMatch(/Now: market hours\./);
    });

    it('on the home: Pause / Resume per job, and a paused job says so', async () => {
        axios.get.mockResolvedValue(home());
        axios.post.mockResolvedValue({ data: { ok: true } });
        render(<MarketDataHomePanel />);
        await screen.findByTestId('collector-settings');
        const jobs = screen.getAllByTestId('market-data-job');
        expect(jobs[1].textContent).toMatch(/paused/);
        expect(jobs[1].textContent).toMatch(/next: paused by you — Resume or Run now/);
        fireEvent.click(screen.getByLabelText('Pause seconds-backfill'));
        await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/data\/home\/collector\/seconds-backfill\/pause$/)));
        await waitFor(() => expect(screen.getByLabelText('Resume day-bars').disabled).toBe(false));
        fireEvent.click(screen.getByLabelText('Resume day-bars'));
        await waitFor(() => expect(axios.post).toHaveBeenLastCalledWith(expect.stringMatching(/\/data\/home\/collector\/day-bars\/resume$/)));
        expect(screen.queryByLabelText('Pause day-bars')).toBeNull();
    });

    it('on the home: a job\'s schedule is shown and saved in minutes', async () => {
        axios.get.mockResolvedValue(home());
        axios.put.mockResolvedValue({ data: { ok: true } });
        render(<MarketDataHomePanel />);
        await screen.findByTestId('collector-settings');
        const sched = screen.getAllByTestId('job-schedule')[0];
        expect(sched.textContent).toMatch(/schedule: again after 6 h, retry after 5 min, at most 8 h a run/);
        fireEvent.change(screen.getByLabelText('seconds-backfill maxMin minutes'), { target: { value: '600' } });
        fireEvent.click(screen.getAllByText('Save schedule')[0]);
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/home\/collector\/seconds-backfill\/schedule$/), { every: 360, retry: 5, maxMin: 600 }));
    });

    it('a running job shows its live output and that you started it', async () => {
        axios.get.mockResolvedValue(home({ jobs: [job({ id: 'seconds-backfill', running: true, lastStart: '2026-12-20T10:00:00Z', trigger: 'manual', anyHours: true, tail: 'live: 45838 symbols due tonight\n  spot: 8 of 8 saved', schedule })] }));
        render(<MarketDataHomePanel />);
        await screen.findByTestId('collector-settings');
        const j = screen.getByTestId('market-data-job');
        expect(j.textContent).toMatch(/started by you, not stopped by market hours/);
        expect(j.textContent).toMatch(/spot: 8 of 8 saved/);
        expect(screen.getByLabelText('Stop seconds-backfill')).toBeTruthy();
    });

    it('on a mirror: production\'s settings are shown, switched off for editing, with where to change them', async () => {
        axios.get.mockResolvedValue({ data: { role: 'mirror', source: 'x', jobsFrom: 'production (read-only)', mirror: { on: true }, settings: { autoNight: true, manualAnyHours: false, waitForLive: true }, jobs: [job({ schedule })], rows: [coll()] } });
        render(<MarketDataHomePanel />);
        const box = await screen.findByTestId('collector-settings');
        expect(screen.getAllByRole('switch').every((x) => x.disabled)).toBe(true);
        expect(screen.getAllByRole('switch')[1].getAttribute('aria-checked')).toBe('false');
        expect(box.textContent).toMatch(/change them on production's Data Manager/);
        expect(screen.queryByLabelText('Pause mcx-marks')).toBeNull();
        expect(screen.getByTestId('market-data-job').textContent).toMatch(/schedule: again after 6 h/);
    });
});
