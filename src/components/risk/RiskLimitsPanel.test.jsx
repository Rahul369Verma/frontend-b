/** Risk → Limits: what each limit is, whose it is, what the book measures now, and what the server refuses (30-Dec-2026). */
import React from 'react';
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import RiskLimitsPanel from './RiskLimitsPanel.jsx';
import { RISK } from '../../pages/risk.fixture.js';

vi.mock('axios');
let server, sent;
const settle = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
beforeEach(() => {
    sent = []; server = JSON.parse(JSON.stringify(RISK.limits));
    axios.get.mockImplementation(async () => ({ data: { ...server, effective: { ...server.defaults, ...server.stored } } }));
    axios.put.mockImplementation(async (_, body) => {
        sent.push(body); Object.assign(server.stored, body.limits); for (const k of body.reset || []) delete server.stored[k];
        return { data: { appliedToRunningEngine: true, note: 'Applied to the running engine immediately' } };
    });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const show = async () => { render(<MemoryRouter><RiskLimitsPanel /></MemoryRouter>); await settle(); };
const box = (k) => screen.getByLabelText(k);
const row = (k) => box(k).closest('.grid').textContent;
const type = (k, v) => fireEvent.change(box(k), { target: { value: v } });
const apply = async () => { fireEvent.click(screen.getByRole('button', { name: /Apply/ })); await settle(); };

it('shows what the book measures now, in the names the server uses, and warns that nothing is armed', async () => {
    await show();
    expect(row('maxNetDeltaRupeesPer1Pct')).toContain('book now 9,643'); expect(row('maxOpenPositions')).toContain('book now 2'); expect(row('maxSpreadPct')).toContain('no live reading');
    expect(document.body.textContent).toContain('all of them are OFF'); expect(row('maxOpenPositions')).toContain('default');
    expect(box('maxRealizedVolPctPerMin').disabled).toBe(true); expect(row('maxRealizedVolPctPerMin')).toContain('would never refuse an entry here');
    expect(screen.getByRole('button', { name: /Apply/ }).disabled).toBe(true);
});
it('sends only what was changed, a cleared box as off, and shows whose value it is', async () => {
    await show();
    fireEvent.click(screen.getAllByRole('button', { name: '2× book' })[0]); expect(box('maxNetDeltaRupeesPer1Pct').value).toBe('19300');
    type('maxOpenPerSymbol', ''); await apply();
    expect(sent).toEqual([{ limits: { maxNetDeltaRupeesPer1Pct: 19300, maxOpenPerSymbol: null } }]);
    expect(screen.getByRole('status').textContent).toContain('Applied to the running engine'); expect(document.body.textContent).toContain('1/9 greek controls armed');
    expect(row('maxNetDeltaRupeesPer1Pct')).toContain('set by you');
    type('maxNetVega', '500');
    fireEvent.click(screen.getByRole('button', { name: 'Back to the default for maxOpenPerSymbol' })); await settle();
    expect(sent[1]).toEqual({ reset: ['maxOpenPerSymbol'] }); expect(box('maxOpenPerSymbol').value).toBe('15'); expect(box('maxNetVega').value).toBe('500');
});
it('a refusal is shown in the server\'s words and what was typed stays', async () => {
    axios.put.mockRejectedValue(Object.assign(new Error('x'), { response: { data: { error: 'maxOpenPositions: 0 would switch this limit off' } } }));
    await show(); type('maxOpenPositions', '0'); await apply();
    expect(screen.getByRole('alert').textContent).toContain('0 would switch this limit off'); expect(box('maxOpenPositions').value).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'Reload limits' })); await settle();
    expect(box('maxOpenPositions').value).toBe('50'); expect(screen.queryByRole('alert')).toBeNull();
});
it('saved but not in the running engine yet; a book that could not be measured; no answer at all', async () => {
    axios.put.mockResolvedValue({ data: { appliedToRunningEngine: false, note: 'Saved, but it will pick these up on next start.' } });
    server.observedProblem = 'the option book could not be measured';
    await show(); expect(screen.getByRole('alert').textContent).toContain('The book column is incomplete: the option book could not be measured');
    type('maxGrossVega', '900'); await apply(); expect(screen.getByRole('status').textContent).toContain('on next start');
    cleanup(); axios.get.mockRejectedValue(new Error('Network Error')); await show(); expect(document.body.textContent).toContain('Network Error');
});
