/**
 * Deploy and Research are split into VIEWS (user, 17-Dec-2026: "by seeing so much data all together it is
 * very difficult to understand … make different sections or tabs to make things simpler"):
 *   Deploy   → Today (engine, today's P&L, the deployments) · Start a strategy (saved strategies) ·
 *              LIVE & broker (LIVE capital, broker orders, LIVE vs PAPER twins) · Activity log (signals,
 *              engine journal, finished trades)
 *   Research → Experiments · Leg-stop follow · Market regime (the two research cards left Deploy)
 * One job per view; a link (?view=) or memory picks the view; the engine banner shows on every Deploy view;
 * a card's "📜 journal" opens the Activity log filtered to that deployment.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const TPL = (key, name) => ({ key, name, outlook: 'neutral', style: 'credit', intraday: true, legs: [], defaults: {} });
const dep = (id, over) => ({ _id: id, name: id, template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX', entry_mode: 'time', trade_mode: 'PAPER', status: 'ACTIVE', lots: 1,
    params: { entry_time: '09:20', square_off: '15:10' }, position: { state: 'IDLE', legs: [], closedLegs: [] }, daily: {}, totals: {}, ...over });
const DEPS = [dep('nifty-steady (PAPER)'), dep('nifty-live (LIVE)', { trade_mode: 'LIVE' })];
const SAVED = [{ _id: 's1', name: 'saved-straddle-0920', template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX', params: {} }];
let status = { started: true, enabled: true, halted: false, deployments: 2, openStructures: 1 };
let depSource;   // the route's `source`: 'engine' where it runs, 'database' with engines off

vi.mock('axios', () => {
    const answer = (url) => {
        if (/\/multileg\/status$/.test(url)) return status;
        if (/\/multileg\/templates$/.test(url)) return [TPL('short_straddle', 'Short Straddle')];
        if (/\/multileg\/deployments$/.test(url)) return { deployments: DEPS, events: [], ...(depSource ? { source: depSource } : {}) };
        if (/\/multileg\/scorecard$/.test(url)) return { rows: [], lite: true };
        if (/\/multileg\/strategies$/.test(url)) return SAVED;
        if (/\/multileg\/events\/summary/.test(url)) return { total: 0, byDeployment: [], byType: [] };
        if (/\/multileg\/events/.test(url)) return { events: [], hasMore: false, next: null, total: 0 };
        if (/\/multileg\/(follows|regime|live-capital|twins)/.test(url) || /\/broker\/orders/.test(url) || /\/research\/experiments/.test(url)) return {};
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

const go = (url) => render(<MemoryRouter initialEntries={[url]}><MultiLeg /></MemoryRouter>);
const view = (name) => screen.getByRole('tab', { name: new RegExp(`^${name}`) });
const gets = (re) => axios.get.mock.calls.map((c) => c[0]).filter((u) => re.test(u));

describe('Multi-Leg → Deploy views', () => {
    beforeEach(() => { window.localStorage.clear(); axios.get.mockClear(); depSource = undefined; status = { started: true, enabled: true, halted: false, deployments: 2, openStructures: 1 }; });

    it('opens on Today: the engine, today\'s P&L and the deployments — nothing else', async () => {
        go('/multi-leg?tab=deploy');
        await screen.findByText(/^Deployments \(/, {}, { timeout: 5000 });
        expect(view('Today').getAttribute('aria-selected')).toBe('true');
        expect(screen.getByTestId('deploy-view-hint').textContent).toMatch(/What is running now/);
        expect(await screen.findByText('Combined P&L (all books)', { exact: false })).toBeTruthy();
        // counts on the bar say what each view holds without opening it
        expect(screen.getByTestId('deploy-view-badge-today').textContent).toBe('1 open');
        expect(screen.getByTestId('deploy-view-badge-live').textContent).toBe('1 LIVE');
        expect(screen.queryByTestId('deploy-from-database')).toBeNull();   // the engine's own cards: no note
        await waitFor(() => expect(screen.getByTestId('deploy-view-badge-start').textContent).toBe('1'));
        // the other jobs are not on this view
        expect(screen.queryByText('saved-straddle-0920')).toBeNull();
        expect(screen.queryByText(/LIVE capital/)).toBeNull();
        expect(screen.queryByText('Engine events')).toBeNull();
        // and the research cards are not on Deploy at all (they never act): no reads of them here. The one
        // follow read on Deploy feeds the cards' 👣 chips (user, 23-Dec-2026: "on the deploy page cards also not
        // showing the results for this for its card"): ONE summary for all cards, never the research panel's reads
        expect(screen.queryByText(/Leg-stop follow/)).toBeNull();
        expect(screen.queryByText(/Market regime & structure fit/)).toBeNull();
        expect(gets(/\/multileg\/regime/)).toHaveLength(0);
        expect(gets(/\/multileg\/follows/)).toEqual([expect.stringMatching(/\/multileg\/follows\/by-deployment$/)]);
        // the LIVE broker reads (each costs broker requests) wait for their own view
        expect(gets(/\/multileg\/live-capital|\/broker\/orders/)).toHaveLength(0);
    });

    it('Start a strategy holds the saved strategies, unfolded; LIVE & broker holds the real-money panels', async () => {
        go('/multi-leg?tab=deploy');
        await screen.findByText(/^Deployments \(/, {}, { timeout: 5000 });
        fireEvent.click(view('Start a strategy'));
        expect(await screen.findByText('saved-straddle-0920')).toBeTruthy();
        expect(screen.queryByText(/^Deployments \(/)).toBeNull();
        fireEvent.click(view('LIVE & broker'));
        expect(await screen.findByText(/LIVE capital/)).toBeTruthy();
        expect(screen.getByText(/Broker orders/)).toBeTruthy();
        expect(screen.getByText(/LIVE vs PAPER twins/)).toBeTruthy();
        await waitFor(() => expect(gets(/\/multileg\/live-capital/).length).toBeGreaterThan(0));
        // the choice is remembered for the next visit
        expect(JSON.parse(window.localStorage.getItem('ml.deployView'))).toBe('live');
    });

    it('engines off: the cards come from the database, and the page says so', async () => {
        status = { started: false, enabled: false, disabledBy: 'DISABLE_TRADING_ENGINES=true', halted: false, deployments: 0 };
        depSource = 'database';
        go('/multi-leg?tab=deploy');
        expect(await screen.findByText('nifty-steady (PAPER)', {}, { timeout: 5000 })).toBeTruthy();
        expect(screen.getByTestId('deploy-from-database').textContent).toMatch(/engine is off on this server.*read from the database/);
    });

    it('a link names the view (?view=log), and the engine banner shows on every view', async () => {
        status = { started: false, enabled: false, disabledBy: 'DISABLE_TRADING_ENGINES=true', halted: false, deployments: 0 };
        go('/multi-leg?tab=deploy&view=log');
        expect(await screen.findByTestId('engine-health', {}, { timeout: 5000 })).toBeTruthy();
        expect(view('Activity log').getAttribute('aria-selected')).toBe('true');
        expect(await screen.findByText('Engine events', { exact: false })).toBeTruthy();
        expect(screen.getByText(/^Structure trades \(/)).toBeTruthy();
        fireEvent.click(view('Start a strategy'));
        expect(screen.getByTestId('engine-health')).toBeTruthy();
    });

    it('a card\'s 📜 journal opens the Activity log, filtered to that deployment', async () => {
        Element.prototype.scrollIntoView = vi.fn();
        go('/multi-leg?tab=deploy');
        await screen.findByText(/^Deployments \(/, {}, { timeout: 5000 });
        fireEvent.click(await screen.findByTitle(/^Engine journal for nifty-steady \(PAPER\) only/));
        await waitFor(() => expect(view('Activity log').getAttribute('aria-selected')).toBe('true'));
        await waitFor(() => expect(screen.getByLabelText('Deployment').value).toBe(DEPS[0]._id));
        // the journal's first read is already the deployment's own
        await waitFor(() => expect(gets(/\/multileg\/events\?/).some((u) => new URLSearchParams(u.split('?')[1]).get('deploymentId') === DEPS[0]._id)).toBe(true));
    });
});

describe('Multi-Leg → Research views', () => {
    beforeEach(() => { window.localStorage.clear(); axios.get.mockClear(); });

    it('opens on Experiments; Leg-stop follow and Market regime are one click away (and read only when opened)', async () => {
        go('/multi-leg?tab=research');
        await waitFor(() => expect(view('Experiments').getAttribute('aria-selected')).toBe('true'), { timeout: 5000 });
        expect(screen.getByTestId('research-view-hint').textContent).toMatch(/re-run every Saturday/);
        expect(gets(/\/multileg\/(follows|regime)/)).toHaveLength(0);
        fireEvent.click(view('Leg-stop follow'));
        expect(await screen.findByText(/Leg-stop follow \(PAPER test\)/)).toBeTruthy();
        await waitFor(() => expect(gets(/\/multileg\/follows/).length).toBeGreaterThan(0));
        fireEvent.click(view('Market regime'));
        expect(await screen.findByText(/Market regime & structure fit/)).toBeTruthy();
    });

    it('?view=follow opens the leg-stop follow directly', async () => {
        go('/multi-leg?tab=research&view=follow');
        expect(await screen.findByText(/Leg-stop follow \(PAPER test\)/, {}, { timeout: 5000 })).toBeTruthy();
        expect(within(screen.getByRole('tablist', { name: 'Research views' })).getByRole('tab', { name: /Leg-stop follow/ }).getAttribute('aria-selected')).toBe('true');
    });
});
