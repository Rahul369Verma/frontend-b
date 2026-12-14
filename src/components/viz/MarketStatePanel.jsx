import React from 'react';
import { DataTable, StatRow, StatTile, Chip } from './primitives';
import { inr, pnlTone } from './tokens';
import { STATE_META, ALIGNMENT_META, MODE_TEXT, bucketRows, rulesText } from '../market/marketStateFormat.js';

/**
 * Backtest P&L by the MARKET each trade was entered in: trending up / down, two-way,
 * sideways (backend src/domain/market/marketState.js, the same functions the live engine
 * calls), and whether the entry was WITH or AGAINST a trending market.
 *
 * It answers "would this strategy do better if it only bought with the trend, or stayed out
 * of sideways days?" on the strategy's own trades, before anything is enforced live.
 * Deliberately crowns nothing: a bucket chosen off this table is in-sample. Turn the gate
 * to shadow and re-run on ANOTHER period to check a choice.
 */
const dash = <span className="text-fg-5">—</span>;

const money = (v) => (v == null ? dash : <span className={pnlTone(v)}>{inr(v, { sign: true })}</span>);

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const columns = (first) => [
    { key: 'label', header: first, render: (r) => <Chip tone={r.tone}>{r.label}</Chip> },
    { key: 'trades', header: 'Trades', align: 'right' },
    { key: 'days', header: 'Days', align: 'right' },
    { key: 'winRatePct', header: 'Win %', align: 'right', render: (r) => (r.winRatePct == null ? dash : `${r.winRatePct}%`) },
    { key: 'net', header: 'Net P&L', align: 'right', render: (r) => money(r.net) },
    { key: 'avg', header: 'Avg / trade', align: 'right', render: (r) => money(r.avg) },
];

export default function MarketStatePanel({ data }) {
    if (!data) return null;
    const gate = data.gate || {};
    const codes = gate.byCode || {};
    const states = bucketRows(data.byState, STATE_META);
    const aligned = bucketRows(data.byAlignment, ALIGNMENT_META);
    const traded = states.reduce((a, r) => a + r.trades, 0);
    const wb = data.wouldBlock || {};
    const mode = data.mode || 'off';
    const unstamped = data.byState && data.byState.unstamped ? data.byState.unstamped.trades : 0;
    const unjudged = (codes.EARLY || 0) + (codes.UNMEASURED || 0) + (codes.NO_VIEW || 0);
    const stopped = mode === 'enforce' ? (gate.blocked || 0) : (gate.wouldBlock || 0);
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-fg-5">
                <Chip tone={mode === 'enforce' ? 'critical' : mode === 'shadow' ? 'info' : 'muted'} title={MODE_TEXT[mode]}>gate: {mode}</Chip>
                {data.invalidMode && <Chip tone="critical" title="Allowed: off, shadow, enforce">unknown setting “{data.invalidMode}”: ran as off</Chip>}
                {data.ivRatio
                    ? <span title={data.ivRatio.basis}>priced day = India VIX prev close × {data.ivRatio.value} ÷ √252</span>
                    : <Chip tone="warning">no measured IV/VIX ratio for this index: every day reads unmeasured</Chip>}
                {data.excluded && data.excluded.noPnl > 0 && <span>{plural(data.excluded.noPnl, 'trade')} without a P&L not counted</span>}
                {unstamped > 0 && <span>{plural(unstamped, 'trade')} carry no market state</span>}
            </div>

            {mode !== 'off' && (
                <StatRow cols={4}>
                    <StatTile label="Signals checked" value={gate.evaluated || 0} hint="entries the gate decided on" />
                    <StatTile label={mode === 'enforce' ? 'Blocked' : 'Would block'} value={stopped}
                        tone={stopped ? 'negative' : 'neutral'}
                        hint={`against trend ${codes.BLOCK_AGAINST_TREND || 0} · sideways ${codes.BLOCK_SIDEWAYS || 0}`} />
                    <StatTile label="Passed unjudged" value={unjudged}
                        hint={`too early ${codes.EARLY || 0} · unmeasured ${codes.UNMEASURED || 0}`} />
                    {mode === 'shadow'
                        ? <StatTile label="Blocking would have" value={wb.trades ? inr(wb.effect, { sign: true }) : '—'}
                            tone={wb.effect > 0 ? 'positive' : wb.effect < 0 ? 'negative' : 'neutral'}
                            hint={wb.trades ? `${wb.effect >= 0 ? 'saved' : 'cost'} on the ${plural(wb.trades, 'trade')} its rules fired on` : 'its rules fired on no trade'} />
                        : <StatTile label="Allowed" value={codes.ALLOW || 0} tone="positive" />}
                </StatRow>
            )}
            {mode === 'enforce' && (
                <p className="text-2xs text-fg-5">
                    Blocked signals never became trades, so the tables show only what was kept. A blocked signal can free the slot for a
                    later one that a run with the gate off never took: run the same period on <code>shadow</code> before trusting the difference.
                </p>
            )}

            {traded > 0 ? (
                <>
                    <div>
                        <p className="text-2xs uppercase tracking-wide text-fg-5 mb-1">By the market at entry</p>
                        <DataTable dense columns={columns('Market')} rows={states} />
                    </div>
                    <div>
                        <p className="text-2xs uppercase tracking-wide text-fg-5 mb-1">With or against a trending market</p>
                        <DataTable dense columns={columns('Entry')} rows={aligned} />
                    </div>
                    {traded < 30 && <p className="text-2xs text-warning">Only {traded} trades: too few to judge any bucket.</p>}
                </>
            ) : <p className="text-xs text-fg-5">No trades carry a market state.</p>}

            <p className="text-2xs text-fg-5">
                {rulesText(data.rules)} Decided at each signal candle&apos;s close from that day&apos;s closed candles, exactly as the live engine decides.
                The sellers&apos; straddle read needs the recorded option chain, which a backtest does not have: it is stamped on paper and live trades only.
            </p>
        </div>
    );
}
