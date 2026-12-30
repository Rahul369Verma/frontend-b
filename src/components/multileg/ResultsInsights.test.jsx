/** The Results analyses on the server's own answers (30-Dec-2026): what each shows, and what is said when something fails. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('axios', () => { const api = {}; for (const m of ['get', 'post', 'delete']) api[m] = vi.fn(); return { default: api, ...api }; });
vi.mock('../singleleg/legstop/useLegStopLinks.js', () => ({ default: () => ({ allowed: true, bySource: new Map() }) }));
import axios from 'axios';
import { LossAnatomyPanel, PnlExplainPanel, TradePnlExplain, FillQualityPanel, ReconcilePanel } from './ResultsInsights.jsx';
import { INS } from './resultsInsights.fixture.js';

const copy = (x) => JSON.parse(JSON.stringify(x));
const fail = (error, status = 500) => Object.assign(new Error('Request failed'), { response: { status, data: { error } } });
let net, calls;
beforeEach(() => {
    localStorage.clear(); calls = [];
    net = {
        'get multileg/loss-anatomy': INS.anatomy, 'get multileg/pnl-explain': INS.explain, 'get multileg/fill-quality': INS.fills, 'get multileg/twins': { pairs: [], from: '2026-12-01' },
        'get broker/reconcile': INS.reconcile, 'get broker/statement': INS.statement,
    };
    for (const m of ['get', 'post', 'delete']) {
        axios[m].mockImplementation(async (url, a, b) => {
            const path = `${m} ${url.replace(/^.*?\/api\//, '')}`; calls.push([path, m === 'get' ? a?.params : a, b]);
            const x = net[path] ?? {}; return { data: typeof x === 'function' ? await x(m === 'get' ? a?.params : a) : copy(x) };
        });
    }
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const settle = () => act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); });
const show = async (ui) => { render(<MemoryRouter>{ui}</MemoryRouter>); const b = screen.queryAllByRole('button', { expanded: false })[0]; if (b) fireEvent.click(b); await settle(); };
const press = async (name) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };
const text = () => document.body.textContent;
const sent = (path) => calls.filter(([k]) => k === path).map(([, b]) => b);
const FILTERS = { mode: 'LIVE' };

describe('Leg stops', () => {
    it('says what the stops did, per book, and lists each', async () => {
        await show(<LossAnatomyPanel params={FILTERS} />); expect(sent('get multileg/loss-anatomy')).toEqual([FILTERS]);
        expect(screen.getByTestId('anatomy-headline').textContent).toContain('1 of 2 stops was a whipsaw'); expect(screen.getByTestId('anatomy-headline').textContent).toContain('cost ₹10,140');
        expect(text()).toContain('2 of 3 stopped round trips measured'); expect(text()).toContain('1 not yet'); expect(text()).toContain('By deployment (2)');
        const all = screen.getByText(/Every measured stop/).closest('details'); expect(within(all).getAllByText('24500 CE')).toHaveLength(2); expect(within(all).getByText('whipsaw')).toBeTruthy(); expect(within(all).getAllByText('198.00')).toHaveLength(2);
    });
    it('one press measures one batch, is followed until it ends, and can be pressed again', async () => {
        vi.useFakeTimers(); let job = null, runs = 0;
        net['get multileg/loss-anatomy'] = (p) => { if (p.run) { runs++; job = { status: 'running', done: 0, total: 1, leftAfter: 3 }; } return { ...copy(INS.anatomy), job }; };
        await show(<LossAnatomyPanel params={FILTERS} />); await press('Measure 1 now'); expect(runs).toBe(1); expect(text()).toContain('Measuring… 0/1 (3 more after this batch)');
        job = null; await act(async () => { await vi.advanceTimersByTimeAsync(5000); }); await settle(); expect(runs).toBe(1); expect(sent('get multileg/loss-anatomy').at(-1)).toEqual(FILTERS);
        const n = calls.length; await act(async () => { await vi.advanceTimersByTimeAsync(20000); }); expect(calls).toHaveLength(n);
        await press('Measure 1 now'); expect(runs).toBe(2);
    });
    it('a batch that could not start, or failed, says why; so does the panel itself', async () => {
        net['get multileg/loss-anatomy'] = (p) => { if (p.run) throw fail('the tape is not here'); return copy(INS.anatomy); };
        await show(<LossAnatomyPanel params={FILTERS} />); await press('Measure 1 now'); expect(text()).toContain('The last measurement failed: the tape is not here'); expect(screen.getByRole('button', { name: 'Measure 1 now' }).disabled).toBe(false);
        cleanup(); localStorage.clear(); net['get multileg/loss-anatomy'] = () => { throw fail('database is slow'); }; await show(<LossAnatomyPanel params={FILTERS} />); expect(text()).toContain('Could not load: database is slow');
        cleanup(); localStorage.clear(); net['get multileg/loss-anatomy'] = { ...INS.anatomy, totals: { judged: 0 }, rows: [], byMode: [], byDeployment: [] }; await show(<LossAnatomyPanel params={FILTERS} />); expect(text()).toContain('No leg stop of these round trips has been measured yet');
    });
});

describe('P&L explain', () => {
    it('splits the P&L by cause and counts what it could not explain', async () => {
        await show(<PnlExplainPanel params={FILTERS} />); const t = INS.explain.totals;
        expect(screen.getByTestId('explain-headline').textContent).toContain('2 round trips explained (1 not: the index at entry or exit was not recorded ×1)');
        expect(text()).toContain('Booked vs legs'); expect(text()).toContain(`on ${t.slippageMeasured.entry} trades`); expect(text()).toContain('Each round trip (3 of 3');
        const each = screen.getByText(/Each round trip/).closest('details'); expect(within(each).getAllByText('+0.24%')).toHaveLength(2);
        cleanup(); localStorage.clear(); net['get multileg/pnl-explain'] = () => { throw fail('too many trades'); }; await show(<PnlExplainPanel params={FILTERS} />); expect(text()).toContain('Could not load: too many trades');
    });
    it('one round trip is asked for only when opened: its legs, its slippage, or why it is not explained', async () => {
        net['get multileg/pnl-explain'] = ({ ids }) => ({ ...copy(INS.explain), trades: INS.explain.trades.filter((x) => x.id === ids) });
        render(<TradePnlExplain tradeId="t2" />); expect(calls).toHaveLength(0); await press(/P&L explained/); expect(sent('get multileg/pnl-explain')).toEqual([{ ids: 't2' }]);
        const box = screen.getByTestId('trade-explain'); expect(box.textContent).toContain('by its leg stop'); expect(box.textContent).toContain('with the structure'); expect(box.textContent).toContain('booked vs legs'); expect(box.textContent).toContain('entry -₹52 (2 legs)');
        cleanup(); render(<TradePnlExplain tradeId="t3" />); await press(/P&L explained/); expect(screen.getByTestId('trade-explain-why').textContent).toContain('the index at entry or exit was not recorded');
        cleanup(); render(<TradePnlExplain tradeId="gone" />); await press(/P&L explained/); expect(text()).toContain('no closed, counted round trip'); cleanup(); render(<TradePnlExplain />); expect(text()).toBe('');
    });
});

it('Exit fills: per book, whole exits, the worst ones; the twins fail on their own', async () => {
    net['get multileg/twins'] = () => { throw fail('twins are off'); };
    await show(<FillQualityPanel params={FILTERS} />); expect(text()).toContain('LIVE'); expect(text()).toContain('4 / 0'); expect(text()).toContain(`The worst fills (${INS.fills.worstLegs.length})`); expect(text()).toContain('Could not load: twins are off');
    cleanup(); localStorage.clear(); net['get multileg/fill-quality'] = () => { throw fail('no'); }; await show(<FillQualityPanel params={FILTERS} />); expect(text()).toContain('Could not load: no');
});

describe('Broker reconciliation', () => {
    it('counts what differs, names each difference, and the notes part by part', async () => {
        await show(<ReconcilePanel />); expect(screen.getByTestId('reconcile-headline').textContent).toContain('4 of 4 LIVE orders checked'); expect(screen.getByTestId('reconcile-headline').textContent).toContain('1 broker fill(s) belong to no LIVE multi-leg order');
        expect(text()).toContain('price differs (ours ₹198, broker ₹199)'); expect(text()).toContain('5 fills · scheduled'); expect(text()).toContain('this server does not run the trading engines.');
        expect(screen.getByTestId('note-parts').textContent).toContain('STT'); expect(screen.getByTestId('statement-line').textContent).toContain('1 LIVE round trips on 1 days'); expect(text()).toContain('contract notes on 1 day(s): ₹260');
    });
    it('the dates stay when other days are read or cannot be, so another try is always possible', async () => {
        let ok; await show(<ReconcilePanel />); net['get broker/reconcile'] = () => new Promise((r) => { ok = r; });
        fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-10-01' } }); await settle(); expect(text()).toContain('Loading the reconciliation'); expect(screen.getByLabelText('From').value).toBe('2026-10-01'); await act(async () => { ok(copy(INS.reconcile)); });
        net['get broker/reconcile'] = () => { throw fail('at most 400 days at a time', 400); }; fireEvent.change(screen.getByLabelText('From'), { target: { value: '2024-01-01' } }); await settle(); expect(text()).toContain('at most 400 days at a time');
        net['get broker/reconcile'] = INS.reconcile; fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-11-01' } }); await settle(); expect(screen.getByTestId('reconcile-headline')).toBeTruthy(); expect(sent('get broker/reconcile').at(-1).from).toBe('2026-11-01');
    });
    it('a snapshot now: taken, an earlier copy kept, or why not', async () => {
        await show(<ReconcilePanel />); net['post broker/snapshot'] = { day: '2026-12-30', counts: { fills: 4, orders: 6 }, errors: ['positions: timeout'] }; await press('Snapshot now'); expect(text()).toContain('Saved 2026-12-30: 4 fills, 6 orders — positions: timeout'); expect(sent('get broker/reconcile')).toHaveLength(2);
        net['post broker/snapshot'] = { kept: true, why: 'the new read was empty' }; await press('Snapshot now'); expect(text()).toContain('Kept the earlier copy: the new read was empty');
        net['post broker/snapshot'] = () => { throw fail('Fyers is not logged in on this server', 409); }; await press('Snapshot now'); expect(text()).toContain('Not taken: Fyers is not logged in');
    });
    it('a contract note is saved or refused in the server\'s words; one that could not be removed says so', async () => {
        await show(<ReconcilePanel />); const form = within(screen.getByTestId('contract-note-form'));
        fireEvent.change(form.getByLabelText('Trade date'), { target: { value: '2026-12-15' } }); fireEvent.change(form.getByLabelText('Note number'), { target: { value: 'CN-9' } }); fireEvent.change(form.getByLabelText(/^STT/), { target: { value: '91.5' } });
        net['post broker/contract-notes'] = () => { throw fail('stt is not a number', 400); }; await press('Save note'); expect(text()).toContain('Not saved: stt is not a number');
        net['post broker/contract-notes'] = { ok: true }; await press('Save note'); expect(sent('post broker/contract-notes').at(-1)).toEqual({ day: '2026-12-15', noteNumber: 'CN-9', stt: '91.5' }); expect(text()).toContain('Saved.');
        net['delete broker/contract-notes/2026-12-15'] = () => { throw fail('database is slow'); }; await press('remove'); expect(text()).toMatch(/Note of .* not removed: database is slow/);
        const n = sent('get broker/reconcile').length; net['delete broker/contract-notes/2026-12-15'] = {}; await press('remove'); expect(sent('get broker/reconcile')).toHaveLength(n + 1);
    });
    it('a download asks for the file; a refusal arrives as a file too and is read', async () => {
        URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn(); const names = []; const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { names.push(this.download); });
        await show(<ReconcilePanel />); fireEvent.change(screen.getByLabelText('Monthly statement'), { target: { value: '2026-11' } }); await settle(); expect(sent('get broker/statement').at(-1)).toEqual({ month: '2026-11' });
        const [month, year] = screen.getAllByRole('button', { name: 'Download CSV' }); fireEvent.click(month); await settle(); expect(sent('get broker/statement').at(-1)).toEqual({ month: '2026-11', format: 'csv' });
        const fy = screen.getByLabelText(/F&O tax/); fireEvent.change(fy, { target: { value: fy.options[1].value } }); fireEvent.click(year); await settle(); expect(names).toEqual(['live-statement-2026-11.csv', `fno-pnl-FY${fy.options[1].value}.csv`]);
        net['get broker/tax-pnl'] = () => { throw Object.assign(new Error('Request failed with status code 500'), { response: { data: { text: async () => '{"error":"the trades could not be read"}' } } }); };
        fireEvent.click(year); await settle(); expect(text()).toContain('Download failed: the trades could not be read');
        net['get broker/tax-pnl'] = () => { throw new Error('Network Error'); }; fireEvent.click(year); await settle(); expect(text()).toContain('Download failed: Network Error'); click.mockRestore();
        net['get broker/statement'] = () => { throw fail('no such month'); }; fireEvent.change(screen.getByLabelText('Monthly statement'), { target: { value: '2026-10' } }); await settle(); expect(text()).toContain('The statement of 2026-10 could not be read: no such month');
    });
});
