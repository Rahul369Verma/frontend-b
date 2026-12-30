import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DayWindowsPicker, SearchPicker, SearchNumbers, SweepLimit } from './AutoSearchControls.jsx';
import { AutoStages, WindowFilter, ChampionDays } from './AutoResultParts.jsx';
import { OPTIONS } from './autoOptions.fixture.js';

function Days({ start = ['all'], symbols = [], seen = () => {} }) {
    const [w, setW] = useState(start);
    return <DayWindowsPicker options={OPTIONS} windows={w} onChange={(x) => { seen(x); setW(x); }} symbols={symbols} />;
}

describe('the day windows', () => {
    it('starts on every day and says so; a set, a chip and typed days each change it', () => {
        const seen = vi.fn();
        render(<Days seen={seen} />);
        expect(screen.getByTestId('auto-day-windows').textContent).toMatch(/Searched as one: entries on every trading day/);
        fireEvent.click(screen.getByRole('button', { name: 'Last 2 days vs the days before' }));
        expect(seen).toHaveBeenLastCalledWith(['all', '0-1', '2+']);
        expect(screen.getByTestId('auto-day-windows').textContent).toMatch(/Each choice gets its own finalists/);
        fireEvent.click(screen.getByRole('button', { name: '2+ days before expiry' }));
        expect(seen).toHaveBeenLastCalledWith(['all', '0-1']);
        fireEvent.change(screen.getByLabelText('Other days to expiry'), { target: { value: '5-9' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add' }));
        expect(seen).toHaveBeenLastCalledWith(['all', '0-1', '5-9']);
        expect(screen.getByRole('button', { name: '5–9 days before expiry' }).getAttribute('aria-pressed')).toBe('true');
    });
    it('refuses what is not a day in words, and more than the most', () => {
        const seen = vi.fn();
        render(<Days start={['all', '0', '1', '0-1', '2+', '3']} seen={seen} />);
        fireEvent.change(screen.getByLabelText('Other days to expiry'), { target: { value: 'friday' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add' }));
        expect(screen.getByRole('alert').textContent).toMatch(/“friday” is not a day to expiry/);
        fireEvent.change(screen.getByLabelText('Other days to expiry'), { target: { value: '7' } });
        fireEvent.keyDown(screen.getByLabelText('Other days to expiry'), { key: 'Enter' });
        expect(screen.getByRole('alert').textContent).toMatch(/At most 6/);
        expect(seen).not.toHaveBeenCalled();
    });
    it('says what happens to a Delta symbol', () => {
        const { rerender } = render(<DayWindowsPicker options={OPTIONS} windows={['0-1']} onChange={() => {}} symbols={['DELTA:BTCUSD']} />);
        expect(screen.getByText(/Not searched unless “Every day” is chosen too/)).toBeTruthy();
        rerender(<DayWindowsPicker options={OPTIONS} windows={['all', '0-1']} onChange={() => {}} symbols={['DELTA:BTCUSD']} />);
        expect(screen.getByText(/Searched on every day only/)).toBeTruthy();
    });
});

describe('the search', () => {
    it('names the default and explains the one chosen', () => {
        const pick = vi.fn();
        render(<SearchPicker options={OPTIONS} search="full" onChange={pick} />);
        expect(screen.getByRole('option', { name: 'Guided (default)' })).toBeTruthy();
        expect(screen.getByText('Nothing is skipped.')).toBeTruthy();
        fireEvent.change(screen.getByTestId('auto-search'), { target: { value: 'fast' } });
        expect(pick).toHaveBeenCalledWith('fast');
    });
    it('shows each number as the default or yours, and takes yours back', () => {
        const change = vi.fn();
        const { rerender } = render(<SearchNumbers options={OPTIONS} search="guided" budget={{}} onChange={change} />);
        const first = screen.getByLabelText('structure sweep: tests of its first round, per survivor');
        expect(first.value).toBe('200');
        expect(screen.queryByText(/yours/)).toBeNull();
        fireEvent.change(first, { target: { value: '300' } });
        expect(change).toHaveBeenCalledWith('gridFirst', 300);
        rerender(<SearchNumbers options={OPTIONS} search="guided" budget={{ gridFirst: 300 }} onChange={change} />);
        fireEvent.click(screen.getByRole('button', { name: 'back to 200' }));
        expect(change).toHaveBeenLastCalledWith('gridFirst', undefined);
        rerender(<SearchNumbers options={OPTIONS} search="full" budget={{}} onChange={change} />);
        expect(screen.queryByTestId('auto-search-numbers')).toBeNull();
    });
});

describe('the limit of a search of every combination', () => {
    const field = () => screen.getByLabelText('Combinations per structure, at most');
    const text = () => screen.getByTestId('auto-limit').textContent;
    /** The page's part: it keeps what the server answers. `save(v)` answers the new limit or throws. */
    function Held({ start = OPTIONS.limit, save, ...rest }) {
        const [limit, setLimit] = useState(start);
        return <SweepLimit limit={limit} onSave={async (v) => setLimit(await save(v))} {...rest} />;
    }

    it('shows the default with its range, saves yours, and takes yours back', async () => {
        const save = vi.fn(async (v) => ({ ...OPTIONS.limit, value: v ?? 200000, mine: v }));
        render(<Held save={save} />);
        expect(field().value).toBe('200000');
        expect(text()).toMatch(/default · 10 to 10,00,000/);
        expect(text()).toMatch(/Every structure of this run fits/);
        expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(true);
        fireEvent.change(field(), { target: { value: '400000' } });
        expect(text()).toMatch(/not saved: a run started now uses 2,00,000/);
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(text()).toMatch(/yours · back to 2,00,000/));
        expect(save).toHaveBeenCalledWith(400000);
        expect(field().value).toBe('400000');
        expect(text()).not.toMatch(/not saved/);
        fireEvent.click(screen.getByRole('button', { name: 'back to 2,00,000' }));
        await waitFor(() => expect(text()).toMatch(/default/));
        expect(save).toHaveBeenLastCalledWith(null);
        expect(field().value).toBe('200000');
    });
    it('shows the server’s refusal in its own words and keeps what was typed', async () => {
        const save = vi.fn(async () => { throw Object.assign(new Error('Request failed'), { response: { data: { error: 'the most combinations per structure must be a whole number from 10 to 10,00,000 (got 5)' } } }); });
        render(<Held save={save} />);
        fireEvent.change(field(), { target: { value: '5' } });
        fireEvent.keyDown(field(), { key: 'Enter' });
        expect((await screen.findByRole('alert')).textContent).toMatch(/must be a whole number from 10 to 10,00,000 \(got 5\)/);
        expect(field().value).toBe('5');
        expect(text()).toMatch(/a run started now uses 2,00,000/);
    });
    it('names the structures over it, the limit of the run on the page, and a saved one that could not be read', () => {
        render(<SweepLimit limit={{ ...OPTIONS.limit, error: 'your saved limit could not be read (no database connection): the default is used' }} opened={20000} onSave={() => {}}
            over={[{ key: 'zone_strangle', name: 'Zone Strangle', size: 388800, tested: 129600, left: ['min_ivp'] }]} />);
        expect(text()).toMatch(/the run shown here had 20,000/);
        expect(text()).toMatch(/Tuned without the IV-percentile gate: Zone Strangle \(3,88,800\)\./);
        expect(text()).toMatch(/could not be read \(no database connection\): the default is used/);
    });
});

describe('results', () => {
    it('says what was tested of what, and what was not searched', () => {
        render(<AutoStages shortSym={(s) => s.replace(/.*:/, '')} result={{
            totalCombos: 2100, search: { mode: 'guided' }, windows: { notFor: [{ symbol: 'DELTA:BTCUSD', why: 'searched on every day only' }] },
            stages: [{ stage: 3, name: 'structure sweep', combos: 1512, kept: 4, guided: { rounds: 6, possible: 28832, skipped: 27320 } }],
        }} />);
        const text = screen.getByTestId('auto-stages').textContent;
        expect(text).toMatch(/1,512 of 28,832 combinations in 6 rounds → kept 4 · total 2,100 backtests/);
        expect(text).toMatch(/still counts in the luck check/);
        expect(text).toMatch(/BTCUSD: searched on every day only/);
    });
    it('filters by day window and says when one has no finalist', () => {
        const pick = vi.fn();
        render(<WindowFilter windows={[{ w: 'all', label: 'every day', n: 3 }, { w: '2+', label: '2+ days before expiry', n: 0 }]} value="" onChange={pick} />);
        expect(screen.getByText('No finalist for 2+ days before expiry.')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'every day (3)' }));
        expect(pick).toHaveBeenCalledWith('all');
    });
    it('shows the record by day, the days that lost in training and what leaving them out would have done', () => {
        const load = vi.fn();
        render(<ChampionDays onLoadWithout={load} days={{
            unknown: 1, validationFrom: '2025-10-01', minTrades: 15,
            rows: [
                { days: '0', label: 'the expiry day', n: 40, net: 30000, wins: 25, train: { n: 28, net: 20000 }, val: { n: 12, net: 10000 }, lostInTraining: false },
                { days: '3', label: '3 days before expiry', n: 40, net: -9000, wins: 15, train: { n: 28, net: -5000 }, val: { n: 12, net: -4000 }, lostInTraining: true },
            ],
            skip: { days: ['3'], plan: { 3: { trade: false } }, valNet: 6000, valNetWithout: 10000, valTradesSkipped: 12 },
        }} />);
        const text = screen.getByTestId('champion-days').textContent;
        expect(text).toMatch(/1 kind of day lost in training/);
        expect(text).toMatch(/3 days before expiry ✗40₹-9,000₹-5,000₹-4,000/);
        expect(text).toMatch(/would have made ₹10,000 instead of ₹6,000 \(12 trades fewer\)/);
        fireEvent.click(screen.getByRole('button', { name: /Load without those days/ }));
        expect(load).toHaveBeenCalled();
    });
    it('shows nothing when a run has no record by day', () => {
        const { container } = render(<ChampionDays days={null} />);
        expect(container.innerHTML).toBe('');
    });
});
