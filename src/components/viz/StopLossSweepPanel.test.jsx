/** The per-lot stop sweep: hindsight and the checked choice apart, and never the answer of another run. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act, cleanup } from '@testing-library/react';
import axios from 'axios';
import StopLossSweepPanel, { SweepResult, NO_CAP_FORM_VALUE } from './StopLossSweepPanel.jsx';
import { SWEEP, SWEEP_AT_BEST } from './stopSweep.fixture.js';

vi.mock('axios');
const copy = (x) => JSON.parse(JSON.stringify(x));
const text = () => document.body.textContent;
const start = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: /Find the stop-loss/ })); });
beforeEach(() => { axios.post.mockResolvedValue({ data: { stopSweep: copy(SWEEP) } }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('SweepResult', () => {
    it('names the best level, its price, and the level that held up on trades it never saw', () => {
        const use = vi.fn();
        render(<SweepResult s={SWEEP} onApply={use} />);
        expect(text()).toContain('Lowest loss (best net) over the whole period: ₹500 / lot'); expect(text()).toContain('+₹10,250');
        const h = screen.getByTestId('stop-sweep-holdout');
        expect(h.textContent).toContain('held up'); expect(h.textContent).toContain('first 14 trades'); expect(h.textContent).toContain('+₹1,400'); expect(h.textContent).toContain('-₹1,600');
        fireEvent.click(within(h).getByRole('button')); expect(use).toHaveBeenLastCalledWith(500);
        const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
        expect(rows).toHaveLength(SWEEP.rows.length);
        expect(rows[0].textContent).toContain('★ ✓'); expect(rows.find((r) => r.textContent.includes('current')).textContent).toContain('₹2,000 / lot');
        expect(rows.at(-1).textContent).toContain('no cap (strategy stop)'); expect(text()).toContain(SWEEP.notes[0]);
    });
    it('the level in use may already be the best one: nothing to press', () => {
        render(<SweepResult s={SWEEP_AT_BEST} onApply={vi.fn()} />);
        expect(text()).toContain('already loses least over this period'); expect(screen.queryByRole('button', { name: /^Use/ })).toBeNull();
    });
    it('no cap goes into the form as a level no lot reaches; a level that failed later has no button', () => {
        const use = vi.fn(); const s = copy(SWEEP);
        s.lowestLoss = { ...s.lowestLoss, level: 1e9, noCap: true }; s.holdout = { ...s.holdout, held: false, test: -900, testVsCurrent: -100 };
        render(<SweepResult s={s} onApply={use} />);
        expect(screen.getByTestId('stop-sweep-holdout').textContent).toContain('did not hold up'); expect(within(screen.getByTestId('stop-sweep-holdout')).queryByRole('button')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Use no cap' })); expect(use).toHaveBeenCalledWith(NO_CAP_FORM_VALUE);
    });
    it('too few trades to split: no check shown, no split columns', () => {
        const s = copy(SWEEP); s.holdout = null; s.split = null;
        render(<SweepResult s={s} />);
        expect(screen.queryByTestId('stop-sweep-holdout')).toBeNull(); expect(text()).not.toContain('First 14');
    });
});

describe('StopLossSweepPanel', () => {
    it('re-runs exactly the backtest on screen', async () => {
        render(<StopLossSweepPanel runParams={{ symbol: 'A', lots: 2 }} />); await start();
        expect(axios.post.mock.calls[0][1]).toEqual({ symbol: 'A', lots: 2, stop_sweep: true, stop_sweep_only: true });
        expect(screen.getByTestId('stop-sweep-result')).toBeTruthy();
    });
    it('a refusal, an error and an empty answer are all said, and retry works', async () => {
        axios.post.mockResolvedValueOnce({ data: { error: 'no candles' } });
        render(<StopLossSweepPanel runParams={{ symbol: 'A' }} />); await start();
        expect(text()).toContain('Sweep failed: no candles');
        const e = new Error('x'); e.response = { data: { error: 'server busy' } }; axios.post.mockRejectedValueOnce(e);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'retry' })); }); expect(text()).toContain('Sweep failed: server busy');
        axios.post.mockResolvedValueOnce({ data: {} });
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'retry' })); }); expect(text()).toContain('No sweep: the server returned no sweep');
    });
    it('the late answer of an older run never replaces the newer one', async () => {
        let slow; axios.post.mockImplementationOnce(() => new Promise((ok) => { slow = ok; }));
        const { rerender } = render(<StopLossSweepPanel runParams={{ symbol: 'A' }} />); await start();
        rerender(<StopLossSweepPanel runParams={{ symbol: 'B' }} />); await start();
        expect(text()).toContain('₹10,250');
        await act(async () => { slow({ data: { stopSweep: { ok: false, reason: 'answer of A' } } }); });
        expect(text()).not.toContain('answer of A'); expect(text()).toContain('₹10,250');
    });
    it('a run whose request is not known asks for a new run', () => {
        render(<StopLossSweepPanel runParams={null} />); expect(text()).toContain('Run the backtest again to sweep its stop-loss');
    });
});
