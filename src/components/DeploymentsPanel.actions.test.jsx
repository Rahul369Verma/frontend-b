/**
 * What the Deployments panel sends (30-Dec-2026): each button asks first where money is involved, sends one exact request,
 * and a refusal is shown in the server's words. A form filled from a saved config shows what it will really deploy.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const net = vi.hoisted(() => ({ deployments: [], saved: [], sent: [], fail: null }));
vi.mock('axios', () => {
    const get = vi.fn((url) => {
        const u = String(url);
        if (/\/deployments$/.test(u)) return Promise.resolve({ data: net.deployments });
        if (/\/pnl-summary$/.test(u)) return Promise.resolve({ data: { summary: { p1: { d7: { pnl: 1500, trades: 3, wins: 2 }, d30: { pnl: -200, trades: 9, wins: 4 } } } } });
        if (/\/strategies\/registry$/.test(u)) return Promise.resolve({ data: { strategies: [{ id: 'orb_breakout', name: 'ORB' }, { id: 'supertrend_adx', name: 'Supertrend' }] } });
        if (/\/strategies\/saved$/.test(u)) return Promise.resolve({ data: net.saved });
        return Promise.resolve({ data: [] });
    });
    const send = (method) => vi.fn((url, body) => {
        net.sent.push([method, String(url).replace(/^.*\/api/, ''), body]);
        return net.fail ? Promise.reject(Object.assign(new Error('Request failed'), { response: { data: { error: net.fail } } })) : Promise.resolve({ data: {} });
    });
    const api = { get, post: send('POST'), put: send('PUT'), delete: send('DELETE'), patch: send('PATCH'), defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } } };
    api.create = () => api;
    return { default: api, ...api };
});
const said = vi.hoisted(() => []);
vi.mock('./toastStore.js', async (orig) => { const real = await orig(); return { ...real, toast: { ...real.toast, error: (m) => said.push(m), success: (m) => said.push(m) } }; });

import { ConfirmContext } from './confirmContext.js';
import DeploymentsPanel from './DeploymentsPanel.jsx';

const dep = (over) => ({ _id: 'p1', name: 'orb nifty', symbol: 'NSE:NIFTY50-INDEX', strategyName: 'orb_breakout', tradeMode: 'PAPER', isActive: true, createdAt: '2026-12-01T05:00:00Z', params: { resolution: '5', lots: 1, lot_size: 65, max_daily_loss: 5000 }, ...over });
let ask;
async function show(props = {}, answer = true) {
    ask = vi.fn(() => Promise.resolve(answer));
    render(<MemoryRouter><ConfirmContext.Provider value={ask}><DeploymentsPanel onTest={props.onTest || (() => {})} onSim={() => {}} onManualTrade={() => {}} globalConfig={{ max_daily_loss: 9000 }} {...props} /></ConfirmContext.Provider></MemoryRouter>);
    await screen.findAllByText('orb nifty');
}
const click = async (el) => { await act(async () => { fireEvent.click(el); }); };
const words = (i = 0) => { const m = ask.mock.calls[i][0]; return typeof m === 'string' ? m : `${m.title} ${m.body}`; };

beforeEach(() => {
    window.localStorage.clear(); said.length = 0;
    Object.assign(net, { deployments: [dep(), dep({ _id: 'l1', name: 'st bank', symbol: 'NSE:NIFTYBANK-INDEX', strategyName: 'supertrend_adx', tradeMode: 'LIVE', params: { resolution: '15', lots: 2, lot_size: 30, enable_ai_confirmation: true } }), dep({ _id: 'x1', name: 'old one', symbol: 'BSE:SENSEX-INDEX', isActive: false })], saved: [], sent: [], fail: null });
});

describe('the list', () => {
    it('filters by state and by words, and "reset" brings all back', async () => {
        await show();
        await click(screen.getByRole('button', { name: /^Live/ }));
        expect(screen.queryAllByText('orb nifty')).toHaveLength(0);
        expect(screen.getAllByText('st bank').length).toBeGreaterThan(0);
        fireEvent.change(screen.getByPlaceholderText('Search symbol, strategy or name…'), { target: { value: 'sensex' } });
        await click(await screen.findByRole('button', { name: 'Reset filters' }));
        expect(screen.getAllByText('old one').length).toBeGreaterThan(0);
        expect(screen.getAllByText('orb nifty').length).toBeGreaterThan(0);
    });

    it('shows the daily loss limit the engine uses, and says when the stored one differs', async () => {
        await show();
        await click(screen.getAllByRole('button', { name: /Show all params/ })[1]);
        expect(document.body.textContent).toMatch(/₹9,000/);
        expect(document.body.textContent).toMatch(/global ↑ from ₹5000/);
    });
});

describe('what is sent', () => {
    const more = async () => { await click(screen.getAllByTitle('More lots')[0]); await click(screen.getByRole('button', { name: /^(Apply|Set|✓|Save)/ })); };

    it('more lots: on a LIVE deployment the question says what changes, on a refusal the server\'s words are shown', async () => {
        net.deployments = [dep({ tradeMode: 'LIVE' })];
        await show();
        net.fail = 'Not enough margin for 2 lots';
        await more();
        expect(words(0)).toMatch(/Change LIVE position size .*Size 1 → 2 lot\(s\) \(2 × 65 = 130 units\).*2\.00× what it does now/s);
        await waitFor(() => expect(said).toEqual(['Lots failed: Not enough margin for 2 lots']));
        expect(net.sent).toEqual([['POST', '/deployments/p1/lots', { lots: 2 }]]);
    });

    it('a "no" sends nothing', async () => {
        await show({}, false);
        await click(screen.getAllByTitle('Delete this deployment')[0]);
        await more();
        await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
        expect(net.sent).toEqual([]);
        expect(words(0)).toMatch(/Delete deployment ".*"\?\nEngine refuses if a position is still open/);
    });

    it('delete names the deployment and deletes that one', async () => {
        net.deployments = [dep()];
        await show();
        await click(screen.getByTitle('Delete this deployment'));
        await waitFor(() => expect(net.sent).toEqual([['DELETE', '/deployments/p1', undefined]]));
    });

    it('"Test" takes the strategy and its settings to the backtester', async () => {
        net.deployments = [dep()];
        const onTest = vi.fn();
        await show({ onTest });
        await click(screen.getByRole('button', { name: 'Test' }));
        expect(onTest).toHaveBeenCalledWith('NSE:NIFTY50-INDEX', expect.objectContaining({ strategyName: 'orb_breakout', lots: 1, max_daily_loss: 5000 }));
    });

    it('edit: broken JSON is not sent, good JSON is, a refusal stays on the form', async () => {
        net.deployments = [dep()];
        await show();
        await click(screen.getByRole('button', { name: 'Edit' }));
        const box = screen.getByLabelText('Params JSON');
        fireEvent.change(box, { target: { value: '{lots: 1' } });
        await click(screen.getByRole('button', { name: 'Save' }));
        expect(document.body.textContent).toMatch(/Invalid JSON/);
        expect(net.sent).toEqual([]);
        fireEvent.change(box, { target: { value: '{"lots": 3}' } });
        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'orb nifty 3' } });
        net.fail = 'A position is open';
        await click(screen.getByRole('button', { name: 'Save' }));
        await screen.findByText('A position is open');
        net.fail = null;
        await click(screen.getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(net.sent).toHaveLength(2));
        expect(net.sent[1]).toEqual(['PUT', '/deployments/p1', { name: 'orb nifty 3', params: { lots: 3 } }]);
    });
});

describe('a new deployment', () => {
    const open = async () => { await show(); await click(screen.getByRole('button', { name: /Add Deployment/ })); return screen.getByRole('presentation'); };

    it('is PAPER, off unless asked, with the time frame in its settings', async () => {
        const form = within(await open());
        fireEvent.change(form.getByLabelText('Strategy'), { target: { value: 'supertrend_adx' } });
        fireEvent.change(form.getByLabelText('Resolution (minutes)'), { target: { value: '15' } });
        await click(form.getByLabelText('Activate immediately'));
        fireEvent.change(form.getByLabelText(/Extra params/), { target: { value: '{"lots": 2}' } });
        await click(form.getByRole('button', { name: 'Create' }));
        await waitFor(() => expect(net.sent).toHaveLength(1));
        expect(net.sent[0]).toEqual(['POST', '/deployments', { name: 'NSE:NIFTY50-INDEX · supertrend_adx · 15m', symbol: 'NSE:NIFTY50-INDEX', strategyName: 'supertrend_adx', params: { lots: 2, resolution: '15' }, tradeMode: 'PAPER', isActive: true }]);
        await waitFor(() => expect(screen.queryByText(/^New Deployment/)).toBe(null));
    });

    it('from a saved config whose symbol and strategy are not in the lists: the form shows them, not the first of each list', async () => {
        net.saved = [{ _id: 's1', name: 'gold try', strategyId: 'my_old_one', symbol: 'MCX:GOLDM', params: { resolution: 10, ema: 5 } }];
        const form = within(await open());
        fireEvent.change(form.getByLabelText(/Start from Saved Config/), { target: { value: 's1' } });
        expect(form.getByLabelText('Symbol').value).toBe('MCX:GOLDM');
        expect(form.getByLabelText('Strategy').selectedOptions[0].textContent).toBe('my_old_one (not in this version)');
        expect(form.getByLabelText('Resolution (minutes)').value).toBe('10');
        net.fail = 'Unknown strategy: my_old_one';
        await click(form.getByRole('button', { name: 'Create' }));
        await form.findByText('Unknown strategy: my_old_one');
        expect(net.sent[0][2]).toMatchObject({ name: 'gold try', symbol: 'MCX:GOLDM', strategyName: 'my_old_one', params: { ema: 5, resolution: '10' } });
        fireEvent.change(form.getByLabelText(/Extra params/), { target: { value: '{' } });
        await click(form.getByRole('button', { name: 'Create' }));
        await form.findByText(/Invalid params JSON/);
        expect(net.sent).toHaveLength(1);
    });
});
