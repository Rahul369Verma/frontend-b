/**
 * Settings by day to expiry on the Multi-Leg page (31-Dec-2026): the Builder's editor stands in for the field that would
 * show "[object Object]", the plan goes with a backtest, a deployment's card says it, and the card of an open structure
 * is managed to the values of its own day (the server's holdingDay), not the every-day ones.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({ deployments: [] }));
const TEMPLATE = {
    key: 'short_straddle', name: 'Short Straddle', outlook: 'neutral', style: 'credit', intraday: true,
    legs: [{ type: 'CE', action: 'SELL', offset: 0, ratio: 1, expiry: 'NEAR' }, { type: 'PE', action: 'SELL', offset: 0, ratio: 1, expiry: 'NEAR' }],
    defaults: { entry_time: '11:00', square_off: '15:10', tp_pct_credit: 20, sl_x_credit: 1.5, leg_sl_x: 1.5 },
};
const PLAN = { 0: { leg_sl_x: 1.3 }, '3+': { trade: false } };
const DEP = {
    _id: 'dep1', name: 'nifty-atm-straddle', template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX', entry_mode: 'time', trade_mode: 'PAPER', status: 'ACTIVE', lots: 1,
    params: { entry_time: '11:00', square_off: '15:10', leg_sl_x: 1.5, sl_x_credit: 1.5, tp_pct_credit: 20, dte_plan: PLAN },
    position: { state: 'IDLE', legs: [], closedLegs: [] }, daily: {}, totals: {},
};
const FIELDS = [
    { key: 'trade', unit: '', label: 'trade', entry: true, kind: 'switch', range: 'true or false' },
    { key: 'entry_time', unit: '', label: 'entry', entry: true, kind: 'time', range: 'a time HH:MM (24-hour)' },
    { key: 'leg_sl_x', unit: '×', label: 'leg stop', entry: false, kind: 'number', above: 1, max: 10, range: 'a multiple above 1, at most 10' },
];

vi.mock('axios', () => {
    const answer = (url) => {
        if (/\/multileg\/templates$/.test(url)) return [TEMPLATE];
        if (/\/multileg\/day-plan$/.test(url)) return { fields: FIELDS, maxDays: 60, intraday: true, study: { ok: false, why: 'the study has not run yet' } };
        if (/\/multileg\/deployments$/.test(url)) return { deployments: mocks.deployments, events: [] };
        return [];
    };
    const empty = () => Promise.resolve({ data: [] });
    const api = {
        get: vi.fn((url) => Promise.resolve({ data: answer(url) })),
        post: vi.fn((url) => (/\/multileg\/backtest$/.test(url) ? Promise.resolve({ data: { chainSource: 'index-real', trades: [], caveats: [], metrics: { n: 0 } } }) : empty())),
        patch: vi.fn(empty), put: vi.fn(empty), delete: vi.fn(empty),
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

const show = (tab) => render(<MemoryRouter initialEntries={[`/multi-leg?tab=${tab}`]}><MultiLeg /></MemoryRouter>);
const backtests = () => axios.post.mock.calls.filter(([u]) => /\/multileg\/backtest$/.test(u)).map(([, b]) => b);

describe('settings by day to expiry on the page', () => {
    beforeEach(() => { axios.post.mockClear(); mocks.deployments = []; });

    it('a backtest without one sends none; one set in the Builder goes with it', async () => {
        show('backtest');
        const editor = await screen.findByTestId('day-plan', {}, { timeout: 5000 });
        fireEvent.click(screen.getByRole('button', { name: 'Run Backtest' }));
        await waitFor(() => expect(backtests()).toHaveLength(1));
        expect(backtests()[0].params).not.toHaveProperty('dte_plan');
        fireEvent.click(await within(editor).findByRole('button', { name: 'The expiry day' }));
        fireEvent.change(within(editor).getByLabelText('Leg stop (×), the expiry day'), { target: { value: '1.3' } });
        expect(screen.queryByDisplayValue('[object Object]')).toBeNull();
        await waitFor(() => expect(screen.getByRole('button', { name: 'Run Backtest' }).disabled).toBe(false));
        fireEvent.click(screen.getByRole('button', { name: 'Run Backtest' }));
        await waitFor(() => expect(backtests()).toHaveLength(2));
        expect(backtests()[1].params.dte_plan).toEqual({ 0: { leg_sl_x: 1.3 } });
    });

    it('a waiting deployment’s card says its plan in words', async () => {
        mocks.deployments = [DEP];
        show('deploy');
        const line = await screen.findByTestId('card-day-plan', {}, { timeout: 5000 });
        expect(line.textContent).toBe(' · by day: the expiry day: leg stop 1.3×; 3+ days before expiry: no trade');
    });

    it('an open structure is managed to its own day’s values', async () => {
        const leg = (type, price) => ({ type, action: 'SELL', strike: 26000, expiry: '2026-12-29', qty: 65, ratio: 1, entryPrice: price, symbol: `NSE:NIFTY26DEC26000${type}`, ltp: price });
        mocks.deployments = [{
            ...DEP, holdingDay: { days: 0, label: 'the expiry day', set: { leg_sl_x: 1.3 } },
            position: { state: 'OPEN', legs: [leg('CE', 100), leg('PE', 90)], closedLegs: [], origCredit: 190, entrySpot: 26010, lots: 1, lotSize: 65, entryAt: '2026-12-29T05:30:00Z' },
        }];
        show('deploy');
        const line = await screen.findByText(/manages to \(its settings for the expiry day\):/, {}, { timeout: 5000 });
        expect(line.textContent).toMatch(/TP 20% credit · SL 1\.5× · legSL 1\.3×/);
    });
});
