/**
 * The dashboard's two test windows and closing a position (30-Dec-2026): the manual order is exactly what the form shows,
 * one click is one order, "Force Paper" is sent, and an answer that comes late never replaces the window being looked at.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const net = vi.hoisted(() => ({ dashboard: null, posts: [], answer: {} }));
vi.mock('axios', () => {
    const deployments = [{ _id: 'd1', name: 'orb nifty', symbol: 'NSE:NIFTY50-INDEX', strategyName: 'orb_breakout', tradeMode: 'PAPER', isActive: true, params: { resolution: '5', lots: 1 } }];
    const get = vi.fn((url) => {
        const u = String(url);
        if (/\/engine\/dashboard$/.test(u)) return Promise.resolve({ data: net.dashboard });
        if (/\/deployments$/.test(u)) return Promise.resolve({ data: deployments });
        return Promise.resolve({ data: [] });
    });
    const post = vi.fn((url, body) => { const u = String(url).replace(/^.*\/api\/engine\//, ''); net.posts.push([u, body]); return net.answer[u] ? net.answer[u](body) : Promise.resolve({ data: { success: true } }); });
    const none = () => Promise.resolve({ data: [] });
    const api = { get, post, put: vi.fn(none), delete: vi.fn(none), patch: vi.fn(none), defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } } };
    api.create = () => api;
    return { default: api, ...api };
});
vi.mock('socket.io-client', () => { const socket = () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false }); return { io: socket, default: socket }; });
const said = vi.hoisted(() => []);
vi.mock('../components/toastStore.js', async (orig) => { const real = await orig(); return { ...real, toast: { ...real.toast, error: (m) => said.push(m), success: (m) => said.push(m) } }; });

import { ConfirmContext } from '../components/confirmContext.js';
import Dashboard from './Dashboard.jsx';

const refuse = (error) => Promise.reject(Object.assign(new Error('Request failed'), { response: { data: { error } } }));
const later = () => { let done; const p = new Promise((r) => { done = r; }); return { p, done: async (data) => { await act(async () => { done({ data }); await Promise.resolve(); }); } }; };
const CE = { spotSymbol: 'NSE:NIFTY50-INDEX', optionSymbol: 'NSE:NIFTY26D2925500CE', optionLtp: 100, quantity: 65, suggestedSl: 20, suggestedTp: 40 }, PE = { ...CE, optionSymbol: 'NSE:NIFTY26D2925500PE', optionLtp: 90 };
async function show({ mode = 'LIVE', positions = [], answer = true } = {}) {
    net.dashboard = { status: { is_running: true, mode }, pnl: { daily_pnl: 0, trades_count: 0 }, positions, signalStatus: {}, config: { globalSettings: {} }, optionChain: [] };
    const ask = vi.fn(() => Promise.resolve(answer));
    render(<MemoryRouter><ConfirmContext.Provider value={ask}><Dashboard /></ConfirmContext.Provider></MemoryRouter>);
    await screen.findAllByText('orb nifty');
    return ask;
}
const click = async (el) => { await act(async () => { fireEvent.click(el); await Promise.resolve(); }); };
const posts = (name) => net.posts.filter(([u]) => u === name).map(([, b]) => b);

beforeEach(() => { window.localStorage.clear(); said.length = 0; Object.assign(net, { posts: [], answer: { 'preview-trade': (b) => Promise.resolve({ data: b.type === 'CE' ? CE : PE }) } }); });

describe('a trade by hand', () => {
    it('sends what the form shows, and shows the server\'s own message', async () => {
        net.answer['manual-trade'] = () => Promise.resolve({ data: { success: true, message: 'PAPER trade placed, not filled yet' } });
        await show();
        await click(screen.getByRole('button', { name: '+ CE' }));
        await screen.findByText(CE.optionSymbol);
        expect(document.body.textContent).toMatch(/Risk: ₹1300.*Reward: ₹2600/);
        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '130' } });
        fireEvent.change(screen.getByLabelText('Entry Price (Limit)'), { target: { value: '99.5' } });
        fireEvent.change(screen.getByLabelText('Stop Loss (Pts)'), { target: { value: '15' } });
        fireEvent.change(screen.getByLabelText('Target Profit (Pts)'), { target: { value: '30' } });
        await click(screen.getByRole('checkbox', { name: '' }));
        await click(screen.getByRole('button', { name: /Execute Order/ }));
        expect(posts('manual-trade')).toEqual([{ type: 'CE', symbol: 'NSE:NIFTY50-INDEX', optionSymbol: CE.optionSymbol, quantity: 130, slPoints: 15, tpPoints: 30, entryPrice: 99.5, mode: 'PAPER' }]);
        expect(said).toEqual(['PAPER trade placed, not filled yet']);
        expect(screen.queryByText(CE.optionSymbol)).toBe(null);
    });

    it('one click is one order: the button waits for the answer, and a refusal leaves the form open', async () => {
        const slow = later(); let n = 0;
        net.answer['manual-trade'] = () => (n++ ? refuse('Daily loss limit reached') : slow.p);
        await show();
        await click(screen.getByRole('button', { name: '+ PE' }));
        await screen.findByText(PE.optionSymbol);
        await click(screen.getByRole('button', { name: /Execute Order/ }));
        const waiting = screen.getByRole('button', { name: /Placing/ });
        expect(waiting.disabled).toBe(true);
        await click(waiting);
        expect(posts('manual-trade')).toHaveLength(1);
        expect(posts('manual-trade')[0].mode).toBe(undefined);
        await slow.done({ success: true });
        await click(screen.getByRole('button', { name: '+ PE' }));
        await click(await screen.findByRole('button', { name: /Execute Order/ }));
        expect(said.at(-1)).toBe('❌ Not placed: Daily loss limit reached');
        expect(screen.getByRole('button', { name: /Execute Order/ }).disabled).toBe(false);
    });

    it('"no" to the question places nothing', async () => {
        await show({ answer: false });
        await click(screen.getByRole('button', { name: '+ CE' }));
        await click(await screen.findByRole('button', { name: /Execute Order/ }));
        expect(posts('manual-trade')).toEqual([]);
    });

    it('a CE preview that comes late does not replace the PE window', async () => {
        const slow = later();
        net.answer['preview-trade'] = (b) => (b.type === 'CE' ? slow.p : Promise.resolve({ data: PE }));
        await show();
        await click(screen.getByRole('button', { name: '+ CE' }));
        await click(screen.getByRole('button', { name: 'Cancel' }));
        await click(screen.getByRole('button', { name: '+ PE' }));
        await screen.findByText(PE.optionSymbol);
        await slow.done(CE);
        expect(screen.queryByText(CE.optionSymbol)).toBe(null);
        expect(screen.getByText(/Confirm PE Entry/)).toBeTruthy();
    });

    it('no preview: the reason is shown and the window closes', async () => {
        net.answer['preview-trade'] = () => refuse('No price for this option');
        await show();
        await click(screen.getByRole('button', { name: '+ CE' }));
        await waitFor(() => expect(said).toEqual(['Failed to Get Trade Preview: No price for this option']));
        expect(screen.queryByText(/Confirm CE Entry/)).toBe(null);
    });
});

describe('the signal simulator', () => {
    const result = (over = {}) => ({ type: 'CE', symbol: 'NSE:NIFTY50-INDEX', spot: 25500, timestamp: '2026-12-24T05:00:00Z', wouldExecute: true, strategySignal: { action: 'ENTRY', type: 'CE', reason: 'range broken' }, slSource: 'AI', slPoints: 20, tpPoints: 40, tradeMode: 'PAPER',
        optionInfo: { optionSymbol: 'NSE:NIFTY26D2925500CE', expiry: '2026-12-29', strike: 25500, premium: 101, quantity: 65, lots: 1, lotSize: 65, capitalRequired: 6565, bid: 100.5, ask: 101.5, projectedRisk: 1300, projectedReward: 2600 },
        aiEnabled: true, aiResult: { decision: 'CONFIRM', confidence: 72, reasoning: 'trend and volume agree', suggested_sl: 25450, suggested_tp: 25600, watch_level: 25480 }, followAiSlTp: true, indicators: { rsi: 61, adx: 0 }, candleCount: 200, resolution: '5', ...over });
    const run = async (r) => { net.answer['test-signal'] = () => (typeof r === 'string' ? refuse(r) : Promise.resolve({ data: r })); await click(screen.getByRole('button', { name: /Sim$/ })); await click(screen.getByRole('button', { name: /Run Simulation/ })); };

    it('says what would be ordered and why', async () => {
        await show(); await run(result());
        const t = document.body.textContent;
        for (const w of [/WOULD EXECUTE/, /range broken/, /expiry 2026-12-29/, /65\(1×65\)/, /₹6565/, /72% conf/, /SL\/TP overridden to 20\/40 pts/, /Watch level: ₹25480/, /200 × 5m candles/]) expect(t).toMatch(w);
    });

    it('says why nothing would be ordered', async () => {
        await show(); await run(result({ wouldExecute: false, strategySignal: { action: 'WAIT' }, optionInfo: { error: 'market closed' }, aiEnabled: false, aiResult: null }));
        for (const w of [/BLOCKED/, /No Signal/, /market closed/, /AI Risk Filter not enabled/]) expect(document.body.textContent).toMatch(w);
        await click(screen.getByRole('button', { name: '×' }));
        await run('Engine is not running');
        await screen.findByText('Engine is not running');
    });

    it('an answer to the CE question is not shown under PE', async () => {
        const slow = later();
        await show();
        net.answer['test-signal'] = () => slow.p;
        await click(screen.getByRole('button', { name: /Sim$/ }));
        await click(screen.getByRole('button', { name: /Run Simulation/ }));
        await click(screen.getByRole('button', { name: 'PE' }));
        await slow.done(result());
        expect(screen.queryByText(/WOULD EXECUTE/)).toBe(null);
        expect(screen.getByRole('button', { name: /Run Simulation/ }).disabled).toBe(false);
    });
});

describe('closing a position', () => {
    const pos = { symbol: 'NSE:NIFTY26D2925300CE', spotSymbol: 'NSE:NIFTY50-INDEX', type: 'CE', side: 1, mode: 'LIVE', deploymentId: 'd1', strategyName: 'orb_breakout', entryPrice: 50, quantity: 65, ltp: 52, pnl: 130, broker_sl_price: 40, broker_tp_price: 70, trade_id: 'o'.repeat(24) };
    const closeButton = () => screen.getAllByRole('button').find((b) => /close/i.test(b.textContent + (b.title || '')) && !/×/.test(b.textContent));

    it('LIVE: says that the broker gets an order, closes that deployment\'s position, and shows a failure', async () => {
        const ask = await show({ positions: [pos] });
        net.answer['close-position'] = () => refuse('Broker is not connected');
        await click(closeButton());
        await waitFor(() => expect(said).toEqual(['❌ Close failed: Broker is not connected']));
        expect(ask.mock.calls[0][0].body).toMatch(/\(P&L \+₹130\).*market exit via the broker/s);
        expect(posts('close-position')).toEqual([{ deploymentId: 'd1', spotSymbol: 'NSE:NIFTY50-INDEX' }]);
        net.answer['close-position'] = () => Promise.resolve({ data: { success: true } });
        await click(closeButton());
        await waitFor(() => expect(screen.queryAllByText('NSE:NIFTY26D2925300CE')).toHaveLength(0));
    });
});
