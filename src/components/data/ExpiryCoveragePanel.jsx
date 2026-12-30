/**
 * Data Manager → "Did the latest expiries arrive whole?" (25-Dec-2026, GET /api/data/expiries, backend
 * src/domain/data/expiryCoverage.js). Per index and expiry: how many contracts' prices reach the expiry day, at 1 minute
 * and at 5 seconds, and what happens to the rest. Below it, the contracts Fyers answered with an error of its own.
 * The rule is the download jobs' own; this page only shows it.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { CalendarCheck2 } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Card, Segmented } from '../viz/primitives.jsx';
import { istDateTime, istDayLabel, num, useChartTheme } from '../viz/tokens.js';
import useRemWidth from '../../hooks/useRemWidth.js';
import { plainDay } from './coverageModel.js';

const WIDE_REM = 52;
const DAYS = [{ v: 14, label: '2 weeks' }, { v: 45, label: '45 days' }, { v: 120, label: '4 months' }];

/** Contracts that reach the expiry day, as a filled share of all. The words beside it carry the numbers. */
function Meter({ s, ct }) {
    const pct = s.total ? (s.whole / s.total) * 100 : 0;
    return (
        <span aria-hidden="true" className="block h-1.5 w-full max-w-40 rounded-full overflow-hidden border border-line-2">
            <span className="block h-full" style={{ width: `${pct}%`, background: ct.categorical[0] }} />
        </span>
    );
}

function missingText(s) {
    const bits = [s.short ? `${num(s.short, 0)} stop earlier` : null, s.empty ? `${num(s.empty, 0)} empty` : null, s.absent ? `${num(s.absent, 0)} not asked for${s.next.state === 'final' ? '' : ' yet'}` : null].filter(Boolean);
    return bits.join(', ');
}

function StoreCell({ s, ct, label, error }) {
    if (!s) return <p className={`text-2xs ${error ? 'text-danger' : 'text-fg-5'}`}>{label}{error ? 'could not be read' : 'nothing saved'}</p>;
    const missing = missingText(s);
    return (
        <div>
            <p className="text-xs text-fg-2 tabular-nums">{label}{s.whole === s.total ? `All ${num(s.total, 0)}` : `${num(s.whole, 0)} of ${num(s.total, 0)}`}</p>
            <Meter s={s} ct={ct} />
            {missing && <p className="text-2xs text-fg-4 mt-0.5">{missing}</p>}
        </div>
    );
}

/** What happens next, once when both stores say the same. */
function Next({ r }) {
    const m = r.minute && r.minute.next, s = r.seconds && r.seconds.next;
    if (m && s && m.text === s.text) return <p className="text-2xs text-fg-3">{m.text}</p>;
    return (
        <>
            {m && <p className="text-2xs text-fg-3">{s ? '1 minute: ' : ''}{m.text}</p>}
            {s && <p className="text-2xs text-fg-3">{m ? '5 seconds: ' : ''}{s.text}</p>}
        </>
    );
}

function Failures({ list }) {
    if (!list || !list.length) return null;
    const what = { future: 'futures', option: 'options', stock: 'shares', spot: 'index prices' };
    const n = list.reduce((a, x) => a + x.count, 0);
    return (
        <section className="mt-5" data-testid="expiry-failures">
            <h3 className="text-sm font-semibold text-fg-2">Contracts Fyers answered with an error ({num(n, 0)})</h3>
            <ul className="mt-1 divide-y divide-line-0">
                {list.map((x) => (
                    <li key={`${x.u}${x.kind}${x.error.code}${x.state}`} className="py-1.5">
                        <p className="text-xs text-fg-2">{num(x.count, 0)} {x.u} {what[x.kind] || x.kind}{x.from ? `, expiries ${plainDay(x.from)}${x.to !== x.from ? ` to ${plainDay(x.to)}` : ''}` : ''}</p>
                        <p className="text-2xs text-fg-4">{x.error.plain.charAt(0).toUpperCase() + x.error.plain.slice(1)}{x.error.code != null ? ` (its code ${x.error.code}: “${x.error.message}”)` : ''}. {x.next}</p>
                        <p className="text-2xs text-fg-5 break-all">For example {x.examples.join(', ')}</p>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export default function ExpiryCoveragePanel() {
    const ref = useRef(null);
    const rem = useRemWidth(ref);
    const wide = rem == null ? true : rem >= WIDE_REM;
    const ct = useChartTheme();
    const [days, setDays] = useState(45);
    const [show, setShow] = useState('all');
    const [st, setSt] = useState({ data: null, err: null, loading: true });
    const asked = useRef(0);        // only the last question's answer counts: a slow one for another span can arrive after it
    const load = useCallback((d, refresh = false) => {
        const mine = ++asked.current, put = (next) => { if (mine === asked.current) setSt(next); };
        return axios.get(`${API_URL}/data/expiries?days=${d}${refresh ? '&refresh=1' : ''}`, { timeout: 60000 })
            .then((r) => put(r.data && Array.isArray(r.data.rows) ? { data: r.data, err: null, loading: false } : { data: null, err: 'old', loading: false }))
            .catch((e) => put((s) => ({ data: s.data, err: e.response?.status === 404 ? 'old' : e.response?.data?.error || e.message, loading: false })));
    }, []);
    useEffect(() => { load(days); }, [load, days]);
    const d = st.data;
    const rows = d ? d.rows.filter((r) => show === 'all' || r.gap) : [];
    const summary = d ? (d.gaps ? `${d.gaps} of ${d.rows.length} expiries miss prices for their last day` : `all ${d.rows.length} expiries arrived whole`) : null;
    return (
        <Card ref={ref} variant="panel" className="mb-8" title="Did the latest expiries arrive whole?" icon={CalendarCheck2} docs="data-manager#expiries" summary={summary}
            right={(
                <button type="button" onClick={() => { setSt((s) => ({ ...s, loading: true })); load(days, true); }} disabled={st.loading}
                    className="text-xs px-3 py-1.5 rounded border border-line text-fg-3 disabled:opacity-40">{st.loading ? 'Reading…' : 'Read again'}</button>
            )}>
            <div data-testid="expiry-coverage">
                {st.err === 'old' && <p className="text-xs text-fg-3">This check needs a newer version of this server than the one running. Deploy it (or restart it on dev) to see it.</p>}
                {st.err && st.err !== 'old' && <p className="text-xs text-danger mb-2">Could not read it: {st.err}</p>}
                {!d && st.loading && <p className="text-xs text-fg-5">Reading the stored contracts…</p>}
                {d && (
                    <>
                        <p className="text-xs text-fg-3 max-w-3xl">
                            An option is whole when its stored prices reach its expiry day. {d.gaps
                                ? <>In the last {d.days} days, <strong className="font-semibold text-fg">{d.gaps} of {d.rows.length} expiries</strong> miss that day for more than {Math.round((1 - d.gapShare) * 100)}% of their contracts.</>
                                : `In the last ${d.days} days all ${d.rows.length} expiries arrived whole.`}
                        </p>
                        {d.collector && !d.collector.asksAgain && (
                            <p className="mt-2 rounded border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-fg-2 max-w-3xl" role="note" data-testid="older-collector">
                                <span aria-hidden="true" className="text-warning">▲ </span>{d.collector.why} Deploying the current version repairs what can still be repaired; each expiry can be asked for while the Prime plan lasts.
                            </p>
                        )}
                        {d.secondsError && <p className="mt-2 text-2xs text-danger">The 5-second prices could not be read: {d.secondsError}</p>}
                        <div className="flex flex-wrap gap-3 my-3">
                            <Segmented options={[{ v: 'all', label: `All ${d.rows.length}` }, { v: 'gaps', label: `Missing their last day (${d.gaps})` }]} value={show} onChange={setShow} />
                            <Segmented options={DAYS} value={days} onChange={(v) => { setSt((s) => ({ ...s, loading: true })); setDays(v); }} />
                        </div>
                        {rows.length === 0 ? <p className="text-xs text-fg-4">{show === 'gaps' ? 'None: every expiry in this range arrived whole.' : 'No expiry in this range.'}</p> : wide ? (
                            <table className="w-full text-left">
                                <thead>
                                    <tr className="text-2xs text-fg-5 border-b border-line">
                                        <th className="font-medium py-1.5 pr-3 w-[17%]">Expiry</th>
                                        <th className="font-medium py-1.5 px-2 w-[20%]">Reach that day at 1 minute</th>
                                        <th className="font-medium py-1.5 px-2 w-[20%]">Reach that day at 5 seconds</th>
                                        <th className="font-medium py-1.5 pl-2">What happens next</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((r) => (
                                        <tr key={`${r.expiry}${r.u}`} className="border-b border-line-0 align-top" data-testid="expiry-row">
                                            <td className="py-2 pr-3"><span className="block text-xs font-medium text-fg-2">{r.u}</span><span className="block text-2xs text-fg-5">{istDayLabel(r.expiry)}</span></td>
                                            <td className="py-2 px-2"><StoreCell s={r.minute} ct={ct} label="" /></td>
                                            <td className="py-2 px-2"><StoreCell s={r.seconds} ct={ct} label="" error={d.secondsError} />{r.further > 0 && <p className="text-2xs text-fg-5">{num(r.further, 0)} strikes farther out are not checked here</p>}</td>
                                            <td className="py-2 pl-2"><Next r={r} /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        ) : (
                            <ul className="divide-y divide-line-0">
                                {rows.map((r) => (
                                    <li key={`${r.expiry}${r.u}`} className="py-2" data-testid="expiry-row">
                                        <p className="text-xs"><span className="font-medium text-fg-2">{r.u}</span> <span className="text-2xs text-fg-5">{istDayLabel(r.expiry)}</span></p>
                                        <div className="grid grid-cols-2 gap-3 my-1"><StoreCell s={r.minute} ct={ct} label="1 minute: " /><StoreCell s={r.seconds} ct={ct} label="5 seconds: " error={d.secondsError} /></div>
                                        <Next r={r} />
                                    </li>
                                ))}
                            </ul>
                        )}
                        <Failures list={d.failures} />
                        <p className="mt-3 text-2xs text-fg-5">
                            Read {istDateTime(d.generatedAt)}{d.cached ? ' (saved copy, up to 10 minutes old)' : ''}. An expired contract is asked for again for {d.settings.expiredGraceDays} days after its expiry; change that under “Where market data lives”.
                        </p>
                    </>
                )}
            </div>
        </Card>
    );
}
