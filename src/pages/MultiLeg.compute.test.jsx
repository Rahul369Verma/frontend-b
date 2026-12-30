/**
 * Auto runs in Standard or Nitro (26-Dec-2026): the pick goes with the run and comes back with it.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({ options: null, jobs: [], job: null, compute: null }));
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
import { COMPUTE } from '../components/compute/compute.fixture.js';

const sent = (path) => axios.post.mock.calls.filter(([u]) => u.endsWith(path)).map(([, b]) => b);
const openAuto = () => render(<MemoryRouter initialEntries={['/multi-leg?tab=auto']}><MultiLeg /></MemoryRouter>);
const N = 'NSE:NIFTY50-INDEX';
describe('Auto: how much of this computer the run may use', () => {
    beforeEach(() => { axios.post.mockClear(); mocks.options = OPTIONS; mocks.compute = COMPUTE; mocks.jobs = []; mocks.job = null; localStorage.clear(); });

    it('a run starts in this computer’s mode; Nitro is sent only when it was picked', async () => {
        openAuto();
        const box = await screen.findByTestId('compute-picker', {}, { timeout: 5000 });
        fireEvent.click(screen.getByRole('button', { name: /Start Auto-Optimize/ }));
        await waitFor(() => expect(sent('/multileg/optimize')).toHaveLength(1));
        expect('compute' in sent('/multileg/optimize')[0]).toBe(false);
        fireEvent.click(within(box).getByRole('button', { name: /^Nitro/ }));
        expect(within(box).getByTestId('compute-why').textContent).toMatch(/6 workers now, up to 16/);
    });

    it('the time it says follows the workers of the picked mode', async () => {
        mocks.compute = { ...COMPUTE, modes: [COMPUTE.modes[0], { ...COMPUTE.modes[1], workers: 1 }] };
        openAuto();
        const box = await screen.findByTestId('compute-picker', {}, { timeout: 5000 });
        fireEvent.change(screen.getByDisplayValue(/Level 3/), { target: { value: '12' } });
        const before = screen.getByTestId('auto-estimate').textContent;
        fireEvent.click(within(box).getByRole('button', { name: /^Nitro/ }));
        await waitFor(() => expect(screen.getByTestId('auto-estimate').textContent).not.toBe(before));
    });

    it('the pick goes with the run, an opened run brings its own back and shows its workers', async () => {
        mocks.jobs = [{ jobId: 'old1', status: 'done', startedAt: '2026-12-26T04:00:00.000Z', request: { symbols: [N], strategies: 3, strategiesAll: true, templates: 'all', from: '2025-01-01', to: '2025-12-31', compute: 'nitro' }, compute: { mode: 'nitro' } }];
        mocks.job = { ...mocks.jobs[0], finishedAt: '2026-12-26T05:00:00.000Z', progress: { stage: 4, pct: 100 }, compute: { mode: 'nitro', follows: true, workers: 16, target: 16, why: '16 workers: every CPU thread', changes: [] }, result: { stages: [], champions: [], leaderboard: [] } };
        openAuto();
        const box = await screen.findByTestId('compute-picker', {}, { timeout: 5000 });
        await screen.findByText(/ · Nitro/);
        fireEvent.click(screen.getByRole('button', { name: 'View results' }));
        expect((await screen.findByTestId('run-compute', {}, { timeout: 6000 })).textContent)   // the first poll comes after 2.5 s
            .toMatch(/Nitro: 16 workers.*every CPU thread/);
        expect(within(box).getByRole('button', { name: /^Nitro/ }).getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(screen.getByRole('button', { name: /Start Auto-Optimize/ }));
        await waitFor(() => expect(sent('/multileg/optimize')).toHaveLength(1));
        expect(sent('/multileg/optimize')[0].compute).toBe('nitro');
    }, 15000);
});
