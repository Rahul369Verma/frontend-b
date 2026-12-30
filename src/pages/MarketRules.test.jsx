/**
 * Market Rules — what a human must act on is never hidden: a failed source, a
 * source serving stale content, a held fact and every code ≠ market mismatch
 * are all on screen with counts.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within, act } from '@testing-library/react';
import axios from 'axios';
import MarketRules from './MarketRules.jsx';
import { toast } from '../components/toastStore.js';
import { describeKey, formatValue } from '../components/marketRules/format.js';

vi.mock('axios', () => {
    const api = { get: vi.fn(), post: vi.fn() };
    return { default: api, ...api };
});

const STATUS = {
    running: null,
    schedule: [{ label: '07:45 IST Mon–Sat', what: 'all sources' }],
    engineFile: { facts: 343, generatedAt: '2026-10-14T02:15:00Z' },
    unreviewedAlerts: 2,
    families: {
        margin: { total: 19, byStatus: { 'single-source': 18, conflict: 1 } },
        lot: { total: 200, byStatus: { confirmed: 60, authoritative: 14, 'single-source': 126 } },
    },
    lastRun: {
        runId: 'ref_1', trigger: 'schedule-am', startedAt: '2026-10-14T02:15:00Z',
        sources: [
            { source: 'nse:lots', ok: true, observations: 56, notices: 0, ms: 120, warnings: [] },
            { source: 'kite', ok: true, observations: 19, notices: 0, ms: 2200, warnings: ['Zerodha futures margin file lists only expired contracts (latest 2026-06) — not used'] },
            { source: 'upstox', ok: false, error: 'HTTP 503', observations: 0, notices: 0, ms: 900, warnings: [] },
        ],
        drift: [{ kind: 'lot', what: 'MCX:GOLDTEN', static: 10, actual: 1, status: 'single-source', note: 'INSTRUMENT_CONFIG.lotSize differs' }],
        counts: { facts: 343 },
    },
};

beforeEach(() => {
    axios.get.mockImplementation((url) => {
        if (url.endsWith('/reference/status')) return Promise.resolve({ data: STATUS });
        if (url.endsWith('/reference/facts')) return Promise.resolve({ data: { total: 1, shown: 1, facts: [
            { key: 'margin|MCX|SILVER', family: 'margin', value: 0.1275, status: 'conflict', sources: [{ source: 'kite', value: 0.2263 }, { source: 'upstox', value: 0.10 }], effectiveFrom: '2026-10-13' },
        ] } });
        return Promise.resolve({ data: {} });
    });
});

describe('MarketRules', () => {
    it('formats facts the way a trader reads them', () => {
        expect(formatValue('margin', 0.1036)).toBe('10.36%');
        expect(formatValue('lot', 65)).toBe('65');
        expect(formatValue('holiday', 'open 17:00-23:55')).toBe('open 17:00-23:55');
        expect(describeKey('lot|NSE|NIFTY|2026-11')).toBe('NSE NIFTY · Nov 2026');
        expect(describeKey('margin|MCX|GOLD')).toBe('MCX GOLD');
        expect(describeKey('holiday|NSE|2027-01-26')).toBe('NSE · Tue 26 Jan 2027');
    });

    it('shows the failed source, the stale source, the held fact and the code ≠ market lot', async () => {
        render(<MarketRules />);
        await waitFor(() => expect(screen.getByText('MCX:GOLDTEN')).toBeTruthy());
        expect(screen.getByText(/upstox: HTTP 503/)).toBeTruthy();
        expect(screen.getByText(/kite: Zerodha futures margin file lists only expired contracts/)).toBeTruthy();
        expect(screen.getByText('1 failed')).toBeTruthy();
        // Held = conflicts + suspicious across families.
        expect(screen.getByText('sources disagree or a jump needs review')).toBeTruthy();
        // The facts tab lists the conflict with both sources' readings.
        await waitFor(() => expect(screen.getByText('kite 22.63%')).toBeTruthy());
        expect(screen.getByText('upstox 10.00%')).toBeTruthy();
        expect(screen.getByText('conflict')).toBeTruthy();
    });
});

describe('the tabs, and what could not be read (31-Dec-2026)', () => {
    const fail = (error) => Object.assign(new Error('Network Error'), error ? { response: { data: { error } } } : {});
    let net, asks;
    const N = (id, o) => ({ _id: id, level: 'alert', source: 'sebi', date: '2026-12-01', matched: ['lot'], title: `Circular ${id}`, url: 'https://x.test', reviewed: false, ...o });
    beforeEach(() => {
        asks = []; net = { status: STATUS, facts: { total: 5, shown: 1, facts: [{ key: 'lot|NSE|NIFTY|2027-01', family: 'lot', value: 65, status: 'suspicious', proposed: 70, sources: [{ source: 'nse', value: 65, observedAt: '2026-12-30' }], effectiveFrom: '2026-12-01', lastChecked: new Date(Date.now() - 5 * 3600e3).toISOString() }] },
            changes: { changes: [{ _id: 'c1', at: '2026-12-01T05:00:00Z', kind: 'conflict', family: 'lot', key: 'lot|NSE|NIFTY|2027-01', from: 75, to: [{ source: 'nse', value: 65 }, { source: 'fyers', value: 75 }], reason: 'two sources' }, { at: '2026-12-01T05:00:00Z', kind: 'changed', family: 'lot', key: 'lot|NSE|NIFTY|2027-01', from: 75, to: 65 }] },
            notices: (p) => ({ notices: p.level === 'alert' ? [N('a')] : p.level === 'related' ? [] : [N('a'), N('b', { level: 'related', reviewed: true, url: null, date: null })] }),
            runs: { runs: [{ runId: 'r1', startedAt: '2026-12-30T02:15:00Z', trigger: 'schedule-am', sources: STATUS.lastRun.sources, counts: { facts: 3, applied: 1, conflicts: 1, suspicious: 2, notices: 4 }, drift: [1] }, { runId: 'r2', startedAt: '2026-12-29T02:15:00Z', trigger: 'manual', error: 'no network' }] } };
        const say = async (url, p) => { const k = url.replace(/^.*\/reference\//, ''); asks.push([k, p]); const x = net[k]; return { data: typeof x === 'function' ? await x(p || {}) : x ?? {} }; };
        axios.get.mockImplementation((url, a) => say(url, a?.params)); axios.post.mockImplementation((url, b) => say(url, b));
        for (const k of ['success', 'error']) vi.spyOn(toast, k).mockImplementation(() => {});
    });
    const show = async () => { render(<MarketRules />); await screen.findByText('Sync history'); };
    const tab = (name) => fireEvent.click(screen.getByRole('tab', { name }));

    it('facts: a filter is asked for, a held value says what was proposed, and a failure is not "loading"', async () => {
        await show(); expect(await screen.findByText('proposed 70')).toBeInTheDocument(); expect(screen.getByText('5 h ago')).toBeInTheDocument(); expect(screen.getByText(/Showing 1 of 5 — narrow the filter/)).toBeInTheDocument();
        tab('Lots'); fireEvent.change(screen.getByLabelText('Status filter'), { target: { value: 'stale' } }); fireEvent.change(screen.getByLabelText('Search facts'), { target: { value: ' GOLD ' } }); await waitFor(() => expect(asks.at(-1)).toEqual(['facts', { limit: 1000, family: 'lot', status: 'stale', q: 'GOLD' }]));
        net.facts = () => { throw fail('no database'); }; tab('Ticks'); expect(await screen.findByText('no database')).toBeInTheDocument();
    });
    it('facts that never came are said to be unread', async () => { net.facts = () => { throw fail(); }; await show(); expect(await screen.findByText('The facts could not be read.')).toBeInTheDocument(); });
    it('changes, with both readings of a conflict', async () => {
        await show(); tab('Changes'); expect(await screen.findByText('75 → nse 65 vs fyers 75')).toBeInTheDocument(); expect(screen.getByText('75 → 65')).toBeInTheDocument();
        net.changes = () => { throw fail('too slow'); }; tab('Facts'); tab('Changes'); expect(await screen.findByText('too slow')).toBeInTheDocument();
    });
    it('circulars: reviewed and back, and one level never shows another level’s', async () => {
        await show(); tab(/^Circulars/); const item = (await screen.findByText('Circular a')).closest('li'); fireEvent.click(within(item).getByRole('button', { name: 'Mark reviewed' })); expect(await within(item).findByText('reviewed')).toBeInTheDocument(); expect(asks.filter(([k]) => k === 'notices/a/review')).toEqual([['notices/a/review', { reviewed: true }]]);
        net['notices/a/review'] = () => { throw fail('read only'); }; fireEvent.click(within(item).getByRole('button', { name: 'Undo' })); await waitFor(() => expect(toast.error).toHaveBeenCalledWith('read only'));
        let slow; const quick = net.notices; net.notices = (p) => (p.level === 'related' ? new Promise((r) => { slow = r; }) : quick(p)); tab('Derivatives news'); expect(screen.queryByText('Circular a')).toBe(null); await waitFor(() => expect(slow).toBeTruthy()); fireEvent.click(screen.getAllByRole('tab', { name: 'All' }).at(-1)); expect(await screen.findByText('Circular b')).toBeInTheDocument(); await act(async () => { slow({ notices: [] }); }); expect(screen.getByText('Circular b')).toBeInTheDocument();
        net.notices = () => { throw fail('down'); }; tab('Derivatives news'); expect(await screen.findByText('down')).toBeInTheDocument(); expect(screen.queryByText('Circular b')).toBe(null);
    });
    it('the history of syncs: one that failed has no sources and is not green', async () => {
        await show(); tab('Sync history'); expect(await screen.findByText('no network')).toBeInTheDocument(); expect(screen.getByText('2/3 ok')).toBeInTheDocument(); const none = screen.getByText('0/0 ok'); expect(none.outerHTML + none.parentElement.outerHTML).not.toContain('text-success');
        net.runs = () => { throw fail('gone'); }; tab('Facts'); tab('Sync history'); expect(await screen.findByText('gone')).toBeInTheDocument();
    });
    it('a sync is started, followed until it ends, and a refusal is said', async () => {
        await show(); net.status = { ...STATUS, running: { at: 1 } }; fireEvent.click(screen.getByRole('button', { name: 'Sync now' })); expect(await screen.findByText('Syncing…')).toBeInTheDocument(); expect(asks.find(([k]) => k === 'sync')[1]).toEqual({ refreshCalendar: false }); const before = asks.filter(([k]) => k === 'facts').length;
        net.status = STATUS; expect(await screen.findByText('Sync now', {}, { timeout: 6000 })).toBeInTheDocument(); await waitFor(() => expect(asks.filter(([k]) => k === 'facts').length).toBeGreaterThan(before));
        net.sync = () => { throw fail('a sync is already running'); }; fireEvent.click(screen.getByRole('button', { name: '+ contract calendar' })); await waitFor(() => expect(toast.error).toHaveBeenCalledWith('a sync is already running')); expect(asks.filter(([k]) => k === 'sync').at(-1)[1]).toEqual({ refreshCalendar: true });
    });
    it('never synced: it says the server’s own times; no database and no answer are said too', async () => {
        net.status = { ...STATUS, lastRun: null, unreviewedAlerts: 0, families: {}, engineFile: { facts: 0 } }; const a = render(<MarketRules />); expect(await screen.findByText('Runs at 07:45 IST Mon–Sat, and 2 min after a restart')).toBeInTheDocument(); expect(screen.getByText(/wait for the run at 07:45 IST Mon–Sat/)).toBeInTheDocument(); a.unmount();
        net.status = { dbDown: true, engineFile: { facts: 12 } }; const b = render(<MarketRules />); expect(await screen.findByText('Database not connected')).toBeInTheDocument(); b.unmount(); net.status = () => { throw fail('refused'); }; render(<MarketRules />); expect(await screen.findByText('refused')).toBeInTheDocument();
    });
});
