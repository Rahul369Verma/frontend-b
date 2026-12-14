import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ChampionEvidence from './ChampionEvidence.jsx';

const evidence = {
    ranges: { ok: true, days: 120, draws: 2000, net: { p5: -4200, p50: 15000, p95: 31000 }, pf: { p5: 0.9, p50: 1.4, p95: 2 }, maxDD: { p5: -20000, p50: -9000, p95: -4000 }, probLoss: 0.07, crossesZero: true },
    deflated: { ok: true, days: 120, trials: 24000, trialsLow: 60, sharpeDaily: 0.12, sharpeAnnual: 1.9, benchmarkDaily: 0.36, benchmarkDailyLow: 0.21, skew: -0.8, kurtosis: 6.1, dsr: 0.01, dsrLow: 0.18, psr: 0.9, verdict: 'luck' },
    walkForward: { ok: true, candidates: 5, trainDays: 60, testDays: 20, steps: 3, net: 5200, positiveSteps: 2, pickedChampion: 1, championSameSpan: 8000, from: '2026-09-01', to: '2026-11-30', detail: [{ from: '2026-09-01', picked: 'leg stop 1.4×', net: 3000 }] },
    stability: { ok: true, base: 20000, neighbours: [{ label: 'leg stop 1.4×', net: -1000 }, { label: 'entry 09:35', net: 15000 }], medianNet: 15000, worstNet: -1000, verdict: 'isolated' },
    buckets: { total: 20000, dims: { event: { label: 'Event day', known: 'in advance', days: 120, rows: [{ value: 'EIA_CRUDE', label: 'US crude inventories (EIA, Wednesday)', days: 24, net: 26000 }, { value: 'none', label: 'No listed event', days: 96, net: -6000 }] } },
        concentrated: { dim: 'event', dimLabel: 'Event day', value: 'EIA_CRUDE', label: 'US crude inventories (EIA, Wednesday)', days: 24, of: 120, net: 26000, rest: -6000 } },
    flags: [],
};

describe('ChampionEvidence', () => {
    it('says each verdict in a chip, the numbers folded', () => {
        render(<ChampionEvidence evidence={evidence} preStabilityRank={1} />);
        expect(screen.getByTestId('evidence-range').textContent).toMatch(/✗ range ₹-4,200 → ₹31,000/);
        expect(screen.getByTestId('evidence-deflated').textContent).toMatch(/luck-level \(0\.01–0\.18\)/);
        expect(screen.getByTestId('evidence-walkforward').textContent).toMatch(/✓ walk-forward ₹5,200/);
        expect(screen.getByTestId('evidence-stability').textContent).toMatch(/isolated peak/);
        expect(screen.getByTestId('evidence-buckets').textContent).toMatch(/earns it on us crude inventories/);
        expect(screen.getByText(/was #1/)).toBeTruthy();
        expect(screen.getByText(/weekday rule/)).toBeTruthy();
    });
    it('a part that could not be worked out says why; a failed run says so', () => {
        render(<ChampionEvidence evidence={{ ranges: { ok: false, reason: '5 trading days — too few to resample' } }} />);
        expect(screen.getByTitle('5 trading days — too few to resample').textContent).toBe('range —');
        render(<ChampionEvidence evidence={{ error: 'the champion run failed' }} />);
        expect(screen.getByText(/Evidence could not be worked out: the champion run failed/)).toBeTruthy();
    });
});
