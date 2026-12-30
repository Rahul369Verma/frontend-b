/**
 * "Leg-stop buys" on the single-leg dashboard (25-Dec-2026, user: "I can see that strategy which is taking the trades
 * based on the signals from the multi-leg strategy, and so I can compare them and see the results in the single leg, and
 * I can make them live also from their single leg dashboard").
 *
 * What must hold: every state is shown with its reason and what ends it; every setting shows its value, says yours or
 * default, saves only the change and shows a refusal; PAPER and LIVE are never added together; nothing is created,
 * switched, sold or made LIVE without the click (and, with real money, the question) that asks for it; the server's
 * refusals are shown in its own words; a user the route refuses sees nothing and the page never asks.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('recharts', async (importOriginal) => {   // jsdom has no layout: give the chart a size, so what is drawn can be counted
    const actual = await importOriginal();
    return { ...actual, ResponsiveContainer: ({ children }) => React.cloneElement(children, { width: 700, height: 260 }) };
});
const server = vi.hoisted(() => ({ overview: null, preview: null, golive: null, create: null, put: null, calls: [] }));
vi.mock('axios', () => {
    const say = (method) => vi.fn((url, body, cfg) => {
        server.calls.push({ method, url: String(url).replace(/^.*\/api/, ''), body });
        const u = String(url);
        const ok = (data, status = 200) => Promise.resolve({ status, data });
        if (method === 'get') {
            if (/leg-stop-strategies\/preview\?/.test(u)) return ok(server.preview(new URL(u, 'http://x').searchParams));
            if (/leg-stop-strategies$/.test(u)) return server.overview instanceof Error ? Promise.reject(server.overview) : ok(server.overview);
            if (/\/golive\/deployments\/single\//.test(u)) return ok(server.golive);
            return ok({ versions: [] });
        }
        if (method === 'post' && /leg-stop-strategies$/.test(u)) { const r = server.create(body); return (cfg?.validateStatus ?? (() => true))(r.status) ? ok(r.data, r.status) : Promise.reject({ response: r }); }
        if (method === 'put') return server.put(body);
        return ok({ success: true });
    });
    const api = {
        get: say('get'), post: say('post'), put: say('put'), delete: say('delete'), patch: say('patch'),
        defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
    };
    api.create = () => api;
    return { default: api, ...api };
});
vi.mock('../../toastStore.js', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

import { AuthContext } from '../../../context/authState.js';
import { ConfirmContext } from '../../confirmContext.js';
import { toast } from '../../toastStore.js';
import LegStopBuysPanel from './LegStopBuysPanel.jsx';
import { EOD15, evidence, M30, M60, overview, preview, results, signal, source, strategy, UNCOVERED } from './legStop.fixture.js';

const sent = (method, re) => server.calls.filter((c) => c.method === method && re.test(c.url));
const many = (n, v, from = 1) => Array.from({ length: n }, (_, i) => [`2026-12-${String(i + from).padStart(2, '0')}`, v]);

/** Renders the panel; `answer` is what the person says to every "are you sure". */
async function show(o, { at = '/', answer = true, auth = null, onChanged } = {}) {
    server.overview = o;
    const ask = vi.fn(() => Promise.resolve(answer));
    const page = (
        <MemoryRouter initialEntries={[at]}>
            <ConfirmContext.Provider value={ask}><LegStopBuysPanel onChanged={onChanged} /></ConfirmContext.Provider>
        </MemoryRouter>
    );
    render(auth ? <AuthContext.Provider value={auth}>{page}</AuthContext.Provider> : page);
    await act(async () => { await Promise.resolve(); });
    return ask;
}
const card = (id) => within(screen.getByTestId(`leg-stop-card-${id}`));
const click = async (el) => { await act(async () => { fireEvent.click(el); }); };
const change = (el, value) => fireEvent.change(el, { target: { value } });

beforeEach(() => {
    window.localStorage.clear();
    Object.assign(server, {
        calls: [], put: () => Promise.resolve({ status: 200, data: {} }), create: () => ({ status: 201, data: { created: [{}], refused: [] } }), golive: { gates: [], summary: { ready: false, hard: ['x'], counts: { hard: 1 } } },
        preview: (q) => preview(q.getAll('t').map((t) => { const [trigger, exit, lots] = t.split('~'); return { trigger, exit, lots: Number(lots) }; })),
    });
    vi.mocked(toast.success).mockClear(); vi.mocked(toast.error).mockClear();
});

describe('the list: each strategy under the multi-leg strategy it follows', () => {
    it('says what each one is doing, why, and what ends it', async () => {
        const a = strategy('a'), b = strategy('b', {
            trigger: 'x1.2', source: 'src-paper', state: { key: 'source-off', tone: 'wait', text: 'Its source “sensex straddle (PAPER)” is paused, so no signal comes', until: 'until you start “sensex straddle (PAPER)” on the Multi-Leg page' },
        });
        await show(overview({ strategies: [a, b] }));
        const live = screen.getByRole('region', { name: 'Leg-stop buys of nifty straddle (LIVE)' });
        expect(within(live).getByTestId('leg-stop-card-a')).toBeTruthy();
        expect(within(live).queryByTestId('leg-stop-card-b')).toBe(null);
        expect(within(live).getByRole('link', { name: 'nifty straddle (LIVE)' }).getAttribute('href')).toBe('/multi-leg?tab=results&deployment=src-live');
        expect(card('a').getByTestId('leg-stop-state').textContent).toMatch(/watching.*Watching “nifty straddle \(LIVE\)”.*buys when a sold leg hits its stop/);
        expect(card('b').getByTestId('leg-stop-state').textContent).toMatch(/source stopped.*is paused, so no signal comes.*until you start/);
        // its own page: where its chart, days and trades are
        expect(card('a').getByRole('link', { name: 'Results' }).getAttribute('href')).toMatch(/deploymentId=a/);
    });

    it('the multi-leg strategy\'s own result, for one lot, stands beside the buys it sets off', async () => {
        const a = strategy('a');
        const src = source('src-live', { strategies: [a], book: { since: null, PAPER: null, LIVE: { n: 21, net: 24984, perLot: 12492, daily: [] } } });
        await show(overview({ strategies: [a], sources: [src] }));
        expect(screen.getByRole('region', { name: /nifty straddle/ }).textContent).toMatch(/itself LIVE \+₹12,492 per lot, 21 trades/);
    });

    it('no strategy yet: says what it is for, and nothing was created', async () => {
        await show(overview());
        expect(screen.getByText('No leg-stop buy yet')).toBeTruthy();
        expect(server.calls.every((c) => c.method === 'get')).toBe(true);
    });

    it('engines off on this server is said once, above the strategies', async () => {
        await show(overview({ strategies: [strategy('a')], engine: { off: true, running: false, sourceRunning: false } }));
        expect(screen.getAllByText(/trading engines are switched off on this server/)).toHaveLength(1);
    });

    it('a failed load says so in the server\'s words', async () => {
        await show(Object.assign(new Error('x'), { response: { data: { error: 'the database is away' } } }));
        expect(screen.getByRole('alert').textContent).toMatch(/Could not load the leg-stop buys: the database is away/);
    });

    it('a user the route refuses sees nothing, and the page never asks', async () => {
        await show(overview(), { auth: { can: () => false } });
        expect(screen.queryByText('Leg-stop buys')).toBe(null);
        expect(server.calls).toHaveLength(0);
    });

    it('a user who may only look has no New, Edit or Delete, and every switch is off limits', async () => {
        await show(overview({ strategies: [strategy('a')] }), { auth: { can: (m) => m === 'GET' } });
        expect(screen.queryByRole('button', { name: 'New' })).toBe(null);
        expect(card('a').queryByRole('button', { name: 'Edit' })).toBe(null);
        for (const s of card('a').getAllByRole('switch')) expect(s.disabled).toBe(true);
    });
});

describe('results and signals on a card', () => {
    it('PAPER and LIVE stand apart and are never added; every ₹ is for one lot', async () => {
        const a = strategy('a', { lots: 3, mode: 'LIVE', results: { PAPER: results(many(12, 200), { lots: 3, verdict: 'worth-testing' }), LIVE: results([['2026-12-23', -300], ['2026-12-24', 100]]) } });
        await show(overview({ strategies: [a] }));
        expect(card('a').getByTestId('result-PAPER').textContent).toMatch(/^PAPER\+₹2,400per lot, 12 buys, last 30 days\+₹200 a buy/);
        expect(card('a').getByTestId('result-LIVE').textContent).toMatch(/^LIVE-₹200per lot, 2 buys/);
        expect(card('a').getByTestId('result-LIVE').textContent).toMatch(/Too few to judge/);
    });

    it('nothing closed is said, not shown as ₹0; a buy without a P&L is counted, not hidden', async () => {
        const a = strategy('a', { results: { PAPER: { n: 0, noPnl: 2 }, LIVE: null }, failedOrders: 1 });
        await show(overview({ strategies: [a] }));
        expect(card('a').getByTestId('result-PAPER').textContent).toBe('PAPERno PAPER buy closed in the last 30 days2 buys closed without a P&L: not counted');
        expect(card('a').queryByTestId('result-LIVE')).toBe(null);
        expect(card('a').getByText(/1 buy order never filled: not counted as trades/)).toBeTruthy();
    });

    it('today\'s signals say what was not bought and why', async () => {
        const today = { n: 3, bought: 1, skipped: 2, failed: 0, waiting: 0, reasons: [{ text: 'no fresh price for the option', n: 2 }] };
        await show(overview({ strategies: [strategy('a', { signals: { n: 9, bought: 5, skipped: 4, failed: 0, waiting: 0, reasons: [], today, last: [signal('1'), signal('2', { status: 'SKIPPED', reason: 'it still holds this option', entryPrice: null })] } })] }));
        expect(card('a').getByTestId('leg-stop-today').textContent).toBe('3 signals today: 1 bought, 2 not bought (no fresh price for the option ×2)');
        await click(card('a').getByRole('button', { name: /Last signals \(9\)/ }));
        expect(card('a').getByText('it still holds this option')).toBeTruthy();
        expect(card('a').getByRole('link', { name: 'All 9 signals' }).getAttribute('href')).toMatch(/deploymentId=a.*tab=signals/);
    });

    it('what past data says: the study, its own legs, the paper test; a missing one offers the study', async () => {
        await show(overview({ strategies: [strategy('a'), strategy('b', { exit: M30, evidence: evidence({ study: null, needsStudy: true }) }), strategy('c', { exit: M60, evidence: evidence({ study: null, period: null, needsStudy: true }) })] }));
        for (const id of ['a', 'b', 'c']) await click(card(id).getByRole('button', { name: /What past data says/ }));
        expect(card('a').getByTestId('leg-stop-evidence').textContent).toMatch(/Past data, every strategy.*\+₹307 a buy, 47% win, 739 buys/);
        expect(card('a').getByTestId('leg-stop-evidence').textContent).toMatch(/1st half \+₹551, 2nd half \+₹136; buying with no trigger \+₹12/);
        expect(card('b').getByTestId('leg-stop-evidence').textContent).toMatch(/kept only a few ways of selling, and not this one/);
        expect(card('c').getByTestId('leg-stop-evidence').textContent).toMatch(/No past-data study has run yet/);
        await click(card('b').getByRole('button', { name: 'Run the study' }));
        expect(sent('post', /\/multileg\/follows\/study$/)).toHaveLength(1);
    });
});

describe('controls', () => {
    it('settings: the value, yours or default, and only the change is saved', async () => {
        await show(overview({ strategies: [strategy('a', { exit: M60 })] }));
        await click(card('a').getByRole('button', { name: 'Edit' }));
        const form = within(card('a').getByTestId('leg-stop-settings'));
        expect(form.getByLabelText('Target').value).toBe('');
        expect(form.getByLabelText('Time limit').value).toBe('60');
        expect(form.getByText('yours').getAttribute('title')).toBe('The default is +15% target, by 15:10');
        expect(form.getAllByText('default')).toHaveLength(2);         // the last time to buy, the LIVE order's wait
        expect(form.getByRole('button', { name: 'Save' }).disabled).toBe(true);
        change(form.getByLabelText('Stop'), '0.2');
        change(form.getByLabelText('No buy from'), '13:30');
        change(form.getByLabelText(/Why/), 'late signals lose');
        await click(form.getByRole('button', { name: 'Save' }));
        expect(sent('put', /leg-stop-strategies\/a$/)[0].body).toEqual({ exit: 'tp—|sl20|60m', until: '13:30', reason: 'late signals lose' });
        expect(toast.success).toHaveBeenCalled();
    });

    it('settings: a refusal is shown in the server\'s words and the form stays; "back to" the default sends null', async () => {
        server.put = (body) => (body.lots ? Promise.reject({ response: { data: { error: '40 lots are 2600 units, above the exchange\'s limit' } } }) : Promise.resolve({ status: 200, data: {} }));
        await show(overview({ strategies: [strategy('a', { settings: { until: '13:30', set: { until: true } } })] }));
        await click(card('a').getByRole('button', { name: 'Edit' }));
        const form = within(card('a').getByTestId('leg-stop-settings'));
        change(form.getByLabelText(/^Lots/), '40');
        await click(form.getByRole('button', { name: 'Save' }));
        expect(form.getByRole('alert').textContent).toMatch(/Not saved: 40 lots are 2600 units/);
        await click(form.getByRole('button', { name: 'back to 15:00' }));
        expect(sent('put', /./).at(-1).body).toEqual({ until: null });
    });

    it('on and off: a PAPER one switches at once; a LIVE one asks first, and "no" changes nothing', async () => {
        const ask = await show(overview({ strategies: [strategy('a', { name: 'mine' }), strategy('b', { name: 'real', mode: 'LIVE', isActive: false })] }), { answer: false });
        await click(card('a').getByRole('switch', { name: 'mine: buying' }));
        expect(sent('post', /\/deployments\/a\/toggle$/)[0].body).toEqual({ isActive: false });
        expect(ask).not.toHaveBeenCalled();
        await click(card('b').getByRole('switch', { name: 'real: buying' }));
        expect(ask.mock.calls[0][0].body).toMatch(/buys with real money/);
        expect(sent('post', /\/deployments\/b\/toggle$/)).toHaveLength(0);
    });

    it('PAPER → LIVE opens the go-live checks and promotes nothing by itself; LIVE → PAPER asks, then demotes', async () => {
        const ask = await show(overview({ strategies: [strategy('a', { name: 'mine' }), strategy('b', { name: 'real', mode: 'LIVE' })] }));
        await click(card('a').getByRole('switch', { name: 'mine: LIVE trading' }));
        expect(await screen.findByRole('dialog', { name: /Promote to LIVE — mine/ })).toBeTruthy();
        expect(sent('get', /\/golive\/deployments\/single\/a$/)).toHaveLength(1);
        expect(sent('post', /promote/)).toHaveLength(0);
        await click(card('b').getByRole('switch', { name: 'real: LIVE trading' }));
        expect(ask).toHaveBeenCalledTimes(1);
        expect(sent('post', /\/golive\/deployments\/single\/b\/demote$/)).toHaveLength(1);
    });

    it('why it cannot go LIVE stands at the switch, before anyone tries', async () => {
        await show(overview({ strategies: [strategy('a', { trigger: 'x1.2', livePair: 'the account cannot sell and buy the same contract at once' })] }));
        expect(card('a').getByTestId('leg-stop-pair').textContent).toBe('It cannot go LIVE as things are: the account cannot sell and buy the same contract at once.');
    });

    it('an open buy shows how and by when it sells; "Sell now" sells that one option after asking', async () => {
        const open = (slot, symbol, mode) => ({ slot, symbol, mode, quantity: 65, entryPrice: 126, entryTime: '2026-12-24T05:55:07.000Z', mark: 131.4, unrealized: 351, target: 144.9, stop: null, endsAt: '2026-12-24T09:40:00.000Z', sells: '+15% target, by 15:10' });
        const ask = await show(overview({ strategies: [strategy('a', { open: [open('a#CE', 'NSE:NIFTY26D2925650CE', 'PAPER'), open('a#PE', 'NSE:NIFTY26D2925500PE', 'LIVE')] })] }));
        const [ce, pe] = card('a').getAllByTestId('leg-stop-open');
        expect(ce.textContent).toMatch(/NIFTY 25650 CE at ₹126\.00.*target ₹144\.90 · no stop · sold by 15:10 at the latest/);
        await click(within(pe).getByRole('button', { name: 'Sell now' }));
        expect(ask.mock.calls[0][0].body).toMatch(/NIFTY 25500 PE.*real sell order to the broker/s);
        expect(sent('post', /\/engine\/close-position$/).map((c) => c.body)).toEqual([{ deploymentId: 'a#PE' }]);
    });

    it('delete asks first and says what stays', async () => {
        const onChanged = vi.fn();
        const ask = await show(overview({ strategies: [strategy('a', { name: 'mine' })] }), { onChanged });
        await click(card('a').getByRole('button', { name: 'Delete mine' }));
        expect(ask.mock.calls[0][0].body).toMatch(/Its past trades stay in your results/);
        expect(sent('delete', /\/deployments\/a$/)).toHaveLength(1);
        expect(onChanged).toHaveBeenCalled();
    });
});

describe('creating', () => {
    it('one strategy per tick, with what past data said, always PAPER', async () => {
        await show(overview());
        await click(screen.getByRole('button', { name: 'New' }));
        const dlg = within(screen.getByRole('dialog', { name: 'New leg-stop buys' }));
        expect(within(dlg.getByLabelText('Multi-leg strategy')).getAllByRole('option').map((o) => o.textContent)).toEqual(['nifty straddle (LIVE)', 'sensex straddle (PAPER)']);
        expect(dlg.getByText(`1 more cannot give signals: ${UNCOVERED.why}.`)).toBeTruthy();
        const x14 = within(dlg.getByTestId('create-x1.4'));
        expect(x14.getByRole('checkbox').disabled).toBe(true);
        expect(x14.getByText(/Can never buy: its leg stop is 1\.4×/)).toBeTruthy();
        expect(dlg.getByRole('button', { name: 'Create strategy' }).disabled).toBe(true);

        await click(within(dlg.getByTestId('create-stop')).getByRole('checkbox'));
        const stop = within(dlg.getByTestId('create-stop'));
        await waitFor(() => expect(stop.getByTestId('leg-stop-evidence')).toBeTruthy());
        expect(stop.getByText(/By time of day/).textContent).toMatch(/09:20–10:30 \+₹88 over 210 · 13:30–15:00 -₹212 over 108/);
        await click(stop.getByRole('button', { name: 'Use after 60 min for Leg-stop buy · stop hit' }));
        change(stop.getByLabelText('Lots for Leg-stop buy · stop hit'), '2');
        await waitFor(() => expect(new URL(sent('get', /preview/).at(-1).url, 'http://x').searchParams.getAll('t')).toEqual([`stop~${M60}~2`]));
        await click(within(dlg.getByTestId('create-x1.2')).getByRole('checkbox'));
        expect(within(dlg.getByTestId('create-x1.2')).getByText(/PAPER only with this source/)).toBeTruthy();
        await click(dlg.getByRole('button', { name: 'Create 2 strategies' }));
        expect(sent('post', /leg-stop-strategies$/)[0].body).toEqual({ sourceId: 'src-live', triggers: [{ trigger: 'stop', exit: M60, lots: 2 }, { trigger: 'x1.2', exit: EOD15, lots: 1 }] });
        expect(screen.queryByRole('dialog')).toBe(null);
    });

    it('what the server would refuse is said before the click, and cannot be sent', async () => {
        server.preview = (q) => preview(q.getAll('t').map((t) => { const [trigger, exit, lots] = t.split('~'); return { trigger, exit, lots: Number(lots) }; }), { rows: { stop: { refusal: '“mine” already does exactly this' } } });
        await show(overview());
        await click(screen.getByRole('button', { name: 'New' }));
        await click(within(screen.getByTestId('create-stop')).getByRole('checkbox'));
        await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Cannot be created: “mine” already does exactly this'));
        expect(screen.getByRole('button', { name: 'Create strategy' }).disabled).toBe(true);
    });

    it('one made and one refused: the dialog stays with the refused one and its reason', async () => {
        server.create = () => ({ status: 201, data: { created: [{}], refused: [{ trigger: 'x1.2', why: 'it would never buy' }] } });
        await show(overview());
        await click(screen.getByRole('button', { name: 'New' }));
        for (const t of ['stop', 'x1.2']) await click(within(screen.getByTestId(`create-${t}`)).getByRole('checkbox'));
        await click(screen.getByRole('button', { name: 'Create 2 strategies' }));
        expect(screen.getByText('Leg-stop buy · 1.2× was not created: it would never buy')).toBeTruthy();
        expect(within(screen.getByTestId('create-stop')).getByRole('checkbox').checked).toBe(false);
        expect(within(screen.getByTestId('create-x1.2')).getByRole('checkbox').checked).toBe(true);
    });

    it('a link from the Multi-Leg page opens it for that strategy and that moment, also while the panel is folded', async () => {
        window.localStorage.setItem('dash:legStopBuysOpen', 'false');
        await show(overview(), { at: '/?legstop=src-paper&trigger=stop' });
        const dlg = within(await screen.findByRole('dialog', { name: 'New leg-stop buys' }));
        expect(dlg.getByLabelText('Multi-leg strategy').value).toBe('src-paper');
        expect(within(dlg.getByTestId('create-stop')).getByRole('checkbox').checked).toBe(true);
        await click(dlg.getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByRole('dialog')).toBe(null);
        expect(server.calls.every((c) => c.method === 'get')).toBe(true);
    });

    it('a linked multi-leg strategy that cannot give signals says why and offers the others', async () => {
        await show(overview(), { at: '/?legstop=src-btc' });
        expect((await screen.findByText(/“btc straddle \(PAPER\)” cannot give signals/)).textContent).toMatch(/NSE and BSE index options only/);
    });
});

describe('links to the panel from other pages', () => {
    const scrolled = vi.fn();
    beforeEach(() => { scrolled.mockClear(); Element.prototype.scrollIntoView = scrolled; });
    afterEach(() => { delete Element.prototype.scrollIntoView; });
    const two = () => overview({ strategies: [strategy('one', { name: 'first one' }), strategy('two', { name: 'second one', exit: M60 })] });
    const selected = () => screen.getByRole('tab', { selected: true }).textContent;

    it('#leg-stop-compare unfolds the panel on its comparison and brings it into view; what you pick then stays', async () => {
        window.localStorage.setItem('dash:legStopBuysOpen', 'false');
        await show(two(), { at: '/#leg-stop-compare' });
        await waitFor(() => expect(selected()).toBe('Compare'));
        expect(scrolled).toHaveBeenCalled();
        const times = scrolled.mock.calls.length;
        await click(screen.getByRole('tab', { name: 'Strategies (2)' }));
        expect(selected()).toBe('Strategies (2)');
        await click(screen.getByRole('button', { name: '7 days' }));             // the page reads again: it must not jump back
        expect(selected()).toBe('Strategies (2)');
        expect(scrolled.mock.calls.length).toBe(times);
    });

    it('#leg-stop-buys opens the list, whatever view was open last', async () => {
        window.localStorage.setItem('leg-stop.view', JSON.stringify('compare'));
        await show(two(), { at: '/#leg-stop-buys' });
        await waitFor(() => expect(selected()).toBe('Strategies (2)'));
        expect(screen.getByTestId('leg-stop-card-one')).toBeTruthy();
    });

    it('with no such link, the view and the fold you left are kept and nothing scrolls', async () => {
        window.localStorage.setItem('leg-stop.view', JSON.stringify('compare'));
        await show(two());
        expect(selected()).toBe('Compare');
        expect(scrolled).not.toHaveBeenCalled();
    });
});

describe('compare: which one is better', () => {
    const good = strategy('good', { name: 'good one', results: { PAPER: results(many(12, 200)), LIVE: results([['2026-12-24', -70]]) } });
    const bad = strategy('bad', { name: 'bad one', exit: M60, results: { PAPER: results(many(12, -90)), LIVE: null } });
    const none = strategy('none', { name: 'new one', exit: M30 });
    const open = async (o = overview({ strategies: [bad, none, good] })) => { await show(o); await click(screen.getByRole('tab', { name: 'Compare' })); };
    const letters = () => [...document.querySelectorAll('.recharts-line-dots text')].map((t) => t.textContent).sort();

    it('answers in one sentence, draws one line per strategy with its letter, and lists the best first', async () => {
        await open();
        expect(screen.getByTestId('leg-stop-best').textContent).toBe('Best so far: “good one”, +₹200 a buy per lot over 12 buys. Both halves of its days made money.');
        expect(document.querySelectorAll('.recharts-line')).toHaveLength(2);
        expect(letters()).toEqual(['A', 'C']);                       // the one with no result keeps its place: B is not reused
        expect(within(screen.getByRole('list', { name: 'Lines in the chart' })).getAllByRole('listitem').map((x) => x.textContent)).toEqual(['A bad one', 'C good one']);
        const names = screen.getAllByRole('checkbox').map((c) => c.getAttribute('aria-label')).filter(Boolean);
        expect(names).toEqual(['Draw good one', 'Draw bad one', 'Draw new one']);
        expect(screen.getByRole('checkbox', { name: 'Draw new one' }).disabled).toBe(true);
        expect(screen.getByText('No PAPER buys')).toBeTruthy();
    });

    it('hiding one line leaves the others as they were', async () => {
        await open();
        await click(screen.getByRole('checkbox', { name: 'Draw bad one' }));
        expect(letters()).toEqual(['C']);
    });

    it('LIVE shows the LIVE buys only, and says there is too little to judge', async () => {
        await open();
        await click(screen.getByRole('button', { name: 'LIVE' }));
        expect(screen.getByTestId('leg-stop-best').textContent).toMatch(/Too early to say which is better: the most any one has is 1 buy/);
        expect(document.querySelectorAll('.recharts-line')).toHaveLength(1);
        expect(screen.getByTestId('leg-stop-compare').textContent).not.toMatch(/\+₹2,400/);
    });

    it('the multi-leg strategy itself can be drawn beside them; one with no trade in this mode is counted, not hidden', async () => {
        const src = source('src-live', { strategies: [good], book: { since: null, PAPER: { n: 12, net: 1200, perLot: 1200, daily: many(12, 100).map(([day, v]) => ({ day, n: 1, net: v, perLot: v })) }, LIVE: null } });
        await open(overview({ strategies: [good], sources: [src] }));
        await click(screen.getByRole('checkbox', { name: /also draw the multi-leg strategy itself/ }));
        expect(letters()).toEqual(['A', 'M']);
        expect(document.querySelectorAll('.recharts-line-curve[stroke-dasharray="5 4"]').length).toBe(1);
        await click(screen.getByRole('button', { name: 'LIVE' }));
        expect(screen.getByText(/1 multi-leg strategy has no LIVE trade closed in this window, so no line/)).toBeTruthy();
    });
});

describe('the window of the results', () => {
    it('is asked of the server and remembered', async () => {
        await show(overview({ strategies: [strategy('a')] }));
        const { default: axios } = await import('axios');
        expect(axios.get.mock.calls.at(-1)[1].params).toEqual({ days: 30 });
        await click(screen.getByRole('button', { name: 'All' }));
        await waitFor(() => expect(axios.get.mock.calls.at(-1)[1].params).toEqual({}));
        expect(window.localStorage.getItem('leg-stop.days')).toBe('0');
    });
});
