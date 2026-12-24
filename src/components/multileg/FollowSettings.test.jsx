/**
 * The leg-stop follow's settings on the page (23-Dec-2026): each trigger's booked exit shows its value and whether
 * it is the default or yours; any target / stop / time limit shows what it made before it is saved; the study's best
 * has "Use this" (a click, never applied by itself) and the first-half pick says how it did on the unseen second
 * half; a save goes to the server and its refusal is shown in the server's words; read-only without the right.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const SETTINGS = {
    settings: { booked: { 'x1.2': 'tp15|sl—|eod', 'x1.4': 'tp—|sl20|eod', stop: 'tp15|sl—|eod' }, capital: 100000 },
    set: { booked: ['x1.4'], capital: false },
    defaults: { booked: 'tp15|sl—|eod', capital: 100000, bookedLabel: '+15% target · no stop · to 15:10' },
    capitalRange: { min: 10000, max: 10000000 },
    grid: { tp: [0.05, 0.1, 0.15, 0.2, 0.3, 0.5, null], sl: [0.1, 0.15, 0.2, 0.25, null], maxMin: [5, 10, 15, 30, 60, null] },
    triggers: {
        'x1.2': { key: 'tp15|sl—|eod', label: '+15% target · no stop · to 15:10', yours: false, study: null, live: { grid: {} } },
        'x1.4': {
            key: 'tp—|sl20|eod', label: 'no target · −20% stop · to 15:10', yours: true,
            study: {
                best: [{ key: 'tp—|sl—|eod', label: 'no target · no stop · to 15:10', all: { n: 400, avg: 829, win: 0.42 }, A: { n: 190, avg: 502 }, B: { n: 210, avg: 1070 }, control: -237,
                    verdict: { key: 'worth-testing', text: 'made money in both halves and beat buying with no trigger: worth testing more (still PAPER)' } }],
                pick: { key: 'tp—|sl—|60m', label: 'no target · no stop · max 60 min', A: { n: 190, avg: 610 }, B: { n: 210, avg: -40 } },
                grid: { 'tp—|sl20|eod': [400, 930, 0.4, 481, 190, 1260, 210], 'tp—|sl—|eod': [400, 829, 0.42, 502, 190, 1070, 210], 'tp20|sl—|eod': [400, 120, 0.55, 90, 190, 150, 210] },
            },
            live: { grid: { 'tp—|sl20|eod': [12, 310, 0.5], 'tp20|sl—|eod': [12, -45, 0.58] } },
        },
        stop: { key: 'tp15|sl—|eod', label: '+15% target · no stop · to 15:10', yours: false, study: null, live: { grid: {} } },
    },
    liveSince: '2026-11-23',
    changes: [{ at: '2026-12-23T11:00:00.000Z', what: 'booked x1.4', from: 'tp15|sl—|eod', to: 'tp—|sl20|eod' }],
    study: { ranAt: '2026-12-16T12:00:00Z', from: '2026-09-15', to: '2026-12-17', days: 57, halves: { A: '2026-09-15 → before 2026-11-04', B: '2026-11-04 → 2026-12-17' }, ranWith: null },
    engineRunning: true, enabled: true,
};

vi.mock('axios', () => {
    const get = vi.fn(() => Promise.resolve({ data: SETTINGS }));
    const put = vi.fn((url, body) => (body.booked?.stop === 'tp12|sl—|eod'
        ? Promise.reject({ response: { data: { error: "'tp12|sl—|eod' is not an exit of the grid" } } })
        : Promise.resolve({ data: { ok: true, changed: [{ what: Object.keys(body.booked || {}).map((k) => `booked ${k}`)[0] || 'capital' }] } })));
    const api = { get, put, post: vi.fn(), patch: vi.fn(), delete: vi.fn(), defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } } };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});

import axios from 'axios';
import FollowSettings, { FollowSettingsView } from './FollowSettings.jsx';
import { keyOfParts, partsOfKey, gridCell, bookedLabelOf, bookedSummaryLabel, roleWords, pfText } from './legStopFollowFormat.js';

describe('legStopFollowFormat — the setting\'s helpers', () => {
    it('builds a grid key from its parts and back, as the backend\'s keyOfSpec', () => {
        expect(keyOfParts({ tp: 0.15 })).toBe('tp15|sl—|eod');
        expect(keyOfParts({ sl: 0.25, maxMin: 60 })).toBe('tp—|sl25|60m');
        expect(partsOfKey('tp—|sl25|60m')).toEqual({ tp: null, sl: 0.25, maxMin: 60 });
        for (const tp of SETTINGS.grid.tp) for (const sl of SETTINGS.grid.sl) for (const maxMin of SETTINGS.grid.maxMin) {
            const k = keyOfParts({ tp, sl, maxMin });
            expect(keyOfParts(partsOfKey(k))).toBe(k);
        }
        expect(gridCell([400, 930, 0.4, 481, 190, 1260, 210])).toEqual({ all: { n: 400, avg: 930, win: 0.4 }, A: { n: 190, avg: 481 }, B: { n: 210, avg: 1260 } });
        expect(gridCell(null)).toBe(null);
    });

    it('labels each trigger\'s booked exit from the rule, and the old single exit when the server sent none', () => {
        const rule = { bookedExit: 'tp15', exits: { tp15: '+15% target (else 15:10)' }, triggers: [{ key: 'x1.4' }, { key: 'stop' }] };
        expect(bookedLabelOf(rule, 'stop')).toBe('+15% target (else 15:10)');
        expect(bookedSummaryLabel(rule)).toBe('+15% target (else 15:10)');
        const set = { ...rule, booked: { 'x1.4': { key: 'tp—|sl20|eod', label: 'no target · −20% stop · to 15:10' }, stop: { key: 'tp15|sl—|eod', label: '+15% target · no stop · to 15:10' } } };
        expect(bookedLabelOf(set, 'x1.4')).toBe('no target · −20% stop · to 15:10');
        expect(bookedSummaryLabel(set)).toBe('the exit set for each trigger');
        expect(roleWords(['asBooked'])).toEqual(['as booked']);
        expect(roleWords(['setting', 'tp15', 'best1'])).toEqual(['your setting', 'best']);
        expect(pfText({ profitFactor: null, grossProfit: 500 })).toBe('∞');
        expect(pfText({ profitFactor: 1.234 })).toBe('1.23');
        expect(pfText(null)).toBe('—');
    });
});

describe('FollowSettingsView', () => {
    it('shows each trigger\'s exit now and whether it is the default or yours', () => {
        render(<FollowSettingsView data={SETTINGS} onSave={vi.fn()} />);
        expect(screen.getByTestId('follow-setting-x1.4-now').textContent).toBe('no target · −20% stop · to 15:10');
        expect(within(screen.getByTestId('follow-setting-x1.4')).getByText('yours')).toBeTruthy();
        expect(within(screen.getByTestId('follow-setting-stop')).getByText('default')).toBeTruthy();
        expect(screen.getByTestId('follow-setting-x1.4-made').textContent).toMatch(/past data \+₹930 a buy · 40% win · 400 buys \(1st half \+₹481 · 2nd half \+₹1,260\) · new paper buys \+₹310 a buy · 50% win · 12 buys/);
        expect(screen.getByTestId('follow-setting-stop-made').textContent).toMatch(/no study yet/);
    });

    it('shows what a choice made before it is saved, and saves only on a click', async () => {
        const onSave = vi.fn(async () => ({ ok: true }));
        render(<FollowSettingsView data={SETTINGS} onSave={onSave} />);
        const card = screen.getByTestId('follow-setting-x1.4');
        fireEvent.change(within(card).getByLabelText('Target'), { target: { value: '0.2' } });
        fireEvent.change(within(card).getByLabelText('Stop'), { target: { value: '' } });
        expect(screen.getByTestId('follow-setting-x1.4-made').textContent).toMatch(/What \+20% target · no stop · to 15:10 made: past data \+₹120 a buy · 55% win · 400 buys .*new paper buys -₹45 a buy · 58% win · 12 buys/);
        expect(onSave).not.toHaveBeenCalled();
        fireEvent.click(within(card).getByRole('button', { name: /Save: \+20% target · no stop · to 15:10/ }));
        await waitFor(() => expect(onSave).toHaveBeenCalledWith('x1.4', { booked: { 'x1.4': 'tp20|sl—|eod' } }));
    });

    it('"Use this" picks the study\'s best for the trigger (saved on a click), and the first-half pick says how it did on the second', async () => {
        const onSave = vi.fn(async () => ({ ok: true }));
        render(<FollowSettingsView data={SETTINGS} onSave={onSave} />);
        const best = screen.getByTestId('follow-setting-x1.4-best');
        expect(best.textContent).toMatch(/no target · no stop · to 15:10: \+₹829 a buy · 42% win · 400 buys · 1st half \+₹502 · 2nd half \+₹1,070 · no-trigger buy -₹237/);
        expect(screen.getByTestId('follow-pick-check').textContent).toMatch(/Picked on the 1st half alone: no target · no stop · max 60 min \(\+₹610 a buy over 190\)\. On the 2nd half, which it never saw: -₹40 a buy over 210: it did not hold up/);
        fireEvent.click(within(best).getByRole('button', { name: /Use no target · no stop · to 15:10/ }));
        expect(onSave).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: /Save: no target · no stop · to 15:10/ }));
        await waitFor(() => expect(onSave).toHaveBeenCalledWith('x1.4', { booked: { 'x1.4': 'tp—|sl—|eod' } }));
    });

    it('goes back to the default with null, and shows a refusal in the server\'s words', async () => {
        const onSave = vi.fn(async (what, patch) => (patch.booked?.['x1.4'] === null ? { ok: true } : { ok: false, error: 'capital must be whole rupees from 10000 to 10000000' }));
        render(<FollowSettingsView data={SETTINGS} onSave={onSave} />);
        fireEvent.click(within(screen.getByTestId('follow-setting-x1.4')).getByRole('button', { name: 'Back to default' }));
        await waitFor(() => expect(onSave).toHaveBeenCalledWith('x1.4', { booked: { 'x1.4': null } }));
        const cap = screen.getByTestId('follow-setting-capital');
        expect(within(cap).getByText('default')).toBeTruthy();
        fireEvent.change(within(cap).getByLabelText('Capital in rupees'), { target: { value: '500' } });
        fireEvent.click(within(cap).getByRole('button', { name: 'Save' }));
        expect((await screen.findByTestId('follow-setting-capital-error')).textContent).toBe('Not saved: capital must be whole rupees from 10000 to 10000000');
        expect(onSave).toHaveBeenLastCalledWith('capital', { capital: 500 });
    });

    it('lists the last changes with their times, in words', () => {
        render(<FollowSettingsView data={SETTINGS} onSave={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /Last changes \(1\)/ }));
        expect(screen.getByTestId('follow-settings-changes').textContent).toMatch(/booked at, x1\.4: \+15% target · no stop · to 15:10 → no target · −20% stop · to 15:10/);
    });

    it('is read-only without the right to change it, and says where a change applies', () => {
        render(<FollowSettingsView data={{ ...SETTINGS, engineRunning: false }} canEdit={false} onSave={vi.fn()} />);
        expect(screen.getByText(/Only an admin can change these settings/)).toBeTruthy();
        expect(screen.getByText(/This server does not run the multileg engine/)).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Use / })).toBe(null);
        expect(screen.queryByRole('button', { name: 'Back to default' })).toBe(null);
        expect(within(screen.getByTestId('follow-setting-x1.4')).getByLabelText('Target').disabled).toBe(true);
    });
});

describe('FollowSettings (with the server)', () => {
    beforeEach(() => { axios.get.mockClear(); axios.put.mockClear(); });

    it('reads the settings, saves a change through the API and reads them again', async () => {
        const onSaved = vi.fn();
        render(<FollowSettings onSaved={onSaved} />);
        expect((await screen.findByTestId('follow-setting-x1.4-now')).textContent).toBe('no target · −20% stop · to 15:10');
        expect(axios.get.mock.calls[0][0]).toMatch(/\/multileg\/follows\/settings$/);
        const card = screen.getByTestId('follow-setting-stop');
        fireEvent.change(within(card).getByLabelText('Time limit'), { target: { value: '60' } });
        fireEvent.click(within(card).getByRole('button', { name: /Save: \+15% target · no stop · max 60 min/ }));
        await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/multileg\/follows\/settings$/), { booked: { stop: 'tp15|sl—|60m' } }));
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(axios.get.mock.calls.length).toBe(2);
    });

    it('shows the server\'s refusal and changes nothing', async () => {
        render(<FollowSettingsView data={SETTINGS} onSave={async (what, patch) => {
            try { await axios.put('/api/multileg/follows/settings', patch); return { ok: true }; } catch (e) { return { ok: false, error: e.response.data.error }; }
        }} />);
        const card = screen.getByTestId('follow-setting-stop');
        // a key the grid does not have can only come from a hand-made request: the server refuses it in its words
        fireEvent.change(within(card).getByLabelText('Target'), { target: { value: '0.1' } });
        axios.put.mockImplementationOnce(() => Promise.reject({ response: { data: { error: "'tp10|sl—|eod' is not an exit of the grid" } } }));
        fireEvent.click(within(card).getByRole('button', { name: /Save:/ }));
        expect((await screen.findByTestId('follow-setting-stop-error')).textContent).toBe("Not saved: 'tp10|sl—|eod' is not an exit of the grid");
    });
});
