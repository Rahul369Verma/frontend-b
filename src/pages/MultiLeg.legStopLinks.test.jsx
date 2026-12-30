/**
 * The multi-leg strategy's side of the leg-stop buys (25-Dec-2026, user: "we can link both of them … I can see them
 * separately"): its card says which strategies of the single-leg engine follow it and opens them; the "Leg stops" panel
 * and the paper test lead to the one that already does it, or to the dialog that creates it. The panel's words follow the
 * money: a whipsaw stop that saved money is never called a cost. A user the route refuses sees none of it.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../context/authState.js';

const TPL = (key, name) => ({ key, name, outlook: 'neutral', style: 'credit', intraday: true, legs: [], defaults: {} });
const dep = (id, over) => ({ _id: id, name: `${id} (LIVE)`, template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX', entry_mode: 'time', trade_mode: 'LIVE', status: 'ACTIVE', lots: 1,
    params: { entry_time: '09:20', square_off: '15:10', leg_sl_x: 1.3 }, position: { state: 'IDLE', legs: [], closedLegs: [] }, daily: {}, totals: {}, ...over });
const link = (id, sourceId, over) => ({ id, name: `buy ${id}`, sourceId, trigger: 'stop', short: 'the stop', strategyName: 'leg_stop_buy_stop', symbol: 'NSE:NIFTY50-INDEX', mode: 'PAPER', isActive: true, sells: 'after 60 min', ...over });
const LINKS = [link('l1', 'straddle'), link('l2', 'straddle', { trigger: 'x1.2', strategyName: 'leg_stop_buy_x12', mode: 'LIVE' }), link('l3', 'strangle', { isActive: false })];
const totals = { stops: 17, judged: 17, notJudged: 0, whipsaws: 13, whipsawCost: 10948, trends: 4, trendSaved: 51136, net: 62084, medianSecondsPast: 2 };
const stop = (deploymentId, over) => ({ tradeId: 't1', deploymentId, name: `${deploymentId} (LIVE)`, mode: 'LIVE', leg: '25900 PE', kind: 'whipsaw', stoppedAt: '2026-11-19T04:30:00Z', secondsPast: 0, cameBack: true, peak30: 210, exitPrice: 150, priceAtEnd: 289.25, stopDid: 18102, resolution: 'second', ...over });
const anatomy = (rows, deployments) => ({ whipsawMin: 30, tapeFrom: '2026-11-02', analysed: 17, trades: 35, pending: 18, pendingFromTape: 18, totals, byMode: [{ key: 'LIVE', ...totals }],
    byDeployment: deployments.map((key) => ({ key, ...totals })), rows, rowsShown: rows.length, rowsTotal: rows.length, job: null });
let ANATOMY = null, linksAnswer = null;

vi.mock('axios', () => {
    const answer = (url) => {
        if (/\/multileg\/templates$/.test(url)) return [TPL('short_straddle', 'Short Straddle')];
        if (/\/multileg\/deployments$/.test(url)) return { deployments: [dep('straddle'), dep('strangle'), dep('bare')], events: [] };
        if (/\/multileg\/deployments\/[^/]+\/structure$/.test(url)) return { ok: false, reason: 'not drawn in this test' };
        if (/\/multileg\/scorecard$/.test(url)) return { rows: [], lite: true };
        if (/\/leg-stop-strategies\/links$/.test(url)) return linksAnswer();
        if (/\/multileg\/loss-anatomy$/.test(url)) return ANATOMY;
        if (/\/multileg\/trades\/page$/.test(url)) return { rows: [{ _id: 't1', name: 'x', symbol: 'NSE:NIFTY50-INDEX', trade_mode: 'LIVE' }], total: 1, matched: 1, page: 0, pages: 1, exitReasons: [] };
        if (/\/multileg\/trades\/facets$/.test(url)) return { deployments: [], templates: [], symbols: [] };
        return [];
    };
    const get = vi.fn(async (url) => ({ data: answer(url) }));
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

const askedLinks = () => axios.get.mock.calls.filter(([u]) => /\/leg-stop-strategies/.test(u));
const TRADER = { can: (method, path) => !/^\/api\/(leg-stop-strategies|multileg\/follows)/.test(String(path)) };
const open = (at, auth = null) => {
    const page = <MemoryRouter initialEntries={[at]}><MultiLeg /></MemoryRouter>;
    return render(auth ? <AuthContext.Provider value={auth}>{page}</AuthContext.Provider> : page);
};
const openChecks = async (auth) => {
    open('/multi-leg?tab=results&view=checks', auth);
    fireEvent.click(await screen.findByText('Leg stops: whipsaw or trend', {}, { timeout: 5000 }));
    return screen.findByTestId('anatomy-headline', {}, { timeout: 5000 });
};

describe('the leg-stop buys, from the multi-leg side', () => {
    beforeEach(() => {
        window.localStorage.clear();
        axios.get.mockClear();
        linksAnswer = () => ({ links: LINKS });
        ANATOMY = anatomy([stop('straddle')], ['straddle (LIVE)']);
    });

    it('a card says how many follow it, and opens the one or the list', async () => {
        open('/multi-leg?tab=deploy');
        await waitFor(() => expect(screen.getAllByTestId('card-leg-stop')).toHaveLength(2), { timeout: 5000 });   // 'bare' has none: no chip
        const [two, one] = screen.getAllByTestId('card-leg-stop');
        expect(two.textContent).toBe('🔗 2 leg-stop buys · 1 LIVE');
        expect(two.getAttribute('href')).toBe('/#leg-stop-buys');
        expect(two.getAttribute('title')).toMatch(/buy l1: PAPER\nbuy l2: LIVE$/);
        expect(one.textContent).toBe('🔗 1 leg-stop buy · off');
        expect(one.getAttribute('href')).toMatch(/^\/strategy\/NSE%3ANIFTY50-INDEX\?deploymentId=l3&/);
    });

    it('a list that cannot be read is said, not left out silently', async () => {
        linksAnswer = () => { throw new Error('timeout of 30000ms exceeded'); };
        open('/multi-leg?tab=deploy');
        expect((await screen.findByTestId('deploy-leg-stop-error', {}, { timeout: 5000 })).textContent).toMatch(/could not be read: timeout of 30000ms/);
        expect(screen.queryByTestId('card-leg-stop')).toBeNull();
    });

    it('"Leg stops": the words follow the money, and the strategy that already buys at the stop is one click away', async () => {
        const line = await openChecks();
        expect(line.textContent).toMatch(/^13 of 17 stops were whipsaws .*: those stops saved ₹10,948\. 4 were trends .*: those stops saved ₹51,136\. Net, the stops saved ₹62,084 against holding/);
        expect(line.textContent).not.toMatch(/cost/);
        const buy = await screen.findByTestId('anatomy-buy');
        await waitFor(() => expect(within(buy).getByRole('link', { name: 'buy l1' }).getAttribute('href')).toMatch(/deploymentId=l1&/));
        expect(within(buy).queryByRole('link', { name: 'buy l2' })).toBeNull();      // it buys at 1.2×, not at the stop
        expect(screen.getByText('Whipsaws net')).toBeTruthy();
        expect(screen.queryByText('They cost')).toBeNull();
        fireEvent.click(screen.getByText(/Every measured stop/));
        expect(screen.getByText('0 s')).toBeTruthy();
    });

    it('no strategy buys at its stop yet: the link opens the dialog for exactly this strategy', async () => {
        linksAnswer = () => ({ links: [LINKS[1]] });
        await openChecks();
        expect(within(screen.getByTestId('anatomy-buy')).getByRole('link', { name: 'Make it a strategy' }).getAttribute('href')).toBe('/?legstop=straddle&trigger=stop');
    });

    it('stops of several strategies: the link opens the panel, never a guess', async () => {
        ANATOMY = anatomy([stop('straddle'), stop('strangle')], ['straddle (LIVE)', 'strangle (LIVE)']);
        await openChecks();
        expect(within(screen.getByTestId('anatomy-buy')).getByRole('link').getAttribute('href')).toBe('/#leg-stop-buys');
    });

    it('a user the route refuses sees the words and no link, and the page never asks', async () => {
        const line = await openChecks(TRADER);
        expect(line.textContent).toMatch(/saved ₹62,084/);
        expect(within(screen.getByTestId('anatomy-buy')).queryByRole('link')).toBeNull();
        expect(askedLinks()).toHaveLength(0);
    });
});
