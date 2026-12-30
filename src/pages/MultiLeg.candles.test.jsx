/**
 * Auto's recent runs keep their candles (29-Dec-2026): the list says since when, and the user can ask for fresh ones, with
 * the cost of that at the button.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({ options: null, jobs: [], job: null, compute: null, refuse: null }));
const TEMPLATE = {
    key: 'short_straddle', name: 'Short Straddle', outlook: 'neutral', style: 'credit', intraday: true,
    legs: [{ type: 'CE', action: 'SELL', offset: 0, ratio: 1, expiry: 'NEAR' }, { type: 'PE', action: 'SELL', offset: 0, ratio: 1, expiry: 'NEAR' }],
    defaults: { entry_time: '09:20', square_off: '15:10', tp_pct_credit: 35, sl_x_credit: 1.5, leg_sl_x: 1.4 },
};

vi.mock('axios', () => {
    const answer = (url) => {
        if (/\/multileg\/templates$/.test(url)) return [TEMPLATE];
        if (/\/multileg\/deployments$/.test(url)) return { deployments: [], events: [] };
        if (/\/research\/compute$/.test(url)) { if (!mocks.compute) throw new Error('404'); return mocks.compute; }
        if (/\/multileg\/optimize\/options$/.test(url)) { if (!mocks.options) throw new Error('404'); return mocks.options; }
        if (/\/multileg\/optimize$/.test(url)) return { jobs: mocks.jobs };
        if (/\/multileg\/optimize\/[^/]+$/.test(url)) return mocks.job;
        return [];
    };
    const get = vi.fn(async (url) => ({ data: answer(url) }));
    const empty = () => Promise.resolve({ data: [] });
    const post = vi.fn((url) => (/\/multileg\/optimize$/.test(url) ? Promise.resolve({ data: { jobId: 'new1' } }) : empty()));
    const api = {
        get, post, patch: vi.fn(empty), put: vi.fn(empty),
        delete: vi.fn(async () => { if (mocks.refuse) throw Object.assign(new Error('409'), { response: { data: { error: mocks.refuse } } }); return { data: { removed: 1 } }; }),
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

const openAuto = () => render(<MemoryRouter initialEntries={['/multi-leg?tab=auto']}><MultiLeg /></MemoryRouter>);
const N = 'NSE:NIFTY50-INDEX';
const kept = [{ symbol: N, resolution: '5', bars: 54770, minutes: 54770, savedAt: '2026-12-29T05:41:00.000Z', bytes: 6500000 }];
const run = (more = {}) => ({
    jobId: 'run1', status: 'paused', pausedManually: true, startedAt: '2026-12-22T11:49:00.000Z', candles: kept,
    request: { symbols: [N], strategies: 26, strategiesAll: true, templates: 'all', from: '2024-01-01', to: '2026-12-15' }, checkpoint: { stage: 3, phase: 'partial', cursor: 64000 }, ...more,
});

describe('Auto: a run goes on with the candles it began with', () => {
    beforeEach(() => { axios.delete.mockClear(); mocks.options = OPTIONS; mocks.refuse = null; localStorage.clear(); });

    it('says since when they are kept; new ones are downloaded only after a yes, with the cost said first', async () => {
        mocks.jobs = [run()];
        openAuto();
        await screen.findByText(/candles kept since 29 Dec/, {}, { timeout: 5000 });
        fireEvent.click(screen.getByRole('button', { name: 'New candles' }));
        const ask = await screen.findByText(/takes 15 to 50 minutes longer/);
        expect(ask.textContent).toMatch(/The tests it has finished were judged on the candles it has now/);
        expect(axios.delete).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Download at the next start' }));
        await waitFor(() => expect(axios.delete).toHaveBeenCalledTimes(1));
        expect(axios.delete.mock.calls[0][0]).toMatch(/\/multileg\/optimize\/run1\/candles$/);
    });

    it('a refusal is shown in the server’s words', async () => {
        mocks.jobs = [run()]; mocks.refuse = 'this run is going: it keeps the candles it started with. Pause it first.';
        openAuto();
        fireEvent.click(await screen.findByRole('button', { name: 'New candles' }, { timeout: 5000 }));
        fireEvent.click(await screen.findByRole('button', { name: 'Download at the next start' }));
        expect(await screen.findByText(/it keeps the candles it started with\. Pause it first/)).toBeTruthy();
    });

    it('nothing is offered for a running run, a finished one, or one without a copy', async () => {
        mocks.jobs = [run({ jobId: 'a', status: 'running' }), run({ jobId: 'b', status: 'done' }), run({ jobId: 'c', candles: [] })];
        openAuto();
        await screen.findByText(/checkpoint mid-stage 3/, {}, { timeout: 5000 });
        expect(screen.queryByRole('button', { name: 'New candles' })).toBeNull();
        expect(screen.queryByText(/candles kept since/)).toBeNull();
    });
});
