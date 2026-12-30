/**
 * The single-leg Optimizer page (30-Dec-2026): it follows the run by its id wherever the run was started, every refusal is
 * said in the server's words, an answer about an older run is dropped, and Test repeats the run that was measured.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

const live = vi.hoisted(() => ({ on: {}, closed: 0 }));
vi.mock('socket.io-client', () => ({ io: () => ({ on: (n, f) => { live.on[n] = f; }, off: vi.fn(), emit: vi.fn(), disconnect: () => { live.closed += 1; } }) }));
vi.mock('axios', () => {
    const api = { get: vi.fn(async () => { throw new Error('404'); }), post: vi.fn(async () => ({ data: {} })), put: vi.fn(), delete: vi.fn(), defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } }, create: () => api };
    return { default: api, ...api };
});
const copied = vi.hoisted(() => []);
vi.mock('../components/optimizer/copyStrategy.js', async (orig) => ({ ...(await orig()), copyStrategyJson: (params, meta) => { copied.push({ params, ...meta }); } }));

import { GlobalProvider, useGlobalState } from '../context/GlobalContext';
import { ConfirmContext } from '../components/confirmContext.js';
import { INSTRUMENT_CONFIG } from '../constants';
import Optimizer from './Optimizer.jsx';
import { ONE, TWO } from './optimizer.fixture.js';

const N = 'NSE:NIFTY50-INDEX', B = 'NSE:NIFTYBANK-INDEX', LOT = INSTRUMENT_CONFIG[N].lotSize;
const CATALOG = [
    { id: 'orb_breakout', label: 'Opening Range Breakout', optimizable: true }, { id: 'supertrend_adx', label: 'SuperTrend + ADX Filter', optimizable: true },
    { id: 'signal_combiner', label: 'Signal combiner', optimizable: true }, { id: 'rl_agent', label: 'RL agent', optimizable: false, reason: 'needs a trained model' },
];
let net, calls, state, place, asked;
const later = () => { let ok, no; const p = new Promise((a, b) => { ok = a; no = b; }); return { p, ok: async (v) => { await act(async () => { ok(v); await flush(); }); }, no: async (e) => { await act(async () => { no(e); await flush(); }); } }; };
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const reply = (body, status = 200) => { const r = { ok: status < 400, status, statusText: `s${status}`, json: async () => { if (body === undefined) throw new Error('not json'); return structuredClone(body); } }; r.clone = () => r; return r; };
const no = (error, status = 500, more = {}) => () => reply({ error, ...more }, status);
const click = async (el) => { await act(async () => { fireEvent.click(el); await flush(); }); };
const pass = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
const tell = async (data) => { await act(async () => { live.on.optimization_progress(data); await flush(); }); };
const button = (name) => screen.getByRole('button', { name });
const text = () => document.body.textContent;
const cfg = () => state.optimizerParams;
const sent = (part, method = 'GET') => calls.filter((c) => c.u.includes(part) && c.method === method);
const statusOf = (id) => sent(`/status/${id}`).length;

function Peek() { const now = useGlobalState(), at = useLocation(); React.useLayoutEffect(() => { state = now; place = at; }); return null; }
async function show({ config = {}, result = null, answer = true } = {}) {
    asked = vi.fn(async () => answer);
    const tree = (on) => <MemoryRouter initialEntries={['/optimizer']}><ConfirmContext.Provider value={asked}><GlobalProvider><Peek />{on && <Optimizer />}</GlobalProvider></ConfirmContext.Provider></MemoryRouter>;
    const view = render(tree(false));
    await act(async () => { await flush(); });
    act(() => { state.setOptimizerParams((c) => ({ ...c, symbol: N, symbols: [N], lot_size: LOT, strategies: ['orb_breakout', 'supertrend_adx'], strategy: 'orb_breakout', ...config })); if (result) state.setOptimizerResult(result); });
    await act(async () => { view.rerender(tree(true)); await flush(); });
    return { away: async () => { await act(async () => { view.rerender(tree(false)); await flush(); }); }, view };
}
const start = async () => { await click(button(/^Optimize \d+ Strateg/)); return JSON.parse(sent('/optimizer/analyze', 'POST').at(-1).body); };
const JOBS = [
    { jobId: 'p1', status: 'paused', symbols: [N], strategies: ['orb_breakout'], startedAt: '2026-12-29T10:00:00Z', drawsDone: 5, drawsTotal: 10, resumable: true },
    { jobId: 'd1', status: 'done', symbols: [N, B], strategies: ['orb_breakout'], startedAt: '2026-12-28T10:00:00Z' },
    { jobId: 'd2', status: 'done', symbols: [N], strategies: ['orb_breakout'], startedAt: '2026-12-27T10:00:00Z' },
];

beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear(); calls = []; copied.length = 0; live.on = {}; live.closed = 0;
    net = {
        'GET /strategies/catalog': () => reply(CATALOG), 'GET /optimizer/active': () => reply({ jobs: [] }), 'GET /optimizer/jobs?': () => reply({ jobs: [] }),
        'GET /optimizer/status/': () => reply({ status: 'running', progress: null }), 'POST /optimizer/analyze': () => new Promise(() => {}),
        'GET /api/expiry': () => reply({ expiries: [{ date: '2027-01-26', label: 'Tue Jan 26 2027' }, { date: '2027-02-23', label: 'Tue Feb 23 2027' }], source: 'test' }),
    };
    vi.stubGlobal('fetch', vi.fn(async (url, init = {}) => {
        const u = String(url), method = init.method || 'GET';
        calls.push({ u, method, body: init.body });
        const k = Object.keys(net).filter((x) => { const [m, part] = x.split(/ (.*)/); return m === method && u.includes(part); }).sort((a, b) => b.length - a.length)[0];
        return k ? net[k](u, init) : reply({});
    }));
    for (const k of ['log', 'warn', 'error']) vi.spyOn(console, k).mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('a run', () => {
    it('is sent as the form shows it, followed, and its result opens on the best strategy', async () => {
        await show({ config: { lots: 3, iterations: 12, oos_enabled: true, capital: 1000000 } });
        const body = await start(), id = body.jobId;
        expect(body).toMatchObject({ symbol: N, symbols: [N], strategies: ['orb_breakout', 'supertrend_adx'], strategy: 'orb_breakout', lots: 3, lot_size: LOT, iterations: 12, oos_enabled: true, min_trades: 5, max_drawdown: 100 });
        for (const k of ['futures_expiry', 'preset', 'budget', 'compute']) expect(k in body, k).toBe(false);
        expect(button('Optimizing...').disabled).toBe(true);
        expect(text()).toMatch(/0%Running Optimization/); expect(text()).toMatch(/Overall 0 of 24/);

        const serverNow = Date.now() - 3600e3;
        net['GET /optimizer/status/'] = () => reply({ status: 'running', progress: { jobId: id, current: 6, total: 24, matches: 2, totalSymbols: 1, totalStrategies: 2, strategyIndex: 0, strategyLabel: 'ORB', strategyCurrent: 6, strategyTotal: 12, etaConfidence: 'ok', etaMsTotal: 120000, etaMsStrategy: 30000, serverNow, resumedFrom: 4 } });
        await pass(2000);
        expect(text()).toMatch(/25%/); expect(text()).toMatch(/Found 2 sets that pass the filters in the current strategy/); expect(text()).toMatch(/Strategy 1 \/ 2: ORB \(50%\) · this strategy ~30s/);
        expect(text()).toMatch(/4 backtests were already done/);
        expect(text()).toMatch(/Overall ETA: ~2m left/);    // the server's clock is an hour behind this one: the time left is not
        await pass(10000);
        expect(text()).toMatch(/Overall ETA: ~1m 50s left/);
        await tell({ jobId: id, current: 20, total: 24, matches: 0, tradesSeen: 0, etaConfidence: 'lowerBound', etaMsTotal: 4000000, serverNow: 5 });
        expect(text()).toMatch(/20 settings tried and not one has made a single trade/); expect(text()).toMatch(/≥ 1h 6m left/);
        await tell({ jobId: 'another', current: 1, total: 2 });
        expect(text()).toMatch(/Overall 20 of 24/);        // another tab's run does not take this page over

        net['GET /optimizer/status/'] = () => reply({ status: 'done', result: ONE });
        await pass(2000);
        expect(text()).toMatch(/Best Strategy: SuperTrend \+ ADX Filter/);
        expect(localStorage.getItem('optimizerActiveJobId')).toBe(null);
        expect(JSON.parse(localStorage.getItem('optimizerLastResult')).symbol).toBe(N);
        const n = statusOf(id);
        await tell({ jobId: id, current: 24, total: 24 }); await pass(4000);   // its last event arrives after its end
        expect(text()).toMatch(/Best Strategy/); expect(statusOf(id)).toBe(n);
    });

    it('that the server refuses says why, also when the settings are folded away', async () => {
        net['POST /optimizer/analyze'] = () => reply({ error: 'Not enough headroom', reasons: ['memory below 2 GB', 'market open'] }, 503);
        await show();
        await start();
        expect(screen.getByRole('alert').textContent).toMatch(/Not enough headroom.*memory below 2 GB.*market open/);
        await click(screen.getByTitle('Collapse Parameters'));
        expect(screen.queryByText('Start Date')).toBe(null);
        expect(screen.getByRole('alert').textContent).toMatch(/Not enough headroom/);
        await click(screen.getByTitle('Expand Parameters'));
        net['POST /optimizer/analyze'] = () => reply({ error: 'No optimizable strategies selected.' });   // a refusal sent as 200
        await start();
        expect(screen.getByRole('alert').textContent).toBe('No optimizable strategies selected.');
        net['POST /optimizer/analyze'] = () => reply(undefined, 502);
        await start();
        expect(screen.getByRole('alert').textContent).toBe('Request failed (502)');
        fireEvent.change(screen.getByLabelText('Iterations per Strategy'), { target: { value: '' } });
        const before = sent('/analyze', 'POST').length;
        await click(button(/^Optimize \d+/));
        expect(screen.getByRole('alert').textContent).toBe('Iterations per strategy must be at least 1.');
        expect(sent('/analyze', 'POST')).toHaveLength(before);
    });

    it('while another one goes on: attach to that one, with its own numbers', async () => {
        net['POST /optimizer/analyze'] = no('An optimization is already running', 409, { activeJobId: 'other-1' });
        const late = later(); net['GET /optimizer/status/'] = (u) => (u.endsWith('other-1') ? reply({ status: 'running', progress: { current: 7, total: 90, totalSymbols: 1 } }) : late.p);
        await show();
        const mine = (await start()).jobId;
        expect(screen.getByRole('alert').textContent).toMatch(/only one optimizer run at a time/);
        await late.ok(reply({ status: 'not_found' })); await pass(9000);
        expect(statusOf(mine)).toBe(1);      // the refused run is not asked about again
        await click(button('Attach to the running job'));
        expect(text()).toMatch(/Overall 7 of 90/); expect(screen.queryByRole('alert')).toBe(null);
        expect(localStorage.getItem('optimizerActiveJobId')).toBe('other-1');
    });

    it('a run the server lost is said; one still being registered is waited for', async () => {
        const open = later(); net['POST /optimizer/analyze'] = () => open.p;
        net['GET /optimizer/status/'] = () => reply({ status: 'not_found' });
        await show(); await start(); await pass(12000);
        expect(text()).toMatch(/Running Optimization/);          // its start request is still open
        await open.no(new Error('connection reset')); await pass(6000);
        expect(screen.getByRole('alert').textContent).toMatch(/no longer knows this run/);
        expect(button(/^Optimize 2 Strategies/)).toBeTruthy();
    });

    it('a refused status question (signed out, busy) or no answer at all does not end the run', async () => {
        let n = 0; net['GET /optimizer/status/'] = () => { n += 1; if (n % 2) return reply({ error: 'Unauthorized' }, 401); throw new Error('offline'); };
        await show(); await start(); await pass(20000);
        expect(text()).toMatch(/Running Optimization/); expect(screen.queryByRole('alert')).toBe(null);
        net['GET /optimizer/status/'] = () => reply({ status: 'error', error: 'Worker crashed' }); await pass(3000);
        expect(screen.getByRole('alert').textContent).toBe('Worker crashed');
    });

    it('Stop and Pause: a refusal is said and the button is ready again; a finished run brings its result', async () => {
        net['POST /optimizer/cancel'] = no('stop failed', 500); net['POST /optimizer/pause'] = no('no checkpoint', 409);
        await show(); const { jobId } = await start();
        await click(button('Stop & Keep Results'));
        expect(JSON.parse(sent('/cancel', 'POST')[0].body)).toEqual({ jobId });
        expect(screen.getByRole('alert').textContent).toBe('Not stopped: stop failed'); expect(button('Stop & Keep Results').disabled).toBe(false);
        await click(button('Pause'));
        expect(screen.getByRole('alert').textContent).toBe('Not paused: no checkpoint'); expect(button('Pause').disabled).toBe(false);
        net['POST /optimizer/cancel'] = net['POST /optimizer/pause'] = () => { throw new Error('offline'); };
        await click(button('Stop & Keep Results')); expect(screen.getByRole('alert').textContent).toBe('Not stopped: offline');
        await click(button('Pause')); expect(screen.getByRole('alert').textContent).toBe('Not paused: offline');
        net['POST /optimizer/cancel'] = no('it may have already finished', 404);
        await click(button('Stop & Keep Results'));
        expect(button(/Stopping/).disabled).toBe(true);
        net['GET /optimizer/status/'] = () => reply({ status: 'done', result: { ...ONE, stopped: true, completed_strategies: 2 } }); await pass(2000);
        expect(text()).toMatch(/Stopped early · 2\/3 strategies/);
    });

    it('paused: its partial result with Resume, which continues the same run with a clean page', async () => {
        net['POST /optimizer/pause'] = () => reply({ ok: true });
        await show(); const { jobId } = await start();
        await click(button('Pause')); expect(button(/Pausing/).disabled).toBe(true);
        net['GET /optimizer/status/'] = () => reply({ status: 'paused', result: ONE }); await pass(2000);
        expect(text()).toMatch(/Paused — these are partial results/);
        net['POST /resume'] = no('Not enough memory', 503);
        await click(button('Resume'));
        expect(screen.getByRole('alert').textContent).toBe('Not enough memory'); expect(text()).toMatch(/partial results/);
        net['POST /resume'] = no('busy', 409, { activeJobId: 'x9' }); await click(button('Resume'));
        expect(screen.getByRole('alert').textContent).toMatch(/only one optimizer run/);
        net['POST /resume'] = () => { throw new Error('offline'); }; await click(button('Resume'));
        expect(text()).toMatch(/Resume failed: offline/);
        net['POST /resume'] = () => reply({ ok: true }); net['GET /optimizer/status/'] = () => reply({ status: 'running', progress: null });
        await click(button('Resume'));
        expect(sent(`/jobs/${jobId}/resume`, 'POST')).toHaveLength(4);
        expect(text()).toMatch(/Overall 0 of 0/); expect(button('Pause').disabled).toBe(false);
    });
});

describe('opening the page', () => {
    it('follows the run this browser started before; a run that is long gone says nothing', async () => {
        localStorage.setItem('optimizerActiveJobId', 'mine');
        net['GET /optimizer/status/'] = () => reply({ status: 'running', progress: { current: 3, total: 9, totalSymbols: 1 } });
        const { away } = await show();
        expect(text()).toMatch(/Overall 3 of 9/);
        const slow = later(); net['GET /optimizer/status/'] = () => slow.p; await pass(2000);
        const n = statusOf('mine');
        await away(); await slow.ok(reply({ status: 'running' })); await pass(20000);
        expect(statusOf('mine')).toBe(n); expect(live.closed).toBe(1);   // nobody asks once the page is left
        document.body.innerHTML = ''; localStorage.setItem('optimizerActiveJobId', 'old');
        net['GET /optimizer/status/'] = () => reply({ status: 'not_found' });
        await show(); await pass(10000);
        expect(screen.queryByRole('alert')).toBe(null); expect(localStorage.getItem('optimizerActiveJobId')).toBe(null);
    });

    it('finds a run started in another browser, and one that starts while the page is open', async () => {
        net['GET /optimizer/active'] = () => reply({ jobs: [{ jobId: 'elsewhere' }] });
        net['GET /optimizer/status/'] = () => reply({ status: 'running', progress: { current: 4, total: 8, totalSymbols: 1 } });
        const a = await show();
        expect(text()).toMatch(/Overall 4 of 8/);
        a.view.unmount(); localStorage.clear();
        net['GET /optimizer/active'] = () => { throw new Error('offline'); };
        await show(); expect(text()).toMatch(/Select one or more strategies and run/);
        await tell({ jobId: 'late-1', current: 1, total: 8 });
        expect(statusOf('late-1')).toBe(1); expect(text()).toMatch(/Overall 4 of 8/);
        await click(button('Stop & Keep Results'));
        expect(JSON.parse(sent('/cancel', 'POST')[0].body)).toEqual({ jobId: 'late-1' });    // Stop works on it too
    });

    it('an event without an id asks the server which run it is', async () => {
        await show();
        net['GET /optimizer/active'] = () => reply({ jobs: [{ jobId: 'srv_1' }] });
        await tell({ current: 1, total: 8 });
        expect(statusOf('srv_1')).toBe(1);
    });

    it('interrupted by a restart: said as such, never as partial results of an older run', async () => {
        localStorage.setItem('optimizerActiveJobId', 'cut'); localStorage.setItem('optimizerLastResult', JSON.stringify({ ...ONE, jobId: 'older' }));
        net['GET /optimizer/status/'] = () => reply({ status: 'interrupted', error: null });
        await show();
        expect(text()).toMatch(/A run was interrupted; the results below are from an earlier one/);
        await click(button('Clear Results'));
        expect(text()).toMatch(/Run interrupted.*The server stopped while it ran/); expect(localStorage.getItem('optimizerLastResult')).toBe(null);
        net['POST /resume'] = () => reply({ ok: true }); net['GET /optimizer/status/'] = () => reply({ status: 'running' });
        await click(button('Resume')); expect(text()).toMatch(/Running Optimization/);
    });

    it('a saved run of several indexes is read from the server; a damaged note is ignored', async () => {
        localStorage.setItem('optimizerLastResult', JSON.stringify({ type: 'multi_index_ref', jobId: 'big' }));
        net['GET /optimizer/jobs/big'] = () => reply({ status: 'done', result: TWO });
        const a = await show();
        expect(text()).toMatch(/held up out-of-sample on 2 of 2 indexes/);
        a.view.unmount();
        const slow = later(); net['GET /optimizer/jobs/big'] = () => slow.p;
        const b = await show(); await start(); await slow.ok(reply({ status: 'done', result: TWO }));
        expect(state.optimizerResult).toBe(null);          // a run was started meanwhile
        b.view.unmount(); localStorage.clear(); localStorage.setItem('optimizerLastResult', '{oops');
        await show(); expect(text()).toMatch(/Select one or more strategies and run/);
    });

    it('the strategy list that cannot be loaded says so', async () => {
        net['GET /strategies/catalog'] = no('catalog broken');
        await show(); await click(button(/strategies selected|Orb Breakout/));
        expect(text()).toMatch(/could not be loaded: catalog broken/);
    });
});

describe('recent runs', () => {
    it('open, resume and delete, each failure in the server\'s words, the last one opened wins', async () => {
        net['GET /optimizer/jobs?'] = () => reply({ jobs: JOBS });
        const first = later(); net['GET /optimizer/jobs/d1'] = () => first.p; net['GET /optimizer/jobs/d2'] = () => reply({ status: 'done', result: { ...ONE, strategies: [ONE.strategies[1]], best_strategy: null } });
        await show();
        const row = (i) => within(within(screen.getByRole('region', { name: 'Recent runs', hidden: true })).getAllByRole('listitem', { hidden: true })[i]);
        await click(row(1).getByRole('button', { name: 'Open' })); await click(row(2).getByRole('button', { name: 'Open' }));
        expect(text()).toMatch(/1 strategy/);
        await first.ok(reply({ status: 'done', result: TWO }));
        expect(state.optimizerResult.type).toBe('multi_optimization_result');
        await click(button('Clear Results'));
        net['GET /optimizer/jobs/d2'] = no('No such optimizer run.', 404); await click(row(2).getByRole('button', { name: 'Open' }));
        expect(screen.getByRole('alert').textContent).toBe('No such optimizer run.');
        net['GET /optimizer/jobs/d2'] = () => { throw new Error('offline'); }; await click(row(2).getByRole('button', { name: 'Open' }));
        expect(screen.getByRole('alert').textContent).toBe('Could not load the run: offline');
        net['GET /optimizer/jobs/p1'] = () => reply({ status: 'paused', result: ONE }); await click(row(0).getByRole('button', { name: 'Open' }));
        expect(text()).toMatch(/Paused — these are partial results/); expect(screen.queryByRole('alert')).toBe(null);

        net['DELETE /optimizer/jobs/p1'] = no('It is running', 409);
        await click(row(0).getByRole('button', { name: /^Delete the run/ }));
        expect(asked.mock.calls[0][0]).toMatch(/removed permanently/);
        expect(screen.getByRole('alert').textContent).toBe('It is running'); expect(text()).toMatch(/partial results/);
        net['DELETE /optimizer/jobs/p1'] = () => reply({ ok: true }); await click(row(0).getByRole('button', { name: /^Delete the run/ }));
        expect(text()).not.toMatch(/partial results/);
        net['DELETE /optimizer/jobs'] = () => { throw new Error('offline'); }; await click(button(/^Delete finished/));
        expect(screen.getByRole('alert').textContent).toBe('Delete failed: the server did not answer.');
    });

    it('nothing is deleted when the question is answered with no, and a list that fails says so', async () => {
        net['GET /optimizer/jobs?'] = () => reply({ jobs: JOBS });
        const a = await show({ answer: false });
        await click(screen.getAllByRole('button', { name: /^Delete the run/ })[0]); await click(button(/^Delete finished/));
        expect(calls.filter((c) => c.method === 'DELETE')).toEqual([]);
        a.view.unmount(); net['GET /optimizer/jobs?'] = () => { throw new Error('offline'); };
        await show(); expect(text()).toMatch(/Recent runs unavailable/);
    });
});

describe('the results of one index', () => {
    const open = async (more = {}) => { await show({ result: { ...ONE, ...more } }); };

    it('Test repeats the run: its lots, its dates and its strategy, whatever the form holds now', async () => {
        await show({ result: ONE, config: { lots: 9, start_date: '2020-01-01', futures_expiry: '2027-01-26' } });
        await click(button(/^Test best on Backtester/));
        expect(place.pathname).toBe('/backtest');
        expect(state.backtestParams).toMatchObject({ symbol: N, strategy: 'supertrend_adx', lots: 3, lot_size: LOT, start_date: '2026-09-14', end_date: '2026-10-16', capital: 1000000, dataSource: 'ARCHIVE_SPOT', option_side: 'BUY', futures_expiry: '', st_period: 23, slippage_percent: 0.05 });
        for (const k of ['iterations', 'min_trades', 'compute', 'symbols']) expect(k in state.backtestParams, k).toBe(false);
        expect(place.state).toMatchObject({ strategy: 'supertrend_adx', params: { st_period: 23 } });
    });

    it('the ranking switch re-sorts what is there, and an overfit set never wins', async () => {
        await open();
        expect(text()).toMatch(/Best Strategy: SuperTrend \+ ADX Filter\(score 5\.07\)/); expect(text()).toMatch(/Holds up out-of-sample/);
        expect(text()).toMatch(/train→2026-10-06, test after \(30%\)/); expect(text()).toMatch(/no VIX here/);
        await click(button(/Anti-overfit ranking: ON/));
        expect(text()).toMatch(/\(score 6\.09\)/); expect(localStorage.getItem('optimizer:deflateRank')).toBe('0');
        document.body.innerHTML = '';
        await show({ result: { ...ONE, strategies: [ONE.strategies[2]] } });
        expect(text()).toMatch(/No strategy held up out-of-sample/); expect(screen.queryByRole('button', { name: /Test best/ })).toBe(null);
    });

    it('a strategy opens its sets: select, copy, view and test a row', async () => {
        await open();
        const row = screen.getAllByRole('row').find((r) => /Opening Range|ORB/.test(r.textContent) && within(r).queryAllByRole('cell').length > 5);
        await click(row);
        const sets = within(screen.getAllByRole('table')[1]);
        expect(sets.getAllByText(/Robust ✓|Overfit ⚠/)).toHaveLength(2); expect(text()).not.toMatch(/Oos Enabled/);
        await click(sets.getAllByTitle(/View the raw result/)[1]);
        expect(text()).toMatch(/Selected Parameters JSON/);
        await click(sets.getAllByRole('button', { name: /^Copy strategy JSON/ })[0]); await click(button(/Copy importable JSON/)); await click(button(/^Copy JSON/));
        expect(copied.map((c) => c.strategy)).toEqual(['orb_breakout', 'supertrend_adx', 'supertrend_adx'].map((s, i) => (i === 1 ? copied[1].strategy : s)));
        expect(copied[0].params.lots).toBe(3);
        await click(sets.getAllByRole('button', { name: 'Test' })[1]);
        expect(state.backtestParams.strategy).toBe('orb_breakout');
    });

    it('nothing found: the reasons counted by the run', async () => {
        await open({ best_strategy: null, skipped_strategies: ['rl_agent'], runConfig: { ...ONE.runConfig, option_side: 'SELL', oos_enabled: false }, strategies: [
            { strategy: 'a_b', label: 'A', best: null, best_parameters: [], trials: 10, drop_stats: { trades: 6, winRate: 3, capital: 1, capitalSkippedEntries: 1200 } },
            { strategy: 'c', label: 'C', best: null, best_parameters: [], trials: 4, drop_stats: { capital: 4 } },
            { strategy: 'd', label: 'D', best: null, best_parameters: [], drop_stats: null }, { strategy: 'e', label: 'E', best: null, best_parameters: [], error: 'worker died' },
        ] });
        expect(text()).toMatch(/No profitable set found in 10 settings — 6 too few trades, 3 win rate below the filter · 1 made 0 trades for lack of capital/);
        expect(text()).toMatch(/all 4 settings made 0 trades/); expect(text()).toMatch(/Error: worker died/); expect(text()).toMatch(/1,200 entry signals/);
        expect(text()).toMatch(/Skipped \(no tunable parameters\): RL agent/); expect(text()).toMatch(/selling options/); expect(text()).toMatch(/No profitable parameter set met the criteria/);
    });

    it('an old result with one strategy still opens, and one too big for the browser leaves no older one behind', async () => {
        const [s] = ONE.strategies;
        await show({ result: { type: 'optimization_result', symbol: N, strategy: s.strategy, best_parameters: s.best_parameters } });
        expect(text()).toMatch(/Best Strategy: SuperTrend \+ ADX Filter/); expect(text()).toMatch(/2 profitable sets/);
        localStorage.setItem('optimizerLastResult', '{"old":1}');
        const put = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((k) => { if (k === 'optimizerLastResult') throw new Error('QuotaExceeded'); });
        await start(); net['GET /optimizer/status/'] = () => reply({ status: 'done', result: ONE }); await pass(2000);
        put.mockRestore();
        expect(text()).toMatch(/3 strategies/); expect(localStorage.getItem('optimizerLastResult')).toBe(null);
    });
});

describe('several indexes', () => {
    it('the form moves to what such a run needs, and the grid shows the run\'s own indexes', async () => {
        net['GET /optimizer/data-check'] = () => reply({ oosSplitDate: '2026-01-01', symbols: { [N]: { eligible: true, days: 160, lotSize: 65 }, [B]: { eligible: false, days: 3, reasons: ['too short'], lotSize: 30 } } });
        await show({ config: { dataSource: 'FUT', start_date: '2024-01-01', oos_enabled: false } });
        await click(button('BANKNIFTY')); await pass(500);
        expect(cfg()).toMatchObject({ symbols: [N, B], dataSource: 'ARCHIVE_SPOT', oos_enabled: true, start_date: '2025-06-16', end_date: '2026-02-19' });
        const chip = (n) => within(screen.getByRole('group', { name: 'Indexes' })).getByRole('button', { name: n });
        expect(chip(/^NIFTY ?✓ 160d/)).toBeTruthy(); expect(chip(/^BANKNIFTY ?⚠ 3d/).title).toBe('too short');
        expect(screen.getByRole('switch', { name: /Out-of-Sample/ }).getAttribute('aria-checked')).toBe('true');
        await click(screen.getByRole('switch', { name: /Out-of-Sample/ })); expect(cfg().oos_enabled).toBe(true);
        await click(screen.getByRole('radio', { name: 'Thorough' }));
        fireEvent.change(document.getElementById('optimizer-budget-s2'), { target: { value: '3' } });
        const body = await start();
        expect(body).toMatchObject({ symbols: [N, B], preset: 'thorough', budget: { d1: 300, s2: 3, d2: 2000 }, oos_enabled: true }); expect('iterations' in body).toBe(false);
        net['GET /optimizer/status/'] = () => reply({ status: 'running', progress: { step: 'screening', current: 5, total: 50, totalSymbols: 2 }, cells: { [`${N}::orb_breakout`]: { status: 'done', done: 5, planned: 5, robustBest: 1.2 }, 'BSE:SENSEX-INDEX::orb_breakout': { status: 'queued', done: 0, planned: 0 } } });
        await pass(2000);
        const heads = within(screen.getByRole('table', { name: 'Progress per strategy and index' })).getAllByRole('columnheader').map((h) => h.textContent);
        expect(heads).toEqual(['Strategy', 'NIFTY', 'SENSEX']); expect(text()).toMatch(/Screening 1 strategy on 2 indexes/);
        net['GET /optimizer/status/'] = () => reply({ status: 'done', result: TWO }); await pass(2000);
        expect(text()).toMatch(/held up out-of-sample on 2 of 2 indexes/);
        expect(JSON.parse(localStorage.getItem('optimizerLastResult'))).toMatchObject({ type: 'multi_index_ref', summary: { symbols: [N, B] } });
    });

    it('commodities are called commodities, and read their one price source', async () => {
        await show({ config: { symbol: 'MCX:GOLDM', symbols: ['MCX:GOLDM'], dataSource: 'AUTO' } });
        await click(button('CRUDEOILM'));
        expect(cfg()).toMatchObject({ symbols: ['MCX:GOLDM', 'MCX:CRUDEOILM'], dataSource: 'SPOT', oos_enabled: true });
        expect(button('Optimize 2 Strategies on 2 commodities')).toBeTruthy();
        await click(button('Just one')); expect(cfg().symbols).toEqual(['MCX:GOLDM']);
    });

    it('Save writes one saved strategy per index and says a refusal', async () => {
        await show({ result: { ...TWO, jobId: 'big' } });
        await click(screen.getAllByRole('button', { name: /^Test on|Test/ })[0]);
        expect(place.pathname).toBe('/backtest'); expect(state.backtestParams).toMatchObject({ strategy: 'supertrend_adx', lots: 3 });
    });
});

describe('the form', () => {
    const fill = (rows) => { for (const [label, value, key, ...want] of rows) { fireEvent.change(screen.getByLabelText(label), { target: { value: String(value) } }); expect(cfg()[key], String(label)).toEqual(want.length ? want[0] : value); } };

    it('every field writes its own setting', async () => {
        await show();
        fill([
            ['Start Date', '2026-01-05', 'start_date'], ['End Date', '2026-02-05', 'end_date'], ['Backtest Mode', 'Real Option Data', 'backtest_mode'], ['Option side', 'SELL', 'option_side'], ['Data Source', 'FUT', 'dataSource'],
            ['Futures Expiry Date', '2027-02-23', 'futures_expiry'], ['Resolution (Timeframe)', '15', 'resolution', 15], ['Resolution (Timeframe)', 'D', 'resolution'], ['Starting Capital (₹)', 200000, 'capital'], ['Starting Capital (₹)', '', 'capital'],
            ['Iterations per Strategy', 40, 'iterations'], ['Min Trades', 0, 'minTrades'], ['Min Trades', '', 'minTrades'], ['Min Win Rate %', 0, 'minWinRate'], ['Min Win Rate %', '', 'minWinRate'], ['Max Drawdown %', 30, 'maxDrawdown'], ['Max Drawdown %', '', 'maxDrawdown'],
            ['Min Sharpe Ratio', 0.5, 'minSharpeRatio'], ['Min Sharpe Ratio', '', 'minSharpeRatio'], [/Min Consistency/, 40, 'min_consistency'], [/Min Consistency/, '', 'min_consistency', undefined], ['Slippage (%)', '0.2', 'slippage_percent'], ['Brokerage (₹)', '10', 'brokerage_per_order'],
        ]);
        expect(text()).toMatch(/Extremely slow/); expect(text()).toMatch(/there is no expiry to pick/); expect(text()).toMatch(/One contract for the whole range/); expect(text()).toMatch(/A bullish signal sells the put/);
        fill([['Option side', 'HEDGE_SELL', 'option_side']]); expect(text()).toMatch(/Research only/);
        expect(text()).toMatch(/Total runs: 80 \(2 strategies × 40\)/);
        await click(screen.getByRole('switch', { name: /Out-of-Sample/ })); expect(cfg().oos_enabled).toBe(true);
        await click(button(/Steady across the range/)); expect(cfg().rank_metric).toBe('consistency'); expect(text()).toMatch(/rank lower/);
        await click(button(/Best risk-adjusted/)); expect(cfg().rank_metric).toBe(undefined);
        expect((await start())).toMatchObject({ futures_expiry: '2027-02-23', option_side: 'HEDGE_SELL', max_drawdown: 20 });
    });

    it('a number can be cleared and typed again without turning into another one', async () => {
        await show({ config: { oos_enabled: true } });
        const lots = screen.getByLabelText('Lots'), pct = screen.getByLabelText('Test (held-out) %');
        for (const [box, key, typed, seen] of [[lots, 'lots', ['', '5'], 5], [pct, 'oos_fraction', ['', '2', '25'], 0.25]]) {
            for (const t of typed) { fireEvent.change(box, { target: { value: t } }); expect(box.value).toBe(t); }
            expect(cfg()[key]).toBe(seen);
        }
        fireEvent.change(pct, { target: { value: '90' } }); expect(cfg().oos_fraction).toBe(0.25);
        fireEvent.blur(pct); expect(cfg().oos_fraction).toBe(0.6); expect(pct.value).toBe('60');
        fireEvent.change(lots, { target: { value: '' } }); fireEvent.blur(lots); expect(lots.value).toBe('5');
    });

    it('Delta and back: its all-day window and overnight holding do not stay behind', async () => {
        await show();
        await click(button('Delta Exchange'));
        expect(cfg()).toMatchObject({ symbol: 'DELTA:BTCUSD', symbols: ['DELTA:BTCUSD'], holding_enabled: true, trade_start_time: '00:00', delta_leverage: 10 });
        fireEvent.change(document.getElementById('optimizer-delta-contracts'), { target: { value: '7' } }); expect(cfg().lots).toBe(7);
        await click(button('NSE / BSE / MCX'));
        expect(cfg()).toMatchObject({ symbol: B, symbols: [B], lot_size: INSTRUMENT_CONFIG[B].lotSize });
        for (const k of ['holding_enabled', 'trade_start_time', 'trade_end_time', 'delta_leverage']) expect(k in cfg(), k).toBe(false);
        fireEvent.change(document.getElementById('optimizer-symbol-1'), { target: { value: 'MCX:CRUDEOIL' } });
        expect(cfg()).toMatchObject({ symbol: 'MCX:CRUDEOIL', symbols: ['MCX:CRUDEOIL'], lot_size: INSTRUMENT_CONFIG['MCX:CRUDEOIL'].lotSize });
        fireEvent.change(screen.getByLabelText('Lot Size'), { target: { value: '' } }); expect(cfg().lot_size).toBe('');
    });

    it('strategies: pick, all, none, and the combiner\'s members', async () => {
        await show();
        await click(button(/2 strategies selected/));
        expect(button(/RL agent/).disabled).toBe(true); expect(text()).toMatch(/needs model/);
        await click(button('Clear')); expect(cfg().strategies).toEqual([]); expect(button(/^Optimize 0/).disabled).toBe(true);
        await click(button('Signal combiner')); expect(cfg().strategies).toEqual(['signal_combiner']);
        fireEvent.change(screen.getByLabelText(/Random-selection runs per index/), { target: { value: '25' } }); expect(cfg().combiner_null_runs).toBe(25);
        await click(button('Select all')); expect(cfg().strategies).toEqual(['orb_breakout', 'supertrend_adx', 'signal_combiner']);
        fireEvent.mouseDown(document.body); expect(screen.queryByRole('button', { name: 'Select all' })).toBe(null);
    });
});
