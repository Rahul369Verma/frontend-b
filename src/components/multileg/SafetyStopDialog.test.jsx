/**
 * The Fyers safety stop's switch (4-Dec-2026, user: "can we remove and apply from the frontend?"):
 * the dialog shows where it stands and the cash it holds, asks the server what the change does
 * (a dry run), says what turning it off means, and on a LIVE deployment saves OFF only with the name typed.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { chipText, stateLine, holdLine, multProblem, times } from './safetyStopFormat.js';

const ON = { applies: true, enabled: true, mult: 2, multSet: true, legStopX: 1.5 };
const OFF = { ...ON, enabled: false };
const DEP = (ss = ON) => ({ _id: 'd1', name: 'nifty-atm-straddle (LIVE)', trade_mode: 'LIVE', safetyStop: ss });
const CAP = { deployments: [{ id: 'd1', stopHold: 94004, stopHoldSource: 'estimate' }, { id: 'd2', stopHold: 1 }] };

let ANSWER = null;
vi.mock('axios', () => {
    const get = vi.fn(() => Promise.resolve({ data: CAP }));
    const post = vi.fn((url, body) => Promise.resolve({ data: ANSWER(body) }));
    const api = { get, post, patch: vi.fn(), defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } } };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});
import axios from 'axios';
import SafetyStopDialog from './SafetyStopDialog.jsx';

// the server: off on LIVE needs the name (confirmNeeded on the dry run, refused without it)
const server = (body) => {
    const off = body.enabled === false;
    const changes = off ? [{ key: 'disaster_stop', before: null, after: false, appliesTo: 'the next entry' }]
        : body.mult === 2.5 ? [{ key: 'disaster_leg_mult', before: 2, after: 2.5, appliesTo: 'the next entry' }] : [];
    if (body.dryRun) return { ok: true, dryRun: true, changes, notes: [], confirmNeeded: off };
    if (off && body.confirm !== 'nifty-atm-straddle (LIVE)') return { ok: false, errors: ['type its name'] };
    return { ok: true, changes, safetyStop: off ? OFF : { ...ON, mult: body.mult ?? 2 } };
};

describe('safetyStopFormat', () => {
    it('words the state, the chip and the cash', () => {
        expect(times(2)).toBe('2×');
        expect(times(2.456)).toBe('2.46×');
        expect(chipText(ON)).toBe('🛡 Fyers stop 2×');
        expect(chipText(OFF)).toBe('🛡 Fyers stop off');
        expect(stateLine(ON)).toBe("On: a stop-loss order rests at Fyers on each sold leg, at 2× the leg's entry price, above the app's own 1.5× leg stop.");
        expect(stateLine({ ...ON, mult: 3, multSet: false })).toMatch(/at 3× the leg's entry price \(the default\)/);
        expect(stateLine(OFF)).toMatch(/^Off: no stop-loss order rests at Fyers/);
        expect(holdLine({ stopHold: 94004, stopHoldSource: 'estimate' }, true)).toBe("Fyers holds ₹94,004 in cash for these stops at today's prices (estimate), on top of the margin. Turned off, that cash is free for other strategies.");
        expect(holdLine({ stopHold: 1200, stopHoldSource: 'armed' }, true)).toMatch(/for these stops now/);
        expect(holdLine({ stopHold: 0, stopHoldIfOn: 200038 }, false)).toBe("Turned on, Fyers would hold about ₹2,00,038 in cash for these stops at today's prices, on top of the margin.");
        expect(holdLine({ stopHold: 0 }, false)).toBeNull();
        expect(holdLine(null, true)).toBeNull();
    });
    it('checks the multiple before asking the server', () => {
        expect(multProblem('', 1.5)).toBeNull();
        expect(multProblem('2', 1.5)).toBeNull();
        expect(multProblem('1', 1.5)).toMatch(/above 1/);
        expect(multProblem('abc', 1.5)).toMatch(/above 1/);
        expect(multProblem('1.5', 1.5)).toMatch(/above the app's 1.5× leg stop/);
    });
});

describe('SafetyStopDialog', () => {
    beforeEach(() => { ANSWER = server; vi.clearAllMocks(); });
    const saves = () => axios.post.mock.calls.filter(([, b]) => !b.dryRun);

    it('turning OFF a LIVE one: shows the cash it frees and the risk, and saves only with the name typed', async () => {
        const onSaved = vi.fn();
        render(<SafetyStopDialog dep={DEP()} onClose={() => {}} onSaved={onSaved} />);
        expect(screen.getByTestId('safety-now').textContent).toMatch(/Now — On: .* at 2× the leg's entry price/);
        expect((await screen.findByTestId('safety-hold')).textContent).toMatch(/Fyers holds ₹94,004 in cash/);
        fireEvent.click(screen.getByLabelText('Off'));
        await waitFor(() => expect(screen.getByTestId('safety-changes').textContent).toBe('disaster_stop: default → false — the next entry'));
        expect(axios.post.mock.calls.at(-1)).toEqual([expect.stringMatching(/\/multileg\/deployments\/d1\/safety-stop$/), { enabled: false, mult: 2, dryRun: true }]);
        expect(screen.getByTestId('safety-risk').textContent).toMatch(/close them yourself in the Fyers app/);
        const btn = screen.getByRole('button', { name: 'Turn off' });
        expect(btn.disabled).toBe(true);
        fireEvent.change(screen.getByLabelText('Type the deployment name to confirm'), { target: { value: 'nifty-atm-straddle' } });
        expect(btn.disabled).toBe(true);
        fireEvent.change(screen.getByLabelText('Type the deployment name to confirm'), { target: { value: 'nifty-atm-straddle (LIVE)' } });
        expect(btn.disabled).toBe(false);
        expect(saves()).toHaveLength(0);
        fireEvent.click(btn);
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(saves()[0][1]).toEqual({ enabled: false, mult: 2, confirm: 'nifty-atm-straddle (LIVE)' });
        expect(onSaved.mock.calls[0][0].safetyStop.enabled).toBe(false);
    });

    it('OFF now: says what turning it on would hold; on needs no name; a multiple at or below the leg stop is caught before asking', async () => {
        axios.get.mockImplementationOnce(() => Promise.resolve({ data: { deployments: [{ id: 'd1', stopHold: 0, stopHoldSource: 'none', stopHoldIfOn: 200038 }] } }));
        const onSaved = vi.fn();
        render(<SafetyStopDialog dep={DEP(OFF)} onClose={() => {}} onSaved={onSaved} />);
        expect((await screen.findByTestId('safety-hold')).textContent).toMatch(/would hold about ₹2,00,038/);
        expect(screen.queryByLabelText('Safety stop multiple')).toBeNull();
        fireEvent.click(screen.getByLabelText('On'));
        fireEvent.change(screen.getByLabelText('Safety stop multiple'), { target: { value: '1.4' } });
        expect(screen.getByText(/must sit above the app's 1.5× leg stop/)).toBeTruthy();
        fireEvent.change(screen.getByLabelText('Safety stop multiple'), { target: { value: '2.5' } });
        await waitFor(() => expect(screen.getByTestId('safety-changes').textContent).toMatch(/disaster_leg_mult: 2 → 2.5/));
        expect(screen.queryByLabelText('Type the deployment name to confirm')).toBeNull();
        expect(screen.queryByTestId('safety-risk')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(saves()[0][1]).toEqual({ enabled: true, mult: 2.5 });
    });

    it('a refusal from the server is shown and nothing is saved', async () => {
        ANSWER = (body) => (body.dryRun ? { ok: false, changes: [], errors: ['the broker safety stop (disaster_leg_mult 2×) must sit above the leg stop'] } : server(body));
        render(<SafetyStopDialog dep={DEP()} onClose={() => {}} onSaved={() => {}} />);
        expect((await screen.findByRole('alert')).textContent).toMatch(/must sit above the leg stop/);
        expect(screen.getByRole('button', { name: 'No change' }).disabled).toBe(true);
        expect(saves()).toHaveLength(0);
    });
});
