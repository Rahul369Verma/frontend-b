/**
 * Standard and Nitro on the optimizer pages (26-Dec-2026, user: "can we have this NITRO feature in our AUTO optimizer …
 * based on our needs and the resources on which our system is deployed"): both modes with their real numbers, this
 * computer's default and settings saved from the page, a refusal in the server's words, and the switch on a running run.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ status: null, put: null }));
vi.mock('axios', () => {
    const api = {
        get: vi.fn(async () => { if (!mocks.status) throw new Error('404'); return { data: mocks.status }; }),
        put: vi.fn(async (url, body) => { if (mocks.put) throw Object.assign(new Error('400'), { response: { data: { error: mocks.put } } }); return { data: body }; }),
        post: vi.fn(async () => ({ data: { ok: true, compute: { mode: 'nitro', workers: 16, target: 16 } } })),
    };
    return { default: api, ...api };
});
import axios from 'axios';
import ComputePicker from './ComputePicker.jsx';
import RunCompute from './RunCompute.jsx';
import useCompute from './useCompute.js';
import { COMPUTE, REFUSED } from './compute.fixture.js';
import { machineText, modeInForce, runComputeText, settingRows, workersText } from './computeModel.js';

function Page({ onPick = () => {}, picked = null }) {
    const compute = useCompute({ bars: 168000 });
    return <ComputePicker compute={compute} picked={picked} onPick={onPick} />;
}

describe('computer power', () => {
    beforeEach(() => { vi.clearAllMocks(); mocks.status = COMPUTE; mocks.put = null; });

    it('shows both modes with what they come to on this computer, and which one is its default', async () => {
        const onPick = vi.fn();
        render(<Page onPick={onPick} />);
        const box = await screen.findByTestId('compute-picker');
        expect(within(box).getByRole('button', { name: /Standard\s*15 workers/ }).getAttribute('aria-pressed')).toBe('true');
        const nitro = within(box).getByRole('button', { name: /Nitro\s*6 now, up to 16 workers/ });
        expect(within(box).getByTestId('compute-why').textContent).toMatch(/16 CPU threads, one kept free/);
        expect(box.textContent).toMatch(/This computer: Standard \(default\)/);
        fireEvent.click(nitro);
        expect(onPick).toHaveBeenCalledWith('nitro');
        expect(axios.get.mock.calls[0][1].params.bars).toBe(168000);
    });

    it('a mode picked for one run can become this computer’s, and the settings show automatic and yours', async () => {
        const onPick = vi.fn();
        render(<Page picked="nitro" onPick={onPick} />);
        const box = await screen.findByTestId('compute-picker');
        expect(box.textContent).toMatch(/For this run only/);
        expect(within(box).getByTestId('compute-why').textContent).toMatch(/12 GB is free, 2\.3 GB stays free/);
        fireEvent.click(within(box).getByRole('button', { name: /always use Nitro here/ }));
        await waitFor(() => expect(onPick).toHaveBeenCalledWith(null));
        expect(axios.put.mock.calls[0][1]).toEqual({ mode: 'nitro' });
        fireEvent.click(within(box).getByRole('button', { name: /This computer and Nitro/ }));
        const settings = within(box).getByTestId('compute-settings');
        expect(settings.textContent).toMatch(/16 CPU threads · 15 GB of memory, 12 GB free now · Test CPU/);
        expect(settings.textContent).toMatch(/default · automatic \(2\.3 GB\)/);
        fireEvent.change(within(settings).getByLabelText('Memory kept free (MB)'), { target: { value: '4000' } });
        fireEvent.click(within(settings).getAllByRole('button', { name: 'Save' })[1]);
        await waitFor(() => expect(axios.put.mock.calls.at(-1)[1]).toEqual({ reserveMb: 4000 }));
    });

    it('how much memory a worker keeps for finished work is shown, explained and saved (29-Dec-2026)', async () => {
        render(<Page />);
        const box = await screen.findByTestId('compute-picker');
        fireEvent.click(within(box).getByRole('button', { name: /This computer and Nitro/ }));
        const settings = within(box).getByTestId('compute-settings');
        expect(settings.textContent).toMatch(/default · automatic \(420 MB\)/);
        expect(settings.textContent).toMatch(/Less makes a run slower\. The results are the same\./);
        fireEvent.change(within(settings).getByLabelText('Memory for finished work (MB)'), { target: { value: '300' } });
        fireEvent.click(within(settings).getAllByRole('button', { name: 'Save' })[3]);
        await waitFor(() => expect(axios.put.mock.calls.at(-1)[1]).toEqual({ keepMb: 300 }));
    });

    it('a server from before that setting shows no row for it', () => {
        const { keepMb, ...before } = COMPUTE.settings;
        expect(keepMb.automatic).toBe(420);
        expect(settingRows(before)).toHaveLength(3);
    });

    it('says why a save was refused, and back to automatic is one click', async () => {
        mocks.status = { ...COMPUTE, settings: { ...COMPUTE.settings, mode: { value: 'nitro', default: 'standard', yours: true }, reserveMb: { ...COMPUTE.settings.reserveMb, value: 4000, yours: true } } };
        render(<Page />);
        const box = await screen.findByTestId('compute-picker');
        expect(box.textContent).toMatch(/This computer: Nitro \(yours\)/);
        fireEvent.click(within(box).getByRole('button', { name: /This computer and Nitro/ }));
        fireEvent.click(within(box).getByRole('button', { name: /back to automatic \(2\.3 GB\)/ }));
        await waitFor(() => expect(axios.put.mock.calls[0][1]).toEqual({ reserveMb: null }));
        mocks.put = 'Memory kept free: at least 1,580 MB.';
        fireEvent.click(within(box).getByRole('button', { name: /back to Standard/ }));
        expect((await within(box).findByRole('alert')).textContent).toMatch(/Not saved: Memory kept free: at least 1,580 MB/);
    });

    it('where the trading engines run, Nitro cannot be picked and the page says why', async () => {
        mocks.status = REFUSED;
        render(<Page picked="nitro" />);
        const box = await screen.findByTestId('compute-picker');
        expect(within(box).getByRole('button', { name: /Nitro\s*not on this server/ }).disabled).toBe(true);
        expect(box.textContent).toMatch(/Nitro: the trading engines run on this server/);
        expect(within(box).getByRole('button', { name: /Standard/ }).getAttribute('aria-pressed')).toBe('true');
    });

    it('a server without the modes offers nothing', async () => {
        mocks.status = null;
        const { container } = render(<Page />);
        await waitFor(() => expect(axios.get).toHaveBeenCalled());
        expect(container.textContent).toBe('');
    });

    it('a running run shows its workers, every change with its reason, and switches', async () => {
        const job = {
            jobId: 'j1', status: 'running',
            compute: { mode: 'nitro', follows: true, workers: 9, target: 16, workerMb: 700, workerMbMeasured: true, why: 'start', changes: [
                { at: '2026-12-26T04:00:00.000Z', from: 6, to: 11, why: '9 GB of memory is free: a worker joins' },
                { at: '2026-12-26T05:00:00.000Z', from: 11, to: 9, why: '1.2 GB of memory is free, under the 2.3 GB kept free: 2 workers leave after the test in hand' }] },
        };
        const onSwitched = vi.fn();
        render(<RunCompute job={job} status={COMPUTE} onSwitched={onSwitched} />);
        const box = screen.getByTestId('run-compute');
        expect(box.textContent).toMatch(/Nitro: 9 of up to 16 workers/);
        expect(box.textContent).toMatch(/measured 700 MB each/);
        expect(box.textContent).toMatch(/2 workers leave after the test in hand/);
        fireEvent.click(within(box).getByRole('button', { name: /2 changes of its workers/ }));
        expect(within(box).getAllByRole('listitem')).toHaveLength(2);
        fireEvent.click(within(box).getByRole('button', { name: 'Switch to Standard' }));
        await waitFor(() => expect(onSwitched).toHaveBeenCalled());
        expect(axios.post.mock.calls[0]).toEqual([expect.stringMatching(/\/multileg\/optimize\/j1\/compute$/), { mode: 'standard' }]);
    });

    it('a finished run, or one from before the modes, offers no switch', () => {
        const { container, rerender } = render(<RunCompute job={{ jobId: 'a', status: 'done', compute: { mode: 'standard', workers: 11, target: 11, why: '11 workers: 12 CPU threads, one kept free' } }} status={COMPUTE} />);
        expect(screen.queryByRole('button', { name: /Switch/ })).toBeNull();
        expect(container.textContent).toMatch(/Standard: 11 workers/);
        rerender(<RunCompute job={{ jobId: 'a', status: 'running', workers: 11 }} status={COMPUTE} />);
        expect(container.textContent).toBe('');
    });

    it('the words', () => {
        expect(workersText({ workers: 1, target: 1 })).toBe('1 worker');
        expect(modeInForce(COMPUTE, 'nitro')).toBe('nitro');
        expect(modeInForce(REFUSED, 'nitro')).toBe('standard');
        expect(runComputeText({ mode: 'nitro', workers: 16, target: 16, follows: true })).toBe('Nitro: 16 workers');
        expect(machineText({ cores: 2, threadsInMachine: 12, totalMemMb: 900, freeMemMb: 200 })).toBe('2 CPU threads (of 12: this container is limited) · 900 MB of memory, 200 MB free now');
        expect(settingRows(COMPUTE.settings).map((r) => r.text)).toEqual(['automatic (16)', 'automatic (2.3 GB)', 'automatic (1.5 GB)', 'automatic (420 MB)']);
    });
});
