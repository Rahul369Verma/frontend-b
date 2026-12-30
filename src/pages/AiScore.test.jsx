/** The AI Score page on the real module's answer (aiScore.fixture.js): every number with its n, and nothing scored that cannot be. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import AiScore from './AiScore.jsx';
import { SCORE } from './aiScore.fixture.js';

vi.mock('axios');
const copy = (x) => JSON.parse(JSON.stringify(x));
const settle = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });
const text = () => document.body.textContent;
let data;
beforeEach(() => { data = copy(SCORE); axios.get.mockImplementation(async () => ({ data })); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const show = async () => { render(<MemoryRouter><AiScore /></MemoryRouter>); await settle(); };

describe('AI Score', () => {
    it('shows both populations with their counts, and says when the gap proves nothing', async () => {
        await show();
        expect(axios.get.mock.calls[0][1]).toEqual({ params: { days: 180 } });
        expect(text()).toContain('24 trades'); expect(text()).toContain('9 trades');
        expect(text()).toContain('NOT significant');
        expect(text()).toContain(SCORE.confirmedVsNoAi.note);
    });
    it('calls inverted confidence inverted, in the danger colour', async () => {
        await show();
        expect(screen.getByText(`correlation ${SCORE.calibration.correlation}`).className).toContain('text-danger');
        expect(text()).toContain('confidence is INVERTED');
        expect(text()).toContain('clears the rough 5% line');
    });
    it('a confidence that works is green, one that says nothing is amber, too few trades is neither', async () => {
        for (const [rho, cls] of [[0.4, 'text-success'], [0.02, 'text-warning'], [null, 'text-fg-4']]) {
            data.calibration.correlation = rho;
            await show();
            expect(screen.getByText(`correlation ${rho ?? '—'}`).className).toContain(cls);
            cleanup();
        }
    });
    it('a reject is counted and never scored', async () => {
        await show();
        expect(text()).toContain('Expectancy: UNOBSERVABLE'); expect(text()).toContain('no order was placed');
        expect(text()).toContain('no fill, no exit and no P&L');
    });
    it('says when every in-flight review was refused by the engine', async () => {
        await show(); expect(text()).toContain('Every review in this window was refused by the engine'); cleanup();
        data.reviews.applied.n = 1;
        await show(); expect(text()).not.toContain('Every review in this window was refused');
    });
    it('splits by model, worst trade included', async () => {
        await show();
        const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1).map((r) => r.textContent);
        expect(rows).toHaveLength(2);
        expect(rows.find((r) => r.includes('model-a'))).toContain('-₹510'); expect(rows.find((r) => r.includes('model-b'))).toContain('100%');
    });
    it('a window with nothing in it says so', async () => {
        data.calibration.buckets = []; data.byModel = []; data.confirmedVsNoAi.test = null; data.confirmedVsNoAi.noAi = null;
        await show();
        expect(text()).toContain('No confirmed trades carry a confidence score in this window.'); expect(text()).toContain('No confirmed trades in this window.');
        expect(text()).toContain('Too few trades on one side to test the gap');
    });
    it('only the window asked for last is shown', async () => {
        await show();
        let slow; const old = copy(SCORE); old.coverage.closedTrades = 777;
        axios.get.mockImplementation((_u, o) => (o.params.days === 365 ? new Promise((ok) => { slow = ok; }) : Promise.resolve({ data })));
        data.coverage.closedTrades = 30;
        fireEvent.click(screen.getByText('1y')); await settle();
        fireEvent.click(screen.getByText('30d')); await settle();
        await act(async () => { slow({ data: old }); });
        expect(text()).not.toContain('777');
    });
    it('a refusal shows the reason, and Refresh asks again', async () => {
        axios.get.mockImplementationOnce(async () => { const e = new Error('x'); e.response = { data: { error: 'the database is down' } }; throw e; });
        await show();
        expect(text()).toContain('Could not score'); expect(text()).toContain('the database is down');
        fireEvent.click(screen.getByRole('button', { name: 'Refresh' })); await settle();
        expect(text()).toContain('24 trades'); expect(text()).not.toContain('Could not score');
    });
});
