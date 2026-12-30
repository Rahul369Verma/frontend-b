/**
 * Settings by day to expiry (dte_plan; user, 25-Dec-2026: "can have settings for each day"): the editor's rules and the
 * editor itself. Unset it is off and the settings are untouched; a row is a day or a range; an empty box is the every-day
 * value and is never sent; a wrong day or value is said in the server's words; the study's losing days are applied on a
 * press only, and never over a row a person wrote for part of them.
 */
import React, { useEffect, useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import axios from 'axios';
import DayPlanEditor from './DayPlanEditor.jsx';
import { planRows, readDay, withPlan, addRow, removeRow, setValue, columnsOf, valueProblem, rowWords, planWords, withoutLostDays, lostStillOn } from './dayPlanModel.js';
import { changeLine } from '../deploymentEditFormat.js';
import { trialValue } from '../paperTrialFormat.js';

vi.mock('axios');

// what GET /multileg/day-plan answers (backend dayRules.planFields, 31-Dec-2026)
const FIELDS = [
    { key: 'trade', unit: '', label: 'trade', entry: true, kind: 'switch', range: 'true or false' },
    { key: 'entry_time', unit: '', label: 'entry', entry: true, kind: 'time', range: 'a time HH:MM (24-hour)' },
    { key: 'square_off', unit: '', label: 'square-off', entry: false, kind: 'time', range: 'a time HH:MM (24-hour)' },
    { key: 'skip_gap_pct', unit: '%', label: 'no entry on a gap of', entry: true, kind: 'number', min: 0, max: 20, range: '0–20 (% of the previous close; 0 = trade every gap)' },
    { key: 'leg_sl_x', unit: '×', label: 'leg stop', entry: false, kind: 'number', above: 1, max: 10, range: 'a multiple above 1, at most 10 (a row cannot switch a stop off)' },
    { key: 'sl_x_credit', unit: '× credit', label: 'structure stop', entry: false, kind: 'number', above: 1, max: 10, range: 'a multiple above 1, at most 10 (a row cannot switch a stop off)' },
    { key: 'tp_pct_credit', unit: '% of credit', label: 'target', entry: false, kind: 'number', min: 0, max: 100, range: '0–100 (% of the credit; 0 = no target)' },
    { key: 'sl_pct_debit', unit: '% of debit', label: 'structure stop', entry: false, kind: 'number', min: 1, max: 100, range: '1–100 (% of the debit)' },
];
const stat = (n, net) => ({ n, net, avg: n ? Math.round(net / n) : null, t: 1, won: 50 });
const STUDY = {
    ok: true, structure: 'straddle', group: 'NIFTY', u: ['NIFTY'], chosenTo: '2025-06-30', settings: { entry: '11:00', leg_sl_x: 1.5, sl_x_credit: 1.5, tp_pct_credit: 20, square_off: '15:10', lots: 1 },
    rows: [
        { days: '0', label: 'the expiry day', chosen: stat(77, 600), judged: stat(74, 10500), few: false, lost: false },
        { days: '3', label: '3 days before expiry', chosen: stat(70, -7600), judged: stat(72, -13700), few: false, lost: true },
        { days: '5-9', label: '5–9 days before expiry', chosen: stat(4, -300), judged: stat(0, 0), few: true, lost: false },
    ],
    plan: { 3: { trade: false } }, verdict: { verdict: 'holds', diff: 144867, days: 1700 },
};
const BASE = { entry_time: '11:00', square_off: '15:10', leg_sl_x: 1.5, sl_x_credit: 1.5, tp_pct_credit: 20, lots: 2 };

describe('the plan as rows', () => {
    it('in day order, one it cannot read last; a new row must be a day no row covers', () => {
        expect(planRows({ '5+': { trade: false }, 0: { entry_time: '12:00' }, junk: {}, '2-4': null }).map((r) => r.days)).toEqual(['0', '2-4', '5+', 'junk']);
        expect(planRows(null)).toEqual([]);
        expect(planRows([1])).toEqual([]);
        expect(readDay(' 2 – 4 ')).toEqual({ days: '2-4' });
        expect(readDay('5+', { '2-4': {} })).toEqual({ days: '5+' });
        expect(readDay('3', { '2-4': {} }).error).toBe('3 days before expiry: 2–4 days before expiry already has a row');
        expect(readDay('1', { 1: {} }).error).toBe('the day before expiry already has a row');
        expect(readDay('tuesday').error).toMatch(/^“tuesday” is not a day to expiry\. Type a number of trading days/);
        expect(readDay('').error).toMatch(/^Type a number/);
    });

    it('an emptied value and the last removed row leave the settings as they were', () => {
        const p = withPlan(BASE, setValue(addRow({}, '0'), '0', 'leg_sl_x', 1.3));
        expect(p).toEqual({ ...BASE, dte_plan: { 0: { leg_sl_x: 1.3 } } });
        expect(setValue(p.dte_plan, '0', 'leg_sl_x', null)).toEqual({ 0: {} });
        expect(withPlan(p, removeRow(p.dte_plan, '0'))).toEqual(BASE);
        expect(BASE).not.toHaveProperty('dte_plan');
        expect(setValue({ 0: {} }, '0', 'tp_pct_credit', 0)).toEqual({ 0: { tp_pct_credit: 0 } });   // 0 = no target: a value, not an empty box
    });

    it('a column for when to trade, and for each stop or target in use', () => {
        expect(columnsOf(FIELDS, BASE).map((f) => f.key)).toEqual(['trade', 'entry_time', 'square_off', 'skip_gap_pct', 'leg_sl_x', 'sl_x_credit', 'tp_pct_credit']);
        expect(columnsOf(FIELDS, { dte_plan: { 0: { sl_pct_debit: 40 } } }).map((f) => f.key)).toContain('sl_pct_debit');
    });

    it('a number outside the range is said in the server’s words', () => {
        const leg = FIELDS[4], gap = FIELDS[3];
        expect([valueProblem(leg, 1), valueProblem(leg, 1.2), valueProblem(leg, 11), valueProblem(leg, null)]).toEqual([leg.range, null, leg.range, null]);
        expect([valueProblem(gap, 0), valueProblem(gap, -1)]).toEqual([null, gap.range]);
    });

    it('in words, the same on the card, in a save’s changes and on a PAPER trial', () => {
        const plan = { '3+': { trade: false, entry_time: '12:00' }, 0: { entry_time: '12:00', leg_sl_x: 1.3, tp_pct_credit: 0, skip_gap_pct: 0 }, 1: {} };
        const words = 'the expiry day: entry 12:00, every opening gap, leg stop 1.3×, no target; the day before expiry: the every-day settings; 3+ days before expiry: no trade';
        expect(planWords(plan)).toBe(words);
        expect(planWords({})).toBe(null);
        expect(rowWords({ skip_gap_pct: 1, sl_x_credit: 2, tp_pct_credit: 40, square_off: '14:30' })).toBe('square-off 14:30, no entry on a gap of 1%, structure stop 2× credit, target 40% of credit');
        expect(changeLine({ key: 'dte_plan', before: null, after: plan, appliesTo: 'the next entry' })).toBe(`dte_plan: off → (${words}) — the next entry`);
        expect(trialValue('dte_plan', plan)).toBe(`(${words})`);
        expect(trialValue('dte_plan', null)).toBe('off');
    });

    it('the study’s losing days: a row for the same days keeps its values, days another row covers are left and named', () => {
        expect(withoutLostDays(undefined, { 3: { trade: false } })).toEqual({ plan: { 3: { trade: false } }, kept: [] });
        expect(withoutLostDays({ 3: { entry_time: '12:00' }, '4+': { leg_sl_x: 1.3 } }, { 3: { trade: false }, '5-9': { trade: false } }))
            .toEqual({ plan: { 3: { entry_time: '12:00', trade: false }, '4+': { leg_sl_x: 1.3 } }, kept: ['5-9'] });
        // a row that takes no trade on them already: nothing to do, nothing to name
        expect(lostStillOn({ '3-4': { trade: false } }, { 3: {}, 4: {}, '5-9': {} })).toEqual(['5-9']);
        expect(withoutLostDays({ '3+': { trade: false } }, { 3: { trade: false }, '5-9': { trade: false } })).toEqual({ plan: { '3+': { trade: false } }, kept: [] });
        expect(lostStillOn({ '4-5': { trade: false } }, { '5-9': {} })).toEqual(['5-9']);
    });
});

let latest;
function Host({ start = BASE, ...props }) {
    const [params, setParams] = useState(start);
    useEffect(() => { latest = params; }, [params]);
    return <DayPlanEditor params={params} setParams={setParams} symbol="NSE:NIFTY50-INDEX" template="short_straddle" {...props} />;
}
const answer = (over = {}) => axios.get.mockResolvedValue({ data: { fields: FIELDS, maxDays: 60, intraday: true, study: STUDY, ...over } });

describe('the editor', () => {
    beforeEach(() => { vi.clearAllMocks(); answer(); });

    it('off by default and asks the server for this index and structure; nothing is written until a day is added', async () => {
        render(<Host />);
        expect(screen.getByTestId('day-plan-now').textContent).toMatch(/^Off \(the default\): every day uses the settings above/);
        await screen.findByRole('button', { name: 'The expiry day' });
        expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/multileg\/day-plan$/), expect.objectContaining({ params: { symbol: 'NSE:NIFTY50-INDEX', template: 'short_straddle' } }));
        expect(latest).toBe(BASE);
        expect(screen.queryByRole('table', { name: /day/i })).toBeNull();
    });

    it('a day gets its own values; an emptied box goes back to the every-day value; removing it puts everything back', async () => {
        render(<Host />);
        fireEvent.click(await screen.findByRole('button', { name: 'The expiry day' }));
        expect(latest.dte_plan).toEqual({ 0: {} });
        expect(screen.queryByRole('button', { name: 'The expiry day' })).toBeNull();     // it has its row now
        const leg = screen.getByLabelText('Leg stop (×), the expiry day');
        expect(leg.placeholder).toBe('1.5');
        expect(leg.title).toMatch(/^Empty: the every-day value \(1\.5\)/);
        fireEvent.change(leg, { target: { value: '1.3' } });
        fireEvent.change(screen.getByLabelText('Entry, the expiry day'), { target: { value: '12:00' } });
        expect(latest.dte_plan).toEqual({ 0: { leg_sl_x: 1.3, entry_time: '12:00' } });
        fireEvent.change(leg, { target: { value: '' } });
        expect(latest.dte_plan).toEqual({ 0: { entry_time: '12:00' } });
        fireEvent.change(leg, { target: { value: '0.9' } });
        expect(leg.getAttribute('aria-invalid')).toBe('true');
        expect(leg.title).toBe('Must be a multiple above 1, at most 10 (a row cannot switch a stop off)');
        fireEvent.click(screen.getByRole('button', { name: 'Remove the expiry day' }));
        expect(latest).toEqual(BASE);
        expect(latest).not.toHaveProperty('dte_plan');
    });

    it('a day off greys its other boxes and keeps their values; a range is typed; one already covered is refused in words', async () => {
        render(<Host start={{ ...BASE, dte_plan: { 3: { entry_time: '12:00' } } }} />);
        fireEvent.change(await screen.findByLabelText('Trade, 3 days before expiry'), { target: { value: 'no' } });
        expect(latest.dte_plan).toEqual({ 3: { entry_time: '12:00', trade: false } });
        expect(screen.getByLabelText('Entry, 3 days before expiry').disabled).toBe(true);
        fireEvent.change(screen.getByLabelText('Trade, 3 days before expiry'), { target: { value: 'yes' } });
        expect(latest.dte_plan).toEqual({ 3: { entry_time: '12:00' } });
        const other = screen.getByLabelText('Another day to expiry');
        fireEvent.change(other, { target: { value: '2-4' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add' }));
        expect(screen.getByRole('alert').textContent).toBe('2–4 days before expiry: 3 days before expiry already has a row');
        expect(latest.dte_plan).toEqual({ 3: { entry_time: '12:00' } });
        fireEvent.change(other, { target: { value: '5-9' } });
        fireEvent.keyDown(other, { key: 'Enter' });
        expect(Object.keys(latest.dte_plan)).toEqual(['3', '5-9']);
        expect(screen.queryByRole('alert')).toBeNull();
        expect(other.value).toBe('');
    });

    it('the study’s days, chosen and later, and its losing days switched off only on a press', async () => {
        render(<Host />);
        const study = await screen.findByTestId('day-plan-study');
        expect(study.textContent).toMatch(/What the study found for NIFTY, day by day · 1 kind of day lost/);
        const cells = within(study).getAllByRole('row').map((r) => r.textContent);
        expect(cells[2]).toMatch(/^3 days before expiry lost[−-]₹7,600 \/ 70[−-]₹13,700 \/ 72$/);
        expect(cells[3]).toMatch(/too few days to say.*—$/);
        expect(study.textContent).toMatch(/Straddle at 11:00, leg stop 1\.5×, structure stop 1\.5×, target 20%, square-off 15:10, 1 lot, after charges/);
        expect(study.textContent).toMatch(/\+₹1,44,867 on 1700 later index-days \(holds\)/);
        expect(latest).toBe(BASE);
        fireEvent.click(within(study).getByRole('button', { name: 'Switch those days off here' }));
        expect(latest.dte_plan).toEqual({ 3: { trade: false } });
        expect(within(study).getByRole('status').textContent).toBe('Switched off above. Backtest it, then save.');
        expect(within(study).queryByRole('button')).toBeNull();
    });

    it('days already without a trade are said, not offered again; such a day shows no empty boxes', async () => {
        render(<Host start={{ ...BASE, dte_plan: { '3-4': { trade: false } } }} />);
        const study = await screen.findByTestId('day-plan-study');
        expect(within(study).getByText('Those days take no trade here already.')).toBeTruthy();
        expect(within(study).queryByRole('button')).toBeNull();
        expect(screen.getByLabelText('Trade, 3–4 days before expiry').value).toBe('no');
        expect(screen.queryByLabelText('Entry, 3–4 days before expiry')).toBeNull();
    });

    it('says why the study is silent, that a held structure changes only its entry, and what the server could not answer', async () => {
        answer({ intraday: false, study: { ok: false, why: 'the study has not run yet' }, fields: FIELDS.filter((f) => f.entry) });
        const { unmount } = render(<Host start={{ entry_time: '09:20', dte_plan: { 0: { trade: false } } }} template="calendar_call" />);
        expect((await screen.findByTestId('day-plan-study')).textContent).toMatch(/says nothing here: the study has not run yet/);
        expect(screen.getByText(/held over days, so a day may only change its entry/)).toBeTruthy();
        expect(screen.queryByLabelText(/^Square-off/)).toBeNull();
        unmount();
        axios.get.mockRejectedValue(Object.assign(new Error('x'), { response: { data: { error: 'the database did not answer' } } }));
        render(<Host start={{ ...BASE, dte_plan: { 0: { entry_time: '12:00' } } }} />);
        expect((await screen.findByRole('alert')).textContent).toMatch(/could not be read: the database did not answer/);
        expect(screen.getByText(/The expiry day: entry 12:00/)).toBeTruthy();        // the plan in force is still shown
    });

    it('Delta lists an expiry every day: nothing to set, and a plan carried over says it is not used', () => {
        const { container, unmount } = render(<Host symbol="DELTA:BTCUSD" />);
        expect(container.textContent).toBe('');
        expect(axios.get).not.toHaveBeenCalled();
        unmount();
        render(<Host symbol="DELTA:BTCUSD" start={{ ...BASE, dte_plan: { 0: { trade: false } } }} />);
        expect(screen.getByText(/Not used on Delta/)).toBeTruthy();
    });
});
