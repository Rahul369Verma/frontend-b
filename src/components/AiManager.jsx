import React, { useState, useEffect } from 'react';
import { FaRobot, FaBrain, FaChartLine, FaPlay, FaSync, FaExclamationTriangle } from 'react-icons/fa';
import EquityChart from './viz/EquityChart.jsx';

const API_URL  = `${API_BASE}/api/ai`;

import { INSTRUMENT_CONFIG } from '../constants';
import { useChartTheme } from '../theme/chartTheme.js';
import { API_BASE } from '../config/api.js';
import { toast } from './toastStore.js';
import { pnlTone } from './viz/tokens';
import DocLink from './DocLink.jsx';
import WholeNumberInput from './WholeNumberInput.jsx';
import RlTab from './rl/RlTab.jsx';
import { useRuns } from './rl/rlApi.js';
import { isActive } from './rl/rlModel.js';

/** The day `n` days ago on the market's clock, as a date field wants it. */
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const SYMBOL_GROUPS = [
    ['Indices', (k) => !k.includes('-EQ') && !k.startsWith('MCX:')], ['Stocks', (k) => k.includes('-EQ')], ['Commodities (MCX)', (k) => k.startsWith('MCX:')],
];
const SymbolOptions = () => SYMBOL_GROUPS.map(([label, mine]) => (
    <optgroup key={label} label={label}>
        {Object.entries(INSTRUMENT_CONFIG).filter(([k]) => mine(k)).map(([key, config]) => <option key={key} value={key}>{config.underlying || key}</option>)}
    </optgroup>
));
const FIELD = 'w-full bg-slate-900 border border-line rounded p-2 mt-1 text-sm focus:border-indigo-500 outline-none';
/** A figure the service did not send is a dash, never "NaN%" or "₹undefined". */
const fixed = (v, digits, times = 1) => (typeof v === 'number' && Number.isFinite(v) ? (v * times).toFixed(digits) : null);
const percent = (v) => (fixed(v, 1, 100) == null ? '—' : `${fixed(v, 1, 100)}%`);
const rupees = (v) => (fixed(v, 2) == null ? '—' : `₹${fixed(v, 2)}`);
/** Why a backtest cannot start, or null when it can. A service that is down, or not asked yet, is not "no model". */
const notReady = (s) => {
    if (s.model_trained) return null;
    if (s.status === 'loading') return 'Checking for a trained model…';
    if (s.status === 'offline') return `The AI service is not answering${s.error ? `: ${s.error}` : ''}. Refresh asks again.`;
    return 'Model must be trained first';
};
const MODEL_STATE = { loading: 'Checking…', offline: 'AI service not answering' };

const AiManager = () => {
    // The equity curve is recharts, so its colours have to be concrete strings
    // for the active theme rather than var() references.
    const ct = useChartTheme();
    const [status,        setStatus]        = useState({ status: 'loading', model_trained: false });
    const [loadingStatus, setLoadingStatus] = useState(false);
    const [activeTab,     setActiveTab]     = useState('rl');   // RL Agent is the default tab

    // Static model training
    const [trainConfig,  setTrainConfig]  = useState(() => ({ symbol: 'NSE:NIFTYBANK-INDEX', start_date: daysAgo(210), end_date: daysAgo(31), epochs: 50, lookback: 10 }));
    const [training,     setTraining]     = useState(false);
    const [trainMetrics, setTrainMetrics] = useState(null);

    // The RL agent's runs: read here, so the tab shows how many are going whichever tab is open
    const [openRun, setOpenRun] = useState(null);
    const runs = useRuns(openRun), going = runs.runs.filter(isActive).length;

    // Backtest
    const [backtestConfig, setBacktestConfig] = useState(() => ({      // the days after its training data
        strategy: 'ai_adaptive', symbol: 'NSE:NIFTYBANK-INDEX',
        start_date: daysAgo(30), end_date: daysAgo(1), capital: 100000,
        params: { confidence_threshold: 0.6, use_adaptive_risk: true }
    }));
    const [backtesting,    setBacktesting]    = useState(false);
    const [backtestResult, setBacktestResult] = useState(null);

    useEffect(() => { fetchStatus(); }, []);

    const fetchStatus = async () => {
        setLoadingStatus(true);
        try {
            const res  = await fetch(`${API_URL}/status`);
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
            setStatus(data);
        } catch (err) {
            setStatus({ status: 'offline', error: err.message });
        } finally {
            setLoadingStatus(false);
        }
    };

    // ── Static training ───────────────────────────────────────────────────────
    const handleTrain = async () => {
        setTraining(true);
        setTrainMetrics(null);
        try {
            const res  = await fetch(`${API_URL}/train`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ symbol: trainConfig.symbol, lookback: trainConfig.lookback, epochs: trainConfig.epochs, startDate: trainConfig.start_date, endDate: trainConfig.end_date })
            });
            const data = await res.json();
            if (res.ok) {
                setTrainMetrics(data.metrics); fetchStatus();
                setBacktestConfig((c) => ({ ...c, symbol: trainConfig.symbol }));      // the model there now was trained on this one
            }
            else toast.error("Training Error: " + (data.error || data.detail));
        } catch (err) {
            toast.error("Training Failed: " + err.message);
        } finally {
            setTraining(false);
        }
    };

    // ── Backtest ──────────────────────────────────────────────────────────────
    const handleBacktest = async () => {
        setBacktesting(true); setBacktestResult(null);
        try {
            const res  = await fetch(`${API_URL}/backtest`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    strategy: backtestConfig.strategy, symbol: backtestConfig.symbol,
                    startDate: backtestConfig.start_date, endDate: backtestConfig.end_date,
                    capital: backtestConfig.capital,
                    params: { ...backtestConfig.params, use_ai_prediction: true }
                })
            });
            const data = await res.json();
            if (res.ok) setBacktestResult(data);
            else toast.error("Backtest Error: " + (data.error || data.detail));
        } catch (err) { toast.error("Backtest Failed: " + err.message); }
        finally { setBacktesting(false); }
    };

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <div className="p-6 text-fg font-sans">

            {/* Header */}
            <div className="flex justify-between items-center mb-8">
                <div className="flex items-center gap-3">
                    <div className="p-3 bg-indigo-500/10 rounded-xl border border-indigo-500/20">
                        <FaRobot className="w-8 h-8 text-indigo-400" />
                    </div>
                    <div>
                        <h1 className="text-xl font-bold text-fg flex items-center gap-2">AI Strategy Manager <DocLink to="ai-manager" label="Guide" className="text-xs" /></h1>
                        <div className="flex items-center gap-2 text-sm text-fg-4">
                            {activeTab === 'static' && <><span className={`w-2 h-2 rounded-full ${status.model_trained ? 'bg-emerald-500' : 'bg-rose-500'}`} />{status.model_trained ? 'Model Active' : MODEL_STATE[status.status] || 'No Model Loaded'}</>}
                            {activeTab === 'rl' && 'Trains an agent on the platform’s own bars, from 5 seconds up, and tests it on days it never saw.'}
                        </div>
                    </div>
                </div>
                {activeTab === 'static' && (
                    <button onClick={fetchStatus} aria-label="Refresh status" title="Refresh status" className="p-2 hover:bg-slate-800 rounded-lg transition-colors">
                        <FaSync className={`w-5 h-5 text-fg-4 ${loadingStatus ? 'animate-spin' : ''}`} />
                    </button>
                )}
            </div>

            {/* Tabs */}
            <div className="flex border-b border-line mb-6">
                <button type="button" aria-pressed={activeTab === 'rl'}
                    className={`pb-2 px-4 font-semibold text-sm transition-colors ${activeTab === 'rl' ? 'border-b-2 border-indigo-500 text-indigo-400' : 'text-fg-4 hover:text-fg-2'}`}
                    onClick={() => setActiveTab('rl')}
                >
                    <FaRobot className="inline mr-2" />RL Agent
                    {going > 0 && <span className="ml-1.5 text-3xs px-1.5 py-0.5 rounded-full bg-indigo-500 text-white font-bold whitespace-nowrap">{going} running</span>}
                </button>
                <button type="button" aria-pressed={activeTab === 'static'}
                    className={`pb-2 px-4 font-semibold text-sm transition-colors ${activeTab === 'static' ? 'border-b-2 border-purple-500 text-purple-400' : 'text-fg-4 hover:text-fg-2'}`}
                    onClick={() => setActiveTab('static')}
                >
                    <FaBrain className="inline mr-2" />Static Model
                </button>
                <DocLink to={activeTab === 'rl' ? 'ai-manager#rl' : 'ai-manager#static'} label="About this tab" className="ml-auto self-center pb-2" />
            </div>

            {activeTab === 'rl' && <RlTab runs={runs} open={openRun} onOpen={setOpenRun} />}

            {activeTab === 'static' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left: training */}
                <div className="space-y-6">
                    <div className="bg-slate-800/50 border border-line rounded-xl p-6">
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="aimanager-symbol-1" className="text-xs text-fg-4 uppercase tracking-wider font-bold">Symbol</label>
                                    <select id="aimanager-symbol-1" value={trainConfig.symbol} onChange={(e) => setTrainConfig({...trainConfig, symbol: e.target.value})} className="w-full bg-slate-900 border border-line rounded p-2 mt-1 text-sm focus:border-indigo-500 outline-none">
                                        <SymbolOptions />
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="aimanager-epochs-2" className="text-xs text-fg-4 uppercase tracking-wider font-bold">Epochs</label>
                                    <WholeNumberInput id="aimanager-epochs-2" value={trainConfig.epochs} onChange={(epochs) => setTrainConfig((c) => ({ ...c, epochs }))} className="w-full bg-slate-900 border border-line rounded p-2 mt-1 text-sm focus:border-indigo-500 outline-none" />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="aimanager-start-date-3" className="text-xs text-fg-4 uppercase tracking-wider font-bold">Start Date</label>
                                    <input id="aimanager-start-date-3" type="date" value={trainConfig.start_date} onChange={(e) => setTrainConfig({...trainConfig, start_date: e.target.value})} className="w-full bg-slate-900 border border-line rounded p-2 mt-1 text-sm focus:border-indigo-500 outline-none" />
                                </div>
                                <div>
                                    <label htmlFor="aimanager-end-date-4" className="text-xs text-fg-4 uppercase tracking-wider font-bold">End Date</label>
                                    <input id="aimanager-end-date-4" type="date" value={trainConfig.end_date} onChange={(e) => setTrainConfig({...trainConfig, end_date: e.target.value})} className="w-full bg-slate-900 border border-line rounded p-2 mt-1 text-sm focus:border-indigo-500 outline-none" />
                                </div>
                            </div>
                            <button onClick={handleTrain} disabled={training} className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:cursor-not-allowed py-3 rounded-lg font-bold transition-all flex justify-center items-center gap-2">
                                {training ? <FaSync className="animate-spin" /> : <FaBrain />}
                                {training ? 'Training Model...' : 'Train Model'}
                            </button>
                            {trainMetrics && (
                                <div className="mt-4 p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-lg">
                                    <h3 className="text-success font-bold mb-2">Training Results <DocLink to="ai-manager#static" /></h3>
                                    <div className="grid grid-cols-2 gap-4 text-sm">
                                        <div className="flex justify-between"><span className="text-fg-4">Accuracy:</span><span className="text-fg font-mono">{percent(trainMetrics.val_accuracy)}</span></div>
                                        <div className="flex justify-between"><span className="text-fg-4">F1 Score:</span><span className="text-fg font-mono">{percent(trainMetrics.val_f1)}</span></div>
                                        <div className="flex justify-between"><span className="text-fg-4">Iterations:</span><span className="text-fg font-mono">{trainMetrics.iterations ?? '—'}</span></div>
                                        <div className="flex justify-between"><span className="text-fg-4">Loss:</span><span className="text-fg font-mono">{fixed(trainMetrics.loss, 4) ?? '—'}</span></div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Right: Backtest */}
                <div className="space-y-6">
                    <div className="bg-slate-800/50 border border-line rounded-xl p-6">
                        <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                            <FaChartLine className="text-success" /> AI Backtest
                            <DocLink to="ai-manager#backtest" />
                        </h2>
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <label className={`cursor-pointer p-3 rounded border transition-all ${backtestConfig.strategy === 'ai_adaptive' ? 'bg-indigo-500/20 border-indigo-500' : 'bg-slate-900 border-line'}`}>
                                    <input type="radio" name="strategy" className="hidden" checked={backtestConfig.strategy === 'ai_adaptive'} onChange={() => setBacktestConfig(c => ({...c, strategy: 'ai_adaptive'}))} />
                                    <div className="font-bold text-sm">Adaptive Risk</div>
                                    <div className="text-xs text-fg-4 mt-1">Dynamic TP/SL based on confidence</div>
                                </label>
                                <label className={`cursor-pointer p-3 rounded border transition-all ${backtestConfig.strategy === 'ai_prediction' ? 'bg-indigo-500/20 border-indigo-500' : 'bg-slate-900 border-line'}`}>
                                    <input type="radio" name="strategy" className="hidden" checked={backtestConfig.strategy === 'ai_prediction'} onChange={() => setBacktestConfig(c => ({...c, strategy: 'ai_prediction'}))} />
                                    <div className="font-bold text-sm">Standard AI</div>
                                    <div className="text-xs text-fg-4 mt-1">Fixed Risk with AI Filtering</div>
                                </label>
                            </div>
                            <div className="p-4 bg-slate-900 rounded-lg space-y-3">
                                <div className="flex justify-between items-center">
                                    <label htmlFor="ai-confidence" className="text-sm text-fg-3">Confidence Threshold</label>
                                    <span className="text-indigo-400 font-mono font-bold">{Math.round((backtestConfig.params.confidence_threshold ?? 0.6) * 100)}%</span>
                                </div>
                                <input id="ai-confidence" type="range" min="0.5" max="0.9" step="0.05" value={backtestConfig.params.confidence_threshold}
                                    onChange={(e) => setBacktestConfig(c => ({ ...c, params: { ...c.params, confidence_threshold: parseFloat(e.target.value) } }))}
                                    className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-500" />
                                {backtestConfig.strategy === 'ai_adaptive' && (
                                    <div className="flex items-center gap-2 mt-2">
                                        <input type="checkbox" id="ai-use-adaptive-risk"
                                            checked={backtestConfig.params.use_adaptive_risk}
                                            onChange={(e) => setBacktestConfig(c => ({ ...c, params: { ...c.params, use_adaptive_risk: e.target.checked } }))}
                                            className="w-4 h-4 rounded border-line-2 bg-slate-800 text-indigo-400 focus:ring-indigo-500" />
                                        <label htmlFor="ai-use-adaptive-risk" className="text-sm text-fg-3 cursor-pointer">Enable Dynamic TP/SL Scaling</label>
                                    </div>
                                )}
                            </div>
                            <div>
                                <label htmlFor="aimanager-symbol-25" className="text-xs text-fg-4 uppercase tracking-wider font-bold">Symbol</label>
                                <select id="aimanager-symbol-25" value={backtestConfig.symbol} onChange={(e) => setBacktestConfig((c) => ({ ...c, symbol: e.target.value }))} className={FIELD}>
                                    <SymbolOptions />
                                </select>
                                <p className="text-3xs text-fg-5 mt-1">Follows the symbol you train on. The model learned that one; its result on another says little.</p>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="aimanager-start-date-26" className="text-xs text-fg-4 uppercase tracking-wider font-bold">Start Date</label>
                                    <input id="aimanager-start-date-26" type="date" value={backtestConfig.start_date} onChange={(e) => setBacktestConfig({...backtestConfig, start_date: e.target.value})} className="w-full bg-slate-900 border border-line rounded p-2 mt-1 text-sm focus:border-indigo-500 outline-none" />
                                </div>
                                <div>
                                    <label htmlFor="aimanager-end-date-27" className="text-xs text-fg-4 uppercase tracking-wider font-bold">End Date</label>
                                    <input id="aimanager-end-date-27" type="date" value={backtestConfig.end_date} onChange={(e) => setBacktestConfig({...backtestConfig, end_date: e.target.value})} className="w-full bg-slate-900 border border-line rounded p-2 mt-1 text-sm focus:border-indigo-500 outline-none" />
                                </div>
                            </div>
                            <button onClick={handleBacktest} disabled={backtesting || !status.model_trained}
                                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:cursor-not-allowed py-3 rounded-lg font-bold transition-all flex justify-center items-center gap-2">
                                {backtesting ? <FaSync className="animate-spin" /> : <FaPlay />}
                                {backtesting ? 'Running Backtest...' : 'Run Backtest'}
                            </button>
                            {!status.model_trained && (
                                <div className="flex items-center gap-2 text-danger text-xs justify-center">
                                    <FaExclamationTriangle /> {notReady(status)}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
            )}

            {/* ── Backtest Results ── */}
            {activeTab === 'static' && backtestResult && (
                <div className="mt-8 bg-slate-800/50 border border-line rounded-xl p-6">
                    <h2 className="text-xl font-bold mb-6 flex items-center gap-2">Backtest Performance <DocLink to="ai-manager#backtest" /></h2>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                        <ResultCard label="Total Return"  value={rupees(backtestResult.total_pnl)}    color={pnlTone(backtestResult.total_pnl)} />
                        <ResultCard label="Win Rate"      value={percent(backtestResult.win_rate)} color="text-blue-400" />
                        <ResultCard label="Trades"        value={backtestResult.total_trades ?? '—'}                    color="text-fg" />
                        <ResultCard label="Drawdown"      value={rupees(backtestResult.max_drawdown)}  color="text-danger" />
                    </div>
                    <div className="w-full bg-slate-900 rounded-lg p-4">
                        {/* a balance per bar, not per trade: it starts at Line (a dot on every bar says nothing) */}
                        <EquityChart rows={backtestResult.equity_curve} cumKey="equity" base={Number(backtestResult.equity_curve?.[0]?.equity) || 0}
                            unit="bar" storageKey="ai-backtest" defaultType="line" height="14rem" title="AI backtest equity"
                            color={ct.categorical[0]} totalLabel="balance" tipLabel={(r) => (r.timestamp ? String(r.timestamp) : `#${r.i}`)} />
                    </div>
                </div>
            )}
        </div>
    );
};

const ResultCard = ({ label, value, color }) => (
    <div className="bg-slate-900 p-4 rounded-lg border border-line">
        <div className="text-fg-5 text-xs uppercase tracking-wider font-bold mb-1">{label}</div>
        <div className={`text-2xl font-mono font-bold ${color}`}>{value}</div>
    </div>
);

export default AiManager;
