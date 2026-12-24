/**
 * The leg-stop follow card must say what it is (PAPER, no orders), show every follow with
 * its trigger and source, count what it did not follow, and present the study with both
 * halves and the control next to every number.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { LegStopFollowView } from './LegStopFollowPanel.jsx';
import { shortOption, gridLabel, statText, triggerShort, followState, alsoText, triggerPlain, exitHeader, halvesVerdict, followDays, triggerCounts } from './legStopFollowFormat.js';

const rule = {
    mode: 'PAPER', bookedExit: 'tp15',
    triggers: [{ key: 'x1.2', ratio: 1.2, label: 'leg at 1.2× its sold price' }, { key: 'x1.4', ratio: 1.4, label: 'leg at 1.4× its sold price' }, { key: 'stop', ratio: null, label: 'leg stop fired' }],
    exits: { m15: 'after 15 min', m30: 'after 30 min', m60: 'after 60 min', eod: 'held to 15:10', tp15: '+15% target (else 15:10)', tp30sl20: '+30% target / −20% stop', tp50sl25: '+50% target / −25% stop' },
};
const stat = (avg, win, n) => ({ n, avg, win, total: avg * n });
const follow = {
    day: '2026-12-14', entryHm: '12:08', trigger: 'stop', symbol: 'NSE:NIFTY26D1525900PE', expiry: '2026-12-15', entryPx: 146.8, entrySource: 'ask',
    source: { name: 'nifty-atm-straddle (LIVE)' }, alsoTriggeredBy: [{ name: 'nifty-atm-straddle (PAPER)' }, { name: 'wide-tail' }],
    status: 'CLOSED', tracking: true, netPnl: 1352.4, exitWhy: 'target +15%', exits: { m60: { net: 700 } }, tags: { expiryDay: false, late: false },
};
const data = {
    enabled: true, engineRunning: true, rule, since: '2026-11-14',
    follows: [follow],
    summary: { follows: 1, tracking: 1, closedDays: 3, byTrigger: { stop: { tp15: stat(232, 0.69, 615), m60: stat(404, 0.48, 615) } } },
    grid: { stop: [{ key: 'tp15|sl—|eod', ...stat(232, 0.69, 615) }] },
    skipped: { total: 2, reasons: { 'at 15:02 IST: from 15:00 there is no time left to hold': 2 } },
    studyJob: { running: false },
    study: {
        ranAt: '2026-12-14T08:00:00Z',
        report: {
            from: '2026-09-15', to: '2026-12-13', trades: 2211, legs: 4314, follows: 2574, days: 54, halves: { A: '2026-09-23 → before 2026-11-03', B: '2026-11-03 → 2026-12-11' },
            method: 'Entry at the ask…', skipped: { 'no chain recorded that day': 217 },
            triggers: {
                stop: {
                    n: 615, named: { tp15: { all: stat(232, 0.69, 615), A: stat(164, 0.68, 300), B: stat(282, 0.69, 315), control: -150 }, m60: { all: stat(404, 0.48, 615), A: stat(375, 0.48, 300), B: stat(427, 0.48, 315), control: -103 } },
                    best: [{ key: 'tp—|sl—|60m', all: stat(404, 0.48, 615), A: stat(375, 0.48, 300), B: stat(427, 0.48, 315), control: -103 }],
                    byTime: { '09:15–10:30': { booked: stat(300, 0.7, 121) } }, expiryDay: stat(125, 0.44, 60), late: stat(-347, 0.35, 91),
                },
            },
        },
    },
};

describe('legStopFollowFormat', () => {
    it('labels options, grid exits, stats and triggers', () => {
        expect(shortOption('NSE:NIFTY26D1525900PE')).toBe('NIFTY 25900 PE');
        expect(shortOption('BSE:SENSEX26DEC84600CE')).toBe('SENSEX 84600 CE');
        expect(gridLabel('tp15|sl—|eod')).toBe('+15% target · no stop · to 15:10');
        expect(gridLabel('tp—|sl20|60m')).toBe('no target · −20% stop · max 60 min');
        expect(statText(stat(232, 0.69, 615))).toBe('+₹232 · 69% win · 615');
        expect(statText({ n: 0 })).toBe('—');
        expect(triggerShort('x1.4')).toBe('1.4×');
        expect(triggerShort('stop')).toBe('leg stop');
        expect(followState({ status: 'OPEN', tracking: true })).toBe('open');
        expect(followState({ status: 'CLOSED', tracking: true })).toMatch(/booked · tracking/);
        expect(followState({ status: 'CLOSED', tracking: false })).toBe('day closed');
        expect(alsoText(follow)).toBe('+2 more');
    });
});

describe('legStopFollowFormat — plain words (17-Dec-2026)', () => {
    it('says what a trigger and an exit mean, and whether a study cell held in both halves', () => {
        expect(triggerPlain('x1.2')).toBe('Sold option up 20% (1.2×)');
        expect(triggerPlain('x1.4')).toBe('Sold option up 40% (1.4×)');
        expect(triggerPlain('stop')).toBe('Its stop-loss fired');
        expect(exitHeader(rule, 'tp15')).toBe('+15% target (else 15:10) · booked');
        expect(exitHeader(rule, 'm60')).toBe('After 60 min');
        expect(halvesVerdict({ A: stat(164, 0.68, 300), B: stat(282, 0.69, 315) })).toEqual({ tone: 'good', text: 'Made money in both halves' });
        expect(halvesVerdict({ A: stat(-45, 0.6, 300), B: stat(56, 0.7, 297) })).toEqual({ tone: 'warning', text: 'Lost in the 1st half' });
        expect(halvesVerdict({ A: stat(-269, 0.6, 500), B: stat(-306, 0.6, 577) })).toEqual({ tone: 'critical', text: 'Lost in both halves' });
        expect(halvesVerdict({ A: { n: 0 }, B: stat(1, 1, 1) })).toBe(null);
    });

    it('groups the buys by day, newest first, with each day\'s booked total and open count', () => {
        const f = (day, hm, trigger, netPnl, status = 'CLOSED') => ({ day, entryHm: hm, trigger, netPnl, status });
        const days = followDays([f('2026-12-15', '09:16', 'x1.2', 100), f('2026-12-16', '09:35', 'x1.2', -50), f('2026-12-16', '12:33', 'stop', null, 'OPEN'), f('2026-12-16', '10:00', 'x1.4', 20)]);
        expect(days.map((d) => d.day)).toEqual(['2026-12-16', '2026-12-15']);
        expect(days[0]).toMatchObject({ n: 3, booked: -30, bookedN: 2, open: 1 });
        expect(days[0].rows.map((r) => r.entryHm)).toEqual(['12:33', '10:00', '09:35']);
        expect(triggerCounts(days[0].rows)).toEqual({ all: 3, 'x1.2': 1, stop: 1, 'x1.4': 1 });
    });
});

const tab = (name) => fireEvent.click(screen.getByRole('tab', { name }));

describe('LegStopFollowView', () => {
    beforeEach(() => window.localStorage.clear());

    it('says what it is in plain words (PAPER, no orders) and opens on "Is it working?"', () => {
        render(<LegStopFollowView data={data} onStudy={() => {}} />);
        expect(screen.getAllByText(/PAPER/).length).toBeGreaterThan(0);
        expect(screen.getByText(/No order is ever placed/)).toBeTruthy();
        expect(screen.getByRole('tab', { name: 'Is it working?' }).getAttribute('aria-selected')).toBe('true');
        const sum = screen.getByTestId('follow-summary');
        expect(sum.textContent).toMatch(/Its stop-loss fired/);
        // new buys and the study at the BOOKED exit, side by side, with the halves and the no-trigger buy
        expect(sum.textContent).toMatch(/\+₹232 · 69% win · 615/);
        expect(sum.textContent).toMatch(/Made money in both halves/);
        expect(sum.textContent).toMatch(/-₹150/);
        // 3 finished days is too few to judge alone — said, not hidden
        expect(screen.getByTestId('follow-too-early').textContent).toMatch(/Only 3 finished days.*The study \(54 days\)/);
        expect(screen.getByTestId('follow-best').textContent).toMatch(/Its stop-loss fired: no target · no stop · max 60 min → \+₹404 a buy, 48% win \(1st half \+₹375 · 2nd half \+₹427 · no-trigger buy -₹103\)/);
    });

    it('lists the paper buys one day at a time, with the trigger, the losing strategy and the booked result', () => {
        render(<LegStopFollowView data={data} onStudy={() => {}} />);
        tab(/^Paper buys \(1\)/);
        expect(screen.getByText('NIFTY 25900 PE')).toBeTruthy();
        expect(screen.getAllByText('leg stop').length).toBeGreaterThan(0);
        expect(screen.getByText(/nifty-atm-straddle \(LIVE\)/)).toBeTruthy();
        expect(screen.getByText('+2 more')).toBeTruthy();
        expect(screen.getAllByText('+₹1,352').length).toBeGreaterThan(0);
        expect(screen.getByTestId('follow-day-line').textContent).toMatch(/Mon 14 Dec 2026: 1 paper buy · booked result of all of them \+₹1,352/);
        expect(screen.getByLabelText('Day of the paper buys').value).toBe('2026-12-14');
    });

    it('counts what it did not follow, with the reason', () => {
        render(<LegStopFollowView data={data} onStudy={() => {}} />);
        tab(/^Paper buys/);
        expect(screen.getByTestId('follow-skipped').textContent).toMatch(/2 at 15:02 IST: from 15:00 there is no time left to hold/);
    });

    it('shows the new-buy results per trigger and exit, and the study with both halves and the control', () => {
        render(<LegStopFollowView data={data} onStudy={() => {}} />);
        tab('When to sell');
        const res = screen.getByTestId('follow-results');
        expect(res.textContent).toMatch(/\+₹232/);
        expect(res.textContent).toMatch(/69% win · 615/);
        expect(res.textContent).toMatch(/\+15% target \(else 15:10\) · booked/);
        expect(res.textContent).toMatch(/Its stop-loss fired: \+15% target · no stop · to 15:10 → \+₹232 · 69% win · 615/);
        tab('Past-data study');
        const st = screen.getByTestId('study-stop');
        expect(st.textContent).toMatch(/no target · no stop · max 60 min/);
        expect(st.textContent).toMatch(/1st half \+₹375 · 2nd half \+₹427 · no-trigger buy -₹103/);
        expect(st.textContent).toMatch(/after 13:30: -₹347 · 35% win · 91/);
        expect(screen.getByTestId('follow-study').textContent).toMatch(/2,211 trades, 4,314 short legs, 2,574 paper buys over 54 days/);
        const grid = screen.getByTestId('follow-study-grid').textContent;
        expect(grid).toMatch(/Its stop-loss fired · 615 buys/);
        expect(grid).toMatch(/1st \+₹164 · 2nd \+₹282/);
        expect(grid).toMatch(/no trigger -₹150/);
    });

    it('counts the buys the re-run leaves out, with the reason, and links to each strategy\'s own results', () => {
        const onPerStrategy = vi.fn();
        const why = 'saved before 23-Dec-2026 (rule v2): its path kept only the prices just before each named exit, too few to re-run other exits';
        render(<LegStopFollowView data={{ ...data, gridExcluded: { total: 133, reasons: { [why]: 133 } } }} onStudy={() => {}} onPerStrategy={onPerStrategy} />);
        fireEvent.click(screen.getByRole('button', { name: 'Results → Leg-stop follow' }));
        expect(onPerStrategy).toHaveBeenCalled();
        tab('When to sell');
        expect(screen.getByTestId('follow-grid-excluded').textContent).toMatch(/133 buys saved before 23-Dec-2026 \(rule v2\)/);
    });

    it('runs the study from its button, and says when the engine is off here or the switch is off', () => {
        const onStudy = vi.fn();
        const { rerender } = render(<LegStopFollowView data={data} onStudy={onStudy} />);
        tab('Past-data study');
        fireEvent.click(screen.getByRole('button', { name: /Run study/ }));
        expect(onStudy).toHaveBeenCalled();
        rerender(<LegStopFollowView data={{ ...data, engineRunning: false }} onStudy={onStudy} />);
        expect(screen.getByText(/does not run on this server/)).toBeTruthy();
        rerender(<LegStopFollowView data={{ ...data, enabled: false }} onStudy={onStudy} />);
        expect(screen.getByText(/MULTILEG_LEG_STOP_FOLLOW=off/)).toBeTruthy();
    });

    it('explains its words once, folded until asked', () => {
        render(<LegStopFollowView data={data} onStudy={() => {}} />);
        expect(screen.queryByTestId('follow-words')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /What the words mean/ }));
        const w = screen.getByTestId('follow-words').textContent;
        expect(w).toMatch(/up 20 \/ 30 \/ 40%/);
        expect(w).toMatch(/Booked — how the test counts a buy: sold at the exit set for its trigger when it was bought \(now: \+15% target \(else 15:10\)/);
        expect(w).toMatch(/No-trigger buy/);
    });

    it('narrow screens get cards, not a squeezed table', () => {
        render(<LegStopFollowView data={data} onStudy={() => {}} narrow />);
        tab(/^Paper buys/);
        const cards = screen.getAllByText('NIFTY 25900 PE');
        expect(within(cards[0].closest('div').parentElement).getByText(/booked target \+15%/)).toBeTruthy();
    });
});
