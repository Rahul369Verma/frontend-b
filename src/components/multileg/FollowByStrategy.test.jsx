/**
 * Results → Leg-stop follow, strategy by strategy (23-Dec-2026): every strategy's own paper buys and
 * its past data on one row; one strategy says how its losing legs could make money — per trigger the
 * best way to sell, how long that holds, the best time of day and the verdict with its rules — and
 * lists its buys, saying whose buy each one is. Nothing left out without a count and a reason.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FollowByStrategyView } from './FollowByStrategy.jsx';
import { verdictTone, holdText, bestTimeOf, howToProfit, followChip, roleText, buyState, sortStrategies } from './legStopFollowFormat.js';

const stat = (avg, win, n) => ({ n, avg, win, total: Math.round(avg * n * 100) / 100 });
const rule = {
    bookedExit: 'tp15', version: 3, pathEveryMs: 15000, verdict: { minN: 10 },
    triggers: [{ key: 'x1.2', label: 'leg at 1.2× its sold price' }, { key: 'stop', label: 'leg stop fired' }],
    exits: { m15: 'after 15 min', m30: 'after 30 min', m60: 'after 60 min', eod: 'held to 15:10', tp15: '+15% target (else 15:10)', tp30sl20: '+30% target / −20% stop', tp50sl25: '+50% target / −25% stop' },
};
const best = { trigger: 'stop', key: 'tp20|sl15|60m', tp: 0.2, sl: 0.15, maxMin: 60, all: stat(410, 0.66, 40), A: stat(380, 0.65, 20), B: stat(440, 0.67, 20), control: -50, worseHalf: 380,
    verdict: { key: 'worth-testing', text: 'made money in both halves and beat buying with no trigger: worth testing more (still PAPER)' } };
const liveA = {
    follows: 12, first: 9, joined: 3, open: 1, unclosed: 0, closedDays: 6, priced: 10, unpriced: { 'reached it 21 min after the first buy, on a follow saved before 23-Dec-2026 (rule v2): too few prices kept to price a later buy': 1 },
    booked: stat(232, 0.7, 10), named: { tp15: stat(232, 0.7, 10), m60: stat(404, 0.5, 10) },
    best: { exit: 'm60', ...stat(404, 0.5, 10), label: 'after 60 min', verdict: { key: 'mixed', text: 'made money; not yet checked in both halves against buying with no trigger' } },
    byTrigger: { stop: { n: 12, priced: 10, open: 1, unclosed: 0, booked: stat(232, 0.7, 10), named: { tp15: stat(232, 0.7, 10), m60: stat(404, 0.5, 10) }, best: null } },
    skipped: { total: 2, reasons: { 'at 15:02 IST: from 15:00 there is no time left to hold': 2 } },
};
const rows = [
    { deploymentId: 'A1', name: 'nifty-atm-straddle (PAPER)', trade_mode: 'PAPER', exists: true, live: liveA,
        study: { follows: 60, best, triggers: { stop: { n: 40, priced: 40, best, verdict: best.verdict, booked: stat(232, 0.69, 40) } } } },
    { deploymentId: 'B2', name: 'bn-strangle (LIVE)', trade_mode: 'LIVE', exists: false,
        live: { follows: 0, first: 0, joined: 0, open: 0, unclosed: 0, closedDays: 0, priced: 0, unpriced: {}, booked: stat(null, null, 0), named: {}, best: null, byTrigger: {}, skipped: { total: 1, reasons: { 'not an NSE/BSE index option': 1 } } },
        study: null },
];
const base = {
    enabled: true, engineRunning: true, days: 30, since: '2026-11-23', rule, noSource: 0, studyJob: { running: false },
    study: { ranAt: '2026-12-23T16:00:00Z', from: '2026-09-15', to: '2026-12-23', days: 62, halves: { A: 'a', B: 'b' }, hasByDeployment: true },
    rows,
};
const section = {
    name: 'nifty-atm-straddle (PAPER)', follows: 60, best,
    triggers: {
        stop: {
            n: 42, priced: 40, first: 30, days: 25, unpriced: { 'no price of the option after it reached the trigger': 2 },
            named: { tp15: { all: stat(232, 0.69, 40), A: stat(164, 0.68, 20), B: stat(282, 0.7, 20), control: -150 }, m60: { all: stat(404, 0.48, 40), A: stat(375, 0.48, 20), B: stat(427, 0.48, 20), control: -103 } },
            best: [best, { ...best, key: 'tp15|sl—|eod', maxMin: null, all: stat(232, 0.69, 40), worseHalf: 164 }],
            byTime: { '09:15–10:30': { booked: stat(300, 0.7, 12), best: stat(520, 0.7, 12) }, '10:30–12:00': { booked: stat(100, 0.6, 10), best: stat(380, 0.6, 10) }, '13:30–15:00': { booked: stat(-347, 0.35, 2), best: stat(900, 1, 2) } },
            expiryDay: stat(125, 0.44, 9), late: stat(-347, 0.35, 2), verdict: best.verdict,
        },
        'x1.2': { n: 5, priced: 5, first: 5, days: 4, unpriced: {}, named: {}, best: [], byTime: {}, expiryDay: stat(null, null, 0), late: stat(null, null, 0), verdict: { key: 'thin', text: '5 buys: too few to judge (10 needed)' } },
    },
};
const buys = [
    { day: '2026-12-22', symbol: 'NSE:NIFTY26D2325900PE', trigger: 'stop', tags: {}, status: 'CLOSED', tracking: false, role: 'first', lagS: 0, sameBuy: true, priced: true, entryHm: '10:31', entryPx: 146.8, booked: 1352.4, nets: { m60: 700, eod: -200 }, firstName: 'nifty-atm-straddle (PAPER)', others: 2 },
    { day: '2026-12-21', symbol: 'NSE:NIFTY26D2325800CE', trigger: 'x1.2', tags: {}, status: 'CLOSED', tracking: false, role: 'joined', lagS: 1260, sameBuy: false, priced: true, entryHm: '11:02', entryPx: 99.5, booked: -120, nets: { m60: -80, eod: -300 }, firstName: 'wide-tail (PAPER)', others: 1 },
    { day: '2026-12-18', symbol: 'NSE:NIFTY26D2325700CE', trigger: 'x1.2', tags: {}, status: 'CLOSED', tracking: false, role: 'joined', lagS: 1260, sameBuy: false, priced: false, why: 'reached it 21 min after the first buy, on a follow saved before 23-Dec-2026 (rule v2): too few prices kept to price a later buy', entryHm: '11:02', entryPx: null, booked: null, nets: null, firstName: 'wide-tail (PAPER)', others: 1 },
];

describe('per-strategy follow words', () => {
    it('verdict tones, holding time, the best time of day, the sentence', () => {
        expect(verdictTone('worth-testing')).toBe('good');
        expect(verdictTone('loses')).toBe('critical');
        expect(verdictTone('thin')).toBe('muted');
        expect(holdText({ maxMin: 60 })).toBe('up to 60 min');
        expect(holdText({ maxMin: null })).toBe('to 15:10 at most');
        expect(holdText('tp15|sl—|30m')).toBe('up to 30 min');
        expect(holdText('tp15|sl—|eod')).toBe('to 15:10 at most');
        const t = bestTimeOf(section.triggers.stop.byTime);
        expect(t.bucket).toBe('09:15–10:30');   // the 13:30 bucket has only 2 buys: not enough to name
        expect(bestTimeOf({})).toBe(null);
        expect(howToProfit('stop', best)).toBe('Buy that option when its stop-loss fires, sell at +20% target · −15% stop · max 60 min: +₹410 a buy, 66% win over 40 (1st half +₹380, 2nd half +₹440; buying with no trigger -₹50).');
        expect(howToProfit('x1.3', { ...best, A: null, B: null, control: null })).toMatch(/^Buy that option when a sold option is up 30% \(1\.3×\)/);
        expect(howToProfit('stop', null)).toBe(null);
    });

    it('whose buy, and its state', () => {
        expect(roleText(buys[0])).toBe('opened it (2 other strategies reached it too)');
        expect(roleText({ role: 'joined', sameBuy: true, lagS: 8, firstName: 'twin' })).toBe('same buy as twin (8 s later)');
        expect(roleText(buys[1])).toBe('its own buy, 21 min after wide-tail (PAPER)');
        expect(roleText(buys[2])).toMatch(/^not priced: reached it 21 min after/);
        expect(roleText({ role: 'joined', sameBuy: false, priced: false, tracking: true, lagS: 300, firstName: 'x' })).toBe('its own buy, 5 min after x: priced when the day closes');
        expect(buyState({ tracking: false })).toBe('day closed');
        expect(buyState({ tracking: true, day: '2026-12-17', status: 'CLOSED' }, '2026-12-23')).toBe('never closed (engine off at 15:10)');
        expect(buyState({ tracking: true, day: '2026-12-23', status: 'OPEN' }, '2026-12-23')).toBe('open');
    });

    it('the Deploy card chip: its buys and booked money, the rest in the title; nothing to say → no chip', () => {
        const c = followChip(rows[0], { bookedLabel: '+15% target (else 15:10)' });
        expect(c.text).toBe('👣 12 follows +₹2,320');
        expect(c.tone).toBe('good');
        expect(c.title).toMatch(/PAPER test/);
        expect(c.title).toMatch(/3 joined another strategy's buy/);
        expect(c.title).toMatch(/Booked \(\+15% target \(else 15:10\)\): \+₹2,320 over 10/);
        expect(c.title).toMatch(/Best way to sell so far: after 60 min/);
        expect(c.title).toMatch(/Past data: Buy that option when its stop-loss fires/);
        expect(c.title).toMatch(/Not followed: 2/);
        expect(followChip(rows[1]).text).toBe('👣 1 not followed');
        expect(followChip({ live: { follows: 0, skipped: { total: 0 } }, study: null })).toBe(null);
        expect(followChip(null)).toBe(null);
    });
});

describe('Results → Leg-stop follow', () => {
    it('every strategy: its new paper buys, booked result, best way so far, past data and verdict; Open narrows to it', () => {
        const onPick = vi.fn();
        render(<FollowByStrategyView data={base} days={30} onDays={() => {}} onPick={onPick} onStudy={() => {}} />);
        const table = screen.getByTestId('follow-by-strategy-table');
        expect(within(table).getByText('nifty-atm-straddle (PAPER)')).toBeTruthy();
        expect(within(table).getByText(/3 joined · 1 open now · 2 not followed/)).toBeTruthy();
        expect(within(table).getByText('+₹2,320')).toBeTruthy();
        expect(within(table).getByText('Its stop-loss fired')).toBeTruthy();
        expect(within(table).getAllByText(/up to 60 min/).length).toBeGreaterThan(0);
        expect(within(table).getByText('Worth testing more')).toBeTruthy();
        expect(within(table).getByText('deleted')).toBeTruthy();
        expect(within(table).getByText('0 · 1 not followed')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Open the leg-stop follow results of nifty-atm-straddle (PAPER)' }));
        expect(onPick).toHaveBeenCalledWith('A1');
        expect(screen.getByTestId('follow-verdict-rules').textContent).toMatch(/at least 10 buys/);
    });

    it('which strategy did best: sort by booked result or past data (enough buys first, then the weaker half); none → last; remembered', () => {
        window.localStorage.clear();
        const pastBest = (n, worseHalf, avg) => ({ ...best, all: stat(avg, 0.6, n), worseHalf });
        const more = [
            ...rows,
            { deploymentId: 'C3', name: 'c3-iron-fly (PAPER)', trade_mode: 'PAPER', exists: true, live: { ...liveA, follows: 8, booked: stat(500, 0.6, 8) }, study: { follows: 5, best: pastBest(5, 900, 950), triggers: {} } },
            { deploymentId: 'D4', name: 'd4-strangle (PAPER)', trade_mode: 'PAPER', exists: true, live: { ...liveA, follows: 6, booked: stat(-50, 0.4, 6) }, study: { follows: 12, best: pastBest(12, 100, 150), triggers: {} } },
        ];
        render(<FollowByStrategyView data={{ ...base, rows: more }} days={30} onDays={() => {}} />);
        const names = more.map((r) => r.name);
        const order = () => { const t = screen.getByTestId('follow-by-strategy-table').textContent; return [...names].sort((a, b) => t.indexOf(a) - t.indexOf(b)); };
        const sortBar = screen.getByTestId('follow-by-strategy-sort');
        expect(within(sortBar).getByRole('button', { name: 'Most buys' }).getAttribute('aria-pressed')).toBe('true');
        expect(order()).toEqual(['nifty-atm-straddle (PAPER)', 'bn-strangle (LIVE)', 'c3-iron-fly (PAPER)', 'd4-strangle (PAPER)']);   // the server's order
        fireEvent.click(within(sortBar).getByRole('button', { name: 'Booked result' }));
        expect(order()).toEqual(['c3-iron-fly (PAPER)', 'nifty-atm-straddle (PAPER)', 'd4-strangle (PAPER)', 'bn-strangle (LIVE)']);
        fireEvent.click(within(sortBar).getByRole('button', { name: 'Past data' }));
        // C3's +₹900 weaker half is on 5 buys (under 10): after the two with enough buys, as the study picks
        expect(order()).toEqual(['nifty-atm-straddle (PAPER)', 'd4-strangle (PAPER)', 'c3-iron-fly (PAPER)', 'bn-strangle (LIVE)']);
        expect(JSON.parse(window.localStorage.getItem('ml.followByStrategy.sort'))).toBe('past');
        // a half with no buys arrives as null (JSON has no -Infinity): ranked below any number, not thrown
        const ids = (by) => sortStrategies([{ deploymentId: 'x', study: { best: { all: stat(10, 1, 12), worseHalf: null } } }, { deploymentId: 'y', study: { best: { all: stat(5, 1, 12), worseHalf: -20 } } }], by).map((r) => r.deploymentId);
        expect(ids('past')).toEqual(['y', 'x']);
        expect(ids('buys')).toEqual(['x', 'y']);
    });

    it('a study from before per-strategy results says so and offers the run', () => {
        const onStudy = vi.fn();
        render(<FollowByStrategyView data={{ ...base, study: { ...base.study, hasByDeployment: false } }} days={30} onDays={() => {}} onStudy={onStudy} />);
        expect(screen.getByText(/run before per-strategy results existed/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /Run study/ }));
        expect(onStudy).toHaveBeenCalled();
    });

    it('one strategy: how to make money per trigger (way to sell, how long, when, verdict), its new buys and whose buy each is', () => {
        const data = { ...base, deployment: { deploymentId: 'A1', study: section }, follows: buys, followsTotal: 3 };
        render(<FollowByStrategyView data={data} one="A1" days={30} onDays={() => {}} />);
        const how = screen.getByTestId('follow-how-stop');
        expect(how.textContent).toMatch(/Buy that option when its stop-loss fires, sell at \+20% target · −15% stop · max 60 min: \+₹410 a buy, 66% win over 40/);
        expect(how.textContent).toMatch(/How long it holds: up to 60 min/);
        expect(how.textContent).toMatch(/best time to buy: 09:15–10:30/);
        expect(how.textContent).toMatch(/12 joined another strategy's/);
        expect(how.textContent).toMatch(/not priced: 2 no price of the option after it reached the trigger/);
        expect(within(how).getByText('Worth testing more')).toBeTruthy();
        expect(within(screen.getByTestId('follow-how-x1.2')).getByText('Too few to judge')).toBeTruthy();
        // the stronger trigger comes first
        const order = [...screen.getByTestId('follow-how').children].map((c) => c.getAttribute('data-testid'));
        expect(order).toEqual(['follow-how-stop', 'follow-how-x1.2']);
        expect(screen.getByTestId('follow-one-unpriced').textContent).toMatch(/rule v2/);
        expect(screen.getByTestId('follow-one-skipped').textContent).toMatch(/no time left to hold/);
        expect(screen.queryByTestId('leg-stop-buys-line')).toBeNull();      // no links given: not allowed, or not read
    });

    it('one strategy → its leg-stop buys in the single-leg engine: the ones it has, and a new one with the trigger filled in (25-Dec-2026)', () => {
        const data = { ...base, deployment: { deploymentId: 'A1', study: section }, follows: buys, followsTotal: 3 };
        const mine = { id: 'own1', name: 'buys at the stop', sourceId: 'A1', trigger: 'stop', strategyName: 'leg_stop_buy_stop', symbol: 'NSE:NIFTY50-INDEX', mode: 'LIVE', isActive: false };
        const page = (links, more = {}) => <MemoryRouter><FollowByStrategyView data={{ ...data, ...more }} one="A1" days={30} onDays={() => {}} links={links} /></MemoryRouter>;
        const { rerender } = render(page(new Map()));
        expect(screen.getByTestId('leg-stop-buys-line').textContent).toMatch(/can make these buys as a strategy of its own.* Make one$/);
        expect(within(screen.getByTestId('follow-how-x1.2')).getByRole('link', { name: 'Make it a strategy' }).getAttribute('href')).toBe('/?legstop=A1&trigger=x1.2');
        rerender(page(new Map([['A1', [mine]]])));
        expect(screen.getByTestId('leg-stop-buys-line').textContent).toMatch(/buys at the stop \(LIVE, off\)\. Make another$/);
        expect(within(screen.getByTestId('follow-how-stop')).getByRole('link', { name: 'buys at the stop' }).getAttribute('href')).toMatch(/^\/strategy\/NSE%3ANIFTY50-INDEX\?deploymentId=own1&/);
        // a deleted strategy gives no signal any more, so nothing can follow it
        rerender(page(new Map(), { rows: [{ ...rows[0], exists: false }, rows[1]] }));
        expect(screen.queryByTestId('leg-stop-buys-line')).toBeNull();
        expect(within(screen.getByTestId('follow-how-stop')).queryByRole('link')).toBeNull();
    });
});

describe('where each strategy\'s money was steady (23-Dec-2026)', () => {
    const steady = (trigger, consistency, total) => ({
        trigger, key: 'tp—|sl20|eod', label: 'no target · −20% stop · to 15:10', roles: ['best1'], all: stat(800, 0.4, 40), A: stat(500, 0.4, 20), B: stat(1100, 0.4, 20), control: -237,
        verdict: best.verdict, consistency, results: { totalTrades: 40, winRate: 45, totalPnL: total, profitFactor: 2.2, maxDrawdownRupees: 7400, consistency: { score: consistency } },
    });
    const resultsA = { totalTrades: 10, winRate: 70, totalPnL: 2320, profitFactor: 3.1, maxDrawdownRupees: 900, consistency: { score: 55 } };
    const more = [
        { ...rows[0], live: { ...liveA, results: resultsA }, study: { ...rows[0].study, steady: steady('x1.4', 40, 32000) } },
        rows[1],
        { deploymentId: 'C3', name: 'c3-iron-fly (PAPER)', trade_mode: 'PAPER', exists: true, live: { ...liveA, follows: 8 }, study: { follows: 50, best, steady: steady('stop', 71, 9000), triggers: {} } },
    ];

    it('every strategy: where its past-data money was steady, its booked buys like a backtest; sorted by the steadiest', () => {
        window.localStorage.clear();
        render(<FollowByStrategyView data={{ ...base, rows: more }} days={30} onDays={() => {}} />);
        const table = screen.getByTestId('follow-by-strategy-table');
        const c3 = within(table).getByText('c3-iron-fly (PAPER)').closest('tr');
        expect(c3.textContent).toMatch(/leg stop · no target · −20% stop · to 15:10: \+₹9,000/);
        expect(c3.textContent).toMatch(/40 buys · 45% win · consistency 71/);
        const a1 = within(table).getByText('nifty-atm-straddle (PAPER)').closest('tr');
        expect(a1.textContent).toMatch(/PF 3\.10/);
        expect(a1.querySelector('[title*="10 trades"]').getAttribute('title')).toBe('10 trades · 70% win · total +₹2,320 · profit factor 3.10 · max drawdown ₹900 · consistency 55');
        fireEvent.click(within(screen.getByTestId('follow-by-strategy-sort')).getByRole('button', { name: 'Steadiest' }));
        const t = screen.getByTestId('follow-by-strategy-table').textContent;
        const at = (n) => t.indexOf(n);
        expect(at('c3-iron-fly (PAPER)')).toBeLessThan(at('nifty-atm-straddle (PAPER)'));
        expect(at('nifty-atm-straddle (PAPER)')).toBeLessThan(at('bn-strangle (LIVE)'));   // nothing steady → last
    });

    it('the Deploy card chip adds the booked buys like a backtest and where the past-data money was steady', () => {
        const c = followChip(more[0], { bookedLabel: 'the exit set for each trigger' });
        expect(c.title).toMatch(/Booked \(the exit set for each trigger\): \+₹2,320 over 10/);
        expect(c.title).toMatch(/Like a backtest: profit factor 3\.10 · max drawdown ₹900 · consistency 55\./);
        expect(c.title).toMatch(/Steady on past data: 1\.4× sold at no target · −20% stop · to 15:10: \+₹32,000 over 40 buys, money in both halves\./);
    });
});
