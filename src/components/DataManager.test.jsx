/** The Data page's own downloads and recorder controls: every answer is said as it was, a failure with its reason (30-Dec-2026). */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const none = vi.hoisted(() => () => ({ default: () => null }));
vi.mock('./DeltaOptionDataPanel.jsx', none); vi.mock('./QuoteTapePanel.jsx', none); vi.mock('./DataHealthPanel.jsx', none);
vi.mock('./data/DataInventoryPanel.jsx', none); vi.mock('./data/MarketDataHomePanel.jsx', none); vi.mock('./data/ExpiryCoveragePanel.jsx', none);
vi.mock('../utils/expiryUtils', () => ({ fetchExpiriesForSymbol: vi.fn() }));
import { fetchExpiriesForSymbol } from '../utils/expiryUtils';
import DataManager from './DataManager.jsx';

const BANK = 'NSE:NIFTYBANK-INDEX', NIFTY = 'NSE:NIFTY50-INDEX';
const status = () => ({
    running: true, active: true, environment: 'production', marketOpen: { open: true }, snapshotsToday: 1200, growth: { perDayBytes: 5e6, projected1yBytes: 1.3e9, atRetentionBytes: 9e8 },
    storage: { totalBytes: 2.5e9, storageSizeBytes: 9e5, indexSizeBytes: 700, documents: 1234567, avgDocBytes: 2048, compressionRatio: 4 }, config: { intervalSec: 30, strikesEachSide: 20, retentionDays: 90 },
    metrics: { cycles: 10, snapshots: 60, failures: 2, lastCycleAt: new Date(Date.now() - 5000).toISOString(), lastCycleMs: 420, lastError: { message: 'rate limited', at: new Date(Date.now() - 3 * 3600e3).toISOString() } }, measuring: 3,
    coverage: [{ symbol: NIFTY, snapshots: 900, tradingDays: 4, avgStrikes: 41, lastSpot: 24500, firstAt: '2026-11-30T20:00:00Z', lastAt: new Date(Date.now() - 2 * 86400e3).toISOString() }],
});
let net, calls;
const answer = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
beforeEach(() => {
    calls = [];
    net = { 'GET /data/archives': {}, 'GET /data/option-archive/status': status(), 'GET /data/option-archive/fill-gaps': { status: 'idle' } };
    fetchExpiriesForSymbol.mockResolvedValue([{ date: '2026-12-29', label: '29 Dec', isPast: true }, { date: '2027-01-26', label: '26 Jan' }]);
    vi.stubGlobal('fetch', vi.fn(async (url, o = {}) => {
        const key = `${o.method || 'GET'} ${url.slice(url.indexOf('/data/'))}`, body = o.body && JSON.parse(o.body); calls.push([key, body]);
        const a = net[key]; const v = typeof a === 'function' ? await a(body) : a;
        if (v instanceof Error) throw v;
        return v?.json ? v : answer(v);
    }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const settle = () => act(async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); });
const show = async () => { render(<MemoryRouter><DataManager /></MemoryRouter>); await settle(); };
const press = async (name) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };
const text = () => document.body.textContent;
const posts = (path) => calls.filter(([k]) => k === `POST ${path}`).map(([, b]) => b);
/** Open the nth symbol list (0 = futures, 1 = spot) and click these options. */
const choose = async (nth, ...labels) => {
    const trigger = screen.getAllByRole('button', { expanded: false }).filter((b) => b.getAttribute('aria-haspopup') === 'listbox')[nth];
    fireEvent.click(trigger); for (const l of labels) fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: l }));
    fireEvent.mouseDown(document.body); await settle();
};

describe('downloads', () => {
    it('futures: each symbol in turn; a failure is named with its reason and stays', async () => {
        vi.useFakeTimers();
        net['POST /data/archive'] = ({ symbol }) => (symbol === BANK ? { status: 'success' } : { status: 'no_data' });
        await show(); await press('Archive Futures');
        expect(posts('/data/archive')).toEqual([{ symbol: BANK, resolution: '5' }]); expect(text()).toContain('Batch Complete! Success: 1');
        await act(async () => { await vi.advanceTimersByTimeAsync(5000); }); expect(text()).not.toContain('Batch Complete');
        await choose(0, 'NIFTY'); fireEvent.change(screen.getByLabelText('Resolution (min)'), { target: { value: '15' } });
        await press('Archive Futures'); expect(text()).toContain(`Error: 1 of 2 failed: ${NIFTY} (the broker gave no data)`);
        await act(async () => { await vi.advanceTimersByTimeAsync(60000); }); expect(text()).toContain('1 of 2 failed');
    });
    it('all timeframes: a batch that answers "success" with timeframes that failed is not a success', async () => {
        net['POST /data/archive'] = { status: 'success', results: [{ resolution: '1', status: 'success' }, { resolution: '5', status: 'error', error: 'limit' }, { resolution: 'D', status: 'no_data' }] };
        await show(); await press('Archive Futures'); expect(text()).toContain('(5: limit, D: no data)');
        net['POST /data/archive'] = new Error('Failed to fetch'); await press('Archive Futures'); expect(text()).toContain('(Failed to fetch)');
        net['POST /data/archive'] = {}; await press('Archive Futures'); expect(text()).toContain('(no answer)');
    });
    it('spot: the dates are checked before anything is sent', async () => {
        vi.useFakeTimers({ now: new Date('2026-12-30T20:00:00Z') });   // 31-Dec in India
        net['POST /data/archive/spot'] = { status: 'success' };
        await show(); const from = screen.getByLabelText('From Date'), to = screen.getByLabelText('To Date');
        expect([from.value, to.value]).toEqual(['2026-12-26', '2026-12-31']);
        const set = (el, v) => fireEvent.change(el, { target: { value: v } });
        set(to, '2026-12-01'); await press('Archive SPOT Data'); expect(text()).toContain('From Date cannot be after To Date');
        set(from, '2027-01-05'); set(to, '2027-01-06'); await press('Archive SPOT Data'); expect(text()).toContain('cannot be in the future');
        set(from, '2026-12-01'); set(to, '2026-12-05'); set(screen.getByLabelText('Resolution'), '60');
        await press('Archive SPOT Data'); await act(async () => { await vi.advanceTimersByTimeAsync(2999); });
        expect(text(), 'the older message\'s clock does not take this one away').toContain('Batch Complete! Success: 1');
        expect(posts('/data/archive/spot')).toEqual([{ symbol: BANK, resolution: '60', fromDate: '2026-12-01', toDate: '2026-12-05' }]);
    });
    it('options: files counted, contracts that could not be read said, and never "Success" for a failed one', async () => {
        net['POST /data/archive/options'] = { status: 'success', stats: { fetched: 18, failed: 2 } };
        await show(); expect(screen.getByLabelText('Expiry Date').value).toBe('2027-01-26');
        fireEvent.change(screen.getByLabelText('Strike Range (+/-)'), { target: { value: '20' } }); await press('Archive Option Chain');
        expect(posts('/data/archive/options')).toEqual([{ symbol: BANK, range: 20, expiryStr: '2027-01-26' }]); expect(text()).toContain('Done. Archived 18 files. 2 contracts could not be read.');
        net['POST /data/archive/options'] = { status: 'success', contract: { expiry: '2027-01-14' }, stats: { fetched: 30, failed: 0, skipped: 12 } }; await press('Archive Option Chain');
        expect(text()).toMatch(/Done\. Archived 30 files \(expiry Thu 14 Jan 2027\)\. 12 contracts have no candles at the broker\./);
        net['POST /data/archive/options'] = { status: 'success', contract: { expiry: '2027-01-26' }, stats: { fetched: 42, failed: 0, skipped: 0 } }; await press('Archive Option Chain'); expect(text()).toMatch(/Success! Archived 42 files/);
        net['POST /data/archive/options'] = { error: 'no contracts for that date' }; await press('Archive Option Chain');
        expect(text()).toContain('no contracts for that date'); expect(text()).not.toContain('Success!');
        await choose(0, 'NIFTY'); expect(text()).toContain('2 Symbols Selected'); expect(text()).toContain('Auto-Select (Current Month) for Batch');
        net['POST /data/archive/options'] = ({ symbol }) => (symbol === BANK ? { status: 'success', stats: { fetched: 5 } } : { error: 'x' }); await press('Archive Option Chain');
        expect(text()).toContain('Archived 5 files.'); expect(posts('/data/archive/options').at(-1).expiryStr).toBe(null);
    });
    it('no symbol chosen: said, nothing sent; the list searches, selects all it shows and clears', async () => {
        await show(); await choose(0, 'BANKNIFTY'); await press('Archive Futures'); expect(text()).toContain('Error: No symbols selected.'); await press('Archive Option Chain');
        await choose(1, 'BANKNIFTY'); await press('Archive SPOT Data'); expect(calls.some(([k]) => k.startsWith('POST'))).toBe(false); expect(text()).toContain('None Selected');
        fireEvent.click(screen.getAllByRole('button').find((b) => b.getAttribute('aria-haspopup') === 'listbox'));
        const find = (v) => fireEvent.change(screen.getByPlaceholderText('Search...'), { target: { value: v } });
        find('zzz'); expect(text()).toContain('No matches'); expect(screen.getByRole('button', { name: 'Select All' })).toBeTruthy();
        find('bankn'); fireEvent.click(screen.getByRole('button', { name: 'Select All' })); expect(text()).toContain('1 selected');
        find('nifty'); fireEvent.click(screen.getByRole('button', { name: 'Select All' })); const n = within(screen.getByRole('listbox')).getAllByRole('option', { selected: true }).length; expect(n).toBeGreaterThan(2); expect(text()).toContain(`${n} selected`);
        find('bankn'); fireEvent.click(screen.getByRole('button', { name: 'Deselect All' })); expect(text()).toContain(`${n - 1} selected`);
        fireEvent.click(screen.getByRole('button', { name: 'Clear' })); expect(text()).not.toMatch(/\d selected/); await settle();
    });
    it('a late answer about another symbol\'s expiries is dropped', async () => {
        let ok; fetchExpiriesForSymbol.mockImplementationOnce(() => new Promise((r) => { ok = r; })).mockResolvedValue([{ date: '2026-12-30', label: '30 Dec' }]);
        await show(); await choose(0, 'BANKNIFTY', 'NIFTY'); expect(screen.getByLabelText('Expiry Date').value).toBe('2026-12-30');
        await act(async () => { ok([{ date: '2027-03-30', label: 'late' }]); }); expect(text()).not.toContain('late');
    });
});

describe('the recorder', () => {
    it('shows its state, storage and what is still being counted', async () => {
        await show();
        for (const w of ['RECORDING', '2.33 GB', '878.9 KB', '700 B', '12,34,567', '4.8 MB/day', 'cap ≈ 858.3 MB', 'OPEN', '5s ago', '(420ms)', 'compression 4×', 'rate limited', '(3h ago)', '2d ago', 'Still measuring 3 day(s)']) expect(text()).toContain(w);
        expect(text()).toContain('1/12/2026');   // 1:30 at night in India
    });
    it('not recording, nothing recorded, never run; then a status that cannot be read keeps the last one', async () => {
        vi.useFakeTimers();
        net['GET /data/option-archive/status'] = { running: false, active: false, reason: 'not production', environment: 'dev', config: { retentionDays: 'forever' } };
        await show(); for (const w of ['INACTIVE', 'Not recording — not production', 'never deleted', 'last cycle never', 'No snapshots recorded yet', 'needs a full day']) expect(text()).toContain(w);
        net['GET /data/option-archive/status'] = answer({ error: 'db down' }, 500); await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
        expect(screen.getByRole('alert').textContent).toContain('could not be read: db down (below: the last one read)');
    });
    it('Snapshot, Stop and Start say what happened', async () => {
        const ctl = 'POST /data/option-archive/control';
        net[ctl] = ({ action }) => (action === 'snapshot' ? { result: { wrote: 6, ms: 900 } } : { status: { running: action === 'start' } });
        await show(); await press(/Snapshot now/); expect(text()).toContain('captured 6 index snapshot(s) in 900ms');
        net['GET /data/option-archive/status'] = { ...status(), running: false }; await press('Stop'); expect(text()).toContain('✅ stopped'); await press('Start'); expect(text()).toContain('✅ started');
        net[ctl] = { result: { skipped: 'market closed' } }; await press(/Snapshot now/); expect(text()).toContain('skipped — market closed');
        net[ctl] = { error: 'production only' }; await press('Start'); expect(text()).toContain('❌ production only');
        net[ctl] = new Error('offline'); await press('Start'); expect(text()).toContain('❌ offline');
    });
    it('Repair holes: running, done, failed, refused', async () => {
        vi.useFakeTimers(); const job = 'GET /data/option-archive/fill-gaps', go = 'POST /data/option-archive/fill-gaps';
        await show(); expect(text()).toContain('No repair has run');
        net[go] = {}; net[job] = { status: 'running', done: [1, 2] }; await press(/Repair holes/); expect(text()).toContain('2 index-day(s) checked');
        net[job] = { status: 'done', trigger: 'manual', finishedAt: '2026-12-30T10:20:00Z', result: { filled: 4, holes: 2, results: [] } };
        await act(async () => { await vi.advanceTimersByTimeAsync(3000); }); expect(text()).toContain('filled 4 missing minute(s) in 2 hole(s)');
        net[job] = { status: 'failed', error: 'no broker' }; net[go] = { error: 'already running' }; await press(/Repair holes/); expect(text()).toContain('❌ already running');
        net[go] = new Error('offline'); await press(/Repair holes/); expect(text()).toContain('❌ offline');
        cleanup(); net[job] = { status: 'idle', allowed: false, why: 'mirror' }; await show(); expect(screen.getByRole('button', { name: /Repair holes/ }).disabled).toBe(true);
        cleanup(); net[job] = new Error('x'); await show(); expect(text()).toContain('No repair has run');
    });
});

describe('the archives on this server', () => {
    it('lists futures, spot and options; a list that cannot be read says so instead of breaking the page', async () => {
        net['GET /data/archives'] = { 'NSE:NIFTY26DECFUT': [{ resolution: '5' }], 'SPOT:NIFTY50': [{ resolution: '1' }], 'OPTIONS:NIFTY': [{ label: '26DEC · 40 files' }] };
        await show(); for (const w of ['FUT', 'SPOT', 'OPT', '26DEC · 40 files', '5m']) expect(text()).toContain(w);
        cleanup(); net['GET /data/archives'] = answer({ error: 'folder missing' }, 500); await show();
        expect(screen.getByText('The archives could not be read: folder missing')).toBeTruthy(); expect(text()).not.toContain('No archives found');
        cleanup(); net['GET /data/archives'] = {}; await show(); expect(text()).toContain('No archives found');
    });
});
