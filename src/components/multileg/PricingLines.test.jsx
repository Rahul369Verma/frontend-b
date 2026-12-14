import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { IvSourceLine, IntrabarLine } from './PricingLines';

const index = { source: 'index', label: 'India VIX', entries: { index: 3, realised: 0 }, carriedMarks: 0, ratioBasis: ['NIFTY 1+ sessions'] };
const ib = { on: true, probedBars: 210, gapChecks: 1, noRange: 0, exits: { open: 0, adverse: 2, favourable: 3 }, legStops: { open: 0, adverse: 44 }, stopOvershootPct: 0.71, stopFills: 46, overshootMeasuredHere: true };

describe('pricing lines (a model run says how it priced, never silent)', () => {
    it('the vol index line names the smile, or one vol for every strike and why', () => {
        const { rerender } = render(<IvSourceLine iv={{ ...index, smile: 'measured smile (57 days)', smileWhy: null }} />);
        expect(screen.getByTestId('pricing-iv').textContent).toMatch(/India VIX × measured ratio · strikes on the measured smile/);
        rerender(<IvSourceLine iv={{ ...index, smile: null, smileWhy: 'smile: flat (asked for)' }} />);
        expect(screen.getByTestId('pricing-iv').textContent).toMatch(/one vol for every strike \(smile: flat \(asked for\)\)/);
    });

    it('the realised line says when a measured multiplier priced it', () => {
        render(<IvSourceLine iv={{ source: 'realised', why: 'no vol index for NATURALGAS', realisedMult: 'realised × 1.2 (measured)', smile: 'measured smile' }} />);
        expect(screen.getByTestId('pricing-iv').textContent).toMatch(/realised proxy × a multiplier measured on real straddles — no vol index for NATURALGAS · strikes on the measured smile/);
    });

    it('what fired inside bars is counted; a close-only run says what it misses', () => {
        const { rerender } = render(<IntrabarLine ib={ib} />);
        expect(screen.getByTestId('pricing-intrabar').textContent).toBe('● Stops checked inside bars: 5 exits (0 at a gap, 2 stops, 3 take-profits) and 44 leg stops · fills 0.71% past the stop on average (by each option\'s speed)');
        rerender(<IntrabarLine ib={{ ...ib, on: false }} />);
        expect(screen.getByTestId('pricing-intrabar').textContent).toMatch(/bar closes only \(intrabar_stops: close\)/);
        rerender(<IntrabarLine ib={{ ...ib, overshootMeasuredHere: false }} />);
        expect(screen.getByTestId('pricing-intrabar').getAttribute('title')).toMatch(/measured on Indian index options; here it runs on this venue's own option speeds/);
        expect(screen.getByTestId('pricing-intrabar').getAttribute('title')).toMatch(/No 1-minute bars reached this run/);
        rerender(<IntrabarLine ib={{ ...ib, minuteBars: 200, rangeBars: 10 }} />);
        expect(screen.getByTestId('pricing-intrabar').getAttribute('title')).toMatch(/200 bars walked minute by minute .*; 10 with no agreeing minutes read as one range/);
    });

    it('the vol line carries the inside-bar line when the run has one', () => {
        render(<IvSourceLine iv={{ ...index, smile: 'x' }} intrabar={ib} />);
        expect(screen.getByTestId('pricing-iv')).toContainElement(screen.getByTestId('pricing-intrabar'));
    });
});
