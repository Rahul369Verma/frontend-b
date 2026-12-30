/**
 * The Dashboard as a live page (31-Dec-2026): numbers that are old, missing or not known say so, each position card shows
 * what is really held, and the activity feed and the option chain say why they are empty.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, within, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const net = vi.hoisted(() => ({ get: {}, gets: [], posts: [], answer: {}, on: {}, sent: [] }));
vi.mock('axios', () => {
    const get = vi.fn((url, o) => {
        const u = String(url).replace(/^.*\/api\//, ''); net.gets.push([u, o?.params]);
        const a = net.get[u]; return typeof a === 'function' ? a(o?.params) : Promise.resolve({ data: a ?? [] });
    });
    const post = vi.fn((url, body) => { const u = String(url).replace(/^.*\/api\//, ''); net.posts.push([u, body]); return net.answer[u] ? net.answer[u](body) : Promise.resolve({ data: { success: true } }); });
    const none = () => Promise.resolve({ data: [] });
    const api = { get, post, put: vi.fn(none), delete: vi.fn(none), patch: vi.fn(none), defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } } };
    api.create = () => api;
    return { default: api, ...api };
});
vi.mock('socket.io-client', () => { const io = () => ({ on: (k, f) => { net.on[k] = f; }, off: vi.fn(), emit: (k) => net.sent.push(k), disconnect: vi.fn() }); return { io, default: io }; });
const said = vi.hoisted(() => []);
vi.mock('../components/toastStore.js', async (orig) => { const real = await orig(); const t = (m) => said.push(m); return { ...real, toast: { ...real.toast, error: t, success: t, info: t } }; });
// panels with tests of their own
vi.mock('../components/singleleg/legstop/LegStopBuysPanel.jsx', () => ({ default: () => null }));
vi.mock('../components/risk/DirectionConfidencePanel', () => ({ default: () => null }));
vi.mock('../components/market/SellersVsBuyersPanel', () => ({ default: () => null }));
vi.mock('../components/notify/AttentionStrip.jsx', () => ({ default: () => null }));
vi.mock('../components/singleleg/RoundTripsTable.jsx', () => ({ default: () => null }));
vi.mock('../components/DeploymentsPanel', () => ({ default: ({ onTest }) => <button onClick={() => onTest('NSE:X', { strategyName: 'orb', _id: '1', __v: 0, lots: 2 })}>test it</button> }));

import { ConfirmContext } from '../components/confirmContext.js';
import Dashboard from './Dashboard.jsx';

const NIFTY = 'NSE:NIFTY50-INDEX';
const refuse = (error) => () => Promise.reject(Object.assign(new Error('Request failed'), { response: { data: { error } } }));
const text = () => document.body.textContent.replace(/\s+/g, ' ');
const settle = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
const click = async (el) => { fireEvent.click(el); await settle(); };
const push = (k, data) => act(async () => { net.on[k](data); await Promise.resolve(); });
const DATA = () => ({
    status: { is_running: true, mode: 'LIVE', fyers_connected: true, active_strategy: 'orb × 2', max_daily_loss: 5000, strategy_params: { max_trades_per_day: 10 }, system_metrics: { ram_used: 900, ram_total: 1000, cpu_load: '0.40' } },
    marketData: { ltp: 52000.5, ema_short: 52010, ema_long: 52000, trend: 'BULLISH', timestamp: '2026-12-31T05:00:00Z', lastHeartbeat: '2026-12-31T05:00:01Z', lastSignalCheck: '2026-12-31T05:00:02Z' },
    pnl: { daily_pnl: -3000, unrealized_pnl: -1500, combined_pnl: -4500, trades_count: 3, open_positions: 1, leg_stop_paper: { open: 1, unrealized: 250 } },
    positions: [], optionChain: [], signalStatus: {}, config: { globalSettings: { max_daily_loss: 5000 } },
});
const POS = (o = {}) => ({ symbol: 'NSE:NIFTY26D3126000PE', spotSymbol: NIFTY, deploymentId: 'd1', type: 'PE', side: 1, mode: 'PAPER', strategyName: 'inside_bar', entryPrice: 100, quantity: 65, ltp: 130, spot_ltp: 25950, entrySpot: 26000, pnl: 1950, pnl_pct: 30, broker_sl_price: 80, broker_tp_price: 180, holding_seconds: 3900, entry_time_iso: '2026-12-31T04:00:00Z', trade_id: '65f000000000000000abc123', ...o });
let answer;
const Where = () => { const l = useLocation(); return <pre data-testid="there">{l.pathname} {JSON.stringify(l.state)}</pre>; };
async function show(over = {}) {
    net.get['engine/dashboard'] = typeof over === 'function' ? over : { ...DATA(), ...over };
    const ask = vi.fn(() => Promise.resolve(answer));
    render(<MemoryRouter><ConfirmContext.Provider value={ask}><Routes><Route path="/" element={<Dashboard />} /><Route path="*" element={<Where />} /></Routes></ConfirmContext.Provider></MemoryRouter>);
    await settle(); return ask;
}
beforeEach(() => { localStorage.clear(); said.length = 0; answer = true; Object.assign(net, { get: { 'live-activity': { events: [] }, 'strategies/session-health': { results: {} } }, gets: [], posts: [], answer: {}, on: {}, sent: [] }); vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('live, old or not known', () => {
    it('shows the account: today\'s result, the loss used, the cap, the memory it may use', async () => {
        await show();
        expect(text()).toContain('-₹4,500'); expect(text()).toContain('Realized -₹3,000'); expect(text()).toContain('90%of ₹5,000 cap'); expect(text()).toContain('3 / 10');
        expect(text()).toContain('RUNNING'); expect(text()).toContain('orb × 2'); expect(text()).toContain('1 PAPER leg-stop buy open, +₹250: not in this total');
        expect(screen.getByText('900MB').title).toBe('of 1000 MB this server may use'); expect(screen.getByText('900MB').className).toContain('text-warning');
        expect(text()).toContain('₹52000.50'); expect(screen.queryByRole('alert')).toBeNull();
    });
    it('a server that cannot be read: the reason, and no made-up zeros', async () => {
        await show(refuse('database is down'));
        expect(screen.getAllByRole('alert')[0].textContent).toContain('The dashboard could not be read: database is down. Nothing below is known yet.');
        for (const wrong of ['STOPPED', 'Fyers disconnected', '₹0', 'NEUTRAL']) expect(text()).not.toContain(wrong);
        net.get['engine/dashboard'] = DATA(); await click(screen.getByRole('button', { name: 'Read again' }));
        expect(screen.queryByRole('alert')).toBeNull(); expect(text()).toContain('RUNNING');
    });
    it('a lost connection says since when, and the page reads again when it is back', async () => {
        await show(); await push('connect'); const reads = () => net.gets.filter(([u]) => u === 'engine/dashboard').length; const before = reads();
        await push('disconnect'); expect(screen.getByRole('alert').textContent).toContain('The live connection was lost at'); expect(text()).toContain('Not live since');
        await push('connect_error'); await push('connect'); await settle();
        expect(screen.queryByRole('alert')).toBeNull(); expect(reads()).toBe(before + 1);
    });
    it('a user who is not the account\'s owner gets the market and their positions, and no account numbers', async () => {
        await show({ status: undefined, pnl: undefined });
        expect(text()).toContain('shown to the account’s owner only'); expect(text()).not.toContain('STOPPED'); expect(text()).not.toContain('Fyers disconnected');
    });
    it('no index price yet is no price', async () => {
        await show({ marketData: { ltp: 0, trend: 'NEUTRAL' } });
        expect(text()).not.toContain('₹0.00'); expect(text()).toContain('--:--:--'); expect(text()).toContain('Waiting...');
        expect(screen.getByText('NEUTRAL').className).not.toContain('text-danger');
    });
    it('coming back from the broker\'s login', async () => {
        const go = async (a) => { window.history.replaceState({}, '', '/?auth_code=xyz'); net.answer['auth/fyers/callback'] = a; await show(); cleanup(); };
        await go(() => Promise.resolve({ data: {} })); expect(net.posts[0]).toEqual(['auth/fyers/callback', { auth_code: 'xyz' }]); expect(said[0]).toContain('Authenticated Successfully'); expect(window.location.search).toBe('');
        await go(refuse('code expired')); expect(said[1]).toContain('code expired'); window.history.replaceState({}, '', '/');
    });
    it('expired AI cookies: which, why, where to paste them, and a new check', async () => {
        net.get['strategies/session-health'] = { total_expired: 1, total_missing: 1, results: { a: { symbol: 'NIFTY', claude_web: { valid: false, reason: 'expired' } }, b: { symbol: 'SENSEX', gemini_web: { valid: false, reason: 'missing' }, claude_web: { valid: true } } } };
        await show();
        expect(text()).toContain('1 expired · 1 missing'); expect(text()).toContain('Claude — NIFTY (expired)'); expect(text()).toContain('Gemini — SENSEX (missing)');
        expect(screen.getByRole('link', { name: 'Settings → AI Web Cookies' }).getAttribute('href')).toBe('/settings?tab=cookies');
        await click(screen.getByRole('button', { name: 'Re-check' })); expect(net.gets.at(-1)).toEqual(['strategies/session-health', { force: 'true' }]);
    });
    it('"Test" opens the backtester with the deployment\'s own settings', async () => {
        await show(); await click(screen.getByText('test it'));
        expect(screen.getByTestId('there').textContent).toBe('/backtest {"symbol":"NSE:X","strategy":"orb","params":{"lots":2}}');
    });
});

describe('positions', () => {
    const bar = () => document.querySelector('.h-1\\.5.bg-slate-800 > div');
    it('a bought put: its prices, its way from the stop to the target, how long it is held', async () => {
        await show({ positions: [POS()] });
        expect(screen.getByText('PE').title).toBe('Bought PE: earns when the index goes down'); expect(screen.getByText('PE').className).toContain('text-danger');
        expect(text()).toContain('+₹1,950'); expect(text()).toContain('+30.00% · qty 65'); expect(text()).toContain('1h 5m'); expect(text()).toContain('(-50.00)'); expect(text()).toContain('50.0% / 50.0% from LTP');
        expect(bar().style.width).toBe('50%');
    });
    it('a SOLD put says so, and runs from its stop above to its target below; past the stop is 0', async () => {
        const sold = { type: 'CE', side: -1, broker_sl_price: 140, broker_tp_price: 40, ltp: 65 };
        await show({ positions: [POS(sold)] });
        expect(screen.getByText('SOLD PE').title).toBe('Sold PE: earns when the index goes up'); expect(bar().style.width).toBe('75%');
        await push('dashboard_update', { ...DATA(), positions: [POS({ ...sold, ltp: 150 })] }); expect(bar().style.width).toBe('0%');
    });
    it('a missing level is missing: no bar, and with neither it is unprotected', async () => {
        await show({ positions: [POS({ broker_tp_price: 0 })] });
        expect(bar().style.width).toBe('0%'); expect(text()).toContain('/ no TP from LTP'); cleanup();
        await show({ positions: [POS({ broker_tp_price: 0, broker_sl_price: 0, holding_seconds: 125 })] }); expect(text()).toContain('unprotected — no broker SL or TP'); expect(text()).toContain('2m 5s'); cleanup();
        await show({ positions: [POS({ broker_tp_price: 29360, holding_seconds: 9 })] }); expect(text()).toContain('TP unreachable'); expect(text()).toContain('9s');
    });
    it('price ticks reach their own position only', async () => {
        await show({ positions: [POS(), POS({ deploymentId: 'd2', symbol: 'NSE:NIFTY26D3126100CE', type: 'CE', pnl: 10 }), POS({ deploymentId: null, orphan: true, pnl: 7, mode: 'LIVE' })] });
        await push('position_tick', { positions: [{ deploymentId: 'd2', symbol: 'NSE:NIFTY26D3126100CE', pnl: 4321, ltp: 200 }, { deploymentId: '', symbol: POS().symbol, pnl: 999 }] });
        expect(text()).toContain('+₹4,321'); expect(text()).toContain('+₹1,950'); expect(text()).toContain('+₹7'); expect(text()).not.toContain('₹999');
        await push('position_tick', { positions: [] }); await push('position_tick', { positions: [{ deploymentId: 'gone', symbol: 'x', pnl: 1 }] }); expect(text()).toContain('+₹4,321');
        expect(text()).toContain('3 open');
    });
    it('a partial update of a trade does not empty the page', async () => {
        await show({ positions: [POS()] }); await push('dashboard_update', { mongoTrades: [{}] }); await push('dashboard_update', null);
        expect(text()).toContain('+₹1,950'); expect(text()).toContain('RUNNING');
    });
    it('what the AI did to it: levels, lots booked, more time, a floor', async () => {
        await show({ positions: [POS({ follow_mode: 'ai_spot_exits', aiUseSpotExits: true, spot_sl_level: 26100, spot_tp_level: 25800, aiDecision: 'CONFIRM', aiConfidence: 71.6, aiModel: 'claude-web/model-x', aiReasoning: 'lower highs', lots: 1, partial_exits: [{ lots: 1, exitPrice: 120, net_pnl: 900 }, { lots: 1, exitPrice: 90, net_pnl: null }], ai_hold_extra_candles: 3, ai_protect_premium: 105 })] });
        for (const t of ['AI Spot Exits', '(engine-monitored)', 'SL 26100.00(150.0 pts away)', 'TP 25800.00(150.0 pts away)', '72%', 'model-x', 'lower highs', '1 lot open', '2 lots booked (+₹900)', '+3 candles', 'floor ₹105.00']) expect(text().replace(/\) \(/g, ')(')).toContain(t);
        expect(screen.getByText(/2 lots booked/).title).toContain('net not known');
    });
    it('AI reviews of two positions on one index fold apart, and a refused verdict says why', async () => {
        const reviews = [{ ts: '2026-12-31T05:00:00Z', action: 'UPDATE_SL', confidence: 80, applied: false, rejection_reason: 'stop is through the market', reasoning: 'tighten', held_seconds: 600, pnl_rs: -120, current_spot: 25950, current_option_price: 130, new_sl: 25990, new_tp: 25800, extend_candles: 2, close_lots: 1, model: 'gemini-web/g', trigger: 'TP', pending_exit_reason: 'TARGET' }, { action: 'HOLD', applied: true, trigger: 'MAX_HOLD' }, { action: 'NEW_KIND' }];
        await show({ positions: [POS({ inflight_review_enabled: true, inflight_reviews: reviews }), POS({ deploymentId: 'd2', inflight_review_enabled: true, inflight_review_interval_min: 5 })] });
        const [first, second] = screen.getAllByTitle(/AI re-reviews this trade every/);
        expect(first.textContent).toContain('latest: UPDATE SL 80%');
        await click(first);
        for (const t of ['⚠ rejected', 'stop is through the market', 'held 10m', 'P&L -₹120', 'new SL 25990.00', 'close 1 lot(s)', '✓ applied', '⏳ max hold', 'NEW_KIND']) expect(text()).toContain(t);
        expect(text()).not.toContain('No reviews yet'); await click(second); expect(text()).toContain('First review fires ~5 min after entry');
    });
    it('a position the engine lost: PAPER can be closed by hand, LIVE only at the broker', async () => {
        const lost = POS({ orphan: true, orphan_reason: 'not held in memory' });
        const ask = await show({ positions: [lost] }); expect(text()).toContain('not held in memory');
        const b = () => screen.getByRole('button', { name: /Force-Close Orphan/ });
        net.answer['engine/force-close-orphan'] = refuse('already closed'); await click(b()); expect(ask.mock.calls[0][0]).toContain('+₹1,950'); expect(said.at(-1)).toContain('already closed');
        net.answer['engine/force-close-orphan'] = () => Promise.resolve({ data: { success: false, error: 'no price' } }); await click(b()); expect(said.at(-1)).toContain('no price');
        answer = false; const n = net.posts.length; await click(b()); expect(net.posts.length).toBe(n);
        answer = true; net.answer['engine/force-close-orphan'] = () => Promise.resolve({ data: { success: true } }); await click(b()); expect(net.posts.at(-1)[1]).toEqual({ tradeId: lost.trade_id }); expect(text()).toContain('No open positions'); cleanup();
        await show({ positions: [POS({ orphan: true, mode: 'LIVE' })] }); expect(screen.getByRole('button', { name: /Close at Broker/ }).disabled).toBe(true);
    });
    it('the signal checks of each symbol, by colour', async () => {
        const h = (action, reason) => ({ action, reason, ts: '2026-12-31T05:00:00Z', type: 'CE' });
        await show({ signalStatus: { [NIFTY]: { current: h('WAIT', 'low volume'), history: [h('ENTRY', 'go'), h('NEUTRAL', 'No Signal'), h('NEUTRAL', 'RSI too high'), h('WAIT', 'low volume')] }, B: null } });
        expect(text()).toContain('last 4 checks per symbol'); expect(text()).toContain('low volume');
        const dots = [...document.querySelectorAll('.w-1\\.5.h-3')].map((x) => x.className.match(/bg-\w+/)[0]); expect(dots).toEqual(['bg-emerald', 'bg-slate', 'bg-amber', 'bg-blue']);
    });
});

describe('the option chain', () => {
    it('is asked for when opened, asked again on a new connection, and says why it is empty', async () => {
        await show(); await push('connect'); expect(net.sent).toEqual([]);
        await click(screen.getByRole('button', { name: 'Load Chain' })); expect(net.sent).toEqual(['request_option_chain']); expect(text()).toContain('Asking the server');
        await push('dashboard_update', { ...DATA(), optionChainWait: 'Option prices are streamed only while the market is open (09:15 to 15:45).' }); expect(text()).toContain('only while the market is open');
        await push('disconnect'); await push('connect'); expect(net.sent).toEqual(['request_option_chain', 'request_option_chain']);
        await push('dashboard_update', { ...DATA(), optionChain: [51900, 52000, 52100].flatMap((strike) => [{ strike, type: 'CE', tradingsymbol: `C${strike}`, ltp: strike === 52000 ? 310.5 : null }, { strike, type: 'PE', tradingsymbol: `P${strike}`, ltp: 0 }]) });
        const rows = within(screen.getByText('STRIKE').closest('table')).getAllByRole('row').slice(2);
        expect(rows.map((r) => r.textContent)).toEqual(['—C5190051900P51900—', '₹310.50C5200052000P52000—', '—C5210052100P52100—']);
        expect(rows.map((r) => r.className.includes('bg-blue-500/5'))).toEqual([false, true, false]);
        await click(screen.getByRole('button', { name: 'Hide Chain' })); expect(net.sent.at(-1)).toBe('stop_option_chain'); expect(text()).toContain('Chain Hidden');
    });
});

describe('the activity feed', () => {
    const at = '2026-12-31T05:00:00Z', id = '65f000000000000000abc123';
    const EVENTS = [
        { type: 'TRADE_ENTRY', timestamp: at, symbol: NIFTY, strategyName: 'inside_bar', side: 'PE', price: 100, quantity: 65, reason: 'break', ai_confidence: 71, trade_id: id, ai_job_id: 'j1' },
        { type: 'TRADE_ENTRY', timestamp: 'nonsense', price: null },
        { type: 'TRADE_EXIT', timestamp: at, entryPrice: 100, exitPrice: 90, pnl: -650, reason: 'STOP_LOSS' }, { type: 'TRADE_EXIT', timestamp: at, entryPrice: 100, exitPrice: null, pnl: null },
        { type: 'AI_CONFIRM', timestamp: at, ai_confidence: 66, ai_reasoning: 'strong trend', ai_suggested_sl: 1, ai_suggested_tp: 2, log_id: 'L1' }, { type: 'AI_REJECT', timestamp: at, ai_confidence: 40 },
        { type: 'ENTRY_SKIPPED', timestamp: at, ai_reasoning: 'not enough funds' }, { type: 'AI_ERROR', timestamp: at, failure_type: 'timeout', elapsed_ms: 61000 },
        { type: 'ENGINE_ERROR', timestamp: at, category: 'ORDER', severity: 'critical', message: 'rejected' },
    ];
    const asked = () => net.gets.filter(([u]) => u === 'live-activity').at(-1)[1];
    it('every kind of event, and an unknown result is not ₹0', async () => {
        net.get['live-activity'] = { events: EVENTS }; await show();
        for (const t of ['@ ₹100.00 · qty 65 · break', 'AI 71%', 'Invalid Date', '@ no price', '-₹650', '₹100.00 → ₹90.00', 'not known', '₹100.00 → —', 'strong trend', 'SL 1 / TP 2', '(no reasoning)', 'not enough funds', '[timeout]', '61s', 'CRITICAL', 'rejected']) expect(text()).toContain(t);
    });
    it('filters go to the server; a filter that finds nothing says how it is matched', async () => {
        await show(); expect(text()).toContain('Nothing has happened yet.');
        fireEvent.change(screen.getByPlaceholderText(/Filter symbol/), { target: { value: 'NIFTY' } }); fireEvent.change(screen.getByPlaceholderText('Filter strategy'), { target: { value: 'orb' } }); await settle();
        expect(asked()).toMatchObject({ symbol: 'NIFTY', strategy: 'orb', limit: 100 }); expect(text()).toContain('matched as written in full');
        fireEvent.change(screen.getByPlaceholderText(/Filter symbol/), { target: { value: '' } }); fireEvent.change(screen.getByPlaceholderText('Filter strategy'), { target: { value: '' } });
        fireEvent.change(screen.getByPlaceholderText('Filter trade ID'), { target: { value: ' ABC ' } }); await settle(); expect(asked().trade_id).toBe('ABC'); expect(text()).toContain('No event belongs to that trade ID.');
        await click(screen.getByTitle('Clear trade-ID filter')); expect(asked().trade_id).toBeUndefined();
        for (const l of ['Entry', 'Exit', 'AI Confirm', 'AI Reject', 'AI Error', 'Skipped', 'Engine Err']) fireEvent.click(screen.getByRole('button', { name: new RegExp(`${l}$`) })); await settle();
        expect(asked().types).toBe(''); expect(text()).toContain('Every kind is switched off above.');
        await click(screen.getByRole('button', { name: /AI Reject$/ })); expect(asked().types).toBe('AI_REJECT');
    });
    it('a feed that cannot be read says so and keeps what it had', async () => {
        vi.useFakeTimers(); net.get['live-activity'] = { events: EVENTS.slice(0, 1) }; await show(); expect(text()).toContain('break');
        net.get['live-activity'] = refuse('too busy'); await act(async () => { await vi.advanceTimersByTimeAsync(8100); });
        expect(screen.getByRole('alert').textContent).toContain('The feed could not be read: too busy. The rows below are from before.'); expect(text()).toContain('break');
    });
    it('one trade: its badge filters the feed, its window shows everything and closes on Escape', async () => {
        net.get['live-activity'] = { events: EVENTS }; await show();
        await click(screen.getByTitle('Filter feed by this trade ID')); expect(asked().trade_id).toBe(id);
        await click(screen.getAllByRole('button', { name: 'view' })[6]); expect(text()).toContain('ENTRY_SKIPPED · —'); expect(screen.queryByText(/View AI prompt/)).toBeNull();
        fireEvent.keyDown(document, { key: 'Escape' }); await settle(); expect(text()).not.toContain('ENTRY_SKIPPED · —');
    });
    it('the AI\'s prompt and answer open in their own window, with nothing in them run as code', async () => {
        net.get['live-activity'] = { events: EVENTS }; await show(); let page = '';
        vi.spyOn(window, 'open').mockReturnValue({ document: { write: (h) => { page = h; }, close: () => {} } });
        const view = async (i) => { await click(screen.getAllByRole('button', { name: 'view' })[i]); await click(screen.getByRole('button', { name: /View AI prompt/ })); await settle(); };
        net.get['live-ai-logs/L1/prompt'] = { decision: 'CONFIRM', confidence: 66.4, model: 'm', prompt: '<script>x</script>', raw_response: 'yes & no', reasoning: 'because', thinking_enabled: true };
        await view(4); expect(page).toContain('CONFIRM @ 66%'); expect(page).toContain('&lt;script&gt;x&lt;/script&gt;'); expect(page).not.toContain('<script>'); expect(page).toContain('yes &amp; no'); expect(page).not.toContain('Failure');
        net.get['live-ai-logs'] = { logs: [] }; fireEvent.keyDown(document, { key: 'Escape' }); await view(0); expect(net.gets.find(([u]) => u === 'live-ai-logs')[1]).toEqual({ job_id: 'j1', limit: 1 }); expect(said.at(-1)).toContain('No live_ai_log found');
        net.get['live-ai-logs'] = { logs: [{ _id: 'L2' }] }; net.get['live-ai-logs/L2/prompt'] = { failure_type: 'api', failure_detail: '429', failure_message: 'slow down', last_poll_error: 'e' }; await click(screen.getByRole('button', { name: /View AI prompt/ })); await settle();
        expect(page).toContain('slow down'); expect(page).toContain('(no decision)'); expect(page).toContain('no raw response captured');
        net.get['live-ai-logs/L2/prompt'] = refuse('gone'); await click(screen.getByRole('button', { name: /View AI prompt/ })); await settle(); expect(said.at(-1)).toContain('gone');
    });
    it('folded, it asks nothing', async () => {
        await show(); await click(screen.getByRole('button', { name: 'Collapse' })); const n = net.gets.length;
        vi.useFakeTimers(); await act(async () => { await vi.advanceTimersByTimeAsync(20000); }); expect(net.gets.length).toBe(n); expect(screen.queryByPlaceholderText('Filter strategy')).toBeNull();
    });
});
