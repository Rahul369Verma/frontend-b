/**
 * Option prices on the Backtest and Auto forms (22-Dec-2026): real traded prices where stored (the server's default:
 * NSE/BSE index options since Oct-2018, MCX, Delta) or the model. The page shows which is in force, default or
 * yours, sends it with the run, and names the source of a result's prices.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const TEMPLATE = {
    key: 'short_straddle', name: 'Short Straddle', outlook: 'neutral', style: 'credit', intraday: true,
    legs: [{ type: 'CE', action: 'SELL', offset: 0, ratio: 1, expiry: 'NEAR' }, { type: 'PE', action: 'SELL', offset: 0, ratio: 1, expiry: 'NEAR' }],
    defaults: { entry_time: '09:20', square_off: '15:10', tp_pct_credit: 35, sl_x_credit: 1.5, leg_sl_x: 1.4 },
};

vi.mock('axios', () => {
    const answer = (url) => {
        if (/\/multileg\/templates$/.test(url)) return [TEMPLATE];
        if (/\/multileg\/deployments$/.test(url)) return { deployments: [], events: [] };
        return [];
    };
    const get = vi.fn((url) => Promise.resolve({ data: answer(url) }));
    const empty = () => Promise.resolve({ data: [] });
    const post = vi.fn((url, body) => {
        if (/\/multileg\/backtest$/.test(url)) {
            const real = body.price_source !== 'model';
            return Promise.resolve({ data: {
                chainSource: real ? 'index-real' : 'synthetic', trades: [], caveats: [],
                pricing: real ? { source: 'index-real', contracts: 7974, firstSettle: '2025-01-02', lastSettle: '2026-12-15' } : { source: 'model' },
                metrics: { n: 10, winRate: 50, netPnl: 1000, avgWin: 500, avgLoss: -300, maxDrawdown: 800, profitFactor: 1.2 },
            } });
        }
        return empty();
    });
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

const backtests = () => axios.post.mock.calls.filter(([u]) => /\/multileg\/backtest$/.test(u)).map(([, b]) => b);

describe('option prices: real where stored, or the model', () => {
    beforeEach(() => { axios.post.mockClear(); });

    it('shows the default, sends it, and names the real source of the result', async () => {
        render(<MemoryRouter initialEntries={['/multi-leg?tab=backtest']}><MultiLeg /></MemoryRouter>);
        const select = await screen.findByTestId('price-source', {}, { timeout: 5000 });
        expect(select.value).toBe('real');
        expect(select.closest('label').textContent).toMatch(/Real traded prices where stored \(default\)/);
        expect(select.closest('label').textContent).toMatch(/Default: NSE\/BSE index options at their real traded prices/);
        fireEvent.click(screen.getByRole('button', { name: 'Run Backtest' }));
        await waitFor(() => expect(backtests()).toHaveLength(1));
        expect(backtests()[0].price_source).toBe('real');
        expect(await screen.findByText(/Real index option prices — every leg at its contract's traded price/)).toBeTruthy();
        expect(screen.getByTestId('pricing-coverage').textContent).toMatch(/7,974 contracts priced from real index option traded prices \(settling 2025-01-02 → 2026-12-15\)/);
    });

    it('the model on purpose says it is yours and is sent with the run', async () => {
        render(<MemoryRouter initialEntries={['/multi-leg?tab=backtest']}><MultiLeg /></MemoryRouter>);
        const select = await screen.findByTestId('price-source', {}, { timeout: 5000 });
        fireEvent.change(select, { target: { value: 'model' } });
        expect(select.closest('label').textContent).toMatch(/Yours: the model prices every leg/);
        fireEvent.click(screen.getByRole('button', { name: 'Run Backtest' }));
        await waitFor(() => expect(backtests()).toHaveLength(1));
        expect(backtests()[0].price_source).toBe('model');
        expect(await screen.findByText(/Synthetic option prices/)).toBeTruthy();
    });
});
