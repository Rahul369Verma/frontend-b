import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NoteParts } from './ResultsInsights';

const base = { day: '2026-12-04', ours: 38, note: 38, diff: 0, flagged: [], otherFills: 0, notPriced: { count: 0, why: {} }, comparable: true };

describe('contract note part by part (never a silent mismatch)', () => {
    it('names the parts that differ, or says all match', () => {
        const { rerender } = render(<NoteParts n={base} />);
        expect(screen.getByTestId('note-parts-cell').textContent).toBe('all match');
        rerender(<NoteParts n={{ ...base, flagged: ['stt', 'stampDuty'] }} />);
        expect(screen.getByTestId('note-parts-cell').textContent).toBe('STT, Stamp differ');
        rerender(<NoteParts n={{ ...base, note: null }} />);
        expect(screen.getByTestId('note-parts-cell').textContent).toBe('no note');
    });

    it('says why a day is not comparable: other fills and orders it could not price', () => {
        render(<NoteParts n={{ ...base, otherFills: 2, notPriced: { count: 1, why: { 'no broker order (expiry settlement, recovered, or closed by the broker)': 1 } } }} />);
        const cell = screen.getByTestId('note-parts-cell');
        expect(cell.textContent).toBe('all match · 2 broker fills not from a LIVE multi-leg order · 1 order not priced');
        expect(cell.getAttribute('title')).toMatch(/1 × no broker order \(expiry settlement/);
    });
});
