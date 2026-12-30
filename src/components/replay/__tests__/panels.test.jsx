/** Replay Trading's panels on the real session engine: the wide option chain, the book, the account strip, menus and windows. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
vi.mock('../api', () => ({ api: {} }));
const who = vi.hoisted(() => ({ isAdmin: true }));
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => who }));
vi.mock('../../viz/EquityChart', () => ({ default: ({ rows, tipLabel }) => <p data-testid="equity">{rows.map((r, k) => `${r.cum.toFixed(0)}|${tipLabel({ ...r, i: k + 1 })}`).join(';')}</p> }));
import { api } from '../api';
import { ConfirmContext } from '../../confirmContext';
import { ReplaySession } from '../engine/session.js';
import { day, pack, sym, KNOBS, RULES } from '../engine/__tests__/fake';
import OptionChain from '../panels/OptionChain';
import DepthPanel from '../panels/DepthPanel';
import BottomPanel from '../panels/BottomPanel';
import ChartMenu from '../charts/ChartMenu';
import DrawingBar from '../charts/DrawingBar';
import IndicatorDialog from '../charts/IndicatorDialog';
import StrikePicker from '../StrikePicker';
import QuickTrade from '../QuickTrade';
import SettingsDrawer from '../SettingsDrawer';
import { KeysDialog, OrderDialog, ProtectDialog, ResetDialog } from '../Dialogs';
import { statsOf, tradesCsv } from '../stats';

const EXP = '2024-06-06', N = 4500, at = (hhmm) => Date.parse(`2024-06-04T${hhmm}:00+05:30`);
const STRIKES = [22900, 22950, 23000, 23050, 23100];
const VALUES = { ...KNOBS, lots: 1, product: 'INTRADAY', pauseOnFill: false, speed: 1, fineTicks: false, chainStrikes: 12, hideDate: false };
/** A chain of five strikes round 23,000; the calls rise by ₹1 a minute, the puts fall. */
function server() {
    const { base } = day({ n: N });
    const one = (k, type, j) => { const up = type === 'CE' ? 1 : -1, c = (i) => 200 + up * (23000 - k) / 5 + (up * i) / 12; return sym({ sym: `${type}${k}`, kind: 'option', type, k, poi: 90000 }, N, { c, bid: (i) => c(i) - 0.1, ask: (i) => c(i) + 0.1, bq: 250, aq: 500, min: { oi: 100000 + 50000 * j } }); };
    const opts = pack({ n: N, und: 'IDX', expiry: EXP }, STRIKES.flatMap((k, j) => [one(k, 'CE', j), one(k, 'PE', 4 - j)]));
    const rules = { ...RULES, prevDay: null, nextDay: null, expiries: [...RULES.expiries, { expiry: '2024-06-27', monthly: true, undSym: 'IDX', settlementMs: Date.parse('2024-06-27T15:30:00+05:30'), calendarDays: 23, lot: { size: 25 } }].map((e) => ({ ...e, prefix: e.expiry })) };
    return {
        day: async () => rules, pack: async ({ part }) => { if (part === 'base') return base; if (part.includes('2024-06-27')) throw new Error('This expiry could not be prepared.'); return opts; },
        history: async ({ sym: s }) => ({ sym: s, days: [], missing: [], pending: [], daily: [] }), close: async () => ({ price: 23000 }),
        check: async (b) => ({ margin: { rupees: 1000 * b.legs.length, parts: [] }, order: b.order ? { ok: b.order.lots <= 70, reason: b.order.lots <= 70 ? null : 'one order may carry 70 lots at most' } : null }),
        createSession: async () => ({ id: 's1' }), updateSession: async (id) => ({ id }),
    };
}
let s, trade;
const go = (hhmm) => act(async () => { s.forwardTo(at(hhmm)); });
const buy = (o = {}) => act(async () => { await s.order({ sym: 'CE23000', side: 'BUY', type: 'MARKET', lots: 2, product: 'INTRADAY', ...o }); });
beforeEach(async () => {
    who.isAdmin = true; Element.prototype.scrollIntoView = vi.fn(); window.localStorage.clear();
    s = new ReplaySession({ api: server(), values: VALUES, onNews: () => {} });
    await s.open({ u: 'NIFTY', day: '2024-06-04', startMs: at('10:00') });
    await s.loadExpiry(EXP);
    trade = { exit: vi.fn((k, n) => s.exit(k, n)), reverse: vi.fn(), cancel: vi.fn((id) => s.cancel(id)), undo: vi.fn(), place: vi.fn(), at: vi.fn(), guard: vi.fn(), alert: vi.fn(), positionsOf: (x) => s.snap('book').positions.filter((p) => p.sym === x) };
});
afterEach(() => { s.close?.(); s.destroy?.(); vi.restoreAllMocks(); });
const show = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('the option chain', () => {
    it('wide: both sides of every strike, greeks when asked, and a row trades or opens its chart', () => {
        const pick = vi.fn(), deal = vi.fn();
        show(<OptionChain session={s} expiry={EXP} onExpiry={() => {}} onPick={pick} onTrade={deal} wide ce="CE23000" pe="PE23000" />);
        expect(screen.getAllByRole('rowheader').map((x) => x.textContent)).toEqual(STRIKES.map(String));
        expect(screen.queryAllByRole('columnheader', { name: 'Delta' })).toHaveLength(0);
        fireEvent.click(screen.getByLabelText('Greeks'));
        expect(screen.getAllByRole('columnheader', { name: 'Delta' })).toHaveLength(2);
        expect(document.body.textContent).toMatch(/ATM IV 20\.0.*2 days left.*Lot 25.*PCR 1\.00/);
        fireEvent.click(screen.getByRole('button', { name: 'Buy 23050 CE' })); fireEvent.click(screen.getByRole('button', { name: 'Sell 22950 PE' })); fireEvent.click(screen.getByRole('button', { name: 'Open the chart of 23100 PE' }));
        expect(deal.mock.calls).toEqual([['CE23050', 'BUY'], ['PE22950', 'SELL']]); expect(pick).toHaveBeenCalledWith('PE23100', 'PE');
    });

    it('slim: price and open interest only; as many strikes as asked, all of them on a click', () => {
        s.setValues({ ...VALUES, chainStrikes: 1 });
        const { unmount } = show(<OptionChain session={s} expiry={EXP} onPick={() => {}} onTrade={() => {}} />);
        expect(screen.getAllByRole('rowheader')).toHaveLength(3); expect(screen.getAllByRole('columnheader', { name: 'LTP' })).toHaveLength(2); expect(screen.queryAllByRole('columnheader', { name: 'Bid' })).toHaveLength(0);
        unmount();
        show(<OptionChain session={s} expiry={EXP} onPick={() => {}} onTrade={() => {}} wide />);
        fireEvent.click(screen.getByLabelText('All 5 strikes')); expect(screen.getAllByRole('rowheader')).toHaveLength(5);
    });

    it('an expiry that cannot be loaded says why and can be tried again; another one is a click away', async () => {
        const other = vi.fn();
        await act(async () => { await Promise.resolve(s.loadExpiry('2024-06-27')).catch(() => {}); });
        show(<OptionChain session={s} expiry="2024-06-27" onExpiry={other} onPick={() => {}} onTrade={() => {}} />);
        expect(await screen.findByText(/This expiry could not be prepared\./)).toBeTruthy();
        fireEvent.click(screen.getByTitle('Weekly, 2 days')); expect(other).toHaveBeenCalledWith(EXP);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
    });
});

describe('the book of a contract', () => {
    it('best bid and ask with their units, what a larger order pays, and where the open interest stands', () => {
        show(<DepthPanel session={s} syms={['CE23000', 'NOPE']} expiry={EXP} />);
        const book = within(screen.getByRole('region', { name: /^Book of/ }));
        expect(book.getByText('250 units, 10 lots')).toBeTruthy(); expect(book.getByText('500 units, 20 lots')).toBeTruthy();
        const row = (n) => book.getByText(n).closest('tr').textContent.replace(n, '').match(/[\d,]+\.\d\d/g).map((x) => Number(x.replace(',', '')));
        const [s1, b1] = row('1 lot'), [s50, b50] = row('50 lots');
        expect(s1).toBeLessThan(b1); expect(s50).toBeLessThanOrEqual(s1); expect(b50).toBeGreaterThanOrEqual(b1); expect(b50 - s50).toBeGreaterThan(b1 - s1);
        expect(screen.getByRole('region', { name: 'Open interest by strike' }).textContent).toMatch(/Most calls at 23100, most puts at 22900/);
    });
});

describe('the account strip', () => {
    const strip = (tab) => show(<BottomPanel session={s} tab={tab} onTab={() => {}} open onOpen={() => {}} trade={trade} onPick={() => {}} onChangeOrder={() => {}} />);
    it('a position: its stop and target typed in the table, half of it sold, all of it sold', async () => {
        await buy(); strip('positions');
        expect(screen.getByText('+2')).toBeTruthy();
        const type = async (label, text) => { const x = screen.getByLabelText(label); await act(async () => { fireEvent.change(x, { target: { value: text } }); fireEvent.blur(x); }); };
        await type(/^Stop loss of/, '220'); await type(/^Target of/, '300');
        expect(s.snap('book').positions[0]).toMatchObject({ sl: { trigger: 220 }, tp: { price: 300 } });
        await type(/^Target of/, ''); expect(s.snap('book').positions[0].tp).toBe(null);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Exit half' })); }); expect(trade.exit).toHaveBeenCalledWith('CE23000|INTRADAY', 1);
        fireEvent.click(screen.getByRole('button', { name: 'Reverse' })); expect(trade.reverse).toHaveBeenCalled();
        await go('10:02'); await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Exit' })); }); await go('10:04');
        expect(screen.getByText(/^No open position/)).toBeTruthy();
    });

    it('closed trades: the table, the CSV and the result agree', async () => {
        await buy(); await go('10:30'); await act(async () => { s.exit('CE23000|INTRADAY'); }); await go('10:31');
        const { trades, money } = s.snap('book'), [t] = trades;
        expect(trades).toHaveLength(1); expect(t.net).toBeGreaterThan(1000);
        const { unmount } = strip('trades'); expect(document.body.textContent).toMatch(/Bought.*30 min/);
        URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn(); vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
        fireEvent.click(screen.getByRole('button', { name: /CSV/ })); expect(URL.createObjectURL).toHaveBeenCalled();
        const [head, row] = tradesCsv(trades, s.market).split('\n'); expect(head.split(',')).toHaveLength(15); expect(row.endsWith(`,${t.net.toFixed(2)}`)).toBe(true); expect(row).toMatch(/2024-06-04 10:00:/);
        unmount(); strip('result');
        expect(screen.getAllByText(/^(100|99|9\d)%$/).length).toBeGreaterThan(0); expect(screen.getByText('1 of 1 trades')).toBeTruthy(); expect(screen.getByTestId('equity').textContent).toMatch(new RegExp(`^${t.net.toFixed(0)}\\|trade #1`));
        expect(money.net).toBeCloseTo(t.net, 6);
    });

    it('orders: a waiting one can be changed or cancelled, a finished one undone', async () => {
        await buy({ type: 'LIMIT', price: 150 }); await buy();
        const change = vi.fn();
        show(<BottomPanel session={s} tab="orders" onTab={() => {}} open onOpen={() => {}} trade={trade} onPick={() => {}} onChangeOrder={change} />);
        const row = within(screen.getByText('Waiting').closest('tr'));
        fireEvent.click(row.getByRole('button', { name: 'Change' })); expect(change).toHaveBeenCalled();
        await act(async () => { fireEvent.click(row.getByRole('button', { name: 'Cancel' })); }); expect(screen.getByText('Cancelled')).toBeTruthy();
        fireEvent.click(screen.getAllByTitle(/^Go back to the moment before this order/)[0]); expect(trade.undo).toHaveBeenCalled();
    });

    it('the journal keeps what is typed and writes down what happened', async () => {
        await buy(); strip('journal');
        fireEvent.change(screen.getByLabelText('Name of this session'), { target: { value: 'Election day' } }); fireEvent.change(screen.getByLabelText('Your notes'), { target: { value: 'too early' } });
        expect([s.snap('ui').name, s.snap('ui').note]).toEqual(['Election day', 'too early']);
        expect(within(screen.getByRole('list', { name: 'What happened' })).getAllByRole('listitem').length).toBeGreaterThan(0);
    });

    it('folded, only the strip is there; a tab opens it', () => {
        const tab = vi.fn(), open = vi.fn();
        show(<BottomPanel session={s} tab="orders" onTab={tab} open={false} onOpen={open} trade={trade} />);
        expect(screen.queryByText('No order yet.')).toBe(null);
        fireEvent.click(screen.getByRole('tab', { name: 'Trades' })); expect(tab).toHaveBeenCalledWith('trades'); expect(open).toHaveBeenCalledWith(true);
    });

    it('statistics: nothing traded is not a division by zero, and only losses have no profit factor of a gain', () => {
        expect(statsOf([])).toMatchObject({ n: 0, winRate: 0, factor: null, kept: null });
        const T = (net, best = Math.max(0, net)) => ({ net, gross: net, best, tIn: 0, tOut: 60e3 });
        expect(statsOf([T(100, 200), T(-50), T(-50)])).toMatchObject({ n: 3, wins: 1, avgWin: 100, avgLoss: -50, factor: 1, held: 60e3, kept: 50 });
    });
});

describe('the menu at a price', () => {
    const menu = (price, over = {}) => { const draw = { remove: vi.fn(), edit: vi.fn(), add: vi.fn() }, view = { feed: { t: [1, 2], length: 2 }, live: vi.fn() }, close = vi.fn(); const r = show(<ChartMenu menu={{ x: 10, y: 10, price, t: 7, ...over }} onClose={close} box={{ current: null }} info={s.market.info('CE23000')} ltp={245} trade={trade} sym="CE23000" view={view} draw={draw} />); return { draw, view, close, ...r }; };
    const item = (name) => fireEvent.click(screen.getByRole('button', { name }));
    it('under the price it offers a limit buy and a stop sell; over it the other way round', () => {
        const a = menu(230); item(/^Buy limit at 230\.00/); expect(trade.at).toHaveBeenLastCalledWith('CE23000', 'BUY', 'LIMIT', 230); expect(a.close).toHaveBeenCalled(); item(/^Sell stop at/); expect(trade.at).toHaveBeenLastCalledWith('CE23000', 'SELL', 'STOP', 230); a.unmount();
        menu(260); item(/^Sell limit at/); expect(trade.at).toHaveBeenLastCalledWith('CE23000', 'SELL', 'LIMIT', 260); item(/^Buy stop at/); expect(trade.at).toHaveBeenLastCalledWith('CE23000', 'BUY', 'STOP', 260);
    });

    it('for a position: stop below, target above; and alert, line, view, a drawing\'s own items', async () => {
        await buy();
        const a = menu(230, { drawing: { id: 'd1', locked: true } });
        item(/^Stop loss of my bought 2 at/); expect(trade.guard.mock.calls[0][1]).toBe(230);
        item(/^Alert at/); expect(trade.alert).toHaveBeenCalledWith('CE23000', 230);
        item(/^Horizontal line at/); expect(a.draw.add.mock.calls[0][1]).toMatchObject({ type: 'hline', pts: [{ t: 7, p: 230 }] });
        item(/^Reset the view/); expect(a.view.live).toHaveBeenCalled();
        item(/^Delete this drawing/); expect(a.draw.remove).toHaveBeenCalledWith('CE23000', 'd1'); item(/^Unlock it/); expect(a.draw.edit.mock.calls[0][1].locked).toBe(false);
        a.unmount(); menu(260); expect(screen.getByRole('button', { name: /^Target of my bought 2 at/ })).toBeTruthy();
    });

    it('Escape or a press elsewhere closes it', () => {
        const a = menu(230); fireEvent.keyDown(document, { key: 'Escape' }); fireEvent.pointerDown(document.body); fireEvent.pointerDown(screen.getByRole('menu')); expect(a.close).toHaveBeenCalledTimes(2);
    });
});

describe('drawings and indicators', () => {
    it('the bar of a chosen drawing changes, copies, locks and deletes it', () => {
        const f = { onChange: vi.fn(), onRemove: vi.fn(), onCopy: vi.fn(), onText: vi.fn() }, d = { id: 'a', type: 'hline', width: 3, pts: [{ t: 1, p: 100 }] };
        const { rerender } = render(<DrawingBar d={d} {...f} />);
        const press = (name) => fireEvent.click(screen.getByRole('button', { name }));
        press('Line width'); expect(f.onChange).toHaveBeenLastCalledWith({ ...d, width: 1 }); press('- -'); expect(f.onChange.mock.lastCall[0].dash).toBe(true); press('Lock it in place'); expect(f.onChange.mock.lastCall[0].locked).toBe(true);
        fireEvent.click(screen.getAllByRole('button', { name: /^Colour/ })[1]); expect(f.onChange.mock.lastCall[0].color).toBeTruthy();
        press('Copy it'); expect(f.onCopy.mock.calls[0][0].pts[0].p).toBeCloseTo(100.2, 9); expect(f.onCopy.mock.calls[0][0].id).not.toBe('a');
        press('Change its words'); press('Delete it'); expect(f.onText).toHaveBeenCalled(); expect(f.onRemove).toHaveBeenCalled();
        rerender(<DrawingBar d={null} {...f} />); expect(screen.queryByRole('toolbar')).toBe(null);
    });

    it('indicators are searched, added, changed inside their limits, hidden and taken off', () => {
        const change = vi.fn(), ema = { id: 'e', type: 'ema', params: { len: 20 } };
        show(<IndicatorDialog list={[ema]} onChange={change} onClose={() => {}} title="NIFTY 50" info={{ kind: 'index' }} volFrom="FUT" history={{ error: 'not stored' }} />);
        expect(document.body.textContent).toMatch(/An index has no volume of its own.*Earlier days could not be loaded \(not stored\)/);
        const len = screen.getByRole('spinbutton');
        fireEvent.change(len, { target: { value: '0' } }); expect(change).not.toHaveBeenCalled(); expect(document.body.textContent).toMatch(/: 1 to |: 2 to /);
        fireEvent.change(len, { target: { value: '50' } }); expect(change).toHaveBeenLastCalledWith([{ ...ema, params: { len: 50 } }]);
        fireEvent.click(screen.getByRole('button', { name: /^Hide / })); expect(change.mock.lastCall[0][0].hidden).toBe(true);
        fireEvent.click(screen.getAllByRole('button', { name: /^Colour #|^Colour / })[2]); expect(change.mock.lastCall[0][0].color).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /^Remove / })); expect(change).toHaveBeenLastCalledWith([]);
        const find = screen.getByLabelText('Search indicators');
        fireEvent.change(find, { target: { value: 'vwap' } }); fireEvent.click(screen.getByRole('button', { name: /VWAP|volume/i })); expect(change.mock.lastCall[0]).toHaveLength(2);
        fireEvent.change(find, { target: { value: 'zzz' } }); expect(screen.getByText('No indicator is called that.')).toBeTruthy();
    });
});

describe('choosing and trading a contract', () => {
    it('one strike up or down, or from the list with the prices of now', () => {
        const pick = vi.fn();
        const { unmount } = show(<StrikePicker session={s} expiry={EXP} side="CE" sym="CE23000" onPick={pick} />);
        fireEvent.click(screen.getByRole('button', { name: 'One strike up' })); fireEvent.click(screen.getByRole('button', { name: 'One strike down' })); expect(pick.mock.calls.flat()).toEqual(['CE23050', 'CE22950']);
        fireEvent.click(screen.getByRole('button', { name: 'Choose the call' })); fireEvent.click(screen.getByRole('button', { name: /^23100 CE/ })); expect(pick).toHaveBeenLastCalledWith('CE23100'); expect(screen.queryByRole('button', { name: /^23100 CE/ })).toBe(null);
        fireEvent.click(screen.getByRole('button', { name: 'Choose the call' })); fireEvent.click(screen.getByRole('button', { name: /at the money$/ })); expect(pick).toHaveBeenLastCalledWith('CE23000');
        unmount(); show(<StrikePicker session={s} expiry={EXP} side="CE" sym="CE23100" onPick={pick} />); expect(screen.getByRole('button', { name: 'One strike up' }).disabled).toBe(true);
    });

    it('Buy and Sell on the chart use the ticket\'s lots, stop and target', () => {
        const ticket = { lots: 3, sl: 10, tp: 20, unit: 'pct', product: 'INTRADAY' };
        show(<QuickTrade session={s} sym="CE23000" ticket={ticket} trade={trade} />);
        expect(document.body.textContent).toMatch(/3 lots.*SL 10%TP 20%/);
        fireEvent.click(screen.getByRole('button', { name: /^Buy/ })); fireEvent.click(screen.getByRole('button', { name: /^Sell/ }));
        expect(trade.place.mock.calls.map(([o]) => [o.sym, o.side, o.type, o.lots])).toEqual([['CE23000', 'BUY', 'MARKET', 3], ['CE23000', 'SELL', 'MARKET', 3]]);
    });
});

describe('the small windows', () => {
    const save = async (name = 'Save') => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
    it('stop and target typed as a price, a percent or rupees; a trailing stop keeps its distance', async () => {
        await buy();
        const p = () => s.snap('book').positions[0], close = vi.fn(), { avg } = p();
        let r = show(<ProtectDialog session={s} pos={p()} onClose={close} />);
        fireEvent.click(screen.getAllByRole('button', { name: '%' })[0] || screen.getAllByText('%')[0]);
        fireEvent.change(screen.getByLabelText('Stop loss'), { target: { value: '10' } });
        fireEvent.click(screen.getAllByText('₹')[1]); fireEvent.change(screen.getByLabelText('Target'), { target: { value: '30' } });
        fireEvent.click(screen.getByRole('checkbox', { name: /^Trail/ })); await save();
        expect(p().sl.trigger).toBeCloseTo(avg * 0.9, 1); expect(p().tp.price).toBeCloseTo(avg + 30, 1);
        const gap = p().sl.trail; expect(gap).toBeCloseTo(s.market.ltp('CE23000', s.i) - p().sl.trigger, 1); expect(close).toHaveBeenCalled(); r.unmount();
        await go('10:20'); expect(p().sl.trigger).toBeCloseTo(avg * 0.9 + 20, 0);             // ₹1 a minute: it followed the price
        r = show(<ProtectDialog session={s} pos={p()} onClose={close} />); await save(); expect(p().sl.trail).toBe(gap);
        r.unmount(); show(<ProtectDialog session={s} pos={p()} onClose={close} />); fireEvent.change(screen.getByLabelText('Stop loss'), { target: { value: '' } }); await save(); expect(p().sl).toBe(null);
    });

    it('a waiting order is changed or cancelled', async () => {
        await buy({ type: 'LIMIT', price: 150 });
        const o = () => s.snap('book').orders[0]; const r = show(<OrderDialog session={s} order={o()} onClose={() => {}} />);
        fireEvent.change(screen.getByLabelText('Lots'), { target: { value: '3' } }); fireEvent.change(screen.getByLabelText('Limit price'), { target: { value: '160' } }); await save();
        expect(o()).toMatchObject({ lots: 3, price: 160 }); r.unmount();
        show(<OrderDialog session={s} order={o()} onClose={() => {}} />); await save('Cancel the order'); expect(o().status).toBe('CANCELLED');
    });

    it('starting over at another time, with or without the drawings; the keys are listed', async () => {
        const again = vi.fn(), leave = vi.fn(); await buy();
        const r = show(<ResetDialog session={s} onReset={again} onLeave={leave} onClose={() => {}} />);
        expect(document.body.textContent).toMatch(/This attempt stays in your saved sessions/);
        fireEvent.change(screen.getByLabelText('Start at'), { target: { value: '11:15' } }); fireEvent.click(screen.getByLabelText('Keep my drawings')); await save('Start over');
        expect(again).toHaveBeenCalledWith({ startMs: at('11:15'), keepDrawings: false });
        fireEvent.change(screen.getByLabelText('Start at'), { target: { value: '' } }); expect(screen.getByRole('button', { name: 'Start over' }).disabled).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: 'Another day or market' })); expect(leave).toHaveBeenCalled(); r.unmount();
        show(<KeysDialog onClose={() => {}} />); expect(screen.getByText('Keyboard shortcuts')).toBeTruthy();
    });
});

describe('the settings', () => {
    const F = (value) => ({ value, default: value, yours: false, kind: 'number', min: 0, max: 100, step: 1 });
    const fields = new Proxy({}, { get: () => F(5) }), prefs = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? F(5) : undefined) });
    const drawer = (answer = true) => { const ask = vi.fn(async () => answer); show(<ConfirmContext.Provider value={ask}><SettingsDrawer open onClose={() => {}} prefs={prefs} onPrefs={() => {}} /></ConfirmContext.Provider>); return ask; };
    it('the server\'s own: an admin changes them and clears the prepared days, after a question', async () => {
        api.settings = vi.fn(async () => ({ fields, cache: { days: 2, bytes: 31e6, running: 'NIFTY 2024-06-04', queued: 1 } })); api.saveSettings = vi.fn(async () => ({ fields, cache: { days: 2, bytes: 1 } })); api.clearCache = vi.fn(async () => ({ fields, cache: { days: 0, bytes: 0 } }));
        const ask = drawer();
        expect(await screen.findByText(/2 prepared days use 31 MB\. Being prepared now: NIFTY 2024-06-04, waiting: 1\./)).toBeTruthy();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Clear' })); }); expect(ask).toHaveBeenCalled(); await screen.findByText(/^0 prepared days use/);
        api.clearCache = vi.fn(async () => { throw new Error('a day is being prepared'); }); await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Clear' })); }); await screen.findByText('a day is being prepared');
    });

    it('others see them and are told who may change them; a server that fails says so', async () => {
        who.isAdmin = false; api.settings = vi.fn(async () => ({ fields, cache: null })); const r = drawer(); void r;
        expect(await screen.findByText('Only an admin can change these.')).toBeTruthy(); expect(screen.queryByRole('button', { name: 'Clear' })).toBe(null);
    });

    it('a failure to read them is said', async () => { api.settings = vi.fn(async () => { throw new Error('The server cannot be reached.'); }); drawer(); expect(await screen.findByText('The server cannot be reached.')).toBeTruthy(); });
});
