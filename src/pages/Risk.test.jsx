/** The Risk page: every tab on the server's real answers, and one part failing leaves the others (30-Dec-2026). */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import Risk from './Risk.jsx';
import { RISK } from './risk.fixture.js';

vi.mock('axios');
const copy = (x) => JSON.parse(JSON.stringify(x));
let net, asked;
const later = () => { let ok, no; const p = new Promise((a, b) => { ok = a; no = b; }); return { p, ok, no }; };
const settle = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });
const refuse = (error) => { const e = new Error('Request failed'); e.response = { data: { error } }; throw e; };

beforeEach(() => {
    asked = []; net = copy(RISK);
    axios.get.mockImplementation(async (url, o) => {
        const part = url.split('/risk/')[1]; asked.push([part, o?.params?.days]);
        const a = net[part]; const v = typeof a === 'function' ? await a(o?.params) : a;
        return { data: v };
    });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });
const show = async (tab) => {
    render(<MemoryRouter><Risk /></MemoryRouter>); await settle();
    if (tab) { fireEvent.click(screen.getByRole('tab', { name: new RegExp(tab) })); await settle(); }
};
const card = (title) => screen.getByText(title).closest('section, div[class*="rounded"]');
const text = () => document.body.textContent;

describe('Live Book', () => {
    it('shows the whole book, both engines, and the leg it could not price', async () => {
        await show();
        expect(text()).toContain('-₹9.6k'); expect(text()).toContain('NIFTY-equivalent');
        expect(text()).toContain('Margin (estimate)'); expect(text()).toContain('saved by hedge recognition');
        expect(text()).toContain('SHORT-dominant'); expect(text()).toContain('1 provider(s)');
        expect(screen.getByText('NSE:RELIANCE27JANFUT')).toBeTruthy();
        const legs = screen.getAllByRole('table').at(-1);
        expect(within(legs).getAllByRole('row')).toHaveLength(4);
        expect(within(legs).getByText('short_strangle', { selector: '.text-fg-5' })).toBeTruthy();
        expect(within(legs).getAllByText('SHORT')).toHaveLength(1);
        expect(within(legs).getAllByText('stale')).toHaveLength(1);   // BANKNIFTY has no quote: marked at its entry price
        expect(text()).toMatch(/updated \d\d:\d\d/);
    });
    it('an empty book, a book that cannot be read, and the broker\'s own margin', async () => {
        net.greeks = { ok: true, book: { count: 0 } }; net.margin = { basis: 'span', requiredRupees: 125000, hedgeBenefitRupees: 0 };
        await show();
        expect(text()).toContain('No open positions. Risk numbers are zero.'); expect(text()).toContain('Margin (broker SPAN)'); expect(text()).toContain('₹1.25L'); expect(text()).toContain('no hedge offsets');
        cleanup(); net.greeks = { ok: false, reason: 'aggregate-failed' };
        await show(); expect(text()).toContain('Book unavailable: aggregate-failed');
    });
    it('one part failing says which one and why, and the others are shown', async () => {
        net.margin = () => refuse('broker calculator down'); net.factors = () => refuse('timeout');
        await show();
        const alert = screen.getByRole('alert').textContent;
        expect(alert).toContain('The margin could not be read: broker calculator down'); expect(alert).toContain('The portfolio model could not be read: timeout');
        expect(text()).toContain('-₹9.6k'); expect(text()).toContain('could not be read');
        fireEvent.click(screen.getByRole('tab', { name: /Portfolio/ }));
        expect(text()).toContain('No portfolio model to show.');
        net.margin = RISK.margin; net.factors = RISK.factors;
        fireEvent.click(screen.getByRole('button', { name: /Refresh/ })); await settle();
        expect(screen.queryByRole('alert')).toBeNull(); expect(text()).toContain('Independent bets');
    });
    it('numbers kept from before a failed refresh are said to be old', async () => {
        vi.useFakeTimers(); await show();
        net.greeks = () => refuse('engine busy');
        await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
        expect(screen.getByRole('alert').textContent).toBe('The live book could not be read: engine busy (the numbers shown are from the last time it could)');
        expect(text()).toContain('-₹9.6k');
        const n = asked.length; fireEvent.click(screen.getByRole('checkbox')); await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
        expect(asked.length).toBe(n);
    });
    it('nothing could be read at all', async () => {
        for (const k of ['greeks', 'stress', 'scenarios', 'margin', 'attribution']) net[k] = () => refuse('server is starting');
        await show(); expect(text()).toContain('No book to show.');
        fireEvent.click(screen.getByRole('tab', { name: /Stress/ })); expect(text()).toContain('No stress grid to show.');
        fireEvent.click(screen.getByRole('tab', { name: /Attribution/ })); expect(text()).toContain('No attribution to show.');
    });
});

describe('Stress', () => {
    it('shows the grid and the named scenarios, worst first', async () => {
        await show('Stress');
        expect(text()).toContain('Worst case in grid'); expect(text()).toContain('IV +');
        const rows = within(screen.getAllByRole('table').at(-1)).getAllByRole('row');
        expect(rows).toHaveLength(RISK.scenarios.scenarios.length + 1);
        expect(rows[1].textContent).toContain(RISK.scenarios.worst.label);
    });
    it('no position to stress; scenarios that could not be read', async () => {
        net.scenarios = () => refuse('nope'); await show('Stress'); expect(text()).toContain('The named scenarios could not be read.');
        cleanup(); net.stress = { legCount: 0 }; await show('Stress'); expect(text()).toContain('No open positions to stress.');
    });
});

describe('Attribution and Portfolio', () => {
    it('splits the money by strategy, by hour and by verdict', async () => {
        net.attribution.byVerdict = { CLEAN_WIN: { trades: 5, netPnl: 900, avgNetPnl: 180 }, HELD_TOO_LONG: { trades: 9, netPnl: -400, avgNetPnl: -44 }, NEW_ONE: { trades: 1, netPnl: 0, avgNetPnl: 0 } };
        await show('Attribution');
        expect(text()).toContain(`${RISK.attribution.overall.trades} trades`); expect(text()).toContain('No greek decomposition available');
        fireEvent.click(screen.getByRole('button', { name: 'By hour' })); expect(text()).toContain('Net P&L by entry hour');
        for (const h of Object.keys(RISK.attribution.byHour)) expect(text()).toContain(`${h}:00`);
        fireEvent.click(screen.getByRole('button', { name: 'By verdict' })); 
        expect(within(screen.getAllByRole('table').at(-1)).getAllByRole('row').map((r) => r.textContent)).toEqual(['What decided the tradeTradesNetAvg', 'Held too long (decay)9-₹400-₹44', 'Clean win5+₹900+₹180', 'NEW_ONE1₹0₹0']);
        fireEvent.click(screen.getByRole('button', { name: 'By strategy' })); expect(text()).toContain('orb_breakout');
    });
    it('another window: the old numbers go at once, and an answer that comes late is dropped', async () => {
        await show('Attribution');
        const slow = later(), quick = later();
        net.attribution = ({ days }) => (days === 90 ? slow.p : quick.p);
        const pick = (d) => fireEvent.change(screen.getByLabelText('Window of closed trades'), { target: { value: String(d) } });
        pick(90); await settle(); expect(text()).toContain('Loading attribution…');
        pick(7); await settle();
        const of = (trades) => ({ ...copy(RISK.attribution), overall: { ...RISK.attribution.overall, trades } });
        quick.ok(of(3)); await settle(); expect(text()).toContain('3 trades');
        slow.ok(of(9999)); await settle(); expect(text()).not.toContain('9999 trades');
        expect(asked.filter(([p]) => p === 'attribution').map(([, d]) => d)).toEqual([30, 90, 7]);
    });
    it('two strategies that are one bet are said to be one', async () => {
        await show('Portfolio');
        expect(text()).toContain(RISK.factors.clusters.verdict); expect(screen.getByText('Redundant')).toBeTruthy(); expect(screen.getAllByText('Keep')).toHaveLength(2);
        expect(text()).toContain('Most duplicated pairs'); expect(text()).toContain('Correlation matrix'); expect(text()).toContain('No strategy has enough fully-decomposed trades yet');
        cleanup(); net.factors = { clusters: { strategyCount: 0 } }; await show('Portfolio'); expect(text()).toContain('Not enough trading history');
        cleanup(); net.factors = { ...copy(RISK.factors), factorLoadings: { byStrategy: { a: { ok: false, reason: '12 of 20 trades' }, b: { ok: true, trades: 40, r2: 0.61, dominantFactor: 'dte', interpretation: 'wins near expiry' } } } };
        await show('Portfolio'); const last = within(screen.getAllByRole('table').at(-1)).getAllByRole('row').map((r) => r.textContent);
        expect(last[1]).toBe('b400.61dtewins near expiry'); expect(last[2]).toContain('12 of 20 trades');
    });
});

describe('Limits', () => {
    it('opens the limits panel', async () => { await show('Limits'); expect(text()).toContain('Portfolio risk controls'); expect(card('Portfolio risk controls')).toBeTruthy(); });
});
