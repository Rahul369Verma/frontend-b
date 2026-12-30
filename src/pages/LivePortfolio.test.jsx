/** Live Portfolio, single-leg view (31-Dec-2026): cards, details, comparison, sorting, and what it says when something is missing. */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

vi.mock('axios', () => { const api = { isCancel: () => false, defaults: { headers: { common: {} } } }; for (const m of ['get', 'post', 'patch', 'put', 'delete']) api[m] = vi.fn(); return { default: api, ...api }; });
vi.mock('../components/multileg/ResultsAnalytics.jsx', () => ({ default: ({ templates }) => <div data-testid="multi">{templates.map((t) => t.name).join()}</div> }));
import axios from 'axios';
import LivePortfolio from './LivePortfolio.jsx';

const NONE = 'no deployment (symbol-config mode)';
const day = (date, net, equity) => ({ date, net, equity, trades: 2, winRate: 50, drawdown: 0 });
const sum = (o) => ({ trades: 25, netPnl: 900, perTrade: 36, winRate: 60, avgWin: 200, avgLoss: -100, profitFactor: 1.5, maxDrawdown: -300, tradingDays: 2, bestDay: 700, worstDay: -100, bestTrade: 500, worstTrade: -200, net7d: 100, net30d: 900, lastTradeAt: '2026-12-30T06:00:00Z', ...o });
const strat = (key, o, more) => ({ key, summary: sum(o), daily: [day('2026-12-29', 100, 100), day('2026-12-30', 800, 900)], symbols: ['NIFTY50'], exitReasons: [{ key: 'TP', trades: 3, net: 900 }, { key: '(none)', trades: 1, net: -50 }], deployments: [], ...more });
const dep = (key, o, meta) => ({ key, strategy: 'universal', summary: sum(o), daily: [], symbols: ['NIFTY50'], meta: meta && { name: null, strategyName: 'universal', symbol: 'NSE:NIFTY50-INDEX', mode: 'PAPER', active: false, timeframe: 5, ...meta } });
const row = (key, o) => ({ key, trades: 3, net: 900, perTrade: 300, winRate: 67, best: 500, worst: -100, lastTradeAt: '2026-12-29T06:00:00Z', gross: 1200, charges: 300, chargesN: 3, costPct: 25, ...o });
const book = () => ({
    summary: { ...sum(), costs: { n: 25, covered: 25, gross: 1200, charges: 300, costPct: 25 } }, daily: [day('2026-12-29', 100, 100), day('2026-12-30', -50, 50)], capped: null,
    open: { n: 2, mtm: 700, unmarked: 1, rows: [
        { deploymentId: 'd1', strategyName: 'universal', symbol: 'NSE:NIFTY26DEC24000CE', type: 'PE', optType: 'CE', sold: true, entryTime: '2026-12-30T05:00:00Z', entryPrice: 100, ltp: 85, mtm: 700 },
        { deploymentId: null, strategyName: 'ema', symbol: 'NSE:NIFTY26DEC24100PE', type: 'PE', optType: 'PE', sold: false, entryTime: null, entryPrice: null, ltp: null, mtm: null }] },
    excursions: null,
    breakdowns: [
        { label: 'Strategy', rows: [row('universal'), row('ema', { net: -400, costPct: null, chargesN: 2, gross: -100, lastTradeAt: '2026-12-30T06:00:00Z' }), row('', { net: 10, costPct: null, chargesN: 0 })] },
        { label: 'Deployment', rows: [row('d1'), row('gone', { net: -5, costPct: 120 })] },
        { label: 'Weekday', rows: [row('Mon', { costPct: 60 })] }],
    groups: {
        strategy: [strat('universal', {}, { deployments: ['d1', 'd2', 'x'] }), strat('perfect', { profitFactor: null, net30d: null }), strat('fader', { net30d: -50 }), strat('ema', { netPnl: -400, profitFactor: 0.5 }, { exitReasons: [], daily: [] }), strat('flat', { trades: 1, netPnl: 0, profitFactor: null })],
        deployment: [dep('d1', {}, { name: 'Alpha', mode: 'LIVE', active: true }), dep('d2', { netPnl: -20, trades: 1 }, {}), dep(NONE, { trades: 4 })],
    },
});
let net, asks;
beforeEach(() => {
    localStorage.clear(); asks = []; net = { 'analytics/live-portfolio': () => book(), 'multileg/templates': { templates: [{ name: 'Iron condor' }] } };
    axios.get.mockImplementation(async (url, a) => { const path = url.replace(/^.*?\/api\//, ''); asks.push([path, a?.params]); const x = net[path]; return { data: typeof x === 'function' ? await x(a?.params || {}) : x ?? {} }; });
});
const fail = (error) => Object.assign(new Error('Network Error'), error ? { response: { data: { error } } } : {});
const Where = () => <output data-testid="url">{useLocation().search}</output>;
const show = (q = '?view=single') => render(<MemoryRouter initialEntries={[`/live-portfolio${q}`]}><LivePortfolio /><Where /></MemoryRouter>);
const card = async (name) => screen.findByRole('article', { name: `${name} results` });
const portfolio = () => asks.filter(([p]) => p === 'analytics/live-portfolio').map(([, q]) => q);
const names = (table) => within(table).getAllByRole('row').slice(1).map((r) => r.cells[0].textContent.replace(/✕?\s*Bleeding|✕/g, '').trim());

describe('the strategies', () => {
    it('profit factor is ∞ with no loss, a dash with nothing to divide, and never hides a losing one', async () => {
        show(); const perfect = within(await card('perfect'));
        expect(perfect.getByText('∞')).toHaveAttribute('title', 'No losing trades in this window');
        expect(within(await card('flat')).getByTitle('No winning and no losing trades in this window').textContent).toBe('—');
        expect(within(await card('ema')).getByText('Bleeding')).toBeInTheDocument(); expect(within(await card('fader')).getByText('Fading')).toBeInTheDocument();
        expect(perfect.getByTitle('This window is shorter than 30 days').textContent).toContain('—');
        expect(within(await card('universal')).getByText('Running')).toBeInTheDocument();
    });
    it('Details opens its own figures, exits and deployments, and closes again', async () => {
        show(); const c = await card('universal'); const name = within(c).getByRole('button', { name: 'universal' }); fireEvent.click(name); expect(name).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByText('This strategy alone, over the selected window. Same arithmetic as the header, same window.')).toBeInTheDocument();
        const table = screen.getByRole('columnheader', { name: 'State' }).closest('table'); expect(names(table)).toEqual(['Alpha', 'x', 'd2']);
        expect(within(table).getByRole('link', { name: 'Alpha' }).getAttribute('href')).toContain('deploymentId=d1'); expect(within(table).getByText('Active')).toBeInTheDocument();
        fireEvent.click(name); expect(screen.queryByText(/^This strategy alone/)).toBe(null);
    });
    it('Compare takes any of them, all can go, and reset brings the most-traded back', async () => {
        show(); const c = await card('flat'); expect(screen.getByText('4 of 5 shown')).toBeInTheDocument();
        fireEvent.click(within(c).getByRole('button', { name: /ompar/ })); expect(screen.getByText('5 of 5 shown')).toBeInTheDocument();
        for (const n of ['universal', 'perfect', 'fader', 'ema', 'flat']) fireEvent.click(within(await card(n)).getByRole('button', { name: /ompar/ }));
        expect(screen.getByText('Pick at least one strategy with its Compare button.')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'reset' })); expect(screen.getByText('4 of 5 shown')).toBeInTheDocument();
    });
});

describe('one deployment', () => {
    it('the trades without a deployment are one too: their card is marked, and a second click clears it', async () => {
        show(); const press = async () => fireEvent.click(await within(await screen.findByTestId('deployment-cards')).findByRole('button', { name: /No deployment \(symbol-config mode\)/ }));
        await press(); await waitFor(() => expect(screen.getByTestId('url').textContent).toContain('dep=none')); expect(portfolio().at(-1)).toMatchObject({ deploymentId: 'none' });
        const mine = async () => within(await screen.findByTestId('deployment-cards')).getByRole('button', { name: /No deployment \(symbol-config mode\)/ });
        expect(await mine()).toHaveAttribute('aria-pressed', 'true'); await press(); await waitFor(() => expect(screen.getByTestId('url').textContent).not.toContain('dep=')); expect(await mine()).toHaveAttribute('aria-pressed', 'false');
    });
    it('from a link: every card is read as well, and when they cannot be, that is said', async () => {
        const { unmount } = show('?view=single&dep=d1'); await screen.findByTestId('deployment-cards'); await waitFor(() => expect(portfolio()).toHaveLength(2)); expect(portfolio().map((q) => q.deploymentId)).toEqual(['d1', undefined]); unmount();
        net['analytics/live-portfolio'] = (q) => { if (!q.deploymentId) throw fail('database is slow'); const b = book(); b.groups.deployment = b.groups.deployment.slice(0, 1); return b; };
        show('?view=single&dep=d1'); expect((await screen.findByText(/The other deployments could not be read/)).textContent).toContain('database is slow');
    });
    it('the filter box does the same, and names one with no trades in this window', async () => {
        show('?view=single&dep=zz'); const box = await screen.findByRole('combobox', { name: 'Show one deployment' }); expect(box.value).toBe('zz');
        await screen.findByTestId('deployment-cards'); fireEvent.change(box, { target: { value: 'd2' } }); await waitFor(() => expect(portfolio().at(-1).deploymentId).toBe('d2')); fireEvent.change(box, { target: { value: 'all' } }); expect(screen.queryByText('Showing only')).toBe(null);
    });
});

describe('the breakdowns', () => {
    it('sorts by any column; a row with no value goes last either way', async () => {
        show(); await card('universal'); const table = () => screen.getByRole('button', { name: 'Sort by Costs ÷ gross' }).closest('table'), by = (n) => fireEvent.click(screen.getByRole('button', { name: `Sort by ${n}` }));
        expect(names(table())).toEqual(['universal', '—', 'ema']); by('Net'); expect(names(table())).toEqual(['ema', '—', 'universal']); by('Costs ÷ gross'); expect(names(table())[0]).toBe('universal'); by('Costs ÷ gross'); expect(names(table())[0]).toBe('universal');
        by('Key'); expect(names(table())).toEqual(['—', 'ema', 'universal']); by('Last trade'); expect(names(table())[0]).toBe('ema');
        expect(screen.getByTitle(/^Losing before costs on the 2 trades/)).toBeInTheDocument(); expect(screen.getByTitle('No trade in this row recorded its charges')).toBeInTheDocument();
    });
    it('deployments are named and linked; other groups have neither', async () => {
        show(); await card('universal'); fireEvent.click(screen.getByRole('tab', { name: 'Deployment' })); const table = screen.getByRole('button', { name: 'Sort by Net' }).closest('table');
        expect(within(table).getByRole('link', { name: 'Alpha' })).toBeInTheDocument(); expect(within(table).getByText('gone')).toBeInTheDocument(); expect(within(table).getByText('120%').className).toContain('text-danger');
        fireEvent.click(screen.getByRole('tab', { name: 'Weekday' })); expect(within(screen.getByRole('button', { name: 'Sort by Net' }).closest('table')).getByText('60%').className).toContain('text-warning'); expect(screen.queryByText(/has lost money over this window/)).toBe(null);
    });
});

describe('what is open, and what it cost', () => {
    it('names the option held and says it was sold; one without a quote is not in the total', async () => {
        show(); fireEvent.click(await screen.findByRole('button', { name: 'Show list' })); expect(screen.getByText('NIFTY26DEC24000CE · SOLD CE')).toBeInTheDocument(); expect(screen.getByText('NIFTY26DEC24100PE · PE')).toBeInTheDocument();
        expect(screen.getByText('1 without a quote (not in the total)')).toBeInTheDocument(); expect(screen.getByText('no quote')).toBeInTheDocument();
    });
    it('costs: eaten whole, losing before them, or never recorded', async () => {
        const b = book(); b.open = { n: 0, rows: [] }; b.summary.costs = { n: 25, covered: 10, gross: 100, charges: 150, costPct: 150 }; net['analytics/live-portfolio'] = b; const { unmount } = show();
        expect(await screen.findByText(/Costs ate the whole edge/)).toBeInTheDocument(); expect(screen.getByText(/^Nothing open/)).toBeInTheDocument(); unmount();
        b.summary.costs = { n: 25, covered: 25, gross: -100, charges: 150, costPct: null }; const two = show(); expect(await screen.findByText(/^Losing before costs: gross/)).toBeInTheDocument(); two.unmount();
        b.summary.costs = { n: 25, covered: 0 }; show(); expect(await screen.findByText(/No trade in this window recorded its charges/)).toBeInTheDocument();
    });
});

describe('the page', () => {
    it('a window, a refresh and the cap are asked for and said', async () => {
        net['analytics/live-portfolio'] = { ...book(), capped: 20000 }; show(); expect(await screen.findByText(/only the newest 20,000 are read/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'All' })); await waitFor(() => expect(portfolio().at(-1)).toEqual({})); fireEvent.click(screen.getByRole('button', { name: '7d' })); await waitFor(() => expect(portfolio().at(-1)).toEqual({ days: 7 }));
        const n = portfolio().length; fireEvent.click(screen.getAllByRole('button', { name: 'Refresh' })[0]); await waitFor(() => expect(portfolio()).toHaveLength(n + 1));
    });
    it('a failure is shown in the server’s words and Refresh asks again', async () => {
        net['analytics/live-portfolio'] = () => { throw fail('db down'); }; show(); expect(await screen.findByText('db down')).toBeInTheDocument();
        net['analytics/live-portfolio'] = () => { throw fail(); }; fireEvent.click(screen.getByRole('button', { name: 'Refresh' })); expect(await screen.findByText('Network Error')).toBeInTheDocument();
        net['analytics/live-portfolio'] = book(); fireEvent.click(screen.getByRole('button', { name: 'Refresh' })); expect(await card('universal')).toBeInTheDocument();
    });
    it('no trades, no answer, and an older server each say so', async () => {
        net['analytics/live-portfolio'] = { summary: { trades: 0 } }; const { unmount } = show(); fireEvent.click(await screen.findByRole('button', { name: 'Show all history' })); await waitFor(() => expect(portfolio().at(-1)).toEqual({})); expect(await screen.findByText('No closed trades.')).toBeInTheDocument(); unmount();
        net['analytics/live-portfolio'] = {}; const two = show(); expect(await screen.findByText('No portfolio analytics available.')).toBeInTheDocument(); two.unmount();
        const old = book(); delete old.groups; old.breakdowns = []; net['analytics/live-portfolio'] = old; show(); expect(await screen.findByText(/Per-strategy series are not in this response/)).toBeInTheDocument(); expect(screen.getByText('Nothing to break down in this window.')).toBeInTheDocument(); expect(screen.getByText('No deployment closed a trade in this window.')).toBeInTheDocument();
    });
    it('the other book is remembered and in the link; its names are read once', async () => {
        show(''); await card('universal'); fireEvent.click(screen.getByRole('button', { name: 'Multi-leg' })); await waitFor(() => expect(screen.getByTestId('multi').textContent).toBe('Iron condor')); expect(screen.getByTestId('url').textContent).toBe('?view=multi'); expect(localStorage.getItem('lp.view')).toBe('multi');
        fireEvent.click(screen.getByRole('button', { name: 'Single-leg' })); fireEvent.click(screen.getByRole('button', { name: 'Multi-leg' })); expect(asks.filter(([p]) => p === 'multileg/templates')).toHaveLength(1);
    });
});
