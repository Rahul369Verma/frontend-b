/**
 * How good the AI trader is: its exam in one sentence, the long exam year by year, the simpler traders it has to beat, and what
 * each thing it does beyond choosing a trade has added. `long`: every year from the first it could be asked about, each traded
 * by a brain that knew only the days before that year, and the newest months by the brain in use.
 */
import React from 'react';
import { Card, Chip, DataTable, Meter, StatRow, StatTile } from '../../viz/primitives';
import { istDayLabel, upDown } from '../fmt';
import { days, monthLabel, money, TONES, trades, VERDICT } from './words';

export const Rupees = ({ v }) => <span className={`font-semibold ${upDown(v)}`}>{money(v)}</span>;
const range = (e) => `${money(e.low)} to ${money(e.high)}`;
const count = (n) => n.toLocaleString('en-IN');
/** A long value of a tile: smaller on a phone, where it would be cut off. */
const Long = ({ children }) => <span className="text-sm sm:text-xl whitespace-normal">{children}</span>;

/** The exam in one sentence and four numbers: the long one once all of it is sat, else the newest months. */
export function Exam({ m }) {
    const b = m.brains[m.brains.length - 1], { verdict, long } = m, all = !!(long && long.all), e = all ? long : b && b.exam;
    return (
        <Card title="Its exam" docs="replay#ai-trader" right={<Chip tone={TONES[verdict.kind]}>{VERDICT[verdict.kind]}</Chip>}
            subtitle={`It never learns from days it is asked about. The newest months, from ${istDayLabel(m.examFrom)} on, are kept from it, and every year before them is sat by a brain that knew only the days before that year.`}>
            <p className="text-sm text-fg-2 mb-3" data-testid="verdict">{verdict.text}</p>
            <div className={`grid gap-4 mb-3 ${long ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                <Meter value={m.study.done} max={m.study.of} label="Days it learns from" caption={`${count(m.study.done)} of ${count(m.study.of)} practised`} />
                <Meter value={m.exam.done} max={m.exam.of} label="Newest exam days" caption={`${count(m.exam.done)} of ${count(m.exam.of)} done`} />
                {long && <Meter value={long.done} max={long.of} label="Years of the long exam" caption={long.done ? `${long.done} of ${long.of} sat` : 'sat when every stored day is practised'} />}
            </div>
            {e && e.days > 1 && (
                <StatRow>
                    <StatTile label={all ? 'Long exam, a day' : 'Newest months, a day'} value={money(e.mean)} tone={e.mean > 0 ? 'positive' : e.mean < 0 ? 'negative' : 'neutral'} hint={all ? `after charges, over ${days(e.days)}` : `after charges, brain ${b.n}, learned from ${days(b.days)}`} />
                    <StatTile label="90% range" value={<Long>{range(e)}</Long>} hint="where its true average a day lies" />
                    <StatTile label="Days won" value={<Long>{e.won + e.lost ? `${count(e.won)} of ${count(e.won + e.lost)}` : '—'}</Long>} hint={`${trades(e.trades)} on ${days(e.days)}`} />
                    <StatTile label="Worst fall" value={money(-e.maxDrawdown)} hint="from a peak of its running total" />
                </StatRow>
            )}
        </Card>
    );
}

const WHEN = { now: 'being sat now', due: 'waits until every stored day is practised' };
/** One row a year. A year not sat yet says so. */
export function Years({ long }) {
    const sat = (f) => (r) => (r.state === 'done' ? f(r) : <span className="text-fg-5">—</span>);
    return (
        <Card title="The long exam, year by year" docs="replay#ai-trader" subtitle="Would it have made money in each of these years, knowing only what came before? One good year can be luck; most of them good is hard to get by luck.">
            <DataTable rows={long.years.map((y) => ({ ...y, _key: y.from }))} columns={[
                { key: 'from', header: 'Months', render: (r) => <span className="whitespace-nowrap">{monthLabel(r.from)} to {r.to ? monthLabel(r.to, -1) : 'now'}</span> },
                { key: 'learned', header: 'It knew', align: 'right', render: (r) => (r.state === 'done' ? days(r.learned) : <span className="text-fg-5">{WHEN[r.state]}</span>) },
                { key: 'mean', header: '₹ a day', align: 'right', render: sat((r) => (r.trades ? <Rupees v={r.mean} /> : <span className="text-fg-5">waited</span>)) },
                { key: 'range', header: '90% range', align: 'right', render: sat((r) => (r.trades ? range(r) : '—')) },
                { key: 'sum', header: 'The year', align: 'right', render: sat((r) => <Rupees v={r.sum} />) },
                { key: 'maxDrawdown', header: 'Worst fall', align: 'right', render: sat((r) => money(-r.maxDrawdown)) },
                { key: 'days', header: 'Days', align: 'right', render: (r) => count(r.days) },
                { key: 'trades', header: 'Trades', align: 'right', render: sat((r) => count(r.trades)) },
            ]} />
        </Card>
    );
}

/** What the same days pay those who know less. */
export function Against({ m }) {
    const { now, long } = m, b = m.brains[m.brains.length - 1], all = !!(long && long.all), g = all ? long.guess : now.guess, h = all ? long.habit : now.habit;
    const rows = [
        { _key: 'ai', who: all ? 'The AI trader' : `The AI trader (brain ${b.n})`, how: all ? 'each year by a brain that knew only the days before it' : `learned from ${days(b.days)}, then ${b.bar == null ? 'found nothing worth a trade' : 'trades when it expects enough'}`, v: all ? long.mean : b.exam.mean },
        ...(g ? [{ _key: 'guess', who: 'Traders who only guess', how: 'the middle one of 200, trading as often', v: g.median }, { _key: 'lucky', who: 'The luckiest of them', how: '1 in 20 makes this much or more', v: g.p95 }] : []),
        ...(h ? [{ _key: 'habit', who: 'The simplest habit', how: all ? 'one trade at one time every day: for each year, the one that had paid best before it' : `${h.name.toLowerCase()} at ${h.at} every day (${h.exits}); it made ${money(h.study)} a day on the days before the exam`, v: all ? h.mean : h.exam }] : []),
        { _key: 'none', who: 'Doing nothing', how: '', v: 0 },
    ];
    return (
        <Card title="Against simpler traders" subtitle={`On the same ${days(all ? long.days : b.exam.days)} of ${all ? 'the long exam' : 'the newest months'}, after charges. A brain that knows something beats all of them.`}>
            <DataTable rows={rows} columns={[
                { key: 'who', header: 'Who', render: (r) => <span className="block whitespace-normal"><span className={r._key === 'ai' ? 'font-semibold text-fg' : 'text-fg-2'}>{r.who}</span>{r.how && <span className="block text-2xs text-fg-4">{r.how}</span>}</span> },
                { key: 'v', header: '₹ a day', align: 'right', render: (r) => <Rupees v={r.v} /> },
            ]} />
            {!all && now.stale && <p className="text-2xs text-fg-5 mt-2">More exam days are done since this was compared. It is compared again with its next brain, at the latest when every day is practised.</p>}
        </Card>
    );
}

/** What fewer lots on wild days and closing early have added: the same days, the same trades, without them. */
export function Skills({ m, fields }) {
    const { now, long } = m, all = !!(long && long.all), w = all ? long.without : now.without, v = (k) => fields[k] && fields[k].value, { early } = now;
    const lots = v('lots'), small = v('lotsWild');
    const rows = [
        { _key: 'size', what: 'Fewer lots when it expects a wild day', d: w.size, how: small < lots ? `${small} instead of ${lots}, for sold options` : 'switched off: the lots for wild days are not fewer', off: 'every trade had the same size' },
        {
            _key: 'hold', what: 'Closing a trade early', d: w.hold, off: 'no trade was closed early',
            how: !v('manage') ? 'switched off' : early && early.used ? `every ${v('every')} minutes it asks whether holding on is worth it; it closes below ${money(-early.bar).replace('₹', '')} bp`
                : `the brain in use does not: ${early ? `on study days it had left out it added ${early.bp > 0 ? '+' : ''}${early.bp.toFixed(2)} ± ${early.se.toFixed(2)} bp a day, which can be luck` : 'it had too few trades to learn it from'}`,
        },
    ];
    const cell = (f) => (r) => (r.d ? f(r.d) : <span className="text-fg-5">—</span>);
    return (
        <Card title="What its other two skills add" subtitle={`The same exam days with and without them${all ? ', over the long exam' : ''}. Below zero: it did better without.`}>
            <DataTable rows={rows} columns={[
                { key: 'what', header: 'Skill', render: (r) => <span className="block whitespace-normal"><span className="text-fg-2">{r.what}</span><span className="block text-2xs text-fg-4">{r.how}{r.d ? '' : `; ${r.off}`}</span></span> },
                { key: 'gain', header: 'Adds, ₹ a day', align: 'right', render: cell((d) => <><Rupees v={d.gain} /><span className="block text-2xs text-fg-5 whitespace-nowrap">{range(d)}</span></>) },
                { key: 'saved', header: 'Worst fall', align: 'right', render: cell((d) => <span className="whitespace-nowrap">{Math.round(d.saved) === 0 ? 'the same' : <><span className={upDown(d.saved)}>{money(Math.abs(d.saved)).replace('+', '')}</span> {d.saved > 0 ? 'smaller' : 'larger'}</>}</span>) },
            ]} />
        </Card>
    );
}
