/**
 * LegStopCompare — which leg-stop buy is better (user, 25-Dec-2026: "I can analyze which strategy is better … I can
 * compare them and see the results").
 *
 * One answer in words, one chart, one table; PAPER and LIVE are never mixed. Every ₹ is for ONE lot after charges, so
 * strategies of different sizes compare like for like; what each really booked is in the table's last column. A line keeps
 * its colour and its letter while it is drawn, and the letter stands at its end and on its row, so no reading depends on
 * colour alone. The multi-leg strategies that give the signals can be drawn beside them, for one lot too.
 */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import ZoomableChart from '../../charts/ZoomableChart.jsx';
import { Chip, DataTable, Segmented } from '../../viz/primitives';
import { inr, istDayLabel, rupeeTick, useChartTheme } from '../../viz/tokens.js';
import { strategyDetailHref } from '../../../config/routes.js';
import { seriesColors } from '../../multileg/compare/compareFormat.js';
import useLocalStorage from '../../../hooks/useLocalStorage.js';
import { Money, VerdictChip } from './parts.jsx';
import {
    bestSentence, compareRows, curveRows, endSteps, evidenceWords, firstSlots, LETTERS, MAX_LINES, MODES, pfWords, SORTS, sortRows, toggleSlot, windowWords,
} from './legStopFormat.js';

const TONE = { good: 'text-success', warning: 'text-warning', critical: 'text-danger', muted: 'text-fg-4' };

function Tag({ slot, colors }) {
    return (
        <span className="inline-flex items-center justify-center w-4 h-4 rounded-sm text-3xs font-bold text-fg border-2" style={{ borderColor: colors[slot] }} aria-hidden="true">{LETTERS[slot]}</span>
    );
}

/** The day's running totals, best first; the letter carries identity beside the colour. */
function Tip({ active, payload, label, ct, lines }) {
    if (!active || !payload?.length) return null;
    const row = payload[0].payload;
    const seen = lines.filter((l) => row[l.key] != null).sort((a, b) => row[b.key] - row[a.key]);
    return (
        <div className="px-2 py-1 space-y-0.5" style={ct.tooltipStyle({ fontSize: ct.type['3xs'] })}>
            <div className="font-semibold">{row.day ? istDayLabel(row.day) : label}</div>
            {seen.map((l) => <div key={l.key}><span style={{ color: l.color }} aria-hidden="true">● </span><b>{l.letter}</b> {l.name}: {inr(row[l.key], { sign: true, dp: 0 })}</div>)}
        </div>
    );
}

/** Which line is which, beside the letters: a name for every colour, the dashed ones too. */
function Key({ lines }) {
    return (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-2xs text-fg-4" aria-label="Lines in the chart">
            {lines.map((l) => (
                <li key={l.key} className="inline-flex items-center gap-1.5">
                    <svg width="18" height="6" aria-hidden="true"><line x1="0" x2="18" y1="3" y2="3" stroke={l.color} strokeWidth={l.source ? 1.5 : 2.5} strokeDasharray={l.source ? '5 4' : undefined} /></svg>
                    <b className="text-fg-2">{l.letter}</b> {l.name}
                </li>
            ))}
        </ul>
    );
}

function Curves({ lines, title }) {
    const ct = useChartTheme();
    const rows = useMemo(() => curveRows(lines), [lines]);
    const steps = useMemo(() => endSteps(rows, lines.map((l) => l.key)), [rows, lines]);
    if (rows.length < 2) return null;
    const tick = { fontSize: ct.type['5xs'], fill: ct.text.secondary };
    // the letter at a line's end (of what is shown: a zoom moves it), moved right when another line ends beside it
    const end = (l) => function EndTag({ cx, cy, index, points }) {
        if (cx == null || cy == null || index !== (points?.length ?? 0) - 1) return <g key={`${l.key}${index}`} />;
        const x = cx + 6 + (steps[l.key] || 0) * 12;
        return (
            <g key={`${l.key}${index}`}>
                <circle cx={cx} cy={cy} r="3" fill={l.color} stroke={ct.surface} strokeWidth="1.5" />
                <text x={x} y={cy} dy="0.35em" fontSize="11" fontWeight="700" fill={ct.text.primary}>{l.letter}</text>
            </g>
        );
    };
    return (
        <ZoomableChart data={rows} height="17rem" title={title}>
            <LineChart margin={{ top: 8, right: 16 + 12 * Math.max(1, ...Object.values(steps).map((n) => n + 1)), bottom: 2, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={ct.gridSoft} vertical={false} />
                <XAxis dataKey="label" tick={tick} minTickGap={24} />
                <YAxis width={56} tick={tick} tickFormatter={rupeeTick} />
                <Tooltip content={<Tip ct={ct} lines={lines} />} cursor={{ stroke: ct.axis, strokeDasharray: '3 3' }} />
                <ReferenceLine y={0} stroke={ct.axis} />
                {lines.map((l) => (
                    <Line key={l.key} type="linear" dataKey={l.key} name={`${l.letter} ${l.name}`} stroke={l.color} strokeWidth={l.source ? 1.5 : 2} strokeDasharray={l.source ? '5 4' : undefined}
                        dot={end(l)} activeDot={{ r: 4, stroke: ct.surface, strokeWidth: 1.5 }} connectNulls isAnimationActive={false} />
                ))}
            </LineChart>
        </ZoomableChart>
    );
}

export default function LegStopCompare({ data, days = 0 }) {
    const ct = useChartTheme();
    const [mode, setMode] = useLocalStorage('leg-stop.compare.mode', 'PAPER', { validate: (v) => v === 'PAPER' || v === 'LIVE' });
    const [sort, setSort] = useLocalStorage('leg-stop.compare.sort', 'avg', { validate: (v) => SORTS.some((s) => s.v === v) });
    const [withSource, setWithSource] = useState(false);
    const [picked, setPicked] = useState({});                       // per mode: { id: slot }; untouched = the first ones
    const minN = data.rule?.minN ?? 10;
    const rows = useMemo(() => compareRows(data.strategies, mode), [data.strategies, mode]);
    const slots = picked[mode] || firstSlots(rows);
    const colors = seriesColors(ct, MAX_LINES);
    const best = bestSentence(rows, { minN, mode });
    const drawn = rows.filter((x) => x.r && x.id in slots);
    const srcIds = withSource ? [...new Set(drawn.map((x) => x.s.source.id))] : [];
    const books = srcIds.map((id) => (data.sources || []).find((s) => s.id === id)).filter((s) => s?.book?.[mode]);
    const lines = [
        ...drawn.map((x) => ({ key: x.id, name: x.s.name, letter: LETTERS[slots[x.id]], color: colors[slots[x.id]], daily: x.s.results[mode].daily })),
        ...books.map((s, i) => ({ key: `src_${s.id}`, name: `${s.name} (gives the signals)`, letter: `M${books.length > 1 ? i + 1 : ''}`, color: ct.text.secondary, daily: s.book[mode].daily, source: true })),
    ];
    const full = Object.keys(slots).length >= MAX_LINES;
    const shown = sortRows(rows, sort, minN);
    const anyTraded = rows.some((x) => x.r);

    return (
        <div className="space-y-3" data-testid="leg-stop-compare">
            <div className="flex flex-wrap items-center gap-3">
                <Segmented options={MODES} value={mode} onChange={setMode} />
                <span className="inline-flex items-center gap-1.5 text-2xs text-fg-5">Best first by <Segmented options={SORTS} value={sort} onChange={setSort} /></span>
                <label className="inline-flex items-center gap-1 text-2xs text-fg-4"><input type="checkbox" checked={withSource} onChange={(e) => setWithSource(e.target.checked)} />also draw the multi-leg strategy itself</label>
            </div>
            <p className={`text-sm ${TONE[best.tone]}`} data-testid="leg-stop-best">{best.text}</p>
            {lines.length > 0 && (
                <div>
                    <p className="text-2xs text-fg-4 mb-1">Running total for one lot, after charges, {windowWords(days)} · {mode} buys only{withSource ? '. Dashed: the multi-leg strategy, for one lot of it' : ''}</p>
                    <Curves key={`${mode}|${withSource}`} lines={lines} title={`Leg-stop buys, ${mode}, rupees per lot`} />
                    <Key lines={lines} />
                    {withSource && srcIds.length > books.length && <p className="text-3xs text-fg-5">{srcIds.length - books.length} multi-leg strateg{srcIds.length - books.length === 1 ? 'y has' : 'ies have'} no {mode} trade closed in this window, so no line.</p>}
                </div>
            )}
            <DataTable dense rows={shown} empty="No leg-stop buy yet" columns={[
                { key: 'tag', header: <span title={`Tick up to ${MAX_LINES} to draw them`}>Chart</span>, render: (x) => {
                    const on = x.id in slots && !!x.r;
                    return (
                        <label className="inline-flex items-center gap-1.5" title={!x.r ? 'Nothing to draw yet' : !on && full ? `${MAX_LINES} lines are drawn: untick one first` : 'Draw it'}>
                            <input type="checkbox" aria-label={`Draw ${x.s.name}`} checked={on} disabled={!x.r || (!on && full)} onChange={() => setPicked((p) => ({ ...p, [mode]: toggleSlot(slots, x.id) }))} />
                            {on ? <Tag slot={slots[x.id]} colors={colors} /> : <span className="w-4" />}
                        </label>
                    );
                } },
                { key: 'name', header: 'Strategy', render: (x) => (
                    <span className="inline-flex flex-col whitespace-normal min-w-[14rem]">
                        <Link className="text-fg-2 hover:text-primary-ink" to={strategyDetailHref({ symbol: x.s.symbol, deploymentId: x.id, strategyName: x.s.strategyName, label: x.s.name })}>{x.s.name}</Link>
                        <span className="text-3xs text-fg-5">sells {x.s.settings.sells}{x.s.isActive ? '' : ' · off'}{x.s.mode === 'LIVE' ? ' · LIVE now' : ''}</span>
                    </span>
                ) },
                { key: 'n', header: 'Buys', align: 'right', render: (x) => (x.r ? <span title={`${x.r.days} days`}>{x.r.n}</span> : <span className="text-fg-5">0</span>) },
                { key: 'win', header: 'Win', align: 'right', render: (x) => (x.r ? `${Math.round((x.r.win || 0) * 100)}%` : '—') },
                { key: 'avg', header: '₹ a buy', align: 'right', render: (x) => <Money v={x.r?.avg} /> },
                { key: 'total', header: 'Total', align: 'right', render: (x) => <Money v={x.r?.total} /> },
                { key: 'halves', header: <span title="Its days cut in two: a result that works in only one half is probably luck">1st / 2nd half</span>, align: 'right', render: (x) => (x.r?.A?.n && x.r?.B?.n ? <><Money v={x.r.A.avg} /> / <Money v={x.r.B.avg} /></> : <span className="text-fg-5">—</span>) },
                { key: 'pf', header: <span title="Money won ÷ money lost. Above 1 makes money">Profit factor</span>, align: 'right', render: (x) => pfWords(x.r?.pf) },
                { key: 'dd', header: <span title="The biggest fall from a high, day by day">Deepest fall</span>, align: 'right', render: (x) => <Money v={x.r ? x.r.drawdown : null} /> },
                { key: 'worst', header: 'Worst day', align: 'right', render: (x) => (x.r?.worstDay ? <span title={istDayLabel(x.r.worstDay.day)}><Money v={x.r.worstDay.net} /></span> : <span className="text-fg-5">—</span>) },
                { key: 'verdict', header: 'Verdict', render: (x) => (x.r ? <VerdictChip v={x.r.verdict} /> : <Chip tone="muted">No {mode} buys</Chip>) },
                { key: 'past', header: <span title="The past-data study over every strategy, one lot, the same way of selling">Past data, ₹ a buy</span>, align: 'right', render: (x) => { const w = evidenceWords(x.s.evidence?.study); return w ? <span title={`${w.head}${w.tail ? `. ${w.tail}` : ''}`}><Money v={w.avg} /></span> : <span className="text-fg-5" title="This way of selling is not in the last study">—</span>; } },
                { key: 'booked', header: <span title="What it really booked, at the lots it traded">Booked</span>, align: 'right', render: (x) => <Money v={x.r?.booked} /> },
            ]} />
            {anyTraded && <p className="text-3xs text-fg-5">Every ₹ is for one lot, after charges, except “Booked”. A strategy with under {minN} buys is listed after the others: that few is mostly luck. “Past data” is a study, not this strategy&apos;s own trades.</p>}
        </div>
    );
}
