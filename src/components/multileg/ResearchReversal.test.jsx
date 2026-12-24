/**
 * Multi-Leg → Research, "Good mornings that give it back: book, trail or hold?" (kind reversal-patterns; user
 * 22/23-Dec-2026: "turn this into research page that re-runs"). The card shows the verdict against holding, the rule
 * picked on the chosen days, the rules table, the base rates, the features, every day left out with its reason and
 * every setting it ran with (default or yours); a variant is written down from the New experiment form.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import axios from 'axios';
import ResearchTab from './ResearchTab.jsx';
import { experimentDraftErrors, draftToBody, reversalSettingsRows } from './researchModel.js';

vi.mock('axios');

const SETTINGS = {
    indices: ['NIFTY', 'BANKNIFTY'], from: '2023-01-01', to: null, entry: '09:20', end: '15:10', lots: 2, goodPct: 25, givePct: 70,
    checks: ['10:00', '12:30', '14:30'], bookAt: [10, 20, 30], trail: [[30, 70], [40, 50]], closeAt: ['12:00', '14:30'], entries: ['10:30'],
    featureFrom: '11:00', featureTo: '14:00', featurePct: 10, shuffles: 1000,
};
const REVERSAL = {
    key: 'reversal-patterns', title: 'Good mornings that give it back: book, trail or hold?', kind: 'reversal-patterns', status: 'active', schedule: 'weekly', seeded: true,
    question: 'When the straddle is well in profit by midday, how often is it given back?', rule: 'The best rule on the chosen days against holding.',
    params: { indices: ['NIFTY', 'BANKNIFTY'], lots: 2 },
    chosenOn: { from: '2023-01-01', to: '2025-06-30' }, judgedOn: { from: '2025-07-01', to: '2026-12-21' },
    verdict: 'fails', verdictWhy: 'No rule beat holding even on the chosen days (the best, "trail 40% → keep 50%", −₹72,988). On 1670 index-days it never saw it made ₹22,465 less than holding. Holding stays.',
    lastRunAt: '2026-12-23T22:10:00Z', nextRunAt: '2026-12-26T03:30:00Z', runCount: 1,
    runs: [{ at: '2026-12-23T22:10:00Z', trigger: 'manual', verdict: 'fails', why: 'Holding stays.', judgedOn: { from: '2025-07-01', to: '2026-12-21' }, summary: { days: 1670, ruleNet: 258546, baseNet: 281011, diff: -22465, won: 32, lost: 41, rule: 'trail 40% → keep 50%' } }],
    result: {
        settings: SETTINGS, window: { from: '2023-01-01', to: '2026-12-22', days: 4379, skipped: 576 }, pick: 'trail 40% → keep 50%',
        judged: { days: 1670, ruleNet: 258546, baseNet: 281011, diff: -22465, won: 32, lost: 41, same: 1597, minDays: 20, unjudged: 0 },
        inSample: { days: 2709, ruleNet: 1000, baseNet: 73988, diff: -72988, won: 46, lost: 66 },
        rules: [
            { name: 'book half at 10%', chosen: { diff: -312734, better: 359, worse: 879 }, judged: { diff: -75432, better: 184, worse: 269, expiryDiff: -114828 } },
            { name: 'trail 40% → keep 50%', chosen: { diff: -72988, better: 46, worse: 66 }, judged: { diff: -22465, better: 32, worse: 41, expiryDiff: -22465 } },
        ],
        baseRates: [
            { window: 'chosen', u: 'all', days: 2709, good: 476, gaveBack: 92, share: 0.193, meanEnd: 0.0097 },
            { window: 'judged', u: 'all', kind: 'expiry', days: 197, good: 155, gaveBack: 53, share: 0.342, meanEnd: 0.1101 },
        ],
        holding: [{ check: '12:30', window: 'judged', n10: 245, rest10: 0.0121, gaveHalf10: 0.233, n25: 89, rest25: 0.0041, gaveHalf25: 0.27 }],
        features: [
            { key: 'dte', label: 'days to expiry', nChosen: 1128, icChosen: -0.263, p: 0.001, nJudged: 417, icJudged: -0.187, sameSign: true },
            { key: 'pcr', label: 'put/call OI near the money', nChosen: 1128, icChosen: -0.002, p: 0.941, nJudged: 417, icJudged: 0.025, sameSign: false },
        ],
        entryTimes: [{ entry: '09:20', chosen_expiry: { days: 508, mean: 130, worst5: -17672 }, chosen_other: { days: 2201, mean: 314 }, judged_expiry: { days: 197, mean: 2396, worst5: -21497 }, judged_other: { days: 1473, mean: -130 } }],
        reversals: [{ u: 'NIFTY', day: '2026-06-23', kind: 'expiry', best: 0.3574, end: -1.98, gaveBack: 2.3374, hold: -22602, rule: -22602 }],
        skipped: [{ u: 'NIFTY', why: 'no stored … contract traded that day: an exchange holiday (the holiday table lists 2026\'s only) or a day missing from the store', example: '2023-01-26: no stored 2023-01-26 contract traded that day', n: 47, last: '2025-12-25' }],
        coverage: [{ u: 'NIFTY', days: 962, first: '2023-01-02', last: '2026-12-21', shifted: 1 }],
    },
};
const DATA = { experiments: [REVERSAL], status: { scheduled: true, running: null, lastSkip: null }, guard: { ok: true }, rules: { reversal: 'reversal-patterns: …' } };

describe('reversal-patterns helpers', () => {
    it('what the form still needs, the body the server gets', () => {
        const d = {
            kind: 'reversal-patterns', title: 'Bank Nifty only', key: 'bank-nifty-only', chosenTo: '2025-06-30',
            revIndices: ['BANKNIFTY'], revFrom: '2024-01-01', revEntry: '09:20', revEnd: '15:10', revLots: '4', revGood: '30', revGive: '60',
        };
        expect(experimentDraftErrors(d)).toEqual([]);
        expect(experimentDraftErrors({ ...d, revIndices: [] })).toContain('at least one index');
        expect(experimentDraftErrors({ ...d, revLots: '1' })).toContain('2–50 lots ("book half" books half of them)');
        expect(experimentDraftErrors({ ...d, revEnd: '09:00' })).toContain('an entry before the end');
        expect(experimentDraftErrors({ ...d, chosenTo: '2023-06-30' })).toContain('a "chosen on" end after the first day studied');
        const b = draftToBody(d);
        expect(b.params).toEqual({ indices: ['BANKNIFTY'], from: '2024-01-01', entry: '09:20', end: '15:10', lots: 4, goodPct: 30, givePct: 60 });
        expect(b.rule).toMatch(/against holding the 09:20 straddle to 15:10 \(BANKNIFTY; 4 lots, after charges\)/);
    });

    it('each setting the run used, marked yours (the experiment set it) or the server\'s default', () => {
        const rows = reversalSettingsRows(SETTINGS, { indices: ['NIFTY', 'BANKNIFTY'], lots: 2 });
        const by = Object.fromEntries(rows.map((x) => [x.key, x]));
        expect(by.lots).toMatchObject({ value: '2', yours: true });
        expect(by.entry).toMatchObject({ value: '09:20', yours: false });
        expect(by.to.value).toBe('yesterday');
        expect(by.trail.value).toBe('30%→70%, 40%→50%');
        expect(by.goodPct.value).toBe('25%');
        // with the server's defaults saved beside the result: yours only where the value differs from them, so the
        // seeded experiment, which writes the defaults down unchanged, reads "default" (23-Dec-2026, the real page)
        const DEFAULTS = { ...SETTINGS, indices: ['SENSEX', 'NIFTY', 'BANKNIFTY'], lots: 2 };
        const withDefaults = Object.fromEntries(reversalSettingsRows(SETTINGS, { indices: ['NIFTY', 'BANKNIFTY'], lots: 2, entry: '09:20' }, DEFAULTS).map((x) => [x.key, x]));
        expect(withDefaults.lots.yours).toBe(false);        // written down, the same as the default
        expect(withDefaults.entry.yours).toBe(false);
        expect(withDefaults.indices.yours).toBe(true);      // two indices of the default three
        expect(withDefaults.to.yours).toBe(false);          // unset on both: up to yesterday
        expect(reversalSettingsRows({ ...SETTINGS, indices: ['NIFTY', 'BANKNIFTY'] }, {}, { ...SETTINGS, indices: ['BANKNIFTY', 'NIFTY'] }).find((x) => x.key === 'indices').yours).toBe(false);   // the order is not a change
    });
});

describe('Research tab: the reversal study', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        axios.get.mockImplementation((url) => Promise.resolve({ data: /multileg\/deployments/.test(url) ? { deployments: [] } : DATA }));
        axios.post.mockResolvedValue({ data: { started: true, key: 'reversal-patterns' } });
    });

    it('the verdict against holding, the picked rule, the rules, base rates, features, days left out and the settings it ran with', async () => {
        render(<ResearchTab />);
        const card = await screen.findByTestId('experiment-reversal-patterns');
        expect(screen.getByText('book, trail or hold')).toBeTruthy();   // the kind, in the card's header
        expect(within(card).getAllByText(/Holding stays/).length).toBeGreaterThan(0);
        const result = within(card).getByTestId('reversal-result');
        expect(within(result).getByText(/4379 index-days/)).toBeTruthy();
        expect(within(result).getAllByText(/^[−-]₹22,465$/).length).toBeGreaterThan(0);   // the judged difference
        const rules = within(result).getByTestId('reversal-rules');
        expect(within(rules).getByText('picked')).toBeTruthy();
        expect(within(rules).getByText('book half at 10%')).toBeTruthy();
        // the folded sections hold their tables
        const rates = within(result).getByTestId('reversal-rates');
        expect(within(rates).getByText('34%')).toBeTruthy();
        const feats = within(result).getByTestId('reversal-features');
        expect(within(feats).getByText('days to expiry')).toBeTruthy();
        expect(within(feats).getByText('no')).toBeTruthy();   // the PCR flipped sign on the judged days
        const skipped = within(result).getByTestId('reversal-skipped');
        expect(within(skipped).getByText(/an exchange holiday/)).toBeTruthy();
        expect(within(skipped).getByText('47')).toBeTruthy();
        const settings = within(result).getByTestId('reversal-settings');
        expect(within(settings).getByText(/Lots 2 · yours/)).toBeTruthy();
        expect(within(settings).getByText(/Entry 09:20 · default/)).toBeTruthy();
        // the run history names the rule
        expect(within(card).getByText(/"trail 40% → keep 50%" \+₹2,58,546 vs holding/)).toBeTruthy();
    });

    it('"Run now" re-runs it on the server; a variant is saved from the form with its own settings', async () => {
        render(<ResearchTab />);
        const card = await screen.findByTestId('experiment-reversal-patterns');
        fireEvent.click(within(card).getByRole('button', { name: /Run now/ }));
        await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/research\/experiments\/reversal-patterns\/run$/), {}, expect.anything()));

        fireEvent.click(screen.getByRole('button', { name: 'New experiment' }));
        const form = await screen.findByTestId('research-new');
        fireEvent.change(within(form).getByLabelText('Kind'), { target: { value: 'reversal-patterns' } });
        const rev = within(form).getByTestId('research-new-reversal');
        fireEvent.click(within(rev).getByLabelText('FINNIFTY'));     // off
        fireEvent.click(within(rev).getByLabelText('MIDCPNIFTY'));   // off
        fireEvent.click(within(rev).getByLabelText('SENSEX'));       // off
        fireEvent.change(within(rev).getByLabelText(/^Lots/), { target: { value: '4' } });
        fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Nifty and Bank Nifty, 4 lots' } });
        fireEvent.change(within(form).getByLabelText(/Chosen on: to/), { target: { value: '2025-06-30' } });
        axios.post.mockResolvedValueOnce({ data: { ok: true } });
        fireEvent.click(within(form).getByRole('button', { name: /Save experiment/ }));
        await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/research\/experiments$/), expect.objectContaining({
            key: 'nifty-and-bank-nifty-4-lots', kind: 'reversal-patterns', chosenOn: { from: null, to: '2025-06-30' },
            params: { indices: ['NIFTY', 'BANKNIFTY'], from: '2023-01-01', entry: '09:20', end: '15:10', lots: 4, goodPct: 25, givePct: 70 },
        }), expect.anything()));
    });
});
