/** The Strategy Builder on the server's own answers (30-Dec-2026): which strikes go in, what is sent, what is shown. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('axios', () => { const api = { isCancel: () => false }; for (const m of ['get', 'post']) api[m] = vi.fn(); return { default: api, ...api }; });
import axios from 'axios';
import StrategyBuilder from './StrategyBuilder.jsx';
import { B } from './builder.fixture.js';

const NIFTY = 'NSE:NIFTY50-INDEX', BANK = 'NSE:NIFTYBANK-INDEX';
const copy = (x) => JSON.parse(JSON.stringify(x));
const fail = (error, status = 500, more = {}) => Object.assign(new Error('Request failed'), { response: { status, data: { error, ...more } } });
const later = () => { let done, fails; const p = new Promise((a, b) => { done = a; fails = b; }); return { p, done, fails }; };
const DEPS = [
    { _id: 'd1', name: 'Alpha', trade_mode: 'LIVE', symbol: BANK, template: 'short_strangle', lots: 3, params: { offset_ce_sell: 5 }, position: { state: 'IDLE' } },
    { _id: 'd2', name: 'Beta', trade_mode: 'PAPER', symbol: NIFTY, template: 'short_strangle', position: { state: 'OPEN', lots: 2, legs: [{ type: 'CE', action: 'SELL', strike: 24200, ratio: 1, expiry: B.near, entryPrice: 88.5 }], closedLegs: [{ type: 'PE', action: 'SELL', strike: 23800, expiry: B.near, entryPrice: 61 }] } },
    { _id: 'd3', name: 'Gamma', trade_mode: 'PAPER', symbol: 'MCX:CRUDEOIL', template: 'short_strangle', position: { state: 'IDLE' } },
    { _id: 'd4', name: 'Delta', trade_mode: 'PAPER', symbol: NIFTY, template: 'zone_strangle', position: {} },
    { _id: 'd5', name: 'Own', trade_mode: 'PAPER', symbol: NIFTY, template: 'custom', legs: [{ type: 'PE', action: 'BUY', strike: 23900 }] },
    { _id: 'd6', name: 'Bare', trade_mode: 'PAPER', symbol: NIFTY, template: 'custom' },
    { _id: 'd7', name: 'Lost', trade_mode: 'PAPER', symbol: NIFTY, template: 'gone' },
    { _id: 'd8', name: 'Month', trade_mode: 'PAPER', symbol: NIFTY, template: 'calendar_call', params: { expiry_type: 'MONTHLY', strike_step: 100 } },
];
let net, calls;
const analysed = (b) => (b.whatIf ? B.condor : b.legs.length >= 4 ? B.condor : b.legs.every((l) => l.action === 'BUY') ? B.long : B.strangle);
beforeEach(() => {
    vi.useFakeTimers(); localStorage.clear(); calls = [];
    net = {
        'get multileg/deployments': { deployments: DEPS }, 'get multileg/templates': B.templates, 'post multileg/strategies': { ok: true },
        'get multileg/builder/chain': (p) => copy(p.symbol === BANK ? B.bank : { ...B.nifty, expiry: p.expiry || B.near }), 'post multileg/builder/analyze': (b) => copy(analysed(b)),
        'get multileg/zone': (p) => copy(p.template === 'zone_strangle' ? B.zone : B.zoneCondor), 'post multileg/zone/evaluate': B.mine,
        'post multileg/zone/review': { verdict: 'adjust', confidence: 0.6, model: 'm', latencyMs: 900, reasons: ['close to a round number'], eventRisks: ['budget day'] },
    };
    for (const m of ['get', 'post']) axios[m].mockImplementation(async (url, a) => {
        const path = `${m} ${url.replace(/^.*?\/api\//, '')}`, arg = m === 'get' ? a?.params : a; calls.push([path, arg]);
        const x = net[path]; return { data: typeof x === 'function' ? await x(arg) : copy(x ?? {}) };
    });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const settle = (ms = 400) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const show = async () => { render(<MemoryRouter><StrategyBuilder /></MemoryRouter>); await settle(); };
const text = () => document.body.textContent;
const sent = (path) => calls.filter(([k]) => k === path).map(([, b]) => b);
const asked = () => sent('post multileg/builder/analyze').at(-1);
const press = async (el) => { fireEvent.click(typeof el === 'string' || el instanceof RegExp ? screen.getByRole('button', { name: el }) : el); await settle(); };
const pick = async (el, value) => { fireEvent.change(el, { target: { value } }); await settle(); };
const legs = () => screen.queryAllByTitle('Strike').map((i) => { const row = i.closest('[aria-pressed]'); return { strike: Number(i.value), action: within(row).queryByRole('button', { name: 'BUY' }) ? 'BUY' : 'SELL', type: within(row).queryByRole('button', { name: 'CE' }) ? 'CE' : 'PE', ratio: Number(within(row).getByTitle(/^Ratio/).value), expiry: within(row).getByTitle(/^Leg expiry|broker expiry list/).value, premium: within(row).getByTitle(/^Premium per unit/).value, row }; });
const shape = () => legs().map((l) => `${l.action} ${l.ratio}x${l.strike}${l.type}`);
const templates = () => screen.getByRole('option', { name: '— pick a template —' }).closest('select');
const deployed = () => screen.getByRole('option', { name: '— pick a deployed strategy —' }).closest('select');

describe('picking legs', () => {
    it('places a template around the at-the-money strike and shows the whole analysis', async () => {
        await show(); expect(text()).toContain('No legs yet'); await pick(templates(), 'short_strangle');
        expect(shape()).toEqual(['SELL 1x24100CE', 'SELL 1x23900PE']); expect(legs().every((l) => l.expiry === B.near)).toBe(true);
        expect(asked()).toMatchObject({ symbol: NIFTY, lots: 1, legs: [{ type: 'CE', action: 'SELL', strike: 24100, ratio: 1, expiry: B.near }, { type: 'PE', strike: 23900 }] }); expect(asked().whatIf).toBeUndefined();
        expect(text()).toContain('Net CREDIT'); expect(screen.getAllByText('UNBOUNDED').length).toBe(1); expect(text()).toContain('Undefined maximum loss');
        await press(/Round-trip charges \(estimate\)/); expect(text()).toContain('STT ₹13.24 (0.15% of what is sold)'); expect(text()).toContain('brokerage ₹80'); expect(text()).not.toContain('0.0625%');
        await press('clear legs'); expect(legs()).toEqual([]); expect(text()).toContain('no analysis yet');
    });
    it('a strike in the chain adds a leg; with a leg selected it moves that leg', async () => {
        await show(); const cell = (k, t) => screen.getAllByRole('button').filter((b) => b.title?.startsWith(B.nifty.strikes.find((r) => r.strike === k)[t].symbol))[0];
        fireEvent.click(cell(24050, 'ce')); await settle(); fireEvent.click(screen.getAllByRole('button', { name: 'BUY' })[0]); fireEvent.click(cell(23950, 'pe')); await settle();
        expect(shape()).toEqual(['SELL 1x24050CE', 'BUY 1x23950PE']); fireEvent.keyDown(legs()[0].row, { key: 'Enter' }); expect(text()).toContain('retarget selected leg'); expect(text()).toContain('a click retargets the selected leg');
        fireEvent.click(cell(24150, 'pe')); await settle(); expect(shape()).toEqual(['SELL 1x24150PE', 'BUY 1x23950PE']); await press('×'); expect(text()).not.toContain('retarget selected leg');
        for (const v of ['OI', 'Greeks', 'LTP', 'OI']) await press(screen.getAllByRole('button', { name: v })[0]); expect(text()).toContain('contracts added'); await pick(screen.getByTitle('Strikes each side of ATM'), '20'); expect(sent('get multileg/builder/chain').at(-1)).toEqual({ symbol: NIFTY, count: 20 });
    });
    it('every leg control does what it says, and a moved leg loses its pinned price', async () => {
        await show(); await press('+ leg'); await press('+ leg'); expect(shape()).toEqual(['SELL 1x24000CE', 'SELL 1x24000CE']);
        const at = (i, name) => within(legs()[i].row).getByRole('button', { name }); fireEvent.click(at(1, 'CE')); fireEvent.click(at(1, 'SELL')); fireEvent.click(at(0, '+')); fireEvent.click(at(1, '−')); await settle(); expect(shape()).toEqual(['SELL 1x24050CE', 'BUY 1x23950PE']);
        await press(within(legs()[0].row).getByRole('button', { name: /pin/ })); expect(Number(legs()[0].premium)).toBe(B.strangle.legs[0].premium); expect(asked().legs[0].premium).toBe(B.strangle.legs[0].premium);
        fireEvent.click(at(0, '+')); expect(legs()[0].premium).toBe(''); await pick(within(legs()[0].row).getByTitle(/^Ratio/), '2'); fireEvent.click(at(0, '⧉')); expect(shape()).toEqual(['SELL 2x24100CE', 'SELL 2x24100CE', 'BUY 1x23950PE']);
        fireEvent.click(at(1, '✕')); await pick(within(legs()[1].row).getByTitle('Strike'), ''); expect(asked().legs).toHaveLength(1); await pick(within(legs()[1].row).getByTitle('Strike'), '23900');
        await press(/reverse all/); expect(shape()).toEqual(['BUY 2x24100CE', 'SELL 1x23900PE']); await pick(within(legs()[0].row).getByTitle('Leg expiry'), B.far); expect(asked().legs.map((l) => l.expiry)).toEqual([B.far, B.near]); await press('sync expiries'); expect(asked().legs.map((l) => l.expiry)).toEqual([B.near, B.near]);
    });
    it('moves, widens and scales the whole structure and back', async () => {
        await show(); await press('+ leg'); expect(screen.getByRole('button', { name: /widen/ }).disabled).toBe(true); expect(text()).toContain('width needs 2+ distinct strikes'); await press('clear'); await pick(templates(), 'short_strangle');
        await press('↑ shift'); expect(shape()).toEqual(['SELL 1x24150CE', 'SELL 1x23950PE']); await press('↓ shift'); await press('←→ widen'); expect(shape()).toEqual(['SELL 1x24150CE', 'SELL 1x23850PE']);
        for (let i = 0; i < 5; i++) await press('→← narrow'); expect(shape()).toEqual(['SELL 1x24000CE', 'SELL 1x24000PE']);
        const x = screen.getByTitle(/^Multiply EVERY leg/); await pick(x, '3'); expect(legs()[0].ratio).toBe(3); await pick(x, '2'); expect(legs()[0].ratio).toBe(2); await pick(x, '1'); expect(legs()[0].ratio).toBe(1);
        for (let i = 0; i < 12; i++) if (!screen.getByRole('button', { name: '+ leg' }).disabled) await press('+ leg'); expect(legs()).toHaveLength(12); expect(text()).toContain('the server refuses more than 12');
    });
    it('a calendar takes the next listed expiry, and a guess is called one', async () => {
        await show(); await pick(templates(), 'calendar_call'); expect(legs().map((l) => l.expiry)).toEqual([B.near, B.far]); expect(text()).not.toContain('+7-day placeholder'); cleanup();
        net['get multileg/builder/chain'] = { ...B.nifty, expiries: [] }; await show(); await pick(templates(), 'calendar_call'); expect(legs().map((l) => l.expiry)).toEqual([B.near, B.far]); expect(text()).toContain('+7-day placeholder');
    });
});

describe('the chain', () => {
    it('another expiry is asked for, and new legs take it', async () => {
        await show(); const slow = later(); net['get multileg/builder/chain'] = () => slow.p; fireEvent.change(screen.getByTitle('Expiry — only dates the broker actually lists'), { target: { value: B.far } }); await settle();
        await press('+ leg'); expect(legs()[0].expiry).toBe(B.far); expect(sent('get multileg/builder/chain').at(-1).expiry).toBe(B.far); await act(async () => { slow.done({ ...B.nifty, expiry: B.far }); }); expect(text()).toContain(`Chain — NIFTY50 ${B.far}`);
    });
    it('the strikes of the index before are never offered for the new one, however late they come', async () => {
        await show(); await pick(templates(), 'short_strangle'); const old = later(), next = later(); net['get multileg/builder/chain'] = () => old.p; await press('refresh chain'); net['get multileg/builder/chain'] = () => next.p;
        await pick(screen.getByLabelText('Symbol'), BANK); expect(legs()).toEqual([]); expect(templates().disabled).toBe(true); expect(text()).toContain('loading chain…');
        await act(async () => { old.done(B.nifty); }); expect(templates().disabled).toBe(true); await act(async () => { next.done(B.bank); }); await pick(templates(), 'short_strangle'); expect(shape()[0]).toBe('SELL 1x52200CE');
    });
    it('says what a chain is missing', async () => {
        net['get multileg/builder/chain'] = { ...B.nifty, source: 'none', stale: true, ageSec: 4000, expiryListed: false, expiryRequested: '2027-01-07' }; await show(); expect(text()).toContain('No chain data for NIFTY50'); expect(text()).toContain('2027-01-07 is not an expiry the broker lists'); expect(text()).toContain('67m old'); cleanup();
        net['get multileg/builder/chain'] = { ...B.nifty, source: 'broker', brokerFallback: true }; await show(); expect(text()).toContain('Chain read live from the broker'); cleanup();
        net['get multileg/builder/chain'] = () => { throw fail('no spot quote available', 503); }; await show(); expect(text()).toContain('Chain unavailable — no spot quote available'); await press('+ leg'); await pick(screen.getByTitle('Strike'), '24000'); expect(asked().legs[0]).toEqual({ type: 'CE', action: 'SELL', strike: 24000, ratio: 1 });
    });
});

describe('loading a deployment', () => {
    it("on another index waits for that index's chain, and uses the deployment's own offsets and lots", async () => {
        await show(); const slow = later(); net['get multileg/builder/chain'] = () => slow.p; await pick(deployed(), 'd1'); expect(legs()).toEqual([]);
        await act(async () => { slow.done(B.bank); }); await settle(); expect(shape()).toEqual(['SELL 1x52500CE', 'SELL 1x51800PE']); expect(asked()).toMatchObject({ symbol: BANK, lots: 3 }); expect(text()).toContain('Alpha is IDLE — no live position to copy');
        await press(screen.getAllByRole('button', { name: 'clear' })[0]); expect(text()).not.toContain('Alpha is IDLE');
    });
    it('says so when that chain never comes', async () => {
        await show(); net['get multileg/builder/chain'] = () => { throw fail('no spot quote available', 503); }; await pick(deployed(), 'd1'); expect(text()).toContain("Alpha's template could not be placed: the NIFTYBANK chain is unavailable (no spot quote available)."); expect(legs()).toEqual([]);
    });
    it('an open position comes with its fills, its lots and its closed legs', async () => {
        await show(); await pick(deployed(), 'd2'); expect(shape()).toEqual(['SELL 1x24200CE', 'SELL 1x23800PE']); expect(asked().lots).toBe(2); expect(asked().legs.map((l) => l.premium)).toEqual([88.5, 61]); expect(text()).toContain('Loaded the OPEN position (2 lots) at its entry fills — includes 1 leg(s) already closed');
        expect(screen.getByRole('option', { name: /Gamma/ }).disabled).toBe(true); expect(screen.getByRole('option', { name: /Gamma/ }).textContent).toContain('is not priced here');
    });
    it('the other kinds say what was loaded', async () => {
        await show(); await pick(deployed(), 'd4'); expect(text()).toContain('chooses its strikes with the zone finder'); await pick(deployed(), 'd5'); expect(shape()).toEqual(['BUY 1x23900PE']); expect(text()).toContain('loaded its saved custom legs');
        await pick(deployed(), 'd6'); expect(text()).toContain('Bare has no open position and no legs to load'); await pick(deployed(), 'd7'); expect(text()).toContain('“gone” is not in the template list');
        await pick(deployed(), 'd8'); expect(legs().map((l) => l.expiry)[0]).toBe('2027-01-26'); expect(legs()[0].strike).toBe(24000); await pick(deployed(), ''); expect(text()).not.toContain('Month is IDLE');
    });
    it('lists that could not be read are not empty lists', async () => {
        net['get multileg/deployments'] = () => { throw fail('database is down'); }; net['get multileg/templates'] = () => { throw fail('no templates'); }; await show(); expect(text()).toContain('deployments could not be read: database is down'); expect(text()).toContain('templates could not be read: no templates'); expect(text()).not.toContain('no deployments found');
    });
});

describe('the answer', () => {
    it('only the latest question is answered, and a refusal says what to do', async () => {
        await show(); const first = later(); net['post multileg/builder/analyze'] = () => first.p; await press('+ leg'); expect(text()).toContain('analysing…'); net['post multileg/builder/analyze'] = () => { throw fail('no quote for X', 422, { hint: 'check the chain', legs: [{ ...B.strangle.legs[0], premium: null }, B.strangle.legs[1]] }); }; await press('+ leg');
        await act(async () => { first.done(B.long); }); expect(text()).toContain('A strike could not be priced'); expect(text()).toContain('check the chain'); expect(text()).toContain('no quote'); expect(text()).not.toContain('Net DEBIT');
        for (const [status, more, says] of [[422, { badExpiries: ['2027-01-07'] }, 'That is not a real expiry date'], [400, {}, 'Invalid structure'], [503, {}, 'Set a spot override below'], [500, {}, 'Analyze failed']]) { net['post multileg/builder/analyze'] = () => { throw fail('refused', status, more); }; await press('+ leg'); expect(text()).toContain(says); }
    });
    it('the four readings of one analysis', async () => {
        await show(); await pick(templates(), 'iron_condor'); expect(text()).toContain('σ bands are on the CALENDAR horizon'); await press(screen.getAllByRole('button', { name: 'trading' })[0]); expect(text()).toContain('σ bands are on the TRADING-TIME horizon'); fireEvent.click(screen.getByLabelText('OI overlay')); expect(text()).not.toContain('Open interest is drawn on the right-hand axis');
        await press('P&L Table'); expect(text()).toContain('◀ spot'); expect(text()).toContain('Every cell is re-priced at a flat'); fireEvent.click(screen.getByTitle(/^The resolved legs/)); expect(text()).toContain(B.condor.legs[0].symbol);
        fireEvent.click(screen.getByTitle(/for every leg, with a book total/)); const total = () => screen.getByText('TOTAL').closest('tr').textContent, unit = total(); fireEvent.click(screen.getByLabelText(/× lot size \(65\)/)); expect(total()).not.toBe(unit); fireEvent.click(screen.getByLabelText(/× lots \(1\)/)); expect(text()).toContain('× 65 (lot 65 × 1 lots)');
    });
    it('a what-if is sent as typed and shows the change', async () => {
        await show(); await pick(templates(), 'iron_condor'); const [spot, iv, days] = document.querySelectorAll('input[type=range]'); fireEvent.change(spot, { target: { value: '1' } }); fireEvent.change(iv, { target: { value: '2' } }); fireEvent.change(days, { target: { value: '1' } }); await settle();
        expect(asked().whatIf).toEqual({ spot: Math.round(B.nifty.spot * 1.01), ivShiftPct: 2, daysForward: 1 }); expect(text()).toContain('deltas are versus the base case'); expect(text()).toContain('What-if breakevens');
    });
    it('overrides go with the question, and saving keeps the legs', async () => {
        await show(); await pick(templates(), 'short_strangle'); await pick(screen.getByPlaceholderText(/^live 24/), '24500'); await pick(screen.getByPlaceholderText(/^used/), '14'); await pick(screen.getByLabelText('Lots'), '2'); expect(asked()).toMatchObject({ spotOverride: 24500, ivOverride: 14, lots: 2 });
        await press(/Save structure/); expect(text()).toContain('name the structure first'); fireEvent.change(screen.getByPlaceholderText('name this structure'), { target: { value: ' Mine ' } }); await press(/Save structure/);
        expect(sent('post multileg/strategies')[0]).toMatchObject({ name: 'Mine', template: 'custom', symbol: NIFTY, params: { lots: 2, iv_override_pct: 14 } }); expect(sent('post multileg/strategies')[0].legs).toHaveLength(2); expect(text()).toContain('saved as “Mine”');
        net['post multileg/strategies'] = () => { throw fail('that name is taken', 409); }; await press(/Save structure/); expect(text()).toContain('that name is taken');
    });
});

describe('the zone finder', () => {
    const zone = () => sent('get multileg/zone').at(-1);
    it('uses its strikes, scores yours and asks the AI, each about what is on screen', async () => {
        await show(); expect(text()).toContain('Use these strikes'); await press(/Use these strikes/); const s = B.zone.pick.shorts; expect(legs().map((l) => l.strike).sort()).toEqual([s.PE.strike, s.CE.strike].sort());
        await press('Score my legs'); expect(sent('post multileg/zone/evaluate')[0].legs[0].expiry).toBe(B.near); expect(text()).toContain('Your legs at ρ 0.85'); await press(/Ask AI/); expect(text()).toContain('AI: adjust'); expect(text()).toContain('budget day');
        await press('↑ shift'); expect(text()).not.toContain('Your legs at ρ'); expect(text()).toContain('AI: adjust'); await press(/^\s*Refresh/); expect(text()).not.toContain('AI: adjust');
        fireEvent.click(screen.getAllByRole('button', { name: 'use' })[1]); await settle(); const c = B.zone.pick.candidates[1]; expect(legs().map((l) => l.strike).sort()).toEqual([c.pe, c.ce].sort());
    });
    it('a number is typed freely, and a refusal is shown in its own words', async () => {
        await show(); const min = screen.getByLabelText('Δ min'); fireEvent.change(min, { target: { value: '' } }); expect(min.value).toBe(''); fireEvent.change(min, { target: { value: '0.1' } }); await settle(); expect(zone().zone_min_delta).toBe(0.1);
        net['post multileg/zone/evaluate'] = () => { throw fail(B.mineOther.body.error, 422); }; await press('+ leg'); await press('Score my legs'); expect(text()).toContain(`Could not score your legs: ${B.mineOther.body.error}`);
        net['post multileg/zone/review'] = () => { throw fail('no key'); }; await press(/Ask AI/); expect(text()).toContain('AI: unavailable'); expect(text()).toContain('no key');
        await press('Iron condor'); expect(zone().zone_wing_steps).toBe(10); expect(text()).toContain('The finder declined to place a zone'); net['get multileg/zone'] = () => { throw fail('no option chain available', 503); }; await press(/^\s*Refresh/); expect(text()).toContain('no option chain available');
        net['get multileg/zone'] = {}; await press(/^\s*Refresh/); expect(text()).toContain('The server returned no pick');
    });
});
