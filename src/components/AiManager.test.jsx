/** AI Manager, the static model (31-Dec-2026): what it is trained and tested on, and why it cannot start. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('./rl/RlTab.jsx', () => ({ default: () => <p>rl tab</p> }));
vi.mock('./rl/rlApi.js', () => ({ useRuns: () => ({ runs: [] }) }));
vi.mock('./viz/EquityChart.jsx', () => ({ default: ({ rows, base }) => <pre data-testid="equity">{JSON.stringify({ n: rows.length, base })}</pre> }));
import { toast } from './toastStore.js';
import AiManager from './AiManager.jsx';

let net, sent;
const ok = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
beforeEach(() => {
    sent = []; net = { status: ok({ status: 'ready', model_trained: true }) };
    vi.stubGlobal('fetch', vi.fn(async (url, o) => { const k = url.replace(/^.*\/api\/ai\//, ''); if (o?.body) sent.push([k, JSON.parse(o.body)]); const x = net[k]; if (x instanceof Error) throw x; return x; }));
    vi.spyOn(toast, 'error').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());
const total = () => screen.getByText('Total Return').parentElement.textContent;
const show = async () => { const r = render(<MemoryRouter><AiManager /></MemoryRouter>); fireEvent.click(screen.getByRole('button', { name: /Static Model/ })); await waitFor(() => expect(screen.queryByText('Checking…')).toBe(null)); return r; };
const change = (label, value, i = 0) => fireEvent.change(screen.getAllByLabelText(label)[i], { target: { value } });

describe('the static model', () => {
    it('is trained as typed, and is then tested on the symbol it learned', async () => {
        net.train = ok({ metrics: { val_accuracy: 0.512, val_f1: 0.4, iterations: 30, loss: 0.69 } }); net.backtest = ok({ total_pnl: -120.5, win_rate: 0.4, total_trades: 9, max_drawdown: 300, equity_curve: [{ equity: 100000 }, { equity: 99880 }] }); await show();
        change('Symbol', 'NSE:NIFTY50-INDEX'); change('Epochs', ''); change('Epochs', '20'); change('Start Date', '2026-01-01'); change('End Date', '2026-06-30'); fireEvent.click(screen.getByRole('button', { name: 'Train Model' })); expect(await screen.findByText('51.2%')).toBeInTheDocument();
        expect(sent[0]).toEqual(['train', { symbol: 'NSE:NIFTY50-INDEX', lookback: 10, epochs: 20, startDate: '2026-01-01', endDate: '2026-06-30' }]); expect(screen.getAllByLabelText('Symbol')[1].value).toBe('NSE:NIFTY50-INDEX');
        fireEvent.click(screen.getByText('Standard AI')); fireEvent.change(screen.getByLabelText('Confidence Threshold'), { target: { value: '0.7' } }); change('Start Date', '2026-07-01', 1); change('End Date', '2026-07-31', 1); fireEvent.click(screen.getByRole('button', { name: 'Run Backtest' }));
        expect(await screen.findByText('₹-120.50')).toBeInTheDocument(); expect(total()).toBe('Total Return₹-120.50'); expect(sent[1]).toEqual(['backtest', { strategy: 'ai_prediction', symbol: 'NSE:NIFTY50-INDEX', startDate: '2026-07-01', endDate: '2026-07-31', capital: 100000, params: { confidence_threshold: 0.7, use_adaptive_risk: true, use_ai_prediction: true } }]); expect(JSON.parse(screen.getByTestId('equity').textContent)).toEqual({ n: 2, base: 100000 });
    });
    it('another symbol can be tested, with or without the changing target and stop', async () => { net.backtest = ok({ error: 'no candles' }, 500); await show(); change('Symbol', 'MCX:GOLD', 1); fireEvent.click(screen.getByLabelText('Enable Dynamic TP/SL Scaling')); fireEvent.click(screen.getByRole('button', { name: 'Run Backtest' })); await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Backtest Error: no candles')); expect(sent[0][1]).toMatchObject({ strategy: 'ai_adaptive', params: { use_adaptive_risk: false } }); });
    it('a figure the service did not send is a dash', async () => { net.train = ok({ metrics: {} }); net.backtest = ok({ equity_curve: [] }); await show(); fireEvent.click(screen.getByRole('button', { name: 'Train Model' })); await screen.findByText('Training Results'); fireEvent.click(screen.getByRole('button', { name: 'Run Backtest' })); await screen.findByText('Backtest Performance'); expect(total()).toBe('Total Return—'); expect(document.body.textContent).not.toMatch(/NaN|undefined/); });
    it('no model, a service that is down and a refusal are three different reasons', async () => {
        net.status = ok({ status: 'ready', model_trained: false }); const a = await show(); expect(screen.getByText('Model must be trained first')).toBeInTheDocument(); expect(screen.getByText('No Model Loaded')).toBeInTheDocument(); a.unmount();
        net.status = ok({ status: 'offline', error: 'connect ECONNREFUSED' }); const b = await show(); expect(screen.getByText(/The AI service is not answering: connect ECONNREFUSED/)).toBeInTheDocument(); expect(screen.queryByText('Model must be trained first')).toBe(null); b.unmount();
        net.status = ok({ error: 'not your page' }, 403); await show(); expect(screen.getByText(/not answering: not your page/)).toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Run Backtest' }).disabled).toBe(true); net.status = ok({ model_trained: true }); fireEvent.click(screen.getByRole('button', { name: 'Refresh status' })); expect(await screen.findByText('Model Active')).toBeInTheDocument();
    });
    it('a training or a test that fails says why', async () => {
        net.train = ok({ detail: 'No training data found' }, 404); await show(); fireEvent.click(screen.getByRole('button', { name: 'Train Model' })); await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Training Error: No training data found'));
        net.train = new Error('offline'); net.backtest = new Error('offline'); fireEvent.click(await screen.findByRole('button', { name: 'Train Model' })); await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Training Failed: offline')); fireEvent.click(screen.getByRole('button', { name: 'Run Backtest' })); await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Backtest Failed: offline'));
    });
});
