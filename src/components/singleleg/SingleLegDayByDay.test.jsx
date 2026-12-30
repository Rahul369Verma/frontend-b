/** Day by day on Live Portfolio (31-Dec-2026): whole days only, and everything left out is counted. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';

vi.mock('axios', () => { const api = { isCancel: () => false, get: vi.fn() }; return { default: api, ...api }; });
vi.mock('../viz/DayEquityCurves', () => ({ default: ({ days, excluded, emptyText }) => <pre data-testid="curves">{JSON.stringify({ days: days.map((d) => d.day), excluded, emptyText })}</pre> }));
import axios from 'axios';
import SingleLegDayByDay from './SingleLegDayByDay.jsx';

const NOW = Date.parse('2026-12-30T08:30:00Z');      // 14:00 IST
const T = (day, hm, o) => ({ _id: `${day}${hm}`, status: 'CLOSED', symbol: 'NSE:NIFTY26DEC24000CE', type: 'CE', quantity: 75, entryPrice: 100, exitPrice: 104, entryTime: `${day}T${hm}:00Z`, exitTime: new Date(Date.parse(`${day}T${hm}:00Z`) + 600e3).toISOString(), net_pnl: 300, pnl: 320, gross_pnl: 320, ...o });
let asks, reply;
beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); asks = []; axios.get.mockImplementation(async (url, a) => { asks.push(a.params); return { data: await reply(a.params) }; }); });
afterEach(() => vi.useRealTimers());
const show = async (p) => { const r = render(<SingleLegDayByDay {...p} />); await act(async () => {}); return r; };
const curves = () => JSON.parse(screen.getByTestId('curves').textContent);

describe('SingleLegDayByDay', () => {
    it('asks from IST midnight, so the first day has its morning too', async () => {
        reply = () => ({ trades: [T('2026-12-23', '04:30'), T('2026-12-29', '05:00')] }); await show({ days: 7, deploymentId: 'd1' }); expect(asks[0]).toMatchObject({ from: '2026-12-22T18:30:00.000Z', deploymentId: 'd1', withPath: 1 }); expect(curves().days.sort()).toEqual(['2026-12-23', '2026-12-29']);
        expect(screen.getByText(/the server did not report path coverage/)).toBeInTheDocument();
    });
    it('what is not drawn is counted: old rows, never filled, unreadable, and more than one page', async () => {
        reply = () => ({ total: 2005, trades: [T('2026-12-29', '05:00', { net_pnl: undefined, charges: null }), { ...T('2026-12-29', '06:00'), status: undefined }, T('2026-12-29', '07:00', { entry_failed: true, pnl: 0, net_pnl: 0 }), T('2026-12-29', '07:10', { recovery_closed: true, exitPrice: null, pnl: 0, net_pnl: null, gross_pnl: null })], pathCoverage: { recorded: 1, archive: 2, none: 3, reasons: { 'no archive': 2, x: 0 }, capped: 4 } });
        await show({}); expect(asks[0].deploymentId).toBeUndefined(); expect(screen.getByText('1 old-format row(s) (separate entry/exit rows) are not drawn as curves.')).toBeInTheDocument(); expect(screen.getByText('2001 older trades in this window were not loaded (2,000-row limit).')).toBeInTheDocument();
        expect(curves().excluded).toMatchObject({ legacy: 1, entryFailed: 1 }); expect(document.body.textContent).toContain('no archive: 2'); expect(document.body.textContent).toContain('4 not attempted'); expect(document.body.textContent).toContain('1 trade has no charges recorded');
    });
    it('"All" is the last 90 days here and says so; a failure is said', async () => {
        reply = () => ({ trades: [] }); const { unmount } = await show({ days: 'all' }); expect(asks[0].from).toBe('2026-09-30T18:30:00.000Z'); expect(screen.getByText(/last 90 days only/)).toBeInTheDocument(); unmount();
        reply = () => { throw Object.assign(new Error('x'), { response: { data: { error: 'archive is busy' } } }); }; await show({}); expect(screen.getByRole('alert').textContent).toContain('archive is busy');
    });
    it('a slow answer for another window is not drawn', async () => {
        let first; reply = (p) => (p.from.startsWith('2026-11') ? new Promise((r) => { first = r; }) : { trades: [T('2026-12-29', '05:00')] }); const { rerender } = await show({ days: 30 }); expect(screen.queryByTestId('curves')).toBe(null);
        rerender(<SingleLegDayByDay days={7} />); await act(async () => {}); await act(async () => { first({ trades: [T('2026-12-01', '05:00')] }); }); expect(curves().days).toEqual(['2026-12-29']);
    });
});
