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
        expect(box.textContent).toMatch(/Nightly collector production \(read-only\)/);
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

// 23-Dec-2026, user: "None of these get fixed on their own … please fix this": how long a just-expired contract is
// asked again, which older empty contracts are asked once more, from which day the indexes' 1-minute prices are saved
describe('Where market data lives: the download settings that hold a number or a day', () => {
    beforeEach(() => { vi.clearAllMocks(); });
    const defaults = { autoNight: true, manualAnyHours: true, waitForLive: true, expiredGraceDays: 7, emptyRecheckStrikes: 2, spotHistoryFrom: '2018-01-01' };
    const kinds = { autoNight: { type: 'bool' }, manualAnyHours: { type: 'bool' }, waitForLive: { type: 'bool' }, expiredGraceDays: { type: 'int', min: 1, max: 30 }, emptyRecheckStrikes: { type: 'int', min: 0, max: 10 }, spotHistoryFrom: { type: 'day', min: '2010-01-01' } };
    const page = (o = {}) => ({ data: {
        role: 'home', source: 'default connection', jobsFrom: 'this server', collector: { on: true, why: 'the home (production)', liveOpen: 0, night: true },
        settings: { ...defaults, waitForLive: false, emptyRecheckStrikes: 3 }, settingsSet: ['waitForLive', 'emptyRecheckStrikes'],
        settingsRange: { defaults, kinds }, jobs: [job()], rows: [coll()], ...o,
    } });

    it('shows each value with default or yours, and saves a change through the server', async () => {
        axios.get.mockResolvedValue(page());
        axios.put.mockResolvedValue({ data: { ok: true } });
        render(<MarketDataHomePanel />);
        const grace = await screen.findByTestId('setting-expiredGraceDays');
        expect(grace.textContent).toMatch(/^Ask again about a just-expired contract fordays after its expirydefault/);
        const box = screen.getByLabelText('Ask again about a just-expired contract for');
        expect(box.value).toBe('7');
        expect([box.min, box.max]).toEqual(['1', '30']);
        expect(screen.getByTestId('setting-emptyRecheckStrikes').textContent).toMatch(/yours \(default 2\)/);
        expect(screen.getByLabelText('Ask once more for an older empty contract within').value).toBe('3');
        expect(screen.getByLabelText('Save the indexes\' own 1-minute prices from').value).toBe('2018-01-01');
        // the switches say it too (the switch's own name stays its label)
        const settings = screen.getByTestId('collector-settings').textContent;
        expect(settings).toMatch(/Wait while a LIVE position is openyours \(default on\)/);
        expect(settings).toMatch(/Run now works at any hourdefault/);
        expect(screen.getByRole('switch', { name: 'Wait while a LIVE position is open' }).getAttribute('aria-checked')).toBe('false');
        fireEvent.change(box, { target: { value: '3' } });
        // the server keeps it: the page reads it back as yours
        axios.get.mockResolvedValue(page({ settings: { ...defaults, waitForLive: false, emptyRecheckStrikes: 3, expiredGraceDays: 3 }, settingsSet: ['waitForLive', 'emptyRecheckStrikes', 'expiredGraceDays'] }));
        fireEvent.click(screen.getByText('Save'));
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/home\/settings$/), { expiredGraceDays: 3 }));
        await waitFor(() => expect(screen.getByTestId('setting-expiredGraceDays').textContent).toMatch(/yours \(default 7\)/));
        expect(screen.queryByText('Save')).toBeNull();
        await waitFor(() => expect(screen.getByLabelText('Save the indexes\' own 1-minute prices from').disabled).toBe(false));
        fireEvent.change(screen.getByLabelText('Save the indexes\' own 1-minute prices from'), { target: { value: '2017-07-03' } });
        fireEvent.click(screen.getByText('Save'));
        await waitFor(() => expect(axios.put).toHaveBeenLastCalledWith(expect.stringMatching(/\/data\/home\/settings$/), { spotHistoryFrom: '2017-07-03' }));
    });

    it('"Use default" forgets yours; a refusal shows the server\'s words', async () => {
        axios.get.mockResolvedValue(page());
        axios.put.mockRejectedValueOnce({ response: { data: { error: 'emptyRecheckStrikes must be a whole number 0–10 (or null for the default, 2)' } } });
        render(<MarketDataHomePanel />);
        await screen.findByTestId('setting-emptyRecheckStrikes');
        expect(screen.getAllByText('Use default')).toHaveLength(1);   // only the one that is yours
        fireEvent.click(screen.getByText('Use default'));
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/home\/settings$/), { emptyRecheckStrikes: null }));
        expect(await screen.findByRole('status')).toHaveTextContent('emptyRecheckStrikes must be a whole number 0–10');
    });

    it('on a mirror they are shown read-only; a server from before them shows only the switches', async () => {
        axios.get.mockResolvedValue(page({ role: 'mirror', collector: null, mirror: { on: true }, jobsFrom: 'production (read-only)' }));
        const { unmount } = render(<MarketDataHomePanel />);
        await screen.findByTestId('setting-expiredGraceDays');
        expect(screen.getByLabelText('Ask again about a just-expired contract for').disabled).toBe(true);
        expect(screen.queryByText('Save')).toBeNull();
        expect(screen.queryByText('Use default')).toBeNull();
        unmount();
        axios.get.mockResolvedValue(page({ settings: { autoNight: true, manualAnyHours: true, waitForLive: true }, settingsSet: undefined, settingsRange: undefined }));
        render(<MarketDataHomePanel />);
        await screen.findByTestId('collector-settings');
        expect(screen.queryByTestId('setting-expiredGraceDays')).toBeNull();
        expect(screen.getAllByRole('switch')).toHaveLength(3);
    });
});

describe('Where market data lives: what is recorded and kept (23-Dec-2026, "we need to save everything")', () => {
    beforeEach(() => { vi.clearAllMocks(); });
    const defaults = { autoNight: true, manualAnyHours: true, waitForLive: true, expiredGraceDays: 7, emptyRecheckStrikes: 2, spotHistoryFrom: '2018-01-01',
        keepChainDays: 'forever', keepMcxChainDays: 'forever', keepDeltaChainDays: 365, chainStrikes: 50, mcxChainStrikes: 10, marksWings: 12, secondsWings: 12 };
    const kinds = { autoNight: { type: 'bool' }, manualAnyHours: { type: 'bool' }, waitForLive: { type: 'bool' }, expiredGraceDays: { type: 'int', min: 1, max: 30 }, emptyRecheckStrikes: { type: 'int', min: 0, max: 10 }, spotHistoryFrom: { type: 'day', min: '2010-01-01' },
        keepChainDays: { type: 'int', min: 30, max: 3650, word: 'forever' }, keepMcxChainDays: { type: 'int', min: 30, max: 3650, word: 'forever' }, keepDeltaChainDays: { type: 'int', min: 30, max: 3650, word: 'forever' },
        chainStrikes: { type: 'int', min: 3, max: 50 }, mcxChainStrikes: { type: 'int', min: 3, max: 50 }, marksWings: { type: 'int', min: 1, max: 200, word: 'all' }, secondsWings: { type: 'int', min: 0, max: 50 } };
    const page = (o = {}) => ({ data: {
        role: 'home', source: 'default connection', jobsFrom: 'this server', collector: { on: true, why: 'the home (production)', liveOpen: 0, night: true },
        settings: { ...defaults }, settingsSet: [], settingsRange: { defaults, kinds }, jobs: [job()], rows: [coll()], ...o,
    } });

    it('shows how long each recording is kept — forever ticked — and how wide each chain is, with its cost', async () => {
        axios.get.mockResolvedValue(page());
        render(<MarketDataHomePanel />);
        const box = await screen.findByTestId('recording-settings');
        expect(box.textContent).toMatch(/What is recorded and kept/);
        const forever = screen.getByLabelText('Keep the recorded NSE/BSE option chains for forever');
        expect(forever.checked).toBe(true);
        expect(screen.getByLabelText('Keep the recorded NSE/BSE option chains for').disabled).toBe(true);
        expect(screen.getByTestId('setting-keepChainDays').textContent).toMatch(/Fyers keeps no history of bid\/ask/);
        expect(screen.getByLabelText('Keep the recorded Delta Exchange option chains for').value).toBe('365');
        expect(screen.getByLabelText('Keep the recorded Delta Exchange option chains for forever').checked).toBe(false);
        expect(screen.getByLabelText('Strikes each side of the money in each recorded NSE/BSE chain').value).toBe('50');
        expect(screen.getByTestId('setting-chainStrikes').textContent).toMatch(/Fyers allows up to 50.*same one request a minute per index/);
        expect(screen.getByLabelText('Save expired index options at 1-minute within').value).toBe('12');
        expect(screen.getByTestId('setting-marksWings').textContent).toMatch(/about 327,000 requests/);
        expect(screen.getByTestId('setting-secondsWings').textContent).toMatch(/about 100 GB/);
    });

    it('saves a number of days, or the word: "every strike" sends \'all\'; a refusal shows the server\'s words', async () => {
        axios.get.mockResolvedValue(page());
        axios.put.mockResolvedValue({ data: { ok: true, notes: ['recorded Delta option chains: kept forever (was 365d)'] } });
        render(<MarketDataHomePanel />);
        await screen.findByTestId('recording-settings');
        // Delta: tick forever → Save sends the word; the server's note is shown (the reload reads back what it saved)
        fireEvent.click(screen.getByLabelText('Keep the recorded Delta Exchange option chains for forever'));
        axios.get.mockResolvedValue(page({ settings: { ...defaults, keepDeltaChainDays: 'forever' }, settingsSet: ['keepDeltaChainDays'] }));
        fireEvent.click(screen.getByText('Save'));
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/home\/settings$/), { keepDeltaChainDays: 'forever' }));
        expect(await screen.findByRole('status')).toHaveTextContent('setting saved — recorded Delta option chains: kept forever (was 365d)');
        await waitFor(() => expect(screen.getByTestId('setting-keepDeltaChainDays').textContent).toMatch(/yours \(default 365\)/));
        // every strike for the expired 1-minute download
        await waitFor(() => expect(screen.getByLabelText('Save expired index options at 1-minute within every strike').disabled).toBe(false));
        fireEvent.click(screen.getByLabelText('Save expired index options at 1-minute within every strike'));
        axios.get.mockResolvedValue(page({ settings: { ...defaults, keepDeltaChainDays: 'forever', marksWings: 'all' }, settingsSet: ['keepDeltaChainDays', 'marksWings'] }));
        fireEvent.click(screen.getByText('Save'));
        await waitFor(() => expect(axios.put).toHaveBeenLastCalledWith(expect.stringMatching(/\/data\/home\/settings$/), { marksWings: 'all' }));
        // NSE chains: untick forever, type days → a number; the server refuses (older chains exist) in its own words
        axios.put.mockRejectedValueOnce({ response: { data: { error: 'keeping 60d would delete 39,744 recorded NSE/BSE option chains from 2026-09-15 to 2026-10-24 at once. Fyers keeps no history of bid/ask, so they could never be downloaded again — nothing changed. Choose at least 101 days, or forever.' } } });
        await waitFor(() => expect(screen.getByLabelText('Keep the recorded NSE/BSE option chains for forever').disabled).toBe(false));
        fireEvent.click(screen.getByLabelText('Keep the recorded NSE/BSE option chains for forever'));
        fireEvent.change(screen.getByLabelText('Keep the recorded NSE/BSE option chains for'), { target: { value: '60' } });
        fireEvent.click(screen.getByText('Save'));
        await waitFor(() => expect(axios.put).toHaveBeenLastCalledWith(expect.stringMatching(/\/data\/home\/settings$/), { keepChainDays: 60 }));
        expect(await screen.findByRole('status')).toHaveTextContent('Choose at least 101 days, or forever.');
    });

    it('a yours that is a word says its default in words; a server from before these shows none of them', async () => {
        axios.get.mockResolvedValue(page({ settings: { ...defaults, keepChainDays: 400, marksWings: 'all' }, settingsSet: ['keepChainDays', 'marksWings'] }));
        const { unmount } = render(<MarketDataHomePanel />);
        await screen.findByTestId('recording-settings');
        expect(screen.getByTestId('setting-keepChainDays').textContent).toMatch(/yours \(default forever\)/);
        expect(screen.getByTestId('setting-marksWings').textContent).toMatch(/every strikeyours \(default 12\)/);
        expect(screen.getByLabelText('Save expired index options at 1-minute within every strike').checked).toBe(true);
        unmount();
        axios.get.mockResolvedValue(page({ settings: { autoNight: true, manualAnyHours: true, waitForLive: true, expiredGraceDays: 7, emptyRecheckStrikes: 2, spotHistoryFrom: '2018-01-01' } }));
        render(<MarketDataHomePanel />);
        await screen.findByTestId('setting-expiredGraceDays');
        expect(screen.queryByTestId('recording-settings')).toBeNull();
    });
});

describe('Where market data lives: what a run did, and Fyers\' own errors (25-Dec-2026)', () => {
    beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });
    const kinds = { errorRetries: { type: 'int', min: 0, max: 5 }, secondsErrorNights: { type: 'int', min: 1, max: 30 } };
    const home = (o) => ({ role: 'home', source: 'default connection', jobsFrom: 'this server', collector: { on: true, why: 'the home (production)' }, rows: [coll()], jobs: [job()],
        settings: { autoNight: true, manualAnyHours: true, waitForLive: true, errorRetries: 2, secondsErrorNights: 3 }, settingsSet: [], settingsRange: { defaults: { autoNight: true, manualAnyHours: true, waitForLive: true, errorRetries: 2, secondsErrorNights: 3 }, kinds }, ...o });
    it('says in words how often Fyers was asked and why so few times, and when the job looks again, in IST', async () => {
        axios.get.mockResolvedValue({ data: home({ jobs: [job({ id: 'index-marks', lastOutcome: 'complete', lastEnd: '2026-12-25T10:30:23Z', nextAt: '2026-12-26T10:30:23Z', next: 'complete — next try after 2026-12-26T10:30:23Z',
            facts: { requests: 105, saved: 92, already: 115577, failed: 0, stoppedBy: null, says: ['Asked Fyers 105 times. 92 contracts saved; 1,15,577 were saved before and are not asked for again.', 'Nothing else was left to ask for.'] } }),
        job({ id: 'seconds-backfill', lastOutcome: 'complete', lastEnd: '2026-12-25T16:29:00Z', facts: { requests: 394, saved: 296, failed: 98, stoppedBy: null, says: ['98 requests failed.'] } })] }) });
        render(<MarketDataHomePanel />);
        const [a, b] = await screen.findAllByTestId('market-data-job');
        expect(a.textContent).toMatch(/complete/);
        expect(a.textContent).toMatch(/Asked Fyers 105 times\. 92 contracts saved; 1,15,577 were saved before/);
        expect(a.textContent).toMatch(/next: looks again from 26 Dec 2026, 16:00 IST/);
        expect(a.textContent).not.toMatch(/T10:30:23/);
        expect(b.textContent).toMatch(/done, 98 failed/);
        expect(b.textContent).not.toMatch(/complete/);
    });
    it('how often to ask again when Fyers\' server fails: shown with its default, saved through the server, answered beside it', async () => {
        axios.get.mockResolvedValue({ data: home() });
        axios.put.mockResolvedValue({ data: { ok: true } });
        render(<MarketDataHomePanel />);
        const row = await screen.findByTestId('setting-errorRetries');
        expect(row.textContent).toMatch(/default/);
        const box = row.querySelector('input');
        expect(box.value).toBe('2');
        fireEvent.change(box, { target: { value: '4' } });
        fireEvent.click(screen.getByText('Save'));
        expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/data\/home\/settings$/), { errorRetries: 4 });
        const box2 = screen.getByTestId('collector-settings');
        await waitFor(() => expect(box2.textContent).toMatch(/setting saved/));
        expect(screen.getByTestId('setting-secondsErrorNights').textContent).toMatch(/nights/);
    });
});
