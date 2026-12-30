/** "Set this stop on deployments…" for the single-leg book, and its multi-leg twin (30-Dec-2026). */
import React from 'react';
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import ApplySingleStopDialog from './ApplySingleStopDialog.jsx';
import ApplyStopDialog from '../multileg/ApplyStopDialog.jsx';

vi.mock('axios');
vi.mock('../toastStore.js', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
const { toast } = await import('../toastStore.js');
const settle = () => act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); });
const DEPS = [
    { _id: 'a', name: 'Alpha', symbol: 'NSE:NIFTY50-INDEX', tradeMode: 'LIVE', params: { lots: 2, max_single_trade_loss: 1500 } },
    { _id: 'b', name: 'Beta', symbol: 'NSE:NIFTYBANK-INDEX', params: {}, isActive: false },
    { _id: 'c', name: 'Gamma', symbol: 'NSE:FINNIFTY-INDEX', tradeMode: 'PAPER', params: {} },
    { _id: 'l', name: 'Linked', link: { trigger: 'LEG_STOP' } },
];
let posts, bad;
beforeEach(() => {
    posts = []; bad = {};
    axios.get.mockResolvedValue({ data: DEPS });
    axios.post.mockImplementation(async (url, body) => { posts.push([url.split('/deployments/')[1], body]); const id = url.split('/').at(-2); if (bad[id]) throw Object.assign(new Error('x'), { response: { data: { error: bad[id] } } }); return { data: {} }; });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const text = () => document.body.textContent;
const press = async (name) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };

it('divides the level by each deployment\'s lots, says what is LIVE, and shows each result', async () => {
    const onApplied = vi.fn(); bad.b = 'its stop is its own';
    const el = (ids) => <MemoryRouter><ApplySingleStopDialog open level={3000} scopeIds={ids} onClose={() => {}} onApplied={onApplied} /></MemoryRouter>;
    const { rerender } = render(el(['a', 'b'])); await settle();
    expect(text()).toContain('cap now: ₹1,500 per lot → ₹1,500 per lot (₹3,000 ÷ 2 lots)'); expect(text()).toContain('not set (global setting, else ₹2,000 per lot) → ₹3,000 per lot');
    expect(text()).toContain('1 ticked deployment is LIVE'); expect(text()).toContain('1 leg-stop buy is not here'); expect(text()).toContain('stopped');
    fireEvent.click(screen.getByLabelText('Apply to Alpha')); expect(text()).not.toContain('is LIVE');
    rerender(el(['a', 'b'])); await settle();   // the page behind refreshes with a new list of the same ids
    expect(screen.getByLabelText('Apply to Alpha').checked).toBe(false); expect(axios.get).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText('Apply to Alpha'));
    await press(/Show the other 1 deployment/); fireEvent.click(screen.getByLabelText('Apply to Gamma'));
    await press('Set on 3 deployments');
    expect(posts).toEqual([['a/max-single-loss', { max_single_trade_loss: 1500 }], ['b/max-single-loss', { max_single_trade_loss: 3000 }], ['c/max-single-loss', { max_single_trade_loss: 3000 }]]);
    expect(text()).toContain('✗ its stop is its own'); expect(screen.getAllByText('✓ changed')).toHaveLength(2); expect(text()).toContain('cap now: ₹3,000 per lot → ₹3,000 per lot');
    expect(toast.success.mock.calls[0][0]).toContain('Stop capped at ₹3,000 per trade on 2 deployments'); expect(toast.error).toHaveBeenCalledWith('1 could not be changed — see the list');
    expect(onApplied).toHaveBeenCalledTimes(1); expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
});
it('removes the cap; a level under ₹50 cannot be set; a list that cannot be read is said', async () => {
    render(<MemoryRouter><ApplySingleStopDialog open level={40} scopeIds={['a']} onClose={() => {}} /></MemoryRouter>); await settle();
    expect(screen.getByRole('button', { name: 'Set on 1 deployment' }).disabled).toBe(true);
    fireEvent.click(screen.getByTitle(/Remove the per-deployment cap/)); await settle();
    expect(posts).toEqual([['a/max-single-loss', { max_single_trade_loss: null }]]); expect(toast.success.mock.calls[0][0]).toBe('Stop cap removed on 1 deployment'); expect(text()).toContain('cap now: not set');
    cleanup(); axios.get.mockRejectedValue(new Error('Network Error'));
    render(<MemoryRouter><ApplySingleStopDialog open level={400} onClose={() => {}} /></MemoryRouter>); await settle();
    expect(screen.getByRole('alert').textContent).toBe('Could not load deployments: Network Error'); expect(axios.get).toHaveBeenCalledTimes(2);
});
it('multi-leg: a structure already past the level is said before it is closed', async () => {
    axios.get.mockResolvedValue({ data: { deployments: [
        { _id: 'm', name: 'Condor', symbol: 'NIFTY', trade_mode: 'LIVE', status: 'PAUSED', params: { max_loss_rupees: 9000 }, position: { state: 'OPEN', lastMtmNetRupees: -4200 } },
        { _id: 'n', name: 'Fly', symbol: 'NIFTY', params: {} }] } });
    const el = () => <MemoryRouter><ApplyStopDialog open level={4000} scopeIds={['m']} onClose={() => {}} /></MemoryRouter>;
    const { rerender } = render(el()); await settle();
    expect(text()).toContain('Already past −₹4,000'); expect(text()).toContain('rupee stop now: ₹9,000'); expect(text()).toContain('paused');
    await press(/Show the other 1/); fireEvent.click(screen.getByLabelText('Apply to Fly')); rerender(el()); await settle(); expect(screen.getByLabelText('Apply to Fly').checked).toBe(true);
    bad.n = 'refused'; await press(/Set ₹4,000 on 2 deployments/);
    expect(posts).toEqual([['m/max-loss', { max_loss_rupees: 4000 }], ['n/max-loss', { max_loss_rupees: 4000 }]]); expect(text()).toContain('✗ refused'); expect(text()).toContain('rupee stop now: ₹4,000');
    await press('Turn off on 2'); expect(text()).toContain('rupee stop now: off');
    cleanup(); axios.get.mockRejectedValue(new Error('down')); render(el()); await settle(); expect(screen.getByRole('alert').textContent).toContain('down');
});
