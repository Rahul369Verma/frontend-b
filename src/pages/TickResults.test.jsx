/** Tick Results (30-Dec-2026): the three ways to price the book, and what is said when it could not be read. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('axios', () => { const api = { get: vi.fn() }; return { default: api, ...api }; });
import axios from 'axios';
import TickResults from './TickResults.jsx';
import { TICK } from './tick.fixture.js';

const copy = (x) => JSON.parse(JSON.stringify(x));
let answer, asks;
beforeEach(() => { localStorage.clear(); asks = []; answer = ({ basis }) => copy(TICK.portfolio[basis]); axios.get.mockImplementation(async (url, { params }) => { asks.push(params); return { data: await answer(params) }; }); });
afterEach(cleanup);
const settle = () => act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); });
const show = async () => { render(<MemoryRouter><TickResults /></MemoryRouter>); await settle(); };
const press = async (name) => { fireEvent.click(screen.getAllByRole('button', { name })[0]); await settle(); };
const text = () => document.body.textContent;
const fail = (error) => Object.assign(new Error('x'), { response: { data: { error } } });

describe('Tick Results', () => {
    it('starts on the net after costs, says what is left out, and keeps the basis picked', async () => {
        await show(); expect(asks).toEqual([{ basis: 'options_net', days: 30 }]);
        for (const w of ['2 open', '1 excluded', '2 still open', 'only the newest 20,000 are read', 'Winners lost to cost', 'Break-even distance by symbol']) expect(text()).toContain(w);
        await press(/^Underlying/); expect(asks.at(-1).basis).toBe('underlying'); expect(text()).toContain('is currently on the Underlying basis'); cleanup(); await show(); expect(asks.at(-1).basis).toBe('underlying');
        await press('All'); expect(asks.at(-1)).toEqual({ basis: 'underlying' });
    });
    it('a slow answer about the last basis never replaces this one\'s', async () => {
        await show(); let slow; answer = ({ basis }) => (basis === 'underlying' ? new Promise((r) => { slow = r; }) : copy(TICK.portfolio[basis]));
        await press(/^Underlying/); expect(text()).toMatch(/still .*30d/); expect(text()).not.toContain('is currently on the Underlying basis'); await press(/^Options gross/); expect(text()).not.toMatch(/still [A-Z].*30d/); const now = text(); await act(async () => { slow(copy(TICK.portfolio.underlying)); }); await settle(); expect(text()).toBe(now);
    });
    it('a read that failed is not "no trades"; an empty window is', async () => {
        answer = () => { throw fail('database is slow'); }; await show(); expect(text()).toContain('Could not load tick results: database is slow'); expect(text()).not.toContain('No closed tick trades');
        answer = () => ({ summary: { trades: 0 }, coverage: { open: 3 } }); await press('Refresh'); expect(text()).toContain('No closed tick trades in this window'); expect(text()).toContain('3 position(s) are still open'); expect(text()).not.toContain('Could not load');
    });
    it('one strategy opens on its own; the chart takes the ones ticked; every column sorts', async () => {
        await show(); await press(/^OBI Nifty/); expect(text()).toContain('Exit reasons'); expect(text()).toContain('order_book_imbalance'); await press('Close'); expect(text()).not.toContain('This strategy alone');
        await press('Remove CVD Bank from chart'); await press('Remove OBI Nifty from chart'); expect(text()).not.toContain('Compare equity curves'); await press('Add CVD Bank to chart'); expect(text()).toContain('Compare equity curves'); expect(text()).toContain('deleted'); expect(text()).toContain('running');
        const first = () => { const t = screen.getByRole('button', { name: 'Sort by Key' }).closest('table'); return within(t).getAllByRole('row')[1].cells[0].textContent; };
        const best = first(); await press('Sort by Net'); expect(first()).not.toBe(best); for (const c of ['Key', 'Trades', 'Last trade', 'Worst']) { await press(`Sort by ${c}`); await press(`Sort by ${c}`); }
        await press('Hide'); expect(text()).toContain('Hidden.');
        for (const t of screen.getAllByRole('tab')) { fireEvent.click(t); await settle(); } expect(text()).not.toContain('No rows in this window');
    });
});
