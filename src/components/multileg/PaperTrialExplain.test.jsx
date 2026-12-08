/**
 * An Auto pick checked on the recorded quotes and trialled on a PAPER twin, and a round trip's own P&L explain
 * (user, 5-Dec-2026: "a pick is checked on recorded data and trialled on a PAPER twin first"; "P&L explain for
 * multi-leg trades"):
 *   • the trial asks the server's dry run first, says where the change goes and what else differs from LIVE,
 *     and changes the twin only on a second click — the LIVE deployment is never sent a change;
 *   • a champion's check shows the recorded days inside the Auto range apart from the judged days after it, and
 *     its trial waits for the check;
 *   • a round trip's explain is asked only when opened (Expand rows sends no request per row).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import PaperTrial from './PaperTrial.jsx';
import ChampionExpiryCheck from './ChampionExpiryCheck.jsx';
import { TradePnlExplain } from './ResultsInsights.jsx';
import {
    trialSetFromChanges, notTrialled, trialValue, trialChangeLine, otherDifferenceLine, trialTwinLine,
    championTrialSet, championExpiryTime, liveFor, checkLines,
} from './paperTrialFormat.js';

vi.mock('axios');

beforeEach(() => { vi.mocked(axios.get).mockReset(); vi.mocked(axios.post).mockReset(); });

// ── helpers ─────────────────────────────────────────────────────────────────────────────────────────

describe('paper trial helpers', () => {
    it('the trial carries the settings of an edit, never its size, name or signal settings', () => {
        const changes = [
            { key: 'expiry_entry_time', before: null, after: '10:30' },
            { key: 'leg_sl_x', before: 1.5, after: 1.4 },
            { key: 'lots', before: 1, after: 2 },
            { key: 'name', before: 'a', after: 'b' },
            { key: 'expiry_square_off', before: '14:30', after: null },
        ];
        expect(trialSetFromChanges(changes)).toEqual({ expiry_entry_time: '10:30', leg_sl_x: 1.4, expiry_square_off: null });
        expect(notTrialled(changes)).toEqual(['lots', 'name']);
        expect(trialSetFromChanges(undefined)).toEqual({});
    });

    it('values and lines in words: an unset expiry-day time is "off"', () => {
        expect(trialValue('expiry_entry_time', null)).toBe('off');
        expect(trialValue('skip_gap_pct', null)).toBe('not set');
        expect(trialValue('entry_dows', [1, 2])).toBe('[1,2]');
        expect(trialChangeLine({ key: 'expiry_entry_time', before: null, after: '10:30', live: null })).toBe('expiry_entry_time: off → 10:30 (LIVE keeps off)');
        expect(otherDifferenceLine({ key: 'skip_gap_pct', live: 1, paper: null })).toBe('skip_gap_pct: LIVE 1, PAPER not set');
        expect(trialTwinLine({ twin: { created: true, id: null, name: 'x (PAPER)' } })).toMatch(/No PAPER twin yet: “x \(PAPER\)” is made from the LIVE settings/);
        expect(trialTwinLine({ twin: { created: false, id: 'p', name: 'x (PAPER)' } })).toBe('On its PAPER twin “x (PAPER)”.');
    });

    it('a champion\'s pick, the LIVE deployments it can be trialled for, and its check in words', () => {
        const ch = { template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX', structure_params: { entry_time: '09:20', expiry_entry_time: '10:30' } };
        expect(championExpiryTime(ch)).toBe('10:30');
        expect(championExpiryTime({ structure_params: { expiry_entry_time: '' } })).toBe(null);
        expect(championTrialSet(ch.structure_params)).toEqual({ expiry_entry_time: '10:30', expiry_square_off: null });
        const deps = [
            { _id: 'a', trade_mode: 'LIVE', template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX' },
            { _id: 'b', trade_mode: 'PAPER', template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX' },
            { _id: 'c', trade_mode: 'LIVE', template: 'short_strangle', symbol: 'NSE:NIFTY50-INDEX' },
            { _id: 'd', trade_mode: 'LIVE', template: 'short_straddle', symbol: 'BSE:SENSEX-INDEX' },
        ];
        expect(liveFor(deps, ch).map((d) => d._id)).toEqual(['a']);
        const check = {
            verdict: 'too early', rule: { entry: '10:30', exit: '15:10' }, baseline: { entry: '09:20', exit: '15:10' }, chosenOn: { to: '2026-11-27' },
            inSample: { days: 10, ruleNet: 3390, baseNet: -10140, diff: 13530, won: 6, lost: 4 }, judged: { days: 1, diff: 200, minDays: 4 },
        };
        const l = checkLines(check);
        expect(l.recorded).toMatch(/10 expiry day\(s\) inside the Auto range: 10:30 → 15:10 made \+₹3,390, 09:20 → 15:10 made -₹10,140/);
        expect(l.judged).toMatch(/after 27 Nov 2026: 1 so far \(4 needed for a verdict\)/);
        expect(l.warn).toBe(null);
        expect(checkLines({ ...check, inSample: { ...check.inSample, diff: -50 } }).warn).toMatch(/did worse/);
        expect(checkLines({ ...check, inSample: { days: 0 } }).recorded).toMatch(/No recorded expiry day falls inside the Auto range/);
        expect(checkLines(null)).toBe(null);
    });
});

// ── the trial ───────────────────────────────────────────────────────────────────────────────────────

const PLAN = {
    ok: true, dryRun: true, live: { id: 'L1', name: 'nifty-atm-straddle (LIVE)' },
    twin: { id: 'P1', name: 'nifty-atm-straddle (PAPER)', created: false, status: 'ACTIVE' },
    changes: [{ key: 'expiry_entry_time', before: null, after: '10:30', live: null }],
    otherDifferences: [{ key: 'skip_gap_pct', live: 1, paper: null }], lotsDiffer: false, notes: [],
};

describe('PaperTrial', () => {
    it('asks the dry run first, shows the plan, and changes the twin only on the second click', async () => {
        axios.post.mockResolvedValueOnce({ data: PLAN }).mockResolvedValueOnce({ data: { ...PLAN, dryRun: false } });
        render(<PaperTrial liveId="L1" liveName="nifty-atm-straddle (LIVE)" set={{ expiry_entry_time: '10:30' }} />);
        fireEvent.click(screen.getByRole('button', { name: /Trial on its PAPER twin/ }));
        await screen.findByTestId('paper-trial-plan');
        expect(axios.post).toHaveBeenCalledTimes(1);
        expect(axios.post.mock.calls[0][0]).toMatch(/\/multileg\/deployments\/L1\/paper-trial$/);
        expect(axios.post.mock.calls[0][1]).toEqual({ set: { expiry_entry_time: '10:30' }, dryRun: true });
        expect(screen.getByText('On its PAPER twin “nifty-atm-straddle (PAPER)”.')).toBeTruthy();
        expect(screen.getByText('expiry_entry_time: off → 10:30 (LIVE keeps off)')).toBeTruthy();
        expect(screen.getByText('skip_gap_pct: LIVE 1, PAPER not set')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Put it on the PAPER twin' }));
        await screen.findByTestId('paper-trial-done');
        expect(axios.post.mock.calls[1][1]).toEqual({ set: { expiry_entry_time: '10:30' }, dryRun: false });
        expect(axios.post.mock.calls.every((c) => /\/L1\/paper-trial$/.test(c[0]))).toBe(true);
        expect(screen.getByText(/nifty-atm-straddle \(LIVE\) is unchanged/)).toBeTruthy();
    });

    it('a refusal says why; nothing to trial and a block keep the button off', async () => {
        axios.post.mockRejectedValueOnce({ response: { data: { ok: false, errors: ['on an expiry day the entry must come before the square-off'] } } });
        const { rerender } = render(<PaperTrial liveId="L1" liveName="x (LIVE)" set={{ expiry_entry_time: '15:20' }} />);
        fireEvent.click(screen.getByRole('button', { name: /Trial on its PAPER twin/ }));
        expect((await screen.findByRole('alert')).textContent).toMatch(/Not trialled: on an expiry day the entry must come before the square-off/);
        rerender(<PaperTrial liveId="L1" liveName="x (LIVE)" set={{}} />);
        expect(screen.getByRole('button', { name: /Trial on its PAPER twin/ }).disabled).toBe(true);
        expect(screen.getByText(/Change a setting first/)).toBeTruthy();
        rerender(<PaperTrial liveId="L1" liveName="x (LIVE)" set={{ expiry_entry_time: '10:30' }} blockedWhy="Check it on the recorded quotes first." />);
        expect(screen.getByRole('button', { name: /Trial on its PAPER twin/ }).disabled).toBe(true);
        expect(axios.post).toHaveBeenCalledTimes(1);
    });
});

// ── the champion's check ────────────────────────────────────────────────────────────────────────────

const CHAMP = { name: 'Short Straddle', template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX', structure_params: { entry_time: '09:20', expiry_entry_time: '10:30' } };
const LIVES = [{ _id: 'L1', name: 'nifty-atm-straddle (LIVE)', trade_mode: 'LIVE', template: 'short_straddle', symbol: 'NSE:NIFTY50-INDEX' }];
const at = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('ChampionExpiryCheck', () => {
    it('nothing for a champion that kept its every-day time', () => {
        const { container } = at(<ChampionExpiryCheck champion={{ ...CHAMP, structure_params: { entry_time: '09:20', expiry_entry_time: '' } }} rank={1} onRun={() => {}} />);
        expect(container.textContent).toBe('');
    });

    it('before a check: the button asks the server; the trial waits for the check', () => {
        const onRun = vi.fn();
        at(<ChampionExpiryCheck champion={CHAMP} rank={2} onRun={onRun} deployments={LIVES} />);
        expect(screen.getByText(/Expiry days: enters at 10:30/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Check on the recorded quotes' }));
        expect(onRun).toHaveBeenCalledWith(2);
        const trial = screen.getByRole('button', { name: /Trial 10:30 on nifty-atm-straddle \(LIVE\)'s PAPER twin/ });
        expect(trial.disabled).toBe(true);
        expect(screen.getByText('Check it on the recorded quotes first.')).toBeTruthy();
    });

    it('after a check: the recorded days and the judged days apart, a link to Research, the trial open', () => {
        const check = {
            key: 'auto-x-1-expiry', verdict: 'too early', why: '1 judged day(s) so far', running: false,
            rule: { entry: '10:30', exit: '15:10' }, baseline: { entry: '09:20', exit: '15:10' }, chosenOn: { to: '2026-11-27' },
            inSample: { days: 10, ruleNet: 3390, baseNet: -10140, diff: 13530, won: 6, lost: 4 }, judged: { days: 1, diff: 200, minDays: 4 },
        };
        at(<ChampionExpiryCheck champion={CHAMP} rank={1} check={check} onRun={() => {}} deployments={LIVES} />);
        const res = screen.getByTestId('champion-expiry-result');
        expect(res.textContent).toMatch(/10 expiry day\(s\) inside the Auto range/);
        expect(res.textContent).toMatch(/Judged on the expiry days after 27 Nov 2026: 1 so far/);
        expect(screen.getByRole('link', { name: 'Research tab' }).getAttribute('href')).toBe('/multi-leg?tab=research');
        expect(screen.getByRole('button', { name: 'Check again' })).toBeTruthy();
        expect(screen.getByRole('button', { name: /Trial 10:30 on nifty-atm-straddle/ }).disabled).toBe(false);
    });

    it('no LIVE deployment of that structure: says how to trial the champion itself; a signal champion has no recorded check', () => {
        at(<ChampionExpiryCheck champion={CHAMP} rank={1} onRun={() => {}} deployments={[]} />);
        expect(screen.getByText(/No LIVE deployment runs Short Straddle on NIFTY50/)).toBeTruthy();
        expect(screen.getByText(/trades on PAPER until the Go-Live gates pass/)).toBeTruthy();
    });

    it('a signal champion: no recorded check, no trial', () => {
        at(<ChampionExpiryCheck champion={{ ...CHAMP, signal_strategy: 'rsi_reversal' }} rank={1} onRun={() => {}} deployments={LIVES} />);
        expect(screen.getByText(/replays clock entries only/)).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Check/ })).toBe(null);
        expect(screen.queryByTestId('paper-trial')).toBe(null);
    });

    it('a check the server refused shows its reason', () => {
        at(<ChampionExpiryCheck champion={CHAMP} rank={1} ask={{ busy: false, why: 'auto-y is running — one experiment at a time' }} onRun={() => {}} deployments={LIVES} />);
        expect(screen.getByRole('alert').textContent).toMatch(/one experiment at a time/);
    });
});

// ── one round trip's P&L explain ────────────────────────────────────────────────────────────────────

describe('TradePnlExplain', () => {
    const ROW = {
        id: 't1', ok: true, time: 5200, index: -2100, vol: 900, residual: 0, charges: -310, net: 3690, indexMove: -82.5, indexMovePct: -0.32,
        legs: [
            { leg: '−26000 CE', early: false, time: 2700, index: 4100, vol: 400, gross: 7200, iv0: 11.2, iv1: 10.8, noIv: false },
            { leg: '−26000 PE', early: true, time: 2500, index: -6200, vol: 500, gross: -3200, iv0: 11.9, iv1: null, noIv: true },
        ],
        slippage: { entry: -120, entryLegs: 2, legStops: -85, legStopLegs: 1, exit: null }, noIv: 1,
    };

    it('asks nothing until opened; then its own waterfall, legs and slippage', async () => {
        axios.get.mockResolvedValue({ data: { trades: [ROW], method: 'Black-Scholes on the trading clock' } });
        render(<TradePnlExplain tradeId="t1" />);
        expect(axios.get).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: /P&L explained/ }));
        await screen.findByTestId('trade-explain');
        expect(axios.get).toHaveBeenCalledTimes(1);
        expect(axios.get.mock.calls[0][0]).toMatch(/\/multileg\/pnl-explain$/);
        expect(axios.get.mock.calls[0][1].params).toEqual({ ids: 't1' });
        const box = screen.getByTestId('trade-explain');
        expect(box.textContent).toMatch(/the index -0\.32%/);
        expect(box.textContent).toMatch(/by its leg stop/);
        expect(box.textContent).toMatch(/the final exit not measured/);
        expect(box.textContent).toMatch(/1 leg\(s\) had no IV to imply/);
        expect(screen.getByText('Black-Scholes on the trading clock')).toBeTruthy();
    });

    it('a round trip it cannot explain says why', async () => {
        axios.get.mockResolvedValue({ data: { trades: [{ id: 't2', ok: false, why: 'the index at entry or exit was not recorded' }] } });
        render(<TradePnlExplain tradeId="t2" />);
        fireEvent.click(screen.getByRole('button', { name: /P&L explained/ }));
        await waitFor(() => expect(screen.getByTestId('trade-explain-why').textContent).toMatch(/the index at entry or exit was not recorded/));
    });
});
