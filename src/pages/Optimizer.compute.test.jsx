/**
 * The single-leg optimizer runs in Standard or Nitro (26-Dec-2026): the page asks for its own pool's numbers, sends the
 * mode only when it was picked, and a running search shows the workers it got.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({ compute: null, asked: [], progress: null }));
vi.mock('axios', () => {
    const get = vi.fn(async (url, cfg) => {
        if (/\/research\/compute$/.test(url)) { mocks.asked.push(cfg?.params); if (!mocks.compute) throw new Error('404'); return { data: mocks.compute }; }
        return { data: [] };
    });
    const api = {
        get, post: vi.fn(async () => ({ data: {} })), put: vi.fn(async () => ({ data: {} })), delete: vi.fn(async () => ({ data: {} })), patch: vi.fn(async () => ({ data: {} })),
        defaults: { headers: { common: {} }, withCredentials: true },
        interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } },
    };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});
vi.mock('socket.io-client', () => ({ io: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false }) }));

import { GlobalProvider } from '../context/GlobalContext';
import Optimizer from './Optimizer.jsx';
import { COMPUTE } from '../components/compute/compute.fixture.js';

const sent = [];
const answer = (body) => ({ ok: true, status: 200, json: async () => body });
const open = () => render(<MemoryRouter><GlobalProvider><Optimizer /></GlobalProvider></MemoryRouter>);
describe('the single-leg optimizer: how much of this computer the run may use', () => {
    beforeEach(() => {
        localStorage.clear(); sent.length = 0; mocks.asked.length = 0; mocks.compute = COMPUTE; mocks.progress = null;
        vi.stubGlobal('fetch', vi.fn(async (url, init) => {
            const u = String(url);
            if (u.endsWith('/optimizer/analyze')) { sent.push(JSON.parse(init.body)); return new Promise(() => { /* the run goes on */ }); }
            if (u.includes('/optimizer/status/')) return answer({ status: 'running', progress: mocks.progress, startedAt: Date.now() });
            if (u.includes('/strategies')) return answer([{ id: 'supertrend_adx', label: 'Supertrend ADX', optimizable: true }]);
            return answer({});
        }));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('asks for its own pool, sends the mode only when it was picked, and shows the workers of the run', async () => {
        open();
        const box = await screen.findByTestId('compute-picker', {}, { timeout: 5000 });
        expect(mocks.asked[0]).toMatchObject({ kind: 'single', symbols: 1 });
        expect(mocks.asked[0].bars).toBeGreaterThan(0);
        fireEvent.click(within(box).getByRole('button', { name: /^Nitro/ }));
        mocks.progress = { current: 5, total: 100, matches: 0, compute: { mode: 'nitro', workers: 12, workerMb: 135, why: '12 workers: every CPU thread' } };
        fireEvent.click(screen.getByRole('button', { name: /^Optimize \d+ Strateg/ }));
        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0].compute).toBe('nitro');
        expect((await screen.findByTestId('run-compute', {}, { timeout: 6000 })).textContent).toMatch(/Nitro: 12 workers.*135 MB each.*every CPU thread/);
    }, 15000);

    it('nothing picked: nothing is sent; an older server: no control', async () => {
        const { unmount } = open();
        await screen.findByTestId('compute-picker', {}, { timeout: 5000 });
        fireEvent.click(screen.getByRole('button', { name: /^Optimize \d+ Strateg/ }));
        await waitFor(() => expect(sent).toHaveLength(1));
        expect('compute' in sent[0]).toBe(false);
        unmount();
        mocks.compute = null; mocks.asked.length = 0; localStorage.clear();
        open();
        await waitFor(() => expect(mocks.asked.length).toBeGreaterThan(0));
        expect(screen.queryByTestId('compute-picker')).toBeNull();
    }, 15000);
});
