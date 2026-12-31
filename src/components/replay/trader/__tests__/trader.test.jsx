/** The AI trader's tab: its state with the reason and the end, its switch, every setting with its value, and its days. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const who = vi.hoisted(() => ({ isAdmin: true }));
vi.mock('../../api', () => ({ api: {} }));
vi.mock('../../../../context/AuthContext', () => ({ useAuth: () => who }));
import { api } from '../../api';
import ConfirmProvider from '../../../ConfirmDialog';
import TraderTab from '../TraderTab';
import WatchBar from '../WatchBar';
import { TRADER_GROUPS, doingLines, doingWords, ideaWords, lasting, monthLabel, thoughtWords } from '../words';
import { FIELDS, LONG, MARKET, VIEW } from './view';

let view, onWatch;
const LONG_DAYS = [{ day: '2024-01-02', net: 900, trades: 2, brain: 'y2023-12-30' }, { day: '2024-01-03', net: -2100, trades: 1, brain: 'y2023-12-30' }, { day: '2025-12-31', net: 1200, trades: 1, brain: 2 }];
beforeEach(() => {
    localStorage.clear(); who.isAdmin = true; onWatch = vi.fn(); view = VIEW();
    Object.assign(api, { trader: vi.fn(async () => view), traderExam: vi.fn(async () => ({ u: 'NIFTY', days: LONG_DAYS })), traderDo: vi.fn(async (what) => { view = { ...view, on: what === 'start' }; return view; }), traderSettings: vi.fn(async (set) => { const f = { ...view.fields }; for (const [k, v] of Object.entries(set)) f[k] = { ...f[k], value: v ?? f[k].default, yours: v != null }; view = { ...view, fields: f }; return view; }) });
});
afterEach(() => { vi.restoreAllMocks(); });
const open = async () => { render(<MemoryRouter><ConfirmProvider><TraderTab onWatch={onWatch} /></ConfirmProvider></MemoryRouter>); return screen.findByTestId('ai-trader'); };
const state = () => screen.getAllByRole('status')[0];

describe('what it is doing', () => {
    it('off: it says how to start it, and Start starts it', async () => {
        await open();
        expect(state()).toHaveTextContent('Off'); expect(state()).toHaveTextContent('goes on by itself after a restart until you pause it');
        fireEvent.click(screen.getByRole('button', { name: 'Start practising' }));
        await waitFor(() => expect(api.traderDo).toHaveBeenCalledWith('start', undefined));
        fireEvent.click(await screen.findByRole('button', { name: 'Pause' }));
        await waitFor(() => expect(api.traderDo).toHaveBeenLastCalledWith('stop', undefined));
    });

    it('practising: which days, and how long the rest takes at this pace', async () => {
        view = VIEW({ on: true, perHour: 1845, doing: [{ what: 'day', u: 'NIFTY', day: '2024-06-04', exam: false, phase: 'trading' }, { what: 'learn', u: 'NIFTY', days: 116, pct: 45, idea: false }] });
        await open();
        expect(state()).toHaveTextContent('Practising'); expect(state()).toHaveTextContent('Practising Tue 4 Jun 2024 of NIFTY 50: trying every trade of the day'); expect(state()).toHaveTextContent('Learning from 116 days of NIFTY 50 (45%)');
        expect(state()).toHaveTextContent('1,845 days to go, about 60 minutes at this pace (1,845 an hour)');
        expect(state()).toHaveTextContent('8 days practised at the same time (as many as this computer can spare), 6 read at the same time. 188 days of prices are on this computer and are never read again.');
    });

    it('waiting: why, and until when', async () => {
        view = VIEW({ on: true, wait: { why: 'The market is open.', until: Date.parse('2026-12-31T15:50:00+05:30') }, quietUntil: Date.parse('2026-12-31T15:50:00+05:30') });
        await open();
        expect(state()).toHaveTextContent('Waiting'); expect(state()).toHaveTextContent('The market is open. It goes on at 15:50.');
    });

    it('on a server with real orders there is no switch, only the reason', async () => {
        view = VIEW({ refusal: 'This server trades real money, so the AI trader does not run here.', markets: [MARKET({ known: false, brains: [], now: null })] });
        await open();
        expect(state()).toHaveTextContent('This server trades real money'); expect(screen.queryByRole('button', { name: 'Start practising' })).toBeNull(); expect(screen.queryByText('Its exam')).toBeNull();
    });

    it('someone who is not an admin sees everything and changes nothing', async () => {
        who.isAdmin = false; await open();
        expect(screen.getByRole('button', { name: 'Start practising' })).toBeDisabled(); expect(screen.getByText(/Only an admin can start, pause or change it/)).toBeInTheDocument(); expect(screen.queryByRole('button', { name: 'Start over' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
        expect(within(screen.getByRole('dialog')).getByLabelText('Most trades a day')).toBeDisabled(); expect(within(screen.getByRole('dialog')).getByLabelText('Stop %, way 1')).toBeDisabled();
    });

    it('an older server, or one that is away, is named and can be asked again', async () => {
        api.trader = vi.fn(async () => { throw new Error('The server cannot be reached.'); });
        render(<MemoryRouter><ConfirmProvider><TraderTab onWatch={onWatch} /></ConfirmProvider></MemoryRouter>);
        expect(await screen.findByText('The AI trader cannot be shown')).toBeInTheDocument();
        api.trader = vi.fn(async () => VIEW()); fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(await screen.findByTestId('ai-trader')).toBeInTheDocument();
    });
});

describe('how good it is', () => {
    it('the verdict, the exam\'s numbers and who it is measured against', async () => {
        await open();
        expect(screen.getByTestId('verdict')).toHaveTextContent('which can still be luck'); expect(screen.getByText('Could be luck')).toBeInTheDocument();
        expect(screen.getByText('34 of 54')).toBeInTheDocument(); expect(screen.getByText('-₹5,200')).toBeInTheDocument();
        const t = screen.getByText('Traders who only guess').closest('table');
        expect(within(t).getAllByRole('row').slice(1).map((r) => r.lastChild.textContent)).toEqual(['+₹120', '-₹145', '+₹200', '+₹110', '₹0']);
        expect(within(t).getByText(/sell the call and the put at 11:10 every day \(stop 40%, until the square-off\); it made \+₹203 a day on the days before the exam/)).toBeInTheDocument();
        expect(screen.getByText('Volatility priced in')).toBeInTheDocument();
        expect(screen.getByText(/Its running total over the 2 days it traded, of 3 days so far/)).toBeInTheDocument();
    });

    it('before the first brain it says that it guesses, and draws nothing', async () => {
        view = VIEW({ markets: [MARKET({ brains: [], now: null, verdict: { kind: 'none', text: 'It has no brain yet: the first one comes after 40 days of study. Until then it guesses.' } })] });
        await open();
        expect(screen.getByTestId('verdict')).toHaveTextContent('Until then it guesses'); expect(screen.queryByText('Does it get better?')).toBeNull(); expect(screen.getByText('guessing')).toBeInTheDocument();
    });

    it('what is refused, left out or failed is counted with its reason', async () => {
        await open();
        expect(screen.getByText('12 orders, 5 days')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Orders refused and days left out/ }));
        for (const t of ['The account could not carry the margin', 'only one price a minute is stored', 'No prices of the day are stored', 'the prices are broken']) expect(screen.getByText(t)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Other ways to learn/ }));
        expect(screen.getByText(/lessons 60 → 100\. Not kept: \+0\.2 bp a day on 90 days it had left out, which can be luck/)).toBeInTheDocument();
    });
});

describe('the long exam', () => {
    const years = () => within(screen.getByText('Dec 2023 to Dec 2024').closest('table')).getAllByRole('row').slice(1).map((r) => [...r.children].map((c) => c.textContent));

    it('every year is a row: how much its brain knew, what it made and the range; it is judged on all of them together', async () => {
        view = VIEW({ markets: [MARKET({ long: LONG() })] });
        await open();
        expect(years()).toEqual([
            ['Dec 2023 to Dec 2024', '480 days', '+₹90', '-₹60 to +₹240', '+₹22,320', '-₹21,000', '248', '260'],
            ['Dec 2024 to Dec 2025', '730 days', '-₹45', '-₹200 to +₹110', '-₹11,160', '-₹21,000', '248', '260'],
            ['Dec 2025 to now', '96 days', '+₹120', '-₹60 to +₹240', '+₹10,800', '-₹21,000', '90', '60'],
        ]);
        expect(screen.getByText('Long exam, a day')).toBeInTheDocument(); expect(screen.getByText('-₹52 to +₹126')).toBeInTheDocument(); expect(screen.getByText('3 of 3 sat')).toBeInTheDocument();
        const t = screen.getByText('Traders who only guess').closest('table');
        expect(within(t).getAllByRole('row').slice(1).map((r) => r.lastChild.textContent)).toEqual(['+₹37', '-₹130', '+₹25', '+₹61', '₹0']); expect(within(t).getByText(/for each year, the one that had paid best before it/)).toBeInTheDocument();
    });

    it('a year not sat yet says so, and until all are sat the newest months are judged', async () => {
        view = VIEW({ markets: [MARKET({ long: LONG(1) })] });
        await open();
        expect(years().map((r) => r.slice(1, 3))).toEqual([['being sat now', '—'], ['waits until every stored day is practised', '—'], ['96 days', '+₹120']]);
        expect(screen.getByText('Newest months, a day')).toBeInTheDocument(); expect(screen.queryByText('Long exam, a day')).toBeNull();
    });

    it('what fewer lots and closing early added, over the same days', async () => {
        view = VIEW({ markets: [MARKET({ long: LONG() })] });
        await open();
        const t = screen.getByText('Fewer lots when it expects a wild day').closest('table'), rows = within(t).getAllByRole('row').slice(1).map((r) => r.textContent);
        expect(rows[0]).toContain('1 instead of 2, for sold options'); expect(rows[0]).toContain('-₹15-₹40 to +₹9'); expect(rows[0]).toContain('₹7,900 smaller');
        expect(rows[1]).toContain('every 10 minutes it asks whether holding on is worth it; it closes below -2 bp'); expect(rows[1]).toContain('+₹16'); expect(rows[1]).toContain('₹1,300 larger');
    });

    it('a skill that is off, or that the brain does not use, says why', async () => {
        const now = { ...MARKET().now, early: { bar: 4, bp: 0.02, se: 0.3, closed: 9, used: false }, without: { size: null, hold: null } };
        view = VIEW({ markets: [MARKET({ now })], fields: { ...FIELDS(), lotsWild: { ...FIELDS().lotsWild, value: 2 } } });
        await open();
        expect(screen.getByText(/switched off: the lots for wild days are not fewer; every trade had the same size/)).toBeInTheDocument();
        expect(screen.getByText(/on study days it had left out it added \+0\.02 ± 0\.30 bp a day, which can be luck; no trade was closed early/)).toBeInTheDocument();
    });

    it('its days are drawn, sorted and watched as the brain of their year; they are asked for once', async () => {
        view = VIEW({ markets: [MARKET({ long: LONG() })] });
        await open();
        expect(await screen.findByText(/Its running total over the 3 days it traded, of 3 days so far/)).toBeInTheDocument(); expect(api.traderExam).toHaveBeenCalledWith('NIFTY');
        fireEvent.click(within(screen.getByText('Watch its days').closest('section, div[class*="rounded"]')).getByRole('button', { name: 'Long exam' }));
        fireEvent.click(screen.getByRole('button', { name: 'Worst' })); fireEvent.click(screen.getByRole('button', { name: 'Watch Wed 3 Jan 2024' })); expect(onWatch).toHaveBeenLastCalledWith({ u: 'NIFTY', day: '2024-01-03', brain: 'y2023-12-30' });
        fireEvent.click(screen.getByRole('button', { name: 'Watch Wed 31 Dec 2025' })); expect(onWatch).toHaveBeenLastCalledWith({ u: 'NIFTY', day: '2025-12-31', brain: 2 });
        expect(api.traderExam).toHaveBeenCalledTimes(1);
    });

    it('when its days cannot be read the page says so and still shows the newest months', async () => {
        api.traderExam = vi.fn(async () => { throw new Error('The server cannot be reached.'); }); view = VIEW({ markets: [MARKET({ long: LONG() })] });
        await open();
        expect(await screen.findByText(/The days of the long exam cannot be shown: The server cannot be reached/)).toBeInTheDocument(); expect(screen.getByText(/Its running total over the 2 days it traded, of 3 days so far/)).toBeInTheDocument();
    });
});

describe('its days', () => {
    it('an exam day opens as the brain in use trades it, a practice day as it was traded then', async () => {
        await open();
        fireEvent.click(screen.getByRole('button', { name: 'Watch Tue 6 Jan 2026' })); expect(onWatch).toHaveBeenLastCalledWith({ u: 'NIFTY', day: '2026-01-06', brain: 2 });
        fireEvent.click(screen.getByRole('button', { name: 'Practice' })); fireEvent.click(screen.getByRole('button', { name: 'Watch Tue 2 May 2023' })); expect(onWatch).toHaveBeenLastCalledWith({ u: 'NIFTY', day: '2023-05-02', brain: null });
        expect(screen.getByText(/The newest 2 of 98 days it learned from/)).toBeInTheDocument(); expect(screen.getByText('waited')).toBeInTheDocument();
    });

    it('best and worst first', async () => {
        await open();
        const first = () => screen.getAllByRole('button', { name: /^Watch \w{3} \d/ })[0].getAttribute('aria-label');
        expect(first()).toBe('Watch Wed 7 Jan 2026'); fireEvent.click(screen.getByRole('button', { name: 'Best' })); expect(first()).toBe('Watch Mon 5 Jan 2026'); fireEvent.click(screen.getByRole('button', { name: 'Worst' })); expect(first()).toBe('Watch Tue 6 Jan 2026');
    });

    it('start over asks first and says what is lost', async () => {
        await open();
        fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
        const d = await screen.findByRole('dialog'); expect(d).toHaveTextContent('Its 188 days of practice, its brains and its exam are deleted for good'); expect(api.traderDo).not.toHaveBeenCalled();
        fireEvent.click(within(d).getAllByRole('button').at(-1)); await waitFor(() => expect(api.traderDo).toHaveBeenCalledWith('forget', { u: 'NIFTY' }));
    });
});

describe('its settings', () => {
    const settings = async () => { await open(); fireEvent.click(screen.getByRole('button', { name: 'Settings' })); return within(await screen.findByRole('dialog')); };

    it('every setting the server has is on the page, with its value and whether it is the default', async () => {
        const shown = TRADER_GROUPS.flatMap((g) => g.fields.map((f) => f[0]));
        expect([...shown].sort()).toEqual(Object.keys(FIELDS()).sort());
        const d = await settings();
        for (const [name, label] of TRADER_GROUPS.flatMap((g) => g.fields)) { const f = FIELDS()[name]; if (f.kind === 'number' || f.kind === 'time') expect(d.getByLabelText(label)).toHaveValue(f.kind === 'number' ? f.value : f.value); else if (f.kind === 'bool') expect(d.getByLabelText(label).checked).toBe(f.value); }
    });

    it('a number is saved, marked as yours, and goes back to its default', async () => {
        const d = await settings(), box = d.getByLabelText('Most trades a day');
        fireEvent.change(box, { target: { value: '2' } }); fireEvent.blur(box);
        await waitFor(() => expect(api.traderSettings).toHaveBeenCalledWith({ maxTrades: 2 })); expect(await d.findByText(/Yours\. Default: 4/)).toBeInTheDocument();
        fireEvent.click(d.getByRole('button', { name: 'Back to default' })); await waitFor(() => expect(api.traderSettings).toHaveBeenLastCalledWith({ maxTrades: null }));
    });

    it('markets switch on and off, and one always stays', async () => {
        const d = await settings();
        expect(d.getByRole('button', { name: 'NIFTY' })).toBeDisabled();
        fireEvent.click(d.getByRole('button', { name: 'SENSEX' })); await waitFor(() => expect(api.traderSettings).toHaveBeenCalledWith({ markets: ['NIFTY', 'SENSEX'] }));
        fireEvent.click(await d.findByRole('button', { name: 'NIFTY' })); await waitFor(() => expect(api.traderSettings).toHaveBeenLastCalledWith({ markets: ['SENSEX'] }));
    });

    it('ways to trade are edited together and saved once; a refusal keeps what was typed and says why', async () => {
        const d = await settings();
        expect(d.queryByRole('button', { name: 'Save the ways' })).toBeNull();
        fireEvent.change(d.getByLabelText('Stop %, way 1'), { target: { value: '18' } }); fireEvent.click(d.getByRole('button', { name: 'Add a way' })); fireEvent.click(d.getByRole('button', { name: 'Delete way 2' }));
        api.traderSettings.mockImplementationOnce(async () => { throw new Error('way 1: the stop (%) is a number from 0 to 95'); });
        fireEvent.click(d.getByRole('button', { name: 'Save the ways' })); expect(await d.findByRole('alert')).toHaveTextContent('Not saved: way 1'); expect(d.getByLabelText('Stop %, way 1')).toHaveValue(18);
        fireEvent.click(d.getByRole('button', { name: 'Save the ways' }));
        await waitFor(() => expect(api.traderSettings).toHaveBeenLastCalledWith({ plans: [{ how: 'BUY', away: 0, wing: 0, next: false, sl: 18, tp: 25, trail: false, hold: 30 }, { how: 'BUY', away: 0, wing: 0, next: false, sl: 20, tp: 40, trail: false, hold: 0 }] }));
        fireEvent.click(await d.findByRole('button', { name: 'Back to the default ways' })); await waitFor(() => expect(api.traderSettings).toHaveBeenLastCalledWith({ plans: null })); await waitFor(() => expect(d.getByLabelText('Stop %, way 1')).toHaveValue(15));
    });
});

describe('the ways to trade', () => {
    it('strike, protection and expiry are set per way; a bought option has no protection', async () => {
        await open(); fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
        const d = within(await screen.findByRole('dialog'));
        expect(d.getByLabelText('Away %, way 2')).toHaveValue(1); expect(d.getByLabelText('Protection %, way 2')).toHaveValue(1.5); expect(d.getByLabelText('Protection %, way 1')).toBeDisabled();
        fireEvent.change(d.getByLabelText('Protection %, way 2'), { target: { value: '2' } }); fireEvent.click(d.getByLabelText('Next expiry, way 2')); fireEvent.change(d.getByLabelText('Way 1'), { target: { value: 'SELL' } });
        expect(d.getByLabelText('Protection %, way 1')).not.toBeDisabled(); fireEvent.change(d.getByLabelText('Protection %, way 1'), { target: { value: '1' } }); fireEvent.change(d.getByLabelText('Way 1'), { target: { value: 'BUY' } });
        fireEvent.click(d.getByRole('button', { name: 'Save the ways' }));
        await waitFor(() => expect(api.traderSettings).toHaveBeenLastCalledWith({ plans: [{ how: 'BUY', away: 0, wing: 0, next: false, sl: 15, tp: 25, trail: false, hold: 30 }, { how: 'BOTH', away: 1, wing: 2, next: true, sl: 40, tp: 0, trail: false, hold: 0 }] }));
    });
});

describe('the strip over a watched day', () => {
    const T = { i: 59, ms: Date.parse('2024-06-04T09:20:00+05:30'), act: false, k: 23000, name: 'Buy the call', exits: 'stop 15%', side: 'BUY', legs: ['CE'], guess: false, expect: 35, bar: 120, why: [{ text: 'up 0.4× a normal move since the open', bp: -0.09 }] };
    const A = { ...T, i: 179, ms: T.ms + 600e3, act: true, name: 'Sell the call and the put', expect: 310, net: -450, until: T.ms + 3600e3 };
    /** A session as the strip reads it. */
    const fake = (o = {}) => {
        const subs = new Set(), s = {
            now: T.ms - 60e3, i: 47, status: 'ready', watch: { on: true, brain: 3, learnedFrom: 58, exam: true, net: -450, trades: 1, thoughts: [T, A] }, log: [], forwardTo: vi.fn(), pause: vi.fn(), takeOver: vi.fn(), ...o,
        };
        let snap = {}; const make = () => { snap = { ui: { watch: s.watch, status: s.status }, clock: { i: s.i } }; }; make();
        s.snap = (k) => snap[k]; s.subscribe = { ui: (f) => { subs.add(f); return () => subs.delete(f); }, clock: (f) => { subs.add(f); return () => subs.delete(f); } };
        s.to = (i, p = {}) => act(() => { Object.assign(s, { i, now: T.ms + (i - 59) * 5000 }, p); make(); subs.forEach((f) => f()); });
        return s;
    };

    it('says what it thinks at the clock\'s moment, and a result only once it is there', () => {
        const s = fake(), show = vi.fn(); render(<WatchBar session={s} onShow={show} />);
        const bar = screen.getByTestId('watch-bar');
        expect(bar).toHaveTextContent('brain 3, learned from 58 days, an exam day'); expect(bar).toHaveTextContent('It has not looked yet');
        fireEvent.click(screen.getByRole('button', { name: 'To its next trade' })); expect(s.forwardTo).toHaveBeenCalledWith(A.ms);
        s.to(60); expect(screen.getByTestId('watch-now')).toHaveTextContent('09:20 Waits. The best it sees, buy the call, strike 23,000, is worth +₹35 to it and it asks for ₹120. It looks at: up 0.4× a normal move since the open (-0.09 bp).');
        s.log.push({ k: 'order', by: 'ai', i: 179, o: { sym: 'CE23000' } }, { k: 'order', by: 'ai', i: 179, o: { sym: 'PE23000' } });
        s.to(180); expect(screen.getByTestId('watch-now')).toHaveTextContent('09:30 Sell the call and the put, strike 23,000 (stop 15%). It expects +₹310 after charges.'); expect(show.mock.calls.map((c) => c[0])).toEqual(['CE23000', 'PE23000']);
        expect(bar).not.toHaveTextContent('450'); expect(screen.getByRole('button', { name: 'No more trades' })).toBeDisabled();
        s.to(800); expect(bar).toHaveTextContent('1 trade closed: -₹450 after charges');
        fireEvent.click(screen.getByRole('button', { name: 'Thoughts so far' })); expect(screen.getAllByRole('listitem').map((x) => x.textContent.slice(0, 5))).toEqual(['09:30', '09:20']);
        fireEvent.click(screen.getByRole('button', { name: 'Take over' })); expect(s.takeOver).toHaveBeenCalled();
    });

    it('while a trade is on it says each time why it holds or closes; an early close is not a trade of its own', () => {
        const H = { i: 299, ms: T.ms + 1200e3, hold: true, act: false, name: 'Sell the call and the put', expect: 90, now: -120, bar: -140, why: [{ text: 'the trade has 40% of its stop left', bp: 0.4 }] }, C = { ...H, i: 419, ms: T.ms + 1800e3, act: true, expect: -210, now: -450 };
        const a = { ...A, lots: 1, small: true, wild: { is: true, times: 1.62 }, until: C.ms }, s = fake(); s.watch = { ...s.watch, before: '2024-12-30', brain: 'y2024-12-30', learnedFrom: 730, thoughts: [T, a, H, C] }; s.to(180); render(<WatchBar session={s} onShow={() => {}} />);
        const now = screen.getByTestId('watch-now');
        expect(screen.getByTestId('watch-bar')).toHaveTextContent('the brain that knew only the 730 days before Mon 30 Dec 2024');
        expect(now).toHaveTextContent('It expects a wild day (1.6× the move that is priced in), so only 1 lot.'); expect(screen.getByRole('button', { name: 'No more trades' })).toBeDisabled();
        s.to(300); expect(now).toHaveTextContent('Holds its trade (-₹120 now). Holding on is worth +₹90 to it; it closes below -₹140. It looks at: the trade has 40% of its stop left (+0.4 bp).');
        s.to(420); expect(now).toHaveTextContent('Closes its trade (-₹450 now): it expects holding on to change that by -₹210.'); expect(screen.getByTestId('watch-bar')).toHaveTextContent('1 trade closed: -₹450 after charges');
    });

    it('after taking over it keeps the trader\'s own result to itself until the day is over', () => {
        const s = fake(); s.watch = { ...s.watch, on: false }; s.to(300); render(<WatchBar session={s} onShow={() => {}} />);
        expect(screen.getByTestId('watch-bar')).toHaveTextContent('You took over from the AI trader. When the day is over'); expect(screen.getByTestId('watch-bar')).not.toHaveTextContent('450');
        s.to(4499, { status: 'ended' }); expect(screen.getByTestId('watch-bar')).toHaveTextContent('By itself it made -₹450 on this day with 1 trade');
    });

    it('thoughts in words', () => {
        expect(thoughtWords({ ...A, guess: true })).toMatch(/A guess: it had learned nothing yet/); expect(thoughtWords({ ...T, guess: true })).toBe('Waits. It had learned nothing yet and trades at random.');
        expect(thoughtWords({ ...T, not: 'it had used up its trades for the day' })).toBe('Would like to: buy the call, strike 23,000, but it had used up its trades for the day.');
        expect(lasting(0.5)).toBe('about 30 minutes'); expect(lasting(5)).toBe('about 5 hours'); expect(lasting(72)).toBe('about 3 days'); expect(lasting(0)).toBeNull();
        expect(ideaWords({ sets: 8, depth: 4 }, { sets: 8, depth: 3 })).toBe('conditions 3 → 4'); expect(doingWords({ what: 'exam' }, 'NIFTY 50')).toMatch(/Marking its NIFTY 50 exam/);
        expect(doingWords({ what: 'year', year: '2023-12-30', days: 500, pct: 40 }, 'NIFTY 50')).toBe('Long exam, the year from Sat 30 Dec 2023: a brain that knows only the 500 days before it (40%)'); expect(monthLabel('2024-01-01', -1)).toBe('Dec 2023');
        const day = (d, phase) => ({ what: 'day', u: 'NIFTY', day: d, phase }), names = { NIFTY: 'NIFTY 50' };
        expect(doingLines([day('2024-06-04', 'trading'), day('2024-06-05', 'trading'), day('2024-06-06', 'reading'), day('2024-06-07', 'waiting to be read'), { what: 'learn', u: 'NIFTY', days: 60 }], names)).toEqual(['Trying every trade of 2 days, reading 1, 1 waiting to be read (NIFTY 50)', 'Learning from 60 days of NIFTY 50']);
    });
});
