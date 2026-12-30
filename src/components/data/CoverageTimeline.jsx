/**
 * "Which prices, how fine, from when" on one time axis (25-Dec-2026; user: "build everything and show everything on
 * UI"). One track per price history: its length is the time we hold, its stripes how fine it is (solid = every change,
 * wider apart = further apart in time), with what each record holds beside it. Point at a day, or pick one, to read the
 * finest prices stored for it. A track opens into its instruments. The tables under it keep every number.
 *
 * Data: GET /api/data/inventory → timeline {families, steps, fields} + the datasets' family / step / fields.
 */
import React, { useMemo, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Segmented } from '../viz/primitives.jsx';
import { num, useChartTheme } from '../viz/tokens.js';
import { bytes } from './inventoryFormat.js';
import { RANGES, dayAt, dayOf, familiesOf, finestOn, placeBar, plainDay, spanOf, spanText, textureOf, ticksOf } from './coverageModel.js';

const COLS = 'grid grid-cols-[13rem_minmax(12rem,1fr)_15.5rem_7.5rem] gap-x-4';
const PARTS_SHOWN = 8;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function Swatch({ step, color }) {
    return <span aria-hidden="true" className="inline-block h-2.5 w-8 rounded-[2px]" style={{ background: textureOf(step, color) }} />;
}

/** One bar on the axis. `faint` = an instrument inside an opened track. */
function Bar({ first, last, span, step, color, thin = false, title }) {
    const p = placeBar(first, last, span);
    if (!p) return null;
    return (
        <span title={title} className={`absolute top-0 ${thin ? 'h-1.5' : 'h-3'} ${p.cut ? 'rounded-r-[3px]' : 'rounded-[3px]'}`}
            style={{ left: `${p.left}%`, width: `max(${p.width}%, 5px)`, maxWidth: `${100 - p.left}%`, background: textureOf(step, color), opacity: thin ? 0.75 : 1 }} />
    );
}

/** The words under a bar: they start where it starts, or end at the axis' end when it starts late. */
function Dates({ first, last, basis, span, ct }) {
    const p = placeBar(first, last, span);
    if (!p) return <span className="text-2xs text-fg-5">{spanText(first, last, basis)}, before this range</span>;
    return p.left > 55
        ? <span className="block text-right text-2xs text-fg-4"><span style={{ background: ct.surface }}>{spanText(first, last, basis)}</span></span>
        : <span className="block text-2xs text-fg-4 whitespace-nowrap" style={{ marginLeft: `${p.left}%` }}><span className="pr-1" style={{ background: ct.surface }}>{spanText(first, last, basis)}</span></span>;
}

function Grid({ ticks, mark }) {
    return (
        <span aria-hidden="true" className="absolute inset-0 pointer-events-none">
            {ticks.map((t) => <span key={t.day} className="absolute inset-y-0 w-px bg-line-0" style={{ left: `${t.at}%` }} />)}
            {mark != null && <span className="absolute inset-y-0 w-px bg-fg-3" style={{ left: `${mark}%` }} />}
        </span>
    );
}

function Fields({ all, has, wide }) {
    if (!wide) return <span className="block text-2xs text-fg-5">{all.filter((f) => has.has(f.key)).map((f) => f.label).join(', ')}</span>;
    return (
        <span className="grid grid-cols-5">
            {all.map((f) => (
                <span key={f.key} className="flex justify-center pt-0.5">
                    <span className="sr-only">{f.label}: {has.has(f.key) ? 'yes' : 'no'}</span>
                    <span aria-hidden="true" className={has.has(f.key) ? 'h-2 w-2 mt-0.5 rounded-full bg-fg-2' : 'h-px w-2 mt-2 bg-line-2'} />
                </span>
            ))}
        </span>
    );
}

const amount = (d) => (d.rows != null ? `${num(d.rows, 0)} ${d.unit || ''}`.trim() : null);

function PartTracks({ r, span, ct, wide }) {
    const [all, setAll] = useState(false);
    const parts = r.d.parts || [];
    const shown = all ? parts : parts.slice(0, PARTS_SHOWN);
    return (
        <ul className="pb-2 space-y-1" data-testid={`coverage-parts-${r.key}`}>
            {shown.map((p) => {
                const first = dayOf(p.first), last = dayOf(p.last);
                return (
                    <li key={p.name || 'all'} className={wide ? COLS : 'grid grid-cols-[7rem_1fr] gap-x-3'}>
                        <span className={`text-2xs text-fg-3 ${wide ? 'pl-5' : 'pl-3'} truncate`} title={p.name || undefined}>{p.name || 'All'}</span>
                        <span className="relative block h-1.5 mt-1 min-w-0">
                            <Bar first={first} last={last} span={span} step={r.step.key} color={ct.categorical[0]} thin title={spanText(first, last, r.d.basis)} />
                        </span>
                        <span className={`text-2xs text-fg-4 ${wide ? 'col-span-2' : 'col-span-2 pl-3'}`}>
                            {first ? spanText(first, last, r.d.basis) : null}{first && (p.rows != null || p.note) ? '. ' : ''}
                            {p.rows != null && first ? `${num(p.rows, 0)}${r.d.unit ? ` ${r.d.unit}` : ''}` : ''}{p.note ? `${p.rows != null && first ? '; ' : ''}${p.note}` : ''}
                        </span>
                    </li>
                );
            })}
            {parts.length > PARTS_SHOWN && (
                <li className={wide ? 'pl-5' : 'pl-3'}>
                    <button type="button" onClick={() => setAll(!all)} className="text-2xs text-primary-ink hover:underline">{all ? 'Show fewer' : `Show all ${parts.length}`}</button>
                </li>
            )}
        </ul>
    );
}

function Track({ r, span, ticks, ct, wide, fields, mark }) {
    const [open, setOpen] = useState(false);
    const parts = (r.d.parts || []).length;
    const can = r.state !== 'error' && parts > 0;
    const name = (
        <>
            <span className="block text-xs font-medium text-fg-2">{r.step.label}</span>
            <span className="block text-2xs text-fg-5">{r.short}</span>
        </>
    );
    const head = can ? (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${r.name}: ${open ? 'hide' : 'show'} each instrument`}
            className="flex items-start gap-1 text-left rounded hover:text-primary-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
            <ChevronRight aria-hidden="true" className={`w-4 h-4 mt-px shrink-0 text-fg-5 transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} />
            <span>{name}</span>
        </button>
    ) : <span className="block pl-5">{name}</span>;
    const track = r.state === 'ok' ? (
        <>
            <span className="relative block h-3"><Bar first={r.first} last={r.last} span={span} step={r.step.key} color={ct.categorical[0]} title={`${r.name}: ${spanText(r.first, r.last, r.d.basis)}`} /></span>
            <Dates first={r.first} last={r.last} basis={r.d.basis} span={span} ct={ct} />
        </>
    ) : (
        <span className={`block rounded border border-dashed px-2 py-1 text-2xs ${r.state === 'error' ? 'border-danger/50 text-danger' : 'border-line-2 text-fg-4 bg-surface'}`}>{r.text}</span>
    );
    const size = r.state === 'ok' ? (
        <span className="text-right">
            <span className="block text-2xs tabular-nums text-fg-2">{amount(r.d)}</span>
            {r.d.sizeBytes ? <span className="block text-2xs tabular-nums text-fg-5">{bytes(r.d.sizeBytes)}</span> : null}
        </span>
    ) : <span />;
    return (
        <li data-testid={`coverage-${r.key}`}>
            {wide ? (
                <div className={`${COLS} items-start`}>
                    <div className="py-1.5">{head}</div>
                    <div className="relative self-stretch py-2 min-w-0" data-track=""><Grid ticks={ticks} mark={mark} /><span className="relative block">{track}</span></div>
                    <div className="py-2"><Fields all={fields} has={r.fields} wide /></div>
                    <div className="py-1.5">{size}</div>
                </div>
            ) : (
                <div className="py-2">
                    <div className="flex items-start justify-between gap-3">{head}{size}</div>
                    <div className="relative my-1 min-w-0" data-track="">{track}</div>
                    <Fields all={fields} has={r.fields} wide={false} />
                </div>
            )}
            {open && can && <PartTracks r={r} span={span} ct={ct} wide={wide} />}
        </li>
    );
}

/** What the picked day has, one phrase a family: "Index options every 5 seconds". */
function DayAnswer({ families, day }) {
    const found = finestOn(families, day);
    const words = (r) => (r.step.key === 'tick' ? 'every tick' : r.step.key === '1d' ? 'daily' : `every ${r.step.label.replace(/^1 /, '')}`);
    const has = found.filter((x) => x.row), none = found.filter((x) => !x.row);
    return (
        <p className="text-xs text-fg-2" data-testid="coverage-day" aria-live="polite">
            {has.length > 0 ? `${cap(has.map((x) => `${x.title.toLowerCase().replace(/^mcx/, 'MCX').replace(/^nse/, 'NSE')} ${words(x.row)}`).join(', '))}.` : 'Nothing is stored for this day.'}
            {has.length > 0 && none.length > 0 && <span className="text-fg-5"> Nothing for {none.map((x) => x.title.toLowerCase().replace(/^mcx/, 'MCX').replace(/^nse/, 'NSE')).join(', ')}.</span>}
        </p>
    );
}

export default function CoverageTimeline({ data, wide = true, today = dayOf(new Date()) }) {
    const ct = useChartTheme();
    const box = useRef(null);
    const [range, setRange] = useState('all');
    const [picked, setPicked] = useState('');      // the day kept (the date box, or a click)
    const [hover, setHover] = useState(null);      // the day under the pointer
    const families = useMemo(() => familiesOf(data), [data]);
    if (!families) {
        return (
            <p className="mb-4 rounded border border-dashed border-line-2 px-3 py-2 text-xs text-fg-3" data-testid="coverage-old-server">
                The timeline of what we have needs a newer version of this server than the one running. Deploy it (or restart it on dev) and measure again.
            </p>
        );
    }
    const span = spanOf(families, range, today);
    const ticks = ticksOf(span);
    const day = hover || picked || null;
    const width = span.to + 1 - span.from;
    const mark = day ? ((Date.parse(`${day}T00:00:00Z`) / 86400e3 + 0.5 - span.from) / width) * 100 : null;
    const at = (e) => {
        const t = e.target.closest ? e.target.closest('[data-track]') : null;
        if (!t) return null;
        const b = t.getBoundingClientRect();
        if (!b.width) return null;
        const f = Math.min(0.9999, Math.max(0, (e.clientX - b.left) / b.width));
        return dayAt(Math.floor(span.from + f * width));
    };
    const steps = data.timeline.steps, fields = data.timeline.fields;
    const store = families.flatMap((f) => f.rows).find((r) => r.d.sizeNote);
    return (
        <section className="mb-5" data-testid="coverage-timeline" aria-label="Which prices we hold, how fine, and from when">
            <div className="flex items-end justify-between gap-x-6 gap-y-3 flex-wrap mb-3">
                <ul className="flex flex-wrap gap-x-4 gap-y-1.5" aria-label="How far apart the stored prices are">
                    {steps.map((s) => <li key={s.key} className="inline-flex items-center gap-1.5 text-2xs text-fg-3"><Swatch step={s.key} color={ct.categorical[0]} />{s.label}</li>)}
                </ul>
                <Segmented options={RANGES} value={range} onChange={setRange} />
            </div>
            <div className="flex items-baseline gap-x-3 gap-y-1 flex-wrap mb-2 min-h-[2.25rem]">
                <label className="inline-flex items-baseline gap-2 text-xs text-fg-3">
                    What do we have for
                    <input type="date" value={day || ''} max={today} onChange={(e) => setPicked(e.target.value)} aria-label="A day to look up"
                        className="bg-transparent border border-line rounded px-1.5 py-0.5 text-xs text-fg-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" />
                </label>
                {day ? <DayAnswer families={families} day={day} /> : <p className="text-xs text-fg-5">Pick a day{wide ? ', or point at one on the timeline' : ''}.</p>}
                {picked && <button type="button" onClick={() => setPicked('')} className="text-2xs text-primary-ink hover:underline">Clear {plainDay(picked)}</button>}
            </div>
            <div ref={box} onPointerMove={wide ? (e) => { const d = at(e); if (d !== hover) setHover(d); } : undefined} onPointerLeave={() => setHover(null)}
                onPointerDown={wide ? (e) => { const d = at(e); if (d) setPicked(d); } : undefined}>
                {wide && (
                    <div className={`${COLS} border-b border-line pb-1`}>
                        <span className="text-2xs text-fg-5">Prices</span>
                        <span className="relative h-4 text-2xs text-fg-5 tabular-nums">
                            {ticks.map((t) => (t.at < 97 ? <span key={t.day} className="absolute whitespace-nowrap" style={{ left: `${t.at}%` }}>{t.label}</span> : null))}
                        </span>
                        <span className="grid grid-cols-5 text-2xs text-fg-5 text-center">{fields.map((f) => <span key={f.key}>{f.label}</span>)}</span>
                        <span className="text-2xs text-fg-5 text-right">Stored</span>
                    </div>
                )}
                {!wide && <p className="flex justify-between text-2xs text-fg-5 tabular-nums"><span>{plainDay(dayAt(span.from))}</span><span>today</span></p>}
                {families.map((f) => (
                    <section key={f.key} className="border-b border-line-0 py-2 last:border-0">
                        <h3 className="text-xs font-semibold text-fg">{f.title}{f.note && <span className="ml-2 font-normal text-2xs text-fg-5">{f.note}</span>}</h3>
                        <ul>{f.rows.map((r) => <Track key={r.key} r={r} span={span} ticks={ticks} ct={ct} wide={wide} fields={fields} mark={mark} />)}</ul>
                    </section>
                ))}
            </div>
            {store && <p className="mt-2 text-2xs text-fg-5">Every 5-second row is {store.d.sizeNote}, kept on production.</p>}
        </section>
    );
}
