/**
 * The Parity Audit page (26-Dec-2026): the old one drew a chart from invented numbers, had a profile selector without effect
 * and called match percentages differences. This one shows only what was measured: do both training engines pay, show and end
 * the same on the bars a run would get. The indicators written for JAX, which no training uses, never decide the result.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import ParityAuditDashboard from '../ParityAuditDashboard.jsx';
import AiManager from '../AiManager.jsx';
import { AUDIT_RUN, OPTIONS, SAVED } from './rl.fixture.js';
import { lastCoverage, sent, serveRl, server } from './rl.testServer.js';
import { auditForm, auditRequest, groupsOf, measured, stateOfCheck, sumOf, usedOf, verdictOf } from './auditModel.js';

serveRl();
const page = async () => { render(<ParityAuditDashboard />); return screen.findByTestId('audit-form'); };
const startButton = () => screen.getByRole('button', { name: /Run the audit/ });
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const withRuns = (...jobs) => { server.answers['GET /status'] = { jobs, api: { ok: true, error: null } }; };
const check = (name) => AUDIT_RUN.checks.find((c) => c.name === name);

describe('an audit without React', () => {
    const form = (picks) => auditForm(picks, { options: OPTIONS, saved: SAVED, today: '2026-12-26' });

    it('says what was measured, what was allowed, and how much of it was used', () => {
        expect(measured(check('same_rewards_sessions'))).toEqual({ value: 'under 0.000001', limit: 'up to 0.00003' });
        expect(measured(check('same_ends_sessions'))).toEqual({ value: 'nowhere', limit: 'nowhere' });
        expect(measured({ metric: 'different_bars', value: 2, threshold: 0 }).value).toBe('at 2 bars');
        expect(measured(check('trend_regime'))).toEqual({ value: '97.5% alike', limit: '98% or more' });
        expect(measured(check('cdl_star'))).toEqual({ value: '—', limit: '—' });
        expect(measured({ metric: 'max_abs_diff', value: null, threshold: 1 }).value).toBe('—');
        // 2.5 of the 2 points a match may miss is over the limit; no limit is no share
        expect(usedOf(check('trend_regime'))).toBeCloseTo(1.25);
        expect([usedOf(check('same_ends_sessions')), usedOf(check('cdl_star'))]).toEqual([null, null]);
        expect(['same_rewards_sessions', 'same_observations_one_stretch', 'trend_regime', 'cdl_star'].map((n) => stateOfCheck(check(n)).label)).toEqual(['Alike', 'Close to the limit', 'Differs', 'Not compared']);
        expect(stateOfCheck({ metric: 'not_run', passed: false, value: 1 }).label).toBe('Did not run');
    });

    it('is judged by the engines alone', () => {
        const { engines, modes, indicators, speed } = groupsOf(AUDIT_RUN.checks);
        expect([engines.length, indicators.length, speed.metric]).toEqual([6, 3, 'elapsed_s']);
        expect(modes.map((m) => [m.label, m.bars, m.rows.length])).toEqual([['Closed every day', 8998, 3], ['Positions kept overnight', 3999, 3]]);
        expect(sumOf(indicators)).toBe('1 of 3 alike, 1 differs, 1 not compared');
        expect(verdictOf(AUDIT_RUN)).toEqual({ words: 'The engines are alike in all 6 checks', tone: 'success', differs: false });
        expect(verdictOf({ ...AUDIT_RUN, result: { engines: { alike: 5, differ: 1, skipped: 0 }, indicators: null } })).toMatchObject({ words: 'The engines differ in 1 of 6 checks', tone: 'danger', differs: true });
        expect(verdictOf({ ...AUDIT_RUN, status: 'failed', result: null, why: '900 bars are too few' })).toMatchObject({ words: '900 bars are too few', tone: 'danger', differs: false });
        expect(verdictOf({ ...AUDIT_RUN, status: 'training' })).toBe(null);
    });

    it('sends only what counts: numbers of the indicators with the indicators, days only with a symbol', () => {
        const numbers = { window_size: '60', session_bars: '20,000', skip: '200' };
        expect(auditRequest(form({ source: 'made_up', profile: 'mtf_full', numbers }), OPTIONS)).toEqual({ profile: 'mtf_full', indicators: false, window_size: 60, session_bars: 20000 });
        expect(auditRequest(form({ source: 'broker', seconds: 300, from: '2026-12-01', to: '2026-12-10', indicators: true, numbers }), OPTIONS)).toEqual({
            symbol: 'NSE:NIFTY50-INDEX', source: 'broker', bar_seconds: 300, start_date: '2026-12-01', end_date: '2026-12-10', broker: 'fyers', dataSource: 'SPOT', profile: 'base', indicators: true, window_size: 60, session_bars: 20000, skip: 200,
        });
    });
});

describe('the page', () => {
    it('runs on saved bars of any size, with the days, the profile and the window of a training run', async () => {
        server.answers['POST /parity/start'] = { job_id: 'parity_new', message: 'Collecting the bars.' };
        await page();
        type('Bar size', '5');
        await waitFor(() => expect(lastCoverage()).toEqual({ symbol: 'NSE:NIFTY50-INDEX', series: 'spot', seconds: '5', purpose: 'audit' }));
        type(/What it sees/, 'mtf_full');
        type('Bars it looks back on', '60');
        await waitFor(() => expect(lastCoverage().window).toBe('60'));
        await waitFor(() => expect(startButton()).toBeEnabled());
        fireEvent.click(startButton());
        await waitFor(() => expect(sent('POST /parity/start')).toHaveLength(1));
        expect(sent('POST /parity/start')[0].body).toEqual({ symbol: 'NSE:NIFTY50-INDEX', source: 'saved', series: 'spot', bar_seconds: 5, start_date: '2026-11-23', end_date: '2026-12-24', profile: 'mtf_full', indicators: false, window_size: 60 });
    });

    it('made-up bars need no data; the indicators are extra, and bring their own numbers', async () => {
        server.answers['POST /parity/start'] = { job_id: 'parity_new' };
        await page();
        fireEvent.click(screen.getByRole('button', { name: /Made-up bars/ }));
        expect(screen.queryByLabelText('First day')).toBe(null);
        expect(screen.queryByLabelText('Bars to skip at the start')).toBe(null);
        fireEvent.click(screen.getByLabelText(/Also compare the indicators/));
        type('Bars to skip at the start', '-5');
        expect(startButton()).toBeDisabled();
        expect(screen.getByText('Bars to skip at the start: between 0 and 5,000.')).toBeInTheDocument();
        type('Bars to skip at the start', '300');
        fireEvent.click(startButton());
        await waitFor(() => expect(sent('POST /parity/start')[0]?.body).toEqual({ profile: 'base', indicators: true, skip: 300 }));
    });

    it('too few bars, or a container that is down: no start, and why', async () => {
        server.answers['GET /saved/coverage'] = { days: 1, bars: 900, first: '2026-12-24', last: '2026-12-24', from: '2026-12-24', to: '2026-12-24', stored: { days: 28, first: '2026-11-16', last: '2026-12-24' }, fits: { enough: false, needBars: 1100, words: '900 bars are too few: this audit needs 1,100.' } };
        await page();
        await waitFor(() => expect(screen.getAllByText('900 bars are too few: this audit needs 1,100.').length).toBeGreaterThan(0));
        expect(startButton()).toBeDisabled();
        server.answers['GET /options'] = { ...OPTIONS, profiles: [], api: { ok: false, error: 'The training container is not running.', down: true } };
        document.body.innerHTML = '';
        await page();
        fireEvent.click(screen.getByRole('button', { name: /Made-up bars/ }));
        expect(screen.getByText('The training container is not running.')).toBeInTheDocument();
        expect(startButton()).toBeDisabled();
    });

    it('shows the newest audit at once: the verdict, both ways it was played, and the indicators apart from it', async () => {
        withRuns(AUDIT_RUN, { ...AUDIT_RUN, jobId: 'older', startedAt: '2026-12-25T05:00:00.000Z' }, { jobId: 't', kind: 'train', status: 'completed', symbol: 'X', modelName: 'X', startedAt: '2026-12-25T05:00:00.000Z' });
        await page();
        const result = await screen.findByTestId('audit-result');
        await waitFor(() => expect(sent('GET /status').at(-1).query.logs).toBe(AUDIT_RUN.jobId));             // its checks come with its log
        expect(within(result).getByText('The engines are alike in all 6 checks')).toBeInTheDocument();
        expect(within(result).getByText(/NSE:NIFTY50-INDEX · 5s · saved bars, 3 days/)).toBeInTheDocument();
        expect(within(result).getByText(/MTF Full, looks back 100 bars, Nitro on the processor/)).toBeInTheDocument();
        const day = screen.getByRole('region', { name: 'Closed every day' });
        expect(within(day).getByText('8,998 bars, 972 trades in 2 sessions')).toBeInTheDocument();
        expect(within(day).getAllByText('Alike')).toHaveLength(3);
        expect(within(screen.getByRole('region', { name: 'Positions kept overnight' })).getByText('Close to the limit')).toBeInTheDocument();
        expect(screen.getByText(/A difference here changes no model/)).toBeInTheDocument();
        // seventy rows: cut down to what is worth a look
        const table = screen.getByRole('table', { name: 'Indicators' });
        expect(within(table).getByText('RSI_14_norm')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText(/Only what differs, comes close or was not compared \(2\)/));
        expect(within(table).queryByText('RSI_14_norm')).toBe(null);
        expect(within(table).getByText('335 mismatches')).toBeInTheDocument();
        expect(screen.getAllByTestId(/^audit-(older|parity_)/)).toHaveLength(2);
    });

    it('engines that differ: which check, from which bar on, and what to do until then', async () => {
        const words = 'bar 7 of 900, move [1, 0, 0, 0], position 1: paid 0.010000 and 0.000000, over False and False';
        withRuns({ ...AUDIT_RUN, result: { engines: { alike: 2, differ: 2, skipped: 0 }, indicators: null }, checks: [
            { ...check('same_rewards_sessions'), value: 0.01, passed: false, note: words }, { ...check('same_observations_sessions'), note: words }, { ...check('same_ends_sessions'), note: words },
            { name: 'same_moves_one_stretch', metric: 'not_run', value: 1, threshold: 0, bars: 0, passed: false, note: 'ValueError: shapes do not fit', about: 'engines' },
        ] });
        await page();
        expect((await screen.findAllByText('The engines differ in 2 of 4 checks')).length).toBeGreaterThan(0);
        expect(screen.getByText(/train with the Standard engine/)).toBeInTheDocument();
        expect(screen.getByText(`8,998 bars, ${words}`)).toHaveClass('text-danger');
        const stretch = screen.getByRole('region', { name: 'Positions kept overnight' });
        expect(within(stretch).getByText('ValueError: shapes do not fit')).toBeInTheDocument();
        expect(within(stretch).getByText('Did not run')).toBeInTheDocument();
        expect(screen.queryByRole('table', { name: 'Indicators' })).toBe(null);
    });

    it('a going audit says what it does and can be stopped; an old one can be shown again or deleted after a question', async () => {
        withRuns({ ...AUDIT_RUN, jobId: 'now', status: 'training', endedAt: null, result: null, checks: undefined, doing: 'Preparing the bars as a run does' }, { ...AUDIT_RUN, jobId: 'older', source: 'made up', barSeconds: null, days: null, symbol: 'made-up bars', modelName: 'made-up bars' });
        Object.assign(server.answers, { 'POST /stop-training': { message: 'ok' }, 'POST /data/delete': { message: 'Deleted.' } });
        await page();
        const result = await screen.findByTestId('audit-result');
        expect(within(result).getByText('Auditing')).toBeInTheDocument();
        expect(within(result).getByText('Now: Preparing the bars as a run does')).toBeInTheDocument();
        fireEvent.click(within(screen.getByTestId('audit-now')).getByRole('button', { name: 'Stop' }));
        await waitFor(() => expect(sent('POST /stop-training')[0]?.body).toEqual({ job_id: 'now', force: false }));
        const old = screen.getByTestId('audit-older');
        expect(within(old).getByText('5,000 made-up bars')).toBeInTheDocument();
        fireEvent.click(within(old).getByRole('button', { name: 'Show' }));
        await waitFor(() => expect(within(screen.getByTestId('audit-result')).getByText('5,000 made-up bars')).toBeInTheDocument());
        await waitFor(() => expect(sent('GET /status').at(-1).query.logs).toBe('older'));
        fireEvent.click(within(old).getByRole('button', { name: 'Delete' }));
        await waitFor(() => expect(sent('POST /data/delete')[0]?.body).toEqual({ name: 'jobs/older' }));
        expect(window.confirm).toHaveBeenCalled();
    });

    it('a server older than this page says to build it again', async () => {
        for (const k of Object.keys(server.answers)) delete server.answers[k];
        render(<ParityAuditDashboard />);
        expect((await screen.findAllByText(/The server is older than this page .* make nitro-deploy/)).length).toBeGreaterThan(0);
        expect(screen.queryByTestId('audit-form')).toBe(null);
    });

    it('among the runs of the AI Strategy Manager an audit tells its verdict', async () => {
        withRuns(AUDIT_RUN);
        render(<AiManager />);
        const card = await screen.findByTestId(`rl-run-${AUDIT_RUN.jobId}`);
        expect(within(card).getByText('Audit on NSE:NIFTY50-INDEX')).toBeInTheDocument();
        expect(within(card).getByText('The engines are alike in all 6 checks. The Parity Audit page has the details.')).toHaveClass('text-success');
    });
});
