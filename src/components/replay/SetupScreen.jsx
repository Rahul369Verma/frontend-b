/** Where a practice session starts: the market, the day, the time; or one saved before. */
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Bot, History, Play, RefreshCw, Settings2, Trash2 } from 'lucide-react';
import { Card, EmptyState, PageHeader, Spinner, StatRow, StatTile, Tabs } from '../viz/primitives';
import { useConfirm } from '../confirmContext';
import useLocalStorage from '../../hooks/useLocalStorage';
import { api } from './api';
import DayPicker from './DayPicker';
import { DASH, inr, istDayLabel, istTime, upDown } from './fmt';

const TraderTab = lazy(() => import('./trader/TraderTab'));
const TABS = [{ id: 'you', label: 'Practise yourself', icon: Play }, { id: 'ai', label: 'AI trader', icon: Bot, hint: 'A learning program on this computer that practises past days by itself' }];

const TIMES = { index: ['09:15', '09:20', '09:30', '10:00', '11:00', '12:30', '14:00', '15:00'], mcx: ['09:00', '10:00', '14:00', '17:00', '18:00', '19:00', '20:30', '22:00'] };
const pill = (on) => `px-2.5 py-1.5 rounded border text-xs whitespace-nowrap ${on ? 'bg-primary/15 border-primary/40 text-primary-ink font-semibold' : 'border-line-2 text-fg-3 hover:text-fg hover:bg-card-2'}`;

/** The days of one market: null while they are read. Only the last question's answer counts: an earlier one can arrive after it. */
function useDays(u) {
    const [got, setGot] = useState({ u: null }), asked = useRef(0);
    const read = useCallback((fresh) => {
        const mine = ++asked.current, put = (d) => { if (mine === asked.current) setGot({ ...d, u }); };
        return api.days(u, fresh).then(put, (e) => put({ error: e.message }));
    }, [u]);
    useEffect(() => { if (u) read(false); }, [u, read]);
    return [got.u === u ? got : null, () => { setGot({ u: null }); read(true); }];
}

function Saved({ rows, total, error, onResume, onDelete, hideDate, busy }) {
    if (error) return <p className="text-xs text-danger">{error}</p>;
    if (!rows) return <Spinner />;
    if (!rows.length) return <EmptyState icon={History} title="No saved session yet">A session is saved by itself as soon as you place an order, write a note or set an alert.</EmptyState>;
    const done = rows.filter((r) => r.summary.trades > 0), sum = (f) => done.reduce((s, r) => s + (f(r) || 0), 0), n = sum((r) => r.summary.trades);
    return (<>
        <StatRow cols={3}>
            <StatTile label="Practice result" value={inr(sum((r) => r.summary.net), { sign: true })} tone={sum((r) => r.summary.net) >= 0 ? 'positive' : 'negative'} hint={`${done.length} session${done.length === 1 ? '' : 's'} with trades, after charges`} />
            <StatTile label="Winning trades" value={n ? `${Math.round((100 * sum((r) => r.summary.wins)) / n)}%` : DASH} hint={`${n} trades`} />
            <StatTile label="Sessions" value={total} hint={total > rows.length ? `the newest ${rows.length} are listed` : 'all listed'} />
        </StatRow>
        <div className="overflow-auto max-h-96 mt-3">
            <table className="w-full text-xs text-fg-3">
                <thead className="text-3xs uppercase text-fg-5 sticky top-0 bg-card"><tr className="border-b border-line-0"><th scope="col" className="text-left px-2 py-1">Session</th><th scope="col" className="text-right px-2">Trades</th><th scope="col" className="text-right px-2">Net</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{rows.map((r) => (
                    <tr key={r.id} className="border-b border-line-0/60">
                        <td className="px-2 py-1.5"><span className="text-fg font-medium">{r.name || r.u}</span>{r.name ? ` · ${r.u}` : ''}<span className="block text-2xs text-fg-5">{hideDate ? 'Date hidden' : istDayLabel(r.lastDay || r.day)} at {istTime(r.clockMs, { seconds: false })}{r.summary.open > 0 ? ` · ${r.summary.open} open` : ''}</span></td>
                        <td className="px-2 text-right tabular-nums">{r.summary.trades || 0}</td>
                        <td className={`px-2 text-right tabular-nums font-semibold ${upDown(r.summary.net)}`}>{r.summary.net == null ? DASH : inr(r.summary.net, { sign: true })}</td>
                        <td className="px-2 text-right whitespace-nowrap">
                            <button type="button" disabled={busy} onClick={() => onResume(r)} className="px-2 py-1 rounded border border-line-2 text-2xs text-fg-2 hover:bg-card-2 disabled:opacity-40">Go on</button>
                            <button type="button" disabled={busy} onClick={() => onDelete(r)} aria-label={`Delete the session ${r.name || `${r.u} ${r.day}`}`} title="Delete" className="ml-1 p-1 rounded text-fg-5 hover:text-danger"><Trash2 className="w-3.5 h-3.5 inline" aria-hidden="true" /></button>
                        </td>
                    </tr>
                ))}</tbody>
            </table>
        </div>
    </>);
}

/**
 * @param {function} onStart  ({ u, day, startMs }) · onResume(session row) · onWatch({ u, day, brain }): a day of the AI trader
 * @param {string} tab  'you' or 'ai'
 */
export default function SetupScreen({ tab, onTab, onWatch, ...rest }) {
    return (
        <div className="p-4 md:p-6 space-y-4 max-w-6xl mx-auto">
            <PageHeader icon={History} title="Replay Trading" docs="replay#start" subtitle="Practise on real market days. Pick a market, a day and a time: the prices, the option chain and the charts then move as they did, and you trade with practice money. Nothing here reaches a broker."
                actions={<button type="button" onClick={rest.onSettings} className="btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5"><Settings2 className="w-3.5 h-3.5" aria-hidden="true" />Settings</button>} />
            <Tabs tabs={TABS} value={tab} onChange={onTab} ariaLabel="Who practises" />
            {tab === 'ai' ? <Suspense fallback={<Spinner />}><TraderTab onWatch={onWatch} opening={rest.busy} /></Suspense> : <Yourself {...rest} />}
        </div>
    );
}

function Yourself({ prefs, onStart, onResume, busy }) {
    const [list, setList] = useState(null), [listError, setListError] = useState(null);
    const [last, setLast] = useLocalStorage('replay:last', { u: 'NIFTY', day: {} }, { validate: (v) => !!v && typeof v.u === 'string' && !!v.day });
    const [time, setTime] = useState(prefs.startTime.value), [secret, setSecret] = useState(null);       // secret: a day picked without showing its date
    const [saved, setSaved] = useState({ rows: null }), ask = useConfirm();
    useEffect(() => {
        let on = true;
        api.instruments().then((l) => { if (on) setList(l); }, (e) => { if (on) setListError(e.message); });
        api.sessions().then((d) => { if (on) setSaved({ rows: d.sessions || [], total: d.total || 0 }); }, (e) => { if (on) setSaved({ rows: null, error: e.message }); });
        return () => { on = false; };
    }, []);
    const x = (list || []).find((q) => q.u === last.u) || (list || [])[0] || null, u = x ? x.u : null;
    const [days, again] = useDays(u), hide = prefs.hideDate.value;
    const all = (days && days.days) || [], known = new Set(all.map((d) => d[0]));
    const day = secret && secret.u === u ? secret.day : u && known.has(last.day[u]) ? last.day[u] : all.length ? all[all.length - 1][0] : null, hidden = !!(secret && secret.u === u);
    const pick = (d) => { setSecret(null); setLast({ u, day: { ...last.day, [u]: d } }); };
    const random = (open) => { const d = open[Math.floor(Math.random() * open.length)][0]; if (hide) setSecret({ u, day: d }); else pick(d); };
    const start = () => onStart({ u, day, startMs: Date.parse(`${day}T${time}:00+05:30`) });
    const remove = async (r) => {
        if (!await ask({ title: 'Delete this session?', body: `${r.name || r.u}: its orders, trades and notes are deleted for good.` })) return;
        try { await api.deleteSession(r.id); setSaved((s) => ({ ...s, rows: s.rows.filter((q) => q.id !== r.id), total: s.total - 1 })); } catch (e) { setSaved((s) => ({ ...s, error: e.message })); }
    };
    const group = (kind, name) => (
        <div className="flex items-center gap-1.5 flex-wrap"><span className="text-2xs text-fg-5 w-20">{name}</span>
            {(list || []).filter((q) => q.kind === kind).map((q) => <button key={q.u} type="button" aria-pressed={q.u === u} onClick={() => { setSecret(null); setLast({ ...last, u: q.u }); }} className={pill(q.u === u)} title={`${q.exchange}${q.first ? `, ${istDayLabel(q.first)} to ${istDayLabel(q.last)}` : ''}`}>{q.name}</button>)}
        </div>
    );
    return (
        <div className="grid lg:grid-cols-[3fr_2fr] gap-4 items-start">
            <Card title="New session">
                {listError && <p className="text-xs text-danger">{listError}</p>}
                {!list && !listError && <Spinner />}
                {list && !list.length && <p className="text-xs text-fg-5">The server offers no market to replay.</p>}
                {list && list.length > 0 && (
                    <div className="space-y-4">
                        <div className="space-y-2">{group('index', 'Indexes')}{group('mcx', 'Commodities')}</div>
                        {x.note && <p className="text-xs text-warning" role="note">{x.note}</p>}
                        {!days ? <Spinner label="Reading which days are stored…" /> : days.error ? <p className="text-xs text-danger">{days.error} <button type="button" className="underline" onClick={again}>Try again</button></p>
                            : !all.length ? <p className="text-xs text-fg-5">No day of {x.name} can be replayed yet.</p>
                                : <DayPicker key={u} days={all} value={day} hidden={hidden} missing={days.missing} why={days.why} onChange={pick} onRandom={random} />}
                        <div className="flex items-end gap-2 flex-wrap">
                            <div><label htmlFor="replay-time" className="block text-2xs text-fg-5 mb-1">Start at</label><input id="replay-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="bg-card-2 border border-line-2 rounded px-2 py-1.5 text-sm text-fg" /></div>
                            <div className="flex gap-1 flex-wrap">{TIMES[x.kind].map((t) => <button key={t} type="button" aria-pressed={t === time} onClick={() => setTime(t)} className={`px-2 py-1 rounded border text-2xs tabular-nums ${t === time ? 'border-primary/40 text-primary-ink bg-primary/15' : 'border-line-2 text-fg-4 hover:text-fg'}`}>{t}</button>)}</div>
                        </div>
                        <div className="flex items-center gap-3 flex-wrap">
                            <button type="button" disabled={!day || !time || busy} onClick={start} className="btn-primary inline-flex items-center gap-2 disabled:opacity-40"><Play className="w-4 h-4" aria-hidden="true" />Start{day ? ` ${x.name}` : ''}</button>
                            <span className="text-2xs text-fg-5">With {inr(prefs.capital.value)} of practice money{day && !hidden ? `, on ${istDayLabel(day)}` : ''}.</span>
                            {days && days.readAt && <button type="button" onClick={again} className="ml-auto text-3xs text-fg-6 hover:text-fg-3 inline-flex items-center gap-1" title="Look again which days are stored"><RefreshCw className="w-3 h-3" aria-hidden="true" />days read at {istTime(days.readAt, { seconds: false })}</button>}
                        </div>
                    </div>
                )}
            </Card>
            <Card title="Saved sessions"><Saved {...saved} hideDate={hide} busy={busy} onResume={onResume} onDelete={remove} /></Card>
        </div>
    );
}
