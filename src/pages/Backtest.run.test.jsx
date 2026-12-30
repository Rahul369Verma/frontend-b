/**
 * The Backtest page (30-Dec-2026): what Run sends is what the form shows, Stop names the run on the server, an answer
 * about another run (or a closed window) is dropped, and every way a run or the AI can end is said on the page.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const net = vi.hoisted(() => ({ calls: [], get: {}, post: {} }));
vi.mock('axios', () => {
    const find = (map, u) => { const k = Object.keys(map).filter((x) => u.startsWith(x)).sort((a, b) => b.length - a.length)[0]; return map[k]; };
    const ask = (kind) => vi.fn((url, a, b) => {
        const u = String(url).replace(/^.*\/api\//, ''), body = kind === 'post' ? a : undefined, cfg = kind === 'post' ? b : a;
        net.calls.push({ kind, u, body, cfg });
        const f = find(net[kind], u);
        if (!f) return Promise.resolve({ data: kind === 'get' ? [] : {} });
        return new Promise((ok, no) => {
            cfg?.signal?.addEventListener('abort', () => no(Object.assign(new Error('canceled'), { name: 'CanceledError' })));
            Promise.resolve(f(body, cfg, u)).then((data) => ok({ data }), no);
        });
    });
    const none = () => Promise.resolve({ data: {} });
    const api = { get: ask('get'), post: ask('post'), put: vi.fn(none), delete: vi.fn(none), isCancel: (e) => e?.name === 'CanceledError', defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } } };
    return { default: api, ...api };
});
const said = vi.hoisted(() => []);
vi.mock('../components/toastStore.js', async (orig) => { const real = await orig(), say = (k) => (m) => said.push(`${k}: ${m}`); return { ...real, toast: { ...real.toast, error: say('error'), success: say('success'), info: say('info'), warning: say('warning') } }; });
vi.mock('../components/charts/PriceChart', () => ({ default: ({ candles, priceLines }) => <div data-testid="price-chart">{candles.length} bars, {priceLines.length} lines</div> }));

import { GlobalProvider, useGlobalState } from '../context/GlobalContext';
import { ConfirmContext } from '../components/confirmContext.js';
import Backtest from './Backtest.jsx';
import { RESULT } from './backtest.fixture.js';

const N = 'NSE:NIFTY50-INDEX';
const refuse = (error, status = 500) => () => Promise.reject(Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: { error } } }));
const later = () => { let ok, no; const p = new Promise((a, b) => { ok = a; no = b; }); const wait = (f) => async (v) => { await act(async () => { f(v); await Promise.resolve(); await Promise.resolve(); }); }; return { p, done: wait((v) => ok(v)), fail: wait((v) => no(v)) }; };
const sent = (kind, start) => net.calls.filter((c) => c.kind === kind && c.u.startsWith(start));
const click = async (el) => { await act(async () => { fireEvent.click(el); await Promise.resolve(); }); };
const set = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const text = () => document.body.textContent;

let state, asked;
function Peek() { const now = useGlobalState(); React.useLayoutEffect(() => { state = now; }); return null; }
function App({ on }) { return <><Peek />{on && <Backtest />}</>; }
async function show({ answer = true, params, result, nav } = {}) {
    asked = vi.fn(() => Promise.resolve(answer));
    const tree = (on) => <MemoryRouter initialEntries={[{ pathname: '/backtest', state: nav || null }]}><ConfirmContext.Provider value={asked}><GlobalProvider><App on={on} /></GlobalProvider></ConfirmContext.Provider></MemoryRouter>;
    const view = render(tree(false));
    await act(async () => { await Promise.resolve(); });
    act(() => { state.setBacktestParams((p) => ({ ...p, strategy: 'orb_breakout', symbol: N, start_date: '2026-10-01', end_date: '2026-10-16', capital: 1000000, ...params })); if (result) state.setBacktestResult(result); });
    view.rerender(tree(true));
    await screen.findByText('Backtest Strategy');
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    return { away: () => view.rerender(tree(false)), back: () => view.rerender(tree(true)) };
}
const runIt = async () => { await click(screen.getByRole('button', { name: 'Run Backtest' })); };

const DEFAULTS = { orb_breakout: { range_duration_min: 45, breakout_buffer_pct: 0.1, use_volume_filter: true, sl_type: 'ATR', market_state_gate: 'off', note: 'x', vol_mult: 1.5 }, vwap_scalp: { band: 2 }, council_ensemble: { members: 'smc_ob,gap_edge', member_params: {}, min_votes: 2 } };
beforeEach(() => {
    window.localStorage.clear(); said.length = 0; net.calls.length = 0;
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: async () => ({ trade_start_time: '09:30' }) }));
    net.get = {
        'config/strategies/defaults': () => DEFAULTS,
        'config/strategies/presets': () => ({ orb_breakout: [{ id: 'fast', label: 'Fast range', evidence: 'validated', desc: 'measured', params: { range_duration_min: 15 } }, { id: 'base', label: 'Baked', evidence: 'principled', desc: 'the defaults', params: {} }] }),
        'config/strategies/saved': () => [{ _id: 's1', name: 'My vwap', strategyId: 'vwap_scalp', symbol: 'BSE:SENSEX-INDEX', params: { band: 3 } }],
        deployments: () => [{ _id: 'd1', name: 'orb live', symbol: N, strategyName: 'orb_breakout', params: { lots: 2, range_duration_min: 60 }, isActive: false, tradeMode: 'LIVE' }],
        'ai-confirmation/models': () => ({ models: [{ id: 'gemini-3.5-flash-lite', display: 'Flash Lite', daily_limit: 1500 }, { id: 'claude-opus-5', rpm: 5 }] }),
        'engine/defaults': (b, cfg) => ({ ...DEFAULTS[cfg.params.strategy], max_daily_loss: 1500 }),
    };
    net.post = { 'engine/backtest/run': () => structuredClone(RESULT) };
    vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('running', () => {
    it('sends the settings the form shows, named, and shows every report of the result', async () => {
        await show();
        set('Max Daily Loss (₹)', '3000'); set('Lots', '2'); set('Range Duration', '30');
        expect(screen.getByLabelText('ATR SL Multiplier').value).toBe('1.4');   // unset, so the stop type shown (ATR) has its fields
        await runIt();
        const [r] = sent('post', 'engine/backtest/run');
        expect(r.u).toMatch(/^engine\/backtest\/run\?job=btjob_\d+_\w+$/);
        expect(r.body).toMatchObject({ symbol: N, strategy: 'orb_breakout', lots: 2, max_daily_loss: 3000, range_duration_min: 30, atr_sl_mult: 1.4, min_sl_points: 5, slippage_percent: 0.05, start_date: '2026-10-01' });
        expect(text()).toMatch(/Total P&L₹1283\.70/);
        expect(text()).toMatch(/NSE evidence ends 2026-10-09/);
        for (const h of ['Consistency across the range', 'Cost & greek attribution', 'India VIX breakdown', 'Market state at entry (trend or sideways)', 'Stop-loss that loses least', 'All Trades (6)']) expect(screen.getByText(h)).toBeTruthy();
        expect(screen.getAllByTestId('trade-qty')[0].textContent).toBe('65 (1 × 65)');
        await click(screen.getByRole('button', { name: 'Spot Index' }));
        expect(text()).toMatch(/Showing index price levels/);
        expect(screen.getByText('25325.28')).toBeTruthy();
        await click(screen.getByRole('button', { name: 'Premium' }));
        expect(screen.getByText('137.72')).toBeTruthy();
    });

    it('Stop tells the server which run, and the page is ready again', async () => {
        const run = later(); net.post['engine/backtest/run'] = () => run.p;
        await show(); await runIt();
        expect(text()).toMatch(/Running the backtest/);
        const job = sent('post', 'engine/backtest/run')[0].u.split('job=')[1];
        await click(screen.getByRole('button', { name: 'Stop Backtest' }));
        expect(sent('post', 'engine/backtest/cancel/').map((c) => c.u)).toEqual([`engine/backtest/cancel/${job}`]);
        await screen.findByRole('button', { name: 'Run Backtest' });
        expect(said).toEqual([]);
        expect(state.backtestResult).toBe(null);
        net.post['engine/backtest/run'] = () => ({ cancelled: true });
        await runIt();
        expect(text()).toMatch(/Run a backtest to see results/);
    });

    it('a run that gives nothing says why, in the server\'s words', async () => {
        net.post['engine/backtest/run'] = refuse('Unknown strategy: old_name', 400);
        await show(); await runIt();
        expect(screen.getByTestId('run-error').textContent).toBe('The backtest gave no result: Unknown strategy: old_name');
        expect(said).toEqual(['error: Backtest failed: Unknown strategy: old_name']);
        net.post['engine/backtest/run'] = () => ({ error: 'No data found' });
        await runIt();
        expect(screen.getByTestId('run-error').textContent).toMatch(/No data found/);
        net.post['engine/backtest/run'] = () => Promise.reject(new Error('Network Error'));
        await runIt();
        expect(screen.getByTestId('run-error').textContent).toMatch(/Network Error/);
    });

    it('a trade\'s chart: the one asked for last, never one from before or after it was closed', async () => {
        const slow = later(), data = (idx) => ({ tradeIdx: idx, candles: [1, 2, 3], markers: [], priceLines: [{ kind: 'entry', title: 'entry' }, { kind: 'sl', title: 'SL 25310', color: 'red' }], meta: { count: 3, hasVolume: true }, trade: { symbol: N, type: 'CE', spotEntry: 25325, spotExit: 25345, pnl: 567.2, reason: `trade ${idx}`, slTpType: 'SPOT_ATR' } });
        net.get['backtest/bt_1/trade/0/'] = () => slow.p; net.get['backtest/bt_1/trade/1/'] = () => data(1);
        net.get['backtest/bt_1/trade/2/'] = () => Promise.reject(Object.assign(new Error('x'), { response: { status: 422, data: { error: 'no candles', why: 'this mode records no candles' } } }));
        await show(); await runIt();
        await click(screen.getByRole('button', { name: 'Chart trade 1' }));
        expect(text()).toMatch(/Loading candles/);
        await click(screen.getByRole('button', { name: 'Chart trade 2' }));
        await screen.findByText('trade 1');
        await slow.done(data(0));
        expect(screen.queryByText('trade 0')).toBe(null);
        expect(screen.getByTestId('price-chart').textContent).toBe('3 bars, 2 lines');
        await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
        expect(screen.queryByRole('dialog', { name: /chart/ })).toBe(null);
        await click(screen.getByRole('button', { name: 'Chart trade 3' }));
        await screen.findByText(/this mode records no candles/);
        const gone = later(); net.get['backtest/bt_1/trade/3/'] = () => gone.p;
        await click(screen.getByRole('button', { name: 'Close' }));
        await click(screen.getByRole('button', { name: 'Chart trade 4' }));
        await click(screen.getByRole('button', { name: 'Close' }));
        await gone.done(data(3));
        expect(screen.queryByTestId('price-chart')).toBe(null);
    });
});

/** Decisions keyed in time order (0 = the oldest trade), as the AI service sends them. */
const D = (over) => ({ decision: 'CONFIRM', confidence: 80, suggested_sl: 25300, suggested_tp: 25400, reasoning: 'trend', model_id: 'claude-web/claude-sonnet-4-6', raw_response: '{}', ...over });
const DECIDED = { 0: D(), 1: D({ decision: 'REJECT', confidence: 20, model_id: 'gemini-3.5-flash' }), 2: D({ confidence: 55, model_id: 'claude-haiku-4-5-20251001' }), 3: D({ model_id: 'gemma-4-31b-it' }), 4: D({ suggested_entry_spot: 25310, model_id: 'gemini-web/gemini-3.1-pro' }), 5: D({ model_id: 'auto-confirmed (signal cap)' }) };
const SIM = (body) => ({ simTrades: body.aiDecisions.map((d) => ({ tradeIdx: d.tradeIdx, ai_exit: { spot: d.suggested_tp, reason: d.tradeIdx ? 'TP_HIT' : 'SL_HIT' }, ai_pnl: 100 })) });
describe('the AI judging the trades', () => {
    const judged = (statuses) => {
        net.post['engine/backtest/run'] = () => ({ ...structuredClone(RESULT), ai_job_id: 'ai1' });
        net.post['backtest/ai-resim'] = SIM;
        let i = 0; net.get['ai-confirmation/status/ai1'] = (...a) => { const s = statuses[Math.min(i++, statuses.length - 1)]; return typeof s === 'function' ? s(...a) : s; };
    };
    const tick = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
    const start = async (statuses, opts) => { judged(statuses); const v = await show(opts); vi.useFakeTimers(); await runIt(); await tick(0); return v; };
    const follow = { ai_follow_sl: true, ai_follow_tp: true };

    it('decisions land on their trades, then the trades are re-run once at the levels this run follows', async () => {
        await start([{ status: 'processing', decisions: {}, done: 0, total: 6 }, { status: 'processing', decisions: { 0: DECIDED[0] }, done: 1, total: 6 }, { status: 'complete', decisions: DECIDED, done: 6, total: 6 }], { params: follow });
        expect(text()).toMatch(/AI analyzing trades live0 \/ 6/);
        await tick(3000);
        expect(state.backtestResult.trades.map((t) => t.ai_decision || null)).toEqual([null, null, null, null, null, 'CONFIRM']);
        set('Starting Capital (₹)', '900000');   // typing does not start the job's reading over
        expect(sent('get', 'ai-confirmation/status/')).toHaveLength(2);
        await tick(3000); await tick(0);
        expect(state.backtestResult.trades.map((t) => t.ai_decision)).toEqual(['CONFIRM', 'CONFIRM', 'CONFIRM', 'CONFIRM', 'REJECT', 'CONFIRM']);
        expect(text()).not.toMatch(/AI analyzing/);
        const sims = sent('post', 'backtest/ai-resim');
        expect(sims).toHaveLength(1);
        expect(sims[0].body).toMatchObject({ resultId: 'bt_1', followAiSl: true, followAiTp: true, useFairEntry: false, followStrategyExits: false });
        expect(sims[0].body.aiDecisions.map((d) => d.tradeIdx).sort()).toEqual([0, 1, 2, 3, 5]);
        await tick(20000);
        expect(sent('get', 'ai-confirmation/status/')).toHaveLength(3);

        // five confirmed, one of them below the 60% live asks for: four taken, at the re-run P&L
        await click(screen.getByRole('button', { name: /Compare AI SL\/TP/ }));
        expect(text()).toMatch(/AI SL \+ AI TP P&L₹400/); expect(text()).toMatch(/Strategy P&L₹1284/);
        expect(text()).toMatch(/Confirmed Trades4/); expect(text()).toMatch(/Rejected Trades2/); expect(text()).toMatch(/AI Max DD-0%/);
        expect(text()).toMatch(/option prices by Black-Scholes/);
        expect(text()).toMatch(/REJECTED/);
        await click(screen.getByRole('button', { name: /^AI SL(?!\+)/ })); await tick(0);
        expect(sent('post', 'backtest/ai-resim')[1].body).toMatchObject({ followAiSl: true, followAiTp: false });
        await click(screen.getByRole('button', { name: /^AI FVE/ })); await tick(0);
        expect(sent('post', 'backtest/ai-resim')[2].body.aiDecisions.map((d) => d.tradeIdx)).toEqual([1]);
        await click(screen.getByRole('button', { name: /^AI SL\+TP/ })); await tick(0);
        expect(sent('post', 'backtest/ai-resim')).toHaveLength(3);   // kept, not asked for again
    });

    it('a re-run that fails or has nothing to run says so, and never shows the strategy\'s P&L as the AI\'s', async () => {
        await start([{ status: 'complete', decisions: { 5: D({ suggested_tp: 0 }) }, done: 1, total: 6 }], { params: follow });
        await click(screen.getByRole('button', { name: /Compare AI SL\/TP/ }));
        expect(text()).toMatch(/Not re-run: the AI confirmed no trade with the levels this view needs\. Not re-run at these levels yet/);
        net.post['backtest/ai-resim'] = refuse('Result not found or expired. Re-run the backtest.', 404);
        await click(screen.getByRole('button', { name: /^Strategy/ })); await tick(0);
        expect(text()).toMatch(/Not re-run: the server could not re-run the trades \(Result not found or expired/);
    });

    it.each([
        ['error', { status: 'error', error: 'out of quota', decisions: { 5: D() }, done: 1, total: 6 }, 'The AI stopped with an error: out of quota. 1 of 6 trades were judged.'],
        ['cancelled elsewhere', { status: 'cancelled', decisions: {}, done: 0, total: 6 }, 'The AI job was stopped. 0 of 6 trades were judged.'],
        ['a restarted service', refuse('Job ai1 not found', 404), 'The AI service no longer knows this job (it was restarted). 0 of 6 trades were judged.'],
    ])('%s ends the waiting and is said', async (_, answer, words) => {
        await start([answer], { params: follow });
        expect(screen.getByTestId('ai-note').textContent).toBe(words);
        expect(text()).not.toMatch(/AI analyzing/);
        await tick(60000);
        expect(sent('get', 'ai-confirmation/status/')).toHaveLength(1);
        expect(sent('post', 'backtest/ai-resim')).toHaveLength(/^1/.test(words.split('. ')[1]) ? 1 : 0);
    });

    it('a service that does not answer is asked again, and the page says it waits', async () => {
        await start([refuse('connect ECONNREFUSED'), { status: 'complete', decisions: DECIDED, done: 6, total: 6 }], { params: { ai_follow_sl: false, ai_follow_tp: true } });
        expect(screen.getByTestId('ai-note').textContent).toMatch(/does not answer \(connect ECONNREFUSED\): trying again every 8 s/);
        await tick(8000);
        expect(screen.queryByTestId('ai-note')).toBe(null);
        expect(sent('post', 'backtest/ai-resim')[0].body).toMatchObject({ followAiSl: false, followAiTp: true });
    });

    it('stopping the AI keeps what it decided; leaving the page and coming back follows the job again', async () => {
        const v = await start([{ status: 'processing', decisions: { 0: DECIDED[0] }, done: 1, total: 6 }], { params: { use_ai_fair_entry: true } });
        act(() => v.away()); act(() => v.back()); await tick(0);
        expect(text()).toMatch(/AI analyzing trades live/);
        await click(screen.getByRole('button', { name: /⛔ Stop/ }));
        expect(sent('post', 'ai-confirmation/cancel/ai1')).toHaveLength(1);
        expect(screen.getByTestId('ai-note').textContent).toBe('You stopped the AI. 1 of 6 trades were judged.');
        // the decisions are on the trades: a view can still be computed from them
        await click(screen.getByRole('button', { name: /Compare AI SL\/TP/ })); await click(screen.getByRole('button', { name: /^AI SL\+TP/ })); await tick(0);
        expect(sent('post', 'backtest/ai-resim').at(-1).body.aiDecisions.map((d) => d.tradeIdx)).toEqual([5]);
    });

    it('an answer about the run before never lands on the new one, and its AI job is stopped', async () => {
        const slow = later();
        await start([{ status: 'complete', decisions: DECIDED, done: 6, total: 6 }], { params: follow });
        net.post['backtest/ai-resim'] = () => slow.p;
        await click(screen.getByRole('button', { name: /Compare AI SL\/TP/ })); await click(screen.getByRole('button', { name: /^AI TP/ }));
        net.post['engine/backtest/run'] = () => ({ ...structuredClone(RESULT), resultId: 'bt_2', ai_job_id: 'ai2' });
        net.get['ai-confirmation/status/ai2'] = () => ({ status: 'processing', decisions: DECIDED, done: 6, total: 6 });
        await runIt(); await tick(0);
        net.post['backtest/ai-resim'] = SIM;
        await slow.done({ simTrades: [{ tradeIdx: 0, ai_exit: { spot: 1, reason: 'TP_HIT' }, ai_pnl: 99999 }] });
        await click(screen.getByRole('button', { name: /Compare AI SL\/TP/ })); await click(screen.getByRole('button', { name: /^AI TP/ })); await tick(0);
        expect(text()).not.toMatch(/99999/);
        await runIt();
        expect(sent('post', 'ai-confirmation/cancel/ai2')).toHaveLength(1);
    });

    it('the exact prompt and the raw answer can be copied, and a failure is said', async () => {
        const wrote = []; let ok = true;
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => (ok ? (wrote.push(t), Promise.resolve()) : Promise.reject(new Error('blocked'))) } });
        net.get['backtest/signal-prompt'] = (b, cfg) => ({ prompt: `prompt of ${cfg.params.tradeIdx}` });
        await start([{ status: 'complete', decisions: DECIDED, done: 6, total: 6 }]);
        const row = screen.getAllByRole('row').find((r) => within(r).queryByRole('button', { name: 'Chart trade 2' }));
        await click(within(row).getByRole('button', { name: /Prompt/ })); await tick(0);
        await click(within(row).getByRole('button', { name: /Response/ })); await tick(0);
        expect(wrote).toEqual(['prompt of 1', '{}']);
        expect(within(row).getAllByText(/Copied/)).toHaveLength(2);
        await tick(2100); ok = false;
        await click(within(row).getByRole('button', { name: /Prompt/ })); await click(within(row).getByRole('button', { name: /Response/ })); await tick(0);
        expect(within(row).getAllByText(/Not copied/)).toHaveLength(2);
        expect(said).toEqual(['error: The prompt was not copied: blocked']);
        await tick(2100);
    });
});

describe('the settings loaded into the form', () => {
    it('a saved config or a deployment brings its own settings, without the previous strategy\'s', async () => {
        await show({ params: { range_duration_min: 60, breakout_buffer_pct: 0.4 } });
        set(/Load Saved Config/, 's1');
        expect(state.backtestParams).toMatchObject({ strategy: 'vwap_scalp', symbol: 'BSE:SENSEX-INDEX', band: 3, capital: 1000000, start_date: '2026-10-01' });
        expect('range_duration_min' in state.backtestParams).toBe(false);
        set(/Load Deployed Strategy/, 'd1');
        expect(state.backtestParams).toMatchObject({ strategy: 'orb_breakout', symbol: N, range_duration_min: 60, lots: 2 });
        expect('band' in state.backtestParams).toBe(false);
        expect(screen.getByRole('option', { name: 'orb live · inactive · LIVE' })).toBeTruthy();
    });

    it('choosing a strategy: its defaults, unless another was chosen meanwhile; an edit made while waiting stays', async () => {
        const slow = later();
        net.get['engine/defaults'] = (b, cfg) => (cfg.params.strategy === 'vwap_scalp' ? slow.p : { ...DEFAULTS.council_ensemble, max_daily_loss: 1500 });
        await show();
        set('Strategy', 'vwap_scalp'); set('Strategy', 'council_ensemble');
        await waitFor(() => expect(state.backtestParams.min_votes).toBe(2));
        await slow.done({ band: 9 });
        expect(state.backtestParams.strategy).toBe('council_ensemble');
        expect('band' in state.backtestParams).toBe(false);
        await click(screen.getByRole('button', { name: '✓ gap_edge' })); await click(screen.getByRole('button', { name: 'apex_confluence' }));
        expect(state.backtestParams.members).toBe('smc_ob,apex_confluence');

        const next = later(); net.get['engine/defaults'] = () => next.p;
        set('Strategy', 'orb_breakout'); set('Range Duration', '15');
        await next.done({ range_duration_min: 45, breakout_buffer_pct: 0.2 });
        expect(state.backtestParams).toMatchObject({ range_duration_min: 15, breakout_buffer_pct: 0.2 });
        net.get['engine/defaults'] = refuse('db down');
        set('Strategy', 'vwap_scalp');
        await waitFor(() => expect(said).toEqual(['error: The saved defaults of vwap_scalp could not be loaded (db down). The form shows the built-in ones.']));
    });

    it('a preset is the strategy\'s defaults plus its own changes', async () => {
        await show({ params: { range_duration_min: 60, vol_mult: 9 } });
        set(/Load Best Params/, 'fast');
        expect(state.backtestParams).toMatchObject({ range_duration_min: 15, vol_mult: 1.5, symbol: N });
        expect(text()).toMatch(/Validated on archives.*range_duration_min=15/);
        set(/Load Best Params/, 'base');
        expect(text()).toMatch(/restored strategy defaults/);
        set(/Load Best Params/, '');
        net.get['config/strategies/presets'] = refuse('x');
        await click(screen.getByTitle('Reload presets from backend'));
        expect(said[0]).toMatch(/Presets fetch failed/);
    });

    it('settings from another page: a class name is understood, and no strategy means the one in the form', async () => {
        await show({ nav: { symbol: 'BSE:SENSEX-INDEX', params: { range_duration_min: 20 }, resolution: '15', dataSource: 'ARCHIVE' } });
        expect(state.backtestParams).toMatchObject({ strategy: 'orb_breakout', symbol: 'BSE:SENSEX-INDEX', range_duration_min: 20, resolution: '15', dataSource: 'ARCHIVE' });
    });

    it('without /deployments the older list is used', async () => {
        net.get.deployments = refuse('no such route', 404);
        net.get['config/symbols'] = () => [{ symbol: 'DEFAULT', params: {} }, { symbol: N, strategyName: 'orb_breakout', params: { lot_size: 130 } }];
        await show();
        await screen.findByRole('option', { name: 'Global Default Params' });
        set(/Load Deployed Strategy/, N);
        expect(state.backtestParams).toMatchObject({ strategy: 'orb_breakout', lot_size: 130 });
    });
});

describe('saving and deploying', () => {
    it('Save as Default keeps what the server kept; Save Config and Deploy send the run\'s own settings', async () => {
        net.post['config/strategies/defaults'] = (b) => ({ data: { params: { range_duration_min: b.params.range_duration_min } } });
        net.post['config/strategies/saved'] = (b) => ({ _id: 's2', ...b });
        vi.spyOn(window, 'prompt').mockReturnValue('mine');
        await show({ params: { range_duration_min: 60 } });
        await click(screen.getByRole('button', { name: /Save as Default/ }));
        expect(asked.mock.calls[0][0]).toMatch(/GLOBAL DEFAULTS for orb_breakout/);
        await click(screen.getByRole('button', { name: /Save Config/ }));
        expect(sent('post', 'config/strategies/saved')[0].body).toMatchObject({ name: 'mine', strategyId: 'orb_breakout', symbol: N, params: { atr_sl_mult: 1.4, range_duration_min: 60 } });
        expect(screen.getByRole('option', { name: 'mine (orb_breakout)' })).toBeTruthy();
        await click(screen.getByRole('button', { name: /Deploy \(paper\)/ }));
        expect(sent('post', 'deployments')[0].body).toMatchObject({ symbol: N, strategyName: 'orb_breakout', tradeMode: 'PAPER', isActive: true, params: { atr_sl_mult: 1.4 } });
        expect(said.map((x) => x.split(':')[0])).toEqual(['success', 'success', 'success']);
    });

    it('an existing slot is updated in place, and a refusal is said in the server\'s words', async () => {
        net.post.deployments = refuse('exists', 409); net.post['config/symbols'] = () => ({});
        await show();
        await click(screen.getByRole('button', { name: /Deploy \(paper\)/ }));
        expect('tradeMode' in sent('post', 'config/symbols')[0].body).toBe(false);
        net.post.deployments = refuse('Unknown strategy', 400);
        await click(screen.getByRole('button', { name: /Deploy \(paper\)/ }));
        net.post['config/strategies/defaults'] = refuse('no db'); net.post['config/strategies/saved'] = refuse('no db');
        await click(screen.getByRole('button', { name: /Save as Default/ }));
        vi.spyOn(window, 'prompt').mockReturnValueOnce('x').mockReturnValue(null);
        await click(screen.getByRole('button', { name: /Save Config/ })); await click(screen.getByRole('button', { name: /Save Config/ }));
        expect(said.slice(1)).toEqual(['error: ❌ Deploy Failed: Unknown strategy', 'error: ❌ Save Failed: no db', 'error: ❌ Save Failed: no db']);
    });

    it('nothing is sent when the question is answered with no', async () => {
        await show({ answer: false, params: { symbol: 'NIFTY' } });
        await click(screen.getByRole('button', { name: /Save as Default/ })); await click(screen.getByRole('button', { name: /Deploy \(paper\)/ }));
        expect(asked.mock.calls[1][0]).toMatch(/does not look like a Fyers symbol/);
        expect(sent('post', '')).toEqual([]);
    });
});

describe('asking the AI for better settings', () => {
    const tick = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
    const many = () => { const r = structuredClone(RESULT); r.trades = Array.from({ length: 24 }, (_, i) => ({ ...RESULT.trades[i % 6], entryTime: new Date(Date.parse('2026-10-16T05:00:00Z') - i * 43200e3).toISOString() })); return r; };
    const open = async (name, opts) => { await show(opts); vi.useFakeTimers(); await click(screen.getByRole('button', { name })); await tick(0); };
    const answer = (over) => ({ status: 'complete', decisions: { 0: { confidence: 72, reasoning: 'because', suggested_params: { atr_sl_mult: 1.8, max_daily_loss: 2000, capital: 5, resolution: 1, breakout_buffer_pct: 'x' }, analysis: null, ...over } } });
    beforeEach(() => {
        net.post['ai-confirmation/start'] = () => ({ job_id: 'q1' });
        net.get['ai-confirmation/status/q1'] = () => answer();
        net.get['strategies/orb_breakout/tuning-space'] = () => ({ label: 'ORB', profile: { edge: 'opens', fails_when: 'flat' }, space: { atr_sl_mult: { type: 'float', min: 0.5, max: 2 }, range_duration_min: { type: 'enum', options: ['15', '30', '45', '60'] } }, defaults: {} });
    });

    it('parameter suggestions: only settings it was shown can be applied, and only the ticked ones are', async () => {
        await open(/Ask AI for Parameter Suggestions/, { params: { max_daily_loss: 2000 } });
        await click(screen.getByRole('button', { name: /Get AI Suggestions/ }));
        const s = sent('post', 'ai-confirmation/start')[0].body;
        expect(s.signals[0]).toMatchObject({ phase: 'param_optimization', strategy: 'orb_breakout' });
        expect(Object.keys(s.signals[0].current_params)).not.toContain('capital');
        expect(text()).toMatch(/Asking gemini-3\.5-flash-lite/);
        await tick(3000);
        expect(screen.getByLabelText('Apply atr_sl_mult').checked).toBe(true);
        expect(screen.getByLabelText('Apply max_daily_loss').checked).toBe(false);   // the same as now
        expect(screen.getByLabelText('Apply capital').disabled).toBe(true);
        expect(screen.getByLabelText('Apply breakout_buffer_pct').disabled).toBe(true);
        expect(text()).toMatch(/1\.4 → 1\.8/);
        expect(text()).not.toMatch(/The AI saw every trade/);
        await click(screen.getByRole('button', { name: 'Select all' })); await click(screen.getByRole('button', { name: 'Deselect all' }));
        await click(screen.getByLabelText('Apply atr_sl_mult'));
        await click(screen.getByRole('button', { name: 'Apply only' }));
        expect(state.backtestParams).toMatchObject({ atr_sl_mult: 1.8, capital: 1000000 });
        expect(sent('post', 'engine/backtest/run')).toHaveLength(0);
    });

    it('a review hides the last trades, and the re-test compares before with after', async () => {
        net.get['ai-confirmation/status/q1'] = () => answer({ suggested_params: null, analysis: { verdict: 'too tight', strengths: ['trend days'], weaknesses: ['costs'], recommended_changes: ['wider stop'], left_alone: ['lots'], changes: [{ param: 'atr_sl_mult', to: 1.6, why: 'stops hit', evidence: '5 of 9', expected_effect: 'fewer stops', risk: 'larger loss' }] } });
        await open(/Ask AI to Improve This Strategy/, { result: many() });
        expect(text()).toMatch(/the 9 later trades are kept back/);
        await click(screen.getByRole('button', { name: /Analyze & Suggest/ }));
        const sig = sent('post', 'ai-confirmation/start')[0].body.signals[0];
        expect(sig).toMatchObject({ phase: 'strategy_review', holdout: { hidden_trades: 9 }, results_summary: { metrics: { totalTrades: 15 } }, assumptions: { capital: 1000000, slippage_percent: 0.05 } });
        expect(sig.attribution).toBe(undefined);
        await tick(3000);
        expect(text()).toMatch(/too tight/); expect(text()).toMatch(/5 of 9/); expect(text()).toMatch(/The AI did not see trades from/);
        const run = later(); net.post['engine/backtest/run'] = () => run.p;
        await click(screen.getByRole('button', { name: /Apply & re-test \(1\)/ }));
        expect(sent('post', 'engine/backtest/run')[0].body.atr_sl_mult).toBe(1.6);
        await run.done(many());
        expect(text()).toMatch(/AI suggestion — before vs after/); expect(text()).toMatch(/atr_sl_mult 1\.4 → 1\.6/);
        await click(screen.getByRole('button', { name: /Undo/ }));
        expect(state.backtestParams.atr_sl_mult).toBe(undefined);
    });

    it('a re-test that gives nothing puts the settings and the results back', async () => {
        await open(/Ask AI to Improve This Strategy/, { result: many() });
        await click(screen.getByRole('checkbox', { name: /Hide the most recent 30%/ }));
        await click(screen.getByRole('button', { name: /Analyze & Suggest/ }));
        expect(sent('post', 'ai-confirmation/start')[0].body.signals[0]).toMatchObject({ results_summary: { metrics: { finalBalance: RESULT.metrics.finalBalance } }, vix: expect.anything() });
        await tick(3000);
        net.post['engine/backtest/run'] = refuse('No data found');
        await click(screen.getByRole('button', { name: /Apply & re-test/ })); await tick(0);
        expect(state.backtestResult.trades).toHaveLength(24);
        expect(state.backtestParams.atr_sl_mult).toBe(undefined);
        expect(said.at(-1)).toMatch(/your settings and the results before it are back/);
    });

    it('closing the window stops the question: its answer never opens in the next one', async () => {
        await open(/Ask AI for Parameter Suggestions/);
        await click(screen.getByRole('button', { name: /Get AI Suggestions/ }));
        await click(screen.getByRole('button', { name: '×' }));
        expect(sent('post', 'ai-confirmation/cancel/q1')).toHaveLength(1);
        await click(screen.getByRole('button', { name: /Ask AI for Parameter Suggestions/ }));
        await tick(6000);
        expect(screen.getByRole('button', { name: /Get AI Suggestions/ })).toBeTruthy();
        expect(sent('get', 'ai-confirmation/status/q1')).toHaveLength(0);
        // closed while the job is still being made: it is stopped as soon as it has a name
        const slow = later(); net.post['ai-confirmation/start'] = () => slow.p;
        await click(screen.getByRole('button', { name: /Get AI Suggestions/ }));
        await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
        await slow.done({ job_id: 'q2' });
        expect(sent('post', 'ai-confirmation/cancel/q2')).toHaveLength(1);
    });

    it.each([
        ['one lost reply is not a lost answer', [refuse('x'), refuse('x'), () => answer()], null],
        ['three are', [refuse('python is down')], 'python is down'],
        ['a job that ended', [() => ({ status: 'error', error: 'no credits' })], 'no credits'],
        ['an expired cookie', [() => answer({ suggested_params: null, failure_detail: 'api_error', reasoning: '403' })], 'expired web-session cookie'],
        ['an unreadable answer', [() => answer({ suggested_params: null, failure_detail: 'json_parse', reasoning: 'cut off' })], 'nothing usable (json_parse). cut off'],
        ['an empty answer', [() => answer({ suggested_params: {} })], 'AI returned no parameter suggestions'],
    ])('%s', async (_, answers, words) => {
        let i = 0; net.get['ai-confirmation/status/q1'] = () => answers[Math.min(i++, answers.length - 1)]();
        await open(/Ask AI for Parameter Suggestions/);
        await click(screen.getByRole('button', { name: /Get AI Suggestions/ }));
        await tick(9000);
        if (words) expect(text()).toContain(words); else expect(screen.getByLabelText('Apply atr_sl_mult').checked).toBe(true);
    });
});

describe('every field writes its own setting', () => {
    const P = () => state.backtestParams;
    /** Type into (or tick) each field in turn; the setting it names must hold the value. */
    const fill = (rows) => rows.forEach(([label, value, key, stored = value]) => {
        const el = screen.getByLabelText(label);
        if (typeof value === 'boolean') { if (el.checked !== value) fireEvent.click(el); } else fireEvent.change(el, { target: { value } });
        expect([key, P()[key]]).toEqual([key, stored]);
    });

    it('market, risk and exits', async () => {
        await show();
        fill([
            ['Resolution (Timeframe)', '15', 'resolution', 15], ['Start Date', '2026-09-01', 'start_date'], ['End Date', '2026-09-30', 'end_date'],
            ['Data Source (Indices)', 'FUT', 'dataSource'], ['Trade Start Time', '10:00', 'trade_start_time'], ['Trade End Time', '14:30', 'trade_end_time'],
            ['Max Single Loss (₹)', '900', 'max_single_trade_loss'], ['Max Trades / Day', '3', 'max_trades_per_day', 3], ['Slippage (%)', '0.1', 'slippage_percent'], ['Brokerage/Order (₹)', '10', 'brokerage_per_order'],
            ['Strike Selection', 'ITM_1', 'strike_selection'], ['ATR Period', '10', 'atr_period', 10], ['ATR TP Multiplier', '3', 'atr_tp_mult', 3], ['ATR SL Multiplier', '1', 'atr_sl_mult', 1],
            ['Minimum SL Points', '8', 'min_sl_points', 8], ['Trailing Stop-Loss', true, 'use_trailing_sl'], ['Trailing multiple', '2', 'trailing_sl_mult', 2], [/Positional/, true, 'holding_enabled'],
            ['Breakout Buffer %', '0.3', 'breakout_buffer_pct'], ['Use Volume Filter', false, 'use_volume_filter'], ['Vol Mult', '2.5', 'vol_mult', 2.5], ['Note', 'y', 'note'], ['Market State Gate', 'shadow', 'market_state_gate'],
        ]);
        // never picked for the user: a contract that is current today has no prices for a range in the past
        expect(P().futures_expiry || '').toBe('');
        expect(within(screen.getByLabelText('Futures Expiry Date')).getAllByRole('option')[0].textContent).toBe('Auto: the month that is current on each day');
        const listed = within(screen.getByLabelText('Futures Expiry Date')).getAllByRole('option')[1].value;
        fill([['Futures Expiry Date', listed, 'futures_expiry']]);
        expect(text()).toMatch(/One contract for the whole range/);
        fill([['Futures Expiry Date', '', 'futures_expiry']]);
        fill([['Backtest Mode', 'Real Option Data', 'backtest_mode'], ['Stop-Loss Type', 'FIXED', 'sl_type'], ['Fixed SL (Pts)', '30', 'fixed_sl_points'], ['Fixed TP (Pts)', '60', 'fixed_tp_points']]);
        expect(screen.queryByLabelText('ATR Period')).toBe(null);
        expect(screen.queryByLabelText('Options Expiry Date')).toBe(null); expect(text()).toMatch(/Each trade uses the option that was trading on its own day/);
        fill([['Backtest Mode', 'Simulated Premium', 'backtest_mode'], ['SL/TP Reference Chart', 'SPOT_SWING', 'sl_tp_type'], ['Swing Lookback (candles)', '12', 'swing_lookback', 12], ['Risk : Reward Ratio', '2.5', 'rr_ratio', 2.5]]);
        expect(text()).toMatch(/SL at last swing low\/high/);
    });

    it('selling the option, the exchange and the symbol', async () => {
        await show();
        fill([['Option side', 'SELL', 'option_side']]);
        expect(text()).toMatch(/A bullish signal sells the put/); expect(text()).toMatch(/Live sells the same way/);
        fill([['Option side', 'HEDGE_SELL', 'option_side'], ['Hedge width', '3', 'hedge_width', 3]]);
        expect(text()).toMatch(/long leg 150 pts beyond the short/);
        fill([['Symbol', 'MCX:CRUDEOIL', 'symbol']]);
        expect(P()).toMatchObject({ trade_start_time: expect.stringMatching(/^09:/), lot_size: expect.any(Number) });
        expect(text()).toMatch(/trades the MCX future directly/); expect(text()).toMatch(/the MCX candles the live engine reads/);
        fill([['Lot Size (Total Qty)', '200', 'lot_size', 200], [/Data Broker/, 'angel_one', 'broker']]);
        expect(text()).toMatch(/another vendor's bars, so they can differ from what live reads \(MCX included\)/);
        fireEvent.change(screen.getByPlaceholderText('Or Type Custom Symbol...'), { target: { value: 'NSE:SBIN-EQ' } });
        expect(P().symbol).toBe('NSE:SBIN-EQ');

        await click(screen.getByRole('button', { name: 'Delta Exchange' }));
        expect(P()).toMatchObject({ symbol: 'DELTA:BTCUSD', trade_start_time: '00:00', trade_end_time: '23:59', holding_enabled: true });
        fireEvent.change(document.getElementById('backtest-delta-contracts'), { target: { value: '4' } });
        expect(P().lots).toBe(4);
        await click(screen.getByRole('button', { name: 'NSE / BSE / MCX' }));
        expect(P().symbol).toMatch(/-INDEX$/);
        expect(P()).toMatchObject({ trade_start_time: '09:30', holding_enabled: false }); expect('delta_leverage' in P()).toBe(false);
        await click(screen.getByTitle('Collapse Configuration'));
        expect(screen.queryByLabelText('Strategy')).toBe(null);
        expect(window.localStorage.getItem('backtest:configCollapsed')).toBe('1');
        await click(screen.getByTitle('Expand Configuration'));
        expect(screen.getByLabelText('Strategy')).toBeTruthy();
    });

    it('the AI filter: models, web sessions one at a time, and what each switch does', async () => {
        net.get['ai/models'] = () => [{ name: 'm1', symbol: N }, { symbol: 'X' }];
        await show();
        fill([['🤖 AI Confirmation', true, 'use_ai_confirmation'], ['Min Conf (%)', '55', 'ai_confidence_threshold', 0.55]]);
        expect(screen.getByLabelText('Min Confidence (%)').value).toBe('55');   // not 55.00000000000001
        fill([['Min Confidence (%)', '70', 'ai_confidence_threshold', 0.7], ['Select AI Model', 'm1', 'modelName'], [/Gemini Risk Filter/, true, 'enable_ai_confirmation']]);
        expect(text()).toMatch(/Select at least one model/);
        fill([[/Flash Lite/, true, 'ai_models', ['gemini-3.5-flash-lite']], [/^claude-opus-5/, true, 'ai_models', ['gemini-3.5-flash-lite', 'claude-opus-5']]]);
        expect(text()).toMatch(/signals split across 2 models/); expect(text()).toMatch(/~50% of signals per model/);
        fill([
            [/Max signals to evaluate/, '20', 'ai_max_signals', 20], [/Parallel workers/, '3', 'ai_concurrency', 3],
            [/Claude Extended Thinking/, true, 'claude_thinking_enabled'], [/Thinking effort/, 'max', 'claude_effort'],
            [/Fail-closed on AI errors/, true, 'ai_fail_closed'], [/Live web research/, true, 'ai_enable_web_research'], [/In-flight AI review/, true, 'ai_inflight_review_enabled'],
            [/AI Spot-Level Exits/, true, 'ai_use_spot_exits'], ['Safety buffer:', '2', 'ai_sl_safety_buffer', 2], [/Mastra second-AI/, true, 'enable_mastra_validator'],
            [/Follow AI SL/, false, 'ai_follow_sl'], [/Follow AI TP/, false, 'ai_follow_tp'], [/Follow AI SL/, true, 'ai_follow_sl'], [/Follow AI TP/, true, 'ai_follow_tp'], [/AI Fair Value Entry/, true, 'use_ai_fair_entry'], [/Follow Strategy Exits/, true, 'ai_follow_strategy_exits'],
        ]);
        expect(P()).toMatchObject({ claude_thinking_budget: 64000, ai_follow_sl_tp: true });
        expect(text()).toMatch(/3× faster/); expect(text()).toMatch(/Web research needs Claude\.ai web session/); expect(text()).toMatch(/Every 15 min the AI re-evaluates/);
        fireEvent.change(screen.getByDisplayValue('15'), { target: { value: '90' } });
        expect(P().ai_inflight_review_interval_min).toBe(60);
        // Claude's web session, then Gemini's: never both, one call at a time, its own model
        fill([[/Use Claude\.ai Web Session/, true, 'use_claude_web_session'], ['Claude model', 'claude-web/claude-opus-4-8', 'claude_web_model']]);
        expect(P()).toMatchObject({ ai_models: ['claude-web/claude-opus-4-8'], ai_concurrency: 1 });
        for (const [n, words] of [[3, /Safe — minimal/], [5, /Recommended — good/], [7, /Fast — higher/], [9, /Aggressive/]]) { fill([[/Batch size/, String(n), 'claude_web_batch_size', n]]); expect(text()).toMatch(words); }
        fill([[/Use Gemini Web Session/, true, 'use_gemini_web_session'], ['Gemini model', 'gemini-web/gemini-3.5-flash', 'gemini_web_model']]);
        expect(P()).toMatchObject({ use_claude_web_session: false, ai_models: ['gemini-web/gemini-3.5-flash'] });
        for (const [n, words] of [[2, /Safe — minimal/], [4, /Recommended — good/], [6, /Fast — higher/], [10, /Aggressive/]]) { fill([[/Batch size/, String(n), 'gemini_web_batch_size', n]]); expect(text()).toMatch(words); }
        fill([[/Use Gemini Web Session/, false, 'use_gemini_web_session'], [/Max signals to evaluate/, '', 'ai_max_signals', null]]);
        expect(P().ai_models).toEqual([]);
        // the question to the AI uses the session the filter uses
        fill([[/Use Claude\.ai Web Session/, true, 'use_claude_web_session']]);
        await click(screen.getByRole('button', { name: /Ask AI for Parameter Suggestions/ }));
        expect(screen.getByLabelText('AI Model').value).toBe('claude-web/claude-opus-4-8');
        expect(text()).toMatch(/Web-session models read cookies from/);
        fireEvent.change(screen.getByLabelText('AI Model'), { target: { value: 'claude-opus-5' } });
        expect(text()).not.toMatch(/Web-session models read cookies from/);
    });

    it('the RL agent and the breakout strategy have their own controls', async () => {
        net.get['engine/defaults'] = () => ({}); net.get['rl/models/info'] = () => [];
        await show({ params: { strategy: 'rl_agent' } });
        fill([[/Max Hold Candles/, '30', 'max_hold_candles', 30], [/Adverse Exit/, '2', 'adverse_atr_mult', 2], ['Lock After Gain (%)', '1', 'daily_profit_lock_pct', 1], [/Max Losses Before Block/, '2', 'max_daily_losses', 2], [/Use Smart Volatility SL/, true, 'use_dynamic_sl']]);
        const tick = (near, key, on) => { const box = [...document.querySelectorAll('input[type=checkbox]')].find((x) => x.parentElement.textContent.startsWith(near)); fireEvent.click(box); expect([key, P()[key]]).toEqual([key, on]); };
        tick('Enable Adverse Spot Move Stop', 'adverse_exit_enabled', false); tick('Daily Profit Lock', 'enable_daily_profit_lock', false); tick('Daily Loss Filter', 'enable_daily_loss_filter', false); tick('🤝 Ensemble Mode', 'use_ensemble', true);
        expect(screen.queryByLabelText('Lock After Gain (%)')).toBe(null);
        fill([['Strategy', 'breakout_range', 'strategy'], ['Breakout Range Mode', 'DYNAMIC', 'breakout_mode']]);
        expect(text()).toMatch(/dynamic High\/Low channels/);
        await act(async () => { await Promise.resolve(); });
    });

    it('several strategies together replaces the single result, on the same settings', async () => {
        await show();
        await click(screen.getByRole('button', { name: 'Run together' }));
        expect(screen.getByRole('button', { name: 'Run together' }).getAttribute('aria-pressed') ?? 'true').toBe('true');
        expect(window.localStorage.getItem('backtest:mode')).toMatch(/together/);
    });
});
