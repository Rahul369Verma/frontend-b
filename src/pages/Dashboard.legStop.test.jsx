/**
 * Leg-stop buys on the single-leg dashboard (25-Dec-2026): their own panel, and their open buys among the Live Positions.
 *
 * What must hold: a buy says which strategy it is, whose signal it took and how and by when it sells, never "unprotected";
 * a strategy holding a call and a put sells the ONE that was clicked; PAPER buys are never inside the account's total, and
 * the page says they are apart; the panel of candle strategies does not list them and says how many it left out.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { overview, strategy } from '../components/singleleg/legstop/legStop.fixture.js';

const net = vi.hoisted(() => ({ dashboard: null, deployments: [], overview: null, posts: [] }));
vi.mock('axios', () => {
    const get = vi.fn((url) => {
        const u = String(url);
        if (/\/engine\/dashboard$/.test(u)) return Promise.resolve({ data: net.dashboard });
        if (/\/leg-stop-strategies$/.test(u)) return Promise.resolve({ data: net.overview });
        if (/\/deployments$/.test(u)) return Promise.resolve({ data: net.deployments });
        return Promise.resolve({ data: [] });
    });
    const post = vi.fn((url, body) => { net.posts.push({ url: String(url).replace(/^.*\/api/, ''), body }); return Promise.resolve({ data: { success: true } }); });
    const none = () => Promise.resolve({ data: [] });
    const api = { get, post, put: vi.fn(none), delete: vi.fn(none), patch: vi.fn(none), defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } } };
    api.create = () => api;
    return { default: api, ...api };
});
vi.mock('socket.io-client', () => {
    const socket = () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false });
    return { io: socket, default: socket };
});

import { ConfirmContext } from '../components/confirmContext.js';
import Dashboard from './Dashboard.jsx';

const LINK = { kind: 'leg-stop', trigger: 'stop', sourceId: 'src-live', sourceName: 'nifty straddle (LIVE)', exit: 'tp15|sl—|eod' };
const buy = (symbol, over = {}) => ({
    symbol, spotSymbol: 'NSE:NIFTY50-INDEX', type: symbol.slice(-2), side: 1, mode: 'PAPER', status: 'ACTIVE', deploymentId: 'lk1', slot: `lk1#${symbol}`, strategyName: 'leg_stop_buy_stop', follow_mode: 'leg_stop', link: LINK,
    entryPrice: 100, quantity: 65, ltp: 104, pnl: 260, pnl_pct: 4, broker_sl_price: 0, broker_tp_price: 115, trade_id: `t${symbol.slice(-2)}`.padEnd(24, '0'), entry_time_iso: '2026-12-24T05:00:00.000Z', holding_seconds: 600,
    leg_stop: { name: 'nifty → buy at the stop', label: 'Leg-stop buy · stop hit', trigger: 'stop', sourceId: 'src-live', sourceName: 'nifty straddle (LIVE)', exit: LINK.exit, sells: '+15% target, by 15:10', target: 115, stop: null, endsAt: '2026-12-24T09:40:00.000Z' }, ...over,
});
const CE = 'NSE:NIFTY26D2925650CE', PE = 'NSE:NIFTY26D2925500PE';
const orb = { symbol: 'NSE:NIFTY26D2925300CE', spotSymbol: 'NSE:NIFTY50-INDEX', type: 'CE', side: 1, mode: 'PAPER', deploymentId: 'orb', strategyName: 'orb_breakout', entryPrice: 50, quantity: 65, ltp: 52, pnl: 130, broker_sl_price: 40, broker_tp_price: 70, trade_id: 'o'.repeat(24) };

async function show(positions, { pnl = {}, answer = true } = {}) {
    net.dashboard = { status: { is_running: true }, pnl: { daily_pnl: 0, trades_count: 0, open_positions: 1, unrealized_pnl: 130, combined_pnl: 130, ...pnl }, positions, signalStatus: {}, config: { globalSettings: {} }, optionChain: [] };
    const ask = vi.fn(() => Promise.resolve(answer));
    render(<MemoryRouter><ConfirmContext.Provider value={ask}><Dashboard /></ConfirmContext.Provider></MemoryRouter>);
    await act(async () => { await Promise.resolve(); });
    return ask;
}
const click = async (el) => { await act(async () => { fireEvent.click(el); }); };

beforeEach(() => {
    window.localStorage.clear();
    Object.assign(net, { posts: [], deployments: [], overview: overview({ strategies: [strategy('lk1', { name: 'nifty → buy at the stop' })] }) });
});

describe('a leg-stop buy among the Live Positions', () => {
    it('says which strategy it is, whose signal it took, and how and by when it sells', async () => {
        await show([buy(CE)]);
        const x = await screen.findByTestId('leg-stop-position');
        expect(x.textContent).toMatch(/Target ₹115\.00 \(\+10\.6% from here\)No stopSold by 15:10 at the latest/);
        expect(x.textContent).toMatch(/Signal from nifty straddle \(LIVE\)\. The engine checks the price each second\. The most it can lose is what it cost: ₹6,500\./);
        expect(within(x).getByRole('link', { name: 'nifty straddle (LIVE)' }).getAttribute('href')).toBe('/multi-leg?tab=results&deployment=src-live');
        expect(screen.queryByText(/unprotected/)).toBe(null);
        expect(screen.getByText('👣 Leg-stop buy')).toBeTruthy();
        const own = screen.getAllByRole('link', { name: 'nifty → buy at the stop' }).map((a) => a.getAttribute('href'));
        expect(own.every((h) => /deploymentId=lk1/.test(h))).toBe(true);
    });

    it('a LIVE one with a stop says that a stop order rests at the broker', async () => {
        const p = buy(CE, { mode: 'LIVE' });
        await show([{ ...p, leg_stop: { ...p.leg_stop, stop: 80 } }]);
        expect((await screen.findByTestId('leg-stop-position')).textContent).toMatch(/Stop ₹80\.00.*and a stop order rests at the broker\.$/);
    });

    it('one strategy holding a call and a put: the button sells the one clicked, and a PAPER one says no order is sent', async () => {
        const ask = await show([buy(CE), buy(PE, { pnl: -90 })]);
        const buttons = await screen.findAllByRole('button', { name: /Close Position/ });
        expect(buttons).toHaveLength(2);
        await click(buttons[1]);
        expect(ask.mock.calls[0][0].body).toMatch(/25500PE.*This is a PAPER trade.*No order is sent/s);
        expect(net.posts.filter((p) => p.url === '/engine/close-position').map((p) => p.body.deploymentId)).toEqual([`lk1#${PE}`]);
        await waitFor(() => expect(screen.getAllByTestId('leg-stop-position')).toHaveLength(1));
        expect(screen.getByTitle(CE)).toBeTruthy();                 // the call is still there
    });

    it('PAPER buys are apart from the account\'s totals, in both places; an ordinary position keeps its row', async () => {
        await show([buy(CE), orb], { pnl: { leg_stop_paper: { open: 1, unrealized: 260 } } });
        expect(await screen.findByText('1 PAPER leg-stop buy open, +₹260: not in this total')).toBeTruthy();
        expect(screen.getByText('1 PAPER leg-stop buy +₹260 apart')).toBeTruthy();
        expect(screen.getByText('+₹130 total')).toBeTruthy();
        expect(screen.getAllByTestId('leg-stop-position')).toHaveLength(1);
        expect(screen.getByText('orb_breakout')).toBeTruthy();
        expect(screen.getAllByText(/Broker SL\/TP/)).toHaveLength(1);
    });

    it('one the engine lost says that nothing will sell it, and offers to close it', async () => {
        await show([buy(CE, { orphan: true, slot: undefined, orphan_reason: 'This leg-stop buy is open in the records, but the engine does not hold it, so nothing will sell it. Close it here.' })]);
        expect(await screen.findByText(/nothing will sell it/)).toBeTruthy();
        expect(screen.queryByTestId('leg-stop-position')).toBe(null);
        expect(screen.getByRole('button', { name: /Force-Close Orphan/ }).disabled).toBe(false);
    });
});

describe('the panels', () => {
    it('leg-stop buys have their own; the panel of candle strategies leaves them out and says how many', async () => {
        net.deployments = [
            { _id: 'd1', name: 'orb nifty', symbol: 'NSE:NIFTY50-INDEX', strategyName: 'orb_breakout', tradeMode: 'PAPER', isActive: true, params: { resolution: '5' } },
            { _id: 'lk1', name: 'nifty → buy at the stop', symbol: 'NSE:NIFTY50-INDEX', strategyName: 'leg_stop_buy_stop', tradeMode: 'PAPER', isActive: true, params: { lots: 1 }, link: LINK },
        ];
        await show([]);
        expect(await screen.findByText('1 leg-stop buy is listed apart, under “Leg-stop buys” below.')).toBeTruthy();
        expect(await screen.findByTestId('leg-stop-card-lk1')).toBeTruthy();
        expect(screen.getAllByText('orb nifty')).toHaveLength(1);
        expect(screen.getByText('1 deployment')).toBeTruthy();      // the symbol's group: the linked one is not in it
    });
});
