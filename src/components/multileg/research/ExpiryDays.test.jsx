/**
 * Multi-Leg → Research, "Each day before expiry on its own" (kind expiry-days; user, 25-Dec-2026: "analyze each day
 * separately … find best timings and the best conditions and the best SLs for each day"), on a real run's numbers. The
 * card says whether using it helped on later days, every way to use it, the same choice at other dates, and each day's
 * timings, stops, targets and conditions; its big day tables are read only when opened; another study is written down
 * from the form with only what was changed.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import ResearchTab from '../ResearchTab.jsx';
import { experimentDraftErrors, draftToBody } from '../researchModel.js';
import { EXPIRY_DAYS } from './expiryDays.fixture.js';
import { axisRows, dayRows, groupNames, settingsRows, draftOf, paramsOf, draftErrors } from './expiryDaysModel.js';

vi.mock('axios');

const R = EXPIRY_DAYS.result, D = R.defaults;
const WAYS = R.structures[0].ways.filter((w) => w.key !== 'live').map((w) => ({ key: w.key, label: w.label }));
// the list as the server sends it: the day tables left out
const LISTED = { ...EXPIRY_DAYS, result: { ...R, tablesLeftOut: true, structures: R.structures.map((s) => { const o = { ...s }; delete o.tables; return o; }) } };
const LIST = { experiments: [LISTED], rules: {}, forms: { 'expiry-days': { defaults: D, ways: WAYS } } };
const text = (el) => el.textContent.replace(/[−–]/g, '-');

describe('the study in rows', () => {
    it('its groups and days; a setting’s values with today’s, the best on the chosen days, and whether it held', () => {
        expect(groupNames(R.structures[0])).toEqual(['weekly contracts', 'NIFTY']);
        expect(groupNames(undefined)).toEqual([]);
        const [day0] = dayRows(R.structures[0], 'weekly contracts');
        const entry = axisRows(day0, 'entry', R.settings.live);
        expect(entry.map((x) => [x.value, x.today, x.best, x.held])).toEqual([['11:00', true, false, null], ['12:00', false, true, true]]);
        // today's value is also the best: there is nothing to have held
        expect(axisRows(day0, 'leg_sl_x', R.settings.live).map((x) => [x.value, x.best, x.held])).toEqual([[1.3, false, null], [1.5, true, null]]);
        const day3 = dayRows(R.structures[0], 'NIFTY')[1];
        expect(axisRows(day3, 'leg_sl_x', R.settings.live)[0]).toMatchObject({ value: 1.3, best: true, held: false });   // the tighter stop's gain did not last
    });

    it('every setting it ran with, yours or the default', () => {
        const rows = settingsRows(R.settings, D);
        const at = (k) => rows.find((x) => x.key === k);
        expect(at('from')).toMatchObject({ value: '2025-06-02', yours: true });
        expect(at('leg_sl_x')).toMatchObject({ value: '1.2, 1.3, 1.5, 1.75, 2, 3', yours: false });
        expect(at('live').value).toBe('entry time 11:00, leg stop 1.5×, structure stop 1.5×, target 20%');
        expect(at('structures')).toMatchObject({ value: 'straddle, strangle', yours: false });
        expect(settingsRows(R.settings, null).some((x) => x.yours)).toBe(false);        // unknown defaults claim nothing
    });

    it('a new study: only what differs from the server’s defaults is saved, "none" is no stop, and wrong text is named', () => {
        const f = draftOf(D);
        expect(paramsOf(f, D)).toEqual({ indices: D.indices, from: '2024-01-01' });
        const g = { ...f, indices: ['NIFTY'], sl_x_credit: '1.5, none', liveSl: '', judge: 'plan', skip_gap_pct: '', cuts: '' };
        expect(paramsOf(g, D)).toEqual({ indices: ['NIFTY'], from: '2024-01-01', sl_x_credit: [1.5, null], live: { ...D.live, sl_x_credit: null }, judge: 'plan', skip_gap_pct: null, cuts: [] });
        expect(draftErrors(f, '2025-06-30')).toEqual([]);
        expect(draftErrors({ ...f, indices: [], leg_sl_x: '1.3, wide', entries: '' }, '2023-01-01')).toEqual([
            'at least one index', 'a "chosen on" end after the first day studied', 'leg stops as numbers with commas (or "none")', 'at least one entry time']);
        expect(draftErrors(null)).toHaveLength(1);
        const d = { kind: 'expiry-days', title: 'NIFTY only', key: 'nifty-only', chosenTo: '2025-06-30', days: { ...f, indices: ['NIFTY'] } };
        expect(experimentDraftErrors(d)).toEqual([]);
        expect(draftToBody(d, null, LIST.forms['expiry-days'])).toMatchObject({
            key: 'nifty-only', kind: 'expiry-days', chosenOn: { from: null, to: '2025-06-30' }, params: { indices: ['NIFTY'], from: '2024-01-01' },
            rule: "straddle: today's settings, only on the days to expiry that earned, against 11:00, leg stop 1.5×, structure stop 1.5×, target 20% every day (NIFTY; 1 lot, after charges).",
        });
    });
});

describe('the study on the page', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();       // the page remembers which panels were unfolded
        axios.get.mockImplementation((url) => Promise.resolve({ data: /multileg\/deployments/.test(url) ? { deployments: [] } : /experiments\/expiry-days$/.test(url) ? EXPIRY_DAYS : LIST }));
        axios.post.mockResolvedValue({ data: { ok: true } });
    });
    const result = async () => within(await screen.findByTestId('experiment-expiry-days')).getByTestId('expiry-days-result');
    const tablesRead = () => axios.get.mock.calls.filter(([u]) => /experiments\/expiry-days$/.test(u)).length;
    const open = (el) => { el.open = true; fireEvent(el, new Event('toggle')); };

    it('whether leaving out the days that lost helped later, against every other way and at other dates', async () => {
        render(<ResearchTab />);
        const card = await result();
        expect(text(card)).toMatch(/1741 index-days \(NIFTY, SENSEX, BANKNIFTY, FINNIFTY, MIDCPNIFTY\)/);
        expect(text(card)).toMatch(/Difference\+₹1,04,346/);
        expect(text(card)).toMatch(/Days better \/ worse175 \/ 219/);
        const ways = within(card).getByTestId('expiry-days-ways');
        const rows = within(ways).getAllByRole('row').map(text);
        expect(rows[1]).toMatch(/^Today's settings, every day\+₹53,630.*-₹1,06,086.*—$/);
        expect(rows[2]).toMatch(/only on the days to expiry that earned the verdict\+₹1,50,228.*-₹1,740.*\+₹1,04,346$/);
        expect(rows[4]).toMatch(/^A plan: each day to expiry its own combination.*\+₹60,845$/);
        const cuts = within(within(card).getByTestId('expiry-days-cuts')).getAllByRole('row').map(text);
        expect(cuts).toHaveLength(3);
        expect(cuts[0]).toMatch(/Only days that earned, - today's.*One better setting, - today's.*A plan by day, - today's/);
        expect(cuts[1]).toMatch(/725 \/ 1015/);
        // the other structure has its own table and no verdict of its own
        fireEvent.click(within(card).getByRole('button', { name: 'Strangle' }));
        const other = within(within(card).getByTestId('expiry-days-ways')).getAllByRole('row').map(text);
        expect(other[2]).toMatch(/\+₹77,218.*-₹24,567.*—$/);
        expect(within(card).getByTestId('expiry-days-skipped').textContent).toMatch(/Left out: 213/);
        expect(within(card).getByTestId('expiry-days-settings').textContent).toMatch(/From 2025-06-02 · yours.*Lots 1 · default/);
    });

    it('the day tables are read when they are opened, once; a day shows its timings, stops, targets and conditions', async () => {
        render(<ResearchTab />);
        const card = await result();
        expect(tablesRead()).toBe(0);
        const tables = within(card).getByTestId('expiry-days-tables');
        open(tables);
        const detail = await within(tables).findByTestId('expiry-days-detail');
        expect(tablesRead()).toBe(1);
        expect(text(detail)).toMatch(/^The expiry day\. Mean ₹ a day for each value/);
        expect(text(detail)).toMatch(/Best together on the chosen days: entry time 11:00, leg stop 2×, structure stop 2×, target none \(\+₹77,245, then -₹23,499 later, better than 12% of all combinations there\)/);
        expect(text(detail)).toMatch(/12:00 best chosen held later\+₹367\+₹182/);
        expect(text(detail)).toMatch(/Condition at the entry/);
        fireEvent.click(within(tables).getByRole('button', { name: '3 days before expiry' }));
        expect(text(within(tables).getByTestId('expiry-days-detail'))).toMatch(/^3 days before expiry\./);
        fireEvent.click(within(tables).getByRole('button', { name: 'NIFTY' }));
        expect(text(within(tables).getByTestId('expiry-days-detail'))).toMatch(/1\.3× best chosen did not hold/);
        tables.open = false; fireEvent(tables, new Event('toggle')); open(tables);
        expect(tablesRead()).toBe(1);
    });

    it('a read that fails says so', async () => {
        axios.get.mockImplementation((url) => (/experiments\/expiry-days$/.test(url) ? Promise.reject(Object.assign(new Error('x'), { response: { data: { error: 'the database did not answer' } } })) : Promise.resolve({ data: /deployments/.test(url) ? { deployments: [] } : LIST })));
        render(<ResearchTab />);
        const tables = within(await result()).getByTestId('expiry-days-tables');
        open(tables);
        expect((await within(tables).findByRole('alert')).textContent).toBe('The day tables could not be read: the database did not answer');
    });

    it('another study from the form, with only what was changed', async () => {
        render(<ResearchTab />);
        await result();
        fireEvent.click(screen.getByRole('button', { name: 'New experiment' }));
        const form = await screen.findByTestId('research-new');
        fireEvent.change(within(form).getByLabelText('Kind'), { target: { value: 'expiry-days' } });
        const days = within(form).getByTestId('research-new-days');
        for (const u of ['SENSEX', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY']) fireEvent.click(within(days).getByLabelText(u));
        fireEvent.change(within(days).getByLabelText('Leg stops ×'), { target: { value: '1.3, 1.5' } });
        fireEvent.change(within(days).getByLabelText('Judge this way of using it'), { target: { value: 'plan' } });
        fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'NIFTY by day' } });
        fireEvent.change(within(form).getByLabelText(/Chosen on: to/), { target: { value: '2025-06-30' } });
        fireEvent.click(within(form).getByRole('button', { name: /Save experiment/ }));
        await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/research\/experiments$/), expect.objectContaining({
            key: 'nifty-by-day', kind: 'expiry-days', chosenOn: { from: null, to: '2025-06-30' }, params: { indices: ['NIFTY'], from: '2024-01-01', leg_sl_x: [1.3, 1.5], judge: 'plan' },
        }), expect.anything()));
    });

    it('a server without the study does not offer it', async () => {
        axios.get.mockImplementation((url) => Promise.resolve({ data: /deployments/.test(url) ? { deployments: [] } : { experiments: [], rules: {} } }));
        render(<ResearchTab />);
        fireEvent.click(await screen.findByRole('button', { name: 'New experiment' }));
        const form = await screen.findByTestId('research-new');
        expect([...within(form).getByLabelText('Kind').options].map((o) => o.value)).not.toContain('expiry-days');
    });
});
