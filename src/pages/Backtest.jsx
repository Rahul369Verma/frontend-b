import React, { useState, useEffect, useMemo, useRef } from 'react';
import axios from 'axios';
import { Play, Activity, ChevronDown, ChevronUp, Bot, Copy, Check, Square, PanelLeftClose, PanelLeftOpen, CandlestickChart, X } from 'lucide-react';
import PriceChart from '../components/charts/PriceChart';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import ZoomableChart from '../components/charts/ZoomableChart';
import ResearchSourceLine from '../components/data/ResearchSourceLine.jsx';
import { useGlobalState } from '../context/GlobalContext';
import CollapsibleCard from '../components/CollapsibleCard';
import { PageHeader, Spinner, Chip, Segmented, Panel } from '../components/viz/primitives';
import DeltaInstrumentPicker from '../components/delta/DeltaInstrumentPicker';
import DeltaParams from '../components/delta/DeltaParams';
import { isDeltaSymbol } from '../components/delta/deltaFormat.js';
import { FlaskConical as BacktestIcon } from 'lucide-react';
import AttributionPanel from '../components/viz/AttributionPanel';
import VixBreakdownPanel from '../components/viz/VixBreakdownPanel';
import DirectionGateBacktestPanel, { DirectionGateControls } from '../components/viz/DirectionGateBacktestPanel';
import MarketStatePanel from '../components/viz/MarketStatePanel';
import { stateMeta } from '../components/market/marketStateFormat';
import StopLossSweepPanel from '../components/viz/StopLossSweepPanel';
import { GATE_DEFAULTS, gateParams, DECISION_TONE, pct0 as gatePct } from '../components/viz/directionGateFormat.js';
import { useChartTheme } from '../theme/chartTheme.js';


// ── Enum params → dropdown options ───────────────────────────────────────
// Keyed by strategyId → { paramKey: [option, ...] }. Any param listed here
// renders as a <select> in the ⚡ Strategy Parameters grid instead of a
// free-text box. Option sets are the SAME finite sets each strategy's
// getRandomParams() samples from (single source of truth). Put the baked
// default first for readability. First option label gets a "(default)" hint.
const STRATEGY_PARAM_OPTIONS = {
    trend_line:          { signal_mode: ['BOUNCE', 'BREAKOUT', 'BOTH'], sl_mode: ['STRUCTURE', 'ATR'], tp_mode: ['OPPOSITE_LINE', 'ATR'] },
    smc_ob:              { tp_mode: ['rr', 'swing'] },
    wyckoff_spring:      { tp_mode: ['mid', 'rr'] },
    fib_golden_pocket:   { tp_mode: ['rr', 'swing'] },
    quantum_qho:         { sl_mode: ['atr', 'swing'] },
    volume_surge:        { mode: ['climax', 'auto', 'thrust'], exit_mode: ['none', 'ema_slow', 'ema_fast'] },
    council_ensemble:    { sl_mode: ['widest', 'latest', 'tightest'], tp_mode: ['voter', 'rr'] },
    rsi2_reversion:      { tp_mode: ['mean', 'rr'], exit_mode: ['mean', 'none'] },
    gap_edge:            { mode: ['auto', 'fade', 'follow'], fade_trend_filter: ['none', 'color', 'two_day'] },
    intraday_momentum:   { entry_window: ['afternoon', 'morning'], signal_mode: ['continuation', 'reverse'], exit_mode: ['flip', 'none'] },
    momentum_divergence: { div_type: ['regular', 'hidden'], tp_mode: ['pivot', 'rr'], exit_mode: ['opposite_div', 'none'] },
    open_drive_trend:    { htf_mode: ['off', 'veto', 'align60'], exit_mode: ['range_reentry', 'none'] },
    ichimoku_kumo:       { speed_preset: ['half', 'classic', 'custom'], signal_mode: ['trend', 'fade'], sl_mode: ['kijun', 'cloud'], exit_mode: ['kijun', 'none'] },
    rl_agent:            { signal_type: ['BUY', 'SELL'] },
    signal_combiner:     { rule: ['quorum', 'weighted', 'primary_confirm', 'primary_veto', 'priority'], sl_mode: ['widest', 'latest', 'tightest', 'primary'], tp_mode: ['voter', 'rr'] },
};

// Settings every strategy carries (backend strategyMapper SHARED_DEFAULTS: the India VIX filter
// and the market-state gate). Same finite sets the backend accepts; default first.
const SHARED_PARAM_OPTIONS = {
    vix_source: ['prev_close', 'intraday'],
    sim_iv_source: ['vix', 'fixed'],
    market_state_gate: ['off', 'shadow', 'enforce'],
};

// Council Ensemble `members` is a comma-separated list of member strategy ids —
// rendered as a multi-checkbox (not a single dropdown). These are the only
// strategies CouncilEnsembleStrategy can host (its MEMBER_CLASSES registry).
const COUNCIL_MEMBER_OPTIONS = [
    'wyckoff_spring', 'smc_ob', 'liquidity_sweep', 'volume_surge',
    'apex_confluence', 'quantum_qho', 'fib_golden_pocket',
    'rsi2_reversion', 'gap_edge', 'intraday_momentum',
    'momentum_divergence', 'open_drive_trend', 'ichimoku_kumo',
];

// LOT_SIZES moved to Backend API

import { useLocation } from 'react-router-dom';
import { INSTRUMENT_CONFIG, MARKET_TIMINGS } from '../constants';
import { fetchExpiriesForSymbol } from '../utils/expiryUtils';
import { API_URL } from '../config/api.js';
import { useEscapeKey } from '../hooks/useEscapeKey.js';
import { useConfirm } from '../components/confirmContext.js';
import { toast } from '../components/toastStore.js';
import { pnlTone } from '../components/viz/tokens';
import DocLink from '../components/DocLink.jsx';
import MemberBuilder from '../components/combiner/MemberBuilder.jsx';
import CombinerReport from '../components/combiner/CombinerReport.jsx';
import PortfolioRunPanel from '../components/combiner/PortfolioRunPanel.jsx';
import ConsistencyPanel from '../components/viz/ConsistencyPanel.jsx';
import { consistencyVerdict } from '../components/viz/consistencyFormat.js';
import useLocalStorage from '../hooks/useLocalStorage.js';
import useColumnOrder, { useColumnDrag } from '../hooks/useColumnOrder.js';
import ReorderableTh from '../components/table/ReorderableTh.jsx';
import ColumnOrderMenu from '../components/table/ColumnOrderMenu.jsx';
import AiTrialCard from '../components/backtest/AiTrialCard.jsx';
import {
  buildEvidence, holdoutSplit, settingsCatalog, assumptionsOf, checkSuggestions,
  attributionSummary, vixSummary, summarize as summarizeTrades,
} from '../utils/strategyReviewPack.js';
import { ASSUMPTION_KEYS } from '../utils/settingGuide.js';
import { effectiveSettings, runSettings } from '../utils/backtestSettings.js';
import { sizesByLots, currentLot } from '../utils/lots.js';
import StrategyJsonControls from '../components/backtest/StrategyJsonControls.jsx';
import { STRATEGY_CLASS_TO_ID } from '../utils/strategyJson.js';

// Fallback model list — used only if /api/ai-confirmation/models fails.
// Live list comes from Python's MODEL_REGISTRY via the API.
const FALLBACK_GEMINI_MODELS = [
    // 9-Dec-2026: stable ids first — Google refuses *-preview ids on API v1 (prod's client), and 2.5 is closed to new keys
    { id: 'gemini-3.5-flash-lite',          label: 'Gemini 3.5 Flash Lite ⭐',   quota: '1.5K/day', group: '⭐ Recommended (1.5K RPD + JSON)' },
    { id: 'gemini-3.1-flash-lite',          label: 'Gemini 3.1 Flash Lite ⭐',   quota: '1.5K/day', group: '⭐ Recommended (1.5K RPD + JSON)' },
    { id: 'gemini-3.5-flash',               label: 'Gemini 3.5 Flash (slow)',    quota: '250/day',  group: '🚀 Gemini 3' },
    { id: 'gemini-3-flash-preview',         label: 'Gemini 3 Flash Preview (refused on API v1)', quota: '1.5K/day', group: '🚀 Gemini 3' },
    { id: 'gemini-3.1-flash-lite-preview',  label: 'Gemini 3.1 Flash Lite Preview (refused on API v1)', quota: '1.5K/day', group: '🚀 Gemini 3' },
    { id: 'gemini-2.5-flash',               label: 'Gemini 2.5 Flash (closed to new keys)', quota: '1.5K/day', group: '✨ Gemini 2.5' },
    { id: 'gemini-2.5-flash-lite',          label: 'Gemini 2.5 Flash Lite',      quota: '1K/day',   group: '✨ Gemini 2.5' },
    { id: 'gemma-4-31b-it',                 label: 'Gemma 4 31B IT',             quota: '132/day',  group: '🔥 Gemma 4 (verbose JSON)' },
    { id: 'claude-haiku-4-5-20251001',      label: 'Claude Haiku 4.5 ⚡',        quota: 'unlimited', group: '🤖 Claude (Anthropic)' },
    { id: 'claude-sonnet-4-6',              label: 'Claude Sonnet 4.6 ⭐',       quota: 'unlimited', group: '🤖 Claude (Anthropic)' },
    { id: 'claude-opus-4-7',               label: 'Claude Opus 4.7 🎯',          quota: 'unlimited', group: '🤖 Claude (Anthropic)' },
    { id: 'claude-opus-4-8',               label: 'Claude Opus 4.8 🎯',          quota: 'unlimited', group: '🤖 Claude (Anthropic)' },
    { id: 'claude-opus-5',                 label: 'Claude Opus 5 🏛️',            quota: 'unlimited', group: '🤖 Claude (Anthropic)' },
    { id: 'claude-fable-5',                label: 'Claude Fable 5 🏛️ (deprecated)', quota: 'unlimited', group: '🤖 Claude (Anthropic)' },
    // the 5.5 family + Fable 5.1 (ids checked against the Anthropic models list, 21-Oct-2026)
    { id: 'claude-opus-5-5',               label: 'Claude Opus 5.5 🏛️ (newest)',  quota: 'unlimited', group: '🤖 Claude (Anthropic)' },
    { id: 'claude-sonnet-5-5',             label: 'Claude Sonnet 5.5 ⭐',         quota: 'unlimited', group: '🤖 Claude (Anthropic)' },
    { id: 'claude-haiku-5-5',              label: 'Claude Haiku 5.5 ⚡',          quota: 'unlimited', group: '🤖 Claude (Anthropic)' },
    { id: 'claude-fable-5-1',              label: 'Claude Fable 5.1 🏛️',          quota: 'unlimited', group: '🤖 Claude (Anthropic)' },
];

// Group resolver — maps model ID prefix → user-friendly group label.
function modelGroupFor(id) {
    if (id.startsWith('claude-')) return '🤖 Claude (Anthropic)';
    if (id === 'gemini-3.5-flash-lite' || id === 'gemini-3.1-flash-lite') {
        return '⭐ Recommended (1.5K RPD + JSON)';
    }
    if (id.endsWith('-latest')) return '🔄 Alias models';
    if (id.startsWith('gemma-4')) return '🔥 Gemma 4 (verbose JSON)';
    if (id.startsWith('gemini-3.1-pro') || id.startsWith('gemini-2.5-pro')) return '🎯 Pro (low RPM)';
    if (id.startsWith('gemini-3')) return '🚀 Gemini 3';
    if (id.startsWith('gemini-2.5')) return '✨ Gemini 2.5';
    if (id.startsWith('gemini-2.0')) return '💎 Gemini 2.0';
    return '📦 Other';
}

// Compact label + vendor-colour for the per-trade "Model" column.
// Strips common prefixes so badges fit a narrow column while keeping the full ID in tooltip.
function modelBadgeFor(id) {
    if (!id) return null;
    if (id === 'auto-confirmed (signal cap)') {
        return { short: 'auto-cap', cls: 'italic text-fg-5', vendor: 'auto' };
    }
    if (id.startsWith('claude-web/')) {
        return {
            short: `${id.replace('claude-web/claude-', '')} 🍪`,
            cls: 'bg-amber-900/40 text-warning',
            vendor: 'claude-web',
        };
    }
    if (id.startsWith('gemini-web/')) {
        return {
            short: `${id.replace('gemini-web/gemini-', '')} 🍪`,
            cls: 'bg-cyan-900/40 text-cyan-200',
            vendor: 'gemini-web',
        };
    }
    if (id.startsWith('claude-')) {
        return {
            short: id.replace('claude-', '').replace(/-\d{8}$/, ''),
            cls: 'bg-orange-900/40 text-warning',
            vendor: 'anthropic',
        };
    }
    if (id.startsWith('gemma-')) {
        return {
            short: id.replace('gemma-', ''),
            cls: 'bg-green-900/40 text-success',
            vendor: 'gemma',
        };
    }
    if (id.startsWith('gemini-')) {
        return {
            short: id.replace('gemini-', ''),
            cls: 'bg-sky-900/40 text-sky-200',
            vendor: 'google',
        };
    }
    return { short: id, cls: 'bg-slate-800 text-fg-3', vendor: 'other' };
}

/** The trades table's columns in their default left-to-right order (the user can re-order them). */
const TRADE_COLUMNS = ['chart', 'entry_time', 'symbol', 'volume', 'avg_vol', 'type', 'ai', 'model', 'entry', 'sl', 'tp', 'invested', 'qty', 'exit_time', 'exit', 'pnl', 'reason', 'gate'];

// Keys that should persist across strategy changes
const SYSTEM_KEYS = [
    'symbol', 'start_date', 'end_date', 'capital', 'resolution', 
    'lot_size', 'trade_start_time', 'trade_end_time', 
    'backtest_mode', 'dataSource', 'broker', 'futures_expiry', 'option_side', 'trade_mode',
    // Delta Exchange: venue settings survive a strategy change like the symbol does
    'lots', 'holding_enabled', 'delta_leverage', 'delta_mode', 'delta_option_min_hours', 'delta_option_iv', 'delta_slippage_ticks',
];

// Helper: Get only system params from current state
const getSystemParams = (currentParams) => {
    const sys = {};
    SYSTEM_KEYS.forEach(k => {
        if (currentParams[k] !== undefined) sys[k] = currentParams[k];
    });
    return sys;
};

export default function Backtest() {
  const confirm = useConfirm();
  // Chart colours for the ACTIVE theme. Recharts writes them into SVG
  // attributes and into plain style objects, so they cannot be var().
  const ct = useChartTheme();
  const { backtestParams: params, setBacktestParams: setParams, backtestResult: result, setBacktestResult: setResult } = useGlobalState();
  // Trades table: drag a header (or use the Columns menu) to re-order; remembered in this browser.
  const hasGateColumn = !!result?.trades?.some(t => t.dir_gate);
  const tradeColumnKeys = useMemo(() => TRADE_COLUMNS.filter(k => k !== 'gate' || hasGateColumn), [hasGateColumn]);
  const tradeCols = useColumnOrder('backtest:trade-columns', tradeColumnKeys);
  const tradeColDnd = useColumnDrag(tradeCols.move);
  const location = useLocation();
  const [loading, setLoading] = useState(false);
  // One strategy, or several run together on the same underlying (PortfolioRunPanel).
  const [btMode, setBtMode] = useLocalStorage('backtest:mode', 'single', { validate: v => v === 'single' || v === 'together' });
  // Collapse the left Configuration panel so the chart/results take the full width.
  // Persisted so a backtest re-run keeps the same layout.
  const [configCollapsed, setConfigCollapsed] = useState(() => {
    try { return localStorage.getItem('backtest:configCollapsed') === '1'; }
    catch { return false; }
  });
  const toggleConfigCollapsed = () => {
    setConfigCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem('backtest:configCollapsed', next ? '1' : '0'); } catch { /* localStorage unavailable (private mode / blocked cookies) — the preference just does not persist */ }
      return next;
    });
  };
  const [instrumentConfig, setInstrumentConfig] = useState({});
  const [strategyDefaults, setStrategyDefaults] = useState({});
  // EVERY setting as the form shows it — and exactly what Run sends, Copy JSON exports,
  // Deploy and Save Config save (utils/backtestSettings.js). Fields read `shown`, never
  // a `params.x || 5` of their own, so the screen cannot show a value the run does not use.
  const shown = useMemo(() => effectiveSettings(params, { strategyDefaults }), [params, strategyDefaults]);
  const sendable = useMemo(() => runSettings(params, { strategyDefaults }), [params, strategyDefaults]);
  const [strategyPresets, setStrategyPresets] = useState({});     // { stratId: [{id,label,desc,evidence,params}] }
  const [appliedPreset, setAppliedPreset] = useState('');         // "stratId:presetId" of the last applied preset
  const [savedConfigs, setSavedConfigs] = useState([]);
  const [liveConfigs, setLiveConfigs] = useState([]);
  const [aiModels, setAiModels] = useState([]); // List of available models
  const [rlModels, setRlModels] = useState([]); // List of available RL Models
  const [geminiModels, setGeminiModels] = useState(FALLBACK_GEMINI_MODELS); // AI confirmation models
  const [marketTimings, setMarketTimings] = useState({});
  const [expiryDates, setExpiryDates] = useState([]); // For Futures Expiry Selection
  const [aiPanelOpen, setAiPanelOpen] = useState(true);
  // Backtest cancellation: jobId set on /engine/backtest/run response, AbortController
  // gates the axios call so the browser side aborts immediately on Stop click.
  const [backtestJobId, setBacktestJobId] = useState(null);
  const backtestAbortRef = useRef(null);
  const [stopping, setStopping] = useState(false);
  const [aiJobId, setAiJobId] = useState(null);
  const [aiPolling, setAiPolling] = useState(false);
  const aiPollActiveJobRef = useRef(null); // prevents duplicate poll loops (StrictMode / HMR)
  const [aiProgress, setAiProgress] = useState({ done: 0, total: 0 });
  const [showSpotView, setShowSpotView] = useState(false);

  // ── Ask-AI parameter optimization ────────────────────────────────────────
  // Modal lets the user pick a model and have the AI suggest better values
  // for the current strategy/symbol/date-range combo. Response lands in a
  // diff view where the user can selectively apply.
  const [askAiModal, setAskAiModal] = useState({
      open: false,
      step: 'config',           // 'config' | 'running' | 'review'
      mode: 'params',           // 'params' = pre-backtest param tuning | 'review' = post-backtest strategy critique (sends results)
      model: '',                // selected model id
      result: null,             // { suggested_params, analysis, reasoning, confidence }
      applyMap: {},             // { paramKey: true/false } — toggle per-row in diff view
      error: null,
      elapsedMs: 0,
      holdout: true,            // review: hide the most recent ~30% of trades from the AI
      sent: null,               // review: { catalog, cutoffMs, cutoffDate } the answer is checked against
  });
  // "Ask AI to Improve": the strategy's settings space (types + allowed ranges +
  // its own edge/fails-when note) from the backend, fetched once per strategy.
  const [askTuning, setAskTuning] = useState({ id: null, data: null });
  // "Apply & re-test": the run before the AI's settings, kept to compare against.
  const [aiTrial, setAiTrial] = useState(null);
  // Escape closes the Ask-AI modal. The hook has to live at the component's top
  // level — the `onClose` used by the markup is defined inside a render block,
  // where a hook call would be conditional and illegal.
  useEscapeKey(
      () => setAskAiModal(m => ({ ...m, open: false, step: 'config', mode: 'params', model: '', result: null, applyMap: {}, error: null, elapsedMs: 0, sent: null })),
      askAiModal.open,
  );
  useEffect(() => {
      if (!askAiModal.open || askAiModal.mode !== 'review' || askTuning.id === params.strategy) return undefined;
      let alive = true;
      const id = params.strategy;
      axios.get(`${API_URL}/strategies/${encodeURIComponent(id)}/tuning-space`)
          .then(r => { if (alive) setAskTuning({ id, data: r.data }); })
          .catch(() => { if (alive) setAskTuning({ id, data: null }); });
      return () => { alive = false; };
  }, [askAiModal.open, askAiModal.mode, params.strategy, askTuning.id]);
  const [showAiSim, setShowAiSim] = useState(false);
  const [backtestResultId, setBacktestResultId] = useState(null);
  // ── Per-trade candle chart ────────────────────────────────────────────────
  // The engine already builds every trade's candles and its spot SL/TP; they are
  // cached server-side and stripped from the bulk response so a 500-trade result
  // does not OOM this tab. This fetches ONE trade's worth on demand.
  const [tradeChart, setTradeChart] = useState(null);   // { idx, loading, error, data }
  const openTradeChart = async (idx) => {
    if (!backtestResultId) return;
    setTradeChart({ idx, loading: true, error: null, data: null });
    try {
      const res = await axios.get(`${API_URL}/backtest/${backtestResultId}/trade/${idx}/candles`);
      setTradeChart({ idx, loading: false, error: null, data: res.data });
    } catch (e) {
      // A 422 here is not a failure — it means this backtest mode never recorded
      // candles. Say which, rather than showing an empty chart.
      const d = e?.response?.data;
      setTradeChart({ idx, loading: false, error: d?.why || d?.error || e.message, data: null });
    }
  };
  // Cache of resims keyed by mode. Modes:
  //   'strategy' = strategy SL + strategy TP (no AI levels)
  //   'ai_sl'    = AI SL + strategy TP
  //   'ai_tp'    = strategy SL + AI TP
  //   'ai_both'  = AI SL + AI TP
  const [resimVariants, setResimVariants] = useState({}); // { mode: Map<tradeIdx, simTrade> }
  const [resimVariantLoading, setResimVariantLoading] = useState(null);
  // Active view shown on the equity chart and trade table
  const [aiSlTpView, setAiSlTpView] = useState('ai_both');
  // Derived: existing renders read `aiResimMap`; point it at the active variant.
  const aiResimMap = resimVariants[aiSlTpView] || null;
  // Preserved AI decisions for on-demand alt resim (populated when AI job completes)
  const allAiDecisionsRef = useRef({});
  // Prompt copy feedback: key = 'first_<idx>', value = 'copying'|'done'|'error'
  const [promptCopyState, setPromptCopyState] = useState({});
  // Response copy feedback: key = trade idx, value = 'done'|'error'
  const [responseCopyState, setResponseCopyState] = useState({});

  // Build aiSimData from server-accurate resim results (aiResimMap) when available.
  // Falls back to delta approximation only if server hasn't responded yet.
  const aiSimData = useMemo(() => {
    if (!showAiSim || !result?.trades?.length) return null;
    const trades = result.trades;
    const hasAiData = trades.some(t => t.aiConfirmation?.suggested_sl);
    if (!hasAiData) return null;

    const allPnl = trades.reduce((s, t) => s + (t.pnl || 0), 0);
    const startBal = (result.finalBalance || 0) - allPnl;

    // aiResimMap is already a derived view (resimVariants[aiSlTpView]).
    const activeResimMap = aiResimMap;

    // Confidence-threshold parity with the live engine: live BLOCKS entry when
    // ai_confidence < ai_confidence_threshold (liveEngine.js ~5319). Both values
    // are on a 0..1 scale here (ai_confidence is stored as d.confidence/100). A
    // sub-threshold CONFIRM is therefore "not taken" in the AI scenario — 0 P&L
    // and excluded from confirmed-trade stats — exactly as live would skip it.
    // Without this, backtest counts the 55-59% confirms that live never trades.
    const _aiThreshold = params?.ai_confidence_threshold ?? 0.60;
    const takenByAi = (t) => t.ai_decision === 'CONFIRM' && (t.ai_confidence ?? 0) >= _aiThreshold;

    const simTrades = trades.map((trade, idx) => {
      const serverSim = activeResimMap?.get(idx);
      if (serverSim) {
        // Not-taken trades (REJECT, or a CONFIRM below the confidence threshold)
        // are not entered in the AI scenario → equity curve uses 0. We still keep
        // ai_sim_exit so the table can show the "what-if" exit spot/reason.
        const notTaken = !takenByAi(trade);
        return {
          ...trade,
          ai_sim_exit: serverSim.ai_exit,
          ai_sim_pnl: notTaken ? 0 : serverSim.ai_pnl,
          fair_skipped: serverSim.fair_skipped || false,
          fair_entry_spot: serverSim.fair_entry_spot ?? null,
          fair_entry_premium: serverSim.fair_entry_premium ?? null,
        };
      }
      // Not taken (REJECT or sub-threshold CONFIRM) → contributes 0 to equity curve
      if (!takenByAi(trade)) {
        return { ...trade, ai_sim_exit: null, ai_sim_pnl: 0 };
      }
      // Taken CONFIRM but no resim data yet → keep original P&L as placeholder
      return { ...trade, ai_sim_exit: null, ai_sim_pnl: trade.pnl };
    });

    // `simTrades` is in DISPLAY order (newest first, mirroring the table).
    // The equity curve must be CHRONOLOGICAL (oldest → newest) so it matches
    // `result.equityCurve` shape used in the Strategy-only view. Reverse before
    // accumulating so T1 = oldest trade, T46 = newest.
    const chronoTrades = [...simTrades].reverse();
    let origBal = startBal, aiBal = startBal;
    const curve = chronoTrades.map((t, idx) => {
      origBal += (t.pnl || 0);
      aiBal   += (t.ai_sim_pnl || 0);
      return { t: idx + 1, date: t.exitTime, original: +origBal.toFixed(2), ai_sim: +aiBal.toFixed(2) };
    });

    const totalAiPnl = simTrades.reduce((s, t) => s + t.ai_sim_pnl, 0);
    const confirmedTrades = simTrades.filter(takenByAi);
    const wins = confirmedTrades.filter(t => t.ai_sim_pnl > 0).length;

    // Max drawdown on AI equity curve
    let ddPeak = startBal, maxDD = 0;
    for (const p of curve) {
      if (p.ai_sim > ddPeak) ddPeak = p.ai_sim;
      if (ddPeak > 0) { const dd = ((ddPeak - p.ai_sim) / ddPeak) * 100; if (dd > maxDD) maxDD = dd; }
    }

    // Sharpe from daily AI equity (annualised, zero risk-free rate)
    const dailyMap = new Map();
    for (const p of curve) { const d = (p.date || '').slice(0, 10); if (d) dailyMap.set(d, p.ai_sim); }
    const dailyVals = [...dailyMap.values()];
    let sharpe = 0;
    if (dailyVals.length > 1) {
      const dr = dailyVals.slice(1).map((v, i) => v - dailyVals[i]);
      const mean = dr.reduce((s, r) => s + r, 0) / dr.length;
      const std = Math.sqrt(dr.reduce((s, r) => s + (r - mean) ** 2, 0) / dr.length);
      sharpe = std > 0 ? +(mean / std * Math.sqrt(252)).toFixed(2) : 0;
    }

    const rejectedCount = simTrades.length - confirmedTrades.length;
    return {
      trades: simTrades,
      curve,
      totalPnl: +totalAiPnl.toFixed(2),
      originalPnl: +trades.reduce((s, t) => s + t.pnl, 0).toFixed(2),
      totalTrades: confirmedTrades.length,
      rejectedCount,
      wins,
      winRate: confirmedTrades.length > 0 ? +((wins / confirmedTrades.length) * 100).toFixed(1) : 0,
      maxDrawdown: +maxDD.toFixed(1),
      sharpe,
    };
  }, [result, showAiSim, aiResimMap, aiSlTpView, params.ai_confidence_threshold]);

  // Map a view mode to the resim flags the server expects.
  const _modeToFlags = (mode) => ({
    strategy: { followAiSl: false, followAiTp: false, useFairEntry: false },
    ai_sl:    { followAiSl: true,  followAiTp: false, useFairEntry: false },
    ai_tp:    { followAiSl: false, followAiTp: true,  useFairEntry: false },
    ai_both:  { followAiSl: true,  followAiTp: true,  useFairEntry: false },
    ai_fve:   { followAiSl: true,  followAiTp: true,  useFairEntry: true  },
  }[mode] || { followAiSl: true, followAiTp: true, useFairEntry: false });

  // Fetch a resim variant for a given mode and cache it. Used both by the initial
  // resim (right after AI completes) and by the chart view-toggle buttons.
  const fetchResimVariant = async (mode) => {
    if (resimVariants[mode] || resimVariantLoading === mode || !backtestResultId) return;
    const decisions = allAiDecisionsRef.current;
    // If ref is empty (page reload after AI ran), rebuild from result.trades.aiConfirmation
    if (!Object.keys(decisions).length && result?.trades?.length) {
      const n = result.trades.length;
      result.trades.forEach((trade, displayIdx) => {
        if (trade.aiConfirmation && trade.ai_decision) {
          decisions[String(n - 1 - displayIdx)] = trade.aiConfirmation;
        }
      });
      if (Object.keys(decisions).length) allAiDecisionsRef.current = decisions;
    }
    if (!Object.keys(decisions).length) return;
    setResimVariantLoading(mode);
    try {
      const flags = _modeToFlags(mode);
      const followStrategyExits = params?.ai_follow_strategy_exits === true;
      const totalTrades = result?.trades?.length ?? 0;
      const chronIdx = (displayIdx) => totalTrades - 1 - displayIdx;
      // For pure-strategy mode, include any CONFIRMed decision (we still want to plot
      // the strategy outcome on the AI-confirmed subset). For AI-side modes, include
      // decisions that have the AI level on that side.
      const aiDecisions = Object.entries(decisions)
        .filter(([, d]) => {
          if (mode === 'strategy') return d.decision === 'CONFIRM';
          if (mode === 'ai_sl')    return d.decision === 'CONFIRM' && d.suggested_sl;
          if (mode === 'ai_tp')    return d.decision === 'CONFIRM' && d.suggested_tp;
          if (mode === 'ai_fve')   return d.decision === 'CONFIRM' && d.suggested_sl && d.suggested_tp && d.suggested_entry_spot != null;
          return d.decision === 'CONFIRM' && d.suggested_sl && d.suggested_tp;
        })
        .map(([ci, d]) => ({
          tradeIdx: chronIdx(parseInt(ci)),
          suggested_sl: d.suggested_sl,
          suggested_tp: d.suggested_tp,
          suggested_entry_spot: d.suggested_entry_spot ?? null,
          suggested_entry_premium: d.suggested_entry_premium ?? null,
        }));
      if (!aiDecisions.length) {
        setResimVariantLoading(null);
        return;
      }
      const res = await axios.post(`${API_URL}/backtest/ai-resim`, {
        resultId: backtestResultId,
        aiDecisions,
        followAiSl: flags.followAiSl,
        followAiTp: flags.followAiTp,
        followStrategyExits,
        useFairEntry: flags.useFairEntry,
      });
      const map = new Map();
      for (const s of res.data.simTrades) map.set(s.tradeIdx, s);
      setResimVariants(prev => ({ ...prev, [mode]: map }));
    } catch (err) {
      console.error(`Resim mode ${mode} failed:`, err.message);
    } finally {
      setResimVariantLoading(null);
    }
  };

  // Click handler for the chart view-toggle buttons.
  const selectResimView = async (mode) => {
    setAiSlTpView(mode);
    if (!resimVariants[mode]) await fetchResimVariant(mode);
  };

  useEffect(() => {
    if (!params.symbol) return;
    let cancelled = false;

    const loadExpiries = async () => {
      const expiries = await fetchExpiriesForSymbol(params.symbol, 4, 1);
      if (cancelled) return;
      setExpiryDates(expiries);
      if (expiries.length > 0) {
        setParams(p => ({ ...p, futures_expiry: expiries.find(e => !e.isPast)?.date || expiries[0].date }));
      }
    };

    loadExpiries();
    return () => { cancelled = true; };
  }, [params.symbol]);

  const fetchModels = async () => {
      try {
          // Fetch List of Static ML Models
          const modelsRes = await axios.get(`${API_URL}/ai/models`);
          setAiModels(modelsRes.data);

          // Fetch List of RL Models
          const rlRes = await axios.get(`${API_URL}/rl/models/info`);
          setRlModels(rlRes.data);
      } catch (err) {
          console.error("Failed to fetch models", err);
      }

      // Fetch AI Confirmation models from Python MODEL_REGISTRY
      try {
          const aiConfRes = await axios.get(`${API_URL}/ai-confirmation/models`);
          const dynamicModels = (aiConfRes.data?.models || []).map(m => ({
              id: m.id,
              label: m.display || m.id,
              quota: m.daily_limit ? `${m.daily_limit}/day` : 'Unlimited',
              rpm: m.rpm,
              group: modelGroupFor(m.id),
          }));
          if (dynamicModels.length > 0) {
              setGeminiModels(dynamicModels);
          }
      } catch (err) {
          console.error("Failed to fetch AI confirmation models — using fallback", err);
      }
  };

  useEffect(() => {
      fetchModels(); // Fetch on mount
      
      // Use static constants instead of fetching
      setMarketTimings(MARKET_TIMINGS);
      setInstrumentConfig(INSTRUMENT_CONFIG);

      axios.get(`${API_URL}/config/strategies/defaults`)
        .then(res => setStrategyDefaults(res.data))
        .catch(err => console.error("Failed to fetch strategy defaults", err));

      // Curated "best params" packs per strategy (⭐ Load Best Params dropdown).
      axios.get(`${API_URL}/config/strategies/presets`)
        .then(res => setStrategyPresets(res.data || {}))
        .catch(err => console.error("Failed to fetch strategy presets", err));
        
      axios.get(`${API_URL}/config/strategies/saved`) // Use Saved Strategies (Backtest Only)
         .then(res => setSavedConfigs(res.data))
         .catch(err => console.error("Failed to fetch saved strategies", err));

      // Live Bot Strategies — read from the multi-deployment collection so
      // EVERY deployed strategy shows up (the legacy /config/symbols can only
      // hold one strategy per symbol). Each deployment is normalized to the
      // loader shape: { _key, name, symbol, strategyName, params }.
      // Falls back to the legacy endpoint when /api/deployments is
      // unavailable (older backend image) or returns nothing.
      axios.get(`${API_URL}/deployments`)
         .then(res => {
             const deps = Array.isArray(res.data) ? res.data : [];
             if (deps.length > 0) {
                 setLiveConfigs(deps.map(d => ({
                     _key: d._id,
                     name: d.name,
                     symbol: d.symbol,
                     strategyName: d.strategyName,
                     params: d.params || {},
                     isActive: d.isActive,
                     tradeMode: d.tradeMode,
                 })));
                 return;
             }
             throw new Error('no deployments');
         })
         .catch(() => {
             axios.get(`${API_URL}/config/symbols`) // legacy fallback
                .then(res => setLiveConfigs((res.data || []).map(c => ({
                    _key: c.symbol,
                    name: c.symbol === 'DEFAULT' ? 'Global Default Params' : `${c.strategyName || 'Strategy'} (${c.symbol})`,
                    symbol: c.symbol,
                    strategyName: c.strategyName,
                    params: c.params || {},
                    isActive: c.isActive,
                    tradeMode: c.tradeMode,
                }))))
                .catch(err => console.error("Failed to fetch live configs", err));
         });
  }, []);

  // Handle incoming params from Dashboard/Optimizer
  useEffect(() => {
      if (location.state) {
          console.log("📥 Received Params via Navigation:", location.state);
          
          setParams(prevParams => {
              // Normalize Strategy Name (Class Name -> Internal ID)
              let strategyId = location.state.strategy;
              // Class names (older payloads) → ids: one shared map (utils/strategyJson.js)
              const STRATEGY_MAPPING = STRATEGY_CLASS_TO_ID;
              if (STRATEGY_MAPPING[strategyId]) {
                  strategyId = STRATEGY_MAPPING[strategyId];
              }
              // A different strategy starts from the system settings only — the previous
              // strategy's parameters must not ride along into the run or the JSON
              // (the rule Import JSON and a strategy change already follow).
              const newParams = strategyId && strategyId !== prevParams.strategy
                  ? { ...getSystemParams(prevParams) }
                  : { ...prevParams };

              if (location.state.symbol) newParams.symbol = location.state.symbol;
              newParams.strategy = strategyId;

              if (location.state.params) {
                  Object.keys(location.state.params).forEach(key => {
                      newParams[key] = location.state.params[key];
                  });
              }
              
              // Merge Top-level critical params (Explicitly passed from Optimizer)
              if (location.state.dataSource) newParams.dataSource = location.state.dataSource;
              if (location.state.broker) newParams.broker = location.state.broker;
              if (location.state.backtest_mode) newParams.backtest_mode = location.state.backtest_mode;
              if (location.state.resolution) newParams.resolution = location.state.resolution;

              return newParams;
          });
          
          // Clear state to avoid re-triggering on refresh (optional but good context cleanup)
          window.history.replaceState({}, document.title);
      }
  }, [location.state, setParams]);


  // Keys to exclude from Strategy Params (System/Backtest Config)
  const IGNORED_PARAMS = ['startDate', 'endDate', 'interval', 'period'];

  // ── Ask-AI: collect tunable params from current form ──────────────────────
  // We send everything EXCEPT:
  //   • System/runtime params (symbol, strategy, dates, capital, lots, mode)
  //   • AI-config params (model selection, cookies, thinking, web research,
  //     in-flight review) — the AI doesn't tune its own settings
  //   • Backtest meta (futures_expiry, backtest_mode, broker, model_file, ...)
  // What remains is: Risk & Sizing + Exit & SL/TP + Strategy-specific params.
  const ASKAI_EXCLUDE_KEYS = new Set([
      // System / runtime
      'symbol', 'strategy', 'start_date', 'end_date', 'capital', 'lots',
      'lot_size', 'trade_mode', 'option_side', 'dataSource', 'resolution', 'interval',
      'startDate', 'endDate', 'period', 'futures_expiry', 'backtest_mode',
      'broker', 'model_file', 'seed_data', 'use_ai_prediction',
      // AI configuration — the AI doesn't tune itself
      'enable_ai_confirmation', 'use_ai_confirmation', 'ai_models',
      'ai_concurrency', 'ai_confidence_threshold', 'ai_follow_sl_tp',
      'ai_follow_sl', 'ai_follow_tp', 'ai_follow_strategy_exits',
      'ai_max_signals', 'ai_fail_closed',
      'ai_enable_web_research', 'ai_inflight_review_enabled',
      'ai_inflight_review_interval_min', 'ai_use_spot_exits',
      'ai_sl_safety_buffer', 'enable_mastra_validator',
      // Cookies live in global Settings (not in params), so they're already
      // absent here — kept in the exclude list for defensive cleanliness.
      'use_claude_web_session', 'claude_web_model', 'claude_web_batch_size',
      'claude_thinking_enabled', 'claude_thinking_budget', 'claude_effort',
      'use_gemini_web_session', 'gemini_web_model', 'gemini_web_batch_size',
      // Ensemble / RL
      'use_ensemble', 'ensemble_models',
  ]);

  /**
   * Build the tunable-params payload for the AI from the current form state.
   * Snapshots only the keys the AI is allowed to tune. Booleans/numbers/
   * strings pass through unchanged.
   */
  const buildAskAiPayload = () => {
      const tunable = {};
      // Include what the form SHOWS for settings never explicitly set (their
      // fallbacks), or the AI is never told about them.
      Object.keys(shown).forEach(k => {
          if (ASKAI_EXCLUDE_KEYS.has(k)) return;
          // Modelling assumptions (slippage, brokerage, capital…) are context, not
          // settings — "improving" a backtest by assuming cheaper fills is not real.
          if (ASSUMPTION_KEYS.includes(k)) return;
          const v = shown[k];
          if (v === undefined || v === null) return;
          // Only include primitives — arrays/objects get skipped (the AI won't
          // know how to suggest a new array of ensemble models, etc.)
          if (typeof v === 'object') return;
          tunable[k] = v;
      });
      return tunable;
  };

  /**
   * Compact results summary for the "Improve This Strategy" review request.
   * Sends aggregate metrics + an exit-reason breakdown + the 5 best & 5 worst
   * trades — NOT every trade (web models 403/truncate on huge prompts).
   * Returns null when no backtest results are on screen.
   */
  const buildStrategyReviewSummary = (subset = null) => {
      if (!result?.metrics) return null;
      const trades = subset || (Array.isArray(result.trades) ? result.trades : []);
      const pnlOf = t => Number(t.net_pnl ?? t.pnl ?? 0);
      // Exit-reason breakdown (normalize the "(Intra)" suffix into one bucket)
      const exit_breakdown = {};
      trades.forEach(t => {
          const r = String(t.reason || 'Unknown').replace(/\s*\(Intra\)\s*/i, '').trim() || 'Unknown';
          exit_breakdown[r] = (exit_breakdown[r] || 0) + 1;
      });
      const sorted = [...trades].sort((a, b) => pnlOf(b) - pnlOf(a));
      const slim = t => ({
          entryTime: t.entryTime,
          type: t.type,
          pnl: Number(pnlOf(t).toFixed(2)),
          reason: t.reason,
      });
      if (subset) {
          // A hidden-period review must not leak the hidden trades through the totals.
          const s = summarizeTrades(subset);
          return {
              metrics: { totalPnL: s.net, avgPnL: s.avg, winRate: s.win_pct, totalTrades: s.trades, maxDrawdownRupees: s.max_drawdown_rupees },
              exit_breakdown,
              best_trades: sorted.slice(0, 5).map(slim),
              worst_trades: sorted.slice(-5).reverse().map(slim),
          };
      }
      return {
          metrics: {
              totalPnL: result.metrics.totalPnL,
              avgPnL: result.metrics.avgPnL,
              winRate: result.metrics.winRate,
              totalTrades: result.metrics.totalTrades,
              maxDrawdown: result.metrics.maxDrawdown,
              sharpeRatio: result.metrics.sharpeRatio,
              finalBalance: result.finalBalance,
          },
          exit_breakdown,
          best_trades: sorted.slice(0, 5).map(slim),
          worst_trades: sorted.slice(-5).reverse().map(slim),
      };
  };

  /**
   * Everything "Improve This Strategy" sends: every breakdown, the attribution
   * and VIX tables, all trades (when few enough), and every setting with what it
   * does and what it may be set to. With `useHoldout`, the most recent ~30% of
   * trades are kept back — the AI sees only the earlier part, and whole-period
   * tables (attribution, VIX) are left out because they would leak the hidden part.
   */
  const buildReviewPayload = (useHoldout) => {
      const trades = Array.isArray(result?.trades) ? result.trades : [];
      const split = useHoldout ? holdoutSplit(trades) : null;
      const shown = split ? split.seen : trades;
      const tunable = buildAskAiPayload();
      const tuning = askTuning.id === params.strategy ? askTuning.data : null;
      const catalog = settingsCatalog(tunable, tuning);
      return {
          split,
          catalog,
          fields: {
              results_summary: buildStrategyReviewSummary(split ? shown : null),
              evidence: buildEvidence(shown),
              settings_catalog: catalog.map(({ _space, _options, ...c }) => c),
              assumptions: assumptionsOf(shown),
              strategy_profile: tuning ? { label: tuning.label, edge: tuning.profile?.edge || null, fails_when: tuning.profile?.fails_when || null } : null,
              ...(split ? { holdout: { hidden_from: split.cutoffDate, hidden_trades: split.hidden.length } } : {
                  attribution: attributionSummary(result?.attribution),
                  vix: vixSummary(result?.vix),
              }),
          },
      };
  };

  /**
   * Resolve which AI model to use for the optimization call.
   * Preference: user's explicit pick from the modal → currently-active AI Risk
   * Filter model (claude-web/gemini-web/api). Falls back to gemini-3.5-flash-lite (the engine's default).
   */
  const resolveAskAiModel = (explicitPick) => {
      if (explicitPick) return explicitPick;
      if (params.use_claude_web_session) return params.claude_web_model || 'claude-web/claude-sonnet-4-6';
      if (params.use_gemini_web_session) return params.gemini_web_model || 'gemini-web/gemini-2.5-pro';
      const list = Array.isArray(params.ai_models) ? params.ai_models : [];
      return list[0] || 'gemini-3.5-flash-lite';
  };

  /**
   * Kick off a parameter optimization request. Reuses the same /ai-confirmation/
   * start + status polling that entry/in-trade reviews use — just with a signal
   * dict that carries phase='param_optimization'. Updates `askAiModal` through
   * the three states: config → running → review.
   */
  const submitAskAi = async (chosenModel, mode = 'params') => {
      const modelId = resolveAskAiModel(chosenModel);
      const currentTunable = buildAskAiPayload();
      const isReview = mode === 'review';
      const review = isReview ? buildReviewPayload(askAiModal.holdout) : null;
      const reviewSummary = review ? review.fields.results_summary : null;

      if (Object.keys(currentTunable).length === 0) {
          setAskAiModal(m => ({ ...m, error: 'No tunable parameters found for this strategy.' }));
          return;
      }
      if (isReview && !reviewSummary) {
          setAskAiModal(m => ({ ...m, error: 'Run a backtest first — there are no results to review yet.' }));
          return;
      }
      setAskAiModal(m => ({
          ...m, step: 'running', model: modelId, error: null, result: null, elapsedMs: 0,
          sent: review ? { catalog: review.catalog, cutoffMs: review.split?.cutoffMs ?? null, cutoffDate: review.split?.cutoffDate ?? null } : null,
      }));
      const startedAt = Date.now();

      // Build the "signal" payload — phase tells Python which prompt to build.
      // 'strategy_review' additionally carries the on-screen backtest results.
      const signalPayload = {
          candleIndex: 0,
          phase: isReview ? 'strategy_review' : 'param_optimization',
          strategy: params.strategy,
          symbol: params.symbol,
          start_date: params.start_date,
          end_date: params.end_date,
          current_params: currentTunable,
          ...(review ? review.fields : {}),
          // Empty arrays so the Python builder doesn't crash on missing keys
          candles: [],
      };

      try {
          // Start the AI job
          // Cookies are injected by the Node /api/ai-confirmation/start proxy
          // from the global Settings doc — we no longer send them from the browser.
          const startRes = await axios.post(`${API_URL}/ai-confirmation/start`, {
              signals: [signalPayload],
              models: [modelId],
              concurrency: 1,
              claude_web_batch_size: 1,
              gemini_web_batch_size: 1,
              claude_thinking_enabled: !!params.claude_thinking_enabled && modelId.startsWith('claude'),
              claude_thinking_budget: parseInt(params.claude_thinking_budget, 10) || 32000,
              claude_effort: params.claude_effort || 'high',
              enable_web_research: false,  // Not useful for param tuning
          });
          const jobId = startRes.data?.job_id;
          if (!jobId) throw new Error('No job_id returned from server');

          // Poll status until done (max 5 min — covers Claude thinking)
          const POLL_INTERVAL = 3000;
          const MAX_POLLS = 100;
          let finalResult = null;
          for (let i = 0; i < MAX_POLLS; i++) {
              await new Promise(r => setTimeout(r, POLL_INTERVAL));
              const statusRes = await axios.get(`${API_URL}/ai-confirmation/status/${jobId}`);
              const data = statusRes.data || {};
              const decisions = data.decisions || {};
              const firstKey = Object.keys(decisions)[0];
              if (firstKey) {
                  finalResult = decisions[firstKey];
                  break;
              }
              if (data.status === 'cancelled' || data.status === 'error') {
                  throw new Error(data.error || `Job ended in '${data.status}' state`);
              }
              // Update elapsed time so the running spinner shows real progress
              setAskAiModal(m => ({ ...m, elapsedMs: Date.now() - startedAt }));
          }
          if (!finalResult) throw new Error('AI timeout — no response within 5 min');

          const analysis = finalResult.analysis || null;
          // A review lists each change with its reasons in analysis.changes; take
          // the values from there too, so a change the model forgot to copy into
          // suggested_params is not silently lost.
          const fromChanges = Array.isArray(analysis?.changes)
              ? Object.fromEntries(analysis.changes.filter(c => c && c.param && c.to !== undefined).map(c => [c.param, c.to]))
              : {};
          const suggested = { ...fromChanges, ...(finalResult.suggested_params || {}) };
          const hasSuggested = suggested && typeof suggested === 'object' && Object.keys(suggested).length > 0;
          const hasAnalysis = analysis && (typeof analysis === 'object' ? Object.keys(analysis).length > 0 : String(analysis).trim().length > 0);
          // A review can be valuable even with zero param changes (pure critique),
          // so accept the result if EITHER a critique or param suggestions came back.
          if (!hasSuggested && !hasAnalysis) {
              // The call may have failed UPSTREAM (auth/API/parse) rather than the model
              // genuinely returning nothing. The safety-default REJECT carries the real
              // cause in failure_detail/reasoning — surface it instead of the misleading
              // "try a different model" (which sends users chasing the wrong fix on a
              // cookie/auth failure).
              const fd = finalResult.failure_detail;
              const why = finalResult.reasoning || '';
              if (fd === 'api_error' || /40[13]|account_session_invalid|Invalid authorization|conversation create failed/i.test(why)) {
                  throw new Error(
                      'AI call failed — likely an invalid/expired web-session cookie. ' +
                      'Refresh it in Settings → AI Web Cookies, then retry. ' +
                      (why ? `\n\nDetail: ${why}` : '')
                  );
              }
              if (fd) {
                  throw new Error(`AI returned nothing usable (${fd}).${why ? ` ${why}` : ''}`);
              }
              throw new Error(isReview
                  ? 'AI returned no analysis. Try a different model.'
                  : 'AI returned no parameter suggestions. Try a different model.');
          }

          // Pre-populate applyMap: default = all keys ON (so "Apply All" works
          // and the user can de-select rows they don't trust)
          const applyMap = {};
          if (hasSuggested && review) {
              checkSuggestions(suggested, review.catalog).forEach(c => { if (c.status !== 'invalid') applyMap[c.key] = c.status === 'ok'; });
          } else if (hasSuggested) {
              Object.keys(suggested).forEach(k => { applyMap[k] = true; });
          }

          setAskAiModal(m => ({
              ...m,
              step: 'review',
              result: {
                  suggested_params: hasSuggested ? suggested : {},
                  analysis,
                  reasoning: finalResult.reasoning || '',
                  confidence: finalResult.confidence || 0,
              },
              applyMap,
              elapsedMs: Date.now() - startedAt,
          }));
      } catch (err) {
          setAskAiModal(m => ({
              ...m,
              step: 'config',
              error: err?.response?.data?.error || err.message || 'Unknown error',
              elapsedMs: Date.now() - startedAt,
          }));
      }
  };

  /**
   * Apply the selected suggestions back to `params`. Only rows the user has
   * toggled ON in applyMap are pushed; rest are skipped. Preserves the type
   * of the current value when the AI sent a string number / int vs float.
   */
  /** The ticked suggestions as { key: value } — checked against the settings the AI was shown (review) or type-coerced (params mode). */
  const selectedAskAiUpdates = () => {
      const { result: aiRes, applyMap, sent } = askAiModal;
      if (!aiRes?.suggested_params) return {};
      const updates = {};
      if (sent?.catalog) {
          checkSuggestions(aiRes.suggested_params, sent.catalog).forEach((c) => {
              if (c.status !== 'invalid' && applyMap[c.key]) updates[c.key] = c.value;
          });
          return updates;
      }
      Object.entries(aiRes.suggested_params).forEach(([k, v]) => {
          if (!applyMap[k]) return;
          const cur = params[k];
          // Type-coerce to match current type. Catches AI mistakes like
          // returning "1.5" (string) when current is 1.5 (number).
          if (typeof cur === 'number' && typeof v !== 'number') {
              const parsed = parseFloat(v);
              if (!isNaN(parsed)) updates[k] = parsed;
          } else if (typeof cur === 'boolean' && typeof v !== 'boolean') {
              updates[k] = !!(v && v !== 'false' && v !== 0);
          } else {
              updates[k] = v;
          }
      });
      return updates;
  };

  const applyAskAiSuggestions = () => {
      const updates = selectedAskAiUpdates();
      if (Object.keys(updates).length === 0) {
          toast.warning('No suggestions selected — nothing to apply.');
          return;
      }
      setParams(prev => ({ ...prev, ...updates }));
      setAskAiModal(m => ({ ...m, open: false }));
  };

  /**
   * Apply the ticked suggestions and re-run the backtest straight away, keeping
   * the current run to compare against (AiTrialCard). The new settings are passed
   * to runBacktest directly — setParams has not landed yet when it starts.
   */
  const applyAndRetest = () => {
      const updates = selectedAskAiUpdates();
      if (Object.keys(updates).length === 0) {
          toast.warning('No suggestions selected — nothing to test.');
          return;
      }
      const next = { ...params, ...updates };
      setAiTrial({
          beforeResult: result,
          beforeTrades: Array.isArray(result?.trades) ? result.trades : [],
          cutoffMs: askAiModal.sent?.cutoffMs ?? null,
          cutoffDate: askAiModal.sent?.cutoffDate ?? null,
          changes: Object.entries(updates).map(([key, to]) => ({ key, from: params[key], to })),
          prevParams: params,
          model: askAiModal.model,
      });
      setParams(next);
      setAskAiModal(m => ({ ...m, open: false }));
      runBacktest(next);
  };

  const handleSaveDefault = async () => {
    if (!params.strategy) return toast.info("Please select a strategy first.");
    const ok = await confirm(`Are you sure you want to update GLOBAL DEFAULTS for ${params.strategy}? This will affect all new backtests. Defaults apply to every index — settings tuned for one index belong in "Save Config" instead.`);
    if (!ok) return;

    // Filter out system params
    const strategyParams = {};
    Object.keys(params).forEach(key => {
        if (!IGNORED_PARAMS.includes(key)) {
            strategyParams[key] = params[key];
        }
    });

    try {
        await axios.post(`${API_URL}/config/strategies/defaults`, {
            strategy: params.strategy,
            params: strategyParams
        });
        toast.success("✅ Global Defaults Saved!");
        // Update local state to reflect new defaults
        setStrategyDefaults(prev => ({ ...prev, [params.strategy]: strategyParams }));
    } catch (err) {
        toast.error("❌ Save Failed: " + (err.response?.data?.error || err.message));
    }
  };

  const handleSaveConfig = async () => {
      const name = prompt("Enter a name for this configuration:");
      if (!name) return;

      // What the form shows (the run's own settings), so loading it back runs the same.
      const strategyParams = {};
      Object.keys(sendable).forEach(key => {
          if (!IGNORED_PARAMS.includes(key)) {
              strategyParams[key] = sendable[key];
          }
      });

      try {
          const res = await axios.post(`${API_URL}/config/strategies/saved`, {
              name: name,
              strategyId: params.strategy,
              params: strategyParams,
              symbol: params.symbol,
              start_date: params.start_date,
              end_date: params.end_date,
              capital: params.capital
          });
          toast.success("✅ Configuration Saved!");
          setSavedConfigs(prev => [res.data, ...prev.filter(c => c._id !== res.data._id)]);
      } catch (err) {
          toast.error("❌ Save Failed: " + (err.response?.data?.error || err.message));
      }
  };

  // The request payload is utils/backtestSettings.runSettings (was preparePayload here).

  const handleDeployLive = async () => {
    if (!params.symbol) return toast.info("Please select a symbol.");
    // Warn if format is incorrect
    if (!params.symbol.includes(':')) {
        const proceed = await confirm(`⚠️ Symbol '${params.symbol}' does not look like a Fyers symbol (e.g., NSE:NIFTYBANK-INDEX). \n\nThe backend will reject this. Do you want to try anyway?`);
        if (!proceed) return;
    }

    const ok = await confirm(`Deploy this configuration for ${params.symbol} to the bot on PAPER?\n\nIt trades simulated fills. Real money only after you promote it on the Go-Live page (broker drill, evidence, canary).`);
    if (!ok) return;

    // The EXACT snapshot the form shows — the same object Run sends (utils/backtestSettings).
    const cleanParams = sendable;

    try {
        // Deploy as a multi-strategy DEPLOYMENT (one row per symbol+strategy+
        // resolution — this is what the Dashboard's Multi-Strategy Deployments
        // panel shows). On 409 the same (symbol, strategy, resolution) tuple
        // already exists → the legacy upsert path updates it in place (and
        // dual-writes the deployment mirror). On 404 the backend image is
        // pre-deployments → legacy path still works alone.
        const resolution = String(cleanParams.resolution || '5');
        try {
            await axios.post(`${API_URL}/deployments`, {
                name: `${params.symbol} · ${params.strategy} · ${resolution}m`,
                symbol: params.symbol,
                strategyName: params.strategy,
                params: cleanParams,
                isActive: true,
                tradeMode: 'PAPER',
            });
        } catch (depErr) {
            const code = depErr.response?.status;
            if (code !== 409 && code !== 404) throw depErr;
            // Duplicate tuple or old backend — upsert via the legacy route. No tradeMode:
            // an existing deployment keeps its mode (a LIVE one is not demoted by a re-save).
            await axios.post(`${API_URL}/config/symbols`, {
                symbol: params.symbol,
                strategy: params.strategy,
                params: cleanParams,
                isActive: true,
            });
        }
        toast.success(`Deployed on PAPER for ${params.symbol}. Promote it to LIVE on the Go-Live page when it has earned it.`);
    } catch (err) {
        toast.error("❌ Deploy Failed: " + (err.response?.data?.error || err.message));
    }
  };

  const copyResponse = async (tradeIdx, rawResponse) => {
    if (!rawResponse) return;
    try {
      await navigator.clipboard.writeText(rawResponse);
      setResponseCopyState(s => ({ ...s, [tradeIdx]: 'done' }));
      setTimeout(() => setResponseCopyState(s => { const n = { ...s }; delete n[tradeIdx]; return n; }), 2000);
    } catch {
      setResponseCopyState(s => ({ ...s, [tradeIdx]: 'error' }));
      setTimeout(() => setResponseCopyState(s => { const n = { ...s }; delete n[tradeIdx]; return n; }), 2000);
    }
  };

  const copyPrompt = async (tradeIdx, type) => {
    const key = `${type}_${tradeIdx}`;
    setPromptCopyState(s => ({ ...s, [key]: 'copying' }));
    try {
      const { data } = await axios.get(`${API_URL}/backtest/signal-prompt`, {
        params: { resultId: backtestResultId, tradeIdx, type },
      });
      await navigator.clipboard.writeText(data.prompt);
      setPromptCopyState(s => ({ ...s, [key]: 'done' }));
      setTimeout(() => setPromptCopyState(s => { const n = { ...s }; delete n[key]; return n; }), 2000);
    } catch {
      setPromptCopyState(s => ({ ...s, [key]: 'error' }));
      setTimeout(() => setPromptCopyState(s => { const n = { ...s }; delete n[key]; return n; }), 2000);
    }
  };

  // Live engine's direction-confidence gate, tested in this backtest. Separate from the
  // strategy params on purpose: a strategy change must not reset it, and it must never be
  // saved into a config or a live deployment (the live gate is a global setting).
  const [dirGate, setDirGate] = useState(GATE_DEFAULTS);
  // the exact request of the backtest on screen — the stop-loss sweep re-runs THAT one
  const [lastRunParams, setLastRunParams] = useState(null);

  const runBacktest = async (overrideParams = null) => {
    setLoading(true);
    setResult(null);
    setBacktestJobId(null);
    setStopping(false);
    setAiJobId(null);
    setAiPolling(false);
    setAiProgress({ done: 0, total: 0 });
    setShowAiSim(false);
    setBacktestResultId(null);
    setResimVariants({});
    setResimVariantLoading(null);
    setAiSlTpView('ai_both');
    allAiDecisionsRef.current = {};

    const aborter = new AbortController();
    backtestAbortRef.current = aborter;

    try {
      const cleanParams = { ...(overrideParams ? runSettings(overrideParams, { strategyDefaults }) : sendable), ...gateParams(dirGate) };   // gate OFF adds nothing
      setLastRunParams(null);
      const res = await axios.post(`${API_URL}/engine/backtest/run`, cleanParams, { signal: aborter.signal });
      if (!res.data.cancelled && !res.data.error) setLastRunParams(cleanParams);
      if (res.data.cancelled) {
        // Server confirmed clean cancel — no error, just bail.
        setResult(null);
      } else if (res.data.error) {
        toast.error("Backtest Error: " + res.data.error);
        setResult(null);
      } else {
        setResult(res.data);
        if (res.data.backtest_job_id) setBacktestJobId(res.data.backtest_job_id);
        if (res.data.resultId) setBacktestResultId(res.data.resultId);
        if (res.data.ai_job_id) {
          setAiJobId(res.data.ai_job_id);
          setAiPolling(true);
        }
      }
    } catch (err) {
      // Don't alert on user-initiated cancel.
      if (axios.isCancel(err) || err.name === 'CanceledError' || err.name === 'AbortError') {
        setResult(null);
      } else {
        toast.error("Backtest failed: " + err.message);
      }
    } finally {
      backtestAbortRef.current = null;
      setBacktestJobId(null);
      setStopping(false);
      setLoading(false);
    }
  };

  const stopBacktest = async () => {
    if (stopping) return;
    setStopping(true);
    // 1. Tell the server to abort the engine loop (also cancels the AI confirmation job server-side).
    if (backtestJobId) {
      try { await axios.post(`${API_URL}/engine/backtest/cancel/${backtestJobId}`); }
      catch { /* server may have just finished — ignore */ }
    }
    // 2. Belt-and-braces: cancel AI confirmation directly in case the run/response already returned an ai_job_id.
    if (aiJobId) {
      try { await axios.post(`${API_URL}/ai-confirmation/cancel/${aiJobId}`); }
      catch (err) { console.warn('Failed to cancel the AI confirmation job; it may still be running server-side:', err); }
    }
    // 3. Stop frontend polling immediately so the UI reflects the cancel.
    setAiPolling(false);
    // 4. Abort the axios POST itself — also kicks runBacktest's finally block.
    if (backtestAbortRef.current) {
      backtestAbortRef.current.abort();
    }
  };

  // Poll for async AI confirmation results — delta-aware incremental updates
  useEffect(() => {
    if (!aiPolling || !aiJobId) return;
    // Guard: StrictMode runs effects twice; HMR can also cause double-mount.
    // Block a second loop from starting if one is already active for this job.
    if (aiPollActiveJobRef.current === aiJobId) return;
    aiPollActiveJobRef.current = aiJobId;

    let cancelled = false;
    const abortCtrl = new AbortController();

    // decisions keys are 0,1,2... in CHRONOLOGICAL order (oldest=0).
    // result.trades is REVERSED (newest=0). Map: display idx → chronological idx = (N-1-idx).
    const totalTrades = result?.trades?.length ?? 0;
    const chronIdx = (displayIdx) => totalTrades - 1 - displayIdx;

    // Track what we've already seen so we skip no-op polls and only send delta to state.
    let lastDone = 0;                // last known completed count
    const allDecisions = {};         // full accumulated decisions (for resim at the end)
    const pollStartTime = Date.now();

    // Apply ONLY new/delta decisions to React state — avoids mapping unchanged trades.
    const applyDelta = (newDecisions, done, total) => {
      setAiProgress({ done, total });
      if (!Object.keys(newDecisions).length) return;  // nothing new — skip state update
      setResult(prev => {
        if (!prev) return prev;
        let changed = false;
        const n = (prev.trades || []).length;
        const updatedTrades = (prev.trades || []).map((trade, idx) => {
          const d = newDecisions[String(n - 1 - idx)];
          if (!d || trade.ai_decision === d.decision) return trade;
          changed = true;
          return {
            ...trade,
            aiConfirmation: d,
            ai_confidence: (d.confidence || 0) / 100,
            ai_decision: d.decision,
          };
        });
        return changed ? { ...prev, trades: updatedTrades } : prev;
      });
    };

    // After all AI decisions arrive, ask Node to re-simulate using Black-Scholes.
    // The user's `ai_follow_sl` / `ai_follow_tp` checkbox state determines the initial
    // view mode; other modes are computed lazily when the user clicks the chart toggle.
    const runAccurateResim = async (decisions, resultId) => {
      try {
        allAiDecisionsRef.current = decisions;
        // Parity with the live engine (liveEngine.js _followAiSl/_followAiTp):
        // an UNDEFINED flag means OFF, not on. Only an explicit `true` follows AI
        // levels. (Previously `!== false` treated undefined as ON, which made the
        // backtest follow AI SL/TP while live did not — same params, opposite behavior.)
        const followAiSl = params?.ai_follow_sl === true;
        const followAiTp = params?.ai_follow_tp === true;
        const followStrategyExits = params?.ai_follow_strategy_exits === true;
        const useFairEntryInitial = params?.use_ai_fair_entry === true;
        const initialMode = useFairEntryInitial
          ? 'ai_fve'
          : (followAiSl && followAiTp) ? 'ai_both'
          : (followAiSl && !followAiTp) ? 'ai_sl'
          : (!followAiSl && followAiTp) ? 'ai_tp'
          : 'strategy';
        setAiSlTpView(initialMode);
        const aiDecisions = Object.entries(decisions)
          .filter(([, d]) => {
            if (initialMode === 'strategy') return d.decision === 'CONFIRM';
            if (initialMode === 'ai_sl')    return d.decision === 'CONFIRM' && d.suggested_sl;
            if (initialMode === 'ai_tp')    return d.decision === 'CONFIRM' && d.suggested_tp;
            if (initialMode === 'ai_fve')   return d.decision === 'CONFIRM' && d.suggested_sl && d.suggested_tp && d.suggested_entry_spot != null;
            return d.decision === 'CONFIRM' && d.suggested_sl && d.suggested_tp;
          })
          .map(([ci, d]) => ({
            tradeIdx: chronIdx(parseInt(ci)),
            suggested_sl: d.suggested_sl,
            suggested_tp: d.suggested_tp,
            suggested_entry_spot: d.suggested_entry_spot ?? null,
            suggested_entry_premium: d.suggested_entry_premium ?? null,
          }));
        if (!aiDecisions.length) return;
        const initialFlags = _modeToFlags(initialMode);
        const res = await axios.post(`${API_URL}/backtest/ai-resim`, {
          resultId, aiDecisions,
          followAiSl: initialFlags.followAiSl,
          followAiTp: initialFlags.followAiTp,
          followStrategyExits,
          useFairEntry: initialFlags.useFairEntry,
        });
        const map = new Map();
        for (const s of res.data.simTrades) map.set(s.tradeIdx, s);
        setResimVariants(prev => ({ ...prev, [initialMode]: map }));
      } catch (err) {
        console.error('AI resim failed:', err.message);
      }
    };

    const poll = async () => {
      try {
        // Pass `since` so the server only returns decisions we haven't seen yet.
        const res = await axios.get(`${API_URL}/ai-confirmation/status/${aiJobId}?since=${lastDone}`, {
          signal: abortCtrl.signal,
        });
        if (cancelled) return;
        const { status, decisions: newDecisions = {}, done = 0, total = 0 } = res.data;

        if (done > lastDone) {
          // New decisions arrived — merge into accumulator and update state.
          Object.assign(allDecisions, newDecisions);
          lastDone = done;
          applyDelta(newDecisions, done, total);
        } else {
          // No progress — just keep the progress bar in sync, skip state clone.
          setAiProgress({ done, total });
        }

        if (status === 'complete') {
          setAiPolling(false);
          if (backtestResultId) {
            runAccurateResim(allDecisions, backtestResultId);
          }
        } else if (status === 'error') {
          setAiPolling(false);
          console.error('AI job failed:', res.data.error);
        } else {
          // Adaptive interval: 3 s for the first 2 min, 5 s after that.
          const elapsed = Date.now() - pollStartTime;
          const interval = elapsed > 2 * 60 * 1000 ? 5000 : 3000;
          setTimeout(poll, interval);
        }
      } catch (err) {
        if (err.name === 'CanceledError' || err.name === 'AbortError') return;
        if (!cancelled) {
          console.error('AI status poll failed:', err.message);
          setTimeout(poll, 8000);
        }
      }
    };
    poll();
    return () => {
      cancelled = true;
      abortCtrl.abort();
      if (aiPollActiveJobRef.current === aiJobId) aiPollActiveJobRef.current = null;
    };
  }, [aiPolling, aiJobId, backtestResultId, setResult, params]);

  // Auto-fetch defaults on mount if strategy is set but empty params
  // Or handle change
  const handleStrategyChange = (e) => {
    const newStrategy = e.target.value;
    
    // Fetch Best Defaults
    fetch(`${API_URL}/engine/defaults?strategy=${newStrategy}`)
        .then(res => res.json())
        .then(data => {
            // RESET Logic: Keep System Params, Replace Strategy Params with Defaults.
            // From the CURRENT state (an edit made while this was loading is kept).
            setParams(prev => ({ ...getSystemParams(prev), strategy: newStrategy, ...data }));
        })
        .catch(err => console.error("Failed to load strategy defaults:", err));

    // Optimistic Update (will be overwritten by fetch)
    setParams(prev => ({ ...getSystemParams(prev), strategy: newStrategy }));
  };

  return (
    <div className="p-6 space-y-6">
      <PageHeader foldAll docs="backtest#overview" icon={BacktestIcon} title="Backtest Strategy"
        subtitle="Replay a single-leg strategy over archived candles — every trade, the equity curve, the AI overlay."
        actions={(
          <>
{/* Copy / Download / Import the settings as one JSON (also what every Optimizer result copies).
              Replaces the old prompt() import; keeps its rule: a JSON rebuilds the settings from the
              page's system settings, so the previous strategy's parameters do not linger. */}
          <StrategyJsonControls params={sendable} knownStrategies={Object.keys(strategyDefaults || {})}
            buildNext={(cur, settings) => ({ ...getSystemParams(cur), ...settings })}
            onImport={(next) => setParams(next)} />
        <Segmented value={btMode} onChange={setBtMode} size="md"
          options={[{ v: 'single', label: 'One strategy', hint: 'Backtest the strategy in the form' }, { v: 'together', label: 'Run together', hint: 'Several strategies on the same underlying, one combined book' }]} />
          </>
        )} />
      
      <div className={`grid grid-cols-1 gap-8 ${configCollapsed ? 'lg:grid-cols-[3rem_1fr]' : 'lg:grid-cols-3'}`}>
        {/* Controls — collapsible left panel */}
        {configCollapsed ? (
          <div className="bg-surface rounded-xl border border-line flex flex-col items-center py-4 sticky top-4 h-fit">
            <button
              onClick={toggleConfigCollapsed}
              title="Expand Configuration"
              className="text-fg-4 hover:text-fg hover:bg-slate-800 rounded p-2 transition-colors"
            >
              <PanelLeftOpen className="w-5 h-5" />
            </button>
            <div
              className="mt-4 text-3xs text-fg-5 font-semibold tracking-widest"
              style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
            >
              CONFIGURATION
            </div>
          </div>
        ) : (
        <div className="bg-surface p-6 rounded-xl border border-line space-y-6 sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold flex items-center gap-2">Configuration <DocLink to="backtest#strategy-market" /></h2>
            <button
              onClick={toggleConfigCollapsed}
              title="Collapse Configuration"
              className="text-fg-4 hover:text-fg hover:bg-slate-800 rounded p-1.5 transition-colors"
            >
              <PanelLeftClose className="w-5 h-5" />
            </button>
          </div>
          
          <div className="space-y-4">
             {/* Saved Config Loader (Backtest Only) */}
             {savedConfigs.length > 0 && (
                 <div className="bg-slate-800 p-3 rounded border border-line-2">
                     <label htmlFor="backtest-load-saved-config-backtest-1" className="block text-xs font-bold text-blue-400 mb-2">📂 Load Saved Config (Backtest)</label>
                     <select id="backtest-load-saved-config-backtest-1" 
                         className="w-full bg-slate-900 border border-line-3 rounded p-2 text-fg text-sm"
                         onChange={(e) => {
                             const cfg = savedConfigs.find(c => c._id === e.target.value);
                             if (cfg) {
                                  setParams(prev => ({
                                      ...prev,
                                      strategy: cfg.strategyId,
                                      symbol: cfg.symbol || prev.symbol,
                                      ...cfg.params
                                  }));
                              }
                         }}
                         defaultValue=""
                     >
                         <option value="" disabled>-- Select a Saved Config --</option>
                         {savedConfigs.map(cfg => (
                             <option key={cfg._id} value={cfg._id}>
                                 {cfg.name} ({cfg.strategyId})
                             </option>
                         ))}
                     </select>
                 </div>
             )}

             {/* Live Bot Config Loader */}
             {liveConfigs.length > 0 && (
                 <div className="bg-slate-800 p-3 rounded border border-line-2">
                     <label htmlFor="backtest-load-deployed-strategy-live--2" className="block text-xs font-bold text-success mb-2">📂 Load Deployed Strategy (Live Bot)</label>
                     <select id="backtest-load-deployed-strategy-live--2"
                         className="w-full bg-slate-900 border border-line-3 rounded p-2 text-fg text-sm"
                         onChange={(e) => {
                             // Keyed by _key (deployment _id, or symbol for legacy
                             // fallback rows) — symbol alone collides now that
                             // multiple strategies can be deployed per symbol.
                             const cfg = liveConfigs.find(c => (c._key || c.symbol) === e.target.value);
                             if (cfg) {
                                  setParams(prev => {
                                      let computedLotSize = prev.lot_size;
                                      if (cfg.params.lots && instrumentConfig[cfg.symbol]) {
                                          computedLotSize = cfg.params.lots * instrumentConfig[cfg.symbol].lotSize;
                                      } else if (cfg.params.lot_size) {
                                          computedLotSize = cfg.params.lot_size;
                                      } else if (instrumentConfig[cfg.symbol]) {
                                          computedLotSize = instrumentConfig[cfg.symbol].lotSize;
                                      }

                                      return {
                                          ...prev,
                                          symbol: cfg.symbol,
                                          strategy: cfg.strategyName || 'mta_ema_crossover',
                                          ...cfg.params,
                                          lot_size: computedLotSize
                                      };
                                  });
                              }
                         }}
                         defaultValue=""
                     >
                         <option value="" disabled>-- Select a Deployed Strategy --</option>
                         {liveConfigs.map(cfg => (
                             <option key={cfg._key || cfg.symbol} value={cfg._key || cfg.symbol}>
                                 {cfg.name || `${cfg.strategyName || 'Strategy'} (${cfg.symbol})`}
                                 {cfg.isActive === false ? ' · inactive' : ''}
                                 {cfg.tradeMode === 'LIVE' ? ' · LIVE' : ''}
                             </option>
                         ))}
                     </select>
                 </div>
             )}

            <div>
              <label htmlFor="backtest-strategy-3" className="block text-sm font-medium text-fg-4 mb-1">Strategy</label>
              <select id="backtest-strategy-3" 
                className="w-full bg-slate-900 border border-line rounded p-2 text-fg"
                value={params.strategy || 'mta_ema_crossover'}
                onChange={handleStrategyChange}
              >
                <option value="mta_ema_crossover">MTA EMA Crossover</option>
                <option value="vwap_momentum">VWAP Momentum Scalper</option>
                <option value="bb_reversion">Bollinger Band Reversion</option>
                <option value="inside_bar">Inside Bar Breakout</option>
                <option value="false_inside_bar">False Inside Bar (Fakey)</option>
                <option value="hybrid_inside_bar">Hybrid Inside Bar + Fakey</option>
                <option value="orb_breakout">Open Range Breakout (ORB)</option>
                <option value="supertrend_adx">SuperTrend + ADX Filter</option>
                <option value="ai_filtered">AI Filtered Strategy (LSTM) 🧠</option>
                <option value="candlestick_pattern">Candlestick Pattern (Reversal)</option>
                <option value="breakout_range">Breakout Range Strategy</option>
                <option value="pos_5ema_scalp">Power of Stocks 5 EMA Scalp</option>
                <option value="vwap_scalp">VWAP Rejection Scalp</option>
                <option value="momentum_scalp">Momentum RSI-EMA Scalp</option>
                <option value="trend_line">Trend Line Support/Resistance 📐</option>
                <option value="apex_confluence">Apex Confluence (Pullback + Fade) 🎯</option>
                <option value="smc_ob">Smart Money Concepts (BOS/CHoCH + OB) 🏦</option>
                <option value="liquidity_sweep">Liquidity Sweep / Stop-Hunt Reversal 💧</option>
                <option value="wyckoff_spring">Wyckoff Spring / Upthrust Reversal 🪤</option>
                <option value="fib_golden_pocket">Fibonacci Golden Pocket Pullback 📐</option>
                <option value="quantum_qho">Quantum QHO Mean-Reversion ⚛️</option>
                <option value="volume_surge">Volume Surge (Climax Fade) 📊</option>
                <option value="council_ensemble">Council Ensemble (Multi-Strategy Vote) 🏛️</option>
                <option value="signal_combiner">Signal Combiner (any members, any rule) 🧩</option>
                <option value="rsi2_reversion">RSI-2 Deep Pullback Reversion (Connors) 🎣</option>
                <option value="gap_edge">Opening Gap Edge (Fade / Follow) 🌅</option>
                <option value="intraday_momentum">Intraday Momentum (Session Persistence) ⏱️</option>
                <option value="momentum_divergence">RSI Divergence Reversal 🔀</option>
                <option value="open_drive_trend">Open Drive Trend-Day Rider 🚂</option>
                <option value="ichimoku_kumo">Ichimoku Kumo (Kijun Fade) ☁️</option>
                <option value="universal">Universal / Discovery Mode</option>
                <option value="rl_agent">RL Agent Strategy 🤖</option>
              </select>
            </div>

            {/* ⭐ Load Best Params — curated preset packs for the selected strategy.
                Each preset merges a PARTIAL params object over the current form
                (defaults stay for everything the preset doesn't set).
                ALWAYS rendered: if the presets map is empty (mount-only fetch ran
                before the backend restart / stale HMR tab), show a disabled state
                with a manual ↻ reload instead of hiding silently. */}
            {(() => {
                const list = strategyPresets[params.strategy] || [];
                const loaded = Object.keys(strategyPresets).length > 0;
                const appliedId = appliedPreset.startsWith(`${params.strategy}:`) ? appliedPreset.split(':')[1] : '';
                const applied = list.find(pr => pr.id === appliedId);
                const reloadPresets = () => {
                    axios.get(`${API_URL}/config/strategies/presets`)
                        .then(res => setStrategyPresets(res.data || {}))
                        .catch(err => { console.error("Failed to fetch strategy presets", err); toast.error('Presets fetch failed — is the backend restarted with the /config/strategies/presets endpoint?'); });
                };
                return (
                    <div>
                        <div className="flex items-center justify-between mb-1">
                            <label className="block text-sm font-medium text-fg-4">⭐ Load Best Params</label>
                            <button type="button" onClick={reloadPresets} title="Reload presets from backend"
                                className="text-2xs px-1.5 py-0.5 rounded border border-line text-fg-4 hover:text-fg hover:border-line-3">↻</button>
                        </div>
                        <select
                            className="w-full bg-slate-900 border border-amber-700/50 rounded p-2 text-fg disabled:opacity-60"
                            value={appliedId}
                            disabled={list.length === 0}
                            onChange={e => {
                                const pr = list.find(x => x.id === e.target.value);
                                if (!pr) { setAppliedPreset(''); return; }
                                // Deterministic apply: strategy DEFAULTS first, then the
                                // preset's deltas. Makes empty-delta "baked default" presets
                                // a true reset, and every preset reproducible no matter what
                                // was in the form before. System params (symbol, dates,
                                // capital, dataSource...) aren't in strategyDefaults, so
                                // they're untouched.
                                const base = strategyDefaults[params.strategy] || {};
                                setParams(prev => ({ ...prev, ...base, ...pr.params }));
                                setAppliedPreset(`${params.strategy}:${pr.id}`);
                            }}
                        >
                            <option value="">{list.length === 0
                                ? (loaded ? '— no presets for this strategy —' : '— presets not loaded: click ↻ (or hard-refresh) —')
                                : '— pick a preset pack —'}</option>
                            {list.map(pr => (
                                <option key={pr.id} value={pr.id}>
                                    {pr.evidence === 'validated' ? '✓ ' : '≈ '}{pr.label}
                                </option>
                            ))}
                        </select>
                        {applied && (
                            <div className={`text-2xs mt-1 leading-relaxed ${applied.evidence === 'validated' ? 'text-success/90' : 'text-fg-4'}`}>
                                <span className="font-bold">{applied.evidence === 'validated' ? '✓ Validated on archives: ' : '≈ Principled (backtest before deploying): '}</span>
                                {applied.desc}
                                <div className="mt-1 flex flex-wrap gap-1">
                                    <span className="text-fg-5 font-bold">Applied:</span>
                                    {Object.entries(applied.params).length === 0 && (
                                        <span className="text-fg-5">restored strategy defaults (no overrides)</span>
                                    )}
                                    {Object.entries(applied.params).map(([k, v]) => (
                                        <span key={k} className="px-1.5 py-0.5 rounded bg-slate-800 border border-line text-warning/90 font-mono text-3xs">
                                            {k}={String(v)}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}
                        {!applied && list.length > 0 && (
                            <div className="text-3xs text-fg-5 mt-1">✓ = measured on the 5m archives (charges on) · ≈ = principled variant, backtest first</div>
                        )}
                    </div>
                );
            })()}

            <div>
              <label htmlFor="backtest-resolution-timeframe-4" className="block text-sm font-medium text-fg-4 mb-1">Resolution (Timeframe)</label>
              <select id="backtest-resolution-timeframe-4" 
                className="w-full bg-slate-900 border border-line rounded p-2 text-fg"
                value={shown.resolution}
                onChange={e => {
                    const val = e.target.value;
                    // User Request: resolution should be number if possible
                    const numVal = Number(val);
                    setParams({...params, resolution: isNaN(numVal) ? val : numVal});
                }}
              >
                <option value="1">1 Minute</option>
                <option value="3">3 Minutes</option>
                <option value="5">5 Minutes</option>
                <option value="15">15 Minutes</option>
                <option value="30">30 Minutes</option>
                <option value="60">1 Hour</option>
                <option value="D">Daily</option>
              </select>
            </div>
            
            {/* AI Confirmation (Universal) */}
            <div className="bg-purple-900/10 border border-purple-800/30 p-2 rounded mt-2 space-y-2">
                 <div className="flex items-center justify-between">
                     <label htmlFor="backtest-ai-confirmation-5" className="text-sm text-purple-200">🤖 AI Confirmation</label>
                     <input id="backtest-ai-confirmation-5"
                        type="checkbox"
                        className="w-4 h-4 accent-purple-500"
                        checked={!!shown.use_ai_confirmation}
                        onChange={e => setParams({...params, use_ai_confirmation: e.target.checked})}
                     />
                 </div>
                 {params.use_ai_confirmation && (
                     <div className="mt-2 flex items-center justify-between">
                         <label htmlFor="backtest-min-conf-6" className="text-xs text-fg-4">Min Conf (%)</label>
                         <input id="backtest-min-conf-6"
                            type="number"
                            step="5"
                            className="w-16 bg-slate-900 border border-line rounded p-1 text-xs text-fg text-right"
                            value={(params.ai_confidence_threshold || 0.60) * 100}
                            onChange={e => setParams({...params, ai_confidence_threshold: parseFloat(e.target.value) / 100})}
                         />
                     </div>
                 )}

                 {/* Gemini Risk Filter */}
                 <div className="border-t border-purple-800/20 pt-2 flex items-center justify-between">
                     <div>
                         <label htmlFor="backtest-gemini-risk-filter" className="text-sm text-purple-200">✨ Gemini Risk Filter</label>
                         <p className="text-3xs text-fg-5 leading-tight">Batch confirms signals via Gemma 3 27B</p>
                     </div>
                     <input
                        id="backtest-gemini-risk-filter"
                        type="checkbox"
                        className="w-4 h-4 accent-purple-400 cursor-pointer"
                        checked={!!shown.enable_ai_confirmation}
                        onChange={e => setParams({...params, enable_ai_confirmation: e.target.checked})}
                     />
                 </div>
            </div>
            
            <div>
              <div className="block text-sm font-medium text-fg-4 mb-1">Exchange</div>
              <Segmented
                options={[{ v: 'FYERS', label: 'NSE / BSE / MCX' }, { v: 'DELTA', label: 'Delta Exchange' }]}
                value={isDeltaSymbol(params.symbol) ? 'DELTA' : 'FYERS'}
                onChange={(v) => {
                  if (v === 'DELTA' && !isDeltaSymbol(params.symbol)) {
                    // 24×7 venue: no session window, positional by default, one contract to start.
                    setParams({ ...params, symbol: 'DELTA:BTCUSD', trade_start_time: '00:00', trade_end_time: '23:59', holding_enabled: true, lots: params.lots || 1, delta_leverage: params.delta_leverage ?? 10 });
                  } else if (v === 'FYERS' && isDeltaSymbol(params.symbol)) {
                    const first = Object.keys(instrumentConfig).find(k => k.endsWith('-INDEX')) || 'NSE:NIFTY50-INDEX';
                    setParams({ ...params, symbol: first, lot_size: instrumentConfig[first]?.lotSize || params.lot_size,
                      trade_start_time: marketTimings['NSE']?.strategyStart || '09:30', trade_end_time: marketTimings['NSE']?.strategyEnd || '15:15' });
                  }
                }}
              />
            </div>

            {isDeltaSymbol(params.symbol) ? (
              <div className="space-y-3">
                <DeltaInstrumentPicker id="backtest-delta-symbol" value={params.symbol} onChange={(sym) => setParams({ ...params, symbol: sym })} />
                <label htmlFor="backtest-delta-contracts" className="block text-xs text-fg-4">Contracts
                  <input id="backtest-delta-contracts" type="number" min="1" step="1" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                    value={shown.lots} onChange={e => setParams({ ...params, lots: Math.max(1, parseInt(e.target.value, 10) || 1) })} />
                </label>
                <DeltaParams symbol={params.symbol} params={params} onChange={setParams} idPrefix="backtest-delta" />
              </div>
            ) : (
            <div>
              <label htmlFor="backtest-symbol-7" className="block text-sm font-medium text-fg-4 mb-1">Symbol</label>
              <select id="backtest-symbol-7" 
                className="w-full bg-slate-900 border border-line rounded p-2 text-fg"
                value={params.symbol}
                onChange={e => {
                  const newSymbol = e.target.value;
                  const config = instrumentConfig[newSymbol];
                  setParams({
                    ...params, 
                    symbol: newSymbol,
                    lot_size: config ? config.lotSize : 30,
                    trade_start_time: (config && marketTimings[config.exchange]) ? marketTimings[config.exchange].strategyStart : (marketTimings['NSE']?.strategyStart || "09:30"),
                    trade_end_time: (config && marketTimings[config.exchange]) ? marketTimings[config.exchange].strategyEnd : (marketTimings['NSE']?.strategyEnd || "15:00")
                  });
                }}
              >
                  {Object.keys(instrumentConfig).length === 0 && <option>Loading instruments...</option>}
                  
                  <optgroup label="Indices">
                      {Object.entries(instrumentConfig)
                          .filter(([k]) => !k.includes('-EQ') && !k.startsWith('MCX:'))
                          .map(([key, config]) => (
                              <option key={key} value={key}>{config.underlying}</option>
                          ))}
                  </optgroup>

                  <optgroup label="── Precious Metals (MCX) ──">
                      {Object.entries(instrumentConfig)
                          .filter(([k]) => k.startsWith('MCX:') && ['GOLD','GOLDM','GOLDPETAL','SILVER','SILVERMIC','SILVERM'].includes(instrumentConfig[k].underlying))
                          .map(([key, config]) => (
                              <option key={key} value={key}>{config.displayName || config.underlying}</option>
                          ))}
                  </optgroup>
                  <optgroup label="── Energy (MCX) ──">
                      {Object.entries(instrumentConfig)
                          .filter(([k]) => k.startsWith('MCX:') && ['CRUDEOIL','NATURALGAS'].includes(instrumentConfig[k].underlying))
                          .map(([key, config]) => (
                              <option key={key} value={key}>{config.displayName || config.underlying}</option>
                          ))}
                  </optgroup>
                  <optgroup label="── Base Metals (MCX) ──">
                      {Object.entries(instrumentConfig)
                          .filter(([k]) => k.startsWith('MCX:') && ['COPPER','ZINC','ALUMINIUM','LEAD','NICKEL'].includes(instrumentConfig[k].underlying))
                          .map(([key, config]) => (
                              <option key={key} value={key}>{config.displayName || config.underlying}</option>
                          ))}
                  </optgroup>

                  <optgroup label="Stocks">
                      {Object.entries(instrumentConfig)
                          .filter(([k]) => k.includes('-EQ'))
                          .map(([key, config]) => (
                              <option key={key} value={key}>{config.underlying}</option>
                          ))}
                  </optgroup>
              </select>
              <input 
                  type="text" 
                  placeholder="Or Type Custom Symbol..." 
                  className="w-full bg-slate-900 border border-line rounded p-2 text-xs mt-2"
                  onChange={(e) => setParams({...params, symbol: e.target.value})}
              />
            </div>
            )}

            {/* Broker / Data Source Selector (Delta contracts always come from Delta's own history) */}
            {!isDeltaSymbol(params.symbol) && <div className="bg-slate-800 p-3 rounded border border-blue-900/50">
              <label htmlFor="backtest-data-broker-8" className="block text-xs font-bold text-blue-300 mb-2">
                📡 Data Broker
              </label>
              <select id="backtest-data-broker-8"
                className="w-full bg-slate-900 border border-blue-800 rounded p-2 text-fg text-sm"
                value={shown.broker}
                onChange={e => setParams({...params, broker: e.target.value})}
              >
                <option value="fyers">🔵 Fyers (NSE/BSE/MCX)</option>
                <option value="angel_one">🟠 Angel One (Free — Recommended for MCX)</option>
              </select>
              <p className="text-3xs mt-1 leading-relaxed" style={{color: params.symbol?.startsWith('MCX:') ? ct.status.warning : ct.text.secondary}}>
                {params.symbol?.startsWith('MCX:')
                  ? '⚡ MCX symbol auto-routes to Angel One (contract rolling + tvDatafeed fallback)'
                  : (params.broker || 'fyers') === 'angel_one'
                    ? '✅ Angel One SmartAPI — free, no gaps, MCX supported'
                    : '🔵 Fyers API — requires active subscription'}
              </p>
            </div>}


            {/* 1. General Settings */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="backtest-start-date-9" className="block text-sm font-medium text-fg-4 mb-1">Start Date</label>
                <input id="backtest-start-date-9" 
                  type="date" 
                  className="w-full bg-slate-900 border border-line rounded p-2 text-fg"
                  value={params.start_date}
                  onChange={e => setParams({...params, start_date: e.target.value})}
                />
              </div>
              <div>
                <label htmlFor="backtest-end-date-10" className="block text-sm font-medium text-fg-4 mb-1">End Date</label>
                <input id="backtest-end-date-10" 
                  type="date" 
                  className="w-full bg-slate-900 border border-line rounded p-2 text-fg"
                  value={params.end_date}
                  onChange={e => setParams({...params, end_date: e.target.value})}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 mt-4">
                <div>
                    <label htmlFor="backtest-backtest-mode-11" className="block text-sm font-medium text-fg-4 mb-1">Backtest Mode</label>
                    <select id="backtest-backtest-mode-11" 
                        className="w-full bg-slate-900 border border-line rounded p-2 text-fg"
                        value={shown.backtest_mode}
                        onChange={e => setParams({...params, backtest_mode: e.target.value})}
                    >
                        <option value="Simulated Premium">Simulated Premium (Fast & Approx - 0.5 Delta)</option>
                        <option value="Real Option Data">Real Option Data (Slow & Accurate)</option>
                    </select>
                    {shown.backtest_mode === 'Real Option Data' && (
                        <>
                            <p className="mt-1 text-3xs text-fg-5">
                                Each trade-day&apos;s option prices come from local option files, then the recorded option-chain archive (real prices of the trade&apos;s own contract, from Aug 2026), then the broker (which has nothing for an expired contract). The result&apos;s pricing notes count each.
                            </p>
                            <ResearchSourceLine className="mt-0.5" />
                        </>
                    )}
                </div>
                <div>
                    <label htmlFor="backtest-data-source-indices-12" className="block text-sm font-medium text-blue-400 mb-1">Data Source (Indices)</label>
                    <select id="backtest-data-source-indices-12" 
                        className="w-full bg-slate-900 border border-blue-900 rounded p-2 text-fg"
                        value={params.dataSource || 'AUTO'}
                        onChange={e => setParams({...params, dataSource: e.target.value})}
                    >
                        <option value="AUTO">Auto (Smart Switch)</option>
                        <option value="SPOT">Spot Data (API)</option>
                        <option value="FUT">Current Month Future</option>
                        <option value="ARCHIVE">📂 Local Archive (Fast)</option>
                        <option value="ARCHIVE_SPOT">📂 Local archive – spot, all indexes aligned</option>
                        <option value="SPOT_ARCHIVE">🔁 Spot API + Archive Options</option>
                    </select>
                </div>
                
                {/* Expiry Selection (Futures / Real Option Data) */}
                {(params.dataSource === 'FUT' || params.backtest_mode === 'Real Option Data') && (
                     <div className="mt-4">
                         <label className="block text-sm font-medium text-purple-400 mb-1">
                             {params.backtest_mode === 'Real Option Data' ? 'Options Expiry Date' : 'Futures Expiry Date'}
                         </label>
                         <select 
                             className="w-full bg-slate-900 border border-purple-900 rounded p-2 text-fg"
                             value={params.futures_expiry || ''}
                             onChange={e => setParams({...params, futures_expiry: e.target.value})}
                         >
                             <option value="">-- Auto (Match Start Date) --</option>
                             {expiryDates.map((exp) => (
                                 <option key={exp.date} value={exp.date}>{exp.label}</option>
                             ))}
                         </select>
                         <div className="text-3xs text-fg-5 mt-1">
                             Force a specific contract (e.g. 26FEB) regardless of backtest dates.
                         </div>
                     </div>
                )}
                
                {/* OPTION SIDE — BUY or SELL the option (backend src/domain/risk/optionSide; was trade_mode) */}
                <div>
                     <label htmlFor="backtest-trading-mode-13" className="block text-sm font-medium text-purple-400 mb-1">Option side</label>
                     <select id="backtest-trading-mode-13" 
                        className="w-full bg-slate-900 border border-purple-900 rounded p-2 text-fg"
                        value={shown.option_side}
                        onChange={e => { const next = { ...params, option_side: e.target.value }; delete next.trade_mode; setParams(next); }}
                     >
                         <option value="BUY">Buy options</option>
                         <option value="SELL">Sell options (naked)</option>
                         <option value="HEDGE_SELL">Sell options, hedged (research only)</option>
                     </select>
                </div>

                {/* What selling does — no invented numbers: margin is computed per trade */}
                {(shown.option_side === 'SELL' || shown.option_side === 'HEDGE_SELL') && (() => {
                    const cfg = instrumentConfig[params.symbol] || {};
                    const isMcx = cfg.exchange === 'MCX';
                    const isDelta = String(params.symbol || '').startsWith('DELTA:');
                    const isHedged = shown.option_side === 'HEDGE_SELL';
                    const hedgeWidth = Math.max(1, parseInt(params.hedge_width) || 2);
                    const tradesOptions = !isDelta && !(isMcx && params.mcx_mode !== 'OPTIONS');
                    return (
                        <div className="bg-slate-800/50 p-3 rounded border border-purple-500/30 space-y-2">
                            <div className="text-xs font-semibold text-purple-300">Selling options</div>
                            {!tradesOptions ? (
                                <p className="text-3xs text-warning leading-relaxed">
                                    This symbol trades the {isDelta ? 'Delta contract' : 'MCX future'} directly — long on a bullish signal, short on a bearish one — so there is no option to sell. The run ignores the side and says so.
                                </p>
                            ) : (
                                <ul className="text-3xs text-fg-4 leading-relaxed list-disc pl-4 space-y-0.5">
                                    <li>A bullish signal <b>sells the put</b>, a bearish one the call; the stop sits above the premium sold, the target below it.</li>
                                    <li><b>Margin</b> is worked out for every entry: the exchange&apos;s SPAN + exposure rule for index options (measured against the broker&apos;s calculator), about ₹1.5–2.5 lakh per naked NIFTY lot{isMcx ? '; MCX options use the MCX margin rate' : ''}. An entry the capital can&apos;t margin is skipped and counted — the lots are never quietly cut.</li>
                                    <li>Time decay is in the Black-Scholes premium (Simulated Premium), or in the recorded prices (Real Option Data).</li>
                                    {isHedged
                                        ? <li><b>Research only:</b> live can&apos;t run a hedged short on the single-leg engine (two contracts) — deploy it as a Multi-Leg credit spread. Not available on Real Option Data.</li>
                                        : <li>Live sells the same way: the broker&apos;s margin calculator is checked before every order, and the broker stop is a buy stop above the premium sold.</li>}
                                </ul>
                            )}
                            {isHedged && tradesOptions && (
                                <div className="flex items-center gap-2">
                                    <label htmlFor="backtest-hedge-width-14" className="text-3xs uppercase tracking-wide text-purple-400">Hedge width</label>
                                    <select id="backtest-hedge-width-14"
                                        className="bg-slate-900 border border-purple-700/40 rounded px-1 py-0.5 text-xs text-fg"
                                        value={hedgeWidth}
                                        onChange={e => setParams({ ...params, hedge_width: parseInt(e.target.value) })}
                                    >
                                        <option value={1}>1 step (tight)</option>
                                        <option value={2}>2 steps (balanced)</option>
                                        <option value={3}>3 steps (wide)</option>
                                        <option value={4}>4 steps</option>
                                        <option value={5}>5 steps</option>
                                    </select>
                                    <span className="text-4xs text-fg-5">{cfg.strikeStep ? `long leg ${hedgeWidth * cfg.strikeStep} pts beyond the short` : 'long leg beyond the short'}</span>
                                </div>
                            )}
                        </div>
                    );
                })()}
                
                 <div className="col-span-1 lg:col-span-1 flex items-center gap-3 bg-slate-800 p-2 rounded border border-line mt-0 h-10">
                    <input 
                        type="checkbox" 
                        id="holding_enabled"
                        className="w-4 h-4 accent-blue-500 cursor-pointer"
                        checked={!!shown.holding_enabled}
                        onChange={e => setParams({...params, holding_enabled: e.target.checked})}
                    />
                    <label htmlFor="holding_enabled" className="text-xs font-bold text-fg-3 cursor-pointer select-none">
                        Positional <span className="text-fg-5 font-normal">(Carry Over)</span>
                    </label>
                </div>
            </div>

            {/* 2. Risk & Sizing */}
            <div className="border-t border-line pt-4 space-y-4">
                <h3 className="text-sm font-bold text-fg-3">🛡️ Risk & Sizing <DocLink to="backtest#capital-risk" /></h3>
                
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="backtest-starting-capital-15" className="block text-xs text-fg-4 mb-1">Starting Capital (₹)</label>
                        <input id="backtest-starting-capital-15" type="number" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={params.capital}
                            onChange={e => setParams({...params, capital: e.target.value})} />
                    </div>
                    {sizesByLots(params.symbol) ? (
                        // Index and stock options are sized lots × the exchange lot listed on
                        // each trade's own day (backtest and live engines alike). The old
                        // "Lot Size (Total Qty)" box was never read for them: typing 130 for
                        // two NIFTY lots still ran one.
                        <div>
                            <label htmlFor="backtest-lots-16" className="block text-xs text-fg-4 mb-1">Lots</label>
                            <input id="backtest-lots-16" type="number" min="1" step="1"
                                className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                value={shown.lots}
                                onChange={e => setParams({ ...params, lots: Math.max(1, parseInt(e.target.value, 10) || 1) })} />
                            <span className="text-3xs text-fg-5" data-testid="lot-readout">
                                1 lot = {currentLot(params.symbol) ?? '—'} today{currentLot(params.symbol) ? ` · ${shown.lots} × ${currentLot(params.symbol)} = ${shown.lots * currentLot(params.symbol)} qty` : ''}. Each trade uses the lot listed on its own day.
                            </span>
                        </div>
                    ) : !isDeltaSymbol(params.symbol) && <div>
                        <label htmlFor="backtest-lot-size-total-qty-16" className="block text-xs text-fg-4 mb-1">Lot Size (Total Qty)</label>
                        <input id="backtest-lot-size-total-qty-16" type="number" 
                            step={instrumentConfig[params.symbol]?.lotSize || 1} 
                            min={instrumentConfig[params.symbol]?.lotSize || 1}
                            className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={params.lot_size}
                            onChange={e => setParams({...params, lot_size: parseInt(e.target.value)})} />
                        <span className="text-3xs text-fg-5">
                           Multiple of {instrumentConfig[params.symbol]?.lotSize || '1'}
                        </span>
                    </div>}
                    <div>
                        <label htmlFor="backtest-max-daily-loss-17" className="block text-xs text-fg-4 mb-1">Max Daily Loss (₹)</label>
                        <input id="backtest-max-daily-loss-17" type="number" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={shown.max_daily_loss}
                            onChange={e => setParams({...params, max_daily_loss: e.target.value})} />
                    </div>
                    <div>
                        <label htmlFor="backtest-max-single-loss-18" className="block text-xs text-fg-4 mb-1">Max Single Loss (₹)</label>
                        <input id="backtest-max-single-loss-18" type="number" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={shown.max_single_trade_loss}
                            onChange={e => setParams({...params, max_single_trade_loss: e.target.value})} />
                        <span className="text-3xs text-fg-5" data-testid="single-loss-note">Per lot: the stop is tightened so one lot risks at most this, as live does{Number(shown.lots) > 1 ? ` — ${shown.lots} lots risk up to ${shown.lots} × this` : ''}.</span>
                    </div>
                    <div>
                        <label htmlFor="backtest-max-trades-day-19" className="block text-xs text-fg-4 mb-1">Max Trades / Day</label>
                        <input id="backtest-max-trades-day-19" type="number" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={shown.max_trades_per_day}
                            onChange={e => setParams({...params, max_trades_per_day: parseInt(e.target.value)})} />
                    </div>
                    <div>
                        <label htmlFor="backtest-trade-start-time-20" className="block text-xs text-fg-4 mb-1">Trade Start Time</label>
                        <input id="backtest-trade-start-time-20" type="time" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={shown.trade_start_time}
                            onChange={e => setParams({...params, trade_start_time: e.target.value})} />
                    </div>
                    <div>
                        <label htmlFor="backtest-trade-end-time-21" className="block text-xs text-fg-4 mb-1">Trade End Time</label>
                        <input id="backtest-trade-end-time-21" type="time" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={shown.trade_end_time}
                            onChange={e => setParams({...params, trade_end_time: e.target.value})} />
                    </div>
                    {/* Execution Friction */}
                    <div>
                        <label htmlFor="backtest-slippage-22" className="block text-xs text-fg-4 mb-1">Slippage (%)</label>
                        <input id="backtest-slippage-22" type="number" step="0.01" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={shown.slippage_percent}
                            onChange={e => setParams({...params, slippage_percent: e.target.value})} />
                    </div>
                    <div>
                        <label htmlFor="backtest-brokerage-order-23" className="block text-xs text-fg-4 mb-1">Brokerage/Order (₹)</label>
                        <input id="backtest-brokerage-order-23" type="number" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={shown.brokerage_per_order}
                            onChange={e => setParams({...params, brokerage_per_order: e.target.value})} />
                    </div>
                </div>
            </div>

            {/* 3. Exit & SL/TP (ATR) */}
            <div className="border-t border-line pt-4 space-y-4">
                <h3 className="text-sm font-bold text-fg-3">🎯 Exit & SL/TP (ATR) <DocLink to="backtest#stops-targets" /></h3>
                
                {params.strategy === 'rl_agent' && (
                    <div className="col-span-2 flex items-start gap-2 bg-violet-900/20 border border-violet-700/40 rounded p-3 mb-2">
                        <span className="text-violet-400 text-base mt-0.5">🤖</span>
                        <p className="text-xs text-violet-300 leading-relaxed">
                            <span className="font-bold">RL model autonomously manages SL &amp; TP</span> via its trained action space (ATR-bin system). Stop-Loss Type and Fixed SL/TP overrides are not applicable. ATR multipliers below act as legacy fallback for old models only.
                        </p>
                    </div>
                )}
                <div className="grid grid-cols-2 gap-4">
                    {params.strategy !== 'rl_agent' && (
                    <div>
                        <label htmlFor="backtest-stop-loss-type-24" className="block text-xs text-fg-4 mb-1">Stop-Loss Type</label>
                        <select id="backtest-stop-loss-type-24" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={shown.sl_type}
                            onChange={e => setParams({...params, sl_type: e.target.value})}
                        >
                            <option value="ATR">ATR (Dynamic)</option>
                            <option value="FIXED">Fixed Points</option>
                            <option value="STRATEGY">Strategy Defined</option>
                            <option value="INDEX_LEVEL">Index Level (Manual)</option>
                        </select>
                    </div>
                    )}
                    <div>
                        <label htmlFor="backtest-strike-selection-25" className="block text-xs text-fg-4 mb-1">Strike Selection</label>
                        <select id="backtest-strike-selection-25" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={shown.strike_selection}
                            onChange={e => setParams({...params, strike_selection: e.target.value})}
                        >
                            <option value="ATM">ATM (Delta ~0.5)</option>
                            <option value="ITM_1">ITM 1 Step (Safe / Delta ~0.6)</option>
                            <option value="ITM_2">ITM 2 Step (Deep / Delta ~0.7)</option>
                            <option value="OTM_1">OTM 1 Step (Risky / Delta ~0.4)</option>
                        </select>
                    </div>
                    {/* SL/TP Reference Chart — Spot ATR vs Swing Structure */}
                    {params.strategy !== 'rl_agent' && params.backtest_mode !== 'Real Option Data' && (
                      <div className="col-span-2">
                        <label htmlFor="backtest-sl-tp-reference-chart-26" className="block text-xs text-fg-4 mb-1">SL/TP Reference Chart</label>
                        <select id="backtest-sl-tp-reference-chart-26"
                          className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                          value={shown.sl_tp_type}
                          onChange={e => setParams({...params, sl_tp_type: e.target.value})}
                        >
                          <option value="SPOT_ATR">Spot Index — ATR Based (Standard)</option>
                          <option value="SPOT_SWING">Spot Index — Swing Structure</option>
                        </select>
                        <p className="text-3xs text-fg-5 mt-0.5">
                          {params.sl_tp_type === 'SPOT_SWING'
                            ? 'SL at last swing low/high; TP at R:R multiple — all prices in index terms'
                            : 'SL & TP set via ATR multiplier on the underlying index chart'}
                        </p>
                      </div>
                    )}

                    {/* Swing SL parameters */}
                    {params.sl_tp_type === 'SPOT_SWING' && params.strategy !== 'rl_agent' && (
                      <>
                        <div>
                          <label htmlFor="backtest-swing-lookback-candles-27" className="block text-xs text-fg-4 mb-1">Swing Lookback (candles)</label>
                          <input id="backtest-swing-lookback-candles-27" type="number" min="3" max="50"
                            className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={shown.swing_lookback}
                            onChange={e => setParams({...params, swing_lookback: parseInt(e.target.value) || 10})} />
                        </div>
                        <div>
                          <label htmlFor="backtest-risk-reward-ratio-28" className="block text-xs text-fg-4 mb-1">Risk : Reward Ratio</label>
                          <input id="backtest-risk-reward-ratio-28" type="number" step="0.5" min="1"
                            className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={shown.rr_ratio}
                            onChange={e => setParams({...params, rr_ratio: parseFloat(e.target.value) || 2.0})} />
                        </div>
                      </>
                    )}

                    {/* Conditional Inputs */}
                    {params.sl_type === 'FIXED' && !params.use_dynamic_sl && (
                        <>
                            <div>
                                <label htmlFor="backtest-fixed-sl-pts-29" className="block text-xs text-fg-4 mb-1">Fixed SL (Pts)</label>
                                <input id="backtest-fixed-sl-pts-29" type="number" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                    value={shown.fixed_sl_points}
                                    onChange={e => setParams({...params, fixed_sl_points: e.target.value})} />
                            </div>
                            <div>
                                <label htmlFor="backtest-fixed-tp-pts-30" className="block text-xs text-fg-4 mb-1">Fixed TP (Pts)</label>
                                <input id="backtest-fixed-tp-pts-30" type="number" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                    value={shown.fixed_tp_points}
                                    onChange={e => setParams({...params, fixed_tp_points: e.target.value})} />
                            </div>
                        </>
                    )}

                    {/* Only show the ATR inputs if Dynamic SL is ticked for RL, or if it's generic ATR mode */}
                    {(params.strategy === 'rl_agent' || params.sl_type === 'ATR' || params.use_dynamic_sl) && (
                      <>
                        <div>
                            <label htmlFor="backtest-atr-period-31" className="block text-xs text-fg-4 mb-1">ATR Period</label>
                            <input id="backtest-atr-period-31" type="number" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                value={shown.atr_period}
                                onChange={e => setParams({...params, atr_period: parseInt(e.target.value) || 14})} />
                        </div>
                            <div>
                                <label className="block text-xs text-fg-4 mb-1">
                                    {params.strategy === 'rl_agent' ? 'ATR TP Mult (Legacy Fallback)' : 'ATR TP Multiplier'}
                                </label>
                                <input type="number" step="0.1" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                    value={shown.atr_tp_mult}
                                    onChange={e => setParams({...params, atr_tp_mult: parseFloat(e.target.value)})} />
                            </div>
                            <div>
                                <label className="block text-xs text-fg-4 mb-1">
                                    {params.strategy === 'rl_agent' ? 'ATR SL Mult (Legacy Fallback)' : params.sl_type === 'STRATEGY' ? 'ATR SL Mult (Fallback)' : 'ATR SL Multiplier'}
                                </label>
                                <input type="number" step="0.1" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                    value={shown.atr_sl_mult}
                                    onChange={e => setParams({...params, atr_sl_mult: parseFloat(e.target.value)})} />
                            </div>
                      </>
                    )}
                    
                    {params.strategy === 'rl_agent' && (
                        <div className="col-span-2 flex items-center justify-between bg-blue-900/20 p-2 rounded border border-blue-800/50 mt-1">
                            <label htmlFor="backtest-use-smart-volatility-sl-adva-32" className="text-sm text-blue-300 font-bold">Use Smart Volatility SL (Advanced)</label>
                            <input id="backtest-use-smart-volatility-sl-adva-32" type="checkbox" className="w-4 h-4 accent-blue-500"
                                checked={!!shown.use_dynamic_sl}
                                onChange={e => setParams({...params, use_dynamic_sl: e.target.checked})} />
                        </div>
                    )}
                    <div>
                        <label htmlFor="backtest-minimum-sl-points-33" className="block text-xs text-fg-4 mb-1" title="Reject trades with Stop Loss tighter than this value">
                            Minimum SL Points
                        </label>
                        <input id="backtest-minimum-sl-points-33" type="number" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                            value={params.min_sl_points !== undefined ? params.min_sl_points : 5}
                            onChange={e => setParams({...params, min_sl_points: parseInt(e.target.value)})} />
                    </div>

                    {/* Trailing SL Control */}
                    <div className="col-span-2 flex items-center justify-between mt-2 bg-slate-800/50 p-2 rounded border border-line/50">
                         <div className="flex flex-col">
                             <label className="text-xs text-fg-3 font-medium">Trailing Stop-Loss</label>
                             <span className="text-3xs text-fg-5">Move SL to Break-even & Trail</span>
                         </div>
                         <div className="flex items-center gap-3">
                             <input type="checkbox"
                                 checked={!!shown.use_trailing_sl}
                                 onChange={e => setParams({...params, use_trailing_sl: e.target.checked})}
                                 className="w-4 h-4 accent-blue-500"
                             />
                             {params.use_trailing_sl && (
                                 <div className="flex items-center gap-1">
                                     <span className="text-3xs text-fg-4">Mult:</span>
                                     <input type="number" step="0.1"
                                         className="w-16 bg-slate-900 border border-line rounded p-1 text-xs text-fg"
                                         value={shown.trailing_sl_mult}
                                         onChange={e => setParams({...params, trailing_sl_mult: parseFloat(e.target.value)})}
                                     />
                                 </div>
                             )}
                         </div>
                    </div>
                </div>
                </div>


            {/* AI Confirmation Section */}
            <div className="border-t border-line pt-4 space-y-3">
                {/* ── Internal ML model filter ── */}
                <div>
                    <div className="flex items-center justify-between mb-2">
                        <h3 className="text-sm font-bold text-fg-3 flex items-center gap-2">
                            <Activity className="w-4 h-4 text-purple-400" />
                            AI Confirmation
                            <DocLink to="backtest#ai-options" />
                            <span className="text-3xs bg-purple-900/40 text-purple-300 px-1 rounded ml-1">Beta</span>
                        </h3>
                        <input
                          type="checkbox"
                          className="w-4 h-4 accent-purple-500 cursor-pointer"
                          checked={!!shown.use_ai_confirmation}
                          onChange={e => setParams({...params, use_ai_confirmation: e.target.checked})}
                        />
                    </div>

                    {params.use_ai_confirmation && (
                        <div className="bg-slate-800/50 p-3 rounded border border-purple-900/30 space-y-3">
                             <div>
                                 <label htmlFor="backtest-select-ai-model-34" className="block text-xs text-fg-4 mb-1">Select AI Model</label>
                                 <select id="backtest-select-ai-model-34"
                                    className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                    value={params.modelName || ''}
                                    onChange={e => setParams({...params, modelName: e.target.value})}
                                 >
                                     <option value="">-- {params.symbol ? `Auto (${params.symbol})` : 'Auto-Detect'} --</option>
                                     {aiModels.map((m, idx) => (
                                         <option key={idx} value={m.name || m.symbol}>
                                             {m.name ? `${m.name} (${m.symbol})` : m.symbol}
                                         </option>
                                     ))}
                                 </select>
                                 <div className="text-3xs text-fg-5 mt-1">
                                     Select a specific trained model or leave Auto to find model by symbol.
                                 </div>
                             </div>

                             <div className="flex items-center justify-between">
                                 <label htmlFor="backtest-min-confidence-35" className="text-xs text-fg-4">Min Confidence (%)</label>
                                 <input id="backtest-min-confidence-35"
                                    type="number"
                                    step="5"
                                    className="w-16 bg-slate-900 border border-line rounded p-1 text-xs text-fg text-right"
                                    value={(params.ai_confidence_threshold || 0.60) * 100}
                                    onChange={e => setParams({...params, ai_confidence_threshold: parseFloat(e.target.value) / 100})}
                                 />
                             </div>
                        </div>
                    )}
                </div>

                {/* ── AI Risk Filter (Multi-Model) ── */}
                <div className="bg-slate-800/40 rounded border border-purple-900/40 p-3">
                    <div className="flex items-center justify-between">
                        <div>
                            <h3 className="text-sm font-bold text-purple-300 flex items-center gap-1">
                                ✨ AI Risk Filter
                                <DocLink to="backtest#ai-options" className="ml-1" />
                                <span className="text-3xs bg-purple-900/50 text-purple-400 px-1 rounded ml-1">Multi-Model</span>
                            </h3>
                            <p className="text-3xs text-fg-5 mt-0.5 leading-tight">
                                Confirms every signal via AI before P&L. Select multiple models to split<br/>
                                signals across them in parallel — faster than a single model for large runs.
                            </p>
                        </div>
                        <input
                          type="checkbox"
                          id="enable_ai_confirmation"
                          className="w-4 h-4 accent-purple-400 cursor-pointer flex-shrink-0 ml-3"
                          checked={!!shown.enable_ai_confirmation}
                          onChange={e => setParams({...params, enable_ai_confirmation: e.target.checked})}
                        />
                    </div>

                    {params.enable_ai_confirmation && (
                        <div className="mt-2 pt-2 border-t border-purple-900/30 space-y-3">
                            <div className="flex items-center gap-1.5 text-3xs text-warning/80">
                                <span>⚠</span>
                                <span>Ensure <code className="bg-slate-900 px-1 rounded">GOOGLE_AI_STUDIO_API_KEY</code> is set in <code className="bg-slate-900 px-1 rounded">.env</code>.</span>
                            </div>

                            {/* Model multi-select */}
                            <div>
                                <div className="flex items-center justify-between mb-1.5">
                                    <label className="text-3xs text-fg-3 font-medium">Select Models</label>
                                    {(params.ai_models || []).length > 1 && (
                                        <span className="text-3xs text-success">
                                            ⚡ Parallel — signals split across {(params.ai_models || []).length} models
                                        </span>
                                    )}
                                </div>
                                <div className="bg-slate-900/60 rounded border border-purple-900/30 overflow-hidden">
                                    {(() => {
                                        const selectedModels = params.ai_models || [];
                                        const rows = [];
                                        let lastGroup = null;
                                        geminiModels.forEach(m => {
                                            if (m.group !== lastGroup) {
                                                lastGroup = m.group;
                                                rows.push(
                                                    <div key={`g-${m.group}`} className="px-2 pt-2 pb-0.5 text-3xs font-semibold text-fg-5 uppercase tracking-wide">
                                                        {m.group}
                                                    </div>
                                                );
                                            }
                                            const selected = selectedModels.includes(m.id);
                                            rows.push(
                                                <label
                                                    key={m.id}
                                                    className={`flex items-center gap-2 text-xs px-2 py-1 cursor-pointer hover:bg-slate-800 ${selected ? 'bg-purple-900/20' : ''}`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        className="w-3.5 h-3.5 accent-purple-400 flex-shrink-0"
                                                        checked={selected}
                                                        onChange={e => {
                                                            const updated = e.target.checked
                                                                ? [...selectedModels, m.id]
                                                                : selectedModels.filter(id => id !== m.id);
                                                            setParams({...params, ai_models: updated});
                                                        }}
                                                    />
                                                    <span className={selected ? 'text-purple-200' : 'text-fg-4'}>{m.label}</span>
                                                    <span className="text-3xs text-fg-5 ml-auto">{m.quota}</span>
                                                </label>
                                            );
                                        });
                                        return rows;
                                    })()}
                                </div>
                                {(params.ai_models || []).length === 0 && (
                                    <p className="text-3xs text-danger mt-1">⚠ Select at least one model</p>
                                )}
                                {(params.ai_models || []).length > 1 && (
                                    <p className="text-3xs text-success/80 mt-1">
                                        ~{Math.ceil(100 / (params.ai_models || []).length)}% of signals per model — total time ≈ single-model time.
                                    </p>
                                )}
                            </div>

                            {/* Max signals cap + Parallel workers — side by side */}
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label htmlFor="backtest-max-signals-to-evaluate-36" className="block text-3xs text-fg-4 mb-1">
                                        Max signals to evaluate
                                        <span className="text-fg-5 ml-1">(blank = all)</span>
                                    </label>
                                    <input id="backtest-max-signals-to-evaluate-36"
                                        type="number"
                                        min="1"
                                        placeholder="e.g. 50"
                                        className="w-full bg-slate-900 border border-purple-800/40 rounded p-1.5 text-fg text-xs"
                                        value={params.ai_max_signals || ''}
                                        onChange={e => setParams({...params, ai_max_signals: e.target.value ? parseInt(e.target.value) : null})}
                                    />
                                    <p className="text-3xs text-fg-5 mt-0.5">Others are auto-confirmed when cap is set.</p>
                                </div>
                                <div>
                                    <label htmlFor="backtest-parallel-workers-37" className="block text-3xs text-fg-4 mb-1">
                                        Parallel workers
                                        <span className="text-fg-5 ml-1">(per model)</span>
                                    </label>
                                    <input id="backtest-parallel-workers-37"
                                        type="number"
                                        min="1"
                                        max="10"
                                        placeholder="1"
                                        className="w-full bg-slate-900 border border-purple-800/40 rounded p-1.5 text-fg text-xs"
                                        value={shown.ai_concurrency}
                                        onChange={e => setParams({...params, ai_concurrency: Math.max(1, parseInt(e.target.value) || 1)})}
                                    />
                                    <p className="text-3xs text-fg-5 mt-0.5">
                                        {(params.ai_concurrency || 1) > 1
                                            ? <span className="text-warning/80">⚡ {params.ai_concurrency}× faster — use only for Claude/unlimited models</span>
                                            : 'Safe for all models. Increase for Claude (no quota).'}
                                    </p>
                                </div>
                            </div>

                            {/* 🍪 Claude.ai Web Session — separate from API model selector */}
                            <div className="border border-amber-700/40 bg-amber-900/10 rounded p-2 space-y-2">
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        className="w-3.5 h-3.5 accent-amber-500"
                                        checked={!!params.use_claude_web_session}
                                        onChange={e => {
                                            const enabled = e.target.checked;
                                            setParams({
                                                ...params,
                                                use_claude_web_session: enabled,
                                                // Mutually exclusive with Gemini Web — one bridge at a time.
                                                use_gemini_web_session: enabled ? false : params.use_gemini_web_session,
                                                // Force serial when enabled — Claude.ai blocks parallel scrapers
                                                ai_concurrency: enabled ? 1 : (params.ai_concurrency || 1),
                                                // Auto-select a web model when enabling, replacing API models
                                                ai_models: enabled
                                                    ? [params.claude_web_model || 'claude-web/claude-sonnet-4-6']
                                                    : (params.ai_models || []).filter(m => !m.startsWith('claude-web/')),
                                            });
                                        }}
                                    />
                                    <span className="text-xs text-warning font-semibold">
                                        🍪 Use Claude.ai Web Session (Team plan — no API credits needed)
                                    </span>
                                </label>
                                {!!params.use_claude_web_session && (
                                    <>
                                        <p className="text-3xs text-danger/80 leading-snug">
                                            ⚠️ <b>Violates Anthropic ToS.</b> Risk of Claude.ai account suspension.
                                            Forced serial (1 call at a time) to reduce detection. No key rotation.
                                            Re-paste sessionKey when it expires (typically every few weeks).
                                        </p>
                                        {/* Cookies are managed globally — single source of truth in Settings.
                                            Update once, every backtest and every deployed strategy picks up the new value. */}
                                        <div className="text-3xs text-fg-4 bg-slate-900/40 border border-line rounded p-2">
                                            🍪 Cookies (<code>sessionKey</code> + <code>org_id</code>) are managed globally in{' '}
                                            <a href="/settings" className="text-warning underline hover:text-warning">Settings → AI Web Cookies</a>.
                                            Update there once; every backtest and deployed strategy uses the same values.
                                        </div>
                                        <div className="grid grid-cols-1 gap-2">
                                            <div>
                                                <label htmlFor="backtest-claude-model-38" className="block text-3xs text-warning mb-1">Claude model</label>
                                                <select id="backtest-claude-model-38"
                                                    className="w-full bg-slate-900 border border-amber-700/40 rounded p-1.5 text-fg text-xs"
                                                    value={shown.claude_web_model}
                                                    onChange={e => setParams({
                                                        ...params,
                                                        claude_web_model: e.target.value,
                                                        ai_models: [e.target.value],
                                                    })}
                                                >
                                                    <option value="claude-web/claude-haiku-4-5">Claude Haiku 4.5 (fastest)</option>
                                                    <option value="claude-web/claude-sonnet-4-6">Claude Sonnet 4.6 (balanced)</option>
                                                    <option value="claude-web/claude-opus-4-7">Claude Opus 4.7 (strong reasoning)</option>
                                                    <option value="claude-web/claude-opus-4-8">Claude Opus 4.8</option>
                                                    <option value="claude-web/claude-opus-5-5">Claude Opus 5.5 (newest, best)</option>
                                                    <option value="claude-web/claude-opus-5">Claude Opus 5</option>
                                                    <option value="claude-web/claude-fable-5">Claude Fable 5 (deprecated)</option>
                                                </select>
                                            </div>
                                        </div>
                                        {/* Batched-call control — only meaningful for Claude.ai web (serial-only path) */}
                                        <div>
                                            <label className="block text-3xs text-warning mb-1">
                                                Batch size <span className="text-fg-5">(signals per request, 1–10)</span>
                                            </label>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="range"
                                                    min="1"
                                                    max="10"
                                                    step="1"
                                                    className="flex-1 accent-amber-500"
                                                    value={parseInt(params.claude_web_batch_size, 10) || 1}
                                                    onChange={e => setParams({ ...params, claude_web_batch_size: parseInt(e.target.value, 10) })}
                                                />
                                                <span className="font-mono text-xs text-warning w-8 text-right">
                                                    {parseInt(params.claude_web_batch_size, 10) || 1}×
                                                </span>
                                            </div>
                                            <p className="text-3xs text-fg-5 mt-1 leading-snug">
                                                {(() => {
                                                    const b = parseInt(params.claude_web_batch_size, 10) || 1;
                                                    if (b === 1) return '🐢 Serial mode — one signal per request. Accurate but slowest. Use for small backtests.';
                                                    if (b <= 3)  return '✅ Safe — minimal context bleed risk. ~3× speedup vs serial.';
                                                    if (b <= 5)  return '⚡ Recommended — good balance of speed and accuracy.';
                                                    if (b <= 7)  return '🚀 Fast — higher speedup but watch for confidence drift.';
                                                    return '⚠️ Aggressive — max speed but more context-bleed / token-cap risk. Auto-fallback to serial on parse failure.';
                                                })()}
                                            </p>
                                            <p className="text-3xs text-fg-5 italic mt-0.5">
                                                Each batch sends N signals in one request with independence-framed prompt. On malformed JSON the engine auto-falls-back to single-call mode for that batch.
                                            </p>
                                        </div>
                                    </>
                                )}
                            </div>

                            {/* 🍪 Gemini Web Session — parallel to the Claude Web section above */}
                            <div className="border border-cyan-700/40 bg-cyan-900/10 rounded p-2 space-y-2">
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        className="w-3.5 h-3.5 accent-cyan-500"
                                        checked={!!params.use_gemini_web_session}
                                        onChange={e => {
                                            const enabled = e.target.checked;
                                            setParams({
                                                ...params,
                                                use_gemini_web_session: enabled,
                                                // Mutually exclusive with Claude Web — one bridge at a time.
                                                use_claude_web_session: enabled ? false : params.use_claude_web_session,
                                                ai_concurrency: enabled ? 1 : (params.ai_concurrency || 1),
                                                ai_models: enabled
                                                    ? [params.gemini_web_model || 'gemini-web/gemini-2.5-pro']
                                                    : (params.ai_models || []).filter(m => !m.startsWith('gemini-web/')),
                                            });
                                        }}
                                    />
                                    <span className="text-xs text-cyan-200 font-semibold">
                                        🍪 Use Gemini Web Session (consumer plan — no API credits needed)
                                    </span>
                                </label>
                                {!!params.use_gemini_web_session && (
                                    <>
                                        <p className="text-3xs text-danger/80 leading-snug">
                                            ⚠️ <b>Violates Google ToS.</b> Risk of Google account suspension.
                                            Forced serial (1 call at a time) to reduce detection. No key rotation.
                                            <code className="bg-slate-900 px-1">__Secure-1PSIDTS</code> rotates every
                                            few hours — re-paste when calls start erroring.
                                        </p>
                                        {/* Cookies are managed globally — single source of truth in Settings. */}
                                        <div className="text-3xs text-fg-4 bg-slate-900/40 border border-line rounded p-2">
                                            🍪 Cookies (<code>__Secure-1PSID</code> / <code>__Secure-1PSIDTS</code> / <code>__Secure-1PSIDCC</code>) are managed globally in{' '}
                                            <a href="/settings" className="text-cyan-300 underline hover:text-cyan-200">Settings → AI Web Cookies</a>.
                                            Update there once; every backtest and deployed strategy uses the same values.
                                        </div>
                                        <div className="grid grid-cols-1 gap-2">
                                            <div>
                                                <label htmlFor="backtest-gemini-model-39" className="block text-3xs text-cyan-300 mb-1">Gemini model</label>
                                                <select id="backtest-gemini-model-39"
                                                    className="w-full bg-slate-900 border border-cyan-700/40 rounded p-1.5 text-fg text-xs"
                                                    value={shown.gemini_web_model}
                                                    onChange={e => setParams({
                                                        ...params,
                                                        gemini_web_model: e.target.value,
                                                        ai_models: [e.target.value],
                                                    })}
                                                >
                                                    {/* Latest 2026 models — visible in the gemini.google.com UI dropdown */}
                                                    <option value="gemini-web/gemini-3.1-pro">Gemini 3.1 Pro — strongest reasoning (NEW)</option>
                                                    <option value="gemini-web/gemini-3.5-flash">Gemini 3.5 Flash — balanced (NEW)</option>
                                                    <option value="gemini-web/gemini-3.1-flash-lite">Gemini 3.1 Flash-Lite — fastest (NEW)</option>
                                                    {/* Older 2.5 family — kept for back-compat with existing saved configs */}
                                                    <option value="gemini-web/gemini-2.5-pro">Gemini 2.5 Pro (legacy)</option>
                                                    <option value="gemini-web/gemini-2.5-flash">Gemini 2.5 Flash (legacy)</option>
                                                    <option value="gemini-web/gemini-2.5-flash-thinking">Gemini 2.5 Flash Thinking (legacy)</option>
                                                </select>
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-3xs text-cyan-300 mb-1">
                                                Batch size <span className="text-fg-5">(signals per request, 1–10)</span>
                                            </label>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="range"
                                                    min="1"
                                                    max="10"
                                                    step="1"
                                                    className="flex-1 accent-cyan-500"
                                                    value={parseInt(params.gemini_web_batch_size, 10) || 1}
                                                    onChange={e => setParams({ ...params, gemini_web_batch_size: parseInt(e.target.value, 10) })}
                                                />
                                                <span className="font-mono text-xs text-cyan-200 w-8 text-right">
                                                    {parseInt(params.gemini_web_batch_size, 10) || 1}×
                                                </span>
                                            </div>
                                            <p className="text-3xs text-fg-5 mt-1 leading-snug">
                                                {(() => {
                                                    const b = parseInt(params.gemini_web_batch_size, 10) || 1;
                                                    if (b === 1) return '🐢 Serial mode — one signal per request. Accurate but slowest.';
                                                    if (b <= 3)  return '✅ Safe — minimal context bleed risk.';
                                                    if (b <= 5)  return '⚡ Recommended — good balance of speed and accuracy.';
                                                    if (b <= 7)  return '🚀 Fast — higher speedup but watch for confidence drift.';
                                                    return '⚠️ Aggressive — max speed but more context-bleed / token-cap risk.';
                                                })()}
                                            </p>
                                        </div>
                                    </>
                                )}
                            </div>

                            {/* 🧠 Claude Extended Thinking — applies to anthropic API + claude_web models */}
                            {(() => {
                                const hasClaude = (params.ai_models || []).some(m =>
                                    m.startsWith('claude-') || m.startsWith('claude-web/')
                                ) || params.use_claude_web_session;
                                if (!hasClaude) return null;
                                return (
                                    <div className="border border-orange-700/40 bg-orange-900/10 rounded p-2 space-y-2">
                                        <label className="flex items-center gap-2 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                className="w-3.5 h-3.5 accent-orange-500"
                                                checked={!!params.claude_thinking_enabled}
                                                onChange={e => setParams({
                                                    ...params,
                                                    claude_thinking_enabled: e.target.checked,
                                                })}
                                            />
                                            <span className="text-xs text-warning font-semibold">
                                                🧠 Claude Extended Thinking (slower, better-reasoned)
                                            </span>
                                        </label>
                                        {!!params.claude_thinking_enabled && (
                                            <>
                                                <p className="text-3xs text-fg-4 leading-snug">
                                                    Claude runs an internal reasoning pass before answering.
                                                    Applies to <b>both</b> Anthropic API <i>and</i> Claude.ai web sessions.
                                                    For web sessions we send <code className="bg-slate-900 px-1">effort</code>{' '}
                                                    + <code className="bg-slate-900 px-1">thinking_mode: "auto"</code>{' '}
                                                    (matches claude.ai's UI dropdown for Opus 4.8).
                                                </p>
                                                <div>
                                                    <label htmlFor="backtest-thinking-effort-40" className="block text-3xs text-warning mb-1">
                                                        Thinking effort <span className="text-fg-5">(higher = more reasoning, slower)</span>
                                                    </label>
                                                    <select id="backtest-thinking-effort-40"
                                                        className="w-full bg-slate-900 border border-orange-700/40 rounded p-1.5 text-fg text-xs"
                                                        value={shown.claude_effort}
                                                        onChange={e => {
                                                            const eff = e.target.value;
                                                            // Keep claude_thinking_budget in sync for the Anthropic API path,
                                                            // which takes a numeric budget_tokens (web ignores it).
                                                            const budgetForEffort = {
                                                                low: 4096, medium: 16000, high: 32000, xhigh: 48000, max: 64000,
                                                            }[eff] || 32000;
                                                            setParams({
                                                                ...params,
                                                                claude_effort: eff,
                                                                claude_thinking_budget: budgetForEffort,
                                                            });
                                                        }}
                                                    >
                                                        <option value="low">⚡ Low — quick reasoning (~4k tokens)</option>
                                                        <option value="medium">✅ Medium — balanced (~16k tokens)</option>
                                                        <option value="high">🎯 High — deep reasoning (~32k, recommended)</option>
                                                        <option value="xhigh">🚀 X-High — very deep (~48k tokens)</option>
                                                        <option value="max">🔥 Max — heaviest (~64k tokens)</option>
                                                    </select>
                                                    <p className="text-3xs text-fg-5 mt-1 leading-snug">
                                                        Web session: sent as <code>effort</code> on conversation create (Opus 4.8 honours it).
                                                        Anthropic API: mapped to <code>budget_tokens</code> for the thinking block.
                                                    </p>
                                                </div>
                                                <p className="text-3xs text-warning/80 leading-snug">
                                                    ⚠️ When thinking is on, temperature is forced to 1.0 (the API requires it).
                                                    Decisions may vary slightly between runs — that's expected.
                                                </p>
                                            </>
                                        )}
                                    </div>
                                );
                            })()}

                            {/* Fail-closed toggle — only affects LIVE engine on AI errors/timeouts */}
                            <label className="flex items-center gap-2 cursor-pointer select-none w-fit">
                                <input
                                    type="checkbox"
                                    className="w-3.5 h-3.5 accent-red-500"
                                    checked={!!params.ai_fail_closed}
                                    onChange={e => setParams({ ...params, ai_fail_closed: e.target.checked })}
                                />
                                <span className="text-2xs text-fg-3 font-medium">Fail-closed on AI errors</span>
                                <span className="text-3xs text-fg-5">
                                    {params.ai_fail_closed
                                        ? '🛑 AI timeout/error in LIVE → reject the trade (safer)'
                                        : '⚠️ AI timeout/error in LIVE → fall back to threshold gate (default)'}
                                </span>
                            </label>

                            {/* ── Web research toggle ────────────────────────────────────
                                Asks the AI (Claude.ai web session only) to use its built-in
                                browse tool to look up India VIX, current symbol news, and
                                global cues before deciding. Adds ~30–60s latency per signal.
                                The Anthropic API path doesn't have a built-in browser tool,
                                so this is a silent no-op unless you're on claude-web/*. */}
                            <label className="flex items-center gap-2 cursor-pointer select-none w-fit">
                                <input
                                    type="checkbox"
                                    className="w-3.5 h-3.5 accent-emerald-500"
                                    checked={!!params.ai_enable_web_research}
                                    onChange={e => setParams({ ...params, ai_enable_web_research: e.target.checked })}
                                />
                                <span className="text-2xs text-fg-3 font-medium">🌐 Live web research (Claude web only)</span>
                                <span className="text-3xs text-fg-5">
                                    {params.ai_enable_web_research
                                        ? '🔎 AI looks up VIX + news + global cues before judging (+30–60s)'
                                        : 'Technical context only — fast, deterministic'}
                                </span>
                            </label>
                            {params.ai_enable_web_research && !params.use_claude_web_session && (
                                <p className="ml-6 text-3xs text-warning/80 leading-snug">
                                    ⚠ Web research needs Claude.ai web session. Anthropic API + Gemini paths
                                    will ignore this flag. Enable a <code>claude-web/*</code> model + paste a
                                    sessionKey to use it.
                                </p>
                            )}

                            {/* ── In-flight position review (live engine only, AUTONOMOUS) ──────
                                Periodically re-asks the AI to review each ACTIVE position. AI can:
                                  HOLD / UPDATE_SL / UPDATE_TP / CLOSE_NOW
                                Whatever it returns (within sanity bounds — correct side of entry,
                                valid numbers) is applied automatically. Telegram fires for each
                                action. Doesn't affect backtest. Default OFF — review consumes
                                AI calls every N min per open position.
                            */}
                            <div className="border border-cyan-800/40 bg-cyan-950/10 rounded p-2 space-y-2">
                                <label className="flex items-center gap-2 cursor-pointer select-none w-fit">
                                    <input
                                        type="checkbox"
                                        className="w-3.5 h-3.5 accent-cyan-500"
                                        checked={!!params.ai_inflight_review_enabled}
                                        onChange={e => setParams({ ...params, ai_inflight_review_enabled: e.target.checked })}
                                    />
                                    <span className="text-2xs text-cyan-200 font-bold">
                                        🔄 In-flight AI review (live engine only, AUTONOMOUS)
                                    </span>
                                </label>
                                {!!params.ai_inflight_review_enabled && (
                                    <>
                                        <p className="ml-6 text-3xs text-fg-4 leading-snug">
                                            Every <b>{params.ai_inflight_review_interval_min || 15} min</b> the AI re-evaluates each
                                            ACTIVE position and may auto-tighten SL, extend TP, or close early.
                                            Telegram fires on every action so you stay informed.
                                            Doesn't run in backtest.
                                        </p>
                                        <div className="ml-6 flex items-center gap-2">
                                            <span className="text-3xs text-fg-4">Review every</span>
                                            <input
                                                type="number"
                                                min="5"
                                                max="60"
                                                step="5"
                                                value={shown.ai_inflight_review_interval_min}
                                                onChange={e => setParams({
                                                    ...params,
                                                    ai_inflight_review_interval_min: Math.max(5, Math.min(60, parseInt(e.target.value, 10) || 15)),
                                                })}
                                                className="w-16 bg-slate-900 border border-cyan-700/40 rounded p-1 text-fg text-xs text-center"
                                            />
                                            <span className="text-3xs text-fg-4">minutes (5–60)</span>
                                        </div>
                                        <p className="ml-6 text-3xs text-warning/80 leading-snug">
                                            ⚠ <b>Autonomous mode</b>: AI suggestions are applied without confirmation.
                                            Sanity-checked (correct side of entry, valid levels) but otherwise trusted.
                                            Watch the Live Activity Feed for actions logged with <code>phase=in_trade</code>.
                                        </p>
                                    </>
                                )}
                            </div>

                            {/* AI spot-level exits (engine monitors index, broker SL is the wider safety net) */}
                            <div className="border-l-2 border-cyan-700/30 pl-3 space-y-1.5">
                                <label className="flex items-center gap-2 cursor-pointer select-none w-fit">
                                    <input
                                        type="checkbox"
                                        className="w-3.5 h-3.5 accent-cyan-500"
                                        checked={!!params.ai_use_spot_exits}
                                        onChange={e => setParams({ ...params, ai_use_spot_exits: e.target.checked })}
                                    />
                                    <span className="text-2xs text-cyan-200 font-medium">🎯 AI Spot-Level Exits (LIVE)</span>
                                    <span className="text-3xs text-fg-5">
                                        {params.ai_use_spot_exits
                                            ? 'Engine fires market exit when index crosses AI level. Broker SL is wider safety net.'
                                            : 'Default — broker SL = exact AI level converted via 0.5 delta.'}
                                    </span>
                                </label>
                                {!!params.ai_use_spot_exits && (
                                    <div className="ml-6 flex items-center gap-2">
                                        <label htmlFor="backtest-safety-buffer-41" className="text-3xs text-cyan-300">Safety buffer:</label>
                                        <input id="backtest-safety-buffer-41"
                                            type="number"
                                            min="1.0"
                                            max="3.0"
                                            step="0.1"
                                            className="w-16 bg-slate-900 border border-cyan-700/40 rounded p-1 text-fg text-2xs text-right"
                                            value={shown.ai_sl_safety_buffer}
                                            onChange={e => setParams({ ...params, ai_sl_safety_buffer: parseFloat(e.target.value) || 1.5 })}
                                        />
                                        <span className="text-3xs text-fg-5 leading-tight">
                                            × the AI SL distance — the broker SL fires at this wider buffer in case of engine
                                            crash / disconnect. 1.5 = broker SL fires at 1.5× AI's level (good default).
                                            Set higher for more headroom during volatile sessions.
                                        </span>
                                    </div>
                                )}
                            </div>

                            {/* Mastra validator — secondary AI gate (off by default; live matches backtest) */}
                            <label className="flex items-center gap-2 cursor-pointer select-none w-fit">
                                <input
                                    type="checkbox"
                                    className="w-3.5 h-3.5 accent-purple-500"
                                    checked={!!params.enable_mastra_validator}
                                    onChange={e => setParams({ ...params, enable_mastra_validator: e.target.checked })}
                                />
                                <span className="text-2xs text-fg-3 font-medium">Mastra second-AI validator</span>
                                <span className="text-3xs text-fg-5">
                                    {params.enable_mastra_validator
                                        ? '🤖 Mastra Gemini re-validates each trade at execution time (extra gate)'
                                        : 'Off — live matches backtest (primary AI only). Recommended.'}
                                </span>
                            </label>

                            <div className="flex flex-col gap-1.5 border-l-2 border-violet-700/30 pl-3">
                                <span className="text-3xs text-fg-5 uppercase tracking-wide">Apply AI levels (independent)</span>
                                <label className="flex items-center gap-2 cursor-pointer select-none w-fit">
                                    <input
                                        type="checkbox"
                                        className="w-3.5 h-3.5 accent-violet-500"
                                        checked={params.ai_follow_sl === true}
                                        onChange={e => setParams({
                                            ...params,
                                            ai_follow_sl: e.target.checked,
                                            // Keep legacy combined flag in sync for any consumer that still reads it
                                            ai_follow_sl_tp: e.target.checked && (params.ai_follow_tp === true),
                                        })}
                                    />
                                    <span className="text-2xs text-fg-3 font-medium">Follow AI SL</span>
                                    <span className="text-3xs text-fg-5">
                                        {params.ai_follow_sl === true
                                            ? 'Use AI-suggested stop-loss (wide safety net)'
                                            : 'Use strategy stop-loss'}
                                    </span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer select-none w-fit">
                                    <input
                                        type="checkbox"
                                        className="w-3.5 h-3.5 accent-violet-500"
                                        checked={params.ai_follow_tp === true}
                                        onChange={e => setParams({
                                            ...params,
                                            ai_follow_tp: e.target.checked,
                                            ai_follow_sl_tp: e.target.checked && (params.ai_follow_sl === true),
                                        })}
                                    />
                                    <span className="text-2xs text-fg-3 font-medium">Follow AI TP</span>
                                    <span className="text-3xs text-fg-5">
                                        {params.ai_follow_tp === true
                                            ? 'Use AI-suggested take-profit (realistic target)'
                                            : 'Use strategy take-profit'}
                                    </span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer select-none w-fit">
                                    <input
                                        type="checkbox"
                                        className="w-3.5 h-3.5 accent-violet-500"
                                        checked={params.use_ai_fair_entry === true}
                                        onChange={e => setParams({ ...params, use_ai_fair_entry: e.target.checked })}
                                    />
                                    <span className="text-2xs text-fg-3 font-medium">AI Fair Value Entry</span>
                                    <span className="text-3xs text-fg-5">
                                        {params.use_ai_fair_entry === true
                                            ? 'Wait ≤15 min for spot to retest AI entry level; skip if not reached'
                                            : 'Enter at signal candle (no fair-value wait)'}
                                    </span>
                                </label>
                                <p className="text-3xs text-fg-5 italic">
                                    After AI completes, toggle the chart view to compare all 4 combinations.
                                </p>
                            </div>

                            <label className="flex items-center gap-2 cursor-pointer select-none w-fit">
                                <input
                                    type="checkbox"
                                    className="w-3.5 h-3.5 accent-violet-500"
                                    checked={params.ai_follow_strategy_exits === true}
                                    onChange={e => setParams({ ...params, ai_follow_strategy_exits: e.target.checked })}
                                />
                                <span className="text-2xs text-fg-3 font-medium">Follow Strategy Exits</span>
                                <span className="text-3xs text-fg-5">
                                    {params.ai_follow_strategy_exits === true
                                        ? 'Simulation honours strategy exit signals — resim stops when strategy closed'
                                        : 'Simulation holds until SL/TP hit (ignores strategy exit time)'}
                                </span>
                            </label>

                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-3xs text-fg-4">
                                <span>• Anonymised OHLCV (T-0 … T-25)</span>
                                <span>• RSI / ATR / ADX context</span>
                                <span>• Suggests SL &amp; TP levels</span>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* 4. Strategy Specific Params */}
            <div className="border-t border-line pt-4 space-y-4">
                <h3 className="text-sm font-bold text-fg-3">⚡ Strategy Parameters <DocLink to="backtest#extra-filters" /></h3>
                
                <div className="grid grid-cols-2 gap-4">
                    {/* Explicit ORB Inputs for Better UX (Dropdown) */}
                    {params.strategy === 'orb_breakout' && (
                        <>
                             <div className="col-span-1">
                                <label htmlFor="backtest-range-duration-42" className="block text-xs text-fg-4 mb-1">Range Duration</label>
                                <select id="backtest-range-duration-42" 
                                    className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                    value={shown.range_duration_min}
                                    onChange={e => setParams({...params, range_duration_min: parseInt(e.target.value)})}
                                >
                                    <option value="15">15 Min</option>
                                    <option value="30">30 Min</option>
                                    <option value="45">45 Min</option>
                                    <option value="60">60 Min</option>
                                </select>
                             </div>
                             <div className="col-span-1">
                                 <label htmlFor="backtest-breakout-buffer-43" className="block text-xs text-fg-4 mb-1">Breakout Buffer %</label>
                                 <input id="backtest-breakout-buffer-43" type="number" step="0.01" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                    value={params.breakout_buffer_pct}
                                    onChange={e => setParams({...params, breakout_buffer_pct: e.target.value})} />
                             </div>
                        </>
                    )}

                    {/* Breakout Strategy Specific */}
                    {params.strategy === 'breakout_range' && (
                        <div className="col-span-2 bg-slate-800/50 p-2 rounded border border-blue-900/30 mb-2">
                             <label htmlFor="backtest-breakout-range-mode-44" className="block text-xs text-blue-300 mb-1 font-bold">Breakout Range Mode</label>
                             <select id="backtest-breakout-range-mode-44" 
                                 className="w-full bg-slate-900 border border-blue-900/50 rounded p-2 text-fg text-sm"
                                 value={shown.breakout_mode}
                                 onChange={e => setParams({...params, breakout_mode: e.target.value})}
                             >
                                 <option value="ORB">Opening Range Breakout (ORB)</option>
                                 <option value="DYNAMIC">Dynamic (Donchian / Recent High-Low)</option>
                             </select>
                             <div className="text-3xs text-fg-5 mt-1">
                                 {params.breakout_mode === 'ORB' ? 'Trades breakouts of the initial market range (e.g. first 30m).' : 'Trades breakouts of dynamic High/Low channels (Donchian).'}
                             </div>
                        </div>
                    )}

                    {/* RL Agent Target Model Dropdown — hidden when Ensemble Mode is active */}
                    {params.strategy === 'rl_agent' && !params.use_ensemble && (
                        <div className="col-span-2">
                             <label htmlFor="backtest-target-rl-model-45" className="block text-xs text-blue-300 mb-1 font-bold">Target RL Model</label>
                             <select id="backtest-target-rl-model-45" 
                                 className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                 value={params.model_file || ''}
                                 onChange={e => setParams({...params, model_file: e.target.value})}
                             >
                                 <option value="">-- Select RL Model --</option>
                                 {rlModels.flatMap((m, idx) => {
                                     const finalFile = m.model_file || `${m.model_name || m.symbol}_ppo_final.zip`;
                                     const label = m.model_name ? `${m.model_name} (${m.symbol})` : m.symbol;
                                     const opts = [
                                         <option key={`${idx}_f`} value={finalFile}>{label} — Final</option>
                                     ];
                                     if (m.best_model) opts.push(
                                         <option key={`${idx}_b`} value={m.best_model}>{label} — Best (Val)</option>
                                     );
                                     return opts;
                                 })}
                             </select>
                             <div className="text-3xs text-fg-5 mt-1">
                                 Select the specific AI model weights to trade natively. Stop Losses are managed purely by the Neural Network.
                             </div>
                        </div>
                    )}

                    {/* RL Agent Risk Controls */}
                    {params.strategy === 'rl_agent' && (
                        <div className="col-span-2 mt-1">
                            <div className="border border-orange-900/50 bg-orange-950/20 rounded-lg p-3">
                                <div className="text-xs font-bold text-warning mb-2">⚡ RL Safety Controls</div>
                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <label htmlFor="backtest-max-hold-candles-46" className="block text-xs text-fg-4 mb-1">⏰ Max Hold Candles</label>
                                        <input id="backtest-max-hold-candles-46" type="number" step="1" min="0"
                                            className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                            value={shown.max_hold_candles}
                                            onChange={e => setParams({...params, max_hold_candles: parseInt(e.target.value) || 0})}
                                        />
                                        <div className="text-3xs text-fg-5 mt-1">Force exit after N candles. 0 = disabled. (20 = ~100 min on 5m)</div>
                                    </div>
                                    <div>
                                        <label htmlFor="backtest-adverse-exit-atr-47" className="block text-xs text-fg-4 mb-1">🛑 Adverse Exit (ATR×)</label>
                                        <input id="backtest-adverse-exit-atr-47" type="number" step="0.5" min="0"
                                            className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                            value={shown.adverse_atr_mult}
                                            onChange={e => setParams({...params, adverse_atr_mult: parseFloat(e.target.value) || 3.0})}
                                        />
                                        <div className="text-3xs text-fg-5 mt-1">Exit if spot moves N×ATR against position. Prevents slow-bleed losses.</div>
                                    </div>
                                    <div className="col-span-2 flex items-center justify-between pt-1">
                                        <div>
                                            <span className="text-xs text-fg-4">Enable Adverse Spot Move Stop</span>
                                            <div className="text-3xs text-fg-5">Catches trades the SL misses (slow drift, open all day)</div>
                                        </div>
                                        <input type="checkbox"
                                            checked={!!shown.adverse_exit_enabled}
                                            onChange={e => setParams({...params, adverse_exit_enabled: e.target.checked})}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* RL Daily Risk Rules */}
                    {params.strategy === 'rl_agent' && (
                        <div className="col-span-2 mt-1">
                            <div className="border border-teal-900/50 bg-teal-950/20 rounded-lg p-3">
                                <div className="text-xs font-bold text-teal-400 mb-2">📅 Daily Risk Rules</div>
                                <div className="grid grid-cols-2 gap-2">
                                    {/* Daily Profit Lock */}
                                    <div className="col-span-2 flex items-center justify-between">
                                        <div>
                                            <span className="text-xs text-fg-3 font-medium">Daily Profit Lock</span>
                                            <div className="text-3xs text-fg-5">Stop entering new trades after hitting daily gain target</div>
                                        </div>
                                        <input type="checkbox"
                                            checked={!!shown.enable_daily_profit_lock}
                                            onChange={e => setParams({...params, enable_daily_profit_lock: e.target.checked})}
                                        />
                                    </div>
                                    {(params.enable_daily_profit_lock ?? true) && (
                                        <div>
                                            <label htmlFor="backtest-lock-after-gain-48" className="block text-xs text-fg-4 mb-1">Lock After Gain (%)</label>
                                            <input id="backtest-lock-after-gain-48" type="number" step="0.1" min="0.1" max="10"
                                                className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                                value={shown.daily_profit_lock_pct}
                                                onChange={e => setParams({...params, daily_profit_lock_pct: parseFloat(e.target.value) || 0.5})}
                                            />
                                            <div className="text-3xs text-fg-5 mt-1">e.g. 0.5 = lock after 0.5% daily gain</div>
                                        </div>
                                    )}
                                    {/* Daily Loss Filter */}
                                    <div className="col-span-2 flex items-center justify-between pt-1 border-t border-teal-900/30">
                                        <div>
                                            <span className="text-xs text-fg-3 font-medium">Daily Loss Filter</span>
                                            <div className="text-3xs text-fg-5">Block low-quality entries after consecutive daily losses</div>
                                        </div>
                                        <input type="checkbox"
                                            checked={!!shown.enable_daily_loss_filter}
                                            onChange={e => setParams({...params, enable_daily_loss_filter: e.target.checked})}
                                        />
                                    </div>
                                    {(params.enable_daily_loss_filter ?? true) && (
                                        <div>
                                            <label htmlFor="backtest-max-losses-before-block-49" className="block text-xs text-fg-4 mb-1">Max Losses Before Block</label>
                                            <select id="backtest-max-losses-before-block-49"
                                                className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                                value={shown.max_daily_losses}
                                                onChange={e => setParams({...params, max_daily_losses: parseInt(e.target.value)})}
                                            >
                                                <option value={1}>1 loss → filter entries</option>
                                                <option value={2}>2 losses → filter entries</option>
                                                <option value={3}>3 losses → block entries</option>
                                                <option value={4}>4 losses → block entries</option>
                                                <option value={99}>Disabled (no cap)</option>
                                            </select>
                                            <div className="text-3xs text-fg-5 mt-1">After this many intra-day losses, new entries are blocked for the day</div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* RL Ensemble Mode */}
                    {params.strategy === 'rl_agent' && (
                        <div className="col-span-2 mt-1">
                            <div className="border border-purple-900/50 bg-purple-950/20 rounded-lg p-3">
                                <div className="flex items-center justify-between mb-2">
                                    <div className="text-xs font-bold text-purple-400">🤝 Ensemble Mode</div>
                                    <input type="checkbox"
                                        checked={!!shown.use_ensemble}
                                        onChange={e => setParams({...params, use_ensemble: e.target.checked})}
                                    />
                                </div>
                                {params.use_ensemble && (
                                    <div>
                                        <label className="block text-xs text-fg-4 mb-1">Select 2+ Models for Majority Vote</label>
                                        <div className="max-h-40 overflow-y-auto bg-slate-900 border border-line rounded p-2 space-y-1">
                                            {rlModels.length === 0 && (
                                                <div className="text-xs text-fg-5 italic">No models available. Train or upload models first.</div>
                                            )}
                                            {rlModels.flatMap((m, idx) => {
                                                const variants = [
                                                    { file: m.model_file || `${m.model_name || m.symbol}_ppo_final.zip`, tag: 'Final' },
                                                    ...(m.best_model ? [{ file: m.best_model, tag: 'Best' }] : []),
                                                ];
                                                return variants.map(({ file, tag }) => {
                                                    const selected = (params.ensemble_models || []).includes(file);
                                                    return (
                                                        <label key={`${idx}_${tag}`} className={`flex items-center gap-2 text-xs p-1 rounded cursor-pointer hover:bg-slate-800 ${selected ? 'bg-purple-900/30 text-purple-300' : 'text-fg-3'}`}>
                                                            <input type="checkbox"
                                                                checked={selected}
                                                                onChange={e => {
                                                                    const current = params.ensemble_models || [];
                                                                    const updated = e.target.checked
                                                                        ? [...current, file]
                                                                        : current.filter(f => f !== file);
                                                                    setParams({...params, ensemble_models: updated});
                                                                }}
                                                            />
                                                            <span>{m.model_name || m.symbol} <span className="text-fg-5">({tag})</span></span>
                                                            <span className="text-fg-5 ml-auto text-3xs">{file}</span>
                                                        </label>
                                                    );
                                                });
                                            })}
                                        </div>
                                        {(params.ensemble_models || []).length > 0 && (params.ensemble_models || []).length < 2 && (
                                            <div className="text-3xs text-warning mt-1">⚠ Select at least 2 models for ensemble voting to work.</div>
                                        )}
                                        <div className="text-3xs text-fg-5 mt-1">
                                            Ensemble runs all selected models on the same candles, then takes a majority vote on direction. Improves accuracy by reducing single-model bias.
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Dynamic Inputs (Fallback) */}
                    {Object.entries(strategyDefaults[params.strategy] || {}).map(([key, val]) => {
                        // Skip keys we explicitly handled above or internal ones
                        if (['resolution', 'lots', 'trade_start_time', 'trade_end_time', 'max_daily_loss', 'max_single_trade_loss', 'max_trades_per_day', 'max_slippage_percent'].includes(key)) return null;
                        if (['atr_period', 'atr_tp_mult', 'atr_sl_mult', 'use_trailing_sl', 'trailing_sl_mult', 'min_sl_points'].includes(key)) return null;
                        if (params.strategy === 'orb_breakout' && ['range_duration_min', 'breakout_buffer_pct'].includes(key)) return null;
                        // RL Agent: skip keys rendered in dedicated sections above
                        if (params.strategy === 'rl_agent' && ['model_file', 'max_hold_candles', 'adverse_atr_mult', 'adverse_exit_enabled', 'use_dynamic_sl', 'use_ensemble', 'ensemble_models', 'enable_daily_profit_lock', 'daily_profit_lock_pct', 'enable_daily_loss_filter', 'max_daily_losses'].includes(key)) return null;

                        if (params.strategy === 'breakout_range' && ['breakout_mode'].includes(key)) return null;

                        // Council Ensemble: member_params is a nested JSON object — not editable
                        // in a flat text field; per-member overrides belong to the optimizer/API.
                        if (params.strategy === 'council_ensemble' && ['member_params'].includes(key)) return null;

                        // Signal Combiner: the optimizer-only pool and the data flags the member
                        // builder sets itself are not hand-edited here.
                        if (params.strategy === 'signal_combiner' && ['member_pool', 'use_15m_filter', 'use_1h_filter', 'max_replay_bars'].includes(key)) return null;
                        if (params.strategy === 'signal_combiner' && key === 'members') {
                            return (
                                <div key={key} className="col-span-2">
                                    <MemberBuilder value={params.members ?? val} resolution={params.resolution || '5'}
                                        onChange={(members, needs) => setParams(prev => ({ ...prev, members, ...(needs || {}) }))} />
                                </div>
                            );
                        }

                        // sl_type / strike_selection have dedicated dropdowns in the
                        // Exit & SL/TP section above — don't double-render them here.
                        if (['sl_type', 'strike_selection'].includes(key)) return null;

                        const label = key.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
                        const isBool = typeof val === 'boolean';
                        const enumOpts = STRATEGY_PARAM_OPTIONS[params.strategy]?.[key] || SHARED_PARAM_OPTIONS[key];

                        // Council Ensemble members: multi-checkbox over the fixed member registry.
                        if (params.strategy === 'council_ensemble' && key === 'members') {
                            const selected = String(params.members ?? val).split(',').map(s => s.trim()).filter(Boolean);
                            const toggle = (id) => {
                                const next = selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id];
                                setParams({ ...params, members: next.join(',') });
                            };
                            return (
                                <div key={key} className="col-span-2">
                                    <label className="block text-xs text-fg-4 mb-1">{label} <span className="text-fg-5">({selected.length} voting)</span></label>
                                    <div className="flex flex-wrap gap-1.5">
                                        {COUNCIL_MEMBER_OPTIONS.map(id => {
                                            const on = selected.includes(id);
                                            return (
                                                <button key={id} type="button" onClick={() => toggle(id)}
                                                    className={`text-2xs px-2 py-1 rounded border ${on ? 'bg-purple-800/40 border-purple-500 text-purple-100' : 'bg-slate-900 border-line text-fg-5'}`}>
                                                    {on ? '✓ ' : ''}{id}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div className="text-3xs text-fg-5 mt-1">Members that vote each bar; a trade needs ≥ Min Votes members agreeing on direction.</div>
                                </div>
                            );
                        }

                        return (
                            <div key={key} className={isBool ? "col-span-2 flex items-center justify-between" : ""}>
                                <label className={isBool ? "text-sm text-fg-4" : "block text-xs text-fg-4 mb-1"}>{label}</label>
                                {isBool ? (
                                    <input type="checkbox" checked={params[key] ?? val}
                                        onChange={e => setParams({...params, [key]: e.target.checked})} />
                                ) : enumOpts ? (
                                    <select className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                        value={params[key] ?? val}
                                        onChange={e => setParams({...params, [key]: e.target.value})}>
                                        {enumOpts.map((opt, i) => (
                                            <option key={opt} value={opt}>{opt}{i === 0 ? ' (default)' : ''}</option>
                                        ))}
                                    </select>
                                ) : (
                                    <input type={typeof val === 'string' ? "text" : "number"} step="0.1" className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                        value={params[key] ?? val}
                                        onChange={e => {
                                            let v = e.target.value;
                                            // Only parse as number if the original default was a number
                                            if (typeof val === 'number' && !isNaN(parseFloat(v))) v = parseFloat(v);
                                            setParams({...params, [key]: v});
                                        }} />
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
            


         <div className="grid grid-cols-2 gap-2 mt-auto">
            {/* Ask AI — sends the current strategy + symbol + tunable params to
                the AI and gets back optimized values. Two-column "Ask AI" gets
                its own row at the top so it doesn't compete with Save/Deploy. */}
            <button
                onClick={() => setAskAiModal(m => ({ ...m, open: true, step: 'config', mode: 'params', error: null, result: null }))}
                className="col-span-2 bg-violet-800/30 hover:bg-violet-800/50 text-xs py-2 rounded text-violet-100 border border-violet-700 shadow-sm font-bold flex items-center justify-center gap-2"
                title="Have the AI suggest optimal parameter values for this strategy + symbol"
            >
                🤖 Ask AI for Parameter Suggestions
            </button>
            <button
                onClick={handleSaveDefault}
                className="bg-gray-700 hover:bg-gray-600 text-xs py-2 rounded text-fg-3 border border-line-2"
                title="Update Global Strategy Defaults with these values. Defaults apply to every index."
            >
                💾 Save as Default
            </button>
            <button 
                onClick={handleSaveConfig}
                className="bg-purple-800 hover:bg-purple-800 text-xs py-2 rounded text-purple-100 border border-purple-700 shadow-sm"
                title="Save this specific config for later"
            >
                📁 Save Config
            </button>
            <button 
                onClick={handleDeployLive}
                className="bg-green-800 hover:bg-green-800 text-xs py-2 rounded text-success border border-green-700 shadow-sm"
                title="Deploy to the bot on PAPER — promote to LIVE on the Go-Live page"
            >
                🚀 Deploy (paper)
            </button>
        </div>
          </div>
        </div>
        )}

        {/* Results */}
        <div className={`${btMode === 'together' ? 'hidden' : ''} ${configCollapsed ? '' : 'lg:col-span-2'} bg-surface p-6 rounded-xl border border-line min-h-[500px]`}>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold flex items-center gap-2">Results <DocLink to="backtest#results" /></h2>
            {loading ? (
                <button
                    onClick={stopBacktest}
                    disabled={stopping}
                    title="Stops the backtest engine, AI confirmation, and re-entry checks"
                    className="bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-bold py-2 px-5 rounded-lg flex items-center gap-2 transition-colors text-sm"
                >
                    <Square className="w-4 h-4" /> {stopping ? 'Stopping...' : 'Stop Backtest'}
                </button>
            ) : (
                <button
                    onClick={() => { setAiTrial(null); runBacktest(); }}
                    className="bg-primary hover:bg-blue-600 text-on-primary font-bold py-2 px-5 rounded-lg flex items-center gap-2 transition-colors text-sm"
                >
                    <Play className="w-4 h-4" /> Run Backtest
                </button>
            )}
          </div>

          <DirectionGateControls value={dirGate} onChange={setDirGate} />
          
          {result ? (
            <div className="space-y-8">
              {result.warnings && result.warnings.length > 0 && (
                <div className="space-y-2">
                  {result.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2 bg-amber-500/10 border border-amber-500/40 text-warning rounded-lg px-4 py-3 text-sm">
                      <span className="mt-0.5">⚠️</span>
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Consistency: does it make money THROUGHOUT the range, or only in one stretch?
                  (Sharpe and total P&L summarise the whole range and cannot tell.) */}
              {result.consistency && (
                <CollapsibleCard docs="backtest#consistency"
                  title="Consistency across the range"
                  icon={Activity}
                  storageKey="backtest:consistency"
                  defaultOpen
                  bodyClassName="px-4 pb-4 pt-0"
                  summary={<span className="text-xs text-fg-5">
                    {Math.round(result.consistency.score ?? 0)} / 100 — {consistencyVerdict(result.consistency.score)}
                  </span>}
                >
                  <ConsistencyPanel data={result.consistency} />
                </CollapsibleCard>
              )}

              {/* P&L attribution + transaction-cost analysis over the simulated
                  trades. Surfaced HERE, not only on the live risk page, because
                  a take-profit sitting below its round-trip break-even books
                  "wins" that are net losses — and that is discoverable before
                  deployment instead of afterwards with real money. */}
              {result.attribution && (
                <CollapsibleCard docs="backtest#attribution"
                  title="Cost & greek attribution"
                  icon={Activity}
                  storageKey="backtest:attribution"
                  defaultOpen
                  bodyClassName="px-4 pb-4 pt-0"
                  summary={<span className="text-xs text-fg-5">
                    where the money comes from, and whether costs leave any of it
                  </span>}
                >
                  <AttributionPanel data={result.attribution} context="backtest" />
                </CollapsibleCard>
              )}

              {/* P&L by India VIX band: which DAYS (by the VIX known before the
                  open) this strategy actually earns on. Present on every run,
                  filter on or off; the filter itself is the VIX params at the
                  bottom of the strategy form. */}
              {result.vix && (
                <CollapsibleCard docs="backtest#vix-breakdown"
                  title="India VIX breakdown"
                  icon={Activity}
                  storageKey="backtest:vix"
                  defaultOpen
                  bodyClassName="px-4 pb-4 pt-0"
                  summary={<span className="text-xs text-fg-5">
                    which VIX days this strategy makes money on
                  </span>}
                >
                  <VixBreakdownPanel data={result.vix} pricing={result.pricing} />
                </CollapsibleCard>
              )}

              {/* The live engine's CE/PE direction-confidence gate, run on this backtest's own trades */}
              {result.directionGate && (
                <CollapsibleCard docs="backtest#direction-gate"
                  title="Direction confidence gate (live engine)"
                  icon={Activity}
                  storageKey="backtest:dirgate"
                  defaultOpen
                  bodyClassName="px-4 pb-4 pt-0"
                  summary={<span className="text-xs text-fg-5">
                    {result.directionGate.mode === 'enforce' && result.directionGate.comparison && !result.directionGate.comparison.skipped
                      ? result.directionGate.comparison.verdict
                      : `${result.directionGate.mode} · ${result.directionGate.decisions} signals decided`}
                    {result.directionGate.suggestion?.ok && result.directionGate.suggestion.recommendation &&
                      ` · suggestion: ${result.directionGate.suggestion.recommendation.action === 'USE' ? 'use tuned settings' : 'turn the gate off'}`}
                  </span>}
                >
                  <DirectionGateBacktestPanel data={result.directionGate} onApply={(g) => setDirGate(prev => ({ ...prev, ...g }))} />
                </CollapsibleCard>
              )}

              {/* P&L by the market each trade was entered in (trending / two-way / sideways, with or
                  against the trend): the live engine's market-state read, on this run's own trades.
                  The gate itself is the market_state_* params at the bottom of the strategy form. */}
              {result.marketState && (
                <CollapsibleCard docs="backtest#market-state"
                  title="Market state at entry (trend or sideways)"
                  icon={Activity}
                  storageKey="backtest:marketstate"
                  defaultOpen
                  bodyClassName="px-4 pb-4 pt-0"
                  summary={<span className="text-xs text-fg-5">
                    {(() => {
                      const ms = result.marketState;
                      const top = Object.entries(ms.byState || {}).filter(([, b]) => b.trades > 0)
                        .sort((a, b) => b[1].trades - a[1].trades).slice(0, 2)
                        .map(([k, b]) => `${stateMeta(k).label.toLowerCase()} ${b.trades}`).join(' · ');
                      return `gate ${ms.mode}${top ? ` · ${top}` : ''}`;
                    })()}
                  </span>}
                >
                  <MarketStatePanel data={result.marketState} />
                </CollapsibleCard>
              )}

              {/* Which per-lot stop-loss (max_single_trade_loss — the live rule) loses least:
                  exact re-runs of THIS backtest, one per level. Not for multi-deployment runs. */}
              {!result.multi && (
                <CollapsibleCard docs="backtest#stop-sweep"
                  title="Stop-loss that loses least"
                  icon={Activity}
                  storageKey="backtest:stopsweep"
                  defaultOpen
                  bodyClassName="px-4 pb-4 pt-0"
                  summary={<span className="text-xs text-fg-5">re-run this backtest at each per-lot stop and compare net</span>}
                >
                  <StopLossSweepPanel runParams={lastRunParams}
                    onApply={(perLot) => {
                      setParams((p) => ({ ...p, max_single_trade_loss: perLot }));
                      toast.success(`Max Single Loss set to ₹${Number(perLot).toLocaleString('en-IN')} per lot — run the backtest again to see it`);
                    }} />
                </CollapsibleCard>
              )}

              {/* Signal combiner: where every member signal went, P&L by voter set, co-fire. */}
              {result.strategyReport && result.strategyReport.kind === 'signal_combiner' && (
                <CollapsibleCard docs="signal-combiner#report"
                  title="Signal combiner — where every member signal went"
                  icon={Activity}
                  storageKey="backtest:combiner"
                  defaultOpen
                  bodyClassName="px-4 pb-4 pt-0"
                  summary={<span className="text-xs text-fg-5">
                    {result.strategyReport.rule} · {result.strategyReport.entries} entries from {(result.strategyReport.members || []).reduce((a, m) => a + m.fired, 0)} member signals
                  </span>}
                >
                  <CombinerReport report={result.strategyReport} />
                </CollapsibleCard>
              )}

              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div className="p-4 bg-slate-800 rounded-lg">
                  <p className="text-fg-4 text-sm">Total P&L</p>
                  <p className={`text-xl font-bold ${pnlTone(result.metrics.totalPnL)}`}>
                    ₹{result.metrics.totalPnL.toFixed(2)}
                  </p>
                </div>
                <div className="p-4 bg-slate-800 rounded-lg">
                  <p className="text-fg-4 text-sm">Avg P&L / Trade</p>
                  <p className={`text-xl font-bold ${pnlTone(result.metrics.avgPnL)}`}>
                    ₹{result.metrics.avgPnL}
                  </p>
                </div>
                <div className="p-4 bg-slate-800 rounded-lg">
                  <p className="text-fg-4 text-sm">Win Rate</p>
                  <p className="text-xl font-bold text-fg">{result.metrics.winRate}%</p>
                </div>
                <div className="p-4 bg-slate-800 rounded-lg">
                  <p className="text-fg-4 text-sm">Total Trades</p>
                  <p className="text-xl font-bold text-fg">{result.metrics.totalTrades}</p>
                </div>
                <div className="p-4 bg-slate-800 rounded-lg">
                  <p className="text-fg-4 text-sm">Max Drawdown</p>
                  <p className="text-xl font-bold text-danger">{result.metrics.maxDrawdown}%</p>
                </div>
                <div className="p-4 bg-slate-800 rounded-lg">
                  <p className="text-fg-4 text-sm">Sharpe Ratio</p>
                  <p className={`text-xl font-bold ${result.metrics.sharpeRatio >= 1 ? 'text-success' : result.metrics.sharpeRatio > 0 ? 'text-warning' : 'text-danger'}`}>
                    {result.metrics.sharpeRatio}
                  </p>
                </div>
              </div>

              <AiTrialCard trial={aiTrial} result={result} loading={loading}
                onDismiss={() => setAiTrial(null)}
                onUndo={() => { const prev = aiTrial.prevParams; setAiTrial(null); setParams(prev); toast.info('Previous settings restored — press Run Backtest to see their results again.'); }} />

              {/* Ask AI to critique + improve the strategy USING these results */}
              <div className="flex justify-end">
                <button
                  onClick={() => setAskAiModal(m => ({ ...m, open: true, step: 'config', mode: 'review', error: null, result: null }))}
                  className="bg-violet-800/30 hover:bg-violet-800/50 text-xs py-2 px-3 rounded text-violet-100 border border-violet-700 font-bold flex items-center gap-2"
                  title="Send these results + the current params to the AI for a strategy critique and concrete improvement ideas"
                >
                  🤖 Ask AI to Improve This Strategy
                </button>
              </div>

              {/* AI Confirmation Status Banner */}
              {aiPolling && (
                <div className="bg-violet-900/30 border border-violet-500/40 rounded-lg px-4 py-3 flex items-center gap-3 text-sm">
                  <Bot className="w-4 h-4 shrink-0 text-violet-400 animate-pulse" />
                  <span className="text-violet-300 flex-1">
                    AI analyzing trades live
                    {aiProgress.total > 0 && (
                      <span className="ml-2 font-mono text-violet-200">
                        {aiProgress.done} / {aiProgress.total}
                      </span>
                    )}
                  </span>
                  {aiProgress.total > 0 && (
                    <div className="flex-1 max-w-[180px] bg-slate-700 rounded-full h-1.5">
                      <div
                        className="bg-violet-500 h-1.5 rounded-full transition-all duration-500"
                        style={{ width: `${Math.round((aiProgress.done / aiProgress.total) * 100)}%` }}
                      />
                    </div>
                  )}
                  <button
                    className="ml-1 px-2.5 py-1 text-xs bg-red-800/60 hover:bg-red-800 text-danger rounded border border-red-600/50 transition-colors whitespace-nowrap"
                    title="Stop AI processing — keeps decisions received so far"
                    onClick={async () => {
                      setAiPolling(false);
                      if (aiJobId) {
                        try { await axios.post(`${API_URL}/ai-confirmation/cancel/${aiJobId}`); }
                        catch (err) { console.warn('Failed to cancel the AI confirmation job; it may still be running server-side:', err); }
                      }
                    }}
                  >
                    ⛔ Stop
                  </button>
                </div>
              )}

              {/* AI Summary Panel */}
              {result.ai_summary && (
                <div className="bg-slate-800 rounded-lg overflow-hidden border border-violet-500/30">
                  <button
                    onClick={() => setAiPanelOpen(o => !o)}
                    className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-700/50 transition-colors"
                  >
                    <div className="flex items-center gap-2 text-violet-400 font-medium">
                      <Bot className="w-4 h-4" />
                      AI Strategy Analysis
                    </div>
                    {aiPanelOpen ? <ChevronUp className="w-4 h-4 text-fg-4" /> : <ChevronDown className="w-4 h-4 text-fg-4" />}
                  </button>
                  {aiPanelOpen && (
                    <div className="px-5 pb-5 pt-1 border-t border-line">
                      {/* `prose prose-invert prose-sm` was here and generated nothing —
                          @tailwindcss/typography is not a dependency. Removed rather than
                          left inert: `prose-invert` hard-pins DARK prose colours, so the
                          day someone installs the plugin this block would stop following
                          the theme on all six light palettes. The styling it was reaching
                          for is already present as real tokens. */}
                      <div className="max-w-none text-fg-3 leading-relaxed whitespace-pre-wrap text-sm">
                        {result.ai_summary}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(() => {
                const hasAiSimAvail = (aiResimMap && aiResimMap.size > 0) || result.trades.some(t => t.aiConfirmation?.suggested_sl);
                const hasAiSlData = result.trades.some(t => t.aiConfirmation?.suggested_sl);
                const hasAiTpData = result.trades.some(t => t.aiConfirmation?.suggested_tp);
                const hasFveData  = result.trades.some(t => t.aiConfirmation?.suggested_entry_spot != null);
                const chartData = showAiSim && aiSimData ? aiSimData.curve : result.equityCurve;
                const isComparison = showAiSim && !!aiSimData;
                // Fills are `bg-{hue}-800/60`, not `-700/60`: 700 is the solid role and
                // stays mid-tone in BOTH modes, while the 200 ink band inverts to dark on
                // light themes — dark-on-mid measured 2.91-3.05:1 on the warm light
                // themes. 800 is the tint role and inverts with the ink. Worst now 7.93.
                const viewModes = [
                  { key: 'strategy', label: 'Strategy', enabled: true,                                    color: 'bg-slate-600 text-fg' },
                  { key: 'ai_sl',    label: 'AI SL',    enabled: hasAiSlData,                             color: 'bg-amber-800/60 text-warning' },
                  { key: 'ai_tp',    label: 'AI TP',    enabled: hasAiTpData,                             color: 'bg-sky-800/60 text-sky-200' },
                  { key: 'ai_both',  label: 'AI SL+TP', enabled: hasAiSlData && hasAiTpData,             color: 'bg-violet-800/60 text-violet-200' },
                  { key: 'ai_fve',   label: 'AI FVE',   enabled: hasAiSlData && hasAiTpData, needsData: !hasFveData, color: 'bg-teal-800/60 text-teal-200',
                    title: hasFveData ? 'AI SL+TP with Fair Value Entry — skips trades where spot never retraced to AI entry level within 15 min' : 'No fair entry data yet — re-run AI confirmation to populate' },
                ];
                return (
                <Panel variant="inset" title="Equity Curve" docs="backtest#results" storageKey="fold:backtest|equity"
                  right={<div className="flex items-center gap-2">
                      {showAiSim && hasAiSimAvail && (
                        <div className="flex items-center rounded border border-line-2 overflow-hidden text-xs">
                          {viewModes.filter(m => m.enabled).map((m, i) => {
                            const isActive = aiSlTpView === m.key;
                            const isLoading = resimVariantLoading === m.key;
                            const isCached  = !!resimVariants[m.key];
                            return (
                              <button
                                key={m.key}
                                className={`px-2.5 py-1 transition-colors ${i > 0 ? 'border-l border-line-2' : ''} ${m.needsData ? 'text-fg-5 cursor-not-allowed' : isActive ? m.color : 'text-fg-4 hover:text-fg-2'}`}
                                onClick={() => !m.needsData && selectResimView(m.key)}
                                title={m.title || (isCached ? `View ${m.label} simulation` : `Compute and view ${m.label} simulation`)}
                                disabled={m.needsData}
                              >
                                {isLoading ? '⏳ ' : ''}{m.label}{m.needsData ? ' ?' : ''}
                                {!m.needsData && !isCached && !isLoading && <span className="opacity-50 ml-1">▢</span>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {hasAiSimAvail && (
                        <button
                          className={`text-xs px-3 py-1 rounded border transition-colors ${showAiSim ? 'bg-green-800/60 border-green-600 text-success' : 'bg-slate-700 border-line-2 text-fg-3 hover:border-green-600 hover:text-success'}`}
                          onClick={() => { setShowAiSim(s => !s); }}
                        >
                          📊 {showAiSim ? 'AI View ✓' : 'Compare AI SL/TP'}
                        </button>
                      )}
                    </div>}>

                  {isComparison && (() => {
                    const diff = aiSimData.totalPnl - aiSimData.originalPnl;
                    return (
                      <div className="space-y-1.5 mb-3">
                        {/* Row 1 — P&L comparison */}
                        <div className="grid grid-cols-4 gap-2 text-center">
                          <div className="bg-slate-700/60 rounded p-2">
                            <p className="text-3xs text-fg-4">Strategy P&L</p>
                            <p className={`text-sm font-bold ${pnlTone(aiSimData.originalPnl)}`}>
                              ₹{aiSimData.originalPnl.toFixed(0)}
                            </p>
                          </div>
                          <div className="bg-green-900/30 border border-green-700/40 rounded p-2">
                            <p className="text-3xs text-fg-4">
                              {aiSlTpView === 'strategy' && 'Strategy SL/TP P&L'}
                              {aiSlTpView === 'ai_sl'    && 'AI SL + Strategy TP P&L'}
                              {aiSlTpView === 'ai_tp'    && 'Strategy SL + AI TP P&L'}
                              {aiSlTpView === 'ai_both'  && 'AI SL + AI TP P&L'}
                              {aiSlTpView === 'ai_fve'   && 'AI SL+TP + Fair Entry P&L'}
                            </p>
                            <p className={`text-sm font-bold ${pnlTone(aiSimData.totalPnl)}`}>
                              ₹{aiSimData.totalPnl.toFixed(0)}
                            </p>
                          </div>
                          <div className="bg-slate-700/60 rounded p-2">
                            <p className="text-3xs text-fg-4">Difference</p>
                            <p className={`text-sm font-bold ${pnlTone(diff)}`}>
                              {diff >= 0 ? '+' : ''}₹{diff.toFixed(0)}
                            </p>
                          </div>
                          <div className="bg-slate-700/60 rounded p-2">
                            <p className="text-3xs text-fg-4">Confirmed Win Rate</p>
                            <p className="text-sm font-bold text-fg">{aiSimData.winRate}%</p>
                          </div>
                        </div>
                        {/* Row 2 — totals + risk metrics */}
                        <div className="grid grid-cols-4 gap-2 text-center">
                          <div className="bg-slate-700/60 rounded p-2">
                            <p className="text-3xs text-fg-4">Confirmed Trades</p>
                            <p className="text-sm font-bold text-fg">{aiSimData.totalTrades}</p>
                          </div>
                          <div className="bg-slate-700/60 rounded p-2">
                            <p className="text-3xs text-fg-4">Rejected Trades</p>
                            <p className="text-sm font-bold text-danger/80">{aiSimData.rejectedCount}</p>
                          </div>
                          <div className="bg-slate-700/60 rounded p-2">
                            <p className="text-3xs text-fg-4">AI Sharpe</p>
                            <p className={`text-sm font-bold ${aiSimData.sharpe >= 1 ? 'text-success' : aiSimData.sharpe > 0 ? 'text-warning' : 'text-danger'}`}>
                              {aiSimData.sharpe}
                            </p>
                          </div>
                          <div className="bg-slate-700/60 rounded p-2">
                            <p className="text-3xs text-fg-4">AI Max DD</p>
                            <p className={`text-sm font-bold ${aiSimData.maxDrawdown > 20 ? 'text-danger' : aiSimData.maxDrawdown > 10 ? 'text-warning' : 'text-success'}`}>
                              -{aiSimData.maxDrawdown}%
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                  {isComparison && (
                    <p className="text-3xs text-fg-5 mb-2">
                      Est. using delta ~0.5. Actual premium moves may differ due to IV & time decay.
                    </p>
                  )}

                  <div>
                  <ZoomableChart data={chartData} height={'18rem'} title="Backtest equity">
                    <LineChart>
                      <CartesianGrid strokeDasharray="3 3" stroke={ct.grid} />
                      <XAxis
                        dataKey={isComparison ? 't' : 'date'}
                        stroke={ct.axis}
                        tick={{ fill: ct.text.secondary }}
                        tickFormatter={isComparison ? (v) => `T${v}` : (s) => new Date(s).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
                      />
                      <YAxis stroke={ct.axis} tick={{ fill: ct.text.secondary }} domain={['auto', 'auto']} />
                      <Tooltip
                        contentStyle={ct.tooltipStyle()}
                        itemStyle={{ color: ct.tooltip.text }}
                        labelFormatter={isComparison ? (v) => `Trade #${v}` : (l) => new Date(l).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                      />
                      {isComparison ? (
                        <>
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                          <Line type="monotone" dataKey="original" stroke={ct.categorical[0]} name="Strategy" dot={false} strokeWidth={2} />
                          <Line type="monotone" dataKey="ai_sim" stroke={ct.categorical[1]} name="AI SL/TP" dot={false} strokeWidth={2} strokeDasharray="5 3" />
                        </>
                      ) : (
                        <Line type="monotone" dataKey="balance" stroke={ct.categorical[0]} strokeWidth={2} dot={false} />
                      )}
                    </LineChart>
                  </ZoomableChart>
                  </div>
                </Panel>
                );
              })()}

              {/* Trades Table */}
              {(() => {
                const hasSpotData = result.trades.length > 0 && result.trades[0].spot_sl != null;
                const isSwingMode = result.trades.length > 0 && result.trades[0].sl_tp_type === 'SPOT_SWING';
                // Every reorderable column: header + cell, keyed like useColumnOrder's keys.
                // The AI re-sim block stays pinned at the right (it is one linked group).
                const colDefs = {
                  chart: {
                    label: 'Chart', thClass: 'px-2 py-3 bg-slate-800', title: 'Plot this trade on candles with its SL/TP',
                    header: <><CandlestickChart className="w-3.5 h-3.5 inline" aria-hidden="true" /><span className="sr-only">Chart</span></>,
                    cell: (trade, idx) => (
                    <td className="px-2 py-3">
                      <button
                        type="button"
                        onClick={() => openTradeChart(idx)}
                        disabled={!backtestResultId}
                        title={backtestResultId ? 'Plot this trade on candles with its SL/TP' : 'Re-run the backtest to enable charting'}
                        className="p-1 rounded text-fg-5 hover:text-blue-400 hover:bg-slate-700/60 disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <CandlestickChart className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="sr-only">Chart trade {idx + 1}</span>
                      </button>
                    </td>
                    ),
                  },
                  entry_time: {
                    label: 'Entry Time', thClass: 'px-4 py-3 bg-slate-800',
                    header: 'Entry Time',
                    cell: (trade) => (
                    <td className="px-4 py-3 text-xs">{new Date(trade.entryTime).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                    ),
                  },
                  symbol: {
                    label: 'Symbol', thClass: 'px-4 py-3 bg-slate-800',
                    header: 'Symbol',
                    cell: (trade) => (
                    <td className="px-4 py-3 font-mono text-xs">{trade.option_symbol || '-'}</td>
                    ),
                  },
                  volume: {
                    label: 'Volume', thClass: 'px-4 py-3 bg-slate-800',
                    header: 'Volume',
                    cell: (trade) => (
                    <td className="px-4 py-3 text-fg-4 text-xs">{trade.volume || '-'}</td>
                    ),
                  },
                  avg_vol: {
                    label: 'Avg Vol', thClass: 'px-4 py-3 bg-slate-800',
                    header: 'Avg Vol',
                    cell: (trade) => (
                    <td className="px-4 py-3 text-fg-5 text-xs">{trade.avg_volume ? Math.round(trade.avg_volume) : '-'}</td>
                    ),
                  },
                  type: {
                    label: 'Type', thClass: 'px-4 py-3 bg-slate-800',
                    header: 'Type',
                    cell: (trade) => (
                    <td className={`px-4 py-3 font-bold text-xs ${trade.type === 'CE' || trade.type === 'BUY' ? 'text-success' : 'text-danger'}`}>
                      {trade.type}
                    </td>
                    ),
                  },
                  ai: {
                    label: 'AI', thClass: 'px-4 py-3 bg-slate-800',
                    header: 'AI',
                    cell: (trade, idx) => (
                    <td className="px-4 py-3 text-xs max-w-[9.375rem]">
                      {trade.ai_decision ? (
                        <div className="flex flex-col items-start gap-0.5">
                          <span className={`px-1.5 py-0.5 rounded font-bold whitespace-nowrap ${trade.ai_decision === 'CONFIRM' ? 'bg-green-900/50 text-success' : 'bg-red-900/50 text-danger'}`}>
                            {trade.ai_decision === 'CONFIRM' ? '✓' : '✗'} {trade.ai_decision}
                            {trade.ai_confidence ? <span className="font-normal ml-1 opacity-70">{(trade.ai_confidence * 100).toFixed(0)}%</span> : null}
                          </span>
                          {trade.aiConfirmation?.reasoning && (
                            <span
                              className={`italic leading-tight cursor-help ${trade.ai_decision === 'CONFIRM' ? 'text-success/70' : 'text-danger/70'}`}
                              style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
                              title={trade.aiConfirmation.reasoning}
                            >
                              {trade.aiConfirmation.reasoning}
                            </span>
                          )}
                          {(trade.ai_spot_sl || trade.ai_spot_tp) && (
                            <span className="text-purple-400/70 text-3xs mt-0.5"
                              title="AI-suggested index levels for SL and TP">
                              SL {trade.ai_spot_sl ? Number(trade.ai_spot_sl).toFixed(0) : '–'} / TP {trade.ai_spot_tp ? Number(trade.ai_spot_tp).toFixed(0) : '–'}
                            </span>
                          )}
                          {backtestResultId && (
                            <div className="flex gap-1 mt-1 flex-wrap">
                              <button
                                onClick={() => copyPrompt(idx, 'first')}
                                title="Copy the exact prompt sent to the AI for this trade"
                                className="flex items-center gap-0.5 text-4xs px-1 py-0.5 rounded bg-slate-700/60 text-fg-4 hover:text-fg-2 hover:bg-slate-600/60 transition-colors"
                              >
                                {promptCopyState[`first_${idx}`] === 'done'
                                  ? <><Check size={9} className="text-success" /> Copied</>
                                  : promptCopyState[`first_${idx}`] === 'copying'
                                  ? <><Copy size={9} className="animate-pulse" /> …</>
                                  : <><Copy size={9} /> Prompt</>}
                              </button>
                              {trade.aiConfirmation?.raw_response && (
                                <button
                                  onClick={() => copyResponse(idx, trade.aiConfirmation.raw_response)}
                                  title="Copy the raw AI response for this trade"
                                  className="flex items-center gap-0.5 text-4xs px-1 py-0.5 rounded bg-slate-700/60 text-fg-4 hover:text-fg-2 hover:bg-slate-600/60 transition-colors"
                                >
                                  {responseCopyState[idx] === 'done'
                                    ? <><Check size={9} className="text-success" /> Copied</>
                                    : <><Copy size={9} /> Response</>}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ) : aiPolling ? (
                        <span className="text-fg-5 animate-pulse text-xs">analyzing…</span>
                      ) : '-'}
                    </td>
                    ),
                  },
                  model: {
                    label: 'Model', thClass: 'px-4 py-3 bg-slate-800', title: 'Which AI model produced this decision',
                    header: 'Model',
                    cell: (trade) => (
                    <td className="px-3 py-3 text-xs">
                      {(() => {
                        const mid = trade.aiConfirmation?.model_id;
                        if (!mid) return aiPolling ? <span className="text-fg-5 text-3xs">…</span> : <span className="text-fg-5 text-3xs">-</span>;
                        const b = modelBadgeFor(mid);
                        if (!b) return <span className="text-fg-5 text-3xs">{mid}</span>;
                        return (
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono text-3xs ${b.cls}`}
                            title={mid}
                          >
                            {b.short}
                          </span>
                        );
                      })()}
                    </td>
                    ),
                  },
                  entry: {
                    label: showSpotView && hasSpotData ? 'Spot Entry' : 'Prem Entry', thClass: 'px-4 py-3 bg-slate-800',
                    header: <>{showSpotView && hasSpotData ? <span className="text-blue-400">Spot Entry</span> : 'Prem Entry'}</>,
                    cell: (trade) => (
                    <td className="px-4 py-3 font-bold text-fg text-xs">
                      {showSpotView && hasSpotData
                        ? (trade.spot_entry ? Number(trade.spot_entry).toFixed(2) : '-')
                        : Number(trade.entryPrice).toFixed(2)}
                    </td>
                    ),
                  },
                  sl: {
                    label: 'Spot SL', thClass: 'px-4 py-3 bg-slate-800',
                    header: <>{showSpotView && hasSpotData ? <span className="text-blue-400">Spot SL</span> : 'Spot SL'}</>,
                    cell: (trade) => (
                    <td className="px-4 py-3 text-danger text-xs cursor-help border-b border-dashed border-red-500/30"
                      title={trade.slDetails
                        ? trade.slDetails.chosen === 'SWING'
                          ? `Mode: Swing | Extreme: ${trade.slDetails.swingExtreme ?? 'N/A'} | Dist: ${trade.slDetails.slDist ?? 'N/A'} | R:R: ${trade.slDetails.rrRatio ?? 'N/A'}`
                          : `ATR: ${trade.slDetails.atr} | Strat: ${trade.slDetails.strategy ?? 'N/A'} | Fixed: ${trade.slDetails.fixed ?? 'N/A'} | Chosen: ${trade.slDetails.chosen}`
                        : 'No Details'}>
                      {(showSpotView && hasSpotData ? trade.spot_sl : trade.sl)
                        ? Number(showSpotView && hasSpotData ? trade.spot_sl : trade.sl).toFixed(2)
                        : '-'}
                    </td>
                    ),
                  },
                  tp: {
                    label: 'Spot TP', thClass: 'px-4 py-3 bg-slate-800',
                    header: <>{showSpotView && hasSpotData ? <span className="text-blue-400">Spot TP</span> : 'Spot TP'}</>,
                    cell: (trade) => (
                    <td className="px-4 py-3 text-success text-xs">
                      {(showSpotView && hasSpotData ? trade.spot_tp : trade.tp)
                        ? Number(showSpotView && hasSpotData ? trade.spot_tp : trade.tp).toFixed(2)
                        : '-'}
                    </td>
                    ),
                  },
                  invested: {
                    label: 'Invested', thClass: 'px-4 py-3 bg-slate-800',
                    header: 'Invested',
                    cell: (trade) => (
                    <td className="px-4 py-3 text-xs">₹{trade.invested_amount ? Number(trade.invested_amount).toFixed(2) : '-'}</td>
                    ),
                  },
                  qty: {
                    // lots × the lot listed that day — so a 2-lot run shows 2 lots (130 = 2 × 65,
                    // 150 = 2 × 75 before 31 Dec 2025). "cap" = the max-single-loss rule
                    // tightened this trade's stop (live's rule: per lot).
                    label: 'Qty', thClass: 'px-4 py-3 bg-slate-800',
                    header: 'Qty',
                    cell: (trade) => {
                      const q = Number(trade.quantity), lot = Number(trade.lot_size);
                      const lotsN = q > 0 && lot > 0 && Number.isInteger(q / lot) ? q / lot : null;
                      const cap = trade.slDetails && trade.slDetails.max_loss_cap;
                      return (
                        <td className="px-4 py-3 text-xs whitespace-nowrap tabular-nums" data-testid="trade-qty">
                          {q > 0 ? q : '-'}
                          {lotsN != null && <span className="text-fg-5"> ({lotsN} × {lot})</span>}
                          {cap && <span className="ml-1 text-warning" title={`Stop tightened ${cap.from} → ${cap.to} pts so each lot risks at most ₹${cap.cap} (Max Single Loss, per lot)`}>cap</span>}
                        </td>
                      );
                    },
                  },
                  exit_time: {
                    label: 'Exit Time', thClass: 'px-4 py-3 bg-slate-800',
                    header: 'Exit Time',
                    cell: (trade) => (
                    <td className="px-4 py-3 text-xs">{new Date(trade.exitTime).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                    ),
                  },
                  exit: {
                    label: showSpotView && hasSpotData ? 'Spot Exit' : 'Prem Exit', thClass: 'px-4 py-3 bg-slate-800',
                    header: <>{showSpotView && hasSpotData ? <span className="text-blue-400">Spot Exit</span> : 'Prem Exit'}</>,
                    cell: (trade) => (
                    <td className="px-4 py-3 text-xs">
                      {showSpotView && hasSpotData
                        ? (trade.spot_exit ? Number(trade.spot_exit).toFixed(2) : '-')
                        : Number(trade.exitPrice).toFixed(2)}
                    </td>
                    ),
                  },
                  pnl: {
                    label: 'P&L', thClass: 'px-4 py-3 bg-slate-800',
                    header: 'P&L',
                    cell: (trade) => (
                    <td className={`px-4 py-3 font-bold text-xs ${pnlTone(trade.pnl)}`}>
                      {Number(trade.pnl).toFixed(2)}
                    </td>
                    ),
                  },
                  reason: {
                    label: 'Reason', thClass: 'px-4 py-3 bg-slate-800',
                    header: 'Reason',
                    cell: (trade) => (
                    <td className="px-4 py-3 text-fg-4 text-xs">{trade.reason}</td>
                    ),
                  },
                  gate: {
                    label: 'Gate', thClass: 'px-4 py-3 bg-slate-800', title: "Direction-confidence gate verdict at entry (confidence of this trade's side)",
                    header: 'Gate',
                    cell: (trade) => (
                    <td className="px-4 py-3 text-xs whitespace-nowrap" title={trade.dir_gate?.reason || ''}>
                        {trade.dir_gate ? <><Chip tone={DECISION_TONE[trade.dir_gate.decision] || 'muted'}>{trade.dir_gate.decision}</Chip> <span className="text-fg-5">{gatePct(trade.dir_gate.confidence)}</span></> : '—'}
                      </td>
                    ),
                  },
                };
                return (
                <Panel variant="inset" title={`All Trades (${result.trades.length})`} docs="backtest#trades-table" className="overflow-hidden" storageKey="fold:backtest|trades"
                  right={<div className="flex items-center gap-2 flex-wrap justify-end">
                    {hasSpotData && (
                      <div className="flex items-center gap-2">
                        {isSwingMode && (
                          <span className="text-3xs bg-blue-900/40 text-blue-300 border border-blue-700/40 px-2 py-0.5 rounded-full">
                            Swing SL Mode
                          </span>
                        )}
                        <div className="flex rounded overflow-hidden border border-line-2 text-xs">
                          <button
                            className={`px-3 py-1 transition-colors ${!showSpotView ? 'bg-slate-600 text-fg' : 'bg-transparent text-fg-4 hover:text-fg'}`}
                            onClick={() => setShowSpotView(false)}
                          >Premium</button>
                          <button
                            className={`px-3 py-1 transition-colors ${showSpotView ? 'bg-blue-700 text-white' : 'bg-transparent text-fg-4 hover:text-fg'}`}
                            onClick={() => setShowSpotView(true)}
                          >Spot Index</button>
                        </div>
                      </div>
                    )}
                    <ColumnOrderMenu
                      columns={tradeCols.order.map(k => ({ key: k, label: colDefs[k].label }))}
                      onStep={tradeCols.step} onReset={tradeCols.reset} isCustom={tradeCols.isCustom} />
                    </div>}>
                  {showSpotView && hasSpotData && (
                    <p className="text-3xs text-blue-400/70 mb-2">
                      Showing index price levels. Entry &amp; Exit = underlying index price at signal/exit bar. SL/TP = index levels used as exit triggers. P&amp;L is still based on option premium.
                    </p>
                  )}
                  <div className="overflow-x-auto max-h-[37.5rem] overflow-y-auto">
                  <table className="w-full text-sm text-left text-fg-3">
                    <thead className="text-xs text-fg-4 uppercase bg-slate-700/50 sticky top-0 z-10">
                      <tr>
                        {tradeCols.order.map((k) => (
                          <ReorderableTh key={k} colKey={k} label={colDefs[k].label} dnd={tradeColDnd} onStep={tradeCols.step}
                            className={colDefs[k].thClass} title={colDefs[k].title}>
                            {colDefs[k].header}
                          </ReorderableTh>
                        ))}
                        {showAiSim && aiSimData && <>
                          <th className="px-4 py-3 bg-green-900/20 text-success/80 border-l border-green-700/30" title="AI-suggested stop-loss index level">AI SL</th>
                          <th className="px-4 py-3 bg-green-900/20 text-success/80" title="AI-suggested take-profit index level">AI TP</th>
                          {(aiSlTpView === 'ai_fve' || (aiSlTpView === 'ai_both' && result.trades.some(t => t.aiConfirmation?.suggested_entry_spot != null))) && (
                            <th className="px-4 py-3 bg-teal-900/20 text-teal-400/80" title="Fair Value Entry: spot level AI suggested for limit entry; SKIPPED if not reached within 15 min of signal">AI FVE Entry</th>
                          )}
                          <th className="px-4 py-3 bg-green-900/20 text-success/80" title="Underlying index level where AI scenario exited">AI Exit Spot</th>
                          <th className="px-4 py-3 bg-green-900/20 text-success/80">AI Reason</th>
                          <th className="px-4 py-3 bg-green-900/20 text-success/80">AI Est. P&L</th>
                        </>}
                      </tr>
                    </thead>
                    <tbody>
                      {result.trades.map((trade, idx) => (
                        <tr key={idx} className="border-b border-line hover:bg-slate-700/30">
                          {tradeCols.order.map((k) => <React.Fragment key={k}>{colDefs[k].cell(trade, idx)}</React.Fragment>)}
                          {showAiSim && aiSimData && (() => {
                            const sim = aiSimData.trades[idx];
                            const isReject = trade.ai_decision === 'REJECT';
                            const aiSl = trade.aiConfirmation?.suggested_sl || trade.ai_spot_sl;
                            const aiTp = trade.aiConfirmation?.suggested_tp || trade.ai_spot_tp;
                            const isCE = trade.type === 'CE' || trade.type === 'BUY';
                            const pnl = sim?.ai_sim_pnl ?? 0;
                            const diff = pnl - trade.pnl;
                            return (
                              <>
                                <td className="px-4 py-3 text-xs font-mono border-l border-green-700/20"
                                  title={aiSl ? `AI SL: ${Number(aiSl).toFixed(2)} (${isCE ? 'below' : 'above'} entry)` : 'No AI SL'}>
                                  {aiSl ? <span className="text-danger/80">{Number(aiSl).toFixed(0)}</span> : <span className="text-fg-5">-</span>}
                                </td>
                                <td className="px-4 py-3 text-xs font-mono"
                                  title={aiTp ? `AI TP: ${Number(aiTp).toFixed(2)} (${isCE ? 'above' : 'below'} entry)` : 'No AI TP'}>
                                  {aiTp ? <span className="text-success/80">{Number(aiTp).toFixed(0)}</span> : <span className="text-fg-5">-</span>}
                                </td>
                                {(aiSlTpView === 'ai_fve' || (aiSlTpView === 'ai_both' && result.trades.some(t => t.aiConfirmation?.suggested_entry_spot != null))) && (
                                  <td className="px-4 py-3 text-xs font-mono"
                                    title={
                                      isReject ? 'Trade rejected by AI — FVE not applicable' :
                                      sim?.fair_entry_spot ? `Fair entry at spot ${Number(sim.fair_entry_spot).toFixed(2)}, premium ₹${sim.fair_entry_premium != null ? Number(sim.fair_entry_premium).toFixed(2) : '?'}` :
                                      sim?.fair_skipped ? `Spot never retraced to AI target (${trade.aiConfirmation?.suggested_entry_spot ? Number(trade.aiConfirmation.suggested_entry_spot).toFixed(0) : '?'}) within 15 min — trade skipped` :
                                      trade.aiConfirmation?.suggested_entry_spot === 0 ? 'AI assessed entry as already at fair value — no pullback needed' :
                                      trade.aiConfirmation?.suggested_entry_spot > 0 ? `AI fair entry target: ${Number(trade.aiConfirmation.suggested_entry_spot).toFixed(0)} — run resim to simulate` :
                                      'AI did not return a fair entry level for this trade'
                                    }>
                                    {isReject ? (
                                      <span className="text-fg-5">-</span>
                                    ) : sim?.fair_skipped ? (
                                      <span className="flex flex-col gap-0.5">
                                        <span className="px-1.5 py-0.5 rounded text-3xs bg-orange-900/50 text-warning font-semibold whitespace-nowrap">⏭ Not reached</span>
                                        {trade.aiConfirmation?.suggested_entry_spot > 0 && <span className="text-warning/60 text-3xs">target {Number(trade.aiConfirmation.suggested_entry_spot).toFixed(0)}</span>}
                                      </span>
                                    ) : sim?.fair_entry_spot ? (
                                      <span className="flex flex-col gap-0.5">
                                        <span className="text-teal-300">{isCE ? '↓' : '↑'}{Number(sim.fair_entry_spot).toFixed(0)}</span>
                                        {sim.fair_entry_premium != null && <span className="text-teal-400/70 text-3xs">₹{Number(sim.fair_entry_premium).toFixed(0)}</span>}
                                      </span>
                                    ) : trade.aiConfirmation?.suggested_entry_spot === 0 ? (
                                      <span className="px-1.5 py-0.5 rounded text-3xs bg-teal-900/40 text-teal-400 whitespace-nowrap">✓ Fair value</span>
                                    ) : trade.aiConfirmation?.suggested_entry_spot > 0 ? (
                                      <span className="flex flex-col gap-0.5">
                                        <span className="text-fg-4 text-3xs">⏳ {Number(trade.aiConfirmation.suggested_entry_spot).toFixed(0)}</span>
                                        <span className="text-fg-5 text-3xs">run resim</span>
                                      </span>
                                    ) : (
                                      <span className="text-fg-5 text-3xs">—</span>
                                    )}
                                  </td>
                                )}
                                {!sim?.ai_sim_exit || isReject ? (
                                  <>
                                    <td className="px-4 py-3 text-fg-5 text-xs font-mono">-</td>
                                    <td className="px-4 py-3 text-xs">
                                      {isReject
                                        ? <span className="px-1 py-0.5 rounded text-3xs bg-red-900/30 text-danger" title="AI rejected this trade — not taken">REJECTED</span>
                                        : sim?.fair_skipped
                                        ? <span className="px-1 py-0.5 rounded text-3xs bg-orange-900/30 text-warning" title="Fair value level not reached within 15 min — trade not entered">FVE SKIPPED</span>
                                        : <span className="px-1 py-0.5 rounded text-3xs bg-slate-700 text-fg-4">NO DATA</span>}
                                    </td>
                                    <td className={`px-4 py-3 text-xs font-bold ${pnlTone(pnl)}`}>
                                      {isReject || sim?.fair_skipped ? <span title={sim?.fair_skipped ? 'Trade skipped — fair entry not reached' : 'Trade not taken — AI rejected'}>₹0</span> : Number(pnl).toFixed(2)}
                                      {!isReject && !sim?.fair_skipped && <span className={`block text-3xs font-normal ${diff >= 0 ? 'text-success/70' : 'text-danger/70'}`}>{diff >= 0 ? '↑+' : '↓'}{diff.toFixed(0)}</span>}
                                    </td>
                                  </>
                                ) : (
                                  <>
                                    <td className="px-4 py-3 text-xs font-mono"
                                      title={sim.ai_sim_exit.reason === 'TP_HIT' ? `TP hit — target was ${Number(aiTp || sim.ai_sim_exit.spot).toFixed(0)}` : sim.ai_sim_exit.reason === 'SL_HIT' ? `SL hit — stop was ${Number(aiSl || sim.ai_sim_exit.spot).toFixed(0)}` : 'Closed at session end'}>
                                      {Number(sim.ai_sim_exit.spot).toFixed(2)}
                                    </td>
                                    <td className="px-4 py-3 text-xs">
                                      <span className={`px-1 py-0.5 rounded text-3xs ${sim.ai_sim_exit.reason === 'TP_HIT' ? 'bg-green-900/50 text-success' : sim.ai_sim_exit.reason === 'SL_HIT' ? 'bg-red-900/50 text-danger' : 'bg-slate-700 text-fg-4'}`}>
                                        {sim.ai_sim_exit.reason}
                                      </span>
                                    </td>
                                    <td className={`px-4 py-3 text-xs font-bold ${pnlTone(sim.ai_sim_pnl)}`}>
                                      {Number(sim.ai_sim_pnl).toFixed(2)}
                                      <span className={`block text-3xs font-normal ${(sim.ai_sim_pnl - trade.pnl) >= 0 ? 'text-success/70' : 'text-danger/70'}`}>{(sim.ai_sim_pnl - trade.pnl) >= 0 ? '↑+' : '↓'}{(sim.ai_sim_pnl - trade.pnl).toFixed(0)}</span>
                                    </td>
                                  </>
                                )}
                              </>
                            );
                          })()}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </Panel>
                );
              })()}
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-fg-5">
              Run a backtest to see results
            </div>
          )}
        </div>
        {btMode === 'together' && (
          <div className={`${configCollapsed ? '' : 'lg:col-span-2'} min-w-0`}>
            <PortfolioRunPanel baseParams={params} presets={strategyPresets}
              strategyOptions={Object.keys(strategyDefaults).sort().map(id => ({ id, label: id.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') }))} />
          </div>
        )}
      </div>

      {/* ─── Ask AI for Parameter Suggestions Modal ──────────────────── */}
      {askAiModal.open && (() => {
          const onClose = () => setAskAiModal(m => ({ ...m, open: false, step: 'config', mode: 'params', model: '', result: null, applyMap: {}, error: null, elapsedMs: 0, sent: null }));
          const isReviewMode = askAiModal.mode === 'review';
          const reviewPreview = isReviewMode && askAiModal.step === 'config' ? buildReviewPayload(askAiModal.holdout) : null;
          const canHoldout = isReviewMode && !!holdoutSplit(result?.trades || []);
          const tunableCount = Object.keys(buildAskAiPayload()).length;
          const resolvedModel = resolveAskAiModel(askAiModal.model);
          const isWebSession = resolvedModel.startsWith('claude-web/') || resolvedModel.startsWith('gemini-web/');
          // Cookie status checks dropped — cookies are sourced from global Settings
          // server-side now; a missing-cookie failure shows up at runtime with the
          // actual error from Python, which is more accurate than a stale browser check.
          return (
              <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 backdrop-blur-[2px]" onClick={onClose}>
                  {/* Presentational: exists only to stop the click bubbling to the
                      backdrop — it is not itself an control. */}
                  <div className="bg-surface border border-violet-700/50 rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()} role="presentation">
                      {/* Header */}
                      <div className="p-4 border-b border-violet-700/30 bg-violet-950/20 flex justify-between items-center">
                          <div>
                              <h2 className="text-lg font-bold text-violet-200 flex items-center gap-2">
                                  {isReviewMode ? '🤖 Ask AI to Improve This Strategy' : '🤖 Ask AI for Parameter Suggestions'}
                              </h2>
                              <p className="text-2xs text-fg-4 mt-0.5">
                                  Strategy: <code className="bg-slate-800 px-1 rounded">{params.strategy}</code>
                                  &nbsp;·&nbsp; Symbol: <code className="bg-slate-800 px-1 rounded">{params.symbol}</code>
                                  &nbsp;·&nbsp; {tunableCount} tunable params
                              </p>
                          </div>
                          <button onClick={onClose} className="text-fg-4 hover:text-fg text-2xl leading-none">×</button>
                      </div>

                      {/* Step: config — pick model + submit */}
                      {askAiModal.step === 'config' && (
                          <div className="p-5 space-y-4">
                              <div>
                                  <label htmlFor="backtest-ai-model-50" className="block text-xs font-bold uppercase tracking-wider text-fg-4 mb-2">
                                      AI Model
                                  </label>
                                  <select id="backtest-ai-model-50"
                                      value={askAiModal.model || resolvedModel}
                                      onChange={e => setAskAiModal(m => ({ ...m, model: e.target.value }))}
                                      className="w-full bg-slate-900 border border-line rounded p-2 text-fg text-sm"
                                  >
                                      <optgroup label="🌐 Web Sessions (no API cost)">
                                          <option value="claude-web/claude-opus-5-5">Claude Opus 5.5 (web) — newest, best</option>
                                          <option value="claude-web/claude-opus-5">Claude Opus 5 (web)</option>
                                          <option value="claude-web/claude-fable-5">Claude Fable 5 (web) — deprecated</option>
                                          <option value="claude-web/claude-opus-4-8">Claude Opus 4.8 (web)</option>
                                          <option value="claude-web/claude-opus-4-7">Claude Opus 4.7 (web) — strong reasoning</option>
                                          <option value="claude-web/claude-sonnet-4-6">Claude Sonnet 4.6 (web) — balanced</option>
                                          <option value="claude-web/claude-haiku-4-5">Claude Haiku 4.5 (web) — fastest</option>
                                          {/* Latest 2026 Gemini models from gemini.google.com */}
                                          <option value="gemini-web/gemini-3.1-pro">Gemini 3.1 Pro (web) — strongest reasoning (NEW)</option>
                                          <option value="gemini-web/gemini-3.5-flash">Gemini 3.5 Flash (web) — balanced (NEW)</option>
                                          <option value="gemini-web/gemini-3.1-flash-lite">Gemini 3.1 Flash-Lite (web) — fastest (NEW)</option>
                                          <option value="gemini-web/gemini-2.5-pro">Gemini 2.5 Pro (web) — legacy</option>
                                          <option value="gemini-web/gemini-2.5-flash">Gemini 2.5 Flash (web) — legacy</option>
                                      </optgroup>
                                      <optgroup label="🔌 API (pay per call)">
                                          <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (API) — fast, recommended</option>
                                          <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite (API) — fast</option>
                                          <option value="gemini-3.5-flash">Gemini 3.5 Flash (API) — slow</option>
                                          <option value="claude-sonnet-4-6">Claude Sonnet 4.6 (API)</option>
                                          <option value="claude-opus-4-7">Claude Opus 4.7 (API)</option>
                                          <option value="claude-opus-4-8">Claude Opus 4.8 (API)</option>
                                          <option value="claude-opus-5">Claude Opus 5 (API)</option>
                                          <option value="claude-opus-5-5">Claude Opus 5.5 (API) — newest</option>
                                          <option value="claude-sonnet-5-5">Claude Sonnet 5.5 (API) — balanced</option>
                                          <option value="claude-haiku-5-5">Claude Haiku 5.5 (API) — fastest</option>
                                          <option value="claude-fable-5-1">Claude Fable 5.1 (API)</option>
                                      </optgroup>
                                  </select>
                                  <p className="text-3xs text-fg-5 mt-1">
                                      Web-session models reuse credentials saved in your AI Risk Filter section.
                                      API models use the Google/Anthropic keys in your backend env.
                                  </p>
                              </div>

                              {/* Pre-flight warning for web-session models — cookies live in
                                  global Settings; we can't preview their state from here, so just
                                  point the user at the right place. */}
                              {isWebSession && (
                                  <div className="bg-slate-900/40 border border-line rounded p-3 text-2xs text-fg-3">
                                      🍪 Web-session models read cookies from{' '}
                                      <a href="/settings" className="text-warning underline hover:text-warning">Settings → AI Web Cookies</a>.
                                      If cookies aren't saved there, the call will fail at runtime with the actual reason.
                                      {' '}claude.ai currently refuses server requests with a Cloudflare browser check; a claude-web model then
                                      answers through its matching official-API model (needs CLAUDE_API_KEY with credits), and each answer says so.
                                  </div>
                              )}

                              {isReviewMode && reviewPreview && (
                                  <div className="bg-violet-950/20 border border-violet-700/30 rounded p-3 text-2xs text-fg-3 space-y-2">
                                      <p>
                                          📊 The AI gets <b>everything on this page</b> and is asked which of your settings to change, with the evidence for each:
                                      </p>
                                      <ul className="list-disc pl-5 space-y-0.5">
                                          <li><b>{reviewPreview.catalog.length} settings</b> — current value, what each does, and the values it may take{askTuning.data ? ` (strategy ranges from the optimizer for ${askTuning.data.label})` : askTuning.id === params.strategy ? '' : ' (loading strategy ranges…)'}.</li>
                                          <li><b>{reviewPreview.fields.evidence?.metrics?.trades ?? 0} trades</b>{reviewPreview.fields.evidence?.trades_csv ? ' (every trade)' : ' (too many to list — breakdowns only)'} broken down by entry hour, weekday, CE/PE, exit reason, hold time, entry premium{reviewPreview.fields.evidence?.breakdowns?.volume_ratio ? ', volume' : ''} and month, plus first-half vs second-half.</li>
                                          {!reviewPreview.split && <li>Cost &amp; greek attribution, the automatic findings (like the 15:00 note) and the India VIX bands.</li>}
                                          <li>Fixed assumptions it must not change: {Object.keys(reviewPreview.fields.assumptions).join(', ') || '—'}.</li>
                                      </ul>
                                      <label className={`flex items-start gap-2 pt-1 border-t border-violet-800/30 ${canHoldout ? 'cursor-pointer' : 'opacity-60'}`}>
                                          <input type="checkbox" className="mt-0.5 accent-violet-500" disabled={!canHoldout}
                                              checked={canHoldout && !!askAiModal.holdout}
                                              onChange={e => setAskAiModal(m => ({ ...m, holdout: e.target.checked }))} />
                                          <span>
                                              <b>Hide the most recent 30% from the AI</b> (recommended)
                                              {canHoldout && askAiModal.holdout && reviewPreview.split
                                                  ? <> — it sees trades before <b>{reviewPreview.split.cutoffDate}</b>; the {reviewPreview.split.hidden.length} later trades are kept back so &ldquo;Apply &amp; re-test&rdquo; shows whether its advice works on data it never saw. Whole-period tables (attribution, VIX) are left out for the same reason.</>
                                                  : canHoldout ? ' — untick only if you want advice from every trade (it cannot then be tested honestly).' : ' — needs at least 20 trades.'}
                                          </span>
                                      </label>
                                  </div>
                              )}

                              {/* Brief summary of what we're sending */}
                              <details className="text-2xs">
                                  <summary className="cursor-pointer text-fg-4 hover:text-fg-2">
                                      Preview: exactly what is sent to the AI ({tunableCount} settings{isReviewMode ? ' + results' : ''})
                                  </summary>
                                  <pre className="mt-2 bg-slate-900 p-3 rounded text-fg-3 overflow-x-auto max-h-60 text-3xs">
{JSON.stringify(isReviewMode && reviewPreview ? { current_params: buildAskAiPayload(), ...reviewPreview.fields } : buildAskAiPayload(), null, 2)}
                                  </pre>
                              </details>

                              {askAiModal.error && (
                                  <div className="bg-red-900/30 border border-red-700/50 rounded p-3 text-xs text-danger">
                                      ❌ {askAiModal.error}
                                  </div>
                              )}

                              <div className="flex justify-end gap-2 pt-2 border-t border-line-0">
                                  <button onClick={onClose} className="px-4 py-2 rounded text-sm bg-slate-700 hover:bg-slate-600 text-fg-2">
                                      Cancel
                                  </button>
                                  <button
                                      onClick={() => submitAskAi(askAiModal.model || resolvedModel, askAiModal.mode)}
                                      disabled={tunableCount === 0}
                                      className={`px-4 py-2 rounded text-sm font-bold ${
                                          tunableCount === 0
                                              ? 'bg-slate-800 text-fg-5 cursor-not-allowed'
                                              : 'bg-violet-600 hover:bg-violet-500 text-white'
                                      }`}
                                  >
                                      {isReviewMode ? '🚀 Analyze & Suggest' : '🚀 Get AI Suggestions'}
                                  </button>
                              </div>
                          </div>
                      )}

                      {/* Step: running — spinner + elapsed */}
                      {askAiModal.step === 'running' && (
                          <div className="p-10 flex flex-col items-center justify-center text-center">
                              <Spinner size="lg" showLabel={false} className="mb-4" />
                              <p className="text-sm text-fg-2">Asking <code className="bg-slate-800 px-1 rounded">{resolvedModel}</code>…</p>
                              <p className="text-2xs text-fg-5 mt-2">
                                  {isWebSession ? 'Web-session calls can take 30–120s with thinking enabled.' : 'API calls usually complete in 5–20s.'}
                              </p>
                              <p className="text-3xs text-fg-5 mt-3 font-mono">
                                  Elapsed: {Math.round((askAiModal.elapsedMs || 0) / 1000)}s
                              </p>
                          </div>
                      )}

                      {/* Step: review — diff view + apply */}
                      {askAiModal.step === 'review' && askAiModal.result && (() => {
                          const suggested = askAiModal.result.suggested_params || {};
                          const conf = askAiModal.result.confidence || 0;
                          const reasoning = askAiModal.result.reasoning || '';
                          const analysis = askAiModal.result.analysis || null;
                          const asArr = v => Array.isArray(v) ? v.filter(Boolean) : (v ? [v] : []);
                          const catalog = askAiModal.sent?.catalog || null;
                          const labelOf = Object.fromEntries((catalog || []).map(c => [c.key, c.label]));
                          const checks = catalog
                              ? checkSuggestions(suggested, catalog)
                              : Object.keys(suggested).map(k => ({ key: k, value: suggested[k], current: params[k], status: 'ok', note: null }));
                          const why = Object.fromEntries(asArr(analysis && analysis.changes).filter(c => c && c.param).map(c => [c.param, c]));
                          const keys = checks.filter(c => c.status !== 'invalid').map(c => c.key);
                          const selectedCount = keys.filter(k => askAiModal.applyMap[k]).length;
                          const allOn = keys.every(k => askAiModal.applyMap[k]);
                          const toggleAll = () => {
                              const next = {};
                              keys.forEach(k => { next[k] = !allOn; });
                              setAskAiModal(m => ({ ...m, applyMap: next }));
                          };
                          return (
                              <div className="p-5 space-y-3">
                                  {/* Summary row */}
                                  <div className="flex items-center justify-between flex-wrap gap-2 bg-violet-950/20 border border-violet-700/30 rounded p-3">
                                      <div className="flex items-center gap-3 text-xs">
                                          <span className="text-violet-200 font-bold">
                                              {keys.length} setting change{keys.length !== 1 ? 's' : ''} suggested
                                              {checks.length > keys.length && <span className="text-danger font-normal"> · {checks.length - keys.length} rejected</span>}
                                          </span>
                                          <span className="text-fg-5">·</span>
                                          <span className="text-fg-3">Confidence: <span className={`font-bold ${conf >= 70 ? 'text-success' : conf >= 50 ? 'text-warning' : 'text-danger'}`}>{conf}%</span></span>
                                          <span className="text-fg-5">·</span>
                                          <span className="text-fg-5">{Math.round((askAiModal.elapsedMs || 0) / 1000)}s</span>
                                      </div>
                                      <button onClick={toggleAll} className="text-2xs px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-fg-2">
                                          {allOn ? 'Deselect all' : 'Select all'}
                                      </button>
                                  </div>

                                  {/* Reasoning */}
                                  {reasoning && (
                                      <div className="text-2xs text-fg-3 italic bg-slate-900 border border-line-0 rounded p-3">
                                          💭 {reasoning}
                                      </div>
                                  )}

                                  {/* Strategy critique (review mode) */}
                                  {analysis && (
                                      typeof analysis === 'string' ? (
                                          <div className="text-xs text-fg-2 bg-slate-900 border border-violet-800/40 rounded p-3 whitespace-pre-wrap">
                                              {analysis}
                                          </div>
                                      ) : (
                                          <div className="space-y-2 bg-slate-900 border border-violet-800/40 rounded p-3 text-xs">
                                              {analysis.verdict && <p className="text-violet-200 font-semibold">⚖️ {analysis.verdict}</p>}
                                              {asArr(analysis.strengths).length > 0 && (
                                                  <div>
                                                      <p className="text-success font-bold text-3xs uppercase tracking-wider mb-1">Strengths</p>
                                                      <ul className="list-disc list-inside text-fg-3 space-y-0.5">{asArr(analysis.strengths).map((s, i) => <li key={i}>{s}</li>)}</ul>
                                                  </div>
                                              )}
                                              {asArr(analysis.weaknesses).length > 0 && (
                                                  <div>
                                                      <p className="text-danger font-bold text-3xs uppercase tracking-wider mb-1">Weaknesses</p>
                                                      <ul className="list-disc list-inside text-fg-3 space-y-0.5">{asArr(analysis.weaknesses).map((s, i) => <li key={i}>{s}</li>)}</ul>
                                                  </div>
                                              )}
                                              {asArr(analysis.recommended_changes).length > 0 && (
                                                  <div>
                                                      <p className="text-warning font-bold text-3xs uppercase tracking-wider mb-1">What to change</p>
                                                      <ul className="list-disc list-inside text-fg-3 space-y-0.5">{asArr(analysis.recommended_changes).map((s, i) => <li key={i}>{s}</li>)}</ul>
                                                  </div>
                                              )}
                                          </div>
                                      )
                                  )}

                                  {/* Setting changes — each with the AI's reason, evidence and risk,
                                      checked against what the setting may actually be set to. */}
                                  {checks.length === 0 ? (
                                      <div className="text-2xs text-fg-4 bg-slate-900 border border-line-0 rounded p-3">
                                          No setting changes suggested{analysis ? ' — see the critique above.' : '.'}
                                      </div>
                                  ) : (
                                  <div className="border border-line-0 rounded overflow-hidden">
                                      <table className="w-full text-xs">
                                          <thead className="bg-slate-900/80 text-fg-5 uppercase tracking-wider text-3xs">
                                              <tr>
                                                  <th className="p-2 text-left w-12">Apply</th>
                                                  <th className="p-2 text-left">Setting</th>
                                                  <th className="p-2 text-right whitespace-nowrap">Now → Suggested</th>
                                                  <th className="p-2 text-left">Why</th>
                                              </tr>
                                          </thead>
                                          {/* divide-line, not the neutral-800 divider rule 5 would pick: a
                                              row rule painted in the card's own shade is a 1.00:1 no-op in
                                              all 12 themes, and midnight pins `line-0` to that same hex. */}
                                          <tbody className="divide-y divide-line">
                                              {checks.map(c => {
                                                  const w = why[c.key] || {};
                                                  const invalid = c.status === 'invalid';
                                                  return (
                                                      <tr key={c.key} className={`align-top text-fg-2 ${askAiModal.applyMap[c.key] ? 'bg-violet-950/10' : ''} ${invalid ? 'opacity-60' : ''}`}>
                                                          <td className="p-2">
                                                              <input
                                                                  type="checkbox"
                                                                  className="w-4 h-4 accent-violet-500"
                                                                  disabled={invalid}
                                                                  aria-label={`Apply ${c.key}`}
                                                                  checked={!invalid && !!askAiModal.applyMap[c.key]}
                                                                  onChange={e => setAskAiModal(m => ({ ...m, applyMap: { ...m.applyMap, [c.key]: e.target.checked } }))}
                                                              />
                                                          </td>
                                                          <td className="p-2">
                                                              <div className="text-fg-2">{labelOf[c.key] || c.key}</div>
                                                              <div className="font-mono text-3xs text-fg-5">{c.key}</div>
                                                          </td>
                                                          <td className="p-2 text-right font-mono whitespace-nowrap">
                                                              <span className="text-fg-4">{String(c.current ?? params[c.key] ?? '—')}</span>
                                                              <span className="text-fg-5"> → </span>
                                                              <span className={`font-bold ${invalid ? 'line-through text-danger' : 'text-success'}`}>{String(c.value)}</span>
                                                          </td>
                                                          <td className="p-2 text-2xs space-y-0.5">
                                                              {w.why && <div className="text-fg-2">{w.why}</div>}
                                                              {w.evidence && <div className="text-fg-4">📊 {w.evidence}</div>}
                                                              {w.expected_effect && <div className="text-fg-4">🎯 {w.expected_effect}</div>}
                                                              {w.risk && <div className="text-warning/90">⚠ {w.risk}</div>}
                                                              {c.note && <div className={invalid ? 'text-danger' : 'text-warning'}>{invalid ? '✕' : '!'} {c.note}</div>}
                                                          </td>
                                                      </tr>
                                                  );
                                              })}
                                          </tbody>
                                      </table>
                                  </div>
                                  )}

                                  {asArr(analysis && analysis.left_alone).length > 0 && (
                                      <details className="text-2xs bg-slate-900 border border-line-0 rounded p-3">
                                          <summary className="cursor-pointer text-fg-4">Looked at and left alone ({asArr(analysis.left_alone).length})</summary>
                                          <ul className="list-disc pl-5 mt-1 text-fg-3 space-y-0.5">{asArr(analysis.left_alone).map((x, i) => <li key={i}>{typeof x === 'string' ? x : JSON.stringify(x)}</li>)}</ul>
                                      </details>
                                  )}

                                  {keys.length > 0 && (
                                      <p className="text-3xs text-fg-5">
                                          {askAiModal.sent?.cutoffDate
                                              ? <>The AI did not see trades from {askAiModal.sent.cutoffDate} on. <b>Apply &amp; re-test</b> re-runs the backtest with the ticked settings and shows whether they helped on that hidden period.</>
                                              : <>The AI saw every trade, so a re-test can only show an in-sample improvement. Ask again with &ldquo;Hide the most recent 30%&rdquo; for an honest test.</>}
                                      </p>
                                  )}

                                  <div className="flex justify-end gap-2 pt-2 border-t border-line-0">
                                      <button
                                          onClick={() => setAskAiModal(m => ({ ...m, step: 'config' }))}
                                          className="px-4 py-2 rounded text-sm bg-slate-700 hover:bg-slate-600 text-fg-2"
                                      >
                                          ← Ask Again
                                      </button>
                                      <button onClick={onClose} className="px-4 py-2 rounded text-sm bg-slate-700 hover:bg-slate-600 text-fg-2">
                                          Cancel
                                      </button>
                                      {keys.length > 0 && (
                                      <button
                                          onClick={applyAskAiSuggestions}
                                          disabled={selectedCount === 0}
                                          className="px-4 py-2 rounded text-sm bg-slate-700 hover:bg-slate-600 text-fg-2 disabled:opacity-40"
                                          title="Change the settings without re-running"
                                      >
                                          Apply only
                                      </button>
                                      )}
                                      {keys.length > 0 && result && (
                                      <button
                                          onClick={applyAndRetest}
                                          disabled={selectedCount === 0}
                                          className="px-4 py-2 rounded text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40"
                                          title="Change the ticked settings, re-run the backtest and compare before vs after"
                                      >
                                          ✓ Apply &amp; re-test ({selectedCount})
                                      </button>
                                      )}
                                  </div>
                              </div>
                          );
                      })()}
                  </div>
              </div>
          );
      })()}

      {/* ── One trade, on candles, with the levels it was managed against ────
          The table has always shown spot_sl / spot_tp as numbers. A number tells
          you where the stop was; it does not tell you how close price came to it,
          or whether the exit was the stop doing its job or the session ending.
          Same PriceChart component the live /charts page uses, so a backtest stop
          and a live stop are drawn by identical code. */}
      {tradeChart && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Trade ${tradeChart.idx + 1} chart`}
          onClick={() => setTradeChart(null)}
        >
          {/* Presentational: exists only to stop the click bubbling to the
              backdrop — it is not itself an control. */}
          <div className="w-full max-w-5xl rounded-lg border border-line bg-slate-900 shadow-xl" onClick={(e) => e.stopPropagation()} role="presentation">
            <div className="flex items-start justify-between gap-4 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-fg-2">
                  Trade {tradeChart.idx + 1}
                  {tradeChart.data?.trade?.symbol ? ` · ${tradeChart.data.trade.symbol}` : ''}
                  {tradeChart.data?.trade?.type ? ` · ${tradeChart.data.trade.type}` : ''}
                </div>
                <div className="text-2xs text-fg-5">
                  {tradeChart.data
                    ? `${tradeChart.data.meta.count} candles · levels are SPOT (index points), not premium${tradeChart.data.trade.slTpType ? ` · ${tradeChart.data.trade.slTpType}` : ''}`
                    : 'Entry candle through the end of the exit day.'}
                </div>
              </div>
              <button type="button" onClick={() => setTradeChart(null)} className="p-1 rounded text-fg-5 hover:text-fg-2 hover:bg-slate-700/60" aria-label="Close">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4">
              {tradeChart.loading && <div className="h-64 flex items-center justify-center text-fg-5 text-xs">Loading candles…</div>}
              {tradeChart.error && (
                <div className="h-64 flex items-center justify-center text-center text-fg-5 text-xs px-6">
                  No chart for this trade — {tradeChart.error}
                </div>
              )}
              {tradeChart.data && (
                <>
                  <PriceChart
                    candles={tradeChart.data.candles}
                    markers={tradeChart.data.markers}
                    priceLines={tradeChart.data.priceLines}
                    height={420}
                    showVolume={tradeChart.data.meta.hasVolume}
                  />
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-fg-4">
                    <span>entry <b className="text-fg-2">{tradeChart.data.trade.spotEntry ?? '—'}</b></span>
                    <span>exit <b className="text-fg-2">{tradeChart.data.trade.spotExit ?? '—'}</b></span>
                    {tradeChart.data.priceLines.filter(l => l.kind !== 'entry').map(l => (
                      <span key={l.kind} style={{ color: l.color }}>{l.title}</span>
                    ))}
                    <span className={pnlTone((Number(tradeChart.data.trade.pnl) || 0))}>
                      P&L ₹{Math.round(Number(tradeChart.data.trade.pnl) || 0).toLocaleString('en-IN')}
                    </span>
                    <span className="text-fg-5">{tradeChart.data.trade.reason}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
