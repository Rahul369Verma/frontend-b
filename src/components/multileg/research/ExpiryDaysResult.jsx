/**
 * Research → "Each day before expiry on its own" (user, 25-Dec-2026: "analyze each day separately … find best timings and
 * the best conditions and the best SLs for each day"). First whether using it helps: the ways to use it against today's
 * settings, on the days after the ones they were chosen on, and again with the choice made up to other dates. Then each
 * day: today's settings, every entry time, stop and target, and the conditions known at the entry, on both windows.
 *
 * The day tables are large (~0.5 MB), so the list leaves them out and this reads them when "Day by day" is opened.
 * Nothing here changes a deployment: the Builder's "Settings by day to expiry" is where a person applies it.
 */
import React, { useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../../config/api.js';
import { DataTable, StatTile, StatRow, Chip, Segmented, Spinner, StatusBadge } from '../../viz/primitives';
import { VERDICT_LEVEL, verdictText } from '../researchModel.js';
import { Fold, Tone, signed, day } from './parts.jsx';
import { AXES, wayShort, comboText, groupNames, dayRows, axisRows, settingsRows } from './expiryDaysModel.js';

const tone = (v) => (v > 0 ? 'positive' : v < 0 ? 'negative' : 'neutral');
const upper = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
/** "+₹5,000 · 40 days · t 2.1" */
const Stat = ({ s }) => (s && s.n ? <span title={`${s.won}% of ${s.n} days won; mean ${signed(s.avg)}`}><Tone v={s.net} /> <span className="text-fg-5">· {s.n}{s.t != null ? ` · t ${s.t}` : ''}</span></span> : <span className="text-fg-5">—</span>);
const Avg = ({ s }) => (s && s.n ? <Tone v={s.avg} /> : <span className="text-fg-5">—</span>);

function DayDetail({ row, live }) {
    return (
        <div className="space-y-2" data-testid="expiry-days-detail">
            <p className="text-2xs text-fg-4">
                <span className="text-fg-2">{upper(row.label)}.</span> Mean ₹ a day for each value, the other settings as today&apos;s.
                {row.pick && <> Best together on the chosen days: {comboText(row.pick)} (<Tone v={row.pick.chosen.net} />, then <Tone v={row.pick.judged.net} /> later{row.pick.judgedRankPct != null ? `, better than ${row.pick.judgedRankPct}% of all combinations there` : ''}).</>}
                {row.carries != null && <> What was good stayed good: {row.carries} (1 = the same order later, 0 or less = chance).</>}
            </p>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                {AXES.map((a) => (
                    <DataTable key={a.key} dense
                        columns={[
                            { key: 'value', header: a.title, render: (x) => <span>{a.text(x.value)}{x.today && <> <Chip tone="muted">today</Chip></>}{x.best && <> <Chip tone="info">best chosen</Chip></>}{x.held != null && <span className={x.held ? 'text-success' : 'text-warning'}> {x.held ? 'held later' : 'did not hold'}</span>}</span> },
                            { key: 'c', header: 'Chosen on', align: 'right', render: (x) => <Avg s={x.chosen} /> },
                            { key: 'j', header: 'Judged on', align: 'right', render: (x) => <Avg s={x.judged} /> },
                        ]}
                        rows={axisRows(row, a.key, live).map((x) => ({ ...x, _key: String(x.value) }))} />
                ))}
            </div>
            <DataTable dense
                columns={[
                    { key: 'label', header: "Condition at the entry (today's settings)" },
                    { key: 'name', header: 'Third', render: (x) => `${x.name}${x.cut}` },
                    { key: 'c', header: 'Chosen on', align: 'right', render: (x) => <Avg s={x.chosen} /> },
                    { key: 'j', header: 'Judged on', align: 'right', render: (x) => <Avg s={x.judged} /> },
                ]}
                rows={row.conditions.flatMap((c) => (c.thirds || []).map((t, i) => ({ ...t, label: i ? '' : c.label, cut: i === 0 ? ` (under ${c.cuts[0]}${c.unit})` : i === 2 ? ` (${c.cuts[1]}${c.unit} or more)` : '', _key: `${c.key}-${t.name}` })))}
                empty="Too few chosen days to cut in three." />
        </div>
    );
}

export default function ExpiryDaysResult({ r, experimentKey }) {
    const P = r.settings || {}, w = r.window || {};
    const [full, setFull] = useState(null);        // the result with its day tables, read when they are opened
    const [err, setErr] = useState(null);
    const [name, setName] = useState(P.structure);
    const [group, setGroup] = useState(null);
    const [opened, setOpened] = useState(null);
    const structures = r.structures || [];
    const S = structures.find((s) => s.name === name) || structures[0];
    const main = (r.verdicts || []).find((v) => v.way === P.judge), j = main?.judged || {};
    const source = r.tablesLeftOut ? full : r;
    const T = (source?.structures || []).find((s) => s.name === S?.name);
    const groups = groupNames(T), g = groups.includes(group) ? group : groups[0];
    const rows = dayRows(T, g), row = rows.find((x) => x.days === opened) || rows[0];
    const load = () => {
        if (!r.tablesLeftOut || (full && full.chosenTo === r.chosenTo && full.window?.to === r.window?.to)) return;
        setErr(null);
        axios.get(`${API_URL}/research/experiments/${encodeURIComponent(experimentKey)}`, { timeout: 30000 })
            .then((x) => setFull(x.data?.result || null)).catch((e) => setErr(e?.response?.data?.error || e.message));
    };
    if (!S) return <p className="text-xs text-fg-5">The run kept no structure.</p>;
    const verdictOf = (key) => (S.name === P.structure ? (r.verdicts || []).find((v) => v.way === key) : null);
    return (
        <div className="space-y-3" data-testid="expiry-days-result">
            <p className="text-xs text-fg-4">
                {w.days ?? 0} index-days ({(P.indices || []).join(', ')}), {day(w.from)} → {day(w.to)}, on the REAL 1-minute prices of the contract the engine picks that day, at every one of {r.combinations} settings
                (entry time × leg stop × structure stop × target) · {P.lots} lot{P.lots === 1 ? '' : 's'}, after charges and the measured spread{w.skipped ? ` · ${w.skipped} left out (listed below with the reason)` : ''}. Today&apos;s settings: {comboText(P.live)}.
            </p>
            <StatRow cols={5}>
                <StatTile label="Judged index-days" value={j.days ?? 0} hint={j.minDays ? `${j.minDays} needed for a verdict` : undefined} />
                <StatTile label={wayShort(main)} value={signed(j.ruleNet)} tone={tone(j.ruleNet)} hint={`${P.structure}, on days it never saw`} />
                <StatTile label="Today's settings, every day" value={signed(j.baseNet)} tone={tone(j.baseNet)} />
                <StatTile label="Difference" value={signed(j.diff)} tone={tone(j.diff)} />
                <StatTile label="Days better / worse" value={`${j.won ?? 0} / ${j.lost ?? 0}`} hint={j.same ? `${j.same} the same` : undefined} />
            </StatRow>
            {structures.length > 1 && <Segmented size="sm" value={S.name} onChange={setName} options={structures.map((s) => ({ v: s.name, label: upper(s.name) }))} />}
            <Fold title="Ways to use it" hint="the same index-days in every row; the judged ones are after the days the choice was made on" open testId="expiry-days-ways">
                <DataTable dense
                    columns={[
                        { key: 'label', header: 'Way', render: (x) => <span>{upper(x.label)}{x.key === P.judge && S.name === P.structure && <> <Chip tone="info">the verdict</Chip></>}</span> },
                        { key: 'c', header: 'Chosen on · trades', align: 'right', render: (x) => <Stat s={x.chosen} /> },
                        { key: 'j', header: 'Judged on · trades', align: 'right', render: (x) => <Stat s={x.judged} /> },
                        { key: 'v', header: "Against today's", render: (x) => (x.v ? <span><StatusBadge level={VERDICT_LEVEL[x.v.judged.verdict] || 'info'}>{verdictText(x.v.judged.verdict)}</StatusBadge> <Tone v={x.v.judged.diff} /></span> : '—') },
                    ]}
                    rows={(S.ways || []).map((x) => ({ ...x, v: verdictOf(x.key), _key: x.key }))} />
            </Fold>
            <Fold title="Chosen up to other dates" hint="a way that wins at one date only was luck; t of about 2 or more is unlikely to be chance" testId="expiry-days-cuts">
                <DataTable dense
                    columns={[
                        { key: 'cut', header: 'Chosen up to', render: (x) => day(x.cut) },
                        { key: 'n', header: 'Index-days before / after', align: 'right', render: (x) => `${x.chosen} / ${x.judged}` },
                        ...(r.verdicts || []).map((v) => ({
                            key: v.way, header: `${wayShort(v)}, − today's`, align: 'right',
                            render: (x) => { const c = (x.ways || []).find((y) => y.key === v.way); return c ? <span><Tone v={c.diff} /> <span className="text-fg-5">t {c.t ?? '—'}</span></span> : <span className="text-fg-5" title={x.why}>too few days</span>; },
                        })),
                    ]}
                    rows={(S.cuts || []).map((x) => ({ ...x, _key: x.cut }))} empty="No other date was asked." />
            </Fold>
            <Fold title="Day by day" hint="each day to expiry on its own: timings, stops, targets, conditions" testId="expiry-days-tables" onOpen={load}>
                {!T && !err && <Spinner size="xs" label="Reading the day tables…" />}
                {err && <p className="text-2xs text-danger" role="alert">The day tables could not be read: {err}</p>}
                {T && (
                    <>
                        <div className="flex flex-wrap gap-1" role="group" aria-label="Contracts or index">
                            {groups.map((x) => <button key={x} type="button" aria-pressed={x === g} onClick={() => setGroup(x)} className={`px-2 py-0.5 rounded border text-2xs ${x === g ? 'bg-primary/20 border-primary text-primary-ink' : 'bg-slate-800 border-line text-fg-4'}`}>{upper(x)}</button>)}
                        </div>
                        <DataTable dense
                            columns={[
                                { key: 'label', header: 'Entered', render: (x) => <button type="button" aria-pressed={x.days === row?.days} onClick={() => setOpened(x.days)} className={`underline-offset-2 hover:underline ${x.days === row?.days ? 'text-primary-ink' : 'text-fg-3'}`}>{upper(x.label)}</button> },
                                { key: 'c', header: "Today's settings: chosen on · days", align: 'right', render: (x) => <Stat s={x.live.chosen} /> },
                                { key: 'j', header: 'judged on · days', align: 'right', render: (x) => <Stat s={x.live.judged} /> },
                                { key: 'p', header: "The day's own best on the chosen days", render: (x) => comboText(x.pick) },
                                { key: 'pj', header: 'judged on · days', align: 'right', render: (x) => <Stat s={x.pick?.judged} /> },
                            ]}
                            rows={rows.map((x) => ({ ...x, _key: x.days }))} empty="No day of this group could be priced." />
                        {row && <DayDetail row={row} live={P.live} />}
                    </>
                )}
            </Fold>
            <Fold title={`Left out: ${w.skipped ?? 0}`} hint="each with its reason; none is priced by a model" testId="expiry-days-skipped">
                <DataTable dense maxHeight={260}
                    columns={[{ key: 'u', header: 'Index' }, { key: 'why', header: 'Reason' }, { key: 'n', header: 'Times', align: 'right' }, { key: 'example', header: 'Example', render: (x) => <span className="text-fg-5">{x.example}</span> }]}
                    rows={(r.skipped || []).map((x, i) => ({ ...x, _key: `${x.u}-${i}` }))} empty="Nothing left out." />
                <p className="text-3xs text-fg-5">Measured: {(r.coverage || []).map((c) => `${c.u} ${c.days} day(s) ${day(c.first)} → ${day(c.last)}`).join(' · ')}.</p>
            </Fold>
            <div className="flex flex-wrap gap-1 text-3xs" data-testid="expiry-days-settings">
                <span className="text-fg-5">Ran with:</span>
                {settingsRows(P, r.defaults).map((x) => <Chip key={x.key} tone={x.yours ? 'info' : 'muted'} title={x.yours ? 'set by this experiment' : 'the server\'s default'}>{x.label} {x.value} · {x.yours ? 'yours' : 'default'}</Chip>)}
            </div>
        </div>
    );
}
