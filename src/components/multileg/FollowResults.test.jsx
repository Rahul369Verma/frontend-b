/**
 * The leg-stop follow reported like a single-leg backtest (23-Dec-2026): how much the paper buys made, where the
 * money was steady (the server's list), and per trigger every way of selling with trades, win rate, P&L, average
 * win and loss, profit factor, drawdown, Sharpe, consistency, best and worst trade and day, charges, both halves,
 * the no-trigger control (past data) and the verdict. Nothing left out without a count.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const res = (o = {}) => ({
    totalTrades: 40, winningTrades: 18, losingTrades: 22, winRate: 45, totalPnL: 33160, avgPnL: 829, finalBalance: 133160, maxDrawdown: 6.5, sharpeRatio: 2.31,
    grossProfit: 60000, grossLoss: 26840, profitFactor: 2.24, totalCharges: 4400, totalSlippage: 0,
    consistency: { score: 64, bucket: 'week', profitable: 8, losing: 3, idle: 1, r2: 0.82 },
    chargesKnown: 40, avgWin: 3333.33, avgLoss: -1220, bestTrade: 9800, worstTrade: -2900, bestDay: { day: '2026-11-12', pnl: 12000 }, worstDay: { day: '2026-10-07', pnl: -4100 },
    activeDays: 22, maxDrawdownRupees: 7400, capital: 100000, ...o,
});
const stat = (n, avg, win) => ({ n, avg, win, total: n * avg });
const verdict = (key, text = key) => ({ key, text });
const row = (key, label, roles, o = {}) => ({ key, label, roles, all: stat(40, 829, 0.45), A: stat(20, 500, 0.4), B: stat(20, 1158, 0.5), control: null, verdict: verdict('mixed', 'made money; not yet checked'), missing: 0, results: res(), ...o });

const STEADY = { trigger: 'x1.4', key: 'tp—|sl20|eod', label: 'no target · −20% stop · to 15:10', roles: ['best1'], all: stat(400, 930, 0.4), A: stat(190, 481, 0.4), B: stat(210, 1260, 0.41), control: -237,
    verdict: verdict('worth-testing', 'made money in both halves and beat buying with no trigger: worth testing more (still PAPER)'), consistency: 71, results: res({ totalTrades: 400, totalPnL: 372000, consistency: { score: 71, bucket: 'week', profitable: 9, losing: 2, idle: 0, r2: 0.9 } }) };

const DATA = {
    since: '2026-11-23', days: 30, deploymentId: null, minN: 10,
    settings: { booked: { 'x1.2': 'tp15|sl—|eod', 'x1.3': 'tp15|sl—|eod', 'x1.4': 'tp—|sl20|eod', stop: 'tp15|sl—|eod' }, capital: 100000 },
    set: { booked: ['x1.4'], capital: false },
    live: {
        tables: {
            stop: { buys: 13, unpriced: { 'reached it 21 min after the first buy, on a follow saved before 23-Dec-2026 (rule v2)': 1 }, rows: [
                row('asBooked', 'as booked: each buy at the exit set when it was bought', ['asBooked'], { results: res({ totalTrades: 12, totalPnL: 2784, avgPnL: 232, winRate: 69 }), all: stat(12, 232, 0.69) }),
                row('tp15|sl—|eod', '+15% target · no stop · to 15:10', ['setting', 'tp15'], { results: res({ totalTrades: 12, profitFactor: null, grossProfit: 4000, grossLoss: 0 }) }),
                row('tp—|sl—|60m', 'no target · no stop · max 60 min', ['best1', 'm60'], { missing: 1 }),
            ] },
        },
        steady: [],
        made: { results: res({ totalTrades: 20, totalPnL: 5200, winRate: 60 }), unpriced: 0 },
        buys: 40, closedDays: 6,
    },
    study: {
        ranAt: '2026-12-16T12:00:00Z', from: '2026-09-15', to: '2026-12-17', days: 57, sampleDays: 60,
        halves: { A: '2026-09-15 → before 2026-11-04', B: '2026-11-04 → 2026-12-17' },
        ranWith: { booked: { 'x1.2': 'tp15|sl—|eod', 'x1.3': 'tp15|sl—|eod', 'x1.4': 'tp15|sl—|eod', stop: 'tp15|sl—|eod' }, capital: 100000 },
        tables: {
            'x1.4': { buys: 400, unpriced: {}, rows: [
                row('tp15|sl—|eod', '+15% target · no stop · to 15:10', ['booked', 'tp15'], { control: -120, results: res({ totalTrades: 400, totalPnL: 9600 }) }),
                row('tp—|sl20|eod', 'no target · −20% stop · to 15:10', ['best1'], { control: -237, verdict: STEADY.verdict, results: STEADY.results }),
            ] },
        },
        hasTables: true,
        steady: [STEADY],
    },
};

vi.mock('axios', () => {
    const get = vi.fn(() => Promise.resolve({ data: DATA }));
    const api = { get, put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } } };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});

import axios from 'axios';
import FollowResults, { FollowResultsView } from './FollowResults.jsx';

const headers = () => screen.getAllByRole('columnheader').map((h) => h.textContent);

describe('FollowResultsView', () => {
    beforeEach(() => window.localStorage.clear());

    it('says how much the paper buys made: each trigger as booked, and every buy together', () => {
        render(<FollowResultsView data={DATA} />);
        const made = screen.getByTestId('follow-made');
        expect(made.textContent).toMatch(/Its stop-loss fired/);
        expect(made.textContent).toMatch(/\+₹2,784/);
        expect(made.textContent).toMatch(/All triggers together \(every paper buy\)/);
        expect(made.textContent).toMatch(/\+₹5,200/);
        expect(made.textContent).toMatch(/60%/);
    });

    it('lists where the money was steady (the server\'s list), and says why when nothing qualifies', () => {
        render(<FollowResultsView data={DATA} />);
        const st = screen.getByTestId('follow-steady-study').textContent;
        expect(st).toMatch(/Sold option up 40% \(1\.4×\) → no target · −20% stop · to 15:10: \+₹3,72,000 over 400 buys/);
        expect(st).toMatch(/1st half \+₹481 · 2nd half \+₹1,260 · consistency 71 · profit factor 2\.24 · max drawdown ₹7,400 · no-trigger buy -₹237/);
        expect(st).toMatch(/Worth testing more/);
        expect(screen.getByTestId('follow-steady-live').textContent).toMatch(/None yet: no way of selling made money in both halves with at least 10 buys\. 6 days is a small sample/);
    });

    it('reports every way of selling like a single-leg backtest, past data with the no-trigger buy', () => {
        render(<FollowResultsView data={DATA} />);
        const t = screen.getByTestId('follow-results-study-x1.4');
        for (const h of ['Way of selling', 'Trades', 'Win rate', 'Total P&L', 'Avg / trade', 'Avg win', 'Avg loss', 'Profit factor', 'Max drawdown', 'Sharpe', 'Consistency', 'Best / worst trade', 'Best / worst day', 'Charges', '1st / 2nd half', 'No-trigger buy', 'Verdict']) {
            expect(headers()).toContain(h);
        }
        const best = within(t).getByText('no target · −20% stop · to 15:10').closest('tr');
        expect(best.textContent).toMatch(/best/);
        expect(best.textContent).toMatch(/400/);
        expect(best.textContent).toMatch(/45%/);
        expect(best.textContent).toMatch(/\+₹3,72,000/);
        expect(best.textContent).toMatch(/2\.24/);
        expect(best.textContent).toMatch(/₹7,400 · 6\.5%/);
        expect(best.textContent).toMatch(/2\.31/);
        expect(best.textContent).toMatch(/71/);
        expect(best.textContent).toMatch(/\+₹9,800.*-₹2,900/);
        expect(best.textContent).toMatch(/\+₹12,000.*-₹4,100/);
        expect(best.textContent).toMatch(/-₹237/);
        expect(best.textContent).toMatch(/Worth testing more/);
        const booked = within(t).getByText('+15% target · no stop · to 15:10').closest('tr');
        expect(booked.textContent).toMatch(/booked in the study/);
        // the study booked 1.4× at +15%; the setting now is −20% stop: said, with what to do
        expect(screen.getByTestId('follow-results-stale').textContent).toMatch(/The study booked 1\.4× at "\+15% target · no stop · to 15:10"; your setting differs now/);
    });

    it('new paper buys: what was made "as booked", your setting, an exit some buys cannot price, ∞ when nothing lost — and no control column', () => {
        render(<FollowResultsView data={DATA} />);
        fireEvent.click(screen.getByRole('button', { name: 'New paper buys' }));
        const t = screen.getByTestId('follow-results-live-stop');
        expect(within(t).getByText('as booked: each buy at the exit set when it was bought').closest('tr').textContent).toMatch(/as booked.*12.*69%.*\+₹2,784/);
        const setting = within(t).getByText('+15% target · no stop · to 15:10').closest('tr');
        expect(setting.textContent).toMatch(/your setting/);
        expect(setting.textContent).toMatch(/∞/);
        expect(within(t).getByText('no target · no stop · max 60 min').closest('tr').textContent).toMatch(/1 not priced/);
        expect(t.textContent).toMatch(/Not priced: 1 reached it 21 min after the first buy/);
        expect(headers()).not.toContain('No-trigger buy');
    });

    it('a way of selling that lost more than the capital shows no Sharpe, with why and where to raise the capital', () => {
        const ruined = res({ totalTrades: 400, totalPnL: -152233, sharpeRatio: 0.74, ruined: true, minBalance: -52233 });
        const data = { ...DATA, study: { ...DATA.study, tables: { 'x1.4': { buys: 400, unpriced: {}, rows: [
            row('tp30|sl20|eod', '+30% target · −20% stop · to 15:10', ['tp30sl20'], { results: ruined }),
            row('tp—|sl20|eod', 'no target · −20% stop · to 15:10', ['best1'], { results: STEADY.results }),
        ] } } } };
        const { unmount } = render(<FollowResultsView data={data} />);
        const t = screen.getByTestId('follow-results-study-x1.4');
        const bad = within(t).getByText('+30% target · −20% stop · to 15:10').closest('tr');
        expect(bad.textContent).not.toMatch(/0\.74/);
        const na = within(bad).getByText('n/a');
        expect(na.getAttribute('title')).toMatch(/Lost more than the ₹1,00,000 capital \(lowest balance -₹52,233\).*Raise Capital under When to sell → Your setting/);
        // a line that stayed above zero keeps its number
        expect(within(t).getByText('no target · −20% stop · to 15:10').closest('tr').textContent).toMatch(/2\.31/);
        unmount();
        // the narrow cards say the same
        render(<FollowResultsView data={data} layout="cards" />);
        expect(within(screen.getByTestId('follow-results-study-x1.4')).getByText('n/a').getAttribute('title')).toMatch(/Lost more than the ₹1,00,000 capital/);
    });

    it('fewer columns when there is less room, cards on a narrow screen', () => {
        const { unmount } = render(<FollowResultsView data={DATA} layout="medium" />);
        expect(headers()).toContain('Consistency');
        expect(headers()).not.toContain('Sharpe');
        unmount();
        render(<FollowResultsView data={DATA} layout="cards" />);
        expect(screen.queryAllByRole('columnheader')).toHaveLength(0);
        expect(screen.getByTestId('follow-results-study-x1.4').textContent).toMatch(/Trades · win rate400 · 45%/);
    });

    it('with no study tables yet it says so and shows the new paper buys', () => {
        render(<FollowResultsView data={{ ...DATA, study: { ...DATA.study, tables: null, steady: [] } }} />);
        expect(screen.getByTestId('follow-results-no-study').textContent).toMatch(/run before these tables existed: run it again/);
        expect(screen.getByTestId('follow-results-live-stop')).toBeTruthy();
        expect(screen.getByTestId('follow-steady-study').textContent).toMatch(/run before these tables existed/);
    });
});

describe('FollowResults (with the server)', () => {
    beforeEach(() => { window.localStorage.clear(); axios.get.mockClear(); });

    it('asks for the whole book, or one strategy at its own buys', async () => {
        const { unmount } = render(<FollowResults />);
        await screen.findByTestId('follow-results-view');
        expect(axios.get.mock.calls[0][0]).toMatch(/\/multileg\/follows\/results$/);
        expect(axios.get.mock.calls[0][1].params).toEqual({ days: 30 });
        unmount();
        render(<FollowResults deploymentId="A1" days={7} />);
        await waitFor(() => expect(axios.get.mock.calls[1][1].params).toEqual({ days: 7, deploymentId: 'A1' }));
    });
});
