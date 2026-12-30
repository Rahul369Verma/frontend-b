/**
 * The Multi-Leg builder's runs, end to end on the server's real answers (30-Dec-2026): backtest, sweep, scan, Auto's runs,
 * saving, deploying and the bulk buttons. What is sent, what is shown, and what is said when something fails.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('axios', () => {
    const api = { defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } } };
    for (const m of ['get', 'post', 'put', 'patch', 'delete']) api[m] = vi.fn();
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});
vi.mock('socket.io-client', () => { const io = () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false }); return { io, default: io }; });
import axios from 'axios';
import MultiLeg from './MultiLeg.jsx';
import { ML } from './multileg.fixture.js';
import { OPTIONS } from '../components/multileg/auto/autoOptions.fixture.js';

const N = 'NSE:NIFTY50-INDEX', BK = 'NSE:NIFTYBANK-INDEX';
const copy = (x) => JSON.parse(JSON.stringify(x));
let net, calls;
/** An answer that comes when the test says so. */
const later = () => { let ok, no; const p = new Promise((a, b) => { ok = a; no = b; }); return { p, ok, no: (error) => no(fail(error)) }; };
const fail = (error, status = 400, more = {}) => Object.assign(new Error('Request failed'), { response: { status, data: { error, ...more } } });
const refuse = (error, status, more) => () => { throw fail(error, status, more); };
beforeEach(() => {
    localStorage.clear(); sessionStorage.clear(); calls = [];
    window.scrollTo = () => {};
    net = {
        'get multileg/templates': ML.templates, 'get multileg/presets': [{ key: 'pro', name: 'Pro condor', tag: 'income', note: 'A calm-market bundle.', template: 'iron_condor', params: { tp_pct_credit: 45 } }, { key: 'sig', name: 'Signal straddle', tag: 'signal', template: 'short_straddle', entry_mode: 'signal', signal_strategy: 'orb_breakout', params: { use_signal_exit: true } }],
        'get config/instruments': { [N]: {}, [BK]: {} }, 'get strategies/registry': { strategies: [{ id: 'orb_breakout', label: 'ORB' }, { id: 'trend_line', label: 'Trend line' }] },
        'get multileg/payoff': ({ template, symbol }) => ({ ...ML.payoff, template, symbol }),
        'get multileg/deployments': { deployments: [], events: [] }, 'get multileg/strategies': [], 'get multileg/optimize': { jobs: [] }, 'get multileg/optimize/options': OPTIONS,
        'post multileg/backtest': ML.backtest, 'post multileg/sweep': ML.sweep, 'post multileg/scan': ML.scan,
    };
    for (const m of ['get', 'post', 'put', 'patch', 'delete']) {
        axios[m].mockImplementation(async (url, a, b) => {
            const path = url.replace(/^.*?\/api\//, ''), body = m === 'get' || m === 'delete' ? a?.params : a; calls.push([`${m} ${path}`, body, b]);
            const key = `${m} ${path}`; const x = key in net ? net[key] : net[`${m} *`] ?? [];
            return { data: typeof x === 'function' ? await x(body) : copy(x) };
        });
    }
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const settle = () => act(async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); });
const show = async (search = '?tab=backtest') => { render(<MemoryRouter initialEntries={[`/multi-leg${search}`]}><MultiLeg /></MemoryRouter>); await settle(); };
const press = async (name) => { fireEvent.click(typeof name === 'object' && name.nodeType ? name : screen.getByRole('button', { name })); await settle(); };
const set = async (label, value, nth = 0) => { fireEvent.change(screen.getAllByLabelText(label)[nth], { target: { value } }); await settle(); };
const sent = (path) => calls.filter(([k]) => k === path).map(([, b]) => b);
const text = () => document.body.textContent;
const confirm = async (name, typed) => { const d = within(screen.getByRole('dialog')); if (typed) fireEvent.change(d.getByRole('textbox'), { target: { value: typed } }); fireEvent.click(d.getByRole('button', { name })); await settle(); };
const tile = (label) => screen.getAllByText(label).at(-1).closest('div[class*="rounded"]').textContent;

describe('Backtest', () => {
    it('runs the form as it stands and shows the run', async () => {
        await show(); await press('Short Straddle'); await set(/^From/, '2026-08-03'); await set(/^To/, '2026-09-03'); await press('Run Backtest');
        expect(sent('post multileg/backtest').at(-1)).toMatchObject({ template: 'short_straddle', symbol: N, from: '2026-08-03', to: '2026-09-03', price_source: 'real', params: ML.templates[0].defaults });
        expect(tile('Trades')).toContain('24'); expect(tile('Profit factor')).toContain('12.53'); expect(text()).toContain('₹36,984'); expect(text()).toContain('Trades (6)');
    });
    it('a refusal is shown in the server\'s words, and a run without a losing trade has the profit factor ∞', async () => {
        net['post multileg/backtest'] = refuse('not enough candles (12)', 422); await show(); await press('Run Backtest'); expect(text()).toContain('not enough candles (12)');
        net['post multileg/backtest'] = { ...ML.backtest, metrics: { ...ML.backtest.metrics, profitFactor: null, grossLoss: 0, wins: 24 } }; await press('Run Backtest');
        expect(tile('Profit factor')).toContain('∞'); expect(text()).not.toContain('not enough candles');
    });
    it('the payoff preview: a slow answer about the last structure never replaces this one; its complaint goes with its settings', async () => {
        const slow = later(); await show();
        net['get multileg/payoff'] = ({ spot }) => (Number(spot) === 100 ? slow.p : { ...copy(ML.payoff), analysis: { ...ML.payoff.analysis, maxProfit: 777 } });
        await set(/^Spot/, '100'); await set(/^Spot/, '24500'); expect(text()).toContain('777');
        await act(async () => { slow.ok({ ...copy(ML.payoff), analysis: { ...ML.payoff.analysis, maxProfit: 111 } }); }); expect(text()).toContain('777'); expect(text()).not.toContain('111');
        net['get multileg/payoff'] = ({ spot }) => { if (Number(spot) === 0) throw fail('spot required'); return copy(ML.payoff); };
        await set(/^Spot/, '0'); expect(text()).toContain('spot required'); await set(/^Spot/, '24000'); expect(text()).not.toContain('spot required');
    });
    it('a preset fills the whole form, its signal too', async () => {
        await show(); await set(/Professional preset/, 'pro'); expect(text()).toContain('A calm-market bundle.'); await press('Run Backtest');
        expect(sent('post multileg/backtest').at(-1)).toMatchObject({ template: 'iron_condor', params: { ...ML.templates[1].defaults, tp_pct_credit: 45 } });
        await set(/Professional preset/, 'sig'); await press('Run Backtest');
        expect(sent('post multileg/backtest').at(-1).params).toMatchObject({ entry_mode: 'signal', signal_strategy: 'orb_breakout', use_signal_exit: true });
        await press('clear'); expect(text()).not.toContain('A calm-market bundle.');
    });
});

describe('Saving', () => {
    const save = async (name) => { fireEvent.change(screen.getByPlaceholderText('strategy name'), { target: { value: name } }); await press('Save'); };
    it('the backtest on the page is saved with the strategy only while it is about these settings', async () => {
        await show(); await press('Short Straddle'); await press('Save'); expect(text()).toContain('Enter a name first'); await press('Run Backtest');
        await save('mine'); expect(sent('post multileg/strategies')[0]).toMatchObject({ name: 'mine', template: 'short_straddle', signal_strategy: null, backtest: { metrics: { n: 24 } } }); expect(text()).toContain('Saved “mine” ✓');
        await set(/^To/, '2026-12-01'); await save('later'); expect(sent('post multileg/strategies')[1].backtest.metrics).toBe(null); expect(text()).toContain('Without the backtest on the page: the settings changed since it ran.');
        net['post multileg/strategies'] = refuse('name already used', 409); await save('mine'); expect(text()).toContain('name already used');
    });
});

describe('Sweep', () => {
    it('sends the grid with the form\'s settings and the price source; a row opens as a full backtest', async () => {
        await show('?tab=sweep'); await press('Short Straddle'); fireEvent.change(screen.getByTestId('price-source'), { target: { value: 'model' } });
        await set(/^Max combos/, '50'); await set(/^Show top/, '50'); fireEvent.click(screen.getByLabelText(/Round 2/)); await press('Run Sweep');
        const body = sent('post multileg/sweep')[0]; expect(body).toMatchObject({ template: 'short_straddle', cap: 50, topN: 50, price_source: 'model', params: ML.templates[0].defaults }); expect(body.grid.tp_pct_credit).toEqual([30, 40, 50, 60]);
        const row = screen.getByText((t, el) => el.tagName === 'TD' && t.includes('"tp_pct_credit":50') && t.includes('1.3')).closest('tr'); expect(row.textContent).toContain('∞');
        await press(within(row).getAllByRole('button')[0]); expect(sent('post multileg/backtest').at(-1)).toMatchObject({ price_source: 'model', params: { tp_pct_credit: 50, leg_sl_x: 1.3 } }); expect(tile('Trades')).toContain('24');
    });
    it('a grid that is not JSON and a refusal are both said', async () => {
        await show('?tab=sweep'); await set(/^Grid/, '{oops'); await press('Run Sweep'); expect(sent('post multileg/sweep')).toEqual([]); expect(text()).toMatch(/JSON|property/);
        await set(/^Grid/, '{}'); net['post multileg/sweep'] = refuse('too many combos'); await press('Run Sweep'); expect(text()).toContain('too many combos');
    });
});

describe('Scan', () => {
    it('says what was left out, and a row opens with the settings it was measured on', async () => {
        net['post multileg/scan'] = { ...ML.scan, noCandles: ['MCX:GOLD-COM'], rows: [...ML.scan.rows, { template: 'iron_condor', name: 'Iron Condor', symbol: BK, error: 'no strikes' }] };
        await show('?tab=scan'); await press(/Scan/); expect(sent('post multileg/scan')[0]).toMatchObject({ templates: 'all', price_source: 'real' });
        expect(screen.getByTestId('scan-no-candles').textContent).toContain('GOLD'); expect(screen.getByTestId('scan-failed').textContent).toContain('1 could not be run'); expect(screen.getByTestId('scan-failed').textContent).toContain('no strikes');
        const row = screen.getAllByRole('row').find((r) => /Iron Condor/.test(r.textContent) && /BANK/.test(r.textContent)); await press(within(row).getAllByRole('button')[0]);
        expect(sent('post multileg/backtest').at(-1)).toMatchObject({ template: 'iron_condor', symbol: BK, params: ML.templates[1].defaults }); expect(sent('post multileg/backtest').at(-1).params.entry_mode).toBeUndefined();
    });
    it('a scan that is refused', async () => { net['post multileg/scan'] = refuse('max 6 symbols per scan'); await show('?tab=scan'); await press(/Scan/); expect(text()).toContain('max 6 symbols per scan'); });
});

describe('Auto', () => {
    const job = (status, more = {}) => ({ jobId: 'j1', status, startedAt: '2026-12-30T04:00:00Z', progress: { stage: 2, pct: 40 }, request: { symbols: [N], strategiesAll: true, templates: 'all', from: '2025-01-01', to: '2025-12-31', resolution: '15', metric: 'netPnl', split: 0.3, price_source: 'model' }, ...more });
    const tick = (ms = 2600) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    const start = async () => { vi.useFakeTimers({ shouldAdvanceTime: false }); await show('?tab=auto'); await press(/Start Auto-Optimize/); await tick(); };
    it('a run of hours leaves Backtest free; Pause and Cancel say what the server said', async () => {
        net['post multileg/optimize'] = { jobId: 'j1' }; net['get multileg/optimize/j1'] = job('running'); await start();
        expect(screen.getByRole('button', { name: /Optimiz|Running/ }).disabled).toBe(true);
        net['post multileg/optimize/j1/cancel'] = refuse('it has just finished', 409); await press('Cancel run'); expect(text()).toContain('Not cancelled: it has just finished');
        net['post multileg/optimize/j1/pause'] = { resumable: true, resumeFromStage: 2 }; net['get multileg/optimize/j1'] = job('paused', { pausedManually: true });
        await press(screen.getAllByRole('button', { name: /Pause/ })[0]); expect(text()).toContain('Resume picks up from stage 2');
        expect(screen.getByRole('button', { name: /Start Auto-Optimize/ }).disabled).toBe(false);
    });
    it('Backtest can run while Auto does', async () => {
        net['post multileg/optimize'] = { jobId: 'j1' }; net['get multileg/optimize/j1'] = job('running'); await start();
        fireEvent.click(screen.getAllByRole('tab', { name: /Backtest/ })[0]); await settle(); expect(screen.getByRole('button', { name: 'Run Backtest' }).disabled).toBe(false);
    });
    it('a run the guard holds is said to be waiting; a refused one says why', async () => {
        net['post multileg/optimize'] = { jobId: 'j1', deferred: true, reason: 'memory' }; net['get multileg/optimize/j1'] = job('paused', { pausedByGovernor: true }); await start();
        expect(text()).toContain('Saved but not started'); cleanup();
        net['post multileg/optimize'] = refuse('another run is going', 409); await start(); expect(text()).toContain('another run is going');
    });
    it('the list of runs: open one, resume, delete, download its candles again, clear', async () => {
        vi.useFakeTimers(); net['get multileg/optimize'] = { jobs: [job('interrupted', { jobId: 'old', checkpoint: { stage: 2, phase: 'partial' } })] };
        net['get multileg/optimize/old'] = job('interrupted', { jobId: 'old' }); await show('?tab=auto');
        const names = () => screen.getAllByRole('button').map((b) => b.textContent.trim()); expect(names()).toContain('Resume ↻ S2');
        net['post multileg/optimize/old/resume'] = refuse('no checkpoint', 409); await press(/^Resume ↻/); expect(text()).toContain('Resume failed: no checkpoint');
        net['post multileg/optimize/old/resume'] = { deferred: true, reason: 'market' }; await press(/^Resume ↻/); expect(text()).toContain('Not resumed yet');
        expect(screen.getByLabelText(/^From/).value).toBe('2025-01-01'); expect(screen.getByTestId('price-source').value).toBe('model');
        net['post multileg/optimize/old/resume'] = {}; await press(/^Resume ↻/); expect(sent('post multileg/optimize/old/resume')).toHaveLength(3);
        net['delete multileg/optimize'] = { removed: 2 }; await press(/Clear finished/); await confirm('Clear finished'); expect(text()).toContain('Cleared 2 runs');
        fireEvent.click(screen.getAllByRole('button').find((b) => /delete/i.test(b.title + b.getAttribute('aria-label') + b.textContent) && !/Clear/.test(b.textContent))); await settle(); await confirm(/Delete/); expect(calls.some(([k]) => k === 'delete multileg/optimize/old')).toBe(true);
    });
    it('an answer about the run left behind never shows in the one opened now', async () => {
        const slow = later(); net['post multileg/optimize'] = { jobId: 'j1' }; net['get multileg/optimize/j1'] = () => slow.p;
        net['get multileg/optimize'] = { jobs: [job('done', { jobId: 'j2' })] }; net['get multileg/optimize/j2'] = job('done', { jobId: 'j2', result: { champions: [], leaderboard: [], stages: [], totalCombos: 77 } });
        await start(); await press(screen.getAllByRole('button', { name: /View|Open|Load/ }).at(-1)); await tick();
        await act(async () => { slow.ok(job('error', { error: 'the first run broke' })); }); await tick(); expect(text()).not.toContain('the first run broke');
    });
    it('a champion opens with its own settings, and is saved under another name when its own is taken', async () => {
        const met = (netPnl) => ({ netPnl, n: 40, winRate: 55, profitFactor: null, grossLoss: 0, wins: 40 });
        const champ = { name: 'Best one', template: 'short_straddle', outlook: 'neutral', symbol: BK, window: 'all', signal_strategy: 'orb_breakout', signal_params: { range: 30 }, structure_params: { tp_pct_credit: 61, use_signal_exit: true }, train: met(9), val: met(8), full: met(17) };
        net['get multileg/optimize'] = { jobs: [job('done')] }; net['get multileg/optimize/j1'] = job('done', { result: { champions: [champ], leaderboard: [champ], stages: [], totalCombos: 5 } });
        vi.useFakeTimers(); await show('?tab=auto'); await press(screen.getAllByRole('button', { name: /View|Open|Load/ }).at(-1)); await tick();
        expect(text()).toContain('Best one'); expect(tile('Val PF')).toContain('∞');
        const asks = []; net['post multileg/optimize/j1/champions/1/save'] = (b) => { asks.push(b); if (!b.name) throw fail('that name is another strategy', 409, { name: 'Best one' }); return { strategy: { name: b.name } }; };
        window.prompt = () => 'Best one (2)'; await press('Save as strategy'); expect(asks).toEqual([{}, { name: 'Best one (2)' }]); expect(text()).toContain('Saved as “Best one (2)”');
        await press(/Load config/); await press('Run Backtest');
        expect(sent('post multileg/backtest').at(-1)).toMatchObject({ template: 'short_straddle', symbol: BK, from: '2025-01-01', to: '2025-12-31', resolution: '15', price_source: 'model', params: { tp_pct_credit: 61, entry_mode: 'signal', signal_strategy: 'orb_breakout', signal_params: { range: 30 }, use_signal_exit: true } });
    });
});

describe('Deploy', () => {
    const S1 = { _id: 's1', name: 'One', template: 'short_straddle', symbol: N, params: { tp_pct_credit: 40 }, entry_mode: 'time', backtest: { from: '2026-01-01', to: '2026-02-01', resolution: '5', metrics: { ...ML.backtest.metrics } } };
    const S2 = { ...S1, _id: 's2', name: 'Two', entry_mode: 'signal', signal_strategy: 'orb_breakout', signal_params: { a: 1 } };
    const D = (id, o = {}) => ({ _id: id, name: id, strategyId: 's1', template: 'short_straddle', symbol: N, entry_mode: 'time', trade_mode: 'PAPER', status: 'ACTIVE', lots: 1, params: {}, position: { state: 'IDLE', legs: [], closedLegs: [] }, daily: {}, totals: { trades: 3, netPnl: 500 }, ...o });
    const open = { position: { state: 'OPEN', legs: [{ type: 'CE', action: 'SELL', strike: 24500, qty: 65, ratio: 1, expiry: '2027-01-05', entryPrice: 100 }], closedLegs: [], origCredit: 100, entryAt: '2026-12-30T04:00:00Z', lastMtm: 1, lastMtmRupees: 65 } };
    beforeEach(() => { net['get multileg/strategies'] = [S1, S2]; });
    const row = (name) => screen.getAllByText(name).map((e) => e.closest('tr')).find(Boolean);
    it('a slow risk preview of one strategy never opens over another\'s, nor after it was closed', async () => {
        const one = later(), two = later(); net['post multileg/preview'] = () => (sent('post multileg/preview').length === 1 ? one.p : two.p);
        await show('?tab=deploy&view=start'); await press(within(row('One')).getByRole('button', { name: /LIVE/ })); fireEvent.keyDown(document, { key: 'Escape' }); await settle();
        await press(within(row('Two')).getByRole('button', { name: /LIVE/ })); await act(async () => { one.ok({ error: 'about the first' }); }); await settle(); expect(text()).not.toContain('about the first');
        await act(async () => { two.no('broker offline'); }); await settle(); expect(text()).toContain('broker offline');
    });
    it('Paper deploys at once; Load brings the strategy back into the form; Delete asks first', async () => {
        await show('?tab=deploy&view=start'); net['post multileg/strategies/s1/deploy'] = { _id: 'd1', name: 'One' }; await press(within(row('One')).getByRole('button', { name: /Paper/ }));
        expect(sent('post multileg/strategies/s1/deploy')).toEqual([{ trade_mode: 'PAPER', lots: 1 }]); expect(text()).toContain('Deployed “One” PAPER');
        net['delete multileg/strategies/s1'] = refuse('in use', 409); fireEvent.click(within(row('One')).getAllByRole('button').find((b) => /delete/i.test((b.title || '') + (b.getAttribute('aria-label') || '') + b.textContent))); await settle(); await confirm(/Delete/); expect(text()).toContain('in use');
        await press(within(row('Two')).getByRole('button', { name: /Load/ })); await press('Run Backtest'); expect(sent('post multileg/backtest').at(-1)).toMatchObject({ from: '2026-01-01', to: '2026-02-01', params: { tp_pct_credit: 40, signal_params: { a: 1 } } });
    });
    it('Stop all and Close all name each one that failed, with its reason', async () => {
        net['get multileg/deployments'] = { deployments: [D('alpha', open), D('beta', { trade_mode: 'LIVE', ...open }), D('gamma')], events: [] };
        net['post multileg/deployments/beta/stop'] = refuse('engine busy'); await show('?tab=deploy&view=today');
        await press('Stop all'); await confirm('Stop all'); expect(text()).toContain('Stopped 2/3 · 1 failed — beta: engine busy');
        net['post multileg/deployments/alpha/close'] = refuse('market closed'); await press('Close all'); expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close all' }).disabled).toBe(true);
        await confirm('Close all', 'CLOSE ALL'); expect(text()).toContain('Closed 1/2 · 1 failed — alpha: market closed');
    });
    it('one card: stop, resume, close, delete, re-arm, a paper twin', async () => {
        net['get multileg/deployments'] = { deployments: [D('alpha', open), D('beta', { status: 'STOPPED' }), D('live1', { trade_mode: 'LIVE', daily: { standDown: { reason: 'a wide book', day: '2026-12-30' } } })], events: [] };
        net['get multileg/twins'] = { pairs: [] };
        await show('?tab=deploy&view=today'); await press('Stop live1'); expect(sent('post multileg/deployments/live1/stop')).toEqual([{}]); expect(text()).toContain('Stopped “live1”');
        await press('Resume beta'); expect(text()).toContain('Resumed “beta”'); await press('Close alpha now'); await confirm('Close now'); expect(sent('post multileg/deployments/alpha/close')).toHaveLength(1);
        await press('Stop and close alpha'); await confirm('Stop + close'); expect(sent('post multileg/deployments/alpha/stop')).toEqual([{ close: true }]);
        await press('Delete beta'); await confirm('Delete'); expect(calls.some(([k]) => k === 'delete multileg/deployments/beta')).toBe(true);
        await press('Re-arm live1 for today'); await confirm('Re-arm for today', 'live1'); expect(sent('post multileg/deployments/live1/rearm-today')).toEqual([{}]);
        await press('Make a paper twin of live1'); await confirm('Make paper twin'); expect(text()).toContain('Paper twin of “live1” created');
    });
});
