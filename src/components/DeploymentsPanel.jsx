// DeploymentsPanel — the single place to see + manage every deployed strategy.
//
// Full feature parity with the old "Active Strategy Configuration" panel
// (which this replaces): filter chips + search, active toggle, PAPER/LIVE
// toggle, +CE/+PE manual trade, Test-in-Backtester, 🧪 Sim, AI Risk Filter
// summary strip (incl. Claude/Gemini web-session health badges), quick-stats
// strip with global-override awareness, and the expandable all-params grid —
// PLUS the multi-deployment features: N strategies per symbol each with its
// own resolution, create-from-saved-config, per-deployment edit/delete.
//
// Data flow:
//   GET  /api/deployments                    → list
//   POST /api/deployments                    → create (saved-config prefill)
//   PUT  /api/deployments/:id                → partial update (params, name)
//   POST /api/deployments/:id/toggle         → on/off (per deployment)
//   POST /api/deployments/:id/toggle-mode    → PAPER/LIVE (per deployment)
//   POST /api/deployments/:id/toggle-ai      → AI confirmation on/off (per deployment)
//   POST /api/deployments/:id/toggle-inflight-review → AI in-flight review on/off + SL/TP permissions
//   POST /api/deployments/:id/lots           → position size in lots (per deployment)
//   DELETE /api/deployments/:id              → remove (refuses if open position)
//
// Handlers passed from Dashboard (reuse its modals — no duplicated machinery):
//   onTest(symbol, config)      → navigate to Backtester with params
//   onSim(symbol)               → open the 🧪 signal-simulator modal
//   onManualTrade(type, symbol) → open the +CE/+PE trade modal
//   sessionHealth               → /api/strategies/session-health results
//   globalConfig                → global settings (for max_daily_loss override)

import React, { useEffect, useMemo, useState } from 'react';
import NewTabLink from './NewTabLink.jsx';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, Wallet } from 'lucide-react';
import { ROUTES, strategyDetailHref } from '../config/routes.js';
import axios from 'axios';
import { API_URL } from '../config/api.js';
import { useEscapeKey } from '../hooks/useEscapeKey.js';
import { useConfirm } from './confirmContext.js';
import { toast } from './toastStore.js';
import DeltaInstrumentPicker from './delta/DeltaInstrumentPicker';
import WholeNumberInput from './WholeNumberInput.jsx';
import DeltaParams from './delta/DeltaParams';
import { isDeltaSymbol } from './delta/deltaFormat.js';
import { Segmented } from './viz/primitives';
import { PromoteDialog } from './golive/goLiveShared.jsx';
import { GOLIVE } from './golive/goLiveApi.js';
import DocLink from './DocLink.jsx';
import useCollapse from '../hooks/useCollapse.js';
import VersionHistory from './VersionHistory.jsx';
import { leftOutWords, splitDeployments } from './singleleg/legstop/legStopFormat.js';


// Fallback list — used only if /api/strategies/registry doesn't respond
// (e.g. old backend image). Mirrors the canonical strategyMapper.STRATEGY_MAP.
const KNOWN_STRATEGIES_FALLBACK = [
    { id: 'mta_ema_crossover', label: 'MTA EMA Crossover' },
    { id: 'vwap_momentum', label: 'VWAP Momentum Scalper' },
    { id: 'bb_reversion', label: 'Bollinger Band Reversion' },
    { id: 'inside_bar', label: 'Inside Bar Breakout' },
    { id: 'false_inside_bar', label: 'False Inside Bar (Fakey)' },
    { id: 'hybrid_inside_bar', label: 'Hybrid Inside Bar + Fakey' },
    { id: 'universal', label: 'Universal / Discovery Mode' },
    { id: 'orb_breakout', label: 'Open Range Breakout (ORB)' },
    { id: 'supertrend_adx', label: 'SuperTrend + ADX Filter' },
    { id: 'ai_filtered', label: 'AI Filtered' },
    { id: 'candlestick_pattern', label: 'Candlestick Pattern (Reversal)' },
    { id: 'breakout_range', label: 'Breakout Range Strategy' },
    { id: 'pos_5ema_scalp', label: 'Power of Stocks 5 EMA Scalp' },
    { id: 'vwap_scalp', label: 'VWAP Rejection Scalp' },
    { id: 'momentum_scalp', label: 'Momentum RSI-EMA Scalp' },
    { id: 'trend_line', label: 'Trend Line Support/Resistance' },
    { id: 'rl_agent', label: 'RL Agent' },
    { id: 'apex_confluence', label: 'Apex Confluence (Pullback + Fade)' },
    { id: 'smc_ob', label: 'Smart Money Concepts (BOS/CHoCH + Order Block)' },
    { id: 'liquidity_sweep', label: 'Liquidity Sweep / Stop-Hunt Reversal' },
    { id: 'wyckoff_spring', label: 'Wyckoff Spring / Upthrust Reversal' },
    { id: 'fib_golden_pocket', label: 'Fibonacci Golden Pocket Pullback' },
    { id: 'quantum_qho', label: 'Quantum QHO Mean-Reversion' },
    { id: 'volume_surge', label: 'Volume Surge (Climax Fade)' },
    { id: 'council_ensemble', label: 'Council Ensemble (Multi-Strategy Vote)' },
    { id: 'signal_combiner', label: 'Signal Combiner (Any Members, Any Rule)' },
    { id: 'rsi2_reversion', label: 'RSI-2 Deep Pullback Reversion (Connors)' },
    { id: 'gap_edge', label: 'Opening Gap Edge (Fade / Follow)' },
    { id: 'intraday_momentum', label: 'Intraday Momentum (Session Persistence)' },
    { id: 'momentum_divergence', label: 'RSI Divergence Reversal' },
    { id: 'open_drive_trend', label: 'Open Drive Trend-Day Rider' },
    { id: 'ichimoku_kumo', label: 'Ichimoku Kumo (Kijun Fade)' },
];

const KNOWN_SYMBOLS = [
    'NSE:NIFTY50-INDEX', 'NSE:NIFTYBANK-INDEX', 'NSE:FINNIFTY-INDEX',
    'NSE:MIDCPNIFTY-INDEX', 'BSE:SENSEX-INDEX',
];

const RESOLUTIONS = ['1', '3', '5', '15', '30', '60'];

// AI-related param keys rendered in the summary strip — skipped in the
// all-params grid to avoid duplication. Same list the legacy panel used.
const AI_PARAM_KEYS = [
    'enable_ai_confirmation', 'use_ai_confirmation', 'ai_follow_sl_tp', 'ai_follow_sl', 'ai_follow_tp',
    'ai_confidence_threshold', 'ai_models', 'ai_follow_strategy_exits', 'ai_concurrency',
    'use_claude_web_session', 'claude_web_session_key', 'claude_web_org_id', 'claude_web_model', 'claude_web_batch_size',
    'use_gemini_web_session', 'gemini_web_psid', 'gemini_web_psidts', 'gemini_web_psidcc', 'gemini_web_model', 'gemini_web_batch_size',
    'claude_thinking_enabled', 'claude_thinking_budget',
    'ai_fail_closed', 'ai_use_spot_exits', 'ai_sl_safety_buffer',
    'use_ai_fair_entry', 'enable_mastra_validator',
    // AI in-flight review: master switch + SL/TP permissions are on the card itself.
    'ai_inflight_review_enabled', 'ai_inflight_review_sl_enabled', 'ai_inflight_review_tp_enabled',
];

function _normalizeStrategies(list) {
    if (!Array.isArray(list)) return KNOWN_STRATEGIES_FALLBACK;
    return list.map(s => typeof s === 'string' ? { id: s, label: s } : { id: s.id, label: s.label || s.id });
}

function strategyLabel(strategies, id) {
    const hit = (strategies || []).find(s => s.id === id);
    return hit?.label || id || '—';
}

// Compact human date for the deployed/updated timestamps, e.g. "13 Jun 2026, 23:31".
// Returns null for missing/invalid values so callers can skip rendering.
function fmtDate(v) {
    if (!v) return null;
    const dt = new Date(v);
    if (isNaN(dt.getTime())) return null;
    return dt.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false,
    });
}

function DeploymentsPanel({ onTest, onSim, onManualTrade, sessionHealth, globalConfig }) {
    const confirm = useConfirm();
    const navigate = useNavigate();
    // Open the analytics view (equity curve / calendar / trades / distribution)
    // scoped to this deployment. Carries deploymentId + strategy + label in the
    // query so StrategyDetail can filter to it (with symbol-level fallback).
    const openResults = (d) => {
        navigate(strategyDetailHref({ symbol: d.symbol, deploymentId: d._id, strategyName: d.strategyName, label: d.name }));
    };
    const [deployments, setDeployments] = useState([]);
    const [strategies, setStrategies] = useState(KNOWN_STRATEGIES_FALLBACK);
    const [savedConfigs, setSavedConfigs] = useState([]); // SavedStrategy docs (backtest "Save Config")
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [showCreate, setShowCreate] = useState(false);
    const [createDefaults, setCreateDefaults] = useState(null); // {symbol} prefill
    const [editingId, setEditingId] = useState(null);
    const [historyFor, setHistoryFor] = useState(null);   // the deployment whose versions are shown (VersionHistory)
    const [busyId, setBusyId] = useState(null);           // deploymentId mid-mutation
    const [expanded, setExpanded] = useState({});         // { [deploymentId]: bool } params grid
    const [modeFilter, setModeFilter] = useState('all');  // all | live | paper | inactive
    const [search, setSearch] = useState('');
    // Whole-panel accordion. Persisted so the user's fold choice survives reload.
    // Defaults OPEN — this is the primary management surface.
    // Shared fold state (hooks/useCollapse.js, same storage key) — answers "Collapse all" too.
    const { open: panelOpen, toggle: togglePanel } = useCollapse({ storageKey: 'dash:deploymentsOpen', defaultOpen: true });

    // Fetch the live strategy registry + the user's saved backtest configs
    // once on mount. The saved configs power "Start from Saved Config" in the
    // create modal — the primary flow: tune in Backtest → Save → deploy here.
    useEffect(() => {
        let cancelled = false;
        axios.get(`${API_URL}/strategies/registry`)
            .then(res => {
                if (cancelled) return;
                const list = _normalizeStrategies(res.data?.strategies);
                if (list && list.length) setStrategies(list);
            })
            .catch(() => { /* fallback already loaded */ });
        axios.get(`${API_URL}/config/strategies/saved`)
            .then(res => {
                if (cancelled) return;
                if (Array.isArray(res.data)) setSavedConfigs(res.data);
            })
            .catch(() => { /* no saved configs — modal hides the picker */ });
        return () => { cancelled = true; };
    }, []);

    // Per-deployment realized P&L over trailing windows (7d + 30d) — ONE
    // aggregation for all cards (badges next to each Results button).
    // { [deploymentId]: { d7: {pnl,trades,wins}, d30: {...} } }
    const [pnlSummary, setPnlSummary] = useState({});
    const [linkedCount, setLinkedCount] = useState(0);
    const fetchAll = React.useCallback(async () => {
        setLoading(true); setError(null);
        try {
            const res = await axios.get(`${API_URL}/deployments`);
            // (leg-stop buys take their signals from a multi-leg strategy: they have a panel of their own)
            const { own, linked } = splitDeployments(res.data);
            setDeployments(own);
            setLinkedCount(linked);
        } catch (err) {
            setError(err.response?.data?.error || err.message);
        } finally {
            setLoading(false);
        }
        // Best-effort — a summary failure must not block the panel.
        try {
            const s = await axios.get(`${API_URL}/deployments/pnl-summary`, { params: { windows: '7,30' } });
            setPnlSummary(s.data?.summary || {});
        } catch { /* badges simply show — */ }
    }, []);

    useEffect(() => { fetchAll(); }, [fetchAll]);

    // ── Filtering (parity with legacy chips + search) ──────────────────────
    const counts = useMemo(() => {
        const c = { all: deployments.length, live: 0, paper: 0, inactive: 0 };
        for (const d of deployments) {
            if (d.isActive === false) c.inactive++;
            else if (d.tradeMode === 'LIVE') c.live++;
            else c.paper++;
        }
        return c;
    }, [deployments]);

    const filtered = useMemo(() => {
        let list = deployments;
        if (modeFilter === 'inactive') list = list.filter(d => d.isActive === false);
        else if (modeFilter === 'live') list = list.filter(d => d.isActive !== false && d.tradeMode === 'LIVE');
        else if (modeFilter === 'paper') list = list.filter(d => d.isActive !== false && d.tradeMode !== 'LIVE');
        const q = search.trim().toLowerCase();
        if (q) {
            list = list.filter(d =>
                (d.symbol || '').toLowerCase().includes(q) ||
                (d.strategyName || '').toLowerCase().includes(q) ||
                (d.name || '').toLowerCase().includes(q)
            );
        }
        return list;
    }, [deployments, modeFilter, search]);

    const bySymbol = useMemo(() => {
        const m = {};
        for (const d of filtered) (m[d.symbol] ||= []).push(d);
        return m;
    }, [filtered]);
    const symbols = Object.keys(bySymbol).sort();

    // All-expand convenience
    const allIds = filtered.map(d => d._id);
    const allExpanded = allIds.length > 0 && allIds.every(id => expanded[id]);

    async function _mutate(label, fn) {
        try {
            const res = await fn();
            await fetchAll();
            return res;
        } catch (err) {
            const msg = err.response?.data?.error || err.message;
            toast.error(`${label} failed: ${msg}`);   // said here; nobody is waiting for the error itself
            return null;
        }
    }

    const toggleActive = async (d) => {
        setBusyId(d._id);
        try {
            await _mutate('Toggle', () => axios.post(`${API_URL}/deployments/${d._id}/toggle`, { isActive: !(d.isActive !== false) }));
        } finally { setBusyId(null); }
    };
    // PAPER → LIVE is the go-live gate's (broker drill, evidence, risk, canary): the
    // switch opens its dialog. LIVE → PAPER is a plain demotion, also recorded there.
    const [promote, setPromote] = useState(null);
    const toggleMode = async (d) => {
        if (d.tradeMode !== 'LIVE') { setPromote({ kind: 'single', id: d._id, name: d.name }); return; }
        if (!await confirm(`Switch "${d.name}" to PAPER? New entries become simulated; an open live position stays live and exits at the broker.`)) return;
        setBusyId(d._id);
        try {
            await _mutate('Mode', () => axios.post(`${GOLIVE}/deployments/single/${d._id}/demote`, { reason: 'manual (Deployments panel)' }));
        } finally { setBusyId(null); }
    };
    // AI confirmation on/off for THIS deployment. The engine gate is an OR over
    // enable_ai_confirmation || use_ai_confirmation, so the backend writes both —
    // see POST /api/deployments/:id/toggle-ai.
    const toggleAi = async (d) => {
        const p = d.params || {};
        const currentlyOn = !!(p.enable_ai_confirmation || p.use_ai_confirmation);
        const next = !currentlyOn;
        const confirmMsg = next
            ? `Enable AI confirmation for "${d.name}"?\n\nEvery signal will be sent to the AI for a CONFIRM/REJECT verdict before entry, and its SL/TP may be applied (subject to the reward:risk floor).`
            : `Disable AI confirmation for "${d.name}"?\n\nSignals will go straight to execution with NO AI gate, using the strategy's own SL/TP.`;
        if (!await confirm(confirmMsg)) return;
        setBusyId(d._id);
        try {
            await _mutate('AI toggle', () => axios.post(`${API_URL}/deployments/${d._id}/toggle-ai`, { enabled: next }));
        } finally { setBusyId(null); }
    };
    // AI in-flight review for THIS deployment: the master switch, and separately
    // whether a review may move the stop (sl) or the target (tp). Independent of
    // AI confirmation — a deployment can enter without an AI gate and still have
    // its open positions reviewed. See POST /api/deployments/:id/toggle-inflight-review.
    const toggleInflight = async (d, patch) => {
        const p = d.params || {};
        const slOn = p.ai_inflight_review_sl_enabled !== false && p.ai_inflight_review_sl_enabled !== 'false';
        const tpOn = p.ai_inflight_review_tp_enabled !== false && p.ai_inflight_review_tp_enabled !== 'false';
        let msg = null;
        if ('enabled' in patch) {
            msg = patch.enabled
                ? `Enable AI in-flight review for "${d.name}"?\n\nOpen positions will be re-assessed by the AI every ${p.ai_inflight_review_interval_min || 15} min. `
                  + `It may close early, scale out, or extend the hold` + (slOn || tpOn ? `, and move the ${[slOn && 'stop-loss', tpOn && 'target'].filter(Boolean).join(' and ')}` : '') + '.'
                : `Disable AI in-flight review for "${d.name}"?\n\nOpen positions will run on their own SL/TP and exit rules, with no AI re-assessment.`;
        } else if (d.tradeMode === 'LIVE') {
            // Letting an AI move a REAL broker stop or target deserves a second look.
            const side = 'sl' in patch ? 'stop-loss' : 'target';
            const next = 'sl' in patch ? patch.sl : patch.tp;
            msg = { title: `${next ? 'Allow' : 'Stop'} AI ${side} changes`, danger: next,
                    body: `"${d.name}" is trading LIVE.\n\n${next ? `The AI review may move this deployment's REAL ${side}.` : `The AI review will no longer move the ${side}; suggestions will be ignored.`}`,
                    confirmLabel: next ? `Allow ${side} changes` : 'Confirm' };
        }
        if (msg && !await confirm(msg)) return;
        setBusyId(d._id);
        try {
            await _mutate('AI review', () => axios.post(`${API_URL}/deployments/${d._id}/toggle-inflight-review`, patch));
        } finally { setBusyId(null); }
    };
    // Position SIZE for THIS deployment. `lots` is the multiplier the engine
    // applies at entry (quantity = lots × lotSize), so it scales risk and reward
    // together — hence the explicit confirmation on a LIVE deployment, which is
    // committing real margin. Not retroactive: open positions keep their size.
    const setLots = async (d, lots) => {
        const current = parseInt((d.params || {}).lots, 10) || 1;
        if (!Number.isInteger(lots) || lots < 1 || lots === current) return;
        const lotSize = parseInt((d.params || {}).lot_size, 10) || null;
        const unitsNote = lotSize ? ` (${lots} × ${lotSize} = ${lots * lotSize} units)` : '';
        const msg = d.tradeMode === 'LIVE'
            ? {
                title: 'Change LIVE position size',
                body: `"${d.name}" is trading LIVE.\n\nSize ${current} → ${lots} lot(s)${unitsNote}.\n\n` +
                      `Every future entry risks and can win ${(lots / current).toFixed(2)}× what it does now. ` +
                      `Positions already open are unaffected.`,
                danger: true,
                confirmLabel: `Set ${lots} lot(s)`,
              }
            : `Set "${d.name}" to ${lots} lot(s)${unitsNote}?`;
        if (!await confirm(msg)) return;
        setBusyId(d._id);
        try {
            await _mutate('Lots', () => axios.post(`${API_URL}/deployments/${d._id}/lots`, { lots }));
        } finally { setBusyId(null); }
    };
    const remove = async (d) => {
        if (!await confirm({ title: 'Delete deployment', body: `Delete deployment "${d.name}"?\nEngine refuses if a position is still open on it.`, danger: true, confirmLabel: 'Delete deployment' })) return;
        setBusyId(d._id);
        try {
            await _mutate('Delete', () => axios.delete(`${API_URL}/deployments/${d._id}`));
        } finally { setBusyId(null); }
    };

    return (
        <div className="bg-surface rounded-xl border border-line p-6">
            {/* ── Header (click the title to fold the whole panel) ─────────── */}
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                <button
                    type="button"
                    onClick={togglePanel}
                    aria-expanded={panelOpen}
                    title={panelOpen ? 'Collapse panel' : 'Expand panel'}
                    className="text-xl font-bold flex items-center gap-2 text-left hover:text-primary-ink transition-colors"
                >
                    {panelOpen
                        ? <ChevronDown className="w-4 h-4 text-fg-4" />
                        : <ChevronRight className="w-4 h-4 text-fg-4" />}
                    🧩 Multi-Strategy Deployments
                    <span className="text-xs font-normal text-fg-5">
                        ({counts.all}) · {Object.keys(bySymbol).length || 0} symbol{Object.keys(bySymbol).length === 1 ? '' : 's'}
                    </span>
                </button>
                <div className="flex items-center gap-2">
                    <DocLink to="dashboard#deployments" label="Guide" />
                    {/* The combined view: every deployment's results on one page,
                        so nobody has to open the cards one by one to compare. */}
                    <Link to={ROUTES.livePortfolio}
                        className="text-2xs px-2 py-1 rounded border border-line-2 bg-card-2 text-fg-3 hover:text-fg inline-flex items-center gap-1"
                        title="Every deployment's results — combined, and one card per strategy">
                        <Wallet className="w-3 h-3" aria-hidden="true" /> Portfolio results
                    </Link>
                    {panelOpen && counts.all > 0 && (
                        <button
                            onClick={() => {
                                const next = {};
                                if (!allExpanded) for (const id of allIds) next[id] = true;
                                setExpanded(next);
                            }}
                            className="text-2xs px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-fg-2"
                        >
                            {allExpanded ? 'Collapse all' : 'Expand all'}
                        </button>
                    )}
                    <button
                        onClick={fetchAll}
                        disabled={loading}
                        className="text-2xs px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-fg-3 disabled:opacity-50"
                    >
                        {loading ? '…' : 'Refresh'}
                    </button>
                    <button
                        onClick={() => { setCreateDefaults(null); setShowCreate(true); }}
                        className="text-2xs px-3 py-1 rounded bg-primary text-on-primary font-semibold hover:opacity-90"
                    >
                        + Add Deployment
                    </button>
                </div>
            </div>

            {panelOpen && (<>
            {/* ── Filter chips + search (parity with legacy) ───────────────── */}
            {/* Tint fills below are `bg-{hue}-800/40`, not `-700/40`: 700 is the solid
                role and holds a saturated mid-tone in both modes, but the 100-300 ink
                band inverts to dark on light themes, so dark-on-mid collapsed to
                4.45:1. 800 is the tint role and inverts with its ink. (The neutral
                `bg-` chip below rides the separate fill ramp and is correct as-is.) */}
            {counts.all > 0 && (
                <div className="flex items-center gap-2 flex-wrap mb-4">
                    {[
                        { key: 'all',      label: 'All',      cls: 'bg-slate-700 text-fg-2' },
                        { key: 'live',     label: 'Live',     cls: 'bg-red-800/40 text-danger border-red-700' },
                        { key: 'paper',    label: 'Paper',    cls: 'bg-blue-800/40 text-blue-200 border-blue-700' },
                        { key: 'inactive', label: 'Inactive', cls: 'bg-slate-700/40 text-fg-4 border-line-2' },
                    ].map(chip => {
                        const active = modeFilter === chip.key;
                        return (
                            <button
                                key={chip.key}
                                onClick={() => setModeFilter(chip.key)}
                                className={`text-2xs px-2 py-1 rounded border ${
                                    active ? chip.cls : 'bg-slate-800 text-fg-5 border-line hover:text-fg-3'
                                }`}
                            >
                                {chip.label} <span className="opacity-70">·{counts[chip.key]}</span>
                            </button>
                        );
                    })}
                    <input
                        type="text"
                        placeholder="Search symbol, strategy or name…"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="flex-1 min-w-[200px] bg-slate-800 border border-line rounded px-2 py-1 text-2xs text-fg-2"
                    />
                </div>
            )}

            {error && (
                <div className="mb-3 px-3 py-2 rounded bg-rose-950/40 border border-rose-700 text-danger text-xs">
                    {error}
                </div>
            )}

            {linkedCount > 0 && <p className="mb-3 text-2xs text-fg-5">{leftOutWords(linkedCount, 'listed apart, under “Leg-stop buys” below')}.</p>}
            {counts.all === 0 && !loading && (
                <div className="text-center py-8 text-fg-5 text-sm bg-slate-900/40 rounded border border-dashed border-line">
                    No deployments yet. Click <b>+ Add Deployment</b> to wire up a strategy on a symbol.
                </div>
            )}
            {counts.all > 0 && filtered.length === 0 && (
                <div className="text-fg-5 text-sm italic p-4 text-center border border-dashed border-line rounded-lg">
                    No deployments match the current filter.
                    <button
                        onClick={() => { setSearch(''); setModeFilter('all'); }}
                        className="ml-2 text-blue-400 hover:underline"
                    >Reset filters</button>
                </div>
            )}

            {/* ── Symbol groups, each with N deployment cards ──────────────── */}
            <div className="space-y-4">
                {symbols.map(sym => {
                    const list = bySymbol[sym];
                    return (
                        <div key={sym} className="rounded-lg border border-line-0 bg-slate-900/30 p-3">
                            <div className="flex items-center justify-between mb-2 gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="font-mono text-sm text-fg truncate" title={sym}>{sym}</span>
                                    <span className="text-3xs px-1.5 py-0.5 rounded bg-slate-800 text-fg-4">
                                        {list.length} deployment{list.length === 1 ? '' : 's'}
                                    </span>
                                </div>
                                <button
                                    onClick={() => { setCreateDefaults({ symbol: sym }); setShowCreate(true); }}
                                    className="text-3xs px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-fg-3"
                                    title={`Add another strategy on ${sym}`}
                                >
                                    + Add to {sym.split(':').pop().replace('-INDEX', '')}
                                </button>
                            </div>

                            <div className="space-y-2">
                                {list.map(d => (
                                    <DeploymentCard
                                        key={d._id}
                                        d={d}
                                        strategies={strategies}
                                        sessionHealth={sessionHealth}
                                        globalConfig={globalConfig}
                                        isBusy={busyId === d._id}
                                        isExpanded={!!expanded[d._id]}
                                        isEditing={editingId === d._id}
                                        onToggleActive={() => toggleActive(d)}
                                        onToggleMode={() => toggleMode(d)}
                                        onToggleAi={() => toggleAi(d)}
                                        onToggleInflight={(patch) => toggleInflight(d, patch)}
                                        onSetLots={(n) => setLots(d, n)}
                                        onDelete={() => remove(d)}
                                        onToggleExpand={() => setExpanded(s => ({ ...s, [d._id]: !s[d._id] }))}
                                        onToggleEdit={() => setEditingId(editingId === d._id ? null : d._id)}
                                        onEdited={() => { setEditingId(null); fetchAll(); }}
                                        onHistory={() => setHistoryFor(d)}
                                        onTest={onTest}
                                        onSim={onSim}
                                        onManualTrade={onManualTrade}
                                        onResults={() => openResults(d)}
                                        resultsHref={strategyDetailHref({ symbol: d.symbol, deploymentId: d._id, strategyName: d.strategyName, label: d.name })}
                                        pnlWindows={pnlSummary[String(d._id)] || null}
                                    />
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>
            </>)}

            {historyFor && (
                <VersionHistory kind="single-deployment" id={historyFor._id} name={historyFor.name} live={historyFor.tradeMode === 'LIVE'} open
                    onClose={() => setHistoryFor(null)} onRestored={fetchAll} />
            )}
            {showCreate && (
                <CreateDeployment
                    defaults={createDefaults}
                    strategies={strategies}
                    savedConfigs={savedConfigs}
                    onSavedChanged={() => axios.get(`${API_URL}/config/strategies/saved`).then((res) => { if (Array.isArray(res.data)) setSavedConfigs(res.data); }).catch(() => {})}
                    onClose={() => setShowCreate(false)}
                    onCreated={() => { setShowCreate(false); fetchAll(); }}
                />
            )}

            <PromoteDialog open={!!promote} kind="single" id={promote?.id} name={promote?.name}
                onClose={() => setPromote(null)}
                onDone={(res) => { toast.success(`"${promote?.name}" is LIVE — canary: first ${res.canary.trades} trades at ${res.canary.lots} lot(s)`); setPromote(null); fetchAll(); }} />
        </div>
    );
}

// ── One deployment card — full parity with the legacy strategy card ────────
// Compact realized-P&L badge for one trailing window ("7d" / "30d").
// stats = { pnl, trades, wins } or null (no closed tagged trades in window).
function PnlBadge({ label, stats }) {
    const has = stats && stats.trades > 0;
    const cls = !has ? 'text-fg-5 border-line bg-slate-800/40'
        : stats.pnl > 0 ? 'text-success border-emerald-700/50 bg-emerald-900/20'
        : stats.pnl < 0 ? 'text-danger border-red-700/50 bg-red-900/20'
        : 'text-fg-3 border-line-2 bg-slate-800/40';
    const title = has
        ? `Last ${label} (this deployment): ${stats.trades} closed trade${stats.trades === 1 ? '' : 's'}, ${stats.wins} win${stats.wins === 1 ? '' : 's'}`
        : `No closed trades tagged to this deployment in the last ${label}`;
    return (
        <span className={`px-2 py-1 rounded text-xs font-semibold border ${cls}`} title={title}>
            {label} {!has ? '—'
                : `${stats.pnl > 0 ? '+' : stats.pnl < 0 ? '−' : ''}₹${Math.abs(stats.pnl).toLocaleString('en-IN', { maximumFractionDigits: 0 })} · ${stats.trades}t`}
        </span>
    );
}

/**
 * Per-strategy position size. `lots` multiplies every entry this deployment
 * makes (quantity = lots × lotSize in the live engine), so it is the one knob
 * that scales P&L — and risk — linearly.
 *
 * Deliberately a STEPPER with an explicit ✓, not a live-saving input: a stray
 * keystroke must not resize a LIVE strategy. The pending value shows the unit
 * count it resolves to, because "3 lots" means nothing without the lot size and
 * ₹-risk intuition lives in units.
 */
function LotsControl({ lots, lotSize, isLive, disabled, onSetLots }) {
    const [pending, setPending] = useState(null);
    if (pending != null && pending === lots) setPending(null);   // saved: a later change from elsewhere is not an edit of ours
    const shown = pending == null ? lots : pending;
    const dirty = pending != null && pending !== lots;
    const bump = (delta) => setPending(Math.max(1, Math.min(500, shown + delta)));

    return (
        <div className="flex items-center gap-1">
            <span className="text-fg-5 uppercase text-4xs tracking-wider">Lots</span>
            <div className={`flex items-center rounded border ${dirty ? 'border-amber-500/60 bg-amber-500/10' : 'border-line-2/50 bg-slate-800/60'}`}>
                <button
                    type="button"
                    onClick={() => bump(-1)}
                    disabled={disabled || shown <= 1}
                    className="hit-target px-1.5 leading-none text-fg-4 hover:text-fg disabled:opacity-30"
                    title="Fewer lots"
                >
                    −
                </button>
                <input
                    type="number"
                    min={1}
                    max={500}
                    value={shown}
                    disabled={disabled}
                    onChange={(e) => {
                        const n = parseInt(e.target.value, 10);
                        setPending(Number.isFinite(n) ? Math.max(1, Math.min(500, n)) : 1);
                    }}
                    className="w-10 bg-transparent text-center font-mono text-fg-2 font-bold outline-none disabled:opacity-50
                               [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button
                    type="button"
                    onClick={() => bump(1)}
                    disabled={disabled || shown >= 500}
                    className="hit-target px-1.5 leading-none text-fg-4 hover:text-fg disabled:opacity-30"
                    title="More lots"
                >
                    +
                </button>
            </div>
            {lotSize && (
                <span className="text-4xs text-fg-5 font-mono" title={`${shown} lot(s) × ${lotSize} = ${shown * lotSize} units per entry`}>
                    ={shown * lotSize}u
                </span>
            )}
            {dirty && (
                <>
                    <button
                        type="button"
                        onClick={() => onSetLots(pending)}
                        disabled={disabled}
                        className={`px-1.5 py-0.5 rounded text-4xs font-bold ${
                            isLive ? 'bg-red-600/80 hover:bg-red-600 text-white' : 'bg-primary hover:opacity-90 text-on-primary'
                        } disabled:opacity-50`}
                        title={isLive
                            ? `Apply ${pending} lot(s) to this LIVE deployment — future entries only`
                            : `Apply ${pending} lot(s)`}
                    >
                        ✓ {isLive ? 'LIVE' : 'Save'}
                    </button>
                    <button
                        type="button"
                        onClick={() => setPending(null)}
                        className="px-1 py-0.5 rounded text-4xs bg-slate-700 hover:bg-slate-600 text-fg-3"
                        title="Discard"
                    >
                        ×
                    </button>
                </>
            )}
        </div>
    );
}

function DeploymentCard({
    d, strategies, sessionHealth, globalConfig,
    isBusy, isExpanded, isEditing,
    onToggleActive, onToggleMode, onToggleAi, onToggleInflight, onSetLots, onDelete, onToggleExpand, onToggleEdit, onEdited,
    onTest, onSim, onManualTrade, onResults, resultsHref = null, pnlWindows, onHistory = null,
}) {
    const params = d.params || {};
    const isActive = d.isActive !== false;
    const isLive = d.tradeMode === 'LIVE';
    const resolution = String(params.resolution || '?');
    const aiEnabled = !!(params.enable_ai_confirmation || params.use_ai_confirmation);
    // Parsed strictly — a stored "false" string must read as OFF on the card.
    const reviewOn = params.ai_inflight_review_enabled === true || params.ai_inflight_review_enabled === 'true';
    const reviewSl = params.ai_inflight_review_sl_enabled !== false && params.ai_inflight_review_sl_enabled !== 'false';
    const reviewTp = params.ai_inflight_review_tp_enabled !== false && params.ai_inflight_review_tp_enabled !== 'false';
    const reviewEvery = params.ai_inflight_review_interval_min || 15;

    return (
        <div className={`rounded-lg border overflow-hidden ${
            isActive
                ? (isLive ? 'border-red-700/50 bg-red-950/10' : 'border-emerald-700/40 bg-emerald-950/10')
                : 'border-line-0 bg-slate-900/40 opacity-80'
        }`}>
            {/* ── Row 1: toggles + identity + action buttons ──────────────── */}
            <div className="px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    {/* Active toggle (switch — same style as legacy) */}
                    <label className="relative inline-flex items-center cursor-pointer" title={isActive ? 'Deployment ON — click to disable' : 'Deployment OFF — click to enable'}>
                        <input
                            type="checkbox"
                            className="sr-only peer"
                            checked={isActive}
                            disabled={isBusy}
                            onChange={onToggleActive}
                            aria-label="Deployment active"
                        />
                        <div className="w-9 h-5 bg-slate-600 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-green-500"></div>
                    </label>

                    {/* PAPER/LIVE toggle (switch — same style as legacy) */}
                    <div className="flex items-center bg-slate-800/80 px-2 py-1 rounded border border-line-2/50">
                        <span className={`text-xs mr-2 font-bold ${isLive ? 'text-fg-4' : 'text-blue-400'}`}>PAPER</span>
                        <label className="relative inline-flex items-center cursor-pointer" title="Toggle Trade Mode (PAPER/LIVE) for THIS deployment only">
                            <input
                                type="checkbox"
                                className="sr-only peer"
                                checked={isLive}
                                disabled={isBusy}
                                onChange={onToggleMode}
                                aria-label="Live trading (off = paper)"
                            />
                            <div className="w-9 h-5 bg-blue-500/50 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-red-500/80"></div>
                        </label>
                        <span className={`text-xs ml-2 font-bold ${isLive ? 'text-danger' : 'text-fg-4'}`}>LIVE</span>
                    </div>

                    {/* AI confirmation toggle (switch — same affordance as PAPER/LIVE).
                        OFF means signals go straight to execution on the strategy's
                        own SL/TP, with no CONFIRM/REJECT gate and no AI bracket. */}
                    <div className="flex items-center bg-slate-800/80 px-2 py-1 rounded border border-line-2/50">
                        <span className="text-xs mr-2" aria-hidden="true">🤖</span>
                        <label
                            className="relative inline-flex items-center cursor-pointer"
                            title={aiEnabled
                                ? 'AI confirmation ON — every signal is gated by a CONFIRM/REJECT verdict. Click to disable for THIS deployment only.'
                                : 'AI confirmation OFF — signals execute directly on the strategy SL/TP. Click to enable for THIS deployment only.'}
                        >
                            <input
                                type="checkbox"
                                className="sr-only peer"
                                checked={aiEnabled}
                                disabled={isBusy}
                                onChange={onToggleAi}
                                aria-label="AI confirmation"
                            />
                            <div className="w-9 h-5 bg-slate-600 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-violet-500"></div>
                        </label>
                        <span className={`text-xs ml-2 font-bold ${aiEnabled ? 'text-violet-300' : 'text-fg-5'}`}>AI</span>
                    </div>

                    {/* AI in-flight review (switch, same affordance as AI confirmation).
                        Independent of it: a deployment can enter with no AI gate and
                        still have open positions re-assessed. The SL / TP chips only
                        exist while the review is on — they say whether a review may
                        move the stop and/or the target; the engine refuses a
                        disabled side even if the model proposes it. */}
                    <div className="flex items-center gap-1.5 bg-slate-800/80 px-2 py-1 rounded border border-line-2/50">
                        <span className="text-xs" aria-hidden="true">🔄</span>
                        <label
                            className="relative inline-flex items-center cursor-pointer"
                            title={reviewOn
                                ? `AI in-flight review ON — open positions re-assessed every ${reviewEvery} min. Click to disable for THIS deployment only.`
                                : 'AI in-flight review OFF — open positions run on their own SL/TP and exit rules. Click to enable for THIS deployment only.'}
                        >
                            <input
                                type="checkbox"
                                className="sr-only peer"
                                checked={reviewOn}
                                disabled={isBusy}
                                onChange={() => onToggleInflight && onToggleInflight({ enabled: !reviewOn })}
                                aria-label="AI in-flight review"
                            />
                            <div className="w-9 h-5 bg-slate-600 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sky-500"></div>
                        </label>
                        <span className={`text-xs font-bold ${reviewOn ? 'text-sky-300' : 'text-fg-5'}`}>Review</span>
                        {reviewOn && (
                            <>
                                {[['sl', 'SL', reviewSl, 'stop-loss'], ['tp', 'TP', reviewTp, 'target']].map(([key, label, on, what]) => (
                                    <button
                                        key={key}
                                        type="button"
                                        aria-pressed={on}
                                        disabled={isBusy}
                                        onClick={() => onToggleInflight && onToggleInflight({ [key]: !on })}
                                        title={on
                                            ? `The AI review MAY move the ${what}. Click to stop it — its ${what} suggestions will be ignored.`
                                            : `The AI review may NOT move the ${what}; suggestions are ignored. Click to allow.`}
                                        className={`text-3xs font-bold px-1.5 py-0.5 rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                                            on ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                                               : 'bg-transparent border-line-2/60 text-fg-5 line-through'}`}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </>
                        )}
                    </div>

                    {/* Identity — name is clickable → opens analytics for this deployment */}
                    <button
                        onClick={onResults}
                        className="text-sm text-fg font-semibold truncate hover:text-primary-ink hover:underline text-left"
                        title={`View results & charts for "${d.name}"`}
                    >
                        {d.name}
                    </button>
                    <NewTabLink href={resultsHref} label={d.name} />
                    {/* A faint raised chip. `white/5` + `white/10` is a dark-mode-only idiom:
                        on a light theme a 5% white wash over a white card is a literal no-op
                        (1.00:1). fg/5 is the same thing expressed as INK-over-surface, so it
                        is byte-identical in every dark theme and becomes a faint grey chip on
                        the light ones. */}
                    <span className="text-xs px-2 py-1 rounded bg-fg/5 border border-fg/10 text-fg-4" title={d.strategyName}>
                        {strategyLabel(strategies, d.strategyName)}
                    </span>
                    <span className="text-3xs px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono">{resolution}m</span>
                    {/* The 🤖 toggle above already shows whether AI is on; this badge
                        now carries only the extra detail it can't — that the AI's
                        SL/TP is being adopted (subject to the reward:risk floor). */}
                    {aiEnabled && params.ai_follow_sl_tp && (
                        <span
                            className="text-xs px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-500/40 text-violet-300"
                            title={`AI SL/TP is adopted when it clears the reward:risk floor (ai_min_rr = ${params.ai_min_rr ?? 1.5}); otherwise the strategy's own levels are used.`}
                        >
                            SL/TP
                        </span>
                    )}
                    {/* A copy action is an action: as a <span> it was mouse-only
                        and announced as plain text, so a keyboard user could not
                        copy the id at all. */}
                    <button
                        type="button"
                        aria-label={`Copy deployment ID ${d._id}`}
                        className="text-3xs font-mono text-fg-5 hover:text-fg-3"
                        title={`Deployment ID: ${d._id}\nClick to copy`}
                        style={{ cursor: 'copy' }}
                        onClick={() => { try { navigator.clipboard.writeText(d._id); } catch (err) { console.warn('Clipboard write failed (needs a secure context / permission):', err); } }}
                    >
                        {String(d._id).slice(-6).toUpperCase()}
                    </button>
                </div>

                {/* Action buttons — identical affordances to the legacy card */}
                <div className="flex gap-2 items-center flex-wrap">
                    {/* Trailing realized P&L for THIS deployment (tagged trades
                        only) — 7-day and 30-day windows. */}
                    <PnlBadge label="7d" stats={pnlWindows?.d7 || null} />
                    <PnlBadge label="30d" stats={pnlWindows?.d30 || null} />
                    {onResults && (
                        <button
                            onClick={onResults}
                            className="px-3 py-1 bg-primary/15 hover:bg-primary/25 text-primary-ink border border-primary/40 rounded text-xs font-semibold transition-colors"
                            title="Equity curve, calendar, trades table & P&L distribution for this deployment"
                        >
                            📊 Results
                        </button>
                    )}
                    {onResults && <NewTabLink href={resultsHref} label={d.name} />}
                    {onManualTrade && (
                        <>
                            <button
                                onClick={() => onManualTrade('CE', d.symbol)}
                                className="px-2 py-1 bg-green-500/20 hover:bg-green-500/30 text-success border border-green-500/40 rounded text-xs font-bold transition-colors"
                                title={`Simulate BUY CE Signal for ${d.symbol}`}
                            >
                                + CE
                            </button>
                            <button
                                onClick={() => onManualTrade('PE', d.symbol)}
                                className="px-2 py-1 bg-red-500/20 hover:bg-red-500/30 text-danger border border-red-500/40 rounded text-xs font-bold transition-colors"
                                title={`Simulate BUY PE Signal for ${d.symbol}`}
                            >
                                + PE
                            </button>
                        </>
                    )}
                    {onTest && (
                        <button
                            onClick={() => onTest(d.symbol, { strategyName: d.strategyName, ...params })}
                            className="px-3 py-1 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 rounded text-xs transition-colors"
                            title="Test this config in the Backtester"
                        >
                            Test
                        </button>
                    )}
                    {onSim && (
                        <button
                            onClick={() => onSim(d.symbol)}
                            className="px-3 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-warning border border-amber-500/30 rounded text-xs transition-colors"
                            title="Simulate a signal through the live engine (AI + SL/TP), no order placed"
                        >
                            🧪 Sim
                        </button>
                    )}
                    <button
                        onClick={onToggleEdit}
                        disabled={isBusy}
                        className="text-xs px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-fg-4 disabled:opacity-50"
                        title="Edit name / params (JSON)"
                    >
                        {isEditing ? '× Close' : 'Edit'}
                    </button>
                    {onHistory && (
                        <button
                            onClick={onHistory}
                            className="text-xs px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-fg-4"
                            title="Every change to its settings, and going back to an earlier version"
                            aria-label={`History of ${d.name}`}
                        >
                            History
                        </button>
                    )}
                    <button
                        onClick={onDelete}
                        disabled={isBusy}
                        className="text-xs px-2 py-1 rounded bg-rose-900/40 hover:bg-rose-800 text-danger disabled:opacity-50"
                        title="Delete this deployment"
                    >
                        ⌫
                    </button>
                </div>
            </div>

            {/* ── AI Settings Summary strip (ported 1:1 from legacy) ───────── */}
            {aiEnabled && (
                <div className="px-4 py-2 border-t border-violet-500/20 bg-violet-500/5 flex flex-wrap gap-2 text-2xs">
                    <span className="text-violet-400 font-semibold">✨ AI Risk Filter:</span>
                    <span className={`px-1.5 py-0.5 rounded ${params.ai_follow_sl_tp ? 'bg-green-500/20 text-success' : 'bg-slate-700 text-fg-4'}`}>
                        {params.ai_follow_sl_tp ? '✓ AI SL/TP' : 'Strategy SL/TP'}
                    </span>
                    {params.ai_follow_strategy_exits && (
                        <span className="px-1.5 py-0.5 rounded bg-green-500/20 text-success">✓ Strategy Exits</span>
                    )}
                    <span className="px-1.5 py-0.5 rounded bg-slate-700 text-fg-3">
                        Thresh: {Math.round((params.ai_confidence_threshold || 0.6) * 100)}%
                    </span>
                    {params.ai_models && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-700 text-fg-4">
                            {Array.isArray(params.ai_models) ? params.ai_models.join(', ') : params.ai_models}
                        </span>
                    )}
                    {params.use_claude_web_session && (() => {
                        const h = sessionHealth?.results?.[d.symbol]?.claude_web;
                        const isOk = h?.valid === true;
                        const isBad = h && h.valid === false;
                        return (
                            <span
                                className={`px-1.5 py-0.5 rounded ${isBad ? 'bg-red-800/60 text-danger ring-1 ring-red-400 animate-pulse' : 'bg-amber-800/40 text-warning'}`}
                                title={
                                    `Model: ${params.claude_web_model || 'claude-web/claude-sonnet-4-6'}` +
                                    `\nBatch size: ${parseInt(params.claude_web_batch_size, 10) || 1}×` +
                                    `\nCookies: global Settings → AI Web Cookies` +
                                    (h ? `\n\nSession status: ${isOk ? '✓ VALID' : `✗ ${h.reason || 'invalid'}`}` : '') +
                                    (isBad && h.error ? `\nDetail: ${h.error}` : '') +
                                    (isBad ? '\n\n→ Open Settings → AI Web Cookies, paste fresh sessionKey, Save' : '')
                                }
                            >
                                🍪 Claude.ai Web (
                                {String(params.claude_web_model || 'sonnet').replace('claude-web/claude-', '')}
                                , batch {parseInt(params.claude_web_batch_size, 10) || 1}×
                                {isBad && ` · ⚠️ ${h.reason === 'missing_cookies' ? 'no cookie' : 'EXPIRED — refresh in Settings'}`}
                                {isOk && ' · ✓ valid'}
                                )
                            </span>
                        );
                    })()}
                    {params.use_gemini_web_session && (() => {
                        const h = sessionHealth?.results?.[d.symbol]?.gemini_web;
                        const isOk = h?.valid === true;
                        const isBad = h && h.valid === false;
                        return (
                            <span
                                className={`px-1.5 py-0.5 rounded ${isBad ? 'bg-red-800/60 text-danger ring-1 ring-red-400 animate-pulse' : 'bg-cyan-800/40 text-cyan-200'}`}
                                title={
                                    `Model: ${params.gemini_web_model || 'gemini-web/gemini-2.5-pro'}` +
                                    `\nBatch size: ${parseInt(params.gemini_web_batch_size, 10) || 1}×` +
                                    `\nCookies: global Settings → AI Web Cookies` +
                                    (h ? `\n\nSession status: ${isOk ? '✓ VALID' : `✗ ${h.reason || 'invalid'}`}` : '') +
                                    (isBad && h.error ? `\nDetail: ${h.error}` : '') +
                                    (isBad ? '\n\n→ Open Settings → AI Web Cookies, paste fresh PSID/PSIDTS, Save' : '') +
                                    (h?.rotated_psidts ? '\n\n(server rotated __Secure-1PSIDTS — fresh value cached in-memory)' : '')
                                }
                            >
                                🍪 Gemini Web (
                                {String(params.gemini_web_model || 'pro').replace('gemini-web/gemini-', '')}
                                , batch {parseInt(params.gemini_web_batch_size, 10) || 1}×
                                {isBad && ` · ⚠️ ${h.reason === 'missing_cookies' ? 'no cookies' : 'EXPIRED — refresh in Settings'}`}
                                {isOk && ' · ✓ valid'}
                                )
                            </span>
                        );
                    })()}
                    {params.claude_thinking_enabled && (
                        <span
                            className="px-1.5 py-0.5 rounded bg-orange-800/40 text-warning"
                            title={
                                `Thinking budget: ${(parseInt(params.claude_thinking_budget, 10) || 32000).toLocaleString()} tokens` +
                                `\nApplies to: Anthropic API + Claude.ai web (paprika_mode)` +
                                `\nNote: temperature forced to 1.0 when thinking is on`
                            }
                        >
                            🧠 Thinking ({(parseInt(params.claude_thinking_budget, 10) || 32000).toLocaleString()})
                        </span>
                    )}
                    {params.ai_fail_closed && (
                        <span
                            className="px-1.5 py-0.5 rounded bg-red-800/40 text-danger"
                            title="On AI timeout/error: REJECT the trade instead of falling back to threshold gate"
                        >
                            🛑 Fail-closed
                        </span>
                    )}
                    {params.ai_use_spot_exits && (
                        <span
                            className="px-1.5 py-0.5 rounded bg-cyan-800/40 text-cyan-200"
                            title={
                                `Live engine actively monitors the index and fires market exits when ` +
                                `spot crosses AI's suggested SL/TP exactly.\n\n` +
                                `Broker SL stays as the safety net at ${params.ai_sl_safety_buffer || 1.5}× ` +
                                `the AI SL distance — fires automatically if the engine disconnects.`
                            }
                        >
                            🎯 Spot Exits ({params.ai_sl_safety_buffer || 1.5}× safety)
                        </span>
                    )}
                    {params.ai_follow_strategy_exits === false && (
                        <span
                            className="px-1.5 py-0.5 rounded bg-amber-800/50 text-warning ring-1 ring-amber-500/40"
                            title={
                                `ai_follow_strategy_exits = FALSE → live rides positions to the AI SL/TP instead ` +
                                `of following the strategy's exits (the same switch the backtest AI column uses).\n\n` +
                                `SKIPPED: Max Hold candles, strategy-signal reversal, soft trade_end_time stop.\n` +
                                `STILL ACTIVE: mandatory 15:19 intraday square-off, day-change force-exit, ` +
                                `broker SL, daily-loss breaker.\n\n` +
                                `For exit-point parity with the backtest AI column, also enable ai_use_spot_exits.`
                            }
                        >
                            🏃 Ride to AI Targets
                        </span>
                    )}
                    {params.use_ai_fair_entry && (
                        <span
                            className="px-1.5 py-0.5 rounded bg-teal-800/40 text-teal-200"
                            title="AI suggests a fair-value spot level after breakout. Live: limit order at suggested premium. Paper: waits for LTP to pull back. Skips if not reached in 3 candles (~15 min)."
                        >
                            🎯 Fair Entry
                        </span>
                    )}
                    {params.enable_mastra_validator && (
                        <span
                            className="px-1.5 py-0.5 rounded bg-purple-800/40 text-purple-200"
                            title="Mastra second-AI validator runs at trade execution time. Off by default; only matters if explicitly enabled."
                        >
                            🤖 Mastra Gate
                        </span>
                    )}
                </div>
            )}

            {/* ── Quick-stats strip — always visible (parity with legacy) ──── */}
            <div className="px-4 py-2 border-t border-line bg-slate-900/40 flex flex-wrap items-center gap-x-6 gap-y-1 text-2xs">
                <LotsControl
                    lots={parseInt(params.lots, 10) || 1}
                    lotSize={parseInt(params.lot_size, 10) || null}
                    isLive={isLive}
                    disabled={isBusy || !onSetLots}
                    onSetLots={onSetLots}
                />
                {(() => {
                    const quickKeys = [
                        { k: 'capital',          label: 'Capital',   prefix: '₹' },
                        // 'lots' is deliberately absent — LotsControl below renders
                        // it as an editable stepper instead of a read-only stat.
                        { k: 'lot_size',         label: 'Lot Size',  prefix: '' },
                        { k: 'max_daily_loss',   label: 'Max Loss',  prefix: '₹', global: true },
                        { k: 'trade_start_time', label: 'Start',     prefix: '' },
                        { k: 'trade_end_time',   label: 'End',       prefix: '' },
                    ];
                    return quickKeys.map(({ k, label, prefix, global }) => {
                        let val = params[k];
                        if (val == null || val === '') return null;
                        // For global-override fields, show the engine's effective value
                        if (global && globalConfig && globalConfig[k] != null) {
                            val = globalConfig[k];
                        }
                        return (
                            <div key={k} className="flex items-center gap-1">
                                <span className="text-fg-5 uppercase text-4xs tracking-wider">{label}</span>
                                <span className="font-mono text-fg-2 font-bold">{prefix}{typeof val === 'number' ? val.toLocaleString() : val}</span>
                            </div>
                        );
                    });
                })()}
                {/* Deployed = createdAt, Updated = updatedAt (bumped on every save/toggle). */}
                {fmtDate(d.createdAt) && (
                    <div className="flex items-center gap-1" title={`Deployed on ${new Date(d.createdAt).toString()}`}>
                        <span className="text-fg-5 uppercase text-4xs tracking-wider">Deployed</span>
                        <span className="font-mono text-fg-3">{fmtDate(d.createdAt)}</span>
                    </div>
                )}
                {fmtDate(d.updatedAt) && (
                    <div className="flex items-center gap-1" title={`Last updated ${new Date(d.updatedAt).toString()}`}>
                        <span className="text-fg-5 uppercase text-4xs tracking-wider">Updated</span>
                        <span className="font-mono text-fg-3">{fmtDate(d.updatedAt)}</span>
                    </div>
                )}
                <button
                    onClick={onToggleExpand}
                    className="ml-auto text-3xs px-2 py-0.5 rounded bg-slate-700/60 hover:bg-slate-700 text-fg-3"
                >
                    {isExpanded ? '▲ Hide details' : '▼ Show all params'}
                </button>
            </div>

            {/* ── All-params grid — collapsed by default (parity with legacy) ── */}
            {isExpanded && (
                <div className="p-4 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 border-t border-line-0">
                    {Object.entries(params).map(([key, val]) => {
                        if (key === 'strategyName' || key === 'resolution') return null; // in header
                        if (AI_PARAM_KEYS.includes(key)) return null; // in AI strip
                        let displayVal = val;
                        if (typeof val === 'boolean') displayVal = val ? 'TRUE' : 'FALSE';
                        if (typeof val === 'object') displayVal = JSON.stringify(val);
                        const isKey = ['lots', 'capital', 'max_daily_loss', 'max_single_trade_loss'].includes(key);
                        // Global-override: engine reads max_daily_loss from global settings —
                        // the per-deployment snapshot can be stale. Show effective value + tag.
                        const isGlobalOverride = key === 'max_daily_loss';
                        let overrideTag = null;
                        if (isGlobalOverride && globalConfig && globalConfig[key] != null && globalConfig[key] !== val) {
                            displayVal = globalConfig[key];
                            overrideTag = (
                                <span className="text-4xs text-warning font-normal ml-1" title={`Stored on deployment: ₹${val}. Engine uses global setting (₹${globalConfig[key]}).`}>
                                    (global ↑ from ₹{val})
                                </span>
                            );
                        }
                        return (
                            <div key={key} className="overflow-hidden">
                                <p className="text-fg-5 text-3xs uppercase font-bold tracking-wider mb-0.5">
                                    {key.replace(/_/g, ' ')}{overrideTag}
                                </p>
                                <p className={`font-mono text-sm truncate ${isKey ? 'text-fg font-bold' : 'text-fg-3'} ${typeof val === 'boolean' ? (val ? 'text-success' : 'text-danger') : ''}`} title={String(displayVal)}>
                                    {String(displayVal)}
                                </p>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* ── JSON editor (multi-deployment extra) ─────────────────────── */}
            {isEditing && (
                <EditDeployment
                    deployment={d}
                    onClose={onToggleEdit}
                    onSaved={onEdited}
                />
            )}
        </div>
    );
}

function CreateDeployment({ defaults, strategies, savedConfigs, onClose, onCreated, onSavedChanged }) {
    useEscapeKey(onClose);
    const stratList = (strategies && strategies.length) ? strategies : KNOWN_STRATEGIES_FALLBACK;
    const [symbol, setSymbol] = useState(defaults?.symbol || KNOWN_SYMBOLS[0]);
    const [strategyName, setStrategyName] = useState(stratList[0]?.id || stratList[0]);
    const [resolution, setResolution] = useState('5');
    const [name, setName] = useState('');
    // Always created PAPER: going live is the Go-Live page's promotion (the backend refuses LIVE here).
    const tradeMode = 'PAPER';
    const [isActive, setIsActive] = useState(false);
    const [paramsJson, setParamsJson] = useState('{}');
    const [submitting, setSubmitting] = useState(false);
    const [err, setErr] = useState(null);
    const [sourceConfigId, setSourceConfigId] = useState('');
    const [savedHistory, setSavedHistory] = useState(false);   // VersionHistory of the picked saved config
    // Delta Exchange: venue settings kept apart from the free-form JSON so they are always valid.
    const [deltaParams, setDeltaParams] = useState({ lots: 1, delta_leverage: 10, delta_mode: 'DIRECT', holding_enabled: true });
    const isDelta = isDeltaSymbol(symbol);

    // "Start from Saved Config" — prefill the whole form from a SavedStrategy
    // doc (the configs the user saved from Backtest). This is the PRIMARY
    // deploy flow: tune in Backtest → Save Config → deploy it here with the
    // exact same params. Manual entry below remains for ad-hoc deployments.
    const applySavedConfig = (cfgId) => {
        setSourceConfigId(cfgId);
        if (!cfgId) return;
        const cfg = (savedConfigs || []).find(c => c._id === cfgId);
        if (!cfg) return;
        const p = cfg.params || {};
        if (cfg.strategyId) setStrategyName(cfg.strategyId);
        if (cfg.symbol) setSymbol(cfg.symbol);
        if (p.resolution != null) setResolution(String(p.resolution));
        setName(cfg.name || '');
        // Strip resolution from the JSON blob — it's auto-injected from the
        // dropdown on submit, so showing it twice would be confusing.
        const { resolution: _r, ...rest } = p;
        setParamsJson(JSON.stringify(rest, null, 2));
    };

    const submit = async () => {
        setErr(null);
        let extraParams = {};
        try { extraParams = paramsJson.trim() ? JSON.parse(paramsJson) : {}; }
        catch (e) { setErr('Invalid params JSON: ' + e.message); return; }
        // Delta: contracts (lots), leverage, mode and the 24×7 positional default go in with the deployment.
        const params = { ...(isDelta ? deltaParams : {}), ...extraParams, resolution };
        const payload = {
            name: name.trim() || `${symbol} · ${strategyName} · ${resolution}m`,
            symbol, strategyName, params, tradeMode, isActive,
        };
        setSubmitting(true);
        try {
            await axios.post(`${API_URL}/deployments`, payload);
            onCreated();
        } catch (e) {
            setErr(e.response?.data?.error || e.message);
        } finally { setSubmitting(false); }
    };

    return (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={onClose}>
            {/* Presentational: exists only to stop the click bubbling to the
                backdrop — it is not itself an control. */}
            <div role="presentation"
                className="bg-surface rounded-xl border border-line p-5 w-full max-w-md max-h-[90vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between mb-3">
                    <h4 className="font-bold text-lg">New Deployment <DocLink to="dashboard#deployments" /></h4>
                    <button onClick={onClose} className="text-fg-4 hover:text-fg">×</button>
                </div>
                {err && <div className="mb-2 px-2 py-1 rounded bg-rose-950/40 border border-rose-700 text-danger text-xs">{err}</div>}
                <div className="space-y-2 text-sm">
                    {(savedConfigs && savedConfigs.length > 0) && (
                        <label className="block bg-blue-950/30 border border-blue-800/50 rounded p-2">
                            <span className="text-xs font-bold text-blue-300">📂 Start from Saved Config <span className="font-normal text-blue-400/70">(from Backtest → Save)</span></span>
                            <select
                                className="mt-1 w-full bg-slate-900 border border-blue-700/50 rounded px-2 py-1 text-fg"
                                value={sourceConfigId}
                                onChange={(e) => applySavedConfig(e.target.value)}
                            >
                                <option value="">— pick a saved config to prefill —</option>
                                {savedConfigs.map(cfg => (
                                    <option key={cfg._id} value={cfg._id}>
                                        {cfg.name} ({cfg.strategyId}{cfg.params?.resolution ? ` · ${cfg.params.resolution}m` : ''})
                                    </option>
                                ))}
                            </select>
                            {sourceConfigId && (
                                <button type="button" onClick={() => setSavedHistory(true)} className="mt-1 text-2xs text-blue-300 hover:underline"
                                    title="Every saved version of this config, and going back to one">
                                    History of this saved config…
                                </button>
                            )}
                        </label>
                    )}
                    {savedHistory && sourceConfigId && (
                        <VersionHistory kind="single-strategy" id={sourceConfigId}
                            name={(savedConfigs.find((c) => c._id === sourceConfigId) || {}).name || sourceConfigId} open
                            onClose={() => setSavedHistory(false)}
                            onRestored={() => { onSavedChanged?.(); setSavedHistory(false); }} />
                    )}
                    <div>
                        <span className="text-xs text-fg-4">Exchange</span>
                        <Segmented
                            options={[{ v: 'FYERS', label: 'NSE / BSE' }, { v: 'DELTA', label: 'Delta Exchange' }]}
                            value={isDelta ? 'DELTA' : 'FYERS'}
                            onChange={(v) => setSymbol(v === 'DELTA' ? (isDelta ? symbol : 'DELTA:BTCUSD') : (isDelta ? KNOWN_SYMBOLS[0] : symbol))}
                        />
                    </div>
                    {isDelta ? (
                        <div className="space-y-2">
                            <DeltaInstrumentPicker id="deploy-delta-symbol" value={symbol} onChange={(sym) => setSymbol(sym)} />
                            <label htmlFor="deploy-delta-contracts" className="block text-xs text-fg-4">Contracts per entry
                                <WholeNumberInput id="deploy-delta-contracts" className="mt-0.5 w-full bg-slate-900 border border-line rounded px-2 py-1 text-fg"
                                    value={deltaParams.lots} onChange={(lots) => setDeltaParams({ ...deltaParams, lots })} />
                            </label>
                            <DeltaParams symbol={symbol} params={deltaParams} onChange={setDeltaParams} showBacktestFields={false} idPrefix="deploy-delta" />
                        </div>
                    ) : (
                    <label className="block">
                        <span className="text-xs text-fg-4">Symbol</span>
                        <select className="mt-0.5 w-full bg-slate-900 border border-line rounded px-2 py-1 text-fg" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
                            {/* a saved config may name another symbol: shown as it is, never as the first of the list */}
                            {(KNOWN_SYMBOLS.includes(symbol) ? KNOWN_SYMBOLS : [symbol, ...KNOWN_SYMBOLS]).map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                    </label>
                    )}
                    <label className="block">
                        <span className="text-xs text-fg-4">Strategy</span>
                        <select className="mt-0.5 w-full bg-slate-900 border border-line rounded px-2 py-1 text-fg" value={strategyName} onChange={(e) => setStrategyName(e.target.value)}>
                            {!stratList.some(s => (s?.id || s) === strategyName) && <option value={strategyName}>{strategyName} (not in this version)</option>}
                            {stratList.map(s => {
                                const id = s?.id || s;
                                const label = s?.label || s;
                                return <option key={id} value={id}>{label}</option>;
                            })}
                        </select>
                    </label>
                    <label className="block">
                        <span className="text-xs text-fg-4">Resolution (minutes)</span>
                        <select className="mt-0.5 w-full bg-slate-900 border border-line rounded px-2 py-1 text-fg" value={resolution} onChange={(e) => setResolution(e.target.value)}>
                            {(RESOLUTIONS.includes(resolution) ? RESOLUTIONS : [resolution, ...RESOLUTIONS]).map(r => <option key={r} value={r}>{r}m</option>)}
                        </select>
                    </label>
                    <label className="block">
                        <span className="text-xs text-fg-4">Display name (optional)</span>
                        <input className="mt-0.5 w-full bg-slate-900 border border-line rounded px-2 py-1 text-fg" placeholder={`${symbol} · ${strategyName} · ${resolution}m`} value={name} onChange={(e) => setName(e.target.value)} />
                    </label>
                    <p className="text-3xs text-fg-5">
                        Starts on <span className="text-fg-3 font-semibold">PAPER</span>. To trade real money, promote it on the{' '}
                        <Link to={ROUTES.goLive} className="underline text-primary-ink">Go-Live page</Link> once the broker drill and the evidence pass.
                    </p>
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                        <span className="text-xs">Activate immediately</span>
                    </label>
                    <label className="block">
                        <span className="text-xs text-fg-4">Extra params (JSON; <code>resolution</code> auto-injected)</span>
                        <textarea
                            className="mt-0.5 w-full bg-slate-900 border border-line rounded px-2 py-1 text-fg font-mono text-2xs"
                            rows={6}
                            placeholder='{"ema_short": 5, "ema_long": 7}'
                            value={paramsJson}
                            onChange={(e) => setParamsJson(e.target.value)}
                        />
                    </label>
                </div>
                <div className="flex justify-end gap-2 mt-3">
                    <button onClick={onClose} className="px-3 py-1 text-xs rounded bg-slate-800 text-fg-3 hover:bg-slate-700">Cancel</button>
                    <button
                        onClick={submit}
                        disabled={submitting}
                        className="px-3 py-1 text-xs rounded bg-primary text-on-primary font-semibold disabled:opacity-50"
                    >
                        {submitting ? 'Creating…' : 'Create'}
                    </button>
                </div>
            </div>
        </div>
    );
}

function EditDeployment({ deployment, onClose, onSaved }) {
    const [name, setName] = useState(deployment.name);
    const [paramsJson, setParamsJson] = useState(JSON.stringify(deployment.params || {}, null, 2));
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState(null);
    const save = async () => {
        setErr(null);
        let params = {};
        try { params = JSON.parse(paramsJson || '{}'); }
        catch (e) { setErr('Invalid JSON: ' + e.message); return; }
        setBusy(true);
        try {
            await axios.put(`${API_URL}/deployments/${deployment._id}`, { name, params });
            onSaved();
        } catch (e) {
            setErr(e.response?.data?.error || e.message);
        } finally { setBusy(false); }
    };
    return (
        <div className="m-3 mt-0 p-2 rounded border border-line bg-slate-950/50 text-xs space-y-2">
            {err && <div className="px-2 py-1 rounded bg-rose-950/40 border border-rose-700 text-danger">{err}</div>}
            <label className="block">
                <span className="text-3xs text-fg-5">Name</span>
                <input className="mt-0.5 w-full bg-slate-900 border border-line rounded px-2 py-1 text-fg" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="block">
                <span className="text-3xs text-fg-5">Params JSON</span>
                <textarea
                    className="mt-0.5 w-full bg-slate-900 border border-line rounded px-2 py-1 text-fg font-mono text-3xs"
                    rows={8}
                    value={paramsJson}
                    onChange={(e) => setParamsJson(e.target.value)}
                />
            </label>
            <div className="flex justify-end gap-2">
                <button onClick={onClose} className="px-2 py-0.5 rounded bg-slate-800 text-fg-3 hover:bg-slate-700">Cancel</button>
                <button onClick={save} disabled={busy} className="px-2 py-0.5 rounded bg-primary text-on-primary disabled:opacity-50">
                    {busy ? 'Saving…' : 'Save'}
                </button>
            </div>
        </div>
    );
}

// Memoised: the Dashboard re-renders on every socket snapshot and price tick; this panel
// only needs to when its own props change (they are kept stable by the Dashboard).
export default React.memo(DeploymentsPanel);
