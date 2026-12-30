/** Strategy Detail (31-Dec-2026): the last question asked is answered, a failure is not "no trades", what is held, and the hours of its own exchange. */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

vi.mock('axios', () => { const api = { isCancel: () => false, defaults: { headers: { common: {} } } }; for (const m of ['get', 'post', 'patch', 'put', 'delete']) api[m] = vi.fn(); return { default: api, ...api }; });
// what a zoomable chart is given: its rows and the series drawn from them
vi.mock('../components/charts/ZoomableChart', () => ({ default: ({ data, children }) => <pre data-testid="chart">{JSON.stringify({ data, series: React.Children.toArray(children.props.children).flatMap((c) => (c.props?.dataKey ? [c.props.dataKey] : [])) })}</pre> }));
import axios from 'axios';
import StrategyDetail from './StrategyDetail.jsx';
import { heldOption } from '../utils/heldOption.js';

const NIFTY = 'NSE:NIFTY50-INDEX';
const T = (i, o) => ({ _id: `t${i}`, status: 'CLOSED', action: 'ENTRY', symbol: 'NSE:NIFTY26DEC24000CE', tradingsymbol: 'NSE:NIFTY26DEC24000CE', type: 'CE', side: 'CALL', option_type: 'CE', option_side: 'BUY', direction: 1, quantity: 75, entryPrice: 100, exitPrice: 104, entryTime: '2026-12-28T05:00:00Z', exitTime: '2026-12-28T05:10:00Z', net_pnl: 300, pnl: 320, reason: 'TP', ...o });
const DEPS = [{ _id: 'd1', name: 'Alpha', symbol: NIFTY, strategyName: 'universal', tradeMode: 'LIVE', isActive: true, params: { resolution: 5, lots: 2, sl_points: 20, tp_points: 40 }, createdAt: '2026-12-01T05:00:00Z', updatedAt: '2026-12-02T05:00:00Z' }, { _id: 'd2', name: '', symbol: 'BSE:SENSEX-INDEX', strategyName: 'ema', isActive: false, params: {} }];
let net, asks;
const answer = (trades, more = {}) => ({ trades, total: trades.length, pathCoverage: null, ...more });
beforeEach(() => {
    localStorage.clear(); asks = []; net = { trades: answer([T(1), T(2, { net_pnl: -100 })]), deployments: DEPS, 'engine/dashboard': { config: { activeParams: { [NIFTY]: { strategyName: 'universal', tradeMode: 'PAPER_TRADE', isActive: false } } } } };
    axios.get.mockImplementation(async (url, a) => { const path = url.replace(/^.*?\/api\//, ''); asks.push([path, a?.params]); const x = net[path]; return { data: typeof x === 'function' ? await x(a?.params || {}) : x ?? {} }; });
});
const later = () => { let done, fails; const p = new Promise((a, b) => { done = a; fails = b; }); return { p, done, fails }; };
const fail = (error) => Object.assign(new Error('Network Error'), error ? { response: { data: { error } } } : {});
const show = (symbol = NIFTY, q = '') => render(<MemoryRouter initialEntries={[`/strategy/${encodeURIComponent(symbol)}${q}`]}><Routes><Route path="/strategy/:symbol" element={<StrategyDetail />} /></Routes></MemoryRouter>);
const box = (label) => { let el = screen.getAllByText(label)[0]; while (el.textContent.trim() === label) el = el.parentElement; return el; };
const tile = (label) => box(label).textContent;
const tab = (name) => fireEvent.click(screen.getByRole('tab', { name }));
const asked = () => asks.filter(([p]) => p === 'trades').map(([, q]) => q);
const ready = () => screen.findByText(/closed trades ·/);

describe('what is loaded', () => {
    it('a slow answer for the range before never lands on the one chosen now', async () => {
        const all = later(); net.trades = (q) => (q.from ? answer([T(9, { net_pnl: 50 })]) : all.p); show(); await waitFor(() => expect(asked()).toHaveLength(1));
        fireEvent.click(screen.getByRole('button', { name: 'Last 7 days' })); await screen.findByText('1 closed trades · 0 open'); expect(tile('Total P&L')).toContain('₹50');
        await act(async () => { all.done(answer([T(1), T(2), T(3)])); }); expect(screen.getByText('1 closed trades · 0 open')).toBeInTheDocument();
    });
    it('and its failure is not this one’s', async () => {
        const all = later(); net.trades = (q) => (q.from ? answer([T(9)]) : all.p); show(); await waitFor(() => expect(asked()).toHaveLength(1)); fireEvent.click(screen.getByRole('button', { name: 'Last 7 days' })); await screen.findByText('1 closed trades · 0 open');
        await act(async () => { all.fails(fail('too slow')); }); expect(screen.queryByRole('alert')).toBe(null);
    });
    it('a failure is said in the server’s words and never as "no trades"; Refresh asks again', async () => {
        net.trades = () => { throw fail('database is down'); }; show(); expect((await screen.findByRole('alert')).textContent).toBe('The trades could not be read: database is down'); expect(screen.queryByText(/No closed trades found/)).toBe(null); expect(screen.getByText('Trades not read')).toBeInTheDocument();
        net.trades = answer([T(1)]); fireEvent.click(screen.getByTitle('Refresh')); expect(await ready()).toBeInTheDocument(); expect(screen.queryByRole('alert')).toBe(null);
    });
    it('a deployment: its settings, its scope, and what is missing when the list cannot be read', async () => {
        const q = '?deploymentId=d1&strategyName=universal&label=Alpha'; const { unmount } = show(NIFTY, q); expect(await screen.findByText('resolution', { exact: false, selector: 'span' })).toBeInTheDocument(); expect(asked()[0]).toMatchObject({ deploymentId: 'd1', withPath: 1 }); expect(document.body.textContent).toContain('lots 2'); expect(document.body.textContent).toContain('SL 20');
        fireEvent.click(screen.getByRole('button', { name: 'This strategy' })); await waitFor(() => expect(asked().at(-1)).toMatchObject({ strategyName: 'universal' })); fireEvent.click(screen.getByRole('button', { name: 'All on symbol' })); await waitFor(() => expect(asked().at(-1).strategyName).toBeUndefined()); unmount();
        net.deployments = () => { throw fail('no database'); }; show(NIFTY, q); expect((await screen.findByRole('alert')).textContent).toContain('The deployments could not be read (no database)');
    });
    it('another deployment opens on its own index; an empty scope leads to the whole symbol', async () => {
        net.trades = (q) => answer(q.deploymentId ? [] : [T(1)]); show(NIFTY, '?deploymentId=d1'); fireEvent.click(await screen.findByRole('button', { name: /Show all trades on this symbol/ })); await screen.findByText('1 closed trades · 0 open');
        fireEvent.change(screen.getByTitle("Jump to another deployment's results"), { target: { value: 'd2' } }); await waitFor(() => expect(asked().at(-1)).toMatchObject({ symbol: 'BSE:SENSEX-INDEX', deploymentId: 'd2' }));
    });
    it('more than one page of trades is said', async () => { net.trades = answer([T(1)], { total: 5000 }); show(); expect(await screen.findByText(/Showing the newest 1 of 5,000 matching trades/)).toBeInTheDocument(); });
});

describe('the figures', () => {
    it('a losing "best" is not green, a trade at ₹0 is no win, and profit factor is ∞ only with wins', async () => {
        net.trades = answer([T(1, { net_pnl: -50 }), T(2, { net_pnl: -200 })]); const { unmount } = show(); await ready(); for (const n of ['Best trade', 'Worst trade', 'Best day']) expect(box(n).innerHTML).toContain('--color-danger'); expect(tile('Profit factor')).toContain('0.00'); unmount();
        net.trades = answer([T(1), T(2, { net_pnl: 0 })]); const two = show(); await ready(); expect(tile('Win rate')).toContain('50.0%'); expect(tile('Win rate')).toContain('1W · 0L · 1 at ₹0'); expect(tile('Profit factor')).toContain('∞'); two.unmount();
        net.trades = answer([T(1, { net_pnl: 0 })]); show(); await ready(); expect(tile('Profit factor')).toContain('—'); expect(tile('Profit factor')).toContain('no wins and no losses');
    });
    it('a trade with no time at all is counted and never breaks the page', async () => {
        net.trades = answer([T(1), T(2, { entryTime: null, exitTime: null, timestamp: null, net_pnl: 7 })]); show(); expect(await screen.findByText('2 closed trades · 0 open')).toBeInTheDocument(); expect(tile('Total P&L')).toContain('₹307'); tab('P&L · Hours'); expect(screen.getByText(/1 trade\(s\) entered outside the session window/)).toBeInTheDocument();
        tab('Calendar'); tab('Day by day'); tab('Trades'); expect(screen.getAllByRole('row').length).toBeGreaterThan(2);
    });
    it('the bars of the distribution are two series, so zooming keeps their colours', async () => {
        net.trades = answer([300, 120, -40, -500, 10, 90].map((net_pnl, i) => T(i, { net_pnl }))); show(); await ready(); tab('P&L · Hours'); const chart = JSON.parse(screen.getAllByTestId('chart')[0].textContent);
        expect(chart.series).toEqual(expect.arrayContaining(['win', 'loss'])); expect(chart.data.reduce((a, b) => a + (b.win ?? 0), 0)).toBe(4); expect(chart.data.reduce((a, b) => a + (b.loss ?? 0), 0)).toBe(2); expect(chart.data.every((b) => (b.win == null) !== (b.loss == null))).toBe(true);
        expect(tile('Avg win')).toContain('₹130');
    });
    it('all at ₹0 is one bar and no average', async () => { net.trades = answer([T(1, { net_pnl: 0 })]); show(); await ready(); tab('P&L · Hours'); expect(JSON.parse(screen.getAllByTestId('chart')[0].textContent).data).toMatchObject([{ bin: '₹0', loss: 1 }]); expect(tile('Avg loss')).toContain('—'); });
});

describe('the hours', () => {
    const cell = (title) => screen.queryAllByTitle(new RegExp(`^${title}`));
    it('NSE: five-minute slots; a trade before the bell is named', async () => {
        const sizes = [6000, 2000, 600, 10, -6000, -2000, -600, -10, 0]; net.trades = answer([...sizes.map((net_pnl, i) => T(i, { net_pnl, entryTime: `2026-12-28T0${4 + Math.floor(i / 2)}:${i % 2 ? 30 : 10}:00Z` })), T('early', { entryTime: '2026-12-28T02:00:00Z' })]); show(); await ready(); tab('P&L · Hours');
        expect(cell('Mon 09:40 · 1 trade')[0].title).toContain('₹6,000'); expect(document.body.textContent).toContain('5-minute buckets across the NSE session (09:15 → 15:45 IST)'); expect(screen.getByText(/1 trade\(s\) entered outside/)).toBeInTheDocument(); expect(cell('Sat')).toHaveLength(0);
    });
    it('MCX trades at night are inside its session, not a wrong time', async () => {
        net.trades = answer([T(1, { symbol: 'MCX:CRUDEOIL26DEC5000CE', entryTime: '2026-12-28T16:05:00Z' })]); show('MCX:CRUDEOIL'); await ready(); tab('P&L · Hours'); expect(cell('Mon 21:30 · 1 trade')).toHaveLength(1); expect(document.body.textContent).toContain('15-minute buckets across the MCX session (09:00 →'); expect(screen.queryByText(/outside the session/)).toBe(null);
    });
    it('Delta trades round the clock, also at the weekend; a special Saturday session gets its row', async () => {
        net.trades = answer([T(1, { entryTime: '2026-12-26T20:35:00Z' })]); const { unmount } = show('DELTA:BTCUSD'); await ready(); tab('P&L · Hours'); expect(cell('Sun 02:00 · 1 trade')).toHaveLength(1); unmount();
        net.trades = answer([T(1, { entryTime: '2026-12-26T05:00:00Z' })]); show(); await ready(); tab('P&L · Hours'); expect(cell('Sat 10:30 · 1 trade')).toHaveLength(1); expect(cell('Sun')).toHaveLength(0);
    });
});

describe('the trades', () => {
    it('names the option held: a sold call is a sold call, not the put its signal saw', async () => {
        const sold = { type: 'PE', side: 'CALL', option_type: 'CE', option_side: 'SELL', direction: -1 };
        net.trades = answer([T(1, sold), T(2), T(3, { ...sold, status: 'OPEN', direction: undefined, exitTime: null, net_pnl: null })]); show(); await ready(); tab('Trades'); expect(within(screen.getByRole('table')).getByText('SOLD CE').className).toContain('text-danger'); expect(within(screen.getByRole('table')).getByText('CE').className).toContain('text-success'); expect(screen.getByText(/SOLD CE · qty 75/)).toBeInTheDocument();
    });
    it('sorts, filters and opens a row; old rows are told apart by their exit', async () => {
        net.trades = answer([T(1, { ai_decision: 'CONFIRM', ai_confidence: 81.4, charges: { total: 40 } }), T(2, { net_pnl: -100, reason: null, exitTime: '2026-12-29T05:00:00Z' }), T(3, { status: undefined, net_pnl: 5 }), T(3, { status: undefined }), { _id: 'o', symbol: 'NSE:X', action: 'ENTRY', type: 'CE' }], { pathCoverage: { recorded: 1, archive: 1, none: 1, reasons: { a: 4, b: 3, c: 2, d: 1 }, capped: 2 } });
        show(); expect(await screen.findByText('3 closed trades · 1 open')).toBeInTheDocument(); tab('Trades'); const col = (i) => screen.getAllByRole('row').slice(1).map((r) => r.cells[i].textContent.trim());
        expect(document.body.textContent).toContain('a: 4, b: 3, c: 2, +1 other reason'); expect(document.body.textContent).toContain('2 not attempted'); expect(screen.getByText('CONFIRM 81%')).toBeInTheDocument();
        expect(col(8)[0]).toBe('-₹100'); fireEvent.click(screen.getByRole('button', { name: /^P&L/ })); expect(col(8)).toEqual(['₹300', '₹5', '-₹100']); fireEvent.click(screen.getByRole('button', { name: /^P&L/ })); expect(col(8)).toEqual(['-₹100', '₹5', '₹300']);
        for (const [n, i, first] of [['Chg', 9, '₹40'], ['Entry', 8, null], ['Exit', 8, '-₹100']]) { fireEvent.click(screen.getByRole('button', { name: n })); if (first) expect(col(i)[0]).toBe(first); }
        fireEvent.click(screen.getByRole('button', { name: 'wins' })); expect(col(8)).toHaveLength(2); fireEvent.click(screen.getByRole('button', { name: 'losses' })); expect(col(8)).toEqual(['-₹100']); fireEvent.click(screen.getByRole('button', { name: 'all' }));
        const open = screen.getAllByRole('button', { name: /^Show P&L path/ })[0]; fireEvent.click(open); expect(open).toHaveAttribute('aria-expanded', 'true'); fireEvent.click(open); expect(open).toHaveAttribute('aria-expanded', 'false');
    });
    it('what is held, from any kind of row', () => {
        expect(heldOption({ symbol: 'MCX:CRUDEOIL26DECFUT', type: 'PE', direction: -1 })).toMatchObject({ text: 'SHORT', bullish: false }); expect(heldOption({ symbol: 'MCX:GOLD26DECFUT', type: 'CE', side: 1 })).toMatchObject({ text: 'LONG', bullish: true });
        expect(heldOption({ symbol: 'DELTA:P-BTC-90000-311226', side: -1 })).toMatchObject({ text: 'SOLD PE', bullish: true }); expect(heldOption({ symbol: 'DELTA:BTCUSD', type: 'CE' })).toMatchObject({ text: 'CE', bullish: true }); expect(heldOption({ symbol: 'NSE:NIFTY50-INDEX', option_type: 'PE' })).toMatchObject({ text: 'PE', bullish: false }); expect(heldOption(null).text).toBe('—');
    });
});
