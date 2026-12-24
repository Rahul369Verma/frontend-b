/**
 * The leg-stop follow on the Deploy cards and in Results (23-Dec-2026, user: "on the deploy page cards also
 * not showing the results for this for its card and in results for each strategy it should show the results").
 * Each card says its own paper buys and links to its own results; Results has the view even for a strategy
 * with no booked round trip; a user the route refuses sees neither, and the page never asks for it.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../context/authState.js';

const TPL = (key, name) => ({ key, name, outlook: 'neutral', style: 'credit', intraday: true, legs: [], defaults: {} });
const dep = (id, over) => ({ _id: id, name: id, template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX', entry_mode: 'time', trade_mode: 'PAPER', status: 'ACTIVE', lots: 1,
    params: { entry_time: '09:20', square_off: '15:10' }, position: { state: 'IDLE', legs: [], closedLegs: [] }, daily: {}, totals: {}, ...over });
const DEPS = [dep('straddle-paper'), dep('strangle-paper', { template: 'short_strangle' })];
const stat = (avg, win, n) => ({ n, avg, win, total: Math.round(avg * n * 100) / 100 });
const FOLLOWS = {
    enabled: true, engineRunning: true, days: 30, since: '2026-11-23', noSource: 0, studyJob: { running: false },
    rule: { bookedExit: 'tp15', verdict: { minN: 10 }, triggers: [{ key: 'stop', label: 'leg stop fired' }], exits: { tp15: '+15% target (else 15:10)', m60: 'after 60 min' } },
    study: { ranAt: '2026-12-23T16:00:00Z', from: '2026-09-15', to: '2026-12-23', days: 62, hasByDeployment: true },
    rows: [{
        deploymentId: 'straddle-paper', name: 'straddle-paper', trade_mode: 'PAPER', exists: true,
        live: { follows: 5, first: 5, joined: 0, open: 0, unclosed: 0, closedDays: 3, priced: 5, unpriced: {}, booked: stat(-120, 0.4, 5), named: { tp15: stat(-120, 0.4, 5) },
            best: { exit: 'tp15', ...stat(-120, 0.4, 5), label: '+15% target (else 15:10)', verdict: { key: 'thin', text: '5 buys: too few to judge (10 needed)' } },
            byTrigger: { stop: { n: 5, priced: 5, open: 0, unclosed: 0, booked: stat(-120, 0.4, 5), named: { tp15: stat(-120, 0.4, 5) }, best: null } }, skipped: { total: 0, reasons: {} } },
        study: null,
    }],
};

vi.mock('axios', () => {
    const answer = (url, params = {}) => {
        if (/\/multileg\/templates$/.test(url)) return [TPL('short_straddle', 'Short Straddle'), TPL('short_strangle', 'Short Strangle')];
        if (/\/multileg\/deployments$/.test(url)) return { deployments: DEPS, events: [] };
        if (/\/multileg\/deployments\/[^/]+\/structure$/.test(url)) return { ok: false, reason: 'not drawn in this test' };
        if (/\/multileg\/scorecard$/.test(url)) return { rows: [], lite: true };
        if (/\/multileg\/follows\/by-deployment$/.test(url)) {
            return params.deploymentId
                ? { ...FOLLOWS, deployment: { deploymentId: params.deploymentId, study: null }, follows: [], followsTotal: 0 }
                : FOLLOWS;
        }
        if (/\/multileg\/trades\/page$/.test(url)) return { rows: [], total: 0, matched: 0, page: 0, pages: 0, exitReasons: [] };
        if (/\/multileg\/trades\/facets$/.test(url)) return { deployments: [], templates: [], symbols: [] };
        return [];
    };
    const get = vi.fn((url, cfg) => Promise.resolve({ data: answer(url, cfg && cfg.params) }));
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

const askedFollows = () => axios.get.mock.calls.filter(([u]) => /\/multileg\/follows\/by-deployment$/.test(u));
// a trader: every multi-leg route but the leg-stop follow (an admin's)
const TRADER = { can: (method, path) => !String(path).startsWith('/api/multileg/follows') };

describe('the leg-stop follow on the cards and in Results', () => {
    beforeEach(() => { window.localStorage.clear(); axios.get.mockClear(); });

    it('a card shows its own paper buys and links to its own leg-stop follow results', async () => {
        render(<MemoryRouter initialEntries={['/multi-leg?tab=deploy']}><MultiLeg /></MemoryRouter>);
        const chip = await screen.findByTestId('card-follow', {}, { timeout: 5000 });
        expect(chip.textContent).toBe('👣 5 follows -₹600');
        expect(chip.getAttribute('href')).toBe('/multi-leg?tab=results&view=follow&deployment=straddle-paper');
        expect(chip.getAttribute('title')).toMatch(/PAPER test/);
        expect(screen.getAllByTestId('card-follow')).toHaveLength(1);   // the strangle reached no follow: no chip
        expect(askedFollows()[0][1].params.days).toBe(30);
    });

    it('Results → Leg-stop follow for one strategy, though it has no booked round trip', async () => {
        render(<MemoryRouter initialEntries={['/multi-leg?tab=results&view=follow&deployment=straddle-paper']}><MultiLeg /></MemoryRouter>);
        await screen.findByTestId('follow-one-strategy', {}, { timeout: 5000 });
        expect(askedFollows().some(([, o]) => o?.params?.deploymentId === 'straddle-paper')).toBe(true);
        expect(screen.queryByText(/No booked round-trips yet/)).toBe(null);
        expect(screen.getByRole('tab', { name: /Leg-stop follow/ })).toBeTruthy();
    });

    it('a user the route refuses sees no chip and no view, and the page never asks for it', async () => {
        render(<AuthContext.Provider value={TRADER}><MemoryRouter initialEntries={['/multi-leg?tab=deploy']}><MultiLeg /></MemoryRouter></AuthContext.Provider>);
        await screen.findByTestId('deploy-filters', {}, { timeout: 5000 });
        await waitFor(() => expect(axios.get.mock.calls.some(([u]) => /\/multileg\/scorecard$/.test(u))).toBe(true));
        expect(screen.queryByTestId('card-follow')).toBe(null);
        expect(askedFollows()).toHaveLength(0);
    });

    it('a refused user asking for the view by link gets the Overview', async () => {
        render(<AuthContext.Provider value={TRADER}><MemoryRouter initialEntries={['/multi-leg?tab=results&view=follow']}><MultiLeg /></MemoryRouter></AuthContext.Provider>);
        await screen.findByTestId('results-view-hint', {}, { timeout: 5000 });
        expect(screen.queryByRole('tab', { name: /Leg-stop follow/ })).toBe(null);
        expect(screen.getByTestId('results-view-hint').textContent).toMatch(/^What the deployments earned/);
        expect(askedFollows()).toHaveLength(0);
    });
});
