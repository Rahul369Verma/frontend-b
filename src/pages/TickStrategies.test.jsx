/** Live Tick Strategies (30-Dec-2026): deploy and edit, the engine's switches, recordings and replays, and what is said when something fails. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const sock = vi.hoisted(() => ({ on: {}, off: 0 }));
vi.mock('axios', () => { const api = { isCancel: () => false }; for (const m of ['get', 'post', 'put', 'delete']) api[m] = vi.fn(); return { default: api, ...api }; });
vi.mock('socket.io-client', () => ({ io: () => ({ on: (k, f) => { sock.on[k] = f; }, disconnect: () => { sock.off++; } }) }));
vi.mock('../utils/expiryUtils', () => ({ fetchExpiriesForSymbol: vi.fn(async () => [{ date: '2026-11-24', label: 'Nov', isPast: true }, { date: '2026-12-29', label: 'Dec' }, { date: '2027-01-26', label: 'Jan' }]) }));
import axios from 'axios';
import { fetchExpiriesForSymbol } from '../utils/expiryUtils';
import TickStrategies from './TickStrategies.jsx';
import ConfirmProvider from '../components/ConfirmDialog.jsx';
import Toaster from '../components/Toast.jsx';
import { TICK } from './tick.fixture.js';

const copy = (x) => JSON.parse(JSON.stringify(x));
const fail = (error, status = 500, more = {}) => Object.assign(new Error('Request failed'), { response: { status, data: { error, ...more } } });
const refuse = (...a) => () => { throw fail(...a); };
const S = (id, o = {}) => ({ _id: id, name: `Strat ${id}`, strategyType: 'vwap_reversion', symbol: 'NSE:BANKNIFTY27JANFUT', params: { entry_threshold_pct: 0.4 }, isActive: false, ...o });
const engine = (o = {}) => ({ marketOpen: true, exchange: 'NSE', sessionClosesAt: '2026-12-30T10:00:00Z', dailyNetPnl: -1500, dailyLossLimit: 5000, dailyEntries: 3, maxEntriesPerSession: 40, ...o });
const D = { dailyLossLimit: 100000, maxEntriesPerDay: 50 };
const L = (saved = {}) => ({ values: { ...D, ...Object.fromEntries(Object.entries(saved).filter(([, v]) => v != null)) }, saved: { dailyLossLimit: null, maxEntriesPerDay: null, ...saved }, defaults: D });
const R = (id, o = {}) => ({ _id: id, name: `Rec ${id}`, status: 'STOPPED', symbols: ['NSE:A', 'NSE:B', 'NSE:C', 'NSE:D'], tickCount: 12000, sizeBytesEstimate: 3e6, startedAt: '2026-12-29T04:00:00Z', stoppedAt: '2026-12-29T05:02:00Z', ...o });
let net, calls, list;
beforeEach(() => {
    localStorage.clear(); calls = []; sock.on = {};
    list = { strategies: [S('s1'), S('s2', { isActive: true })], snapshot: { totals: { strategyCount: 2, activeCount: 1, openPositions: 1 }, engine: engine(), events: [], strategies: [] } };
    net = { 'get tick-strategies': () => copy(list), 'get tick-strategies/types': { types: TICK.types }, 'get tick-strategies/trades?limit=25': { trades: [], total: 0 }, 'get tick-recordings': { recordings: [R('r1')] }, 'get tick-strategies/limits': { limits: L() } };
    for (const m of ['get', 'post', 'put', 'delete']) axios[m].mockImplementation(async (url, a, b) => { const path = `${m} ${url.replace(/^.*?\/api\//, '')}`; calls.push([path, a, b]); const x = net[path] ?? {}; return { data: typeof x === 'function' ? await x(a, b) : copy(x) }; });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const settle = () => act(async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); });
const show = async () => { render(<MemoryRouter><ConfirmProvider><TickStrategies /></ConfirmProvider><Toaster /></MemoryRouter>); await settle(); };
const press = async (name, nth = 0) => { fireEvent.click(typeof name === 'object' && name.nodeType ? name : screen.getAllByRole('button', { name })[nth]); await settle(); };
const set = async (label, value) => { fireEvent.change(screen.getByLabelText(label), { target: { value } }); await settle(); };
const confirm = async (name, typed) => { const d = within(screen.getByRole('dialog')); if (typed) fireEvent.change(d.getByRole('textbox'), { target: { value: typed } }); fireEvent.click(d.getByRole('button', { name })); await settle(); };
const text = () => document.body.textContent;
const sent = (path) => calls.filter(([k]) => k === path).map(([, b]) => b);

describe('Strategies', () => {
    it('one that could not be read is said, never shown as "none yet"', async () => {
        const ok = net['get tick-strategies']; net['get tick-strategies'] = refuse('database is slow'); await show(); expect(screen.getByRole('alert').textContent).toContain('database is slow'); expect(text()).not.toContain('No tick strategies yet');
        net['get tick-strategies'] = ok; await press('Try again'); expect(text()).toContain('Strat s1'); expect(text()).not.toContain('could not be read'); expect(text()).toContain('auto-halt at -₹5,000'); expect(text()).toContain('3/40 entries today');
    });
    it('a new one: its type, contract and preset; numbers are sent as numbers; a refusal names the setting', async () => {
        await show(); await press(/New Tick Strategy/); await press('Deploy (paused)'); expect(text()).toContain('Name, type, and symbol are required');
        await set('Strategy Type', 'aggressor_delta'); await set('Strategy Type', 'vwap_reversion'); await set('Name', 'Mine'); await set('Data Source', 'FUT'); expect(screen.getByLabelText(/^Resolved Symbol/).value).toBe('NSE:BANKNIFTY26DECFUT'); await set('Futures Expiry Date', '2027-01-26'); expect(screen.getByLabelText(/^Resolved Symbol/).value).toBe('NSE:BANKNIFTY27JANFUT');
        const p = TICK.types.vwap_reversion.presets[1]; await set('Tuning Preset', p.id); expect(text()).toContain(p.description); await set('sl extension points', '2.50'); expect(screen.getByLabelText('Tuning Preset').value).toBe('');
        await set('quantity', 'two'); await press('Deploy (paused)'); expect(text()).toContain('quantity: "two" is not a number'); expect(sent('post tick-strategies')).toHaveLength(0); await set('quantity', '');
        net['post tick-strategies'] = refuse('param validation failed', 400, { details: ['max_hold_seconds: 9999s is suspiciously large'] }); await press('Deploy (paused)'); expect(text()).toContain('param validation failed: max_hold_seconds: 9999s');
        net['post tick-strategies'] = {}; await press('Deploy (paused)'); const b = sent('post tick-strategies').at(-1); expect(b).toMatchObject({ name: 'Mine', symbol: 'NSE:BANKNIFTY27JANFUT', isActive: false }); expect(b.params.sl_extension_points).toBe(2.5); expect('quantity' in b.params).toBe(false); expect(screen.queryByLabelText('Name')).toBeNull();
    });
    it('editing keeps the strategy on its own contract, also when that one is no longer listed', async () => {
        await show(); await press('Edit'); expect(screen.getByLabelText('Futures Expiry Date').value).toBe('2027-01-26'); expect(screen.getByLabelText(/^Resolved Symbol/).value).toBe('NSE:BANKNIFTY27JANFUT'); await press('Save Changes'); const b = sent('put tick-strategies/s1')[0]; expect(b.symbol).toBe('NSE:BANKNIFTY27JANFUT'); expect(b.params.entry_threshold_pct).toBe(0.4); expect('savedSymbol' in b).toBe(false);
        list.strategies = [S('s1', { symbol: 'NSE:BANKNIFTY26OCTFUT' })]; cleanup(); await show(); await press('Edit'); expect(screen.getByLabelText('Futures Expiry Date').value).toBe(''); expect(screen.getByLabelText(/^Resolved Symbol/).value).toBe('NSE:BANKNIFTY26OCTFUT'); fetchExpiriesForSymbol.mockRejectedValueOnce(new Error('offline')); await set('Underlying', 'NSE:NIFTY50-INDEX'); await set('Data Source', 'SPOT'); expect(screen.getByLabelText(/^Resolved Symbol/).value).toBe('NSE:NIFTY50-INDEX');
        fireEvent.keyDown(document, { key: 'Escape' }); fireEvent.keyDown(window, { key: 'Escape' }); await settle(); expect(screen.queryByLabelText('Name')).toBeNull();
    });
    it('start, pause and delete; one that failed goes back and says why', async () => {
        await show(); await press('Activate strategy'); expect(sent('post tick-strategies/s1/toggle')).toEqual([{ isActive: true }]);
        net['post tick-strategies/s1/toggle'] = refuse('engine is paused', 409); await press('Activate strategy'); expect(text()).toContain('Toggle failed: engine is paused'); expect(screen.getAllByRole('button', { name: 'Activate strategy' })).toHaveLength(1);
        net['delete tick-strategies/s1'] = refuse('in use'); await press('Delete'); await confirm('Delete strategy'); expect(text()).toContain('Delete failed: in use'); expect(text()).toContain('Strat s1');
    });
    it('the cards, events and trades live, from the socket too', async () => {
        const at = '2026-12-30T05:00:00Z', pos = { tickTradeId: 't1', direction: 'LONG', entryPrice: 50000, currentLtp: 50010, holdMs: 4200, unrealizedPoints: 9.5, unrealizedOption: { net_pnl: -120, gross_pnl: 70, charges: { total: 60 }, slippage_cost: 130 } };
        net['get tick-strategies/trades?limit=25'] = { total: 40, trades: [{ _id: 't1', status: 'OPEN', entryTime: at, strategyName: 'Strat s2', symbol: 'X', direction: 'LONG', entryPrice: 50000, pnlPoints: 0 }, { _id: 't2', status: 'CLOSED', entryTime: at, strategyName: 'Strat s2', symbol: 'X', direction: 'SHORT', entryPrice: 10, exitPrice: 8, pnlPoints: 2, holdMs: 1500, option_estimate: { net_pnl: -55.4, gross_pnl: 5, charges: { total: 40 }, slippage_cost: 20 } }, { _id: 't3', status: 'CLOSED', entryTime: at, strategyName: 'old', symbol: 'X', direction: 'LONG', entryPrice: 10, exitPrice: 11, pnlPoints: 1 }] };
        await show(); expect(text()).toContain('latest 3 of 40'); expect(text()).toContain('🔴 Listening to ticks'); const ev = (id, kind, o) => ({ id, kind, strategyName: 'Strat s2', symbol: 'X', time: at, reason: `why ${id}`, ...o });
        const health = { ticksPerSec: 0, totalTicks: 100, ticksWithVol: 0 }; const snap = (h, o = {}) => ({ snapshot: { ...list.snapshot, strategies: [{ _id: 's2', health: h, stats: { totalTrades: 4, wins: 3, winsNet: 1, totalPnl: 422.5, totalPoints: 6.5, optionNetPnl: -300 }, openPosition: pos, errors: { total: 2, consecutive: 1, lastMessage: 'x' } }], events: [ev(1, 'ENTRY', { direction: 'LONG', entryPrice: 5 }), ev(2, 'EXIT', { direction: 'SHORT', entryPrice: 5, exitPrice: 4, pnl: 65, pnlPoints: 1, holdMs: 900 }), ev(3, 'WARNING'), ev(4, 'STREAM_HEALTHY'), ev(5, 'STREAM_STALE'), ev(6, 'OTHER')], ...o } });
        await act(async () => { sock.on.tick_strategy_event(snap(health)); }); for (const w of ['(stale)', 'no volume — wrong symbol?', '+9.50 pts (live)'.slice(0, 9), '50010.00 *', '-120', '-55', 'why 3', '5.00 → 4.00 · +1.00 pts · 0.9s', '2 errs (1 streak)', '25%', '4.2s']) expect(text()).toContain(w);
        await act(async () => { sock.on.tick_strategy_event(snap({ ...health, ticksPerSec: 7, ticksWithVol: 90 })); }); expect(text()).toContain('90% w/vol'); expect(text()).toContain('🟢');
        await act(async () => { sock.on.tick_strategy_event(snap(health, { engine: engine({ marketOpen: false, nextSessionAt: '2026-12-31T03:45:00Z' }) })); }); expect(text()).toContain('Closed — next open'); expect(text()).toContain('(market closed)'); cleanup(); expect(sock.off).toBeGreaterThan(0);
    });
});

describe('The engine\'s switches', () => {
    it('halt, resume and kill ask first, and say what failed', async () => {
        await show(); vi.stubGlobal('prompt', () => null); await press('Halt'); await press('KILL ALL'); expect(calls.some(([k]) => /^post/.test(k))).toBe(false);
        vi.stubGlobal('prompt', () => 'too wild'); net['post tick-strategies/halt'] = () => { list.snapshot.engine = engine({ halted: true, haltActor: 'me', haltReason: 'too wild', haltAt: '2026-12-30T05:00:00Z' }); return {}; }; await press('Halt'); expect(text()).toContain('HALTED'); expect(text()).toContain('too wild');
        net['post tick-strategies/resume'] = refuse('daily loss reached', 409); await press('Resume Engine'); await confirm(/^(OK|Confirm|Yes|Continue)/); expect(text()).toContain('Resume failed: daily loss reached');
        net['post tick-strategies/kill-all'] = { closed: 1 }; await press('KILL ALL'); await confirm('Kill all positions', 'KILL'); expect(sent('post tick-strategies/kill-all')).toEqual([{ reason: 'too wild', actor: 'operator' }]); expect(text()).toContain('Closed 1 position(s)');
    });
    it('pause stays until started here; a pause state that could not be read is said', async () => {
        vi.stubGlobal('prompt', () => 'load'); await show(); net['post tick-strategies/power'] = ({ enabled }) => { list.snapshot.engine = engine(enabled ? {} : { paused: true, halted: true, pausedBy: 'me', pausedReason: 'load', pausedAt: '2026-12-30T05:00:00Z' }); return { positionsClosed: 1 }; };
        await press('Pause Engine'); await confirm('Pause engine'); expect(text()).toContain('is PAUSED'); expect(text()).not.toContain('HALTED'); expect(screen.queryByRole('button', { name: 'KILL ALL' })).toBeNull(); await press('Start Engine'); expect(sent('post tick-strategies/power').map((b) => b.enabled)).toEqual([false, true]);
        list.snapshot.engine = engine({ pauseCheckFailed: true }); cleanup(); await show(); expect(text()).toContain('pause state unknown'); net['post tick-strategies/power'] = refuse('no database'); await press('Start Engine'); expect(text()).toContain('Resume failed: no database');
    });
});

describe('Day limits', () => {
    const box = (name) => screen.getByLabelText(name);
    const type = async (name, value) => { fireEvent.change(box(name), { target: { value } }); fireEvent.blur(box(name)); await settle(); };
    const part = () => screen.getByRole('region', { name: 'Day limits' }).textContent;
    it('shows what is in force and whose it is; a change is saved, and the page is read again', async () => {
        await show(); expect([box('Daily loss limit in rupees').value, box('Entries a day').value]).toEqual(['100000', '50']); expect(part().match(/default/g)).toHaveLength(2); expect(part()).toContain('Today: -₹1,500'); expect(part()).toContain('Today: 3.'); expect(screen.queryByRole('button', { name: 'use the default' })).toBeNull();
        let saved = {}; net['put tick-strategies/limits'] = ({ actor, ...b }) => { expect(actor).toBe('operator'); saved = { ...saved, ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v == null ? null : Number(v)])) }; list.snapshot.engine = engine({ dailyLossLimit: L(saved).values.dailyLossLimit }); return { limits: L(saved), resumed: b.dailyLossLimit === '250000' }; };
        await type('Daily loss limit in rupees', '250000'); expect(sent('put tick-strategies/limits')).toEqual([{ dailyLossLimit: '250000', actor: 'operator' }]); expect(text()).toContain('Daily loss limit: ₹2,50,000. The halt it had caused is lifted.'); expect(part()).toContain('yours · default ₹1,00,000'); expect(text()).toContain('auto-halt at -₹2,50,000');
        await type('Entries a day', '0'); expect(text()).toContain('Entries a day: no limit.'); expect(part()).toContain('No limit: a strategy that keeps firing pays charges'); expect(part()).toContain('yours · default 50 entries');
        await type('Daily loss limit in rupees', '0'); expect(part()).toContain('No limit: a bad day goes on losing');
        await press('use the default'); expect(sent('put tick-strategies/limits').at(-1)).toEqual({ dailyLossLimit: null, actor: 'operator' }); expect(box('Daily loss limit in rupees').value).toBe('100000');
        await press('use the default'); expect(box('Entries a day').value).toBe('50'); expect(screen.queryByRole('button', { name: 'use the default' })).toBeNull();
        const n = sent('put tick-strategies/limits').length; await type('Entries a day', '50'); await type('Entries a day', ''); expect(sent('put tick-strategies/limits')).toHaveLength(n);
    });
    it('a refusal is said and the old number stays; limits that could not be read are never shown as numbers', async () => {
        await show(); net['put tick-strategies/limits'] = refuse('Entries a day must be a whole number. 0 = no limit.', 400); await type('Entries a day', '2.5'); expect(text()).toContain('Not saved: Entries a day must be a whole number'); expect(box('Entries a day').value).toBe('50');
        cleanup(); net['get tick-strategies/limits'] = refuse('database is slow'); await show(); expect(part()).toContain('could not be read: database is slow'); expect(screen.queryByLabelText('Entries a day')).toBeNull();
        net['get tick-strategies/limits'] = {}; await press('Try again'); expect(part()).toContain('did not answer with them'); net['get tick-strategies/limits'] = { limits: L({ maxEntriesPerDay: 80 }) }; await press('Try again'); expect(box('Entries a day').value).toBe('80'); expect(part()).not.toContain('could not be read');
    });
    it('a halt by a limit says when it ends and what lifts it; one by hand does not', async () => {
        list.snapshot.engine = engine({ halted: true, haltByLimit: true, haltActor: 'auto', haltReason: 'daily_loss_breached' }); await show(); expect(text()).toContain('ends by itself at 09:15 on the next trading day, or at once when you raise the limit');
        list.snapshot.engine = engine({ halted: true, haltByLimit: false, haltActor: 'me', haltReason: 'news' }); cleanup(); await show(); expect(text()).toContain('HALTED'); expect(text()).not.toContain('ends by itself');
    });
});

describe('Recordings', () => {
    it('a server without them hides the section', async () => { net['get tick-recordings'] = refuse('x', 404); await show(); expect(text()).not.toContain('Tick Recordings'); });
    it('start one: symbols are picked one at a time, and its limits are said', async () => {
        await show(); await press(/New Recording/); await press('Start Recording'); expect(text()).toContain('Name is required'); await set('Name', 'Open hour'); await press('Start Recording'); expect(text()).toContain('Pick at least one symbol');
        const sel = () => screen.getAllByRole('combobox').slice(-3); fireEvent.change(sel()[0], { target: { value: 'NSE:NIFTY50-INDEX' } }); if (!sel()[0].value) fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'NSE:NIFTY50-INDEX' } }); await settle(); expect(text()).toContain('Will add: NSE:NIFTY26DECFUT'); await press('+ Add'); expect(screen.getByRole('button', { name: 'Remove NSE:NIFTY26DECFUT' })).toBeTruthy();
        await set('Auto-Stop Minutes (optional)', '9999'); await press('Start Recording'); expect(text()).toContain('between 1 and 1440'); await set('Auto-Stop Minutes (optional)', '60');
        net['post tick-recordings/start'] = refuse('disk is full'); await press('Start Recording'); expect(text()).toContain('disk is full'); net['post tick-recordings/start'] = {}; await press('Start Recording'); expect(sent('post tick-recordings/start').at(-1)).toEqual({ name: 'Open hour', symbols: ['NSE:NIFTY26DECFUT'], autoStopMinutes: 60 }); expect(screen.queryByText('New Tick Recording')).toBeNull();
    });
    it('stop, sample and delete; the sample is read once, however the recording grows', async () => {
        vi.useFakeTimers(); let n = 5000; net['get tick-recordings'] = () => ({ recordings: [R('r1', { status: 'RECORDING', stoppedAt: null, tickCount: n++, autoStopMinutes: 30, errorMessage: 'gap' })] }); await show(); for (const w of ['RECORDING', '+1 more', 'auto-stop 30m', 'gap', '2.9 MB']) expect(text()).toContain(w);
        net['get tick-recordings/r1/sample?limit=100'] = { ticks: [{ recordingId: 'r1', sequence: 1, symbol: 'NSE:A', receivedAt: '2026-12-29T04:00:00Z', ltp: 100.5, vol: 1200, bid_price: 100, ask_price: 101, tot_buy_qty: 5000, tot_sell_qty: null }] };
        await press('Sample first 100 ticks'); expect(text()).toContain('100.50'); expect(text()).toContain('5,000 / —'); await act(async () => { await vi.advanceTimersByTimeAsync(9500); }); const samples = () => calls.filter(([k]) => /sample/.test(k)).map(([k]) => k); expect(samples()).toHaveLength(1);
        await press('Load 100 more'); expect(samples().at(-1)).toContain('limit=200'); expect(text()).toContain('No ticks.'); await press('Close');
        net['post tick-recordings/r1/stop'] = refuse('already stopped'); await press('Stop recording'); expect(text()).toContain('Stop failed: already stopped');
        net['get tick-recordings'] = { recordings: [R('r1')] }; net['post tick-recordings/r1/stop'] = {}; await press('Stop recording'); expect(text()).toContain('1h 02m'); net['delete tick-recordings/r1'] = refuse('replay running'); await press('Delete recording'); await confirm('Delete recording'); expect(text()).toContain('Delete failed: replay running'); expect(text()).toContain('Rec r1');
    });
    it('a replay: one run, many ranked, a cancel and a refusal', async () => {
        const run = (i, netPnl) => ({ runIndex: i, params: { a: i }, stats: { totalTrades: 4, winningTrades: 3, netPnl, avgTradePnl: netPnl / 4, maxDrawdown: -5, avgHoldMs: 65000 }, trades: [{ symbol: 'X', direction: 'LONG', entryPrice: 1, exitPrice: 2, pnlPoints: 1, holdMs: 5000, entryReason: 'in', exitReason: `out ${i}` }] });
        await show(); await press('Replay against a strategy'); await set(/^tp fraction/, '-1'); await press('Run Replay'); expect(text()).toContain('must be non-negative'); await set('Tuning Preset', TICK.types.vwap_reversion.presets[2].id);
        net['post tick-recordings/r1/replay'] = { result: { recordingName: 'Rec r1', strategyType: 'vwap_reversion', ticksProcessed: 12000, elapsedMs: 1500, warnings: ['clock went back'], runs: [run(0, 12.5)], bestRun: 0 } }; await press('Run Replay'); for (const w of ['12,000 ticks processed in 1.50s', 'clock went back', '+12.50', '75%', 'in → out 0']) expect(text()).toContain(w); await press('Close');
        await press('Replay against a strategy'); await press(/^Optimizer/); await set(/^Number of Trials/, '99'); await press('Run Replay'); expect(text()).toContain('must be 1..50'); await set(/^Number of Trials/, '3'); net['post tick-recordings/r1/replay'] = { result: { runs: [run(0, -4), run(1, 9), run(2, 1)], bestRun: 1 } }; await press('Run Replay');
        expect(sent('post tick-recordings/r1/replay').at(-1).optimizerCount).toBe(3); expect(text()).toContain('Leaderboard (3 trials)'); expect(text()).toContain('Run #1 — params:'); await press('Hide'); expect(text()).not.toContain('— params:'); await press('View', 2); expect(text()).toContain('Run #0 — params:'); await press('Close');
        await press('Replay against a strategy'); net['post tick-recordings/r1/replay'] = (b, { signal }) => new Promise((_, no) => { signal.addEventListener('abort', () => no(Object.assign(new Error('canceled'), { code: 'ERR_CANCELED' }))); }); await press('Run Replay'); expect(text()).toContain('Running replay'); await press('Cancel'); expect(text()).toContain('Replay cancelled.');
        net['post tick-recordings/r1/replay'] = refuse('recording is empty', 422); await press('Run Replay'); expect(text()).toContain('recording is empty');
        let asked; net['post tick-recordings/r1/replay'] = (b, { signal }) => { asked = signal; return new Promise(() => {}); }; await press('Run Replay'); expect(asked.aborted).toBe(false); cleanup(); expect(asked.aborted).toBe(true);      // closed: the server need not go on
    });
});
