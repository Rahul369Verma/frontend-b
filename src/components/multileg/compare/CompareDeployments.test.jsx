/**
 * Multi-Leg → Compare (2-Nov-2026): the selection from the address, quick picks, best/worst per
 * results row, the settings diff, and every gap said out loud (missing, cut, failed). And what its
 * ₹ stand on (24-Dec-2026): per lot by default, as traded on request, shared days on request.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, renderHook, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const OPTIONS = [
    { id: 'd1', name: 'straddle-nifty', template: 'short_straddle', templateName: 'Short Straddle', symbol: 'NSE:NIFTY50-INDEX', tradeMode: 'PAPER', status: 'ACTIVE', open: false, trades: 40, net: 9000, netPerLot: 9000, lots: { min: 1, max: 1 }, winRate: 70 },
    { id: 'd2', name: 'condor-bank', template: 'iron_condor', templateName: 'Iron Condor', symbol: 'NSE:NIFTYBANK-INDEX', tradeMode: 'LIVE', status: 'ACTIVE', open: true, trades: 25, net: 12000, netPerLot: 6000, lots: { min: 2, max: 2 }, winRate: 60 },
    { id: 'd3', name: 'old-one', template: 'short_strangle', templateName: 'Short Strangle', symbol: 'NSE:NIFTY50-INDEX', tradeMode: 'PAPER', status: 'DELETED', open: false, trades: 5, net: -800, netPerLot: -800, lots: { min: 1, max: 1 }, winRate: 20 },
];
const DAILY1 = [{ day: '2026-10-01', net: 500, n: 1, equity: 500, drawdown: 0 }, { day: '2026-10-02', net: -200, n: 1, equity: 300, drawdown: -200 }];
const depRow = (id, name, results, config, extra = {}) => ({
    id, found: true, name, template: 'short_straddle', templateName: 'Short Straddle', legs: ['SELL CE ATM', 'SELL PE ATM'], intraday: true, symbol: 'NSE:NIFTY50-INDEX',
    tradeMode: 'PAPER', status: 'ACTIVE', lots: 1, entryMode: 'time', signalStrategy: null, createdAt: '2026-09-20T04:00:00Z', editedAt: null, edits: 0,
    position: null, results: { trades: 30, verdict: 'profitable', ...results }, behaviour: { holdMinutesMedian: 300 },
    breakdowns: { exitReasons: [{ key: 'SQUARE_OFF', n: 20, net: 4000, perTrade: 200, winRate: 70 }], entryHour: [], weekday: [{ key: 'Wed', n: 3, net: 10, perTrade: 3, winRate: 66 }, { key: 'Mon', n: 2, net: 5, perTrade: 2, winRate: 50 }] },
    daily: DAILY1, config, ...extra,
});
const COMPARE = {
    deployments: [
        depRow('d1', 'straddle-nifty', { net: 9000, perTrade: 300, winRate: 70 }, [
            { key: 'leg_sl_x', label: 'Leg stop (× entry premium)', group: 'exits', display: '1.4×', from: 'deployment', overridden: true, defaultDisplay: '1.5×' },
            { key: 'entry_time', label: 'Entry time', group: 'entry', display: '09:20', from: 'template', overridden: false },
        ]),
        depRow('d2', 'condor-bank', { net: 3000, perTrade: 120, winRate: 60 }, [
            { key: 'leg_sl_x', label: 'Leg stop (× entry premium)', group: 'exits', display: '1.5×', from: 'template', overridden: false },
            { key: 'entry_time', label: 'Entry time', group: 'entry', display: '09:20', from: 'template', overridden: false },
        ]),
        { id: 'gone', found: false, name: 'gone', results: null, daily: [], breakdowns: {}, config: [] },
    ],
    pairs: [{ a: 'd1', b: 'd2', overlapDays: 2, correlation: null, sameDirectionPct: 50, aWins: 1, bWins: 1, ties: 0, aNet: 300, bNet: 100 }],
    combined: { daily: DAILY1, net: 12000, maxDrawdown: -200, sumOfMemberDrawdowns: -400, drawdownRatio: 0.5, upDays: 1, downDays: 1 },
    distribution: { edges: [-1000, 0, 1000], byId: { d1: { counts: [1, 1] }, d2: { counts: [0, 2] } }, clippedAt: { low: -1000, high: 1000 } },
    minOverlap: 5, groups: [{ id: 'entry', label: 'Entry' }, { id: 'exits', label: 'Exits & stops' }], truncated: null, window: null, missing: ['gone'],
};
/**
 * COMPARE as today's backend answers it: condor-bank traded 2 lots, so on basis lot its ₹ are halved;
 * the two share 2 of 3 days. COMPARE itself is what a backend from before the choice sends.
 */
const SIZES = { d1: 1, d2: 2 };
const BOOKED = { d1: { avgLoss: -2630 }, d2: { avgLoss: -5681 } };
const answer = ({ basis = 'traded', shared } = {}) => ({
    ...COMPARE, basis, sharedOnly: shared === 1,
    coverage: { sharedDays: 2, anyDays: 3, from: '2026-10-01', to: '2026-10-02', members: [{ id: 'd1', days: 3, trades: 30, sharedTrades: 20 }, { id: 'd2', days: 2, trades: 30, sharedTrades: 30 }] },
    deployments: COMPARE.deployments.map((d) => {
        const lots = SIZES[d.id];
        if (!lots) return d;
        const div = basis === 'lot' ? lots : 1;
        return {
            ...d, lots,
            results: { ...d.results, net: d.results.net / div, perTrade: d.results.perTrade / div, avgLoss: BOOKED[d.id].avgLoss / div,
                lotsTraded: { min: lots, max: lots, sum: 30 * lots, n: 30 }, ...(basis === 'lot' ? { asTraded: { net: d.results.net } } : {}) },
            position: d.id === 'd2' ? { state: 'OPEN', since: null, mtmNet: -900 / div, markedAt: new Date().toISOString(), lots } : null,
            config: [...d.config, { key: 'max_loss_rupees', label: 'Most it may lose', group: 'exits', display: lots === 2 ? '₹20,000' : '₹10,000', from: 'deployment', ...(lots === 2 ? { perLot: 10000 } : {}) }],
        };
    }),
});
let compareCalls = [];
let failCompare = false;
let oldBackend = false;
vi.mock('axios', () => {
    const get = vi.fn((url, cfg = {}) => {
        if (/\/multileg\/compare\/options$/.test(url)) return Promise.resolve({ data: { deployments: OPTIONS } });
        if (/\/multileg\/compare$/.test(url)) {
            compareCalls.push(cfg.params);
            if (failCompare) return Promise.reject(Object.assign(new Error('boom'), { response: { data: { error: 'database unavailable' } } }));
            return Promise.resolve({ data: oldBackend ? COMPARE : answer(cfg.params) });
        }
        return Promise.resolve({ data: {} });
    });
    const api = { get, defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } } };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});

import CompareDeployments from './CompareDeployments.jsx';

const at = (url) => render(<MemoryRouter initialEntries={[url]}><CompareDeployments /></MemoryRouter>);

describe('CompareDeployments', () => {
    beforeEach(() => { localStorage.clear(); compareCalls = []; failCompare = false; oldBackend = false; });

    it('with nothing chosen: the list opens and explains the tab; no comparison is fetched', async () => {
        at('/multi-leg?tab=compare');
        expect(await screen.findByText('Nothing chosen yet')).toBeTruthy();
        expect(await screen.findByRole('listbox', { name: 'Deployments' })).toBeTruthy();
        expect(compareCalls).toHaveLength(0);
    });

    it('a quick pick chooses the top by net and fetches them in that order', async () => {
        at('/multi-leg?tab=compare');
        fireEvent.click(await screen.findByRole('button', { name: 'Top 4 by net per lot' }));
        await waitFor(() => expect(compareCalls.length).toBeGreaterThan(0));
        expect(compareCalls.at(-1).ids).toBe('d1,d2,d3');
    });

    it('reads the selection from the address, marks best and worst, and lists the one it could not find', async () => {
        at('/multi-leg?tab=compare&cmp=d1,d2,gone');
        const metrics = await screen.findByTestId('compare-metrics');
        expect(compareCalls[0].ids).toBe('d1,d2,gone');
        const netRow = within(metrics).getByText('Net P&L').closest('tr');
        expect(within(netRow).getByLabelText('best')).toBeTruthy();
        expect(within(netRow).getByLabelText('worst')).toBeTruthy();
        // the deployment that no longer exists is named, not silently dropped
        expect(screen.getByText(/Not shown: gone/)).toBeTruthy();
        // the cards: one per found deployment
        expect(within(screen.getByTestId('compare-cards')).getAllByRole('article')).toHaveLength(2);
    });

    it('settings: only the differences by default, the overridden value marked, all on request', async () => {
        at('/multi-leg?tab=compare&cmp=d1,d2');
        const table = await screen.findByTestId('compare-config');
        expect(within(table).getByText('Leg stop (× entry premium)')).toBeTruthy();
        expect(within(table).queryByText('Entry time')).toBeNull();
        expect(within(table).getByLabelText('differs from the default 1.5×')).toBeTruthy();
        expect(screen.getByText(/of 3 settings differ/)).toBeTruthy();
        fireEvent.click(screen.getByLabelText('only the differences'));
        expect(within(table).getByText('Entry time')).toBeTruthy();
    });

    it('breakdown by weekday keeps the week order', async () => {
        at('/multi-leg?tab=compare&cmp=d1,d2');
        await screen.findByTestId('compare-breakdown');
        fireEvent.click(screen.getByRole('button', { name: 'Weekday' }));
        const rows = within(screen.getByTestId('compare-breakdown')).getAllByRole('row').slice(1).map((r) => r.querySelector('th').textContent);
        expect(rows).toEqual(['Mon', 'Wed']);
    });

    it('a pair with too few shared days shows the day count, not a correlation', async () => {
        at('/multi-leg?tab=compare&cmp=d1,d2');
        const corr = await screen.findByTestId('compare-correlation');
        expect(within(corr).getAllByText('2d').length).toBe(2);
    });

    it('a failed comparison says why and offers to try again', async () => {
        failCompare = true;
        at('/multi-leg?tab=compare&cmp=d1,d2');
        expect(await screen.findByText(/could not be loaded: database unavailable/)).toBeTruthy();
        failCompare = false;
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(await screen.findByTestId('compare-metrics')).toBeTruthy();
    });

    it('remembers the selection in this browser when the address has none', async () => {
        localStorage.setItem('ml.compare.ids', JSON.stringify(['d2']));
        at('/multi-leg?tab=compare');
        await waitFor(() => expect(compareCalls.length).toBeGreaterThan(0));
        expect(compareCalls[0].ids).toBe('d2');
    });
});

describe('what the ₹ stand on', () => {
    beforeEach(() => { localStorage.clear(); compareCalls = []; failCompare = false; oldBackend = false; });
    const cells = (label) => {
        const tr = within(screen.getByTestId('compare-metrics')).getByText(label).closest('tr');
        return { head: tr.querySelector('th').textContent, values: [...tr.querySelectorAll('td')].map((td) => td.textContent.replace(/[▲▼]/g, '')) };
    };

    it('per lot by default: the 2-lot loss is halved, and every ₹ row says so', async () => {
        at('/multi-leg?tab=compare&cmp=d1,d2');
        await screen.findByTestId('compare-metrics');
        expect(compareCalls).toEqual([{ ids: 'd1,d2', basis: 'lot' }]);
        expect(cells('Average loss')).toEqual({ head: 'Average loss per lot ⓘ', values: ['-₹2,630', '-₹2,841'] });
        expect(cells('Win rate').head).toBe('Win rate ⓘ');                    // a share has no size
        // the note names the rupees really booked, and at what size
        expect(within(screen.getByTestId('compare-basis')).getByText(/As traded: condor-bank \+₹3,000 at 2 lots/)).toBeTruthy();
        // each card: its size, and the booked net where it is not the figure shown
        const [one, two] = within(screen.getByTestId('compare-cards')).getAllByRole('article');
        expect(one.textContent).toMatch(/1 lot/);
        expect(one.textContent).not.toMatch(/As traded/);
        expect(two.textContent).toMatch(/2 lots.*Net per lot\+₹1,500.*As traded: \+₹3,000 at 2 lots/);
        expect(within(two).getByText('open -₹450 per lot')).toBeTruthy();
        // a rupee limit is one number for the whole structure: shown per lot too
        expect(within(screen.getByTestId('compare-config')).getByText('₹20,000').textContent).toBe('₹20,000 (₹10,000 per lot)');
    });

    it('as traded on request: the booked rupees, a warning that the sizes differ, and the way back', async () => {
        at('/multi-leg?tab=compare&cmp=d1,d2');
        await screen.findByTestId('compare-metrics');
        fireEvent.click(screen.getByRole('button', { name: 'As traded' }));
        await waitFor(() => expect(cells('Average loss')).toEqual({ head: 'Average loss ⓘ', values: ['-₹2,630', '-₹5,681'] }));
        expect(compareCalls.at(-1)).toEqual({ ids: 'd1,d2', basis: 'traded' });
        expect(JSON.parse(localStorage.getItem('ml.compare.basis'))).toBe('traded');
        const notes = within(screen.getByTestId('compare-basis'));
        expect(notes.getByText(/Different sizes: straddle-nifty 1 lot, condor-bank 2 lots/)).toBeTruthy();
        expect(within(screen.getByTestId('compare-cards')).queryByText(/per lot/)).toBeNull();
        fireEvent.click(notes.getByRole('button', { name: 'Show per lot' }));
        await waitFor(() => expect(cells('Average loss').values).toEqual(['-₹2,630', '-₹2,841']));
    });

    it('the words follow the numbers on screen, not the switch, until the new answer is here', async () => {
        at('/multi-leg?tab=compare&cmp=d1,d2');
        await screen.findByTestId('compare-metrics');
        failCompare = true;                                                    // the switch is moved, the answer never comes
        fireEvent.click(screen.getByRole('button', { name: 'As traded' }));
        expect(await screen.findByText(/could not be loaded: database unavailable/)).toBeTruthy();
        expect(cells('Average loss')).toEqual({ head: 'Average loss per lot ⓘ', values: ['-₹2,630', '-₹2,841'] });
    });

    it('shared days: says how many there are, counts only them on request, and names what is left out', async () => {
        at('/multi-leg?tab=compare&cmp=d1,d2');
        const notes = within(await screen.findByTestId('compare-basis'));
        expect(notes.getByText(/both traded on 2 of 3 days/)).toBeTruthy();
        fireEvent.click(notes.getByRole('button', { name: 'Count only the shared days' }));
        expect(await screen.findByText(/Counting only the 2 days both traded \(1 Oct – 2 Oct\)\. Left out: 10 of the 30 trades of straddle-nifty\./)).toBeTruthy();
        expect(compareCalls.at(-1)).toEqual({ ids: 'd1,d2', basis: 'lot', shared: 1 });
        expect(screen.getByLabelText('shared days only').checked).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: 'Count every day' }));
        await waitFor(() => expect(compareCalls.at(-1)).toEqual({ ids: 'd1,d2', basis: 'lot' }));
    });

    it('the list of deployments ranks by the same basis: 2 lots of a smaller edge do not lead', async () => {
        at('/multi-leg?tab=compare');
        const names = () => within(screen.getByRole('listbox', { name: 'Deployments' })).getAllByRole('option').map((o) => o.querySelector('.truncate').textContent);
        await screen.findByRole('listbox', { name: 'Deployments' });
        await waitFor(() => expect(names()).toEqual(['straddle-nifty', 'condor-bank', 'old-one']));
        expect(screen.getByText('25 trades of 2 lots · 60% win')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'As traded' }));
        expect(names()).toEqual(['condor-bank', 'straddle-nifty', 'old-one']);
        expect(screen.getByRole('button', { name: 'Top 4 by net' })).toBeTruthy();
    });

    it('a backend from before the choice: its rupees are called what they are', async () => {
        oldBackend = true;
        at('/multi-leg?tab=compare&cmp=d1,d2');
        await screen.findByTestId('compare-metrics');
        expect(screen.getByText(/This backend is older than Per lot and Shared days/)).toBeTruthy();
        expect(cells('Net P&L').head).toBe('Net P&L ⓘ');
    });
});

describe('useComparison', () => {
    beforeEach(() => { compareCalls = []; failCompare = false; oldBackend = false; });
    it('asks once for the same values, however often the caller renders with new objects, and again when one changes', async () => {
        const { default: useComparison } = await import('./useComparison.js');
        const ask = (over = {}) => ({ ids: ['d1', 'd2'], params: { days: 30 }, basis: 'lot', sharedOnly: false, nonce: 0, ...over });
        const { result, rerender } = renderHook((q) => useComparison(q), { initialProps: ask() });
        await waitFor(() => expect(result.current.data).toBeTruthy());
        for (let i = 0; i < 5; i++) rerender(ask());
        expect(result.current.loading).toBe(false);
        expect(compareCalls).toEqual([{ days: 30, ids: 'd1,d2', basis: 'lot' }]);
        rerender(ask({ params: { days: 7 } }));
        expect(result.current.loading).toBe(true);
        expect(result.current.deps.map((d) => d.id)).toEqual(['d1', 'd2']);     // the previous answer stays meanwhile
        await waitFor(() => expect(result.current.loading).toBe(false));
        rerender(ask({ params: { days: 7 }, nonce: 1 }));                       // the page's own Refresh
        await waitFor(() => expect(compareCalls).toHaveLength(3));
        act(() => result.current.reload());
        await waitFor(() => expect(compareCalls).toHaveLength(4));
        expect(compareCalls.slice(1)).toEqual(Array(3).fill({ days: 7, ids: 'd1,d2', basis: 'lot' }));
    });
    it('a slow answer to an earlier question never replaces the later one', async () => {
        const { default: axios } = await import('axios');
        const { default: useComparison } = await import('./useComparison.js');
        const waiting = [];
        for (let i = 0; i < 2; i++) axios.get.mockImplementationOnce((url, cfg) => new Promise((ok) => { waiting.push(() => ok({ data: answer(cfg.params) })); }));
        const { result, rerender } = renderHook((q) => useComparison(q), { initialProps: { ids: ['d1', 'd2'], basis: 'lot', sharedOnly: false } });
        rerender({ ids: ['d1', 'd2'], basis: 'traded', sharedOnly: false });
        await act(async () => { waiting[1](); });
        expect(result.current.data.basis).toBe('traded');
        await act(async () => { waiting[0](); });
        expect(result.current.data.basis).toBe('traded');
        expect(result.current.loading).toBe(false);
    });
});

describe('OpenChip — a stored mark never reads as now', () => {
    const NOW = Date.parse('2026-11-02T06:00:00Z');
    it('a fresh mark shows just the mark', async () => {
        const { OpenChip } = await import('./CompareSections.jsx');
        render(<OpenChip pos={{ state: 'OPEN', since: '2026-11-02T04:00:00Z', mtmNet: 570, markedAt: '2026-11-02T05:55:00Z' }} now={NOW} />);
        expect(screen.getByText('open +₹570')).toBeTruthy();
    });
    it('an old mark says how old it is', async () => {
        const { OpenChip } = await import('./CompareSections.jsx');
        render(<OpenChip pos={{ state: 'OPEN', since: '2026-10-21T03:50:00Z', mtmNet: -1736, markedAt: '2026-10-21T05:39:27Z' }} now={NOW} />);
        const chip = screen.getByText(/open -₹1,736 · mark 12d old/);
        expect(chip.getAttribute('title')).toMatch(/not a current price/);
    });
    it('no mark at all says unmarked', async () => {
        const { OpenChip } = await import('./CompareSections.jsx');
        render(<OpenChip pos={{ state: 'ENTERING', since: null, mtmNet: null, markedAt: null }} now={NOW} />);
        expect(screen.getByText('open · unmarked')).toBeTruthy();
    });
});
