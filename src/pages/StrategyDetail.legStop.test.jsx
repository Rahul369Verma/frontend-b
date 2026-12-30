/**
 * A leg-stop buy's own page (25-Dec-2026, user: "can i see it as a strategy with chart and everything").
 *
 * What must hold: the page says whose signals it takes and what it is doing now, with its controls; PAPER and LIVE trades
 * are never added together, in the tiles or in a chart; what is left out of the numbers is counted; every signal can be
 * read, bought or not, even before anything was bought; an ordinary strategy's page stays what it was.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { evidence, results, RULE, signal, strategy } from '../components/singleleg/legstop/legStop.fixture.js';

const net = vi.hoisted(() => ({ trades: [], deployments: [], detail: null, signals: null, calls: [], active: {} }));
vi.mock('axios', () => {
    const get = vi.fn((url, opts) => {
        const u = String(url).replace(/^.*\/api/, '');
        net.calls.push({ url: u, params: opts?.params || {} });
        if (u === '/trades') return Promise.resolve({ data: { trades: net.trades, total: net.trades.length, pathCoverage: { recorded: 99, archive: 0, none: 0, capped: 0, reasons: {} } } });
        if (u === '/deployments') return Promise.resolve({ data: net.deployments });
        if (u === '/engine/dashboard') return Promise.resolve({ data: { config: { activeParams: net.active } } });
        if (/^\/leg-stop-strategies\/[^/]+\/signals$/.test(u)) return Promise.resolve({ data: net.signals });
        if (/^\/leg-stop-strategies\/[^/]+$/.test(u)) {
            return net.detail ? Promise.resolve({ data: net.detail }) : Promise.reject(Object.assign(new Error('404'), { response: { status: 404, data: { error: 'no such leg-stop buy' } } }));
        }
        return Promise.resolve({ data: {} });
    });
    const post = vi.fn((url, body) => { net.calls.push({ url: String(url).replace(/^.*\/api/, ''), body }); return Promise.resolve({ data: {} }); });
    const del = vi.fn((url) => { net.calls.push({ url: String(url).replace(/^.*\/api/, ''), del: true }); return Promise.resolve({ data: {} }); });
    const none = () => Promise.resolve({ data: {} });
    const api = { get, post, put: vi.fn(none), delete: del, patch: vi.fn(none), defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } } };
    api.create = () => api;
    return { default: api, ...api };
});

import { ConfirmContext } from '../components/confirmContext.js';
import StrategyDetail from './StrategyDetail.jsx';

const LINK = { kind: 'leg-stop', trigger: 'stop', sourceId: 'src-live', sourceName: 'nifty straddle (LIVE)', exit: 'tp15|sl—|eod' };
const DEP = { _id: 'lk1', name: 'nifty → buy at the stop', symbol: 'NSE:NIFTY50-INDEX', strategyName: 'leg_stop_buy_stop', tradeMode: 'PAPER', isActive: true, params: { lots: 1, leg_exit: LINK.exit }, link: LINK };
const ORB = { _id: 'orb', name: 'orb nifty', symbol: 'NSE:NIFTY50-INDEX', strategyName: 'orb_breakout', tradeMode: 'PAPER', isActive: true, params: { resolution: '5' } };
let n = 0;
const trade = (day, net_pnl, over = {}) => ({
    _id: `t${++n}`, status: 'CLOSED', action: 'ENTRY', deploymentId: 'lk1', strategyName: 'leg_stop_buy_stop', symbol: 'NSE:NIFTY26D2925650CE', spotSymbol: 'NSE:NIFTY50-INDEX', type: 'CE', side: 'CALL', direction: 1,
    isPaper: true, mode: 'PAPER', quantity: 65, entryPrice: 100, exitPrice: 110, entryTime: `${day}T05:00:00.000Z`, exitTime: `${day}T05:30:00.000Z`, net_pnl, charges: { total: 60 }, link: LINK, pathSource: 'recorded', path: [{ t: 1, pnl: 0 }], ...over,
});
const detail = (over = {}, strat = {}) => ({ at: '2026-12-24T06:00:00.000Z', rule: RULE, hints: null, studyJob: { running: false }, strategy: strategy('lk1', { name: DEP.name, results: { PAPER: results([['2026-12-21', 400], ['2026-12-22', -150]]), LIVE: null }, evidence: evidence(), ...strat }), ...over });

const Where = () => { const l = useLocation(); return <output data-testid="where">{l.pathname}{l.hash}</output>; };
async function show({ query = 'deploymentId=lk1&strategyName=leg_stop_buy_stop&label=old%20name', answer = true } = {}) {
    const ask = vi.fn(() => Promise.resolve(answer));
    render(
        <MemoryRouter initialEntries={[`/strategy/NSE%3ANIFTY50-INDEX?${query}`]}>
            <ConfirmContext.Provider value={ask}>
                <Where />
                <Routes><Route path="/strategy/:symbol" element={<StrategyDetail />} /><Route path="/" element={<p>the dashboard</p>} /></Routes>
            </ConfirmContext.Provider>
        </MemoryRouter>,
    );
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    return ask;
}
const click = async (el) => { await act(async () => { fireEvent.click(el); await Promise.resolve(); }); };
const tile = (label) => screen.getAllByText(label).map((el) => el.closest('div').parentElement.textContent).join(' ');

beforeEach(() => {
    window.localStorage.clear();
    n = 0;
    Object.assign(net, {
        calls: [], deployments: [DEP, ORB], active: { 'NSE:NIFTY50-INDEX': { strategyName: 'orb_breakout', tradeMode: 'LIVE', isActive: false } },
        trades: [trade('2026-12-21', 400), trade('2026-12-22', -150)],
        detail: detail(), signals: { total: 2, shown: 2, signals: [signal('s2', { status: 'SKIPPED', reason: 'the single-leg engine was stopped', tradeId: null, trade: null }), signal('s1', { trade: { id: 't1', status: 'CLOSED', exitPrice: 144, exitTime: '2026-12-24T06:20:00.000Z', reason: 'Target +15%', net: 1100 } })] },
    });
});

describe('a leg-stop buy on its own page', () => {
    it('says whose signals it takes, what it is doing now, and has its controls', async () => {
        await show();
        const card = await screen.findByTestId('leg-stop-card-lk1');
        expect(screen.getByRole('link', { name: 'nifty straddle (LIVE)' }).getAttribute('href')).toBe('/multi-leg?tab=results&deployment=src-live');
        expect(within(card).getByTestId('leg-stop-state').textContent).toMatch(/watching/i);
        expect(within(card).getByRole('switch', { name: /: LIVE trading/ })).toBeTruthy();
        expect(within(card).getByRole('button', { name: 'Edit' })).toBeTruthy();
        // its results and signals are the page itself: the card does not repeat them, nor link to where you are
        expect(within(card).queryByTestId('result-PAPER')).toBe(null);
        expect(within(card).queryByRole('link', { name: 'Results' })).toBe(null);
        expect(screen.queryByText(/resolution/)).toBe(null);
    });

    it('the header is about this strategy, not the other one configured on the same index', async () => {
        await show();
        await screen.findByTestId('leg-stop-card-lk1');
        expect(screen.queryByText('INACTIVE')).toBe(null);
        expect(screen.queryByText('LIVE', { selector: 'header *' })).toBe(null);
        expect(screen.queryByText('old name')).toBe(null);          // its name now, not the one the link was made with
    });

    it('PAPER and LIVE are never added up: one of the two is shown, everything below follows it, and the switch says how many each has', async () => {
        net.trades = [trade('2026-12-21', 400), trade('2026-12-22', -150), trade('2026-12-23', -1000, { isPaper: false, mode: 'LIVE' })];
        net.detail = detail({}, { results: { PAPER: results([['2026-12-21', 400], ['2026-12-22', -150]]), LIVE: results([['2026-12-23', -1000]], { verdict: 'loses' }) } });
        await show();
        const bar = await screen.findByTestId('leg-stop-book');
        expect(within(bar).getByRole('button', { name: 'PAPER (2)' }).getAttribute('aria-pressed')).toBe('true');
        expect(within(bar).getByText(/simulated at live prices/)).toBeTruthy();
        expect(tile('Total P&L')).toMatch(/₹250/);
        await click(within(bar).getByRole('button', { name: 'LIVE (1)' }));
        expect(tile('Total P&L')).toMatch(/-₹1,000/);
        expect(within(bar).getByText(/real money/)).toBeTruthy();
        expect(bar.textContent).toMatch(/For one lot -₹1,000 a buy, 1 buy/);
        await click(screen.getByRole('tab', { name: 'Trades' }));
        expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);       // the header and the one LIVE trade
        expect(screen.getByText('1 recorded')).toBeTruthy();        // and the paths of that one, not of both modes
    });

    it('a LIVE strategy that has traded real money opens on LIVE', async () => {
        net.trades = [trade('2026-12-21', 400), trade('2026-12-23', 700, { isPaper: false, mode: 'LIVE' })];
        net.detail = detail({}, { mode: 'LIVE' });
        net.deployments = [{ ...DEP, tradeMode: 'LIVE' }];
        await show();
        expect((await screen.findByRole('button', { name: 'LIVE (1)' })).getAttribute('aria-pressed')).toBe('true');
        expect(tile('Total P&L')).toMatch(/₹700/);
    });

    it('an order that never filled and a sale without a P&L are not trades: left out, and counted', async () => {
        net.trades = [trade('2026-12-21', 400), trade('2026-12-22', 0, { entry_failed: true }), trade('2026-12-22', null, { pnl: null })];
        await show();
        const bar = await screen.findByTestId('leg-stop-book');
        expect(bar.textContent).toMatch(/1 buy order never filled: not counted/);
        expect(bar.textContent).toMatch(/1 buy closed without a P&L: not counted/);
        expect(tile('Trades')).toMatch(/1/);
        expect(screen.getByText(/^1 closed trades/)).toBeTruthy();
    });

    it('its signals: bought or why not, and what the buy made; a link opens straight on them', async () => {
        net.detail = detail({}, { signals: { n: 2, bought: 1, skipped: 1, failed: 0, waiting: 0, reasons: [{ text: 'the single-leg engine was stopped', n: 1 }], today: { n: 0 }, last: [] } });
        await show({ query: 'deploymentId=lk1&strategyName=leg_stop_buy_stop&tab=signals' });
        const box = await screen.findByTestId('leg-stop-signals');
        expect(within(box).getByText('2 signals: 1 bought, 1 not bought')).toBeTruthy();
        expect(within(box).getAllByText('the single-leg engine was stopped').length).toBe(2);       // the count of reasons, and the row
        expect(within(box).getByText('+₹1,100')).toBeTruthy();
    });

    it('signals over the first page: how many are not shown, and a way to them; the time window goes to the server', async () => {
        net.signals = { ...net.signals, total: 512, shown: 200 };
        await show({ query: 'deploymentId=lk1&strategyName=leg_stop_buy_stop&tab=signals' });
        await click(await screen.findByRole('button', { name: 'Show up to 1,000' }));
        await click(screen.getByRole('button', { name: 'Last 7 days' }));
        const asked = net.calls.filter((c) => /signals$/.test(c.url)).map((c) => c.params);
        expect(asked[0]).toEqual({ limit: 200 });
        expect(asked).toContainEqual({ limit: 1000 });
        expect(asked.at(-1)).toEqual({ limit: 1000, days: 7 });
        expect(net.calls.filter((c) => c.url === '/leg-stop-strategies/lk1').at(-1).params).toEqual({ days: 7 });
    });

    it('nothing bought yet: no infinite profit factor, and the way to the signals and why none was bought', async () => {
        net.trades = [];
        net.detail = detail({}, { results: { PAPER: null, LIVE: null } });
        await show();
        await screen.findByTestId('leg-stop-card-lk1');
        expect(screen.queryByText('∞')).toBe(null);
        expect(screen.getByText('No PAPER buy closed in the selected window.')).toBeTruthy();
        await click(screen.getByRole('button', { name: /See the signals it got/ }));
        expect(await screen.findByTestId('leg-stop-signals')).toBeTruthy();
    });

    it('it bought something while the page was open: the trades are loaded again, once', async () => {
        await show();
        await screen.findByTestId('leg-stop-card-lk1');
        const count = () => net.calls.filter((c) => c.url === '/trades').length;
        const before = count();
        await click(screen.getByTitle('Refresh'));                  // nothing new: only the refresh itself
        expect(count()).toBe(before + 1);
        net.detail = detail({}, { open: [{ slot: 'lk1#X', symbol: 'NSE:NIFTY26D2925650CE', quantity: 65, mode: 'PAPER', entryPrice: 100, entryTime: '2026-12-24T05:00:00.000Z', mark: 104, unrealized: 260, target: 115, stop: null, endsAt: '2026-12-24T09:40:00.000Z' }] });
        await click(screen.getByTitle('Refresh'));
        await waitFor(() => expect(count()).toBe(before + 3));
        expect(screen.getByTestId('leg-stop-open').textContent).toMatch(/NIFTY 25650 CE/);
    });

    it('deleted: it says so, its trades stay, and there is no control left', async () => {
        net.detail = null;
        net.deployments = [ORB];
        await show();
        expect((await screen.findByRole('note')).textContent).toMatch(/was deleted, so it buys nothing more\. The trades it made are kept/);
        expect(screen.queryByRole('switch')).toBe(null);
        expect(screen.queryByRole('tab', { name: 'Signals' })).toBe(null);
        expect(tile('Total P&L')).toMatch(/₹250/);
    });

    it('deleting it here leads back to the leg-stop buys', async () => {
        const ask = await show();
        await click(await screen.findByRole('button', { name: `Delete ${DEP.name}` }));
        expect(ask.mock.calls[0][0].body).toMatch(/Its past trades stay/);
        expect(net.calls.some((c) => c.del && c.url === '/deployments/lk1')).toBe(true);
        expect((await screen.findByTestId('where')).textContent).toBe('/#leg-stop-buys');
    });
});

describe('an ordinary strategy', () => {
    it('keeps its page: no PAPER/LIVE switch, no Signals tab, nothing asked about leg-stop buys', async () => {
        net.trades = [trade('2026-12-21', 400, { link: undefined, strategyName: 'orb_breakout' }), trade('2026-12-22', -100, { link: undefined, isPaper: false })];
        await show({ query: 'deploymentId=orb&strategyName=orb_breakout&label=orb%20nifty&tab=signals' });
        expect(await screen.findByText(/resolution/)).toBeTruthy();
        expect(screen.queryByTestId('leg-stop-book')).toBe(null);
        expect(screen.queryByRole('tab', { name: 'Signals' })).toBe(null);
        expect(screen.getByRole('tab', { name: 'Equity Curve' }).getAttribute('aria-selected')).toBe('true');
        expect(tile('Total P&L')).toMatch(/₹300/);
        expect(net.calls.some((c) => /leg-stop-strategies/.test(c.url))).toBe(false);
        expect(screen.queryByText('INACTIVE')).toBe(null);          // this deployment is on; the symbol's config is another's
        const options = within(screen.getByTitle("Jump to another deployment's results")).getAllByRole('option').map((o) => o.textContent);
        expect(options).toContain('nifty → buy at the stop · leg-stop buy · PAPER');
        expect(options).toContain('orb nifty · 5m · PAPER');
    });
});
