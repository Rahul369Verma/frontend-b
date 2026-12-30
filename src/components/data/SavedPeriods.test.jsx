// Which period is saved and which is pending, per downloaded collection (26-Dec-2026, GET /api/data/home/coverage).
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import axios from 'axios';
import SavedPeriods from './SavedPeriods.jsx';
import { axisOf, marksOf, pendingLines, pendingText, savedText } from './savedPeriodsModel.js';
import { dayAt } from './coverageModel.js';

vi.mock('axios');
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const options = { key: 'index-options', title: 'Index options', step: '5 seconds', first: '2021-12-28', last: '2026-12-24', saved: 6000, unit: 'contract', notes: ['Fyers has no prices for 8,937 more contracts: nothing to download.'],
    segments: [{ from: '2018-09-20', to: '2021-12-27', state: 'pending' }, { from: '2021-12-28', to: '2026-12-24', state: 'saved' }],
    pending: [{ from: '2018-09-20', to: '2021-12-27', state: 'pending', count: 4000, unit: 'contract', text: 'not downloaded yet' }],
    parts: [{ name: 'NIFTY', first: '2021-12-28', last: '2026-12-22', rows: 4000 }, { name: 'SENSEX', first: '2023-08-07', last: '2026-12-24', rows: 2000 }] };
const gap = (name, day, count, of, text) => ({ name, from: day, to: day, state: 'part', count, of, unit: 'contract', text });
const marks = { key: 'index-marks', title: 'All six indexes', basis: 'expiry', step: '1 minute', first: '2018-10-11', last: '2026-12-24', saved: 106411, unit: 'contract', notes: [], segments: [{ from: '2018-10-11', to: '2026-12-24', state: 'saved' }],
    pending: [gap('SENSEX', '2026-12-17', 39, 78, 'asked for again'), gap('NIFTY', '2026-12-22', 63, 66, 'asked for again')] };
const cov = { today: '2026-12-26', generatedAt: '2026-12-26T07:50:00Z', collections: { fyers_day_bars: { tracks: [options] }, fyers_bar_contracts: { sameAs: 'fyers_day_bars' }, fo_bhavcopy_days: { tracks: [{ key: 'b', title: 'Six indexes', first: '2024-01-01', last: '2026-12-24', saved: 4410, unit: 'index-day', notes: [], pending: [], segments: [{ from: '2024-01-01', to: '2026-12-24', state: 'saved' }] }] } } };
const row = (o) => ({ name: 'fo_bhavcopy_days', label: 'End-of-day files', source: 'NSE and BSE', backup: 'weekly', why: 'small', mirrored: true, local: { count: 4410, newest: '2026-12-25T10:00:00Z' }, home: { count: 4410, newest: '2026-12-25T10:00:00Z' }, lastSyncAt: '2026-12-26T07:30:00Z', ...o });
const bars = row({ name: 'fyers_day_bars', label: 'Intraday bars', backup: 'none', why: 'too large', mirrored: false, lastSyncAt: null, local: { count: 0, newest: null }, home: { count: 1934323, newest: '2026-12-26T07:15:00Z' } });

describe('the words and marks', () => {
    it('from and to, saved and pending', () => {
        expect(savedText(options)).toBe('28 Dec 2021 to 24 Dec 2026');
        expect(pendingText(options)).toBe('20 Sep 2018 to 27 Dec 2021');
        expect(pendingLines(options)).toEqual(['20 Sep 2018 to 27 Dec 2021 (4,000 contracts): not downloaded yet.']);
        expect(savedText(marks)).toBe('expiries 11 Oct 2018 to 24 Dec 2026');
        expect(pendingText({ pending: [] })).toBeNull();
    });
    it('expiries that wait for the same thing share one line and one mark; each is still named', () => {
        expect(pendingText(marks)).toBe('2 expiries, 17 Dec 2026 to 22 Dec 2026');
        expect(pendingLines(marks)).toEqual(['SENSEX 17 Dec 2026 (39 of 78 contracts), NIFTY 22 Dec 2026 (63 of 66 contracts): asked for again.']);
        expect(marksOf(marks)).toEqual([{ from: '2018-10-11', to: '2026-12-24', state: 'saved' }, { from: '2026-12-17', to: '2026-12-22', state: 'part' }]);
    });
    it('the axis starts at the first day saved or pending anywhere', () => {
        const a = axisOf(cov);
        expect([dayAt(a.from), dayAt(a.to)]).toEqual(['2018-09-20', '2026-12-26']);
    });
});

describe('Downloaded collections: which period is saved, which is pending', () => {
    it('says from, to and what is pending beside the line; what is pending comes first; opens into each index', async () => {
        axios.get.mockResolvedValue({ data: cov });
        render(<SavedPeriods rows={[row(), bars, row({ name: 'fyers_bar_contracts', label: 'Which days' })]} mirror />);
        const track = await screen.findByTestId('saved-track-index-options');
        expect(track.textContent).toMatch(/Saved28 Dec 2021 to 24 Dec 2026Pending20 Sep 2018 to 27 Dec 2021/);
        expect([...track.querySelectorAll('[data-state]')].map((x) => x.dataset.state)).toEqual(['saved', 'pending']);
        const rows = screen.getAllByTestId('market-data-collection');
        expect(rows[0].textContent).toMatch(/Intraday bars.*some pending/);
        expect(rows[1].textContent).toMatch(/End-of-day files.*nothing pending/);
        expect(rows[2].textContent).toMatch(/The same periods as “Intraday bars”/);
        expect(screen.queryByTestId('saved-parts')).toBeNull();
        fireEvent.click(within(track).getByRole('button', { name: /show each one/ }));
        expect(screen.getByTestId('saved-parts').textContent).toMatch(/SENSEX7 Aug 2023 to 24 Dec 2026/);
    });
    it('a collection kept on production only is not "empty" or "not copied yet"', async () => {
        axios.get.mockResolvedValue({ data: cov });
        render(<SavedPeriods rows={[bars]} mirror />);
        const r = await screen.findByTestId('market-data-collection');
        expect(r.textContent).toMatch(/Production 19,34,323 .*Kept on production only/);
        expect(r.textContent).not.toMatch(/not copied yet|newer documents|empty/);
    });
    it('an older server, a failed measurement: said, and the counts stay', async () => {
        axios.get.mockRejectedValue({ response: { status: 404 }, message: 'x' });
        const { unmount } = render(<SavedPeriods rows={[row()]} mirror />);
        expect(await screen.findByText(/needs a newer version of this server/)).toBeTruthy();
        expect(screen.getByTestId('market-data-collection').textContent).toMatch(/Production 4,410/);
        unmount();
        axios.get.mockRejectedValue({ response: { status: 500, data: { error: 'the database tunnel is not running' } }, message: 'x' });
        render(<SavedPeriods rows={[row()]} mirror />);
        expect(await screen.findByText(/Could not measure the periods: the database tunnel is not running/)).toBeTruthy();
    });
    it('Measure again asks the server for a new measurement', async () => {
        axios.get.mockResolvedValue({ data: cov });
        render(<SavedPeriods rows={[row()]} mirror={false} />);
        fireEvent.click(await screen.findByRole('button', { name: 'Measure again' }));
        expect(axios.get).toHaveBeenLastCalledWith(expect.stringMatching(/\/data\/home\/coverage\?refresh=1$/), expect.anything());
        expect(await screen.findByRole('button', { name: 'Measure again' })).toBeTruthy();
    });
});
