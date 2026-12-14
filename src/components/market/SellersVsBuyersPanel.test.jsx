/**
 * Dashboard "Sellers vs buyers": folded by default and silent while folded (no poll),
 * reads the market state per index when opened, labels where the data came from, and shows
 * a missing chain read as missing, never as a number.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import axios from 'axios';
import SellersVsBuyersPanel, { SellerSparkline } from './SellersVsBuyersPanel.jsx';

vi.mock('axios', () => {
    const api = { get: vi.fn(), post: vi.fn() };
    return { default: api, ...api };
});

const t0 = Date.parse('2026-12-11T09:20:00+05:30');
const PAYLOAD = {
    at: '2026-12-13T06:30:00.000Z',
    session: { day: '2026-12-11', source: 'archive', label: 'last recorded session (2026-12-11)' },
    bookKind: 'trades of that day',
    notes: ['no chain recorded today yet; showing 2026-12-11'],
    indexes: [
        {
            symbol: 'NSE:NIFTY50-INDEX', day: '2026-12-11',
            dayState: { ok: true, state: 'trend_up', move: 2.15, efficiency: 0.894, pricedDay: 152.3 },
            seller: { ok: true, sellerPct: -18.16, thetaPct: 3.15, vsThetaPct: -21.31, speedPct: -2.32, ivRef: 12.1, iv: 10.76, ivChange: -1.34, strike: 25650, expiry: '2026-12-15', refPremium: 210.5, premium: 248.7 },
            read: { sellers: 'losing', buyers: 'Trending up: buying with the move means calls. Buying puts here is against the trend.' },
            lastSnapshotAt: '2026-12-11T09:59:00.000Z', stale: true,
            path: [[t0, 25600, 0, 12.1], [t0 + 60e3, 25640, -5, 11.8], [t0 + 120e3, 25700, -18.16, 10.76]],
            ourBook: { trades: 2, net: -1500, sellerTrades: 2, sellerNet: -1500 },
        },
        {
            symbol: 'NSE:NIFTYBANK-INDEX', day: '2026-12-11',
            dayState: { ok: false, state: 'unmeasured', reason: 'no India VIX previous close' },
            seller: { ok: false, reason: 'no 09:20 chain snapshot today' },
            read: { sellers: null, buyers: 'Unmeasured: no India VIX previous close.' },
            lastSnapshotAt: null, stale: true, path: [], ourBook: null,
        },
    ],
};

beforeEach(() => {
    localStorage.clear();
    axios.get.mockReset();
    axios.get.mockResolvedValue({ data: PAYLOAD });
});

describe('SellersVsBuyersPanel', () => {
    it('is folded by default and does not poll while folded', async () => {
        render(<SellersVsBuyersPanel />);
        expect(screen.getByText('Sellers vs buyers')).toBeTruthy();
        expect(screen.getByText(/how the option sellers are doing/)).toBeTruthy();
        await new Promise((r) => setTimeout(r, 20));
        expect(axios.get).not.toHaveBeenCalled();
    });

    it('reads the market state when opened, and says where it came from', async () => {
        render(<SellersVsBuyersPanel />);
        fireEvent.click(screen.getByRole('button', { name: /Sellers vs buyers/ }));
        await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(1));
        expect(axios.get.mock.calls[0][0]).toMatch(/\/market\/sellers-vs-buyers$/);
        await screen.findAllByText('NIFTY');
        expect(screen.getByText('last recorded session (2026-12-11)')).toBeTruthy();
        expect(screen.getByText(/no chain recorded today yet/)).toBeTruthy();
        expect(screen.getByText('Trending up')).toBeTruthy();
        expect(screen.getByText('+2.15×')).toBeTruthy();
        expect(screen.getByText('sellers down 18.2%')).toBeTruthy();
        expect(screen.getByText('−2.3%')).toBeTruthy();
        expect(screen.getByText('−1.34 vol')).toBeTruthy();
        expect(screen.getByText('Our multi-leg that day')).toBeTruthy();
        expect(screen.getByText('-₹1,500')).toBeTruthy();
        // the open state is remembered
        expect(localStorage.getItem('dash:sellersVsBuyers')).toBe('1');
    });

    it('a missing read is shown as missing, with its reason', async () => {
        localStorage.setItem('dash:sellersVsBuyers', '1');
        render(<SellersVsBuyersPanel />);
        const row = (await screen.findAllByText('BANKNIFTY')).map((e) => e.closest('tr')).find(Boolean);
        expect(row).toBeTruthy();
        expect(row.textContent).toContain('Unmeasured');
        expect(row.textContent).toContain('no chain read');
        expect(row.textContent).not.toMatch(/0\.0%/);
        expect(screen.getByText('no chain read').getAttribute('title')).toBe('no 09:20 chain snapshot today');
    });

    it('an API failure is said on the card', async () => {
        axios.get.mockRejectedValue({ response: { data: { error: 'the chain archive is unreachable' } } });
        localStorage.setItem('dash:sellersVsBuyers', '1');
        render(<SellersVsBuyersPanel />);
        await screen.findByText(/Could not read the market state: the chain archive is unreachable/);
    });

    it('the sparkline needs two points and names the latest value', () => {
        const { container, rerender } = render(<SellerSparkline path={[[t0, 1, -3, 1]]} />);
        expect(container.querySelector('svg')).toBeNull();
        rerender(<SellerSparkline path={PAYLOAD.indexes[0].path} />);
        expect(container.querySelector('svg').getAttribute('aria-label')).toMatch(/now −18\.2%/);
    });
});
