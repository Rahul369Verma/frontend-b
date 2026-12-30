/**
 * The RL tab of the AI Strategy Manager (26-Dec-2026, user: "update our AI Strategy Manager … it is not able to access 5
 * second data which we have saved"): saved bars from 5 seconds up with what a run really gets of them, refusals in the
 * server's words before anything starts, runs with their state, reason and end, models with the test on days they never saw,
 * and this page's settings. An older server, or a training container that is down, says so.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import AiManager from '../AiManager.jsx';
import { COVERAGE, DATA, HARDWARE, MODELS, OPTIONS, SAVED, SETTINGS } from './rl.fixture.js';
import { lastCoverage, sent, serveRl, server } from './rl.testServer.js';
import { blocks, coverageWords, estimateOf, formOf, nameOf, numberProblem, replaces, requestOf, stateOf } from './rlModel.js';

vi.mock('../viz/EquityChart.jsx', () => ({ default: () => null }));

const RUN = { jobId: 'NF5_1', kind: 'train', status: 'training', symbol: 'NSE:NIFTY50-INDEX', modelName: 'NF5', engineMode: 'NITRO', profile: 'base', timesteps: 60000, barSeconds: 5, source: 'saved spot', startedAt: '2026-12-26T05:00:00Z', endedAt: null, why: null, doing: null, stopping: null,
    days: { n: 23, first: '2026-11-23', last: '2026-12-24', bars: 103500, traded: 0.99 }, progress: { done: 0.25, speed: 28.4, text: 'Phase 1, update 9 of 35', etaS: 1500, moves: { hold: 40, buy: 20, sell: 20, exit_long: 10, exit_short: 10 }, val_win_rate: 0.41 }, logs: null, logBytes: 900, logCut: false };

const page = async () => { render(<AiManager />); return screen.findByTestId('rl-form'); };
const startButton = () => screen.getByRole('button', { name: /Start training/ });

serveRl();

describe('the form without React', () => {
    const today = '2026-12-26', form = (picks = {}, more = {}) => formOf(picks, { options: OPTIONS, saved: SAVED, today, ...more });

    it('shows what is possible now: a symbol, size, series or profile that went away is not kept', () => {
        expect(form()).toMatchObject({ source: 'saved', symbol: 'NSE:NIFTY50-INDEX', series: 'spot', seconds: 60, engine: 'STANDARD', profile: 'base', intraday: true, from: '', to: '' });
        expect(form({ symbol: 'NSE:GONE-EQ', seconds: 7, profile: 'mine', engine: 'TURBO', series: 'swap' })).toMatchObject({ symbol: 'NSE:NIFTY50-INDEX', seconds: 60, profile: 'base', engine: 'STANDARD', series: 'spot' });
        expect(form({ symbol: 'MCX:CRUDEOIL', seconds: 5 })).toMatchObject({ series: 'future', seconds: 5 });
        expect(form({}, { suggested: 'NITRO' }).engine).toBe('NITRO');
        // only 1-minute bars are saved: nothing shorter is offered
        const coarse = { ...SAVED, items: [{ ...SAVED.items[0], series: [{ key: 'spot', finest: 60, contracts: 1 }] }] };
        expect(form({ seconds: 5 }, { saved: coarse })).toMatchObject({ seconds: 60 });
        expect(form({ seconds: 5 }, { saved: coarse }).sizes[0].seconds).toBe(60);
        // a broker's history: six months, no bars under a minute, and a day's bars cannot be closed every day
        expect(form({ source: 'broker', seconds: 5 })).toMatchObject({ seconds: 60, from: '2026-06-29', to: '2026-12-25', broker: 'fyers', dataSource: 'SPOT' });
        expect(form({ source: 'broker', seconds: 86400 }).intraday).toBe(false);
    });

    it('sends only what was chosen, with the numbers of the chosen engine', () => {
        const numbers = { timesteps: '1,00,000', gamma: '0.97', nitro_n_envs: '64', n_envs: '8', n_epochs: '' };
        const standard = requestOf(form({ numbers, seconds: 5, from: '2026-11-23', to: '2026-12-24' }), OPTIONS);
        expect(standard).toEqual({ symbol: 'NSE:NIFTY50-INDEX', source: 'saved', series: 'spot', bar_seconds: 5, start_date: '2026-11-23', end_date: '2026-12-24', engine_mode: 'STANDARD', profile: 'base', intraday: true, customName: '', baseModel: '', exo_csv: '', curriculum: '30/30/40', timesteps: 100000, gamma: 0.97, n_envs: 8 });
        const nitro = requestOf(form({ numbers, engine: 'NITRO', source: 'broker' }), OPTIONS);
        expect([nitro.nitro_n_envs, nitro.n_envs, nitro.series, nitro.broker, nitro.dataSource]).toEqual([64, undefined, undefined, 'fyers', 'SPOT']);
    });

    it('names a wrong number, a model it would write over, and everything that stops a run', () => {
        const f = (key) => OPTIONS.fields.find((x) => x.key === key);
        expect([numberProblem(f('gamma'), ''), numberProblem(f('gamma'), 'x'), numberProblem(f('gamma'), '2'), numberProblem(f('n_epochs'), '2.5'), numberProblem(f('timesteps'), '5,00,000')]).toEqual([null, 'not a number', 'between 0.5 and 0.9999', 'a whole number, please', null]);
        const mine = form({ name: 'E2E_NIFTY_5s', engine: 'NITRO' });
        expect(replaces(mine, MODELS, [])).toMatchObject({ words: 'the Nitro model “E2E_NIFTY_5s”', used_by: [] });
        expect(replaces({ ...mine, engine: 'STANDARD' }, MODELS, [])).toBe(null);
        expect(replaces(form({ name: 'half' }), MODELS, [{ model_name: 'half' }]).words).toBe('the unfinished run “half”');
        expect(nameOf(form({ symbol: 'MCX:CRUDEOIL' }))).toBe('MCX_CRUDEOIL');
        const ready = { options: OPTIONS, saved: SAVED, coverage: { data: COVERAGE }, over: null };
        expect(blocks({ ...form(), from: '2026-11-23', to: '2026-12-24' }, ready)).toEqual([]);
        expect(blocks(form({ numbers: { gamma: '2' } }), { ...ready, over: { words: 'the model' }, coverage: { data: { ...COVERAGE, days: 0 } }, options: { ...OPTIONS, api: { ok: false, error: 'No container.' } } }))
            .toEqual(['No container.', 'There are no saved bars in these days.', 'Weight of later rewards: between 0.5 and 0.9999.', 'It would write over the model. Allow that, or type another name.']);
    });

    it('says what is missing from the bars, what is thin, and what the memory allows', () => {
        const w = coverageWords({ ...COVERAGE, thin: true, traded: 0.21, contracts: 3, onlyMinutes: { n: 12, days: ['2026-11-12', '2026-11-13'] }, missing: { n: 1, days: ['2026-12-01'] } }, { seconds: 5, freeMb: 400 });
        expect(w.main).toBe('1,03,500 bars of 23 days, 23 Nov 2026 to 24 Dec 2026');
        const all = w.notes.map((n) => n.text).join('\n');
        expect(all).toMatch(/only 1-minute bars of them are saved: 12 days, the last ones 12 Nov 2026, 13 Nov 2026/);
        expect(all).toMatch(/Trading days without saved bars: 1 Dec 2026/);
        expect(all).toMatch(/traded in only 21% of these 5s bars/);
        expect(all).toMatch(/3 contracts, one after the other/);
        expect(all).toMatch(/takes about 598 MB of memory and the training container has 400 MB free/);
        expect(estimateOf([RUN], 'NITRO', 28400)).toMatchObject({ seconds: 1000, name: 'NF5', going: true });
        expect(estimateOf([RUN], 'STANDARD', 1000)).toBe(null);
        expect([stateOf({ status: 'training', kind: 'evaluate' }).label, stateOf({ status: 'interrupted' }).label, stateOf({ status: 'odd' }).label]).toEqual(['Testing', 'Interrupted', 'odd']);
    });
});

describe('training on the saved bars', () => {
    it('offers 5-second bars, proposes the days, shows what the run gets, and sends exactly that', async () => {
        const form = await page();
        await waitFor(() => expect(lastCoverage()).toMatchObject({ symbol: 'NSE:NIFTY50-INDEX', series: 'spot', seconds: '60', window: '100', features: '76' }));
        fireEvent.change(within(form).getByLabelText('Bar size'), { target: { value: '5' } });
        await waitFor(() => expect(lastCoverage().seconds).toBe('5'));
        expect(lastCoverage().from).toBeUndefined();
        await waitFor(() => expect(screen.getByTestId('rl-coverage').textContent).toMatch(/1,03,500 bars of 23 days, 23 Nov 2026 to 24 Dec 2026.*Saved in all: 28 days, 16 Nov 2026 to 24 Dec 2026/));
        expect(within(form).getByLabelText('First day').value).toBe('2026-11-23');
        expect(form.textContent).toMatch(/A model on 5s bars can be trained, tested on days it never saw .* but not backtested or traded yet/);
        fireEvent.click(within(form).getByRole('button', { name: /^Nitro/ }));
        fireEvent.change(within(form).getByLabelText('Steps to learn'), { target: { value: '60,000' } });
        fireEvent.change(within(form).getByLabelText('Name of the model'), { target: { value: 'NF5' } });
        await waitFor(() => expect(startButton().disabled).toBe(false));
        fireEvent.click(startButton());
        await waitFor(() => expect(sent('POST /train')).toHaveLength(1));
        expect(sent('POST /train')[0].body).toMatchObject({ source: 'saved', series: 'spot', bar_seconds: 5, start_date: '2026-11-23', end_date: '2026-12-24', engine_mode: 'NITRO', customName: 'NF5', timesteps: 60000 });
        // the new run is opened, and only its log is asked for
        await waitFor(() => expect(sent('GET /status').at(-1).query.logs).toBe('NEW_1'));
    });

    it('does not start what cannot run, and says why where the button is', async () => {
        server.answers['GET /saved/coverage'] = { ...COVERAGE, bars: 300, fits: { enough: false, needBars: 802, prepareMb: 520, words: '300 bars are too few: with 100 bars to look back on, a run needs 802.' } };
        const form = await page();
        await waitFor(() => expect(document.getElementById('rl-why').textContent).toMatch(/300 bars are too few/));
        expect(startButton().disabled).toBe(true);
        server.answers['GET /saved/coverage'] = [503, { error: 'The saved bars cannot be read: the tunnel is down' }];
        fireEvent.change(within(form).getByLabelText('Bar size'), { target: { value: '30' } });
        await waitFor(() => expect(screen.getByTestId('rl-coverage').textContent).toMatch(/the tunnel is down/));
        // a broker's history needs no saved bars
        fireEvent.click(within(form).getByRole('button', { name: /A broker’s history/ }));
        await waitFor(() => expect(startButton().disabled).toBe(false));
        expect(within(form).queryByTestId('rl-coverage')).toBe(null);
    });

    it('never writes over a model without being told to', async () => {
        server.answers['GET /models/info'] = MODELS.map((m) => ({ ...m, used_by: [{ name: 'NF live', active: true }] }));
        const form = await page();
        fireEvent.click(within(form).getByRole('button', { name: /^Nitro/ }));
        fireEvent.change(within(form).getByLabelText('Name of the model'), { target: { value: 'E2E_NIFTY_5s' } });
        const box = await within(form).findByRole('checkbox', { name: /Write over the Nitro model “E2E_NIFTY_5s”.*“NF live” \(active\) trades with it/ });
        await waitFor(() => expect(document.getElementById('rl-why').textContent).toMatch(/It would write over/));
        expect(startButton().disabled).toBe(true);
        fireEvent.click(box);
        await waitFor(() => expect(startButton().disabled).toBe(false));
        fireEvent.click(startButton());
        await waitFor(() => expect(sent('POST /train')[0].body.replace).toBe(true));
    });

    it('a typed number shows its default and the way back; a wrong one stops the run', async () => {
        const form = await page();
        const steps = within(form).getByLabelText('Steps to learn');
        expect(steps.placeholder).toBe('5,00,000');
        fireEvent.change(steps, { target: { value: '10' } });
        expect(steps.getAttribute('aria-invalid')).toBe('true');
        await waitFor(() => expect(document.getElementById('rl-why').textContent).toMatch(/Steps to learn: between 1,000/));
        fireEvent.change(steps, { target: { value: '20000' } });
        fireEvent.click(within(form).getByRole('button', { name: /Back to 5,00,000/ }));
        expect(steps.value).toBe('');
        // the Nitro sizes say what Auto comes to on this computer
        fireEvent.click(within(form).getByRole('button', { name: /^Nitro/ }));
        await waitFor(() => expect(within(form).getByLabelText('Accounts trading side by side').placeholder).toBe('Auto (4)'));
        expect(form.textContent).toMatch(/One round: 4 accounts × 128 steps = 512 steps/);
    });
});

describe('runs', () => {
    const runs = (...jobs) => { server.answers['GET /status'] = { jobs, api: { ok: true, error: null } }; };

    it('shows what a run does, stops it with saving first, and ends it at once only after a question', async () => {
        runs(RUN);
        await page();
        const card = await screen.findByTestId('rl-run-NF5_1');
        expect(card.textContent).toMatch(/Training.*60,000 steps.*NSE:NIFTY50-INDEX · 5s · saved bars, 23 days \(23 Nov 2026 to 24 Dec 2026\), 1,03,500 bars/);
        expect(card.textContent).toMatch(/Phase 1, update 9 of 35.*28 steps a second · about 25 min left/);
        expect(card.textContent).toMatch(/41\.0% of its trades won/);
        runs({ ...RUN, progress: { done: 0.09, text: '5,313 of 60,000 steps', speed: null, etaS: null, moves: {} } });
        await waitFor(() => expect(screen.getByTestId('rl-run-NF5_1').textContent).toMatch(/5,313 of 60,000 steps.*known after its first learning round/), { timeout: 5000 });
        expect(screen.getByRole('button', { name: /RL Agent.*1 running/ })).toBeTruthy();
        runs({ ...RUN, status: 'stopping', stopping: { since: '2026-12-26T04:00:00.000Z', endAt: '2026-12-26T04:10:00.000Z', forced: false }, doing: 'Judging them on 15,525 validation bars' });
        fireEvent.click(within(card).getByRole('button', { name: 'Stop and save' }));
        await waitFor(() => expect(sent('POST /stop-training')[0]?.body).toEqual({ job_id: 'NF5_1', force: false }));
        await waitFor(() => expect(screen.getByTestId('rl-run-NF5_1').textContent).toMatch(/saves and judges what it learned, until 09:40 at the latest.*Now: Judging them on 15,525/));
        window.confirm.mockReturnValue(false);
        fireEvent.click(within(screen.getByTestId('rl-run-NF5_1')).getByRole('button', { name: 'Stop now' }));
        await waitFor(() => expect(window.confirm).toHaveBeenCalledTimes(2));
        expect(sent('POST /stop-training')).toHaveLength(1);
        window.confirm.mockReturnValue(true);
        fireEvent.click(within(screen.getByTestId('rl-run-NF5_1')).getByRole('button', { name: 'Stop now' }));
        await waitFor(() => expect(sent('POST /stop-training')[1]?.body).toEqual({ job_id: 'NF5_1', force: true }));
    });

    it('an ended run says why, its log is asked for when it is opened, and older ones are counted, not hidden', async () => {
        const done = Array.from({ length: 9 }, (_, i) => ({ ...RUN, jobId: `old_${i}`, modelName: `old_${i}`, status: i ? 'completed' : 'failed', why: i ? null : 'Linux ended the process (signal 9), which it does when memory runs out.', endedAt: '2026-12-26T06:00:00Z', progress: null }));
        server.answers['GET /status'] = ({ query }) => ({ jobs: done.map((j) => ({ ...j, logs: j.jobId === query.logs ? 'line 1\nline 2' : null })), api: { ok: true, error: null } });
        await page();
        const card = await screen.findByTestId('rl-run-old_0');
        expect(card.textContent).toMatch(/Failed.*memory runs out/);
        fireEvent.click(within(card).getByRole('button', { name: 'Log' }));
        await waitFor(() => expect(within(card).getByLabelText('Log of old_0').textContent).toBe('line 1\nline 2'));
        expect(within(card).getByRole('link', { name: /whole log/ }).href).toMatch(/\/api\/rl\/logs\?job_id=old_0$/);
        expect(screen.queryByTestId('rl-run-old_8')).toBe(null);
        fireEvent.click(screen.getByRole('button', { name: /Show all 9 ended runs/ }));
        expect(screen.getByTestId('rl-run-old_8')).toBeTruthy();
    });

    it('an unfinished run goes on from its copy, unless its bars are gone', async () => {
        const c = { model_name: 'half', engine_mode: 'NITRO', weights: 'half_checkpoint.npz', step: 30000, total_timesteps: 60000, pct_complete: 50, timestamp: '2026-12-26T05:00:00Z', training_params: {}, problem: null };
        server.answers['GET /checkpoints'] = { checkpoints: [c, { ...c, model_name: 'lost', problem: 'Its bars are not there any more.' }] };
        server.answers['POST /resume'] = { job_id: 'half_2' };
        await page();
        const row = (await screen.findByText('half')).closest('li'), lost = screen.getByText('lost').closest('li');
        expect(row.textContent).toMatch(/Saved at step 30,000 of 60,000 \(50%\)/);
        expect(lost.textContent).toMatch(/bars are not there any more/);
        expect(within(lost).getByRole('button', { name: 'Go on' }).disabled).toBe(true);
        fireEvent.click(within(row).getByRole('button', { name: 'Go on' }));
        await waitFor(() => expect(sent('POST /resume')[0].body).toEqual({ model_name: 'half' }));
        server.answers['DELETE /checkpoints/lost'] = { deleted: [] };
        fireEvent.click(within(lost).getByRole('button', { name: 'Delete' }));
        await waitFor(() => expect(sent('DELETE /checkpoints/lost')).toHaveLength(1));
    });
});

describe('models, kept data, computer and settings', () => {
    it('a model shows the test on days it never saw, why it cannot be asked, and a new test beside it', async () => {
        const mine = MODELS.find((m) => m.model_name === 'E2E_NIFTY_5s');
        server.answers['GET /models/info'] = [mine, { ...mine, model_name: 'OLD', model_file: 'OLD_ppo_final.zip', best_model: null, engine: 'STANDARD', problem: 'It was trained before version 6.6. Train it again.', can_predict: false, looked_ahead: true, tests: { final: null, best: null }, used_by: [{ name: 'NF live', active: true }] }];
        server.answers['GET /status'] = { jobs: [{ ...RUN, jobId: 't1', kind: 'evaluate', status: 'completed', modelFile: mine.model_file, endedAt: '2026-12-26T06:00:00Z', result: { sessions: 1, n_trades: 12, win_rate: 0.5, total_pnl: 30.5, avg_pnl: 2.54, sharpe: 1.2 } }], api: { ok: true, error: null } };
        server.answers['POST /evaluate'] = { job_id: 't2' };
        await page();
        const card = await screen.findByTestId('rl-model-E2E_NIFTY_5s'), old = screen.getByTestId('rl-model-OLD');
        // its test was cut short by the stop button, and the card says so
        expect(card.textContent).toMatch(/183 trades in 3 sessions, 13\.7% won, -1,581\.5 points \(-8\.64 a trade\), Sharpe -19\.26, held 7\.4 bars \(cut short by the stop button: not every session was judged\)/);
        expect(card.textContent).toMatch(/Stopped after 1,024 of 59,392 steps/);
        await waitFor(() => expect(card.textContent).toMatch(/Tested again .*12 trades in 1 session, 50\.0% won, \+30\.5 points/));
        expect(screen.getByTestId('rl-run-t1').textContent).toMatch(/12 trades, 50\.0% won, \+30\.5 points/);          // the list of runs says how the test went
        fireEvent.click(within(card).getAllByRole('button', { name: 'Test it again' })[0]);
        await waitFor(() => expect(sent('POST /evaluate')[0].body).toEqual({ model_file: mine.model_file, metadata_file: mine._metadata_file }));
        expect(old.textContent).toMatch(/cannot be asked.*used by NF live \(active\).*trained before version 6\.6.*higher-timeframe bars that were not over yet/);
        expect(within(old).getByRole('button', { name: 'Delete' }).disabled).toBe(true);
        // deleting names every file, and the copy that would come back
        server.answers[`DELETE /models/${mine.model_file}`] = { deleted: [] };
        fireEvent.click(within(card).getByRole('button', { name: 'Delete' }));
        await waitFor(() => expect(sent(`DELETE /models/${mine.model_file}`)).toHaveLength(1));
        expect(window.confirm.mock.calls[0][0]).toMatch(/Delete 3 files: .*E2E_NIFTY_5s_nitro_metadata\.json.*Hugging Face \(me\/rl-models\): it comes back/);
    });

    it('a model that is being trained says so instead of listing what is not known yet', async () => {
        const mine = MODELS.find((m) => m.model_name === 'N_base');
        server.answers['GET /models/info'] = [{ ...mine, timesteps: null, steps_done: null, data_length: null, _metadata_file: null, tests: undefined, problem: 'It has no metadata file, so nobody knows what it was trained on.', can_predict: false }];
        server.answers['GET /status'] = { jobs: [{ ...RUN, modelName: 'N_base', engineMode: 'NITRO', status: 'training' }], api: { ok: true, error: null } };
        await page();
        const card = await screen.findByTestId('rl-model-N_base');
        await waitFor(() => expect(card.textContent).toMatch(/being trained now.*Its best weights so far are saved\. Its test and what it learned from are written when the run ends\./));
        expect(card.textContent).not.toMatch(/unknown|not tested|nobody knows/);
        expect(within(card).getByRole('button', { name: 'Delete' }).disabled).toBe(true);
    });

    it('uploads the weights with their metadata file, and keeps the form when it is refused', async () => {
        server.answers['POST /upload'] = [409, { error: "There is a model file 'a_nitro_best.npz' already." }];
        await page();
        const form = screen.getByTestId('rl-upload'), file = (n) => new File(['PK'], n);
        fireEvent.change(within(form).getByLabelText('Weights (.zip or .npz)'), { target: { files: [file('a_nitro_best.npz')] } });
        fireEvent.change(within(form).getByLabelText('Its metadata file (.json)'), { target: { files: [file('a_nitro_metadata.json')] } });
        expect(within(form).queryByLabelText('Symbol')).toBe(null);
        fireEvent.submit(form);
        await waitFor(() => expect(within(form).getByRole('alert').textContent).toMatch(/already/));
        server.answers['POST /upload'] = { file: 'a_nitro_best.npz', complete: true };
        fireEvent.click(within(form).getByLabelText(/Write over a model file/));
        fireEvent.submit(form);
        await waitFor(() => expect(sent('POST /upload')).toHaveLength(2));
        expect([sent('POST /upload')[1].body.replace, sent('POST /upload')[1].body.metadata_file.name]).toEqual(['true', 'a_nitro_metadata.json']);
    });

    it('settings show their default, save, and show a refusal; the computer says what it has', async () => {
        server.answers['PUT /settings'] = ({ body }) => (body.stop_grace_min > 240 ? [400, { error: 'Time to save after Stop: a whole number between 1 and 240.' }] : { ...SETTINGS, fields: SETTINGS.fields.map((f) => (f.key in body ? { ...f, value: Number(body[f.key]), yours: true } : f)) });
        await page();
        const box = await screen.findByTestId('rl-settings'), machine = screen.getByTestId('rl-machine');
        await waitFor(() => expect(machine.textContent).toMatch(/3 of 12 threads \(the container's limit\)/));
        expect(machine.textContent).toMatch(/none that the container can see: both engines run on the processor/);
        const grace = within(box).getByLabelText('Time to save after Stop (minutes)'), save = () => within(grace.closest('span')).getByRole('button', { name: 'Save' });
        expect(grace.value).toBe('10');
        fireEvent.change(grace, { target: { value: '999' } }); fireEvent.click(save());
        await waitFor(() => expect(box.textContent).toMatch(/Not saved: Time to save after Stop: a whole number between 1 and 240/));
        fireEvent.change(grace, { target: { value: '30' } }); fireEvent.click(save());
        await waitFor(() => expect(sent('PUT /settings').at(-1).body).toEqual({ stop_grace_min: '30' }));
    });

    it('kept bars: what a model needs is named before it is deleted', async () => {
        server.answers['GET /data'] = { folder: '/d', items: [{ name: 'jobs/A_1', mb: 6.6, bars: true, modified: 1798239885, usedBy: ['E2E_NIFTY_5s'], status: 'stopped', kind: 'train' }, { name: 'PARITY_x.csv', mb: 95, bars: true, modified: 1798239885, usedBy: [], status: null, kind: 'old' }, { name: 'jobs/B_2', mb: 4, bars: true, modified: 1798239885, usedBy: [], status: 'training', kind: 'train' }] };
        server.answers['POST /data/delete'] = { message: 'Deleted.' };
        await page();
        fireEvent.click(await screen.findByRole('button', { name: 'Kept bars and logs' }));
        const row = (n) => screen.getByText(n).closest('li');
        expect(within(row('B_2')).getByRole('button', { name: 'Delete' }).disabled).toBe(true);
        fireEvent.click(within(row('A_1')).getByRole('button', { name: 'Delete' }));
        await waitFor(() => expect(sent('POST /data/delete')[0].body).toEqual({ name: 'jobs/A_1' }));
        expect(window.confirm.mock.calls[0][0]).toMatch(/“E2E_NIFTY_5s” cannot be tested again/);
        fireEvent.click(screen.getByRole('button', { name: /Delete what no model needs/ }));
        await waitFor(() => expect(sent('POST /data/delete')).toHaveLength(2));
        expect(sent('POST /data/delete')[1].body).toEqual({ name: 'PARITY_x.csv' });
    });
});

describe('when something is missing', () => {
    it('a training container that is down: its words, no start, and the models are still there', async () => {
        const down = 'The training container is not running (http://rl-api:5003). Start it with: make rl-up';
        server.answers['GET /options'] = { ...OPTIONS, profiles: [], api: { ok: false, error: down, down: true } };
        server.answers['GET /hardware'] = [503, { error: down }]; server.answers['GET /checkpoints'] = [503, { error: down }]; server.answers['GET /data'] = [503, { error: down }];
        server.answers['GET /status'] = { jobs: [], api: { ok: false, error: down, down: true } };
        await page();
        await waitFor(() => expect(document.getElementById('rl-why').textContent).toMatch(/make rl-up/));
        expect(startButton().disabled).toBe(true);
        expect(await screen.findByTestId('rl-model-E2E_NIFTY_5s')).toBeTruthy();
    });

    it('a server older than this page says to build it again, and its models can still be seen', async () => {
        server.answers = { 'GET /status': { jobs: [] }, 'GET /models/info': [{ symbol: 'BankNifty', timesteps: 5000, timestamp: '2026-02-01T00:00:00Z', model_file: 'BN_ppo_final.zip', file_size_kb: 900, _metadata_file: 'BN_metadata.json', action_distribution: { Hold: 97, Buy: 3 } }] };
        render(<AiManager />);
        expect((await screen.findAllByText(/older than this page/)).length).toBeGreaterThan(0);
        const card = await screen.findByTestId('rl-model-BankNifty');
        expect(card.textContent).toMatch(/5,000 steps.*Hold is 97% of its moves: it has settled on one thing/);
        expect(within(card).getByRole('link', { name: 'BN_ppo_final.zip' }).href).toMatch(/\/api\/rl\/models\/download\/BN_ppo_final\.zip$/);
    });

    it('the static model keeps its own tab, with its backtest', async () => {
        await page();
        fireEvent.click(screen.getByRole('button', { name: /Static Model/ }));
        expect(screen.getByRole('button', { name: 'Train Model' })).toBeTruthy();
        expect(screen.getByText('AI Backtest')).toBeTruthy();
        expect(screen.queryByTestId('rl-tab')).toBe(null);
    });
});
