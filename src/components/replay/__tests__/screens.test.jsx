/** Replay Trading's screens, on a hand-made day: starting one, trading it, its settings, and what the chart says is missing. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('lightweight-charts', async () => import('./lwc.js'));
vi.mock('../api', () => ({ api: {} }));
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ isAdmin: true }) }));
import { api } from '../api';
import ConfirmProvider from '../../ConfirmDialog';
import Replay from '../../../pages/Replay';
import SettingField from '../SettingField';
import { day, RULES, CE } from '../engine/__tests__/fake';
import { made } from './lwc';
import { VIEW } from '../trader/__tests__/view';

const f = (value, def = value, extra = {}) => ({ value, default: def, yours: value !== def, kind: typeof value === 'boolean' ? 'bool' : 'number', min: 0, max: 1e9, step: 1, ...extra });
const PREFS = () => ({
    capital: f(500000), brokerage: f(20), lots: f(1, 1, { min: 1 }), product: f('INTRADAY', 'INTRADAY', { kind: 'pick', options: ['INTRADAY', 'NORMAL'] }), slPct: f(0), tpPct: f(0), maxTakePct: f(25), staleSec: f(120), stopBufferPct: f(10), squareOffMin: f(20),
    depthCost: f(true), pauseOnFill: f(true), confirmOrders: f(false), hideDate: f(false), startTime: f('09:20', '09:20', { kind: 'time' }), speed: f(1, 1, { kind: 'pick', options: [1, 2, 5, 60] }), chainStrikes: f(12), historyDays: f(5), fineTicks: f(false),
});
const INSTRUMENTS = [{ u: 'NIFTY', kind: 'index', name: 'NIFTY 50', days: 2 }, { u: 'BANKEX', kind: 'index', name: 'BANKEX', days: 1, note: 'BANKEX options have hardly traded.' }, { u: 'CRUDEOIL', kind: 'mcx', name: 'Crude Oil', days: 1 }];
let D, saved;

beforeEach(() => {
    localStorage.clear(); made.length = 0; saved = [];
    window.matchMedia = (q) => ({ matches: q.includes('min-width'), media: q, addEventListener() {}, removeEventListener() {} });       // a wide screen: every panel is there
    D = day({ n: 4500, idx: { c: (i) => 23000 + i / 100 }, ce: { c: (i) => 100 + i / 100, bid: (i) => 99.9 + i / 100, ask: (i) => 100.1 + i / 100 }, pe: { c: (i) => 100 - i / 200 } });
    const rules = { ...RULES, grade: 'Q', prevDay: null, nextDay: null, expiries: RULES.expiries.map((e) => ({ ...e, prefix: 'CE', from: ['bars5'] })) };
    Object.assign(api, {
        prefs: vi.fn(async () => PREFS()), instruments: vi.fn(async () => INSTRUMENTS),
        days: vi.fn(async (u) => ({ u, readAt: Date.now(), missing: 1, why: { 'no option prices are stored for this day': 1 }, days: [['2024-06-03', 'B'], ['2024-06-04', 'Q']] })),
        sessions: vi.fn(async () => ({ sessions: [], total: 0 })), day: vi.fn(async () => rules), pack: vi.fn(async ({ part }) => (part === 'base' ? D.base : D.opts)),
        history: vi.fn(async ({ sym }) => ({ sym, days: [], missing: [], pending: [], daily: [] })), check: vi.fn(async (b) => ({ margin: { rupees: 1000 * b.legs.length, parts: [] }, order: b.order ? { ok: true } : null })),
        createSession: vi.fn(async (doc) => { saved.push(doc); return { id: 's1' }; }), updateSession: vi.fn(async (id, doc) => { saved.push(doc); return { id }; }), session: vi.fn(async () => { throw new Error('This session is not there any more.'); }),
        settings: vi.fn(async () => ({ fields: {}, cache: { days: 0, bytes: 0 } })), savePrefs: vi.fn(async (set) => { const p = PREFS(); for (const [k, v] of Object.entries(set)) p[k] = { ...p[k], value: v ?? p[k].default, yours: v != null }; return p; }),
    });
});
afterEach(() => { vi.restoreAllMocks(); });

const page = (path = '/replay') => render(<MemoryRouter initialEntries={[path]}><ConfirmProvider><Replay /></ConfirmProvider></MemoryRouter>);
const start = async () => {
    page();
    fireEvent.click(await screen.findByTitle(/^Tue 4 Jun 2024/));
    fireEvent.click(screen.getByRole('button', { name: /^Start NIFTY 50/ }));
    await screen.findByTestId('replay-terminal');
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Buy 23000 CE at the market/ }).length).toBeGreaterThan(0));
};

describe('starting a day', () => {
    it('offers the stored days with how real they are, and says what is left out', async () => {
        page();
        expect(await screen.findByTitle(/^Tue 4 Jun 2024/)).toBeEnabled();
        expect(screen.getByText(/1 trading day is not offered: no option prices are stored for this day/)).toBeInTheDocument();
        expect(screen.getByText('5 seconds + real quotes')).toBeInTheDocument();
    });

    it('shows what someone should know about a market first', async () => {
        page();
        fireEvent.click(await screen.findByRole('button', { name: 'BANKEX' }));
        expect(await screen.findByRole('note')).toHaveTextContent('hardly traded');
    });

    it('a slow answer for the market picked before never hides the days of the one picked now', async () => {
        const late = {};
        const answer = (u, days) => ({ u, readAt: Date.now(), missing: 0, why: {}, days });
        api.days = vi.fn((u) => new Promise((ok, no) => { late[u] = { ok: (days) => ok(answer(u, days)), no }; }));
        page();
        const bankex = await screen.findByRole('button', { name: 'BANKEX' });
        await waitFor(() => expect(late.NIFTY).toBeTruthy());
        fireEvent.click(bankex);
        await waitFor(() => expect(late.BANKEX).toBeTruthy());
        await act(async () => late.BANKEX.ok([['2024-06-03', 'Q']]));
        expect(await screen.findByTitle(/^Mon 3 Jun 2024/)).toBeInTheDocument();
        await act(async () => late.NIFTY.ok([['2024-06-04', 'Q']]));                 // the first question's answer, too late
        expect(screen.getByTitle(/^Mon 3 Jun 2024/)).toBeInTheDocument();
        expect(screen.queryByText('Reading which days are stored…')).toBeNull();
        // a failure of the current one is shown, and asking again works
        fireEvent.click(screen.getByTitle('Look again which days are stored'));
        await act(async () => late.BANKEX.no(new Error('The database is not reachable.')));
        expect(screen.getByText(/The database is not reachable/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        await act(async () => late.BANKEX.ok([['2024-06-03', 'Q']]));
        expect(await screen.findByTitle(/^Mon 3 Jun 2024/)).toBeInTheDocument();
    });

    it('opens the day at the chosen time and asks for that day only', async () => {
        await start();
        expect(screen.getByLabelText('Replay clock')).toHaveTextContent('09:20:00');
        expect(api.day.mock.calls[0].slice(0, 2)).toEqual(['NIFTY', '2024-06-04']);
        expect(api.createSession).not.toHaveBeenCalled();      // nothing is saved before something is done
    });

    it('a saved session that is gone says so and offers a new start', async () => {
        page('/replay?session=gone');
        expect(await screen.findByTitle(/^Tue 4 Jun 2024/)).toBeInTheDocument();
        await waitFor(() => expect(api.session).toHaveBeenCalledWith('gone'));
        expect(screen.queryByTestId('replay-terminal')).toBeNull();
    });

    it('an older server is named, not crashed on', async () => {
        api.prefs = vi.fn(async () => []);
        page();
        expect(await screen.findByRole('alert')).toHaveTextContent('Replay Trading cannot start');
    });
});

describe('trading it', () => {
    it('buys at the ask of the clock, shows the position and saves the session at once', async () => {
        await start();
        await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: /^Buy 23000 CE at the market/ })[0]); });
        await waitFor(() => expect(saved.length).toBeGreaterThan(0));
        const o = saved[0].log.find((e) => e.k === 'order');
        expect(o.o).toMatchObject({ sym: CE, side: 'BUY', type: 'MARKET', lots: 1 });
        const account = screen.getByRole('region', { name: 'Account' });
        await waitFor(() => expect(within(account).getByText('+1')).toBeInTheDocument());
        expect(within(account).getByText('100.70')).toBeInTheDocument();                                  // the ask in the slot that ended at 09:20:00
    });

    it('the lots box can be emptied and typed anew; left empty it shows the lots it had', async () => {
        await start();
        const lots = within(screen.getByRole('complementary', { name: 'Trading' })).getByLabelText('Lots');
        const type = (value) => fireEvent.change(lots, { target: { value } });
        type('5');
        type('');
        expect(lots).toHaveValue(null);                                                // it stays empty while somebody types
        type('3');
        expect(lots).toHaveValue(3);                                                   // not 13
        fireEvent.click(screen.getByRole('button', { name: 'One lot more' }));
        expect(lots).toHaveValue(4);
        type(''); fireEvent.blur(lots);
        expect(lots).toHaveValue(4);
        type('0'); fireEvent.blur(lots);
        expect(lots).toHaveValue(4);
        type('2.6'); fireEvent.blur(lots);
        expect(lots).toHaveValue(3);
        await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: /^Buy 23000 CE at the market/ })[0]); });
        await waitFor(() => expect(saved.length).toBeGreaterThan(0));
        expect(saved[0].log.find((e) => e.k === 'order').o.lots).toBe(3);
    });

    it('a waiting order can be changed from the orders table', async () => {
        await start();
        const panel = screen.getByRole('complementary', { name: 'Trading' }), account = screen.getByRole('region', { name: 'Account' });
        fireEvent.click(within(panel).getByText('Limit'));
        fireEvent.change(within(panel).getByLabelText(/^Limit price of 23000 CE/), { target: { value: '60' } });
        await act(async () => { fireEvent.click(within(panel).getAllByRole('button', { name: /^Buy/ })[0]); });
        fireEvent.click(within(account).getByText(/^Orders/));
        fireEvent.click(await within(account).findByRole('button', { name: 'Change' }));
        const box = screen.getByRole('dialog', { name: /Change the order/ });
        fireEvent.change(within(box).getByLabelText('Lots'), { target: { value: '3' } });
        fireEvent.change(within(box).getByLabelText('Limit price'), { target: { value: '55' } });
        await act(async () => { fireEvent.click(within(box).getByRole('button', { name: 'Save' })); });
        await waitFor(() => expect(within(account).getByText('55.00')).toBeInTheDocument());
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('no candle handed to a chart is later than the clock', async () => {
        await start();
        const clock = Date.parse('2024-06-04T09:20:00+05:30') / 1000 + 19800;                              // the chart's times are IST
        const candles = made.flatMap((c) => c.series.flatMap((s) => s.data)).filter((d) => d && d.time);
        expect(candles.length).toBeGreaterThan(0);
        expect(Math.max(...candles.map((d) => d.time))).toBeLessThan(clock);
    });
});

describe('earlier sessions', () => {
    it('asks again while one is being prepared, and names one that is not stored', async () => {
        const one = (d, m = [0, 1]) => ({ day: d, t0: Date.parse(`${d}T09:15:00+05:30`), from: 'bars', m, o: m.map(() => 9000), h: m.map(() => 9100), l: m.map(() => 8900), c: m.map(() => 9000), v: m.map(() => 10) });
        let ready = false;
        api.history = vi.fn(async ({ sym }) => ({ sym, daily: [], days: [one('2024-05-29'), ...(ready ? [one('2024-06-03')] : [])], missing: ['2024-05-28', '2024-05-31'], pending: ready ? [] : ['2024-06-03'] }));
        await start();
        expect((await screen.findAllByText(/^Preparing Mon 3 Jun 2024…/)).length).toBeGreaterThan(0);
        expect(screen.getAllByText('Not stored: Fri 31 May 2024').length).toBeGreaterThan(0);              // 28 May is before the first stored day: no gap
        ready = true;
        await waitFor(() => expect(screen.queryAllByText(/^Preparing/)).toHaveLength(0), { timeout: 7000 });
        expect(screen.getAllByText('Not stored: Fri 31 May 2024').length).toBeGreaterThan(0);
    }, 15000);
});

describe('a setting', () => {
    const field = (over = {}) => ({ value: 10, default: 10, yours: false, kind: 'number', min: 1, max: 100, step: 1, ...over });
    it('shows the default, saves a change and can be put back', async () => {
        const save = vi.fn(async () => {});
        const { rerender } = render(<SettingField field={field()} name="stopBufferPct" label="Limit of a stop order" unit="%" onSave={save} />);
        expect(screen.getByText(/^Default\./)).toBeInTheDocument();
        const box = screen.getByLabelText('Limit of a stop order');
        fireEvent.change(box, { target: { value: '15' } });
        await act(async () => { fireEvent.blur(box); });
        expect(save).toHaveBeenCalledWith({ stopBufferPct: 15 });
        rerender(<SettingField field={field({ value: 15, yours: true })} name="stopBufferPct" label="Limit of a stop order" unit="%" onSave={save} />);
        expect(screen.getByText(/Yours\. Default: 10 %/)).toBeInTheDocument();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Back to default' })); });
        expect(save).toHaveBeenLastCalledWith({ stopBufferPct: null });
    });

    it('a refused value is said in the server\'s words', async () => {
        render(<SettingField field={field()} name="speed" label="Speed" onSave={async () => { throw new Error('speed is a number from 1 to 100'); }} />);
        fireEvent.change(screen.getByLabelText('Speed'), { target: { value: '900' } });
        await act(async () => { fireEvent.blur(screen.getByLabelText('Speed')); });
        expect(screen.getByRole('alert')).toHaveTextContent('Not saved: speed is a number from 1 to 100');
    });
});

describe('the AI trader', () => {
    const slot = (hhmm) => (Date.parse(`2024-06-04T${hhmm}:00+05:30`) - Date.parse('2024-06-04T09:15:00+05:30')) / 5000 - 1;
    const its = () => {
        const ms = (hhmm) => Date.parse(`2024-06-04T${hhmm}:00+05:30`), book = { seq: 0, capital: 500000, orders: [], positions: {}, trades: [], realised: 0, charges: 0, curve: [], peak: 0, maxDrawdown: 0, news: [], fills: [] };
        const t = (hhmm, o) => ({ i: slot(hhmm), ms: ms(hhmm), act: false, k: 23000, name: 'Sell the call', exits: 'stop 40%', side: 'SELL', legs: ['CE'], guess: false, expect: 300, bar: 100, why: [], ...o });
        return {
            u: 'NIFTY', day: '2024-06-04', lastDay: '2024-06-04', startMs: ms('09:18'), clockMs: ms('09:18'), name: '', note: '',
            log: [{ k: 'head', v: 1, grid: { t0: ms('09:15'), stepMs: 5000 }, startMs: ms('09:18'), terms: { capital: 500000, brokerage: 20, fineTicks: false }, base: { i: slot('09:18'), book, rules: { maxTakePct: 25, staleSec: 120, stopBufferPct: 10, squareOffMin: 20, depthCost: true } }, alerts: [], extra: {} },
                { i: slot('09:30'), k: 'order', o: { sym: CE, side: 'SELL', type: 'MARKET', product: 'INTRADAY', lots: 1, sl: { pct: 40 } }, m: { ok: true } }],
            watch: { brain: 2, learnedFrom: 96, exam: true, net: -700, trades: 1, thoughts: [t('09:20', {}), t('09:30', { act: true, net: -700, until: ms('15:10') })] },
        };
    };

    it('has its own tab, kept in the address; a day of it opens, plays its orders, and leaving comes back to it', async () => {
        const v = VIEW(); Object.assign(api, { trader: vi.fn(async () => v), traderDay: vi.fn(async () => its()) });
        page('/replay?view=ai');
        fireEvent.click(await screen.findByRole('button', { name: 'Watch Tue 6 Jan 2026' }));
        await screen.findByTestId('replay-terminal');
        expect(api.traderDay).toHaveBeenCalledWith({ u: 'NIFTY', day: '2026-01-06', brain: 2 });
        const bar = screen.getByTestId('watch-bar'); expect(bar).toHaveTextContent('Watching the AI trader'); expect(screen.getByText(/nothing is saved unless you take over/)).toBeInTheDocument();
        fireEvent.click(within(bar).getByRole('button', { name: 'To its next trade' }));
        await waitFor(() => expect(screen.getByLabelText('Replay clock')).toHaveTextContent('09:30:00')); expect(await screen.findByRole('tab', { name: /Positions.*1/ })).toBeInTheDocument();
        expect(screen.getByTestId('watch-now')).toHaveTextContent('Sell the call, strike 23,000 (stop 40%). It expects +₹300 after charges.');
        fireEvent.click(screen.getByRole('button', { name: 'Leave: back to the AI trader' }));
        expect(await screen.findByTestId('ai-trader')).toBeInTheDocument(); expect(api.createSession).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('tab', { name: 'Practise yourself' })); expect(await screen.findByTitle(/^Tue 4 Jun 2024/)).toBeInTheDocument();
    });
});
