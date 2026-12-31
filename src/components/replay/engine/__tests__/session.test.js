import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReplaySession } from '../session.js';
import { day, pack, sym, CE, PE, KNOBS, RULES, T0 } from './fake.js';

const VALUES = { ...KNOBS, lots: 1, product: 'INTRADAY', pauseOnFill: true, speed: 1, fineTicks: false };
const NEXT = '2024-06-05';
const at = (hhmm, d = '2024-06-04') => Date.parse(`${d}T${hhmm}:00+05:30`);

/** A server with one or two days. `margin`: legs → ₹. */
function server({ first = {}, second = null, margin = (legs) => legs.reduce((s, l) => s + (l.units < 0 ? 100000 : l.price * l.units), 0) } = {}) {
    const A = day(first), dayOf = { '2024-06-04': { ...A, rules: { ...A.rules, nextDay: second ? NEXT : null } } };
    if (second) { const B = day(second); B.base.header.t0 = at('09:15', NEXT); B.opts.header.t0 = at('09:15', NEXT); dayOf[NEXT] = { ...B, rules: { ...RULES, day: NEXT, nextDay: null, expiries: [{ ...RULES.expiries[0], calendarDays: 1 }] } }; }
    for (const D of Object.values(dayOf)) D.rules.expiries = D.rules.expiries.map((e) => ({ ...e, prefix: 'CE' }));
    const calls = [], store = new Map();
    return {
        calls, store,
        day: async (u, d) => ({ ...dayOf[d].rules }),
        pack: async ({ day: d, part }) => (part === 'base' ? dayOf[d].base : dayOf[d].opts),
        check: async (b) => { calls.push(b); return { margin: { rupees: margin(b.legs), parts: [] }, order: b.order ? { ok: b.order.lots <= 70, reason: b.order.lots <= 70 ? null : 'one order may carry 70 lots at most' } : null }; },
        close: async () => ({ price: 23150.25, source: 'NIFTY 50\'s official close' }),
        createSession: async (doc) => { store.set('s1', JSON.parse(JSON.stringify(doc))); return { id: 's1' }; },
        updateSession: async (id, doc) => { store.set(id, JSON.parse(JSON.stringify(doc))); return { id }; },
    };
}
async function open(api, { startMs = at('09:20'), values = VALUES, saved = null } = {}) {
    const news = [], s = new ReplaySession({ api, values, onNews: (x) => news.push(x) });
    await s.open({ u: 'NIFTY', day: '2024-06-04', startMs, saved });
    await s.loadExpiry('2024-06-06');
    s.news = news;
    return s;
}
const buy = (o = {}) => ({ sym: CE, side: 'BUY', type: 'MARKET', lots: 1, product: 'INTRADAY', ...o });

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('the clock', () => {
    it('stands at the chosen time and moves with real time × speed', async () => {
        const s = await open(server());
        expect(s.now).toBe(at('09:20'));
        s.play(); vi.advanceTimersByTime(5200);
        expect(s.now).toBe(at('09:20') + 5000);
        s.setSpeed(60); vi.advanceTimersByTime(10e3);
        expect(s.now - at('09:20')).toBeGreaterThan(590e3); expect(s.now - at('09:20')).toBeLessThan(612e3);
        s.pause(); const { now } = s; vi.advanceTimersByTime(60e3); expect(s.now).toBe(now);
    });

    it('a sleeping tab does not skip the market', async () => {
        const s = await open(server());
        s.setSpeed(60); s.play();
        s._frame(1000); s._frame(1100); const { now } = s;
        s._frame(3600e3);                                    // an hour later in one frame
        expect(s.now).toBe(now);
    });

    it('tells subscribers, with a picture that stays the same until something moves', async () => {
        const s = await open(server()), seen = vi.fn();
        s.subscribe.clock(seen);
        const a = s.snap('clock');
        expect(s.snap('clock')).toBe(a);
        s.step_(12);
        expect(seen).toHaveBeenCalled(); expect(s.snap('clock').ms).toBe(a.ms + 60e3);
        const { orders } = s.snap('book'); s.step_(1); expect(s.snap('book').orders).toBe(orders);
    });
});

describe('orders', () => {
    it('the clock waits for the margin; what the account cannot carry is refused with the numbers', async () => {
        const api = server(), s = await open(api);
        const p = s.order(buy({ side: 'SELL', lots: 1 }));
        expect(s.snap('ui').busy).toBe(true);
        const before = s.now; s.play(); s._frame(0); s._frame(900); expect(s.now).toBe(before); s.pause();
        expect((await p).status).toBe('FILLED');
        expect(api.calls[0]).toMatchObject({ u: 'NIFTY', day: '2024-06-04', atMs: at('09:20'), legs: [{ sym: CE, units: -25 }], order: { lots: 1, lotSize: 25 } });
        const poor = await open(server({ margin: () => 900000 }));
        const o = await poor.order(buy({ side: 'SELL' }));
        expect(o).toMatchObject({ status: 'REJECTED', reason: 'Not enough funds: the account would need ₹9,00,000 and has ₹5,00,000.' });
        expect((await s.order(buy({ lots: 71 }))).reason).toMatch(/70 lots at most/);
    });

    it('an unreachable server places nothing and says why; closing needs no funds', async () => {
        const api = server(), s = await open(api);
        await s.order(buy());
        api.check = async () => ({ margin: { rupees: 9e9 }, order: { ok: true } });
        await s.exit(`${CE}|INTRADAY`);
        expect(s.snap('book').positions).toHaveLength(0);
        api.check = async () => { throw new Error('The server cannot be reached.'); };
        expect((await s.order(buy())).reason).toBe('The margin could not be checked: The server cannot be reached.');
    });

    it('a page whose costs differ from the server\'s takes no orders', async () => {
        const api = server(), day0 = api.day;
        api.day = async (...a) => { const r = await day0(...a); return { ...r, charges: { ...r.charges, samples: [{ kind: 'option', side: 'BUY', price: 100, units: 25, parts: { brokerage: 99, tax: 0, exchange: 0, sebi: 0, stamp: 0, gst: 0 } }] } }; };
        const s = await open(api);
        expect(await s.order(buy())).toBeNull(); expect(s.news[0].text).toMatch(/brokerage/);
    });
});

describe('going back', () => {
    const wave = { ce: { c: (i) => 100 + 20 * Math.sin(i / 60), v: 5000 } };

    it('rewinding drops what came later and the book is what it was', async () => {
        const s = await open(server({ first: wave }));
        await s.order(buy({ sl: { pct: 5 }, tp: { pct: 8 } }));
        s.step_(24); const then = { now: s.now, book: JSON.stringify(s.broker.b) };
        s.step_(12); await s.order(buy({ sym: PE, side: 'SELL' })); s.step_(300);
        expect(s.lostBy(then.now)).toBe(1);
        s.rewindTo(then.now);
        expect(JSON.stringify(s.broker.b)).toBe(then.book); expect(s.now).toBe(then.now);
        s.rewindTo(at('09:00')); expect(s.now).toBe(at('09:20'));               // never before the session's start
        expect(s.broker.b.orders).toHaveLength(1);                                 // the first order was placed at the start itself
    });

    it('undo an order: back to the moment it was placed, without it', async () => {
        const s = await open(server({ first: wave }));
        await s.order(buy()); s.step_(60);
        const o = await s.order(buy({ sym: PE })); const t = s.now; s.step_(60);
        expect(s.undoOrder(o.id)).toBe(true);
        expect(s.now).toBe(t); expect(s.snap('book').positions.map((p) => p.sym)).toEqual([CE]);
        expect(s.undoOrder(999)).toBe(false);
    });

    it('jumping forward plays every slot on the way, and stops where an order fills', async () => {
        const s = await open(server({ first: { ce: { c: (i) => (i < 500 ? 100 : 80), o: (i) => (i <= 500 ? 100 : 80), v: 5000 } } }));
        await s.order(buy({ sl: 90 }));
        s.forwardTo(at('14:00'));
        expect(s.i).toBe(500);
        expect(s.news.at(-1).text).toMatch(/^Stop loss: sold 1 lot of NIFTY 06 JUN 23000 CE/);
        s.setValues({ ...VALUES, pauseOnFill: false });
        s.forwardTo(at('14:00')); expect(s.now).toBe(at('14:00'));
    });

    it('reset: same day, same time, a new book; the old attempt stays saved', async () => {
        const api = server({ first: wave }), s = await open(api);
        await s.order(buy()); s.step_(60);
        s.setValues({ ...VALUES, capital: 100000 });
        expect(s.snap('book').capital).toBe(500000);                              // from the next start on
        await s.reset();
        expect(api.store.get('s1').log.some((e) => e.k === 'order')).toBe(true);
        expect(s.now).toBe(at('09:20')); expect(s.snap('book')).toMatchObject({ capital: 100000, orders: [], positions: [] }); expect(s.saved.id).toBeNull();
        await s.reset({ startMs: at('11:00') }); expect(s.now).toBe(at('11:00'));
    });
});

describe('alerts', () => {
    it('pause the replay when the price is reached, once; rewinding arms them again', async () => {
        const s = await open(server({ first: { idx: { c: (i) => 23000 + i } } }));
        const p = s.market.spot(s.i);
        s.addAlert('IDX', p + 30); s.addAlert('IDX', p - 500);
        s.play(); s.setSpeed(300); vi.advanceTimersByTime(3000);
        expect(s.playing).toBe(false); expect(s.market.spot(s.i)).toBe(p + 30);
        expect(s.news.at(-1).text).toMatch(/^Alert: NIFTY 50 reached/);
        s.step_(50); expect(s.news).toHaveLength(1);
        s.rewindTo(at('09:20')); expect(s.alerts.every((a) => a.firedI == null)).toBe(true);
    });
});

describe('the end of a day', () => {
    it('day orders end; on expiry day options settle at the official close', async () => {
        const rules = { ...RULES, day: '2024-06-04', expiries: [{ ...RULES.expiries[0], expiry: '2024-06-04', settlementMs: at('15:30') }] };
        const api = server(), d = day({ n: 720 }), opts = pack({ n: 720, und: 'IDX', expiry: '2024-06-04' }, [d.opts.get(CE), d.opts.get(PE)]);
        api.day = async () => ({ ...rules, nextDay: null }); api.pack = async ({ part }) => (part === 'base' ? d.base : opts);
        const s = new ReplaySession({ api, values: VALUES });
        await s.open({ u: 'NIFTY', day: '2024-06-04', startMs: at('09:20') }); await s.loadExpiry('2024-06-04');
        await s.order(buy({ product: 'NORMAL' }));
        s.forwardTo(at('23:00')); await s.settling;
        expect(s.status).toBe('ended');
        expect(s.snap('book').trades[0]).toMatchObject({ exit: 150.25, why: 'Expired' });
        expect((await s.order(buy()))).toBeNull();
        const log = JSON.stringify(s.broker.b); s._rebuild(s.i); expect(JSON.stringify(s.broker.b)).toBe(log);
        s.rewindTo(at('09:30')); expect(s.status).toBe('ready'); expect(s.snap('book').positions).toHaveLength(1);
    });

    it('the next day: overnight positions come along, and a stop meets the opening gap', async () => {
        const go = async (opens) => {
            const s = await open(server({ first: { n: 720 }, second: { n: 720, ce: { c: () => opens, v: 9000 } } }));
            await s.order(buy({ product: 'NORMAL', sl: 90 })); await s.order(buy({ sym: PE }));
            await s.nextDay();
            return s;
        };
        const s = await go(85);                              // below the stop, above its limit (81): sold at the open
        expect(s.market.day).toBe(NEXT); expect(s.now).toBe(at('09:15', NEXT) + 5000);
        expect(s.snap('book').trades.map((t) => [t.sym, t.why, t.day, t.exit])).toEqual([[PE, 'Auto square-off', '2024-06-04', 99.95], [CE, 'Stop loss', NEXT, 84.95]]);
        expect(s.news.at(-1).text).toMatch(/^Stop loss: sold 1 lot/);
        expect(s.toSave()).toMatchObject({ day: '2024-06-04', lastDay: NEXT });
        const far = await go(61);                            // past the limit too: not filled, as happens live
        expect(far.snap('book').positions).toHaveLength(1);
        expect(far.snap('book').orders.at(-1)).toMatchObject({ status: 'OPEN', price: 81, jumped: true });
        // and going back stays inside the new day
        far.step_(50); far.rewindTo(at('09:00', NEXT)); expect(far.now).toBe(at('09:15', NEXT) + 5000);
    });

    it('a contract the next day has no prices for is closed first, and says so', async () => {
        const api = server({ first: { n: 720 }, second: { n: 720 } }), pack0 = api.pack;
        api.pack = async (q) => (q.day === NEXT && q.part !== 'base' ? pack({ n: 720, und: 'IDX', t0: at('09:15', NEXT) }, [sym({ sym: 'CE99999', kind: 'option', type: 'CE', k: 99999 }, 720, { c: () => 1 })]) : pack0(q));
        const s = await open(api);
        await s.order(buy({ product: 'NORMAL' })); await s.nextDay();
        expect(s.snap('book').trades[0].why).toBe('No prices stored for the next day');
    });
});

describe('saving', () => {
    it('a day only looked at is not stored; a session opened again is where it was', async () => {
        const wave = { ce: { c: (i) => 100 + 20 * Math.sin(i / 60), v: 5000 } }, api = server({ first: wave }), s = await open(api);
        s.step_(60); await s.save(); expect(api.store.size).toBe(0);
        await s.order(buy({ sl: { pct: 9 } })); s.step_(100); await s.order(buy({ sym: PE, side: 'SELL', type: 'LIMIT', price: 105 })); s.setNote('waited too long'); s.setExtra({ drawings: { IDX: [1] } }); s.step_(200);
        vi.advanceTimersByTime(60e3); await vi.runAllTimersAsync(); await s.save();
        const doc = api.store.get('s1');
        expect(doc.summary.orders).toBe(s.broker.b.orders.length);
        const again = await open(api, { values: { ...VALUES, capital: 9e6, staleSec: 5 }, saved: { ...doc, id: 's1', updatedAt: new Date().toISOString() } });
        expect(again.now).toBe(s.now); expect(JSON.stringify(again.broker.b)).toBe(JSON.stringify(s.broker.b));
        expect(again.note).toBe('waited too long'); expect(again.extra.drawings.IDX).toEqual([1]);
    });

    it('a failed save is shown and tried again', async () => {
        const api = server(), good = api.createSession;
        api.createSession = async () => { throw new Error('The server cannot be reached.'); };
        const s = await open(api); await s.order(buy()); await s.save();
        expect(s.snap('ui').saved).toMatchObject({ state: 'failed', error: 'The server cannot be reached.' });
        api.createSession = good; await vi.advanceTimersByTimeAsync(25e3);
        expect(s.saved).toMatchObject({ state: 'saved', id: 's1' });
    });
});

it('the fake day starts where the tests think', () => { expect(T0).toBe(at('09:15')); });

describe('earlier sessions', () => {
    it('are read once, and again only while the server still prepares one', async () => {
        const api = server(), asked = [];
        let pending = ['2024-06-03'];
        api.history = async (q) => { asked.push(q); return { days: [], missing: [], pending }; };
        const s = await open(api);
        await s.history(CE, 5); await s.history(CE, 5);
        expect(asked).toHaveLength(2);
        pending = [];
        await s.history(CE, 5); await s.history(CE, 5); await s.history(CE, 5);
        expect(asked).toHaveLength(3);
        expect(asked[0]).toEqual({ u: 'NIFTY', day: '2024-06-04', sym: CE, sessions: 5 });
    });
});

describe('saving', () => {
    it('the first order is saved at once, so a reload finds the session', async () => {
        const api = server(), s = await open(api);
        await s.order(buy());
        await vi.advanceTimersByTimeAsync(1);
        expect(s.saved.id).toBe('s1');
    });
});

describe('watching a day of the AI trader', () => {
    const slot = (hhmm) => (at(hhmm) - T0) / 5000 - 1;
    /** The server's answer (GET /trader/session): it sells the call at 09:30, closes it at 10:00, and buys the put at 11:00. */
    const theDay = () => ({
        u: 'NIFTY', day: '2024-06-04', lastDay: '2024-06-04', startMs: at('09:18'), clockMs: at('09:18'), name: '', note: '',
        log: [
            { k: 'head', v: 1, grid: { t0: T0, stepMs: 5000 }, startMs: at('09:18'), terms: { capital: 400000, brokerage: 20, fineTicks: false }, base: { i: slot('09:18'), book: { seq: 0, capital: 400000, orders: [], positions: {}, trades: [], realised: 0, charges: 0, curve: [], peak: 0, maxDrawdown: 0, news: [], fills: [] }, rules: { maxTakePct: 25, staleSec: 120, stopBufferPct: 10, squareOffMin: 20, depthCost: true } }, alerts: [], extra: {} },
            { i: slot('09:30'), k: 'order', o: { sym: CE, side: 'SELL', type: 'MARKET', product: 'INTRADAY', lots: 1, sl: { pct: 40 } }, m: { ok: true } },
            { i: slot('10:00'), k: 'exit', key: `${CE}|INTRADAY`, tag: 'Time is up' },
            { i: slot('11:00'), k: 'order', o: { sym: PE, side: 'BUY', type: 'MARKET', product: 'INTRADAY', lots: 1 }, m: { ok: true } },
        ],
        watch: { brain: 3, learnedFrom: 58, exam: true, net: 100, trades: 2, thoughts: [{ i: slot('09:20'), ms: at('09:20'), act: false }, { i: slot('09:30'), ms: at('09:30'), act: true }] },
    });
    const watch = async (api = server(), values = { ...VALUES, capital: 999999, pauseOnFill: true }) => {
        const news = [], s = new ReplaySession({ api, values, onNews: (x) => news.push(x) });
        await s.open({ saved: theDay() });
        return Object.assign(s, { news, api });
    };
    const open = (s) => s.snap('book').positions.map((p) => [p.sym, p.units]);

    it('its orders are placed when the clock reaches them, never before', async () => {
        const s = await watch();
        expect(s.watching).toBe(true); expect(s.now).toBe(at('09:18')); expect(s.snap('book').money.funds ?? 400000).toBeLessThanOrEqual(400000);
        s.forwardTo(at('09:29')); expect(open(s)).toEqual([]);
        s.forwardTo(at('09:30')); expect(open(s)).toEqual([[CE, -25]]);
        s.forwardTo(at('10:01')); expect(open(s)).toEqual([]); expect(s.snap('book').trades).toHaveLength(1);
        s.forwardTo(at('11:05')); expect(open(s)).toEqual([[PE, 25]]);
    });

    it('it is a film: no pause at a fill, no message, nothing saved; back in time plays the same again', async () => {
        const s = await watch();
        s.setSpeed(300); s.play(); await vi.advanceTimersByTimeAsync(8e3);
        expect(s.playing).toBe(true); expect(s.now).toBeGreaterThan(at('09:40')); expect(open(s)).toEqual([[CE, -25]]); expect(s.news).toEqual([]);
        expect(s.lostBy(at('09:20'))).toBe(0);
        s.pause(); s.rewindTo(at('09:20')); expect(open(s)).toEqual([]);
        s.forwardTo(at('09:31')); expect(open(s)).toEqual([[CE, -25]]);
        await s.save(); await vi.advanceTimersByTimeAsync(60e3); expect(s.api.store.size).toBe(0);
        await s.reset(); expect(s.now).toBe(at('09:18')); expect(s.watching).toBe(true);
    });

    it('settings changed while watching do not change how the trader\'s day went', async () => {
        const a = await watch(), b = await watch();
        b.setValues({ ...VALUES, squareOffMin: 90, stopBufferPct: 1 });
        for (const s of [a, b]) s.forwardTo(s.market.endMs);
        await vi.advanceTimersByTimeAsync(10);
        expect(b.snap('book').money.net).toBe(a.snap('book').money.net);
    });

    it('taking over: its later orders are gone, its open position is yours, and the session is saved as one of yours', async () => {
        const s = await watch();
        s.forwardTo(at('09:31')); s.takeOver();
        expect(s.watching).toBe(false); expect(s.snap('ui').watch).toMatchObject({ on: false, net: 100 }); expect(s.name).toBe('Taken over from the AI trader at 09:31'); expect(s.news.at(-1).text).toMatch(/You trade from here on/);
        s.forwardTo(at('11:05')); expect(open(s)).toEqual([[CE, -25]]);
        await vi.advanceTimersByTimeAsync(30e3); expect(s.saved.state).toBe('saved');
        const doc = s.api.store.get('s1'); expect(doc.log.filter((e) => e.k === 'order')).toHaveLength(1); expect(doc.watch).toBeUndefined();
    });

    it('your own order takes over by itself', async () => {
        const s = await watch();
        s.forwardTo(at('09:25'));
        expect((await s.order(buy())).status).toBe('FILLED');
        expect(s.watching).toBe(false); s.forwardTo(at('09:35')); expect(open(s)).toEqual([[CE, 25]]);
    });
});
