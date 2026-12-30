/**
 * Auto's day windows and its search on the page (25-Dec-2026, user: "best strategies … for like last 2 days before expiry
 * and the initial days … skip the iterations which are giving us the bad strategies"): the choices come from the server,
 * go with the run, come back when a run is opened, and each window's finalists can be read apart.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({ options: null, jobs: [], job: null }));
const TEMPLATE = {
    key: 'short_straddle', name: 'Short Straddle', outlook: 'neutral', style: 'credit', intraday: true,
    legs: [{ type: 'CE', action: 'SELL', offset: 0, ratio: 1, expiry: 'NEAR' }, { type: 'PE', action: 'SELL', offset: 0, ratio: 1, expiry: 'NEAR' }],
    defaults: { entry_time: '09:20', square_off: '15:10', tp_pct_credit: 35, sl_x_credit: 1.5, leg_sl_x: 1.4 },
};

vi.mock('axios', () => {
    const answer = (url) => {
        if (/\/multileg\/templates$/.test(url)) return [TEMPLATE];
        if (/\/multileg\/deployments$/.test(url)) return { deployments: [], events: [] };
        if (/\/multileg\/optimize\/options$/.test(url)) { if (!mocks.options) throw new Error('404'); return mocks.options; }
        if (/\/multileg\/optimize$/.test(url)) return { jobs: mocks.jobs };
        if (/\/multileg\/optimize\/[^/]+$/.test(url)) return mocks.job;
        return [];
    };
    const get = vi.fn(async (url) => ({ data: answer(url) }));
    const empty = () => Promise.resolve({ data: [] });
    const post = vi.fn((url) => (/\/multileg\/optimize$/.test(url) ? Promise.resolve({ data: { jobId: 'new1' } }) : empty()));
    const api = {
        get, post, patch: vi.fn(empty), put: vi.fn(empty), delete: vi.fn(empty),
        defaults: { headers: { common: {} }, withCredentials: true },
        interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } },
    };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});
vi.mock('socket.io-client', () => ({
    io: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false }),
    default: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false }),
}));

import axios from 'axios';
import MultiLeg from './MultiLeg.jsx';
import { OPTIONS } from '../components/multileg/auto/autoOptions.fixture.js';

const sent = (path) => axios.post.mock.calls.filter(([u]) => u.endsWith(path)).map(([, b]) => b);
const openAuto = () => render(<MemoryRouter initialEntries={['/multi-leg?tab=auto']}><MultiLeg /></MemoryRouter>);
const N = 'NSE:NIFTY50-INDEX';
const met = (netPnl) => ({ netPnl, n: 40, winRate: 55, profitFactor: 1.4 });
const champ = (window, windowLabel, more = {}) => ({
    name: `Straddle ${window}`, template: 'short_straddle', outlook: 'neutral', symbol: N, window, windowLabel,
    structure_params: { entry_time: '11:00' }, train: met(20000), val: met(9000), full: met(29000), ...more,
});
const DAYS = {
    unknown: 0, validationFrom: '2025-10-01', minTrades: 15,
    rows: [{ days: '0', label: 'the expiry day', n: 30, net: 9000, wins: 20, train: { n: 20, net: 6000 }, val: { n: 10, net: 3000 }, lostInTraining: false },
        { days: '3', label: '3 days before expiry', n: 30, net: -3000, wins: 10, train: { n: 20, net: -2000 }, val: { n: 10, net: -1000 }, lostInTraining: true }],
    skip: { days: ['3'], plan: { 3: { trade: false } }, valNet: 2000, valNetWithout: 3000, valTradesSkipped: 10 },
};
const DONE = {
    jobId: 'old1', status: 'done', startedAt: '2026-12-25T04:00:00.000Z', finishedAt: '2026-12-25T05:00:00.000Z', progress: { stage: 4, pct: 100 },
    request: { symbols: [N], strategies: 3, strategyKeys: ['a'], strategiesAll: true, templates: 'all', from: '2025-01-01', to: '2025-12-31', resolution: '5', metric: 'netPnl', split: 0.3, day_windows: ['all', '0-1'], search: 'fast', budget: { survivors1: 7, gridFirst: 90 } },
    result: {
        totalCombos: 900, search: { mode: 'fast' },
        windows: { asked: ['all', '0-1'], labels: { all: 'every day', '0-1': 'the expiry day and the day before' }, notFor: [] },
        stages: [{ stage: 3, name: 'structure sweep', combos: 300, kept: 3, guided: { rounds: 5, possible: 3600, skipped: 3300 } }],
        champions: [champ('all', 'every day', { expiryDays: DAYS }), champ('0-1', 'the expiry day and the day before'), champ('0-1', 'the expiry day and the day before', { name: 'Straddle second' })],
        leaderboard: [champ('all', 'every day'), champ('0-1', 'the expiry day and the day before')],
    },
};

describe('Auto: the day windows and the search', () => {
    beforeEach(() => { axios.post.mockClear(); mocks.options = OPTIONS; mocks.jobs = []; mocks.job = null; localStorage.clear(); });

    it('a new run is guided and on every day unless told otherwise, and says so', async () => {
        openAuto();
        const select = await screen.findByTestId('auto-search', {}, { timeout: 5000 });
        expect(select.value).toBe('guided');
        expect(screen.getByTestId('auto-estimate').textContent).toMatch(/^≈ [\d,]+( of [\d,]+)? backtests · est\. /);
        fireEvent.click(screen.getByRole('button', { name: /Start Auto-Optimize/ }));
        await waitFor(() => expect(sent('/multileg/optimize')).toHaveLength(1));
        const body = sent('/multileg/optimize')[0];
        expect([body.day_windows, body.search]).toEqual([['all'], 'guided']);
        expect(body.budget.gridFirst).toBeUndefined();
    });

    it('the days, the search and its numbers chosen go with the run', async () => {
        openAuto();
        fireEvent.click(await screen.findByRole('button', { name: 'Last 2 days vs the days before' }, { timeout: 5000 }));
        fireEvent.change(screen.getByTestId('auto-search'), { target: { value: 'fast' } });
        fireEvent.click(screen.getByRole('button', { name: /Advanced budget/ }));
        fireEvent.change(screen.getByLabelText('structure sweep: tests of its first round, per survivor'), { target: { value: '150' } });
        fireEvent.click(screen.getByRole('button', { name: /Start Auto-Optimize/ }));
        await waitFor(() => expect(sent('/multileg/optimize')).toHaveLength(1));
        const body = sent('/multileg/optimize')[0];
        expect([body.day_windows, body.search, body.budget.gridFirst]).toEqual([['all', '0-1', '2+'], 'fast', 150]);
        expect(body.budget.gridStep).toBeUndefined();
    });

    it('a search of every combination has its limit on the page, the same at every budget level, and a run is sent with it', async () => {
        openAuto();
        const search = await screen.findByTestId('auto-search', {}, { timeout: 5000 });
        expect(screen.queryByTestId('auto-limit')).toBeNull();   // a search in rounds has its own numbers
        fireEvent.change(search, { target: { value: 'full' } });
        const shown = () => screen.getByLabelText('Combinations per structure, at most').value;
        expect(shown()).toBe('200000');
        for (const level of ['1', '20', '7']) {
            fireEvent.change(screen.getByLabelText('Budget level'), { target: { value: level } });
            expect([level, shown()]).toEqual([level, '200000']);
        }
        fireEvent.click(screen.getByRole('button', { name: /Advanced budget/ }));
        expect(screen.queryByLabelText('sweepCap')).toBeNull();   // one place for it
        fireEvent.click(screen.getByRole('button', { name: /Start Auto-Optimize/ }));
        await waitFor(() => expect(sent('/multileg/optimize')).toHaveLength(1));
        expect([sent('/multileg/optimize')[0].search, sent('/multileg/optimize')[0].budget.sweepCap]).toEqual(['full', 200000]);
    });

    it('the limit saved on the page is the one the next run is sent with', async () => {
        axios.put.mockClear();
        axios.put.mockImplementation(async (url, body) => ({ data: { limit: { ...OPTIONS.limit, value: body.sweepCap, mine: body.sweepCap } } }));
        openAuto();
        fireEvent.change(await screen.findByTestId('auto-search', {}, { timeout: 5000 }), { target: { value: 'full' } });
        fireEvent.change(screen.getByLabelText('Combinations per structure, at most'), { target: { value: '30000' } });
        fireEvent.click(within(screen.getByTestId('auto-limit')).getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(screen.getByTestId('auto-limit').textContent).toMatch(/yours · back to 2,00,000/));
        expect(axios.put.mock.calls.map(([u, b]) => [u.replace(/^.*\/multileg/, '/multileg'), b])).toEqual([['/multileg/optimize/options', { sweepCap: 30000 }]]);
        fireEvent.click(screen.getByRole('button', { name: /Start Auto-Optimize/ }));
        await waitFor(() => expect(sent('/multileg/optimize')).toHaveLength(1));
        expect(sent('/multileg/optimize')[0].budget.sweepCap).toBe(30000);
    });

    it('a run that waits for its turn says so, and one the resource guard stopped says what stopped it', async () => {
        const run = (jobId, governorReason) => ({ jobId, status: 'paused', pausedByGovernor: true, governorReason, startedAt: '2026-12-30T07:29:58.000Z', request: { symbols: [N], strategies: 3 } });
        mocks.jobs = [
            run('w1', '1 other Auto run is using this machine — it runs 1 at a time here (MULTILEG_OPT_MAX_CONCURRENT); this one waits and starts when the slot frees'),
            run('g1', 'LOW_MEMORY: 300 MB free, the floor is 1000 MB')];
        openAuto();
        expect(await screen.findByText(/waits for its turn: another Auto run is using this computer — starts by itself when that ends/, {}, { timeout: 5000 })).toBeTruthy();
        expect(screen.getAllByText(/parked by the resource guard \(/).map((x) => x.textContent)).toEqual([' · parked by the resource guard (low memory) — restarts by itself when that clears']);
    });

    it('a server without the choices is asked as before', async () => {
        mocks.options = null;
        openAuto();
        fireEvent.click(await screen.findByRole('button', { name: /Start Auto-Optimize/ }, { timeout: 5000 }));
        await waitFor(() => expect(sent('/multileg/optimize')).toHaveLength(1));
        expect(screen.queryByTestId('auto-day-windows')).toBeNull();
        expect(sent('/multileg/optimize')[0]).not.toHaveProperty('search');
        expect(sent('/multileg/optimize')[0]).not.toHaveProperty('day_windows');
    });

    it('an opened run restores its choices, shows each window’s finalists, and loads one without the days that lost', async () => {
        mocks.jobs = [DONE]; mocks.job = DONE;
        openAuto();
        const list = await screen.findByText(/days: every day, the expiry day and the day before · fast search/, {}, { timeout: 5000 });
        expect(list).toBeTruthy();
        await screen.findByTestId('auto-search');
        fireEvent.click(screen.getByRole('button', { name: 'View results' }));
        const filter = await screen.findByTestId('auto-window-filter', {}, { timeout: 5000 });
        expect(screen.getByTestId('auto-search').value).toBe('fast');
        expect(screen.getByRole('button', { name: 'The expiry day and the day before' }).getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByTestId('auto-stages').textContent).toMatch(/300 of 3,600 combinations in 5 rounds/);
        expect(screen.getAllByTestId('champion-window').map((x) => x.textContent)).toEqual([
            'Best for every day', 'Best for the expiry day and the day before: enters only on those days', 'For the expiry day and the day before: enters only on those days']);

        fireEvent.click(within(filter).getByRole('button', { name: 'the expiry day and the day before (2)' }));
        expect(screen.getAllByTestId('champion-window')).toHaveLength(2);
        fireEvent.click(within(filter).getByRole('button', { name: 'All (3)' }));

        fireEvent.click(screen.getByRole('button', { name: /Load without those days/ }));
        fireEvent.click(await screen.findByRole('button', { name: 'Run Backtest' }));
        await waitFor(() => expect(sent('/multileg/backtest')).toHaveLength(1));
        expect(sent('/multileg/backtest')[0].params.dte_plan).toEqual({ 3: { trade: false } });
        expect(sent('/multileg/backtest')[0].params.entry_time).toBe('11:00');
    });
});
