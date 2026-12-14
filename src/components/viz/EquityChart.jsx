'use strict';
/**
 * EquityChart — THE running-total chart: a deployment card's activity, the Results tab, the
 * backtests, a strategy's page, Live Portfolio, Tick results (user, 13-Dec-2026: "can we have this
 * chart type as default … and can change the chart type … default should be with dots and give
 * multiple chart types everywhere").
 *
 * One set of rows, five ways to draw them (equitySeries.EQUITY_TYPES), picked above the chart and
 * remembered per place (`storageKey`):
 *   Dots      the running total with a dot on every point, coloured by its own result (default)
 *   Line      the running total only
 *   Drawdown  the running total with its fall from the previous peak shaded beneath
 *   Area      the running total filled down to where it started
 *   Bars      each point's own result as a bar, the running total over it, on one ₹ scale
 *
 *   <EquityChart rows={[{ cum, net, t, reason, open }]} unit="trade" storageKey="deploy-card"
 *       tipLabel={(r) => `trade #${r.i} · …`} header={<span>…</span>} />
 *
 * rows      in order; each needs `cum` (running total) or `net` (own result), or both — the
 *           other is derived (equitySeries.equityRows). `open: true` marks a live position.
 * cumKey    the running-total field when it is not `cum` (a day series' `equity`)
 * xKey      'i' (default: #1, #2 … on a number axis) or a categorical key such as 'label'
 * base      where the running total starts: 0 for P&L, the first balance for a balance series
 * tooltip   optional component ({ row }) → the tooltip body, for a caller with more to say
 * Sits in ZoomableChart, so every type zooms, pans, goes full screen and exports like any chart.
 */
import React, { useCallback, useMemo } from 'react';
import {
    ComposedChart, Line, Area, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, Legend,
} from 'recharts';
import ZoomableChart from '../charts/ZoomableChart';
import { Segmented } from './primitives';
import { useChartTheme, inr, rupeeTick } from './tokens';
import useLocalStorage from '../../hooks/useLocalStorage.js';
import {
    EQUITY_TYPES, DEFAULT_EQUITY_TYPE, equityRows, dotTone, dotCounts, validEquityType,
} from './equitySeries.js';

const UNITS = {
    trade: ['trade', 'trades'], structure: ['booked structure', 'booked structures'], day: ['day', 'days'],
};
const unitWords = (unit) => UNITS[unit] || [String(unit || 'point'), `${unit || 'point'}s`];

function EquityTip({ active, payload, ct, tipLabel, unit, totalLabel, type, Body }) {
    if (!active || !Array.isArray(payload) || !payload.length) return null;
    const r = payload[0]?.payload;
    if (!r) return null;
    return (
        <div className="px-2 py-1 space-y-0.5" style={ct.tooltipStyle({ fontSize: ct.type['3xs'] })} data-testid="equity-tip">
            {Body ? <Body row={r} /> : (
                <>
                    <div className="font-semibold">{tipLabel ? tipLabel(r) : `#${r.i}`}</div>
                    {r.net != null && <div>{r.open ? 'open, so far' : `this ${unitWords(unit)[0]}`} {inr(r.net, { sign: true })}</div>}
                    {r.cum != null && <div>{totalLabel} {inr(r.cum)}</div>}
                    {type === 'drawdown' && r.drawdown != null && r.drawdown < 0 && <div>below its peak {inr(r.drawdown)}</div>}
                </>
            )}
        </div>
    );
}

export default function EquityChart({
    rows: input, cumKey = 'cum', unit = 'trade', xKey = 'i', xTick = null, base = 0, height = 230, title = null,
    storageKey = null, defaultType = DEFAULT_EQUITY_TYPE, types = null, color = null,
    tipLabel = null, tooltip = null, totalLabel = 'running total', header = null, note = null,
    caption = true, controls = true, className = '',
}) {
    const ct = useChartTheme();
    const offered = useMemo(() => (Array.isArray(types) && types.length
        ? EQUITY_TYPES.filter((t) => types.includes(t.v)) : EQUITY_TYPES), [types]);
    const ids = useMemo(() => offered.map((t) => t.v), [offered]);
    const fallback = ids.includes(defaultType) ? defaultType : ids[0];
    const [stored, setType] = useLocalStorage(`chart:equity:${storageKey || 'default'}`, fallback,
        { validate: (v) => validEquityType(v, ids) });
    const type = validEquityType(stored, ids) ? stored : fallback;

    const rows = useMemo(() => equityRows(input, { base, cumKey }), [input, base, cumKey]);
    const counts = useMemo(() => (type === 'dots' ? dotCounts(rows) : null), [rows, type]);
    const lineColor = color || ct.mark.equity;
    const tone = useMemo(() => ({
        win: ct.diverging.positive, loss: ct.diverging.negative, open: ct.mark.live, none: ct.text.secondary,
    }), [ct]);
    const small = rows.length > 300;
    const renderDot = useCallback((props) => {
        const { cx, cy, payload, index } = props;
        if (cx == null || cy == null || !payload) return <g key={`d${index}`} />;
        const k = dotTone(payload);
        return <circle key={`d${index}`} cx={cx} cy={cy} r={payload.open ? 4 : (small ? 2 : 3)} fill={tone[k]} stroke={ct.background} strokeWidth={1} />;
    }, [tone, small, ct.background]);

    const numericX = xKey === 'i';
    const axisTick = { fontSize: ct.type['4xs'], fill: ct.text.secondary };
    const [one] = unitWords(unit);
    // Bars and the drawdown share the running total's ₹ scale (one zero line: two axes put the bars'
    // zero at another height than the line's, which reads as a loss that is not there). Only a
    // balance series moves them to a right-hand axis, where ₹-2k beside ₹1L would be a flat line.
    const sideAxis = base !== 0 && (type === 'bars' || type === 'drawdown');

    if (!rows.length) return null;
    return (
        <div className={className} data-testid="equity-chart" data-type={type}>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                <div className="min-w-0 text-3xs text-fg-4">{header}</div>
                {offered.length > 1 && (
                    <div data-testid="equity-type" aria-label="Chart type">
                        <Segmented options={offered} value={type} onChange={setType} />
                    </div>
                )}
            </div>
            <ZoomableChart data={rows} height={height} title={title} controls={controls}>
                <ComposedChart margin={{ top: 8, right: sideAxis ? 4 : 12, bottom: 2, left: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={ct.gridSoft} />
                    {numericX
                        ? <XAxis dataKey="i" type="number" domain={['dataMin', 'dataMax']} allowDecimals={false} tick={axisTick} tickFormatter={xTick || ((v) => `#${v}`)} />
                        : <XAxis dataKey={xKey} tick={axisTick} minTickGap={26} tickFormatter={xTick || undefined} />}
                    <YAxis width={56} tick={axisTick} tickFormatter={rupeeTick} />
                    {sideAxis && <YAxis yAxisId="side" orientation="right" width={50} tick={axisTick} tickFormatter={rupeeTick} />}
                    <Tooltip content={<EquityTip ct={ct} tipLabel={tipLabel} unit={unit} totalLabel={totalLabel} type={type} Body={tooltip} />}
                        cursor={{ stroke: lineColor, strokeDasharray: '3 3' }} />
                    {(type === 'drawdown' || type === 'bars') && <Legend wrapperStyle={{ fontSize: ct.type['5xs'] }} />}
                    <ReferenceLine y={base} stroke={ct.axis} ifOverflow="extendDomain" />
                    {type === 'drawdown' && (
                        // baseValue 0: a drawdown is ≤ 0 and hangs from zero, never from the axis floor
                        <Area type="monotone" name="below peak" dataKey="drawdown" baseValue={0} yAxisId={sideAxis ? 'side' : 0}
                            stroke={ct.status.critical} strokeOpacity={0.45} strokeWidth={1}
                            fill={ct.status.critical} fillOpacity={0.16} isAnimationActive={false} />
                    )}
                    {type === 'bars' && (
                        <>
                            <Bar name="win" dataKey="up" stackId="own" yAxisId={sideAxis ? 'side' : 0} fill={tone.win} fillOpacity={0.75} isAnimationActive={false} />
                            <Bar name="loss" dataKey="down" stackId="own" yAxisId={sideAxis ? 'side' : 0} fill={tone.loss} fillOpacity={0.75} isAnimationActive={false} />
                        </>
                    )}
                    {type === 'area' && (
                        <Area type="monotone" name={totalLabel} dataKey="cum" baseValue={base} stroke={lineColor} strokeWidth={2}
                            fill={lineColor} fillOpacity={0.18} isAnimationActive={false} />
                    )}
                    {type !== 'area' && (
                        <Line type="monotone" name={totalLabel} dataKey="cum" stroke={lineColor} strokeWidth={2}
                            dot={type === 'dots' ? renderDot : false} activeDot={{ r: 5, stroke: ct.background, strokeWidth: 1 }}
                            isAnimationActive={false} connectNulls />
                    )}
                </ComposedChart>
            </ZoomableChart>
            {caption && (
                <div className="text-3xs text-fg-5 mt-0.5" data-testid="equity-caption">
                    {type === 'dots' && counts && (
                        <>Each dot is one {one}:{' '}
                            <span style={{ color: tone.win }}>●</span> {counts.win} won ·{' '}
                            <span style={{ color: tone.loss }}>●</span> {counts.loss} lost
                            {counts.open > 0 && <> · <span style={{ color: tone.open }}>●</span> open now (marked, not booked)</>}
                            ; the line is the running total.{' '}</>
                    )}
                    {type === 'line' && <>The running total after each {one}. </>}
                    {type === 'drawdown' && <>Shaded: how far the running total is below its highest point so far. </>}
                    {type === 'area' && <>The running total, filled down to where it started. </>}
                    {type === 'bars' && <>Bars: each {one}&apos;s own result{sideAxis ? ' (right axis)' : ''}. Line: the running total{sideAxis ? ' (left axis)' : ', on the same ₹ scale'}. </>}
                    {note}
                </div>
            )}
        </div>
    );
}
