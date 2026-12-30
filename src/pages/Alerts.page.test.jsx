/** Stock Alerts, tab by tab (30-Dec-2026): a scan, a replay, one stock, the saved alerts and the data, and what is said when something fails. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('axios', () => {
    const api = { defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } } };
    for (const m of ['get', 'post', 'put', 'delete']) api[m] = vi.fn();
    api.create = vi.fn(() => api); return { default: api, ...api };
});
import axios from 'axios';
import Alerts from './Alerts.jsx';
import ConfirmProvider from '../components/ConfirmDialog.jsx';
import Toaster from '../components/Toast.jsx';

const copy = (x) => JSON.parse(JSON.stringify(x));
const fail = (error, status = 500, more = {}) => Object.assign(new Error('Request failed'), { response: { status, data: { error, ...more } } });
const later = () => { let ok; const p = new Promise((r) => { ok = r; }); return { p, ok }; };
const F = (name, type, unit, more = {}) => ({ name, type, unit, group: 'Price', description: `the ${name}`, ...more });
const FIELDS = [F('change_pct', 'number', '%', { signed: true }), F('pe', 'number', ''), F('deliv_pct', 'number', '%'), F('gap_pp', 'number', 'pp', { signed: true }), F('volume_ratio', 'number', '×'), F('z', 'number', 'σ'), F('mcap', 'number', '₹ cr'), F('close', 'number', '₹'), F('in_fo_ban', 'boolean', ''), F('industry', 'string', '', { absent: 'none' })];
const P = (id, more = {}) => ({ id, category: 'Price', name: `Preset ${id}`, why: 'an idea', query: `pe < ${id}`, universe: 'NIFTY500', minTurnoverCr: 0, sortBy: 'pe', sortDir: 'asc', times: ['08:45'], evidence: { status: 'untested', text: 'nothing yet' }, ...more });
const SCAN = {
    rows: [{ symbol: 'TCS', name: 'Tata Consultancy', close: 3500.5, change_pct: -1.25, pe: 24.1, deliv_pct: 61.2, gap_pp: 2, volume_ratio: 3.2, z: 1.5, mcap: 1200000, turnover_cr: 512.3, industry: 'IT', in_fo_ban: false, is_fno: true, series: 'BE', corp_action_sessions_ago: 5 }],
    fields: ['pe', 'deliv_pct', 'gap_pp', 'volume_ratio', 'z', 'mcap', 'industry', 'in_fo_ban'], sortBy: 'pe', sortDir: 'desc', totalMatched: 1, shown: 1, tookMs: 12,
    universe: { label: 'All stocks', minTurnoverCr: 2, excluded: { outOfUniverse: 10, belowTurnover: 20, turnoverUnknown: 3 } }, counts: { evaluated: 1800, matched: 1, notMatched: 1700, unknown: 99 }, missingByField: { pe: 90, z: 9 },
    basis: { kind: 'LIVE', liveAt: '2026-12-30T05:00:00Z', newestPeFile: '2026-12-29', window: { first: '2025-01-01', last: '2026-12-29', sessions: 490 }, notes: ['PE file is a day old'], peFileQuality: { setAside: [{ fileDate: '2026-12-01', sharePct: 41 }], rebased: [{ fileDate: '2026-11-01', sharePct: 35 }] } },
    table: { rowsBuilt: 2400, symbols: 2500, noBarOnAsOf: 100, corporateActions: 40, corporateActionsByBasis: { nse: 30 }, withPe: 2000, withBookValue: 1900, withOfficialBookValue: 1800, withHoldings: 2300, withHoldingBreakdown: 900, withResults: 2100, withInsiderCoverage: 700 },
};
const H = (mean, day = mean) => ({ n: 3, days: 3, meanExcessPct: mean, meanExcessByDayPct: day, medianExcessPct: mean, beatBenchmarkPct: 55, meanRawPct: 1, winRawPct: 52, tStatByDay: 2.4, verdict: mean > 0 ? 'beat the universe' : 'LAGGED the universe', unconditionalPct: 0.4,
    byMonth: [{ month: '2026-08', n: 12, meanExcessPct: mean }, { month: '2026-09', n: 6, meanExcessPct: -mean }], trades: [['2026-08-03', '2026-08-10', 4, 1, 0, '2026-08-04'], ['2026-08-04', '2026-08-11', -2, 0.5, 0, '2026-08-05'], ['2026-08-10', '2026-08-17', 3, 1, 0, '2026-08-11']] });
const RESULT = (more = {}) => ({ mode: 'stocks', from: '2025-09-01', to: '2026-09-25', sessions: 250, evaluableFrom: '2026-01-05', mostlyUnknownSessions: 80, horizons: [5, 10], signals: 5, signalDays: 4, maxPerDay: 3, sortBy: 'pe', byHorizon: { 5: H(0.5), 10: H(0.9, -0.1) }, excluded: { incomplete: 1, noNextOpen: 0, corpAction: 1, noExitClose: 0, overDailyCap: 2 }, conventions: 'entry next open',
    recentSignals: [{ date: '2026-09-24', symbol: 'INFY', fwd: { 5: 1.2, 10: null }, due: { 10: 4 } }], ...more });
const A = (id, more = {}) => ({ _id: id, name: `Alert ${id}`, query: 'pe < 10', universe: 'ALL', minTurnoverCr: 2, sortBy: null, sortDir: 'desc', times: ['08:45'], days: [1, 2, 3, 4, 5], live: 'auto', enabled: true, notifyTelegram: true, notifyOn: 'new', cooldownDays: 3, ...more });
const STATUS = (more = {}) => ({ scanner: { marketOpen: true, computeIn: 'worker', memory: { ok: true, freeMb: 4000, needMb: 600 }, limits: { maxBatch: 1, maxReplaySessions: 450 } }, coverage: { sessions: 500, lastSession: '2026-12-29', firstSession: '2025-01-01', peFiles: 480, lastPeFile: '2026-12-29', storedMb: 210 }, alerts: 2, ingest: {}, journal: [], aux: {}, reference: {}, ...more });

let net, calls;
beforeEach(() => {
    localStorage.clear(); calls = [];
    net = { 'get fields': { fields: FIELDS }, 'get presets': { presets: [P(1, { side: 'short', hold: [1], evidence: { status: 'short', text: 'fell more', from: '2025-01-01', to: '2026-01-01', measuredOn: '2026-02-01' } }), P(2, { category: 'Volume', side: 'either', hold: [5, 20] })] }, 'get universes': { universes: [{ key: 'ALL', label: 'All stocks' }, { key: 'NIFTY500', label: 'NIFTY 500' }] }, 'get status': STATUS(), 'get alerts': { alerts: [A('a1'), A('a2', { enabled: false, notifyOn: 'every', live: 'off', days: [1, 3], lastRunAt: '2026-12-29T15:00:00Z', lastStatus: 'error', lastError: 'the field is gone' })] }, 'post scan': SCAN };
    for (const m of ['get', 'post', 'put', 'delete']) axios[m].mockImplementation(async (url, a) => {
        const path = `${m} ${url.replace(/^.*\/screener\//, '')}`, body = m === 'get' ? a?.params : a; calls.push([path, body]);
        const x = net[path] ?? {}; return { data: typeof x === 'function' ? await x(body) : copy(x) };
    });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const settle = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });
const show = async (tab = 'screener') => { render(<MemoryRouter initialEntries={[`/alerts?tab=${tab}`]}><ConfirmProvider><Alerts /></ConfirmProvider><Toaster /></MemoryRouter>); await settle(); };
const press = async (name) => { fireEvent.click(typeof name === 'object' && name.nodeType ? name : screen.getAllByRole('button', { name })[0]); await settle(); };
const text = () => document.body.textContent;
const sent = (path) => calls.filter(([k]) => k === path).map(([, b]) => b);
const card = (name) => screen.getByText(name, { exact: false }).closest('section, article, div[class*="rounded"]');

describe('Screener', () => {
    it('a scan says where every stock went, each number in its own unit', async () => {
        await show(); fireEvent.change(screen.getByLabelText(/^Universe/), { target: { value: 'NIFTY500' } }); fireEvent.change(screen.getByLabelText(/^Min turnover/), { target: { value: '5' } }); await press('Run scan');
        expect(sent('post scan')).toEqual([expect.objectContaining({ universe: 'NIFTY500', minTurnoverCr: 5, live: 'auto', sortDir: 'desc' })]);
        for (const w of ['1 match', '1,800 evaluated', '10 outside universe', '20 below turnover floor', '3 turnover unknown', '99 unknown', 'PE file is a day old', '1 bad PE file set aside', '-1.25%', '61.2%', '+2 pp', '3.2×', '1.5σ', '₹12,00,000 cr', 'adj.', 'BE']) expect(text()).toContain(w);
    });
    it('Ctrl+Enter while a scan runs starts no second one; a wrong query is shown where it is wrong', async () => {
        const slow = later(); net['post scan'] = () => slow.p; await show(); const q = screen.getAllByRole('combobox').find((e) => e.tagName === 'TEXTAREA') || document.querySelector('textarea');
        fireEvent.keyDown(q, { key: 'Enter', ctrlKey: true }); await settle(); fireEvent.keyDown(q, { key: 'Enter', ctrlKey: true }); await settle(); expect(sent('post scan')).toHaveLength(1); await act(async () => { slow.ok(copy(SCAN)); });
        net['post scan'] = () => { throw fail('unknown field "pex"', 400, { kind: 'query', pos: 2, hint: 'did you mean pe?' }); }; await press('Run scan'); expect(screen.getByRole('alert').textContent).toContain('did you mean pe?'); expect(screen.getByRole('alert').textContent).toContain('  ^');
        net['post scan'] = { oops: 1 }; await press('Run scan'); expect(text()).toContain('answered with something unexpected');
    });
    it('a market-only query is a yes or no, not a list', async () => {
        net['post scan'] = { ...SCAN, rows: [], marketOnly: true, basis: { kind: 'EOD', eodDate: '2026-12-29' }, market: { match: null, missing: ['vix'], values: { vix: null, in_fo_ban: true, industry: 'IT' } } }; await show(); await press('Run scan'); expect(text()).toContain('UNKNOWN'); expect(text()).toContain('missing: vix'); expect(text()).toContain('EOD close 2026-12-29');
    });
    it('a starting point fills the editor with its own settings; the field list inserts at the caret', async () => {
        await show(); await press(/^Volume 1/); expect(screen.queryByText('Preset 1')).toBeNull(); await press(/^All 2/); fireEvent.click(screen.getByText('Preset 1')); await settle(); expect(screen.getByLabelText('Sell after', { selector: '#sp-horizons' }).value).toBe('1'); expect(text()).toContain('fell more'); expect(text()).toContain('intraday');
        fireEvent.change(screen.getByLabelText('Filter fields'), { target: { value: 'nothing-like-it' } }); expect(text()).toContain('No field matches'); fireEvent.change(screen.getByLabelText('Filter fields'), { target: { value: 'deliv' } }); await press(/deliv_pct/); expect(document.querySelector('textarea').value).toContain('deliv_pct');
    });
    it('a replay: its progress, its result by holding period, the trade simulation, and a refusal', async () => {
        vi.useFakeTimers(); await show(); net['post replay'] = { jobId: 'r1' }; net['get replay/r1'] = { id: 'r1', status: 'running', progress: { done: 50, total: 200 }, threads: 2 }; fireEvent.click(screen.getByText('Preset 1')); await press(/^Test on history/); await act(async () => { await vi.advanceTimersByTimeAsync(1300); }); expect(text()).toContain('50 / 200 sessions on 2 threads');
        net['get replay/r1'] = { id: 'r1', status: 'done', result: RESULT(), timing: { totalMs: 9000, threads: 2 } }; await act(async () => { await vi.advanceTimersByTimeAsync(1300); }); await settle();
        for (const w of ['could only really be tested from 2026-01-05', 'meant to be shorted', 'disagree in sign', 'due in 4 sessions', 'top 3/day by pe', 'If you had taken every signal']) expect(text()).toContain(w);
        // short, ₹50,000 a trade, 0.5% costs: (−4−0.5 + 2−0.5 − 3−0.5)% of 50,000 = −₹3,250
        expect(text()).toContain('₹-3,250'); await press('Buy'); expect(text()).toContain('₹1,750'); fireEvent.change(screen.getByLabelText(/₹ per trade/), { target: { value: '100000' } }); expect(text()).toContain('₹3,500'); expect(text()).toContain('up to 2 positions at once');
        await press('5 sessions'); await press('Close replay'); expect(text()).not.toContain('If you had taken every signal');
        net['post replay'] = () => { throw fail('another replay is running', 409, { jobId: 'r2' }); }; net['get replay/r2'] = () => { throw fail('that replay is gone', 404); }; await press(/^Test on history/); expect(text()).toContain('another replay is running'); await act(async () => { await vi.advanceTimersByTimeAsync(1300); }); await settle(); expect(text()).toContain('that replay is gone');
        fireEvent.change(screen.getByLabelText('Sell after', { selector: '#replay-horizons' }), { target: { value: 'soon' } }); expect(screen.getAllByRole('button', { name: /^Test on history/ })[0].disabled).toBe(true);
    });
    it('one stock: its numbers, its filings, and what is not known; or why it could not be read', async () => {
        const series = { dates: ['2026-12-28', '2026-12-29'], close: [100, 101], pe: [20, null], eps: [5, 5], delivPct: [null, null], corporateActions: [{ date: '2026-05-01', factor: 0.5, basis: 'nse' }] };
        net['get symbol/TCS'] = { basis: { kind: 'EOD', eodDate: '2026-12-29' }, row: { symbol: 'TCS', name: 'Tata', close: 101, change_pct: 1, pe: null, is_fno: true, fut_oi_change_pct: 4, oi_buildup: 'long buildup', industry: 'IT', history_days: 480, promoter_pct: 71.8, holding_as_on: '2026-09-30', _series: series,
            _activity: { holdings: [{ asOn: '2026-09-30', broadcast: '2026-10-15', promoter: 71.8, breakdown: false }], results: [{ periodEnd: '2026-09-30', known: '2026-10-10', basis: 'C', revenueCr: 100, profitCr: -5, eps: 1, bvps: 200 }], sast: [{ date: '2026-12-01', acquirer: 'X', promoter: true, side: 'SELL', pctSale: 0.2 }], insider: [{ date: '2026-12-02', person: 'Y', side: 'BUY', valueRs: 2e7, shares: 100 }], insiderPolled: '2026-12-20', meetings: [], actions: [{ date: '2026-05-01', subject: 'Split', factor: 0.5 }] } } };
        await show(); await press('Run scan'); fireEvent.click(screen.getByText('TCS').closest('tr')); await settle(); const d = screen.getByRole('dialog');
        for (const w of ['TCS — Tata', 'long buildup', '71.8%', 'Shareholding filings (1)', 'pending', 'consolidated', '−0.2%', '2026-05-01 ×0.5', "NSE's corporate-action feed", 'No board meeting stored', 'no results filing stored']) expect(d.textContent).toContain(w);
        cleanup(); net['get symbol/TCS'] = () => { throw fail('no such stock', 404); }; await show(); await press('Run scan'); fireEvent.click(screen.getByText('TCS').closest('tr')); await settle(); expect(screen.getByRole('dialog').textContent).toContain('no such stock');
    });
    it('a large batch keeps summaries: a slow replay of one screen never shows under another\'s name', async () => {
        vi.useFakeTimers(); net['get status'] = STATUS({ scanner: { limits: { maxBatch: 50, maxReplaySessions: 450 } } }); await show(); await press(/^Tick all 2/); net['post replay/batch'] = { jobId: 'b1', items: 2, notRunnable: 1 };
        const item = (key, more) => ({ key, name: `Preset ${key}`, query: 'pe < 1', result: { ...RESULT(), detail: 'summary' }, ...more });
        net['get replay/b1'] = { id: 'b1', status: 'done', params: { sessions: 200, horizons: [5, 10], items: [{}, {}] }, result: { items: [item('1', { side: 'short' }), item('2'), { key: '3', name: 'Broken', error: 'does not compile' }] } };
        await press(/^Test 2 together/); expect(text()).toContain('1 of 2 did not compile'); await act(async () => { await vi.advanceTimersByTimeAsync(1300); }); await settle();
        const row = (n) => screen.getAllByText(n).map((e) => e.closest('tr') || e.closest('button')).filter((e) => e && !/Load into/.test(e.title)).at(-1); const slow = later();
        net['post replay'] = () => slow.p; fireEvent.click(row('Preset 1')); await settle(); net['post replay'] = () => { throw fail('another replay is running', 409); }; fireEvent.click(row('Preset 2')); await settle(); expect(text()).toContain('another replay is running');
        await act(async () => { slow.ok({ jobId: 'late' }); }); await act(async () => { await vi.advanceTimersByTimeAsync(1300); }); expect(sent('get replay/late')).toHaveLength(0); fireEvent.click(row('Broken')); await settle(); expect(text()).toContain('does not compile');
        for (const s of ['Avg excess', 'Most signals', 'As picked']) await press(s); await press('Close details'); await press('Close comparison'); expect(text()).not.toContain('Starting points tested together');
    });
});

describe('Alerts', () => {
    it('a list that could not be read is not an empty one', async () => {
        net['get alerts'] = () => { throw fail('database is slow'); }; await show('alerts'); expect(text()).toContain('The alerts could not be read (database is slow)'); expect(text()).not.toContain('No alerts yet');
        net['get alerts'] = { alerts: [] }; await press('Try again'); expect(text()).toContain('No alerts yet'); expect(text()).not.toContain('could not be read');
    });
    it('run, pause, delete: each in the server\'s words', async () => {
        await show('alerts'); expect(text()).toContain('the field is gone'); expect(text()).toContain('Mon Wed'); expect(text()).toContain('Telegram every run');
        net['post alerts/a1/run'] = { run: { status: 'ok', counts: { matched: 4 }, newSymbols: ['TCS'], notified: { telegram: true } } }; await press('Run now'); expect(text()).toContain('Alert a1: 4 matched, 1 new — sent to Telegram');
        net['post alerts/a1/run'] = { run: { status: 'error', error: 'no data for today' } }; await press('Run now'); expect(text()).toContain('no data for today');
        fireEvent.click(screen.getByLabelText('Enable Alert a1')); await settle(); expect(sent('put alerts/a1')).toEqual([{ enabled: false }]);
        net['get alerts'] = () => { throw fail('offline'); }; await press('Delete'); fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete alert' })); await settle(); expect(sent('delete alerts/a1')).toHaveLength(1); expect(text()).toContain('these are from the last time');
    });
    it('a new alert keeps a turnover floor of 0, and a refusal lists what is wrong', async () => {
        await show(); fireEvent.click(screen.getByText('Preset 1')); await press('Save as alert'); const d = () => within(screen.getByRole('dialog')); expect(d().getByLabelText(/Min turnover/).value).toBe('0');
        fireEvent.change(d().getByLabelText('Name'), { target: { value: 'Mine' } }); fireEvent.change(d().getByLabelText(/^Run at/), { target: { value: '08:45, 20:30' } }); fireEvent.click(d().getByRole('button', { name: 'Fri' })); fireEvent.click(d().getByRole('button', { name: 'Every run' })); fireEvent.click(d().getByLabelText('Telegram'));
        net['post alerts'] = () => { throw fail('x', 400, { issues: ['name is taken', 'bad time'] }); }; fireEvent.click(d().getByRole('button', { name: 'Save' })); await settle(); expect(d().getByRole('alert').textContent).toBe('name is taken · bad time');
        net['post alerts'] = { alert: A('a9') }; fireEvent.click(d().getByRole('button', { name: 'Save' })); await settle(); expect(sent('post alerts').at(-1)).toMatchObject({ name: 'Mine', minTurnoverCr: 0, times: ['08:45', '20:30'], days: [1, 2, 3, 4], notifyOn: 'every', notifyTelegram: false, universe: 'NIFTY500', sortDir: 'asc' }); expect(screen.queryByRole('dialog')).toBeNull();
        await press('Edit'); net['put alerts/a1'] = { alert: A('a1') }; fireEvent.click(d().getByRole('button', { name: 'Save' })); await settle(); expect(sent('put alerts/a1')[0]).toMatchObject({ name: 'Alert a1', cooldownDays: 3 });
    });
    it('the history of one alert, each run with its new stocks; or why it could not be read', async () => {
        net['get alerts/a1/runs'] = { runs: [{ _id: 'r1', at: '2026-12-29T03:15:00Z', status: 'ok', trigger: 'schedule', basis: { kind: 'EOD', eodDate: '2026-12-28' }, counts: { matched: 2, unknown: 5 }, newSymbols: ['TCS'], droppedSymbols: ['X'], suppressedByCooldown: ['INFY'], notified: { reason: 'nothing new' }, rows: [{ symbol: 'TCS', name: 'T', close: 10, change_pct: 2, pe: null }] }, { _id: 'r2', at: '2026-12-28T03:15:00Z', status: 'error', trigger: 'manual', error: 'worker died' }] };
        await show('alerts'); await press('History'); const d = screen.getByRole('dialog'); for (const w of ['2 matched · 1 new', '1 dropped', '1 held by cooldown', 'nothing new', 'New: TCS', 'worker died']) expect(d.textContent).toContain(w);
        fireEvent.click(within(d).getAllByRole('button', { name: /schedule/ })[0]); expect(d.textContent).toContain('Chg %'); expect(d.textContent).toContain('+2%'); cleanup();
        net['get alerts/a1/runs'] = () => { throw fail('database is slow'); }; await show('alerts'); await press('History'); expect(screen.getByRole('dialog').textContent).toContain('database is slow'); expect(card('The history could not be read')).toBeTruthy();
    });
});

describe('Data', () => {
    it('what is stored, what runs now, and the buttons that start or stop it', async () => {
        net['get status'] = STATUS({ coverage: { sessions: 120, firstSession: '2026-07-01', lastSession: '2026-12-29' }, scanner: { memory: { ok: false, freeMb: 90, needMb: 600 }, eod: { peFileQuality: { setAside: [{ fileDate: '2026-12-01', sharePct: 41 }], rebased: [{ fileDate: '2026-11-01', sharePct: 35 }] } } }, ingest: { running: true, kind: 'backfill', done: 5, total: 20, current: '2026-08-01' }, priceBands: { count: 2100, date: '2026-12-29' }, facts: ['NSE omits loss-makers'],
            journal: [{ at: '2026-12-29T13:00:00Z', kind: 'bhav', date: '2026-12-29', status: 'ok', detail: 'fine' }], universe: { equities: 2500, fno: 210, indices: { a: 1 }, errors: ['NIFTY500: 503'] }, fundamentals: { stocks: 10, withBookValue: 9, bookValueOldest: '2026-01-01', bookValueNewest: '2026-06-01' },
            reference: { job: { running: true, kind: 'backfill', step: 'sast', done: 1, total: 4 }, events: { sast: { rows: 5, symbols: 3 } }, intervals: { sast: [['2026-01-01', '2026-12-29']] }, holdings: { filings: 2, companies: 2, breakdown: { ok: 1, pending: 2, failed: 1 } }, amfi: { companies: 700, halfYearEnd: '2026-06-30', knownFrom: '2026-07-05' }, film: { companies: 900, date: '2026-12-29' } }, aux: { fpi: { days: 400, first: '2025-01-01', last: '2026-12-29' } } });
        await show('data'); for (const w of ['Fewer than 200 sessions', 'Only 90 MB is free', '5/20 dates', 'NIFTY500: 503', 're-based', 'NSE omits loss-makers', '2026-01-01 → 2026-12-29', '1 failed', 'list to 2026-06-30']) expect(text()).toContain(w);
        for (const b of screen.getAllByRole('button', { name: 'Stop' })) await press(b); expect(sent('post ingest/abort')).toHaveLength(1); expect(sent('post ingest/reference/abort')).toHaveLength(1);
        net['delete fundamentals'] = {}; await press('Clear'); fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete fundamentals' })); await settle(); expect(sent('delete fundamentals')).toHaveLength(1);
    });
    it('each fetch asks for its own span; an import tells what it took, or why not', async () => {
        await show('data'); for (const b of screen.getAllByRole('button', { name: /Backfill|Refresh|Fetch|latest/i }).filter((x) => !x.disabled)) await press(b);
        expect(sent('post ingest/backfill').map((b) => b.sessions)).toEqual([260, 520, 1600]); expect(sent('post ingest/reference')).toEqual([{ months: 24 }]); expect(sent('post ingest/reference/daily')).toHaveLength(1); expect(sent('post ingest/universe')).toHaveLength(1);
        fireEvent.change(screen.getByLabelText('CSV contents'), { target: { value: 'Symbol,Book Value\nINFY,225' } }); fireEvent.change(screen.getByLabelText('Book value as of'), { target: { value: '2026-09-30' } }); net['post fundamentals/import?asOf=2026-09-30'] = { imported: 1, withBookValue: 1, fields: [{ name: 'f_roce' }], issues: ['line 3: no symbol'] }; await press('Import'); expect(text()).toContain('new fields: f_roce'); expect(text()).toContain('line 3: no symbol');
        net['post fundamentals/import?asOf=2026-09-30'] = () => { throw fail('no symbol column', 400); }; await press('Import'); expect(text()).toContain('no symbol column');
    });
    it('no data at all, an API that is not there, and a later read that failed are three different things', async () => {
        vi.useFakeTimers(); net['get status'] = STATUS({ coverage: { sessions: 0 } }); await show(); expect(text()).toContain('No NSE data yet'); await press('Go to Data'); expect(text()).toContain('NSE ingest');
        net['get status'] = () => { throw fail('gateway timeout', 504); }; await act(async () => { await vi.advanceTimersByTimeAsync(31000); }); await settle(); expect(text()).toContain('The last status could not be read (gateway timeout)'); cleanup();
        await show(); expect(text()).toContain('Screener API unreachable'); cleanup(); net['get status'] = []; await show(); expect(text()).toContain('is the backend on a version with');
    });
});
