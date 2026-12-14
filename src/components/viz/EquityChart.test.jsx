/**
 * The running-total chart (user, 13-Dec-2026: "can we have this chart type as default in the
 * multileg results also and can change the chart type … default should be with dots and give
 * multiple chart types everywhere"):
 *   • the arithmetic: a running total from own results, own results from a running total, a
 *     balance series with no "own result" for its first point, the drawdown from the peak;
 *   • the chart opens on Dots, says what the dots are, offers the other types and remembers the
 *     pick per place; a stale remembered type falls back to Dots;
 *   • Results draws per trade by default from the API's compact curve, and per day on request.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import EquityChart from './EquityChart.jsx';
import { equityRows, dotTone, dotCounts, EQUITY_TYPE_IDS } from './equitySeries.js';
import ResultsAnalytics from '../multileg/ResultsAnalytics.jsx';

vi.mock('axios');

describe('equityRows', () => {
    it('derives the running total from own results, and own results from a running total', () => {
        const fromNet = equityRows([{ net: 100 }, { net: -250 }, { net: 400 }]);
        expect(fromNet.map((r) => [r.i, r.cum, r.net, r.up, r.down, r.drawdown])).toEqual([
            [1, 100, 100, 100, null, 0],
            [2, -150, -250, null, -250, -250],
            [3, 250, 400, 400, null, 0],
        ]);
        const fromCum = equityRows([{ equity: 500 }, { equity: 200 }, { equity: 900 }], { cumKey: 'equity' });
        expect(fromCum.map((r) => [r.net, r.cum, r.drawdown])).toEqual([[500, 500, 0], [-300, 200, -300], [700, 900, 0]]);
    });

    it('a losing first trade is already a drawdown (the peak starts at zero), and fields travel along', () => {
        const rows = equityRows([{ net: -80, reason: 'LEG_SL', i: 7 }]);
        expect(rows[0]).toMatchObject({ i: 7, cum: -80, drawdown: -80, reason: 'LEG_SL' });
    });

    it('a balance series: the first point has no own result and the drawdown is from the starting money', () => {
        const rows = equityRows([{ equity: 100000 }, { equity: 99000 }, { equity: 101500 }], { cumKey: 'equity', base: 100000 });
        expect(rows.map((r) => [r.net, r.drawdown])).toEqual([[null, 0], [-1000, -1000], [2500, 0]]);
        expect(dotTone(rows[0])).toBe('none');
    });

    it('tones and counts: open beats the sign', () => {
        const rows = equityRows([{ net: 10 }, { net: -5 }, { net: 0 }, { net: -20, open: true }]);
        expect(rows.map(dotTone)).toEqual(['win', 'loss', 'win', 'open']);
        expect(dotCounts(rows)).toEqual({ win: 2, loss: 1, open: 1, none: 0 });
    });
});

describe('EquityChart', () => {
    beforeEach(() => { localStorage.clear(); });
    const ROWS = [{ net: 1000 }, { net: -400 }, { net: 300 }, { net: -50, open: true }];

    it('opens on Dots, says what the dots are, and remembers another type per place', () => {
        const { unmount } = render(<EquityChart rows={ROWS} unit="structure" storageKey="card" />);
        const chart = screen.getByTestId('equity-chart');
        expect(chart).toHaveAttribute('data-type', 'dots');
        const picker = within(screen.getByTestId('equity-type'));
        expect(EQUITY_TYPE_IDS.every((v) => picker.getByRole('button', { name: new RegExp(`^${v}$`, 'i') }))).toBe(true);
        expect(picker.getByRole('button', { name: 'Dots' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByTestId('equity-caption').textContent).toMatch(/Each dot is one booked structure: ● 2 won · ● 1 lost · ● open now/);

        fireEvent.click(picker.getByRole('button', { name: 'Drawdown' }));
        expect(chart).toHaveAttribute('data-type', 'drawdown');
        expect(screen.getByTestId('equity-caption').textContent).toMatch(/below its highest point/);
        unmount();

        // the same place opens on the remembered type; another place still opens on Dots
        render(<EquityChart rows={ROWS} storageKey="card" />);
        expect(screen.getByTestId('equity-chart')).toHaveAttribute('data-type', 'drawdown');
        render(<EquityChart rows={ROWS} storageKey="elsewhere" />);
        expect(screen.getAllByTestId('equity-chart')[1]).toHaveAttribute('data-type', 'dots');
    });

    it('a remembered type that no longer exists falls back; a narrowed set and its own default are honoured', () => {
        localStorage.setItem('chart:equity:card', JSON.stringify('candles'));
        render(<EquityChart rows={ROWS} storageKey="card" />);
        expect(screen.getByTestId('equity-chart')).toHaveAttribute('data-type', 'dots');
        render(<EquityChart rows={ROWS} storageKey="bars-only" types={['line', 'bars']} defaultType="bars" />);
        const second = screen.getAllByTestId('equity-chart')[1];
        expect(second).toHaveAttribute('data-type', 'bars');
        expect(within(second).queryByRole('button', { name: 'Dots' })).toBeNull();
        expect(within(second).getByTestId('equity-caption').textContent).toMatch(/Bars: each trade's own result\. Line: the running total, on the same ₹ scale/);
    });

    it('draws nothing for no rows', () => {
        const { container } = render(<EquityChart rows={[]} storageKey="x" />);
        expect(container.innerHTML).toBe('');
    });
});

describe('the Results equity curve', () => {
    beforeEach(() => {
        localStorage.clear();
        vi.clearAllMocks();
        const at = (h) => Date.UTC(2026, 9, 7, h);
        axios.get.mockResolvedValue({
            data: {
                summary: { trades: 3, netPnl: 900, perTrade: 300, winRate: 67, tradingDays: 2 },
                daily: [{ date: '2026-10-06', net: 1000, trades: 1, winRate: 100, equity: 1000, drawdown: 0 },
                    { date: '2026-10-07', net: -100, trades: 2, winRate: 50, equity: 900, drawdown: -100 }],
                curve: { names: ['alpha', 'beta'], rows: [[at(4), 1000, 0, 'SQUARE_OFF'], [at(5), -400, 1, 'LEG_SL'], [at(9), 300, 0, 'TARGET']] },
                breakdowns: [],
            },
        });
    });

    it('draws a dot per booked structure by default, and per exit day on request', async () => {
        render(<MemoryRouter><ResultsAnalytics templates={[]} /></MemoryRouter>);
        const chart = await screen.findByTestId('equity-chart');
        expect(chart).toHaveAttribute('data-type', 'dots');
        expect(screen.getByText(/after each booked structure, in exit order/)).toBeTruthy();
        expect(within(chart).getByTestId('equity-caption').textContent).toMatch(/Each dot is one booked structure: ● 2 won · ● 1 lost/);

        fireEvent.click(within(chart).getByRole('button', { name: 'Per day' }));
        expect(screen.getByText(/at the end of each exit day/)).toBeTruthy();
        expect(within(screen.getByTestId('equity-chart')).getByTestId('equity-caption').textContent).toMatch(/Each dot is one day: ● 1 won · ● 1 lost/);
    });
});
