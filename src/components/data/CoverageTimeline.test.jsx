import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import CoverageTimeline from './CoverageTimeline.jsx';

const FIELDS = [['price', 'Price'], ['volume', 'Volume'], ['oi', 'OI'], ['iv', 'IV'], ['bidask', 'Bid/ask']].map(([key, label]) => ({ key, label }));
const timeline = {
    families: [{ key: 'index-options', title: 'Index options', note: 'NIFTY, SENSEX' }, { key: 'index', title: 'The indexes themselves', note: '' }],
    steps: [{ key: 'tick', label: 'Every tick', seconds: 0 }, { key: '5s', label: '5 seconds', seconds: 5 }, { key: '1m', label: '1 minute', seconds: 60 }],
    fields: FIELDS,
};
const ds = (o) => ({ parts: [], fields: ['price'], rows: null, unit: null, sizeBytes: null, sizeNote: null, error: null, absent: false, note: null, ...o });
const data = { timeline, groups: [{ datasets: [
    ds({ key: 'bars-index-options', family: 'index-options', step: '5s', name: 'Index options, 5-second bars', short: 'Expired and current contracts', fields: ['price', 'volume', 'oi'], first: '2018-10-10', last: '2026-12-24', rows: 124193, unit: 'contracts', sizeNote: 'part of the 5-second store, 16.5 GB on disk in all',
        parts: Array.from({ length: 10 }, (_, i) => ({ name: `U${i}`, first: '2018-10-10', last: '2026-12-24', rows: 10 - i, note: i ? null : '3 contracts saved at 1 minute instead' })) }),
    ds({ key: 'index-option-marks', family: 'index-options', step: '1m', name: 'NSE/BSE index options', short: 'Expired options', fields: ['price', 'volume', 'oi', 'iv'], first: '2018-08-27T10:00:00Z', last: '2026-12-24T10:00:00Z', basis: 'expiry', rows: 115453, unit: 'contracts', sizeBytes: 3.88e9 }),
    ds({ key: 'index-minutes', family: 'index', step: '1m', name: 'The indexes, 1-minute history', short: 'The past', absent: true, note: 'not saved yet: production saves it at its next run' }),
] }] };

describe('the coverage timeline', () => {
    it('each price history: how fine, from when to when, what it holds, how much — and what is not saved says so in its place', () => {
        render(<CoverageTimeline data={data} today="2026-12-25" />);
        const five = screen.getByTestId('coverage-bars-index-options');
        expect(five.textContent).toMatch(/5 seconds/);
        expect(five.textContent).toMatch(/10 Oct 2018 to 24 Dec 2026/);
        expect(five.textContent).toMatch(/1,24,193 contracts/);
        expect(five.textContent).toMatch(/OI: yes.*IV: no/);
        const one = screen.getByTestId('coverage-index-option-marks');
        expect(one.textContent).toMatch(/27 Aug 2018, last expiry 24 Dec 2026/);
        expect(one.textContent).toMatch(/IV: yes/);
        expect(screen.getByTestId('coverage-index-minutes').textContent).toMatch(/Not saved yet: production saves it at its next run\./);
        expect(screen.getByTestId('coverage-timeline').textContent).toMatch(/Every 5-second row is part of the 5-second store, 16\.5 GB/);
    });
    it('opens into its instruments, a few at first, all on request', () => {
        render(<CoverageTimeline data={data} today="2026-12-25" />);
        fireEvent.click(screen.getByLabelText('Index options, 5-second bars: show each instrument'));
        const parts = screen.getByTestId('coverage-parts-bars-index-options');
        expect(within(parts).getByText('U0')).toBeTruthy();
        expect(parts.textContent).toMatch(/3 contracts saved at 1 minute instead/);
        expect(within(parts).queryByText('U9')).toBeNull();
        fireEvent.click(within(parts).getByText('Show all 10'));
        expect(within(parts).getByText('U9')).toBeTruthy();
    });
    it('a picked day answers with the finest prices stored for it, and what has none', () => {
        render(<CoverageTimeline data={data} today="2026-12-25" />);
        fireEvent.change(screen.getByLabelText('A day to look up'), { target: { value: '2022-03-15' } });
        expect(screen.getByTestId('coverage-day').textContent).toBe('Index options every 5 seconds. Nothing for the indexes themselves.');
        fireEvent.change(screen.getByLabelText('A day to look up'), { target: { value: '2018-09-03' } });
        expect(screen.getByTestId('coverage-day').textContent).toMatch(/^Index options every minute\./);
        fireEvent.change(screen.getByLabelText('A day to look up'), { target: { value: '2017-01-02' } });
        expect(screen.getByTestId('coverage-day').textContent).toMatch(/Nothing is stored for this day/);
        fireEvent.click(screen.getByText('Clear 2 Jan 2017'));
        expect(screen.queryByTestId('coverage-day')).toBeNull();
    });
    it('narrow: the fields in words; an older server: said, not blank', () => {
        const { unmount } = render(<CoverageTimeline data={data} today="2026-12-25" wide={false} />);
        expect(screen.getByTestId('coverage-index-option-marks').textContent).toMatch(/Price, Volume, OI, IV$/);
        unmount();
        render(<CoverageTimeline data={{ groups: [] }} />);
        expect(screen.getByTestId('coverage-old-server').textContent).toMatch(/newer version of this server/);
    });
});
