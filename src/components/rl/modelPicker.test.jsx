/** The Backtest page's lists of trained models: what can be chosen, what cannot and why. */
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ModelSelect, ModelVotes } from './ModelPicker.jsx';
import { choicesOf } from './rlModel.js';
import { MODELS } from './rl.fixture.js';

const FIVE = { model_name: 'BN5', symbol: 'NSE:NIFTYBANK-INDEX', bar_seconds: 300, model_file: 'BN5_ppo_final.zip', best_model: 'BN5_best.zip', problem: null };
const OLD = { model_name: 'old', symbol: 'NSE:NIFTY50-INDEX', model_file: 'old_ppo_final.zip', best_model: null, problem: 'It was trained before version 6.6. Train it again.' };
// what a server of before 26-Dec-2026 lists: no bar length, no problem
const PLAIN = { model_name: 'NSE:NIFTY50-INDEX', symbol: 'NSE:NIFTY50-INDEX', model_file: 'NSE_NIFTY50-INDEX_ppo_final.zip', best_model: null };
const ALL = [FIVE, OLD, PLAIN, ...MODELS];

function Page({ start, resolution = 5, votes = false }) {
    const [value, setValue] = useState(start);
    return <>{votes ? <ModelVotes models={ALL} resolution={resolution} value={value} onChange={setValue} /> : <ModelSelect models={ALL} resolution={resolution} value={value} onChange={setValue} />}<output>{JSON.stringify(value)}</output></>;
}
const said = () => JSON.parse(screen.getByRole('status').textContent);

describe('models on the Backtest page', () => {
    it('lists every weights file once, with the reason where it cannot be backtested', () => {
        const all = choicesOf([...ALL, { model_name: 'gone', model_file: null, best_model: 'gone_nitro_best.npz', problem: null, bar_seconds: 300 }], 5);
        expect(all.map((c) => c.file)).toEqual(['BN5_ppo_final.zip', 'BN5_best.zip', 'old_ppo_final.zip', 'NSE_NIFTY50-INDEX_ppo_final.zip', 'N_base_nitro_final.npz', 'N_base_nitro_best.npz', 'E2E_NIFTY_5s_nitro_final.npz', 'E2E_NIFTY_5s_nitro_best.npz', 'gone_nitro_best.npz']);
        expect(all.filter((c) => c.why).map((c) => c.name)).toEqual(['old (NSE:NIFTY50-INDEX)', ...Array(2).fill('N_base (NSE:NIFTY50-INDEX)'), ...Array(2).fill('E2E_NIFTY_5s (NSE:NIFTY50-INDEX)')]);
        expect([choicesOf([FIVE], 5)[0].other, choicesOf([FIVE], 15)[0].other, choicesOf([FIVE], 'D')[0].other, choicesOf([PLAIN], 15)[0].other]).toEqual([null, '5m', '5m', null]);
        expect(choicesOf(undefined, 5)).toEqual([]);
    });

    it('chooses one: the others are named with their reason, a wrong timeframe is said, a lost model stays visible', () => {
        const { unmount } = render(<Page start="" resolution={15} />);
        const list = screen.getByRole('combobox', { name: 'Target RL model' });
        const blocked = within(list).getByRole('group', { name: 'Cannot be backtested' });
        expect(within(blocked).getAllByRole('option').every((o) => o.disabled)).toBe(true);
        expect(within(blocked).getAllByRole('option').map((o) => o.textContent)).toContain('N_base (NSE:NIFTY50-INDEX), final: It learned on 5s bars, and backtests and live trading load bars of 1 minute and longer.');
        fireEvent.change(list, { target: { value: 'BN5_best.zip' } });
        expect(said()).toBe('BN5_best.zip');
        expect(screen.getByText(/learned on 5m bars and refuses any other length\. Set the resolution to 5m\./)).toBeTruthy();
        unmount();
        render(<Page start="deleted_ppo_final.zip" />);
        expect(screen.getByRole('combobox').value).toBe('deleted_ppo_final.zip');
        expect(screen.getByText(/deleted_ppo_final\.zip is not on this computer any more/)).toBeTruthy();
    });

    it('lets two or more vote, and a model that is lost or cannot be asked be taken out again', () => {
        render(<Page votes start={['BN5_ppo_final.zip', 'old_ppo_final.zip', 'deleted.zip']} />);
        const box = (name) => screen.getByRole('checkbox', { name });
        expect(screen.getAllByRole('checkbox').slice(0, 4).map((b) => b.disabled || b === box(/^old/))).toEqual([false, false, false, true]);      // those that can vote first
        expect(box(/^N_base .*\(final\)/).disabled).toBe(true);
        expect(box(/^old/).disabled).toBe(false);
        fireEvent.click(box(/^old/));
        fireEvent.click(box(/deleted\.zip is not on this computer/));
        expect(said()).toEqual(['BN5_ppo_final.zip']);
        expect(screen.getByText(/One model alone is no vote/)).toBeTruthy();
        fireEvent.click(box(/^BN5 .*\(best on validation\)/));
        expect(said()).toEqual(['BN5_ppo_final.zip', 'BN5_best.zip']);
        expect(screen.queryByText(/One model alone/)).toBeNull();
    });
});
