/**
 * The leg-stop follow card must say what it is (PAPER, no orders), show every follow with
 * its trigger and source, count what it did not follow, and present the study with both
 * halves and the control next to every number.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { LegStopFollowView } from './LegStopFollowPanel.jsx';
import { shortOption, gridLabel, statText, triggerShort, followState, alsoText } from './legStopFollowFormat.js';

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

describe('LegStopFollowView', () => {
    it('says PAPER and no orders, and shows each follow with its trigger, source and booked result', () => {
        render(<LegStopFollowView data={data} onStudy={() => {}} />);
        expect(screen.getAllByText(/PAPER/).length).toBeGreaterThan(0);
        expect(screen.getByText(/No order is ever placed/)).toBeTruthy();
        expect(screen.getByText('NIFTY 25900 PE')).toBeTruthy();
        expect(screen.getAllByText('leg stop').length).toBeGreaterThan(0);
        expect(screen.getByText(/nifty-atm-straddle \(LIVE\)/)).toBeTruthy();
        expect(screen.getByText('+2 more')).toBeTruthy();
        expect(screen.getByText('+₹1,352')).toBeTruthy();
    });

    it('counts what it did not follow, with the reason', () => {
        render(<LegStopFollowView data={data} onStudy={() => {}} />);
        expect(screen.getByTestId('follow-skipped').textContent).toMatch(/2 at 15:02 IST: from 15:00 there is no time left to hold/);
    });

    it('shows the new-trade results per trigger and exit, and the study with both halves and the control', () => {
        render(<LegStopFollowView data={data} onStudy={() => {}} />);
        expect(screen.getByTestId('follow-results').textContent).toMatch(/\+₹232 · 69% win · 615/);
        const st = screen.getByTestId('study-stop');
        expect(st.textContent).toMatch(/no target · no stop · max 60 min/);
        expect(st.textContent).toMatch(/A \+₹375 · B \+₹427 · control -₹103/);
        expect(st.textContent).toMatch(/after 13:30: -₹347 · 35% win · 91/);
        expect(screen.getByTestId('follow-study').textContent).toMatch(/2211 trades, 4314 short legs, 2574 follows over 54 days/);
    });

    it('runs the study from its button, and says when the engine is off here or the switch is off', () => {
        const onStudy = vi.fn();
        const { rerender } = render(<LegStopFollowView data={data} onStudy={onStudy} />);
        fireEvent.click(screen.getByRole('button', { name: /Run study/ }));
        expect(onStudy).toHaveBeenCalled();
        rerender(<LegStopFollowView data={{ ...data, engineRunning: false }} onStudy={onStudy} />);
        expect(screen.getByText(/does not run on this server/)).toBeTruthy();
        rerender(<LegStopFollowView data={{ ...data, enabled: false }} onStudy={onStudy} />);
        expect(screen.getByText(/MULTILEG_LEG_STOP_FOLLOW=off/)).toBeTruthy();
    });

    it('narrow screens get cards, not a squeezed table', () => {
        render(<LegStopFollowView data={data} onStudy={() => {}} narrow />);
        const cards = screen.getAllByText('NIFTY 25900 PE');
        expect(within(cards[0].closest('div').parentElement).getByText(/booked target \+15%/)).toBeTruthy();
    });
});
