/**
 * The AI trader (backend docs/REPLAY_TRADING.md, "The AI trader"): a small learning program on this computer that practises
 * past days by itself. This tab says what it does now and why, how it did in its exam and against simpler traders, and opens
 * any of its days in the replay. It is switched and set here; everything it shows comes from GET /replay-trading/trader.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bot, Eye, Pause, Play, Settings2 } from 'lucide-react';
import { Card, Chip, DataTable, EmptyState, Segmented, Spinner } from '../../viz/primitives';
import EquityChart from '../../viz/EquityChart';
import { useAuth } from '../../../context/AuthContext';
import { useConfirm } from '../../confirmContext';
import { usePolling } from '../../../hooks/usePolling';
import useLocalStorage from '../../../hooks/useLocalStorage';
import { api } from '../api';
import { istDayLabel, istTime } from '../fmt';
import { Against, Exam, Rupees, Skills, Years } from './ExamCards';
import LearningCurve from './LearningCurve';
import TraderSettings from './TraderSettings';
import { days, doingLines, ideaWords, lasting, money, stateOf, trades } from './words';

const small = 'btn-secondary !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 disabled:opacity-40';
const whyRows = (o) => Object.entries(o || {}).map(([why, n]) => ({ _key: why, why, n })).sort((a, b) => b.n - a.n);

/** What it is doing, why it is not, and the switch. */
function Now({ v, admin, busy, onDo, onSettings }) {
    const s = stateOf(v), name = Object.fromEntries(v.markets.map((m) => [m.u, m.name]));
    const left = v.markets.reduce((n, m) => n + (m.study.of - m.study.done) + (m.exam.of - m.exam.done), 0);
    const time = v.on && v.perHour ? lasting(left / v.perHour) : null;
    return (
        <Card title="AI trader" icon={Bot} collapsible={false} docs="replay#ai-trader" right={(
            <span className="inline-flex gap-2 flex-wrap">
                {!v.refusal && (v.on ? <button type="button" disabled={!admin || busy} onClick={() => onDo('stop')} className={small}><Pause className="w-3.5 h-3.5" aria-hidden="true" />Pause</button>
                    : <button type="button" disabled={!admin || busy} onClick={() => onDo('start')} className="btn-primary !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 disabled:opacity-40"><Play className="w-3.5 h-3.5" aria-hidden="true" />Start practising</button>)}
                <button type="button" onClick={onSettings} className={small}><Settings2 className="w-3.5 h-3.5" aria-hidden="true" />Settings</button>
            </span>
        )}>
            <p className="text-xs text-fg-4 max-w-3xl">It practises past days by itself, with the same prices, fills, charges and margin as yours. At every decision it looks at what the charts show, tries each way to trade, and remembers what paid. Then it is asked about days it never learned from. It never places a real order and never changes a deployment.</p>
            <div className="mt-3 flex items-start gap-2 flex-wrap text-xs text-fg-2" role="status">
                <Chip tone={s.tone}>{s.name}</Chip>
                <div className="min-w-0">
                    {s.text && <p>{s.text}</p>}
                    {v.on && doingLines(v.doing, name).map((t) => <p key={t} className="tabular-nums">{t}</p>)}
                    {v.on && left > 0 && <p className="text-2xs text-fg-5 mt-0.5">{days(left)} to go{time ? `, ${time} at this pace (${v.perHour.toLocaleString('en-IN')} an hour)` : ''}.{v.quietUntil ? ` Until ${istTime(v.quietUntil, { seconds: false })} no new day is read from the database: the market is open.` : ''}</p>}
                    {v.speed && !v.refusal && <p className="text-2xs text-fg-5 mt-0.5">{days(v.speed.lanes)} practised at the same time{v.speed.auto ? ' (as many as this computer can spare)' : ''}, {v.speed.readers} read at the same time. {v.cache.days ? `${days(v.cache.days)} of prices are on this computer and are never read again.` : 'Each day is read once, then it stays on this computer.'}</p>}
                </div>
            </div>
            {!admin && !v.refusal && <p className="text-2xs text-fg-5 mt-2">Only an admin can start, pause or change it.</p>}
        </Card>
    );
}

/** What it goes by, and what it trades. */
function Learned({ now }) {
    const top = now.senses.length ? now.senses[0].share : 1;
    return (
        <Card title="What it has learned to look at" subtitle="How much each thing it sees counted in its exam trades.">
            {now.senses.length ? (
                <ul className="space-y-1">{now.senses.map((s) => (
                    <li key={s.k} className="flex items-center gap-2 text-xs"><span className="w-1/2 truncate text-fg-3" title={s.name}>{s.name}</span><span className="flex-1 h-2 rounded bg-card-2 overflow-hidden"><span className="block h-full rounded bg-primary/70" style={{ width: `${(100 * s.share) / top}%` }} /></span><span className="w-9 text-right tabular-nums text-fg-4">{Math.round(100 * s.share)}%</span></li>
                ))}</ul>
            ) : <p className="text-xs text-fg-5">{now.uses.length ? 'Nothing yet: it goes by what each way to trade makes on average. What it sees starts to count with more days.' : 'It has made no trade in the exam.'}</p>}
            {now.uses.length > 0 && <>
                <h3 className="text-xs font-semibold text-fg mt-4 mb-1">Its exam trades</h3>
                <DataTable dense rows={now.uses.map((x) => ({ ...x, _key: `${x.name}|${x.exits}` }))} columns={[{ key: 'name', header: 'Way' }, { key: 'exits', header: 'Closed by', render: (r) => <span className="text-fg-4 whitespace-normal">{r.exits}</span> }, { key: 'n', header: 'Trades', align: 'right' }]} />
            </>}
        </Card>
    );
}

/** Every day of the long exam (GET /trader/exam), asked for again only when more of it is sat. */
function useLongDays(m) {
    const { long, now } = m, key = long && long.done ? `${m.u}|${long.done}|${now ? now.n : 0}|${long.days}|${long.sum}` : null, [got, setGot] = useState({ key: null, days: [], why: null });
    useEffect(() => {
        if (!key) return undefined;
        let on = true;
        api.traderExam(m.u).then((d) => { if (on) setGot({ key, days: d.days || [], why: null }); }, (e) => { if (on) setGot({ key, days: [], why: e.message }); });
        return () => { on = false; };
    }, [key, m.u]);
    return key ? got : null;
}

/** Its running total, over the long exam or the newest months. */
function Total({ m, longDays }) {
    const [asked, setAsked] = useState('long'), long = !!(longDays && longDays.days.length) && asked === 'long', from = long ? longDays.days : m.now.days;
    const rows = useMemo(() => from.filter((d) => d.trades).map((d) => ({ net: d.net, label: long ? d.day : istDayLabel(d.day, { year: false }), day: d.day, trades: d.trades })), [from, long]);
    return (
        <Card title="Its exam, day after day" subtitle={`Its running total over the ${days(rows.length)} it traded, of ${days(from.length)} so far.`} right={longDays && longDays.days.length ? <Segmented options={[{ v: 'long', label: 'Long exam' }, { v: 'new', label: 'Newest months' }]} value={long ? 'long' : 'new'} onChange={setAsked} /> : null}>
            {longDays && longDays.why && <p role="alert" className="text-xs text-danger mb-2">The days of the long exam cannot be shown: {longDays.why}</p>}
            {rows.length > 1 ? <EquityChart key={long ? 'long' : 'new'} rows={rows} unit="day" xKey="label" storageKey="ai-trader" title={`AI trader: ${long ? 'long exam' : 'exam'}`} totalLabel="exam total" tipLabel={(r) => `${istDayLabel(r.day)}, ${trades(r.trades)}`} /> : <p className="text-xs text-fg-5">The chart starts with its second day of trading.</p>}
        </Card>
    );
}

/** The page draws no longer list than this; it says so. */
const MOST = 300;
const SORTS = [{ v: 'new', label: 'Newest' }, { v: 'best', label: 'Best' }, { v: 'worst', label: 'Worst' }];
const SORT = { new: null, best: (a, b) => b.net - a.net, worst: (a, b) => a.net - b.net };

/** Its days, each to be watched in the replay. */
function Days({ m, longDays, busy, onWatch }) {
    const [asked, setAsked] = useState('exam'), [sort, setSort] = useState('new');
    const lists = useMemo(() => ({ long: longDays ? [...longDays.days].reverse() : [], exam: m.now ? [...m.now.days].reverse() : [], practice: m.practice.rows }), [longDays, m]);
    const kind = lists[asked].length ? asked : lists.exam.length ? 'exam' : 'practice', from = lists[kind], isExam = kind !== 'practice';
    const rows = useMemo(() => (SORT[sort] ? [...from].sort(SORT[sort]) : from).slice(0, MOST).map((d) => ({ ...d, _key: d.day })), [from, sort]);
    const cut = from.length > rows.length ? `The ${{ new: 'newest', best: 'best', worst: 'worst' }[sort]} ${rows.length} of ${days(from.length)}` : null;
    const about = {
        long: () => `${cut || `All ${days(from.length)}`} of the long exam, each as the brain that knew only the days before that year trades it.`,
        exam: () => `${cut || `All ${days(from.length)}`} of the newest months so far, as brain ${m.now.n} trades them.`,
        practice: () => `${m.practice.of > rows.length ? `The newest ${rows.length} of ${days(m.practice.of)}` : days(rows.length)} it learned from, each as it traded it before learning from it.`,
    }[kind]();
    return (
        <Card title="Watch its days" docs="replay#ai-trader" subtitle="A day opens in the replay with its orders, and what it saw and expected at each decision. You can take over at any moment." right={<span className="inline-flex gap-2 flex-wrap"><Segmented options={[...(lists.long.length ? [{ v: 'long', label: 'Long exam' }] : []), { v: 'exam', label: 'Newest months' }, { v: 'practice', label: 'Practice' }]} value={kind} onChange={setAsked} /><Segmented options={SORTS} value={sort} onChange={setSort} /></span>}>
            <DataTable dense maxHeight={320} rows={rows} empty="It has not finished a day yet." columns={[
                { key: 'day', header: 'Day', render: (r) => istDayLabel(r.day) },
                ...(isExam ? [] : [{ key: 'brain', header: 'Played by', render: (r) => <span className="text-fg-4">{r.brain ? `brain ${r.brain}` : 'guessing'}</span> }]),
                { key: 'trades', header: 'Trades', align: 'right' },
                { key: 'net', header: 'Net', align: 'right', render: (r) => (r.trades ? <Rupees v={r.net} /> : <span className="text-fg-5">waited</span>) },
                { key: 'go', header: '', align: 'right', render: (r) => <button type="button" disabled={busy} onClick={() => onWatch({ u: m.u, day: r.day, brain: isExam ? r.brain || m.now.n : null })} aria-label={`Watch ${istDayLabel(r.day)}`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-line-2 text-2xs text-fg-2 hover:bg-card-2 disabled:opacity-40"><Eye className="w-3 h-3" aria-hidden="true" /><span className="hidden sm:inline">Watch</span></button> },
            ]} />
            <p className="text-2xs text-fg-5 mt-2">{about}</p>
        </Card>
    );
}

function Brains({ m }) {
    return (
        <Card title={`Every brain (${m.brains.length})`} defaultOpen={false} subtitle="A new one is grown from all days practised so far; the one that learned from the most days is used.">
            <DataTable dense maxHeight={320} rows={[...m.brains].reverse().map((b) => ({ ...b, _key: b.n }))} columns={[
                { key: 'n', header: 'Brain', render: (b) => <span title={b.why === 'idea' ? 'Another way to learn, clearly better on study days it had left out' : undefined}>{b.n}{b.why === 'idea' ? ' (idea)' : ''}</span> },
                { key: 'days', header: 'Learned from', align: 'right', render: (b) => days(b.days) },
                { key: 'left', header: 'On days it left out', align: 'right', render: (b) => (b.left ? `${b.left.bp.toFixed(2)} ± ${b.left.se.toFixed(2)} bp` : 'nothing paid') },
                { key: 'bar', header: 'Trades above', align: 'right', render: (b) => (b.bar == null ? 'never' : `${b.bar} bp`) },
                { key: 'early', header: 'Closes early', align: 'right', render: (b) => (b.early && b.early.used ? `below -${b.early.bar} bp` : 'no') },
                { key: 'wild', header: 'Wild from', align: 'right', render: (b) => (b.wild ? `${b.wild.toFixed(2)}×` : '—') },
                { key: 'mean', header: 'Newest months, a day', align: 'right', render: (b) => <Rupees v={b.exam.mean} /> },
                { key: 'range', header: '90% range', align: 'right', render: (b) => `${money(b.exam.low)} to ${money(b.exam.high)}` },
                { key: 'trades', header: 'Trades', align: 'right', render: (b) => b.exam.trades },
            ]} />
            <p className="text-2xs text-fg-5 mt-2">bp: hundredths of a percent of the position&apos;s size, after charges. A brain trades only when it expects more than its bar, which is set on study days it left out while learning. Wild from: it calls a moment wild when it expects a move this many times the one the options price in.</p>
        </Card>
    );
}

function Rest({ m, admin, busy, onForget }) {
    const refused = whyRows(m.refused), left = whyRows(m.left), { tried, last, using } = m.ideas, now = m.now;
    return (<>
        <Card title="Other ways to learn it has tried" defaultOpen={false} summary={`${tried} tried`}>
            <p className="text-xs text-fg-3">{tried ? `${tried} tried. ${using ? 'It learns by one of them now.' : 'None was clearly better, so it learns as set.'}` : 'None yet: it starts when every stored day is practised.'}</p>
            {last && now && <p className="text-2xs text-fg-5 mt-1">The last one, at {istTime(last.at, { seconds: false })}: {ideaWords(last.how, now.how)}. {last.kept ? 'Kept.' : `Not kept: ${last.bp > 0 ? '+' : ''}${last.bp} bp a day on ${days(last.days)} it had left out, which can be luck.`}</p>}
        </Card>
        <Card title="Orders refused and days left out" defaultOpen={false} summary={`${refused.reduce((n, r) => n + r.n, 0).toLocaleString('en-IN')} orders, ${days(left.reduce((n, r) => n + r.n, 0) + m.skipped + m.failed.length)}`}>
            <DataTable dense rows={refused} empty="No order was refused." columns={[{ key: 'why', header: 'Refused by the practice broker', render: (r) => <span className="whitespace-normal">{r.why}</span> }, { key: 'n', header: 'Orders tried', align: 'right' }]} />
            <div className="mt-3"><DataTable dense rows={[...left, ...(m.skipped ? [{ _key: 'skip', why: 'No prices of the day are stored', n: m.skipped }] : [])]} empty="No day is left out." columns={[{ key: 'why', header: 'Days left out', render: (r) => <span className="whitespace-normal">{r.why}</span> }, { key: 'n', header: 'Days', align: 'right' }]} /></div>
            {m.failed.length > 0 && <div className="mt-3"><DataTable dense rows={m.failed.map((f) => ({ ...f, _key: f.day }))} columns={[{ key: 'day', header: 'Failed', render: (r) => istDayLabel(r.day) }, { key: 'why', header: 'Why', render: (r) => <span className="whitespace-normal">{r.why}</span> }, { key: 'at', header: 'Tried again at', align: 'right', render: (r) => istTime(r.at, { seconds: false }) }]} /></div>}
        </Card>
        {admin && (m.study.done > 0 || m.brains.length > 0) && <p className="text-2xs text-fg-5">Forget everything it learned about {m.name}? <button type="button" disabled={busy} onClick={onForget} className="underline text-danger disabled:opacity-40">Start over</button></p>}
    </>);
}

function Market({ m, fields, ...rest }) {
    const { now } = m, longDays = useLongDays(m);
    if (!m.known) return m.why ? <p role="alert" className="text-xs text-danger">The list of {m.name}&apos;s days cannot be read: {m.why}</p> : <Spinner label={`Reading which days of ${m.name} are stored…`} />;
    return (<>
        <Exam m={m} />
        {m.long && now && <Years long={m.long} />}
        {now && (
            <div className="grid lg:grid-cols-2 gap-4 items-start">
                <Card title="Does it get better?" subtitle="What each new brain makes a day in the newest months, by how many days it had learned from."><LearningCurve brains={m.brains} guess={now.guess ? now.guess.median : null} /></Card>
                <Total m={m} longDays={longDays} />
            </div>
        )}
        {now && <div className="grid lg:grid-cols-2 gap-4 items-start"><div className="space-y-4"><Against m={m} />{now.without && <Skills m={m} fields={fields} />}</div><Learned now={now} /></div>}
        <Days m={m} longDays={longDays} busy={rest.busy} onWatch={rest.onWatch} />
        {m.brains.length > 0 && <Brains m={m} />}
        <Rest m={m} {...rest} />
    </>);
}

/** @param {function} onWatch  ({ u, day, brain }): play one of its days */
export default function TraderTab({ onWatch, opening = false }) {
    const { isAdmin } = useAuth(), ask = useConfirm();
    const [v, setV] = useState(null), [why, setWhy] = useState(null), [busy, setBusy] = useState(false), [settings, setSettings] = useState(false);
    const [picked, setPicked] = useLocalStorage('replay:ai-market', '', { validate: (x) => typeof x === 'string' });
    const take = useCallback((d) => { if (d && Array.isArray(d.markets) && d.fields) { setV(d); setWhy(null); } else setWhy('the server did not send its state. It may be an older version'); }, []);
    const read = useCallback(() => api.trader().then(take, (e) => setWhy(e.message)), [take]);
    usePolling(read, v && v.on ? 3000 : 15000);
    const act = async (what, body) => { setBusy(true); try { take(await api.traderDo(what, body)); } catch (e) { setWhy(e.message); } finally { setBusy(false); } };
    const save = useCallback(async (set) => take(await api.traderSettings(set)), [take]);
    const forget = async (m) => { if (await ask({ title: `Start over with ${m.name}?`, body: `Its ${days(m.study.done + m.exam.done)} of practice, its brains and its exam are deleted for good. The prepared days stay, so practising them again goes faster.` })) act('forget', { u: m.u }); };
    if (!v) return why ? <EmptyState icon={Bot} title="The AI trader cannot be shown" action={<button type="button" onClick={read} className={small}>Try again</button>}>{why}.</EmptyState> : <Spinner label="Asking the AI trader…" />;
    const m = v.markets.find((x) => x.u === picked) || v.markets[0];
    return (
        <div className="space-y-4" data-testid="ai-trader">
            {why && <p role="alert" className="text-xs text-danger">{why}</p>}
            <Now v={v} admin={isAdmin} busy={busy} onDo={act} onSettings={() => setSettings(true)} />
            {v.markets.length > 1 && <Segmented size="md" options={v.markets.map((x) => ({ v: x.u, label: x.name }))} value={m.u} onChange={setPicked} />}
            {!v.refusal && m && <Market key={m.u} m={m} fields={v.fields} admin={isAdmin} busy={busy || opening} onWatch={onWatch} onForget={() => forget(m)} />}
            <TraderSettings open={settings} onClose={() => setSettings(false)} fields={v.fields} onSave={save} admin={isAdmin} />
        </div>
    );
}
