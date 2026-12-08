/**
 * The Fyers safety stop on the Deploy page (4-Dec-2026, user: "can we remove and apply from the
 * frontend?"): a LIVE card shows it as a 🛡 chip that opens its switch; the strategy editor shows it as
 * a switch and a multiple instead of two raw text boxes; saving a LIVE edit sends the name the confirm
 * dialog made you type (the server checks it for turning the stop off).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const TEMPLATE = {
    key: 'short_straddle', name: 'Short Straddle', outlook: 'neutral', style: 'credit', intraday: true,
    legs: [{ type: 'CE', action: 'SELL', offset: 0, ratio: 1, expiry: 'NEAR' }, { type: 'PE', action: 'SELL', offset: 0, ratio: 1, expiry: 'NEAR' }],
    defaults: { entry_time: '09:20', square_off: '15:10', tp_pct_credit: 35, sl_x_credit: 1.5, leg_sl_x: 1.4 },
};
// the LIVE straddle as prod held it on 4-Dec-2026: 2 lots, safety stop switched off at 2×
const LIVE = {
    _id: 'live1', name: 'nifty-atm-straddle (LIVE)', template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX', entry_mode: 'time',
    trade_mode: 'LIVE', status: 'ACTIVE', lots: 2,
    params: { entry_time: '09:20', square_off: '15:10', tp_pct_credit: 20, sl_x_credit: 1.5, leg_sl_x: 1.5, disaster_leg_mult: 2, disaster_stop: false, skip_gap_pct: 1 },
    position: { state: 'IDLE', legs: [], closedLegs: [] }, daily: {}, totals: {},
    safetyStop: { applies: true, enabled: false, mult: 2, multSet: true, legStopX: 1.5 },
};
const PLAN = { ok: true, dryRun: true, open: false, changes: [{ key: 'disaster_stop', before: false, after: null, appliesTo: 'the next entry' }] };

vi.mock('axios', () => {
    const answer = (url) => {
        if (/\/multileg\/templates$/.test(url)) return [TEMPLATE];
        if (/\/multileg\/deployments$/.test(url)) return { deployments: [LIVE], events: [] };
        if (/\/multileg\/deployments\/live1$/.test(url)) return { deployment: LIVE, source: 'engine' };
        if (/\/multileg\/live-capital$/.test(url)) return { deployments: [{ id: 'live1', stopHold: 0, stopHoldSource: 'none', stopHoldIfOn: 94004 }] };
        return [];
    };
    const get = vi.fn((url) => Promise.resolve({ data: answer(url) }));
    const patch = vi.fn((url, body) => Promise.resolve({ data: body.dryRun ? PLAN : { ok: true, changes: PLAN.changes } }));
    const post = vi.fn((url, body) => Promise.resolve({ data: /safety-stop$/.test(url) ? { ok: true, dryRun: !!body.dryRun, changes: [], notes: [] } : [] }));
    const empty = () => Promise.resolve({ data: [] });
    const api = {
        get, patch, post, put: vi.fn(empty), delete: vi.fn(empty),
        defaults: { headers: { common: {} }, withCredentials: true },
        interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } },
    };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});
vi.mock('socket.io-client', () => ({
    io: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false }),
    default: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false }),
}));

import axios from 'axios';
import MultiLeg from './MultiLeg.jsx';

describe('the Fyers safety stop on the Deploy page', () => {
    beforeEach(() => { axios.patch.mockClear(); axios.post.mockClear(); });

    it('a LIVE card shows it as a chip that opens its switch', async () => {
        render(<MemoryRouter initialEntries={['/multi-leg?tab=deploy']}><MultiLeg /></MemoryRouter>);
        const chip = await screen.findByRole('button', { name: 'Fyers safety stop of nifty-atm-straddle (LIVE): off — change' }, { timeout: 5000 });
        expect(chip.textContent).toBe('🛡 Fyers stop off');
        fireEvent.click(chip);
        const dialog = await screen.findByTestId('safety-stop-dialog');
        expect(within(dialog).getByTestId('safety-now').textContent).toMatch(/Now — Off/);
        expect((await within(dialog).findByTestId('safety-hold')).textContent).toMatch(/would hold about ₹94,004/);
    });

    it('the editor shows a switch, not raw boxes; a LIVE save sends the typed name', async () => {
        render(<MemoryRouter initialEntries={['/multi-leg?tab=deploy']}><MultiLeg /></MemoryRouter>);
        fireEvent.click(await screen.findByRole('button', { name: 'Edit nifty-atm-straddle (LIVE)' }, { timeout: 5000 }));
        const banner = await screen.findByTestId('editing-deployment');
        const sw = await screen.findByLabelText('Fyers safety stop');
        expect(sw.value).toBe('off');
        expect(screen.getByLabelText('Safety stop multiple').disabled).toBe(true);
        expect(screen.queryByText('disaster_stop', { selector: 'label' })).toBeNull();
        fireEvent.change(sw, { target: { value: 'on' } });
        expect(screen.getByLabelText('Safety stop multiple').value).toBe('2');
        await waitFor(() => {
            const dry = axios.patch.mock.calls.filter(([, b]) => b.dryRun).at(-1);
            expect(dry && !('disaster_stop' in dry[1].params)).toBe(true);
        });
        fireEvent.click(within(banner).getByRole('button', { name: 'Save to deployment' }));
        const box = await screen.findByLabelText(/Type nifty-atm-straddle \(LIVE\) to confirm/);
        fireEvent.change(box, { target: { value: 'nifty-atm-straddle (LIVE)' } });
        fireEvent.click(screen.getAllByRole('button', { name: 'Save to deployment' }).find((b) => !banner.contains(b)));
        await waitFor(() => expect(axios.patch.mock.calls.filter(([, b]) => !b.dryRun)).toHaveLength(1));
        const saved = axios.patch.mock.calls.find(([, b]) => !b.dryRun)[1];
        expect(saved.confirm).toBe('nifty-atm-straddle (LIVE)');
        expect(saved.params).toMatchObject({ disaster_leg_mult: 2, leg_sl_x: 1.5 });
        expect('disaster_stop' in saved.params).toBe(false);
    });
});
