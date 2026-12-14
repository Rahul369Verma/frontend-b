/**
 * Backtest "Market state at entry": every trade is in a bucket or counted as excluded, the
 * gate's counters say what it did (or would have done), an unknown setting is named, and the
 * rules are printed with the numbers the run actually used.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import MarketStatePanel from './MarketStatePanel.jsx';
import { rulesText } from '../market/marketStateFormat.js';

const rules = { blockAgainstTrend: true, blockSideways: false, trendMove: 0.4, trendEfficiency: 0.5, sidewaysMove: 0.2, minMinutes: 15 };
const bucket = (trades, net, extra = {}) => ({ trades, wins: Math.max(0, Math.round(trades / 2)), winRatePct: trades ? 50 : null, net, avg: trades ? net / trades : null, days: trades, ...extra });
const data = (over = {}) => ({
    mode: 'shadow', invalidMode: null, rules,
    gate: { evaluated: 40, wouldBlock: 3, blocked: 0, byCode: { ALLOW: 30, BLOCK_AGAINST_TREND: 3, EARLY: 5, UNMEASURED: 2 }, byState: {} },
    ivRatio: { value: 0.945, basis: 'median of 1,200 sessions' },
    byState: { trend_up: bucket(20, 4000), trend_down: bucket(5, -1500), two_way: bucket(10, 200), sideways: bucket(5, -900), early: bucket(0, 0), unmeasured: bucket(0, 0), unstamped: bucket(2, 100) },
    byAlignment: { with: bucket(22, 4500), against: bucket(3, -2000), none: bucket(15, -700) },
    bySellers: { winning: bucket(0, 0), losing: bucket(0, 0), unread: bucket(40, 1900) },
    wouldBlock: { ...bucket(3, -2000), effect: 2000 },
    excluded: { noPnl: 1 },
    ...over,
});

describe('MarketStatePanel', () => {
    it('shows every traded bucket and hides the empty ones', () => {
        render(<MarketStatePanel data={data()} />);
        expect(screen.getByText('Trending up')).toBeTruthy();
        expect(screen.getByText('Sideways')).toBeTruthy();
        expect(screen.getByText('Not stamped')).toBeTruthy();
        expect(screen.queryByText('Too early')).toBeNull();
        expect(screen.getByText('Against the trend')).toBeTruthy();
        expect(screen.getByText(/2 trades carry no market state/)).toBeTruthy();
        expect(screen.getByText(/1 trade without a P&L not counted/)).toBeTruthy();
    });

    it('shadow: what the rules would have blocked, and what blocking would have saved', () => {
        render(<MarketStatePanel data={data()} />);
        expect(screen.getByText('Would block')).toBeTruthy();
        expect(screen.getByText('Blocking would have')).toBeTruthy();
        expect(screen.getByText('+₹2,000')).toBeTruthy();
        expect(screen.getByText(/saved on the 3 trades its rules fired on/)).toBeTruthy();
        expect(screen.getByText('7')).toBeTruthy();   // passed unjudged: 5 early + 2 unmeasured
    });

    it('enforce: blocked count, and the warning that the kept trades are not the whole story', () => {
        render(<MarketStatePanel data={data({ mode: 'enforce', gate: { evaluated: 40, wouldBlock: 3, blocked: 3, byCode: { BLOCK_AGAINST_TREND: 3, ALLOW: 37 }, byState: {} } })} />);
        expect(screen.getByText('Blocked')).toBeTruthy();
        expect(screen.getByText(/run the same period on/)).toBeTruthy();
    });

    it('off: no gate tiles, the measurement still shows', () => {
        render(<MarketStatePanel data={data({ mode: 'off', gate: { evaluated: 0, wouldBlock: 0, blocked: 0, byCode: {}, byState: {} } })} />);
        expect(screen.queryByText('Signals checked')).toBeNull();
        expect(screen.getByText('gate: off')).toBeTruthy();
        expect(screen.getByText('Trending up')).toBeTruthy();
    });

    it('an unknown setting is named, never silently off; a missing IV ratio is flagged', () => {
        render(<MarketStatePanel data={data({ mode: 'off', invalidMode: 'block', ivRatio: null })} />);
        expect(screen.getByText(/unknown setting “block”: ran as off/)).toBeTruthy();
        expect(screen.getByText(/no measured IV\/VIX ratio/)).toBeTruthy();
    });

    it('a thin sample says so, and nothing renders without data', () => {
        const thin = data({ byState: { trend_up: bucket(4, 100) }, byAlignment: { with: bucket(4, 100) } });
        render(<MarketStatePanel data={thin} />);
        expect(screen.getByText(/Only 4 trades: too few to judge any bucket/)).toBeTruthy();
        const { container } = render(<MarketStatePanel data={null} />);
        expect(container.innerHTML).toBe('');
    });

    it('prints the rules with the numbers the run used', () => {
        expect(rulesText(rules)).toMatch(/at least 0\.4× the priced day with at least 50% of the range one-way/);
        expect(rulesText(rules)).toMatch(/block entries against a trending market\./);
        expect(rulesText({ ...rules, blockAgainstTrend: false })).toMatch(/No block rule is switched on/);
        expect(rulesText({ ...rules, blockSideways: true })).toMatch(/and buying options in a sideways market/);
        expect(rulesText(null)).toBe(null);
    });

    // The backend's own shape: a report from a real Backtester run (13-Dec-2026, HIF_MIX_opti_AI on
    // MIDCPNIFTY 5m, Feb→Aug 2026, shadow). The panel never appeared then — run() dropped the field —
    // and the tests above use hand-made data, so this pins the panel to what the engine returns.
    it('renders a real Backtester report', () => {
        const real = {"mode":"shadow","invalidMode":null,"rules":{"blockAgainstTrend":true,"blockSideways":false,"trendMove":0.4,"trendEfficiency":0.5,"sidewaysMove":0.2,"minMinutes":15},"gate":{"evaluated":195,"wouldBlock":5,"blocked":0,"byCode":{"UNMEASURED":2,"ALLOW":188,"BLOCK_AGAINST_TREND":5},"byState":{"unmeasured":2,"two_way":54,"trend_down":50,"trend_up":30,"sideways":59}},"ivRatio":{"value":1.199,"basis":"measured 2026-09-15→2026-10-08, all expiries ≥1 day, n=443"},"byState":{"trend_up":{"trades":27,"wins":8,"winRatePct":29.6,"net":1477.76,"avg":54.73,"days":22},"trend_down":{"trades":42,"wins":15,"winRatePct":35.7,"net":5403.43,"avg":128.65,"days":29},"two_way":{"trades":49,"wins":18,"winRatePct":36.7,"net":1003.71,"avg":20.48,"days":46},"sideways":{"trades":50,"wins":22,"winRatePct":44,"net":27470.86,"avg":549.42,"days":44},"early":{"trades":0,"wins":0,"winRatePct":null,"net":0,"avg":null,"days":0},"unmeasured":{"trades":2,"wins":0,"winRatePct":0,"net":-3322.57,"avg":-1661.28,"days":1},"unstamped":{"trades":0,"wins":0,"winRatePct":null,"net":0,"avg":null,"days":0}},"byAlignment":{"with":{"trades":64,"wins":23,"winRatePct":35.9,"net":12102.92,"avg":189.11,"days":48},"against":{"trades":5,"wins":0,"winRatePct":0,"net":-5221.73,"avg":-1044.35,"days":4},"none":{"trades":101,"wins":40,"winRatePct":39.6,"net":25152,"avg":249.03,"days":87}},"bySellers":{"winning":{"trades":0,"wins":0,"winRatePct":null,"net":0,"avg":null,"days":0},"losing":{"trades":0,"wins":0,"winRatePct":null,"net":0,"avg":null,"days":0},"unread":{"trades":170,"wins":63,"winRatePct":37.1,"net":32033.19,"avg":188.43,"days":124}},"wouldBlock":{"trades":5,"wins":0,"winRatePct":0,"net":-5221.73,"avg":-1044.35,"days":4,"effect":5221.73},"excluded":{"noPnl":0}};
        render(<MarketStatePanel data={real} />);
        expect(screen.getByText('Would block')).toBeTruthy();
        expect(screen.getByText('Against the trend')).toBeTruthy();
        expect(screen.getByText('Trending down')).toBeTruthy();
        expect(screen.getByText('Sideways')).toBeTruthy();
        expect(screen.queryByText('Not stamped')).toBeNull();
        expect(screen.getAllByText(/195/).length).toBeGreaterThan(0);
    });
});
