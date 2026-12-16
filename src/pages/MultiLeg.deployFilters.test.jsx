/**
 * The Deploy tab's card filters (15-Dec-2026, user: "in multileg cards can we filter them for easy view
 * with types and consistency"): structure, market (index / MCX / Delta, or one underlying) and consistency
 * (the deployment's own trades, from the scorecard; or its saved strategy's Auto tier). Every hidden card
 * is counted, and each card says its consistency.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const TPL = (key, name) => ({ key, name, outlook: 'neutral', style: 'credit', intraday: true, legs: [], defaults: {} });
const dep = (id, over) => ({ _id: id, name: id, template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX', entry_mode: 'time', trade_mode: 'PAPER', status: 'ACTIVE', lots: 1,
    params: { entry_time: '09:20', square_off: '15:10' }, position: { state: 'IDLE', legs: [], closedLegs: [] }, daily: {}, totals: {}, ...over });
const DEPS = [
    dep('nifty-steady (PAPER)'),
    dep('bn-weak (PAPER)', { symbol: 'NSE:NIFTYBANK-INDEX', template: 'short_strangle' }),
    dep('mcx-A crude (PAPER)', { symbol: 'MCX:CRUDEOIL', strategyId: 's-crude' }),
    dep('mcx-B goldm (PAPER)', { symbol: 'MCX:GOLDM', template: 'long_straddle', strategyId: 's-goldm' }),
];
const ROWS = [
    { deploymentId: 'nifty-steady (PAPER)', trades: 56, winRate: 71, consistency: { score: 69 }, readiness: { status: 'not-ready', failing: ['x'], passed: 7, total: 8 } },
    { deploymentId: 'bn-weak (PAPER)', trades: 56, winRate: 64, consistency: { score: 45 }, readiness: { status: 'not-ready', failing: [], passed: 5, total: 8 } },
    { deploymentId: 'mcx-A crude (PAPER)', trades: 0, winRate: null, consistency: null, readiness: null },
];
const SAVED = [{ _id: 's-crude', name: 'mcx-A crude', optimizer: { paperTier: 'A' } }, { _id: 's-goldm', name: 'mcx-B goldm', optimizer: { paperTier: 'B' } }];

vi.mock('axios', () => {
    const answer = (url) => {
        if (/\/multileg\/templates$/.test(url)) return [TPL('short_straddle', 'Short Straddle'), TPL('short_strangle', 'Short Strangle'), TPL('long_straddle', 'Long Straddle')];
        if (/\/multileg\/deployments$/.test(url)) return { deployments: DEPS, events: [] };
        if (/\/multileg\/scorecard$/.test(url)) return { rows: ROWS, lite: true };
        if (/\/multileg\/strategies$/.test(url)) return SAVED;
        return [];
    };
    const get = vi.fn((url) => Promise.resolve({ data: answer(url) }));
    const empty = () => Promise.resolve({ data: [] });
    const api = {
        get, patch: vi.fn(empty), post: vi.fn(empty), put: vi.fn(empty), delete: vi.fn(empty),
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

const open = async () => {
    render(<MemoryRouter initialEntries={['/multi-leg?tab=deploy']}><MultiLeg /></MemoryRouter>);
    await screen.findByTestId('deploy-filters', {}, { timeout: 5000 });
    await waitFor(() => expect(screen.getAllByTestId('card-consistency')).toHaveLength(4));
};
const title = () => screen.getByText(/^Deployments \(/).textContent;

describe('the Deploy tab card filters', () => {
    beforeEach(() => { window.localStorage.clear(); axios.get.mockClear(); });

    it('reads the light scorecard and shows each card its consistency and Auto tier', async () => {
        await open();
        expect(axios.get.mock.calls.some(([u, o]) => /\/multileg\/scorecard$/.test(u) && o?.params?.lite === 1)).toBe(true);
        const chips = screen.getAllByTestId('card-consistency').map((c) => c.textContent);
        expect(chips).toContain('consistency 69 · win 71% · 56 trades · checks 7/8');
        expect(chips).toContain('consistency 45 · win 64% · 56 trades · checks 5/8');
        expect(chips).toContain('no trades yet');
        expect(screen.getAllByTestId('card-auto-tier').map((c) => c.textContent).sort()).toEqual(['Auto tier A', 'Auto tier B']);
    });

    it('filters by market and structure, counting what it hides', async () => {
        await open();
        expect(title()).toBe('Deployments (4)');
        fireEvent.change(screen.getByLabelText('Filter deployments by market'), { target: { value: 'commodity' } });
        expect(title()).toBe('Deployments (2/4)');
        expect(screen.getByTestId('deploy-filters-clear').textContent).toBe('Clear 1 filter · 2 hidden');
        fireEvent.change(screen.getByLabelText('Filter deployments by structure'), { target: { value: 'long_straddle' } });
        expect(title()).toBe('Deployments (1/4)');
        expect(screen.getAllByTestId('card-auto-tier').map((c) => c.textContent)).toEqual(['Auto tier B']);
        fireEvent.click(screen.getByTestId('deploy-filters-clear'));
        expect(title()).toBe('Deployments (4)');
    });

    it('filters by consistency on its own trades or by the Auto tier', async () => {
        await open();
        const cons = screen.getByLabelText('Filter deployments by consistency');
        expect([...cons.querySelectorAll('option')].map((o) => o.textContent)).toContain('Steady: consistency ≥ 60 (1)');
        fireEvent.change(cons, { target: { value: 'min60' } });
        expect(title()).toBe('Deployments (1/4)');
        expect(screen.getAllByTestId('card-consistency')[0].textContent).toMatch(/^consistency 69/);
        fireEvent.change(cons, { target: { value: 'few' } });
        expect(title()).toBe('Deployments (2/4)');
        fireEvent.change(cons, { target: { value: 'tierA' } });
        expect(title()).toBe('Deployments (1/4)');
        expect(screen.getAllByTestId('card-auto-tier').map((c) => c.textContent)).toEqual(['Auto tier A']);
    });
});
