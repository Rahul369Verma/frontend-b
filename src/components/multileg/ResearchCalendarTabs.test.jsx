/**
 * The Research and Calendar tabs and the Results day-type filter (user, 5-Dec-2026):
 *   • Research lists each experiment with its rule, the days it was chosen on and judged on, its result and its
 *     verdict; "Run now" asks the server; a finished study shows its own table; a new experiment is written down
 *     before it is judged;
 *   • Calendar shows each index's expiries (a holiday-moved one marked), the day before, events and holidays;
 *     for a coming day which deployments trade and on which times; for a past day its P&L and day type;
 *   • the day-type filter lives in the URL and is sent as the server's query params.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import ResearchTab from './ResearchTab.jsx';
import CalendarTab from './CalendarTab.jsx';
import { VERDICT_LEVEL, verdictText, slugOf, archivedColumns, groupExperiments, experimentDraftErrors, draftToBody } from './researchModel.js';
import { shiftMonth, monthWindow, monthsOf, pnlOf, maxAbsPnl, expiryTag } from './calendarModel.js';
import { dayFilterFromSearch, dayFilterParams, toggleDayValue, writeDayFilter, describeDayFilter, dayFilterNote, dayFilterActive } from './dayTypeFilter.js';

vi.mock('axios');

const DIMS = {
    expiry: { label: 'Expiry', known: 'before the open', values: [['expiry', 'Expiry day'], ['preExpiry', 'Day before expiry'], ['other', 'Other days']] },
    gap: { label: 'Opening gap', known: 'at the open', values: [['down_large', 'Gap down 1%+'], ['flat', 'Flat open (under 0.25%)'], ['up_large', 'Gap up 1%+']] },
    vix: { label: 'India VIX at entry', known: 'at entry', values: [['lt12', 'VIX under 12'], ['12_14', 'VIX 12–14']] },
    event: { label: 'Event day', known: 'in advance', values: [['RBI', 'RBI policy'], ['none', 'No listed event']] },
    shape: { label: 'Day shape', known: 'after the close (hindsight)', values: [['trend_up', 'Trend day up'], ['range', 'Range day']] },
};

// ── pure helpers ────────────────────────────────────────────────────────────────────────────────────

describe('research helpers', () => {
    it('verdict words, the key from a title, a finished study\'s columns, the groups', () => {
        expect(verdictText(null)).toBe('not run yet');
        expect(verdictText('error')).toBe('run failed');
        expect(VERDICT_LEVEL.holds).toBe('good');
        expect(slugOf('SENSEX straddle at 10:30!')).toBe('sensex-straddle-at-10-30');
        const cols = archivedColumns([{ cell: 'NIFTY straddle', at0920: -6590, at1030: 3703, days: 12 }]);
        expect(cols.map((c) => c.header)).toEqual(['Setup', 'Entry 09:20', 'Entry 10:30', 'Days']);
        expect(cols.find((c) => c.key === 'days')).toMatchObject({ money: false, count: true });
        expect(cols.find((c) => c.key === 'at1030').money).toBe(true);
        const g = groupExperiments([{ key: 'a', kind: 'timing-day', status: 'active' }, { key: 'b', kind: 'archived', status: 'archived' }, { key: 'c', kind: 'stop-anatomy', status: 'paused' }]);
        expect(g.map((x) => `${x.id}:${x.items.map((i) => i.key).join()}`)).toEqual(['active:a', 'paused:c', 'archived:b']);
    });

    it('a new experiment: what is still needed, and the body the server gets', () => {
        const d = { kind: 'timing-day', title: 'Wide tail at 10:30', key: 'wide-tail-1030', chosenTo: '2026-12-01', deploymentId: 'd1', view: 'expiry', ruleEntry: '10:30', ruleExit: '15:10', baseEntry: '09:20', baseExit: '15:10', replayFrom: '2026-09-15', schedule: 'weekly' };
        expect(experimentDraftErrors(d)).toEqual([]);
        expect(experimentDraftErrors({ ...d, chosenTo: '' })).toContain('the last day it was chosen on');
        expect(experimentDraftErrors({ ...d, ruleEntry: '09:20' })).toContain('a rule different from the baseline');
        expect(experimentDraftErrors({ ...d, ruleExit: '10:00' })).toContain('the rule: an entry before its exit');
        const b = draftToBody(d, { _id: 'd1', name: 'nifty-wide-tail (LIVE)' });
        expect(b.params).toEqual({ deploymentId: 'd1', deploymentName: 'nifty-wide-tail (LIVE)', view: 'expiry', rule: { entry: '10:30', exit: '15:10' }, baseline: { entry: '09:20', exit: '15:10' }, replayFrom: '2026-09-15' });
        expect(b.rule).toBe('Enter at 10:30 and exit at 15:10 on expiry days, against 09:20 → 15:10.');
        expect(b.chosenOn).toEqual({ from: null, to: '2026-12-01' });
        const s = draftToBody({ kind: 'stop-anatomy', title: 't', key: 'stops-x', chosenTo: '2026-11-25', symbol: 'NSE:NIFTY50-INDEX', legSlX: '1.4', mode: 'LIVE' });
        expect(s.params).toEqual({ symbol: 'NSE:NIFTY50-INDEX', leg_sl_x: 1.4, mode: 'LIVE' });
        expect(experimentDraftErrors({ kind: 'stop-anatomy', title: 't', key: 'stops-x', chosenTo: '2026-11-25', symbol: 'X', legSlX: '0.9' })).toContain('a leg stop above 1×');
    });
});

describe('calendar helpers', () => {
    it('months across a year, the three-month window, Monday-first grids', () => {
        expect(shiftMonth('2026-12', 1)).toBe('2027-01');
        expect(shiftMonth('2026-01', -1)).toBe('2025-12');
        expect(monthWindow('2026-12')).toEqual({ from: '2026-11-01', to: '2027-01-31' });
        const [m] = monthsOf([{ day: '2026-12-01' }, { day: '2026-12-31' }]);
        expect(m.label).toBe('Dec 2026');
        expect(m.weeks[0][0]).toBe(null);                 // 1-Dec-2026 is a Tuesday: Monday is blank
        expect(m.weeks[0][1]).toEqual({ day: '2026-12-01' });
        expect(m.weeks.flat().filter(Boolean).length).toBe(2);   // a day the server did not send stays blank
        expect(m.weeks.every((w) => w.length === 7)).toBe(true);
    });

    it('a day\'s P&L for a side; nothing booked is null, not zero', () => {
        const row = { pnl: { net: 500, trades: 3, live: { net: 0, trades: 0 }, paper: { net: 500, trades: 3 } } };
        expect(pnlOf(row, 'all')).toBe(500);
        expect(pnlOf(row, 'LIVE')).toBe(null);
        expect(pnlOf(row, 'PAPER')).toBe(500);
        expect(pnlOf({}, 'all')).toBe(null);
        expect(maxAbsPnl([row, { pnl: { net: -900, trades: 1, live: { net: -900, trades: 1 }, paper: { net: 0, trades: 0 } } }])).toBe(900);
        expect(expiryTag({ index: 'NIFTY', monthly: false, moved: true })).toBe('NIFTY*');
        expect(expiryTag({ index: 'BANKNIFTY', monthly: true, moved: false })).toBe('BANKNIFTY M');
    });
});

describe('the day-type filter in the URL', () => {
    it('reads, writes (other params kept), sorts, toggles and describes', () => {
        const q = new URLSearchParams('tab=results&dayExpiry=expiry,preExpiry&dayShape=range');
        const f = dayFilterFromSearch(q);
        expect(f).toEqual({ expiry: ['expiry', 'preExpiry'], shape: ['range'] });
        expect(dayFilterActive(f)).toBe(true);
        expect(dayFilterParams({ expiry: ['preExpiry', 'expiry'] })).toEqual({ dayExpiry: 'expiry,preExpiry' });
        const off = toggleDayValue(f, 'shape', 'range');
        expect(off.shape).toBeUndefined();
        const w = writeDayFilter(q, off);
        expect(w.get('tab')).toBe('results');
        expect(w.get('dayShape')).toBe(null);
        expect(describeDayFilter(f, DIMS)).toBe('Expiry day or Day before expiry · Range day');
        expect(dayFilterNote({ matched: 12, of: 40, unknown: { vix: 3, gap: 0 }, capped: false, warnings: [] })).toBe('12 of 40 round trips match · left out: 3 with no vix label');
    });
});

// ── Research tab ────────────────────────────────────────────────────────────────────────────────────

const EXPERIMENTS = {
    experiments: [
        {
            key: 'expiry-1030-nifty-straddle', title: 'NIFTY straddle enters at 10:30 on expiry days', kind: 'timing-day', status: 'active', schedule: 'weekly', seeded: true,
            question: 'Does 10:30 beat 09:20 on expiry days it never saw?', rule: 'expiry_entry_time 10:30',
            chosenOn: { from: '2026-09-15', to: '2026-12-01', note: 'picked on 1-Dec' }, judgedOn: { from: '2026-12-02', to: '2026-12-08' },
            verdict: 'too early', verdictWhy: '1 judged day(s) so far — at least 4 are needed', lastRunAt: '2026-12-05T08:00:00Z', nextRunAt: '2026-12-12T03:30:00Z', runCount: 1,
            runs: [{ at: '2026-12-05T08:00:00Z', trigger: 'manual', verdict: 'too early', why: '1 judged day', judgedOn: { from: '2026-12-02', to: '2026-12-08' }, summary: { days: 1, ruleNet: 3390, baseNet: -10140, diff: 13530, won: 1, lost: 0 } }],
            result: {
                deployment: { id: 'd1', name: 'nifty-atm-straddle (LIVE)', lots: 2 }, view: 'expiry', viewLabel: 'expiry days', rule: { entry: '10:30', exit: '15:10' }, baseline: { entry: '09:20', exit: '15:10' },
                judged: { days: 1, ruleNet: 3390, baseNet: -10140, diff: 13530, won: 1, lost: 0, same: 0, minDays: 4, rows: [{ day: '2026-12-08', kind: 'expiry', rule: 3390, base: -10140, diff: 13530 }], unjudged: [] },
                inSample: { days: 12, ruleNet: 3703, baseNet: -6590, diff: 10293, won: 8, lost: 4 },
                replay: { from: '2026-09-15', to: '2026-12-08', days: 58, gapSkipped: 0, refused: { rule: false, baseline: false } }, caveats: [],
            },
        },
        {
            key: 'orderflow-2026-12-04', title: 'Order-flow adjustments', kind: 'archived', status: 'archived', schedule: 'manual', seeded: true, verdict: 'fails', verdictWhy: 'every rule lost held out',
            chosenOn: { from: '2026-09-01', to: '2026-10-31' }, judgedOn: { from: '2026-11-01', to: '2026-12-03' }, runs: [], runCount: 0,
            result: { unit: '₹ held out', rows: [{ idea: 'close the leg the flow runs into', heldOut: -63000 }], notes: ['Flow is the move, not a forecast.'] },
        },
    ],
    status: { scheduled: true, running: null, lastSkip: null },
    guard: { ok: false, why: 'market hours' },
    rules: { judged: 'A rule is judged only on days after the ones it was chosen on.' },
};

describe('Research tab', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        axios.get.mockImplementation((url) => Promise.resolve({ data: /multileg\/deployments/.test(url) ? { deployments: [{ _id: 'd1', name: 'nifty-atm-straddle (LIVE)', symbol: 'NSE:NIFTY50-INDEX', trade_mode: 'LIVE' }] } : EXPERIMENTS }));
        axios.post.mockResolvedValue({ data: { started: true, key: 'expiry-1030-nifty-straddle' } });
    });

    it('each experiment: its rule, chosen and judged days, verdict, judged days and runs; a finished study\'s table', async () => {
        render(<ResearchTab />);
        const card = await screen.findByTestId('experiment-expiry-1030-nifty-straddle');
        expect(within(card).getByText(/Does 10:30 beat 09:20/)).toBeTruthy();
        expect(within(card).getAllByText('too early').length).toBeGreaterThan(0);
        expect(within(card).getByText(/Tue 1 Dec 2026/)).toBeTruthy();      // chosen on … to 1-Dec
        expect(within(card).getByText(/In-sample — shown for comparison, never judged/)).toBeTruthy();
        expect(within(card).getAllByText('+₹13,530').length).toBeGreaterThan(0);
        expect(screen.getByText(/Weekly runs wait: market hours/)).toBeTruthy();
        // a seeded experiment cannot be deleted (it would come back): archive only
        expect(within(card).queryByRole('button', { name: /Delete/ })).toBeNull();
        expect(within(card).getByRole('button', { name: /Archive/ })).toBeTruthy();
        // the finished study: folded by default; opened it shows its own table
        fireEvent.click(screen.getByRole('button', { name: 'Order-flow adjustments' }));
        const study = await screen.findByTestId('archived-result');
        expect(within(study).getByText('Held out')).toBeTruthy();
        expect(within(study).getByText('-₹63,000')).toBeTruthy();
        expect(within(study).getByText('Flow is the move, not a forecast.')).toBeTruthy();
    });

    it('"Run now" asks the server to run it; nothing else is changed', async () => {
        render(<ResearchTab />);
        const card = await screen.findByTestId('experiment-expiry-1030-nifty-straddle');
        fireEvent.click(within(card).getByRole('button', { name: /Run now/ }));
        await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/research\/experiments\/expiry-1030-nifty-straddle\/run$/), {}, expect.anything()));
        expect(axios.patch).not.toHaveBeenCalled();
    });

    it('a new experiment is written down before it is judged', async () => {
        render(<ResearchTab />);
        await screen.findByTestId('experiment-expiry-1030-nifty-straddle');
        fireEvent.click(screen.getByRole('button', { name: 'New experiment' }));
        const form = await screen.findByTestId('research-new');
        fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Straddle at 10:30 on expiry' } });
        expect(within(form).getByLabelText(/^Key/).value).toBe('straddle-at-10-30-on-expiry');
        expect(within(form).getByText(/Still needed: the last day it was chosen on; a deployment/)).toBeTruthy();
        fireEvent.change(within(form).getByLabelText(/Chosen on: to/), { target: { value: '2026-12-01' } });
        fireEvent.change(within(form).getByLabelText('Deployment'), { target: { value: 'd1' } });
        axios.post.mockResolvedValueOnce({ data: { ok: true } });
        fireEvent.click(within(form).getByRole('button', { name: /Save experiment/ }));
        await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/research\/experiments$/), expect.objectContaining({
            key: 'straddle-at-10-30-on-expiry', kind: 'timing-day', chosenOn: { from: null, to: '2026-12-01' },
            params: expect.objectContaining({ deploymentId: 'd1', view: 'expiry', rule: { entry: '10:30', exit: '15:10' } }),
        }), expect.anything()));
    });
});

// ── Calendar tab ────────────────────────────────────────────────────────────────────────────────────

const NIFTY_EXP = { symbol: 'NSE:NIFTY50-INDEX', index: 'NIFTY', monthly: false, moved: false, movedFrom: null, dow: 'Tue' };
const CAL = {
    from: '2026-11-01', to: '2027-01-31', today: '2026-12-05', labelsFor: 'NSE:NIFTY50-INDEX',
    plans: [
        { id: 'p1', name: 'nifty-atm-straddle (LIVE)', mode: 'LIVE', symbol: 'NSE:NIFTY50-INDEX', index: 'NIFTY', dows: [1, 2, 3, 4, 5], dowsText: 'Mon Tue Wed Thu Fri', times: { entry: '09:20', squareOff: '15:10' }, expiryTimes: { entry: '10:30', squareOff: '15:10' }, conditions: [] },
        { id: 'p2', name: 'sensex-wide (PAPER)', mode: 'PAPER', symbol: 'BSE:SENSEX-INDEX', index: 'SENSEX', dows: [1, 3, 5], dowsText: 'Mon Wed Fri', times: { entry: '09:20', squareOff: '15:10' }, expiryTimes: null, conditions: ['no entry when the index opens 1% or more from its previous close'] },
    ],
    days: [
        {
            day: '2026-12-01', dow: 'Tue', past: true, today: false, open: true, holiday: null, expiries: [NIFTY_EXP], preExpiry: [], events: [],
            pnl: { net: 3390, trades: 2, deployments: 2, live: { net: 3390, trades: 1 }, paper: { net: 0, trades: 1 }, byDeployment: [{ id: 'p1', name: 'nifty-atm-straddle (LIVE)', mode: 'LIVE', net: 3390, trades: 1 }, { id: 'p2', name: 'sensex-wide (PAPER)', mode: 'PAPER', net: 0, trades: 1 }] },
            labels: { expiry: 'expiry', gap: 'flat', vix: '12_14', event: 'none', shape: 'range', gapPct: 0.1, vixClose: 12.8 },
        },
        { day: '2026-12-05', dow: 'Sat', past: false, today: true, open: false, holiday: null, expiries: [], preExpiry: [], events: [] },
        {
            day: '2026-12-07', dow: 'Mon', past: false, today: false, open: true, holiday: null, expiries: [], preExpiry: ['NIFTY'], events: [{ id: 'rbi', kind: 'RBI', title: 'RBI policy', time: '10:00', tz: 'IST', assumed: false }],
            deployments: [{ i: 0, on: true, rule: 'normal', entry: '09:20', squareOff: '15:10' }, { i: 1, on: true, rule: 'normal', entry: '09:20', squareOff: '15:10' }], trading: 2, onExpiryTimes: 0,
        },
        {
            day: '2026-12-08', dow: 'Tue', past: false, today: false, open: true, holiday: null, expiries: [NIFTY_EXP], preExpiry: [], events: [],
            deployments: [{ i: 0, on: true, rule: 'expiry', entry: '10:30', squareOff: '15:10' }, { i: 1, on: false, why: 'not on Tue (entry weekdays Mon Wed Fri)' }], trading: 1, onExpiryTimes: 1,
        },
        { day: '2026-12-25', dow: 'Fri', past: false, today: false, open: false, holiday: 'Christmas', expiries: [], preExpiry: [], events: [] },
    ],
    nextExpiries: [{ symbol: 'NSE:NIFTY50-INDEX', index: 'NIFTY', next: { day: '2026-12-08', monthly: false, moved: false } }, { symbol: 'BSE:SENSEX-INDEX', index: 'SENSEX', next: { day: '2026-12-10', monthly: false, moved: true, movedFrom: 'Thu' } }],
    counts: { days: 92, open: 60, holidays: 2, expiries: 26, moved: 1, events: 3 },
    warnings: [], notes: ['Past days: P&L by exit day, quarantined trades left out.'],
};

describe('Calendar tab', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-05T06:00:00Z'));
        vi.clearAllMocks();
        axios.get.mockImplementation((url) => Promise.resolve({ data: /day-types/.test(url) ? { dimensions: DIMS } : CAL }));
    });
    afterEach(() => { vi.useRealTimers(); });

    it('asks for the three months around this one; the next expiries, a moved one marked', async () => {
        render(<CalendarTab />);
        await screen.findByRole('region', { name: 'Dec 2026' });
        const call = axios.get.mock.calls.find(([u]) => /multileg\/calendar/.test(u));
        expect(call[1].params).toMatchObject({ from: '2026-11-01', to: '2027-01-31', labels: 'NSE:NIFTY50-INDEX' });
        const next = screen.getByTestId('next-expiries');
        expect(within(next).getByText(/NIFTY Tue 8 Dec/)).toBeTruthy();
        expect(within(next).getByText(/SENSEX Thu 10 Dec \*/)).toBeTruthy();
    });

    it('a coming expiry day: who trades, on which times — the expiry-day times named', async () => {
        render(<CalendarTab />);
        fireEvent.click(await screen.findByRole('button', { name: /^Tue 8 Dec 2026/ }));
        const d = screen.getByTestId('calendar-day');
        expect(within(d).getByText(/NIFTY weekly expiry/)).toBeTruthy();
        expect(within(d).getByText(/1 of 2 ACTIVE deployment\(s\) trade this day, 1 on their expiry-day times/)).toBeTruthy();
        expect(within(d).getByText('expiry-day times')).toBeTruthy();
        expect(within(d).getByText('10:30 → 15:10')).toBeTruthy();
        expect(within(d).getByText(/not on Tue/)).toBeTruthy();
    });

    it('a past day: its P&L by deployment and its day type; a holiday is named', async () => {
        render(<CalendarTab />);
        fireEvent.click(await screen.findByRole('button', { name: /^Tue 1 Dec 2026/ }));
        const d = screen.getByTestId('calendar-day');
        expect(within(d).getByText(/Booked that day/)).toBeTruthy();
        expect(within(d).getAllByText('+₹3,390').length).toBeGreaterThan(0);
        const labels = within(d).getByTestId('calendar-day-labels');
        expect(within(labels).getByText('Range day')).toBeTruthy();
        expect(within(labels).getByText(/VIX \(previous close\) 12.80/)).toBeTruthy();
        expect(screen.getByRole('button', { name: /^Fri 25 Dec 2026 · closed: Christmas/ })).toBeTruthy();
    });
});
