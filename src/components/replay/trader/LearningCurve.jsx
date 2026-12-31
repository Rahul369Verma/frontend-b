/**
 * Does it get better? One point per brain: after how many days of learning it was grown, and what it makes a day in the exam
 * (months it never learned from), with the range the true average lies in (90% sure). The dashed line: a trader who only guesses.
 */
import React, { useMemo } from 'react';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import ZoomableChart from '../../charts/ZoomableChart';
import { inr, rupeeTick, useChartTheme } from '../../viz/tokens';
import { curveRows, days, money } from './words';

function Tip({ active, payload, ct, guess }) {
    const r = active && payload && payload.length ? payload[0].payload : null;
    if (!r) return null;
    return (
        <div className="px-2 py-1 space-y-0.5" style={ct.tooltipStyle({ fontSize: ct.type['3xs'] })} data-testid="curve-tip">
            <div className="font-semibold">Brain {r.n}, after {days(r.days)}</div>
            <div>{money(r.mean)} a day in the exam</div>
            <div>90% range {inr(Math.round(r.band[0]))} to {inr(Math.round(r.band[1]))}</div>
            <div>{days(r.of)} of exam, {r.bar == null ? 'keeps its hands still' : `${(r.trades / Math.max(1, r.of)).toFixed(1)} trades a day`}</div>
            {guess != null && <div>guessing makes {money(guess)}</div>}
        </div>
    );
}

export default function LearningCurve({ brains, guess = null, height = 230 }) {
    const ct = useChartTheme(), rows = useMemo(() => curveRows(brains), [brains]);
    if (rows.length < 2) return <p className="text-xs text-fg-5 py-6 text-center">The curve starts with its second brain.</p>;
    const tick = { fontSize: ct.type['4xs'], fill: ct.text.secondary };
    return (
        <ZoomableChart data={rows} height={height} title="AI trader: exam result by days learned from" csvRows={rows.map(({ band: _band, ...r }) => r)}>
            <ComposedChart margin={{ top: 8, right: 12, bottom: 2, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.gridSoft} />
                <XAxis dataKey="days" type="number" domain={['dataMin', 'dataMax']} tick={tick} tickFormatter={(d) => `${d} days`} minTickGap={30} />
                <YAxis width={56} tick={tick} tickFormatter={rupeeTick} />
                <Tooltip content={<Tip ct={ct} guess={guess} />} cursor={{ stroke: ct.mark.equity, strokeDasharray: '3 3' }} />
                <Legend wrapperStyle={{ fontSize: ct.type['5xs'] }} />
                <ReferenceLine y={0} stroke={ct.axis} ifOverflow="extendDomain" />
                {guess != null && <ReferenceLine y={guess} stroke={ct.text.secondary} strokeDasharray="4 4" ifOverflow="extendDomain" label={{ value: 'guessing', position: 'insideBottomRight', fontSize: ct.type['5xs'], fill: ct.text.secondary }} />}
                <Area name="90% range" dataKey="band" stroke="none" fill={ct.mark.equity} fillOpacity={0.14} isAnimationActive={false} />
                <Line name="₹ a day in the exam" dataKey="mean" stroke={ct.mark.equity} strokeWidth={2} dot={{ r: 4, fill: ct.mark.equity, stroke: ct.surface, strokeWidth: 2 }} isAnimationActive={false} />
            </ComposedChart>
        </ZoomableChart>
    );
}
