/**
 * What a leg-stop buy's own page (pages/StrategyDetail.jsx) has that another strategy's has not:
 *   LegStopHead      whose signals it takes, what it is doing now, and its controls (the same card as on the dashboard)
 *   LegStopBook      PAPER or LIVE: every number and chart below is one of the two, never both added up
 *   LegStopEmpty     no trade of that mode yet
 *   LegStopSignals   every signal it got: bought, or why not, and what the buy made
 * The charts, the calendar and the trades are the page's own, as for every strategy.
 */
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ModeChip, Segmented, Spinner } from '../../viz/primitives';
import { ROUTES } from '../../../config/routes.js';
import DocLink from '../../DocLink.jsx';
import NewTabLink from '../../NewTabLink.jsx';
import { toast } from '../../toastStore.js';
import LegStopCard from './LegStopCard.jsx';
import { errOf, getSignals, runStudy } from './legStopApi.js';
import { BTN, Money, SignalsTable, VerdictChip } from './parts.jsx';
import { buysWord, lotResults, MODES, signalsLine, windowWords } from './legStopFormat.js';

/** `own` = useLegStop's answer. */
export function LegStopHead({ own, days = 0, canEdit = true, onChanged }) {
    const navigate = useNavigate();
    const [starting, setStarting] = useState(false);
    const s = own.data?.strategy;
    if (own.gone) {
        return (
            <p className="mb-4 p-3 rounded border border-line-2 bg-card-2 text-xs text-fg-3" role="note">
                This leg-stop buy was deleted, so it buys nothing more. The trades it made are kept and shown below. <Link className="text-primary-ink hover:underline" to={ROUTES.legStopBuys}>All leg-stop buys</Link>
            </p>
        );
    }
    if (!s) return own.err ? <p className="mb-4 text-xs text-danger" role="alert">Could not load this leg-stop buy’s state and settings: {own.err}</p> : <div className="mb-4"><Spinner label="Loading what it is doing now…" /></div>;
    const onStudy = async () => {
        setStarting(true);
        try { await runStudy(); toast.info('The past-data study is running: a few minutes'); await own.reload(); }
        catch (e) { toast.error(`The study did not start: ${errOf(e)}`); }
        finally { setStarting(false); }
    };
    const src = `${ROUTES.multiLegResults}&deployment=${encodeURIComponent(s.source.id)}`;
    return (
        <section className="mb-4 space-y-2" aria-label="What it is doing now">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-4">
                <span>Takes its signals from</span>
                {s.source.exists ? <><Link to={src} className="font-semibold text-fg hover:text-primary-ink" title="Its results on the Multi-Leg page">{s.source.name}</Link><NewTabLink href={src} label={s.source.name} /><ModeChip mode={s.source.mode} /></> : <span className="font-semibold text-fg-3">{s.source.name || 'a strategy'} (deleted)</span>}
                <DocLink to="strategy-detail#leg-stop" />
                <Link to={ROUTES.legStopCompare} className="ml-auto text-2xs text-primary-ink hover:underline">Compare all leg-stop buys</Link>
            </div>
            {own.err && <p className="text-2xs text-danger" role="alert">Not up to date: {own.err}</p>}
            <LegStopCard s={s} rule={own.data.rule} days={days} own canEdit={canEdit} onChanged={onChanged} onRemoved={() => navigate(ROUTES.legStopBuys)}
                onStudy={canEdit ? onStudy : null} studyBusy={starting || !!own.data.studyJob?.running} />
        </section>
    );
}

/** PAPER or LIVE, how many trades each has, and what the shown ones mean for one lot. `left` = bookTrades' counts. */
export function LegStopBook({ book, books, onBook, results, days = 0, left }) {
    const r = lotResults(results?.[book]);
    return (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg-4" data-testid="leg-stop-book">
            <Segmented options={MODES.map((m) => ({ ...m, label: `${m.label} (${books[m.v]})` }))} value={book} onChange={onBook} />
            <span>Everything below is {book === 'LIVE' ? 'LIVE: real money' : 'PAPER: simulated at live prices'}.</span>
            {r && <span className="inline-flex flex-wrap items-center gap-x-2">For one lot <span><Money v={r.avg} /> a buy, {buysWord(r.n)}, {windowWords(days)}</span><VerdictChip v={r.verdict} /></span>}
            {left.failed > 0 && <span className="text-warning">{left.failed} buy order{left.failed === 1 ? '' : 's'} never filled: not counted</span>}
            {left.noPnl > 0 && <span className="text-warning">{buysWord(left.noPnl)} closed without a P&L: not counted</span>}
        </div>
    );
}

/** No trade of the shown mode closed in the window: said, with the way to what there is. */
export function LegStopEmpty({ book, books, onSignals = null }) {
    const other = book === 'LIVE' ? 'PAPER' : 'LIVE';
    return (
        <div className="text-center text-fg-5 py-12 text-sm space-y-2">
            <p>No {book} buy closed in the selected window.{books[other] > 0 ? ` There ${books[other] === 1 ? 'is 1' : `are ${books[other]}`} on ${other}: switch above.` : ''}</p>
            {onSignals && <button type="button" onClick={onSignals} className="text-xs text-primary-ink hover:underline">See the signals it got, and why one was not bought</button>}
        </div>
    );
}

const FIRST = 200, MOST = 1000;
/** `counts` = the server's counts for the same window; `version` changes when a new signal may have come. */
export function LegStopSignals({ id, days = 0, counts = null, version = null }) {
    const [limit, setLimit] = useState(FIRST);
    const [st, setSt] = useState({ key: null, data: null, err: null });
    const key = `${id}|${days}|${limit}`;
    useEffect(() => {
        let off = false;
        getSignals(id, { limit, days })
            .then((data) => { if (!off) setSt({ key, data, err: null }); })
            .catch((e) => { if (!off) setSt((p) => ({ key, data: p.data, err: errOf(e) })); });
        return () => { off = true; };
    }, [id, limit, days, key, version]);
    const { data, err } = st;
    return (
        <div className="space-y-2" data-testid="leg-stop-signals">
            <h2 className="text-base font-semibold text-fg-2 flex items-center gap-2">Signals <DocLink to="strategy-detail#leg-stop" /></h2>
            <p className="text-2xs text-fg-4">Each time its multi-leg strategy set it off, {windowWords(days)}, on PAPER and on LIVE: what it bought, or why it did not.</p>
            {counts?.n > 0 && <p className="text-xs text-fg-2">{signalsLine(counts)}</p>}
            {counts?.reasons?.length > 0 && (
                <div className="text-2xs text-fg-4">Why not:
                    <ul className="list-disc pl-4">{counts.reasons.slice(0, 5).map((x) => <li key={x.text}>{x.text}{x.n > 1 ? ` (${x.n} times)` : ''}</li>)}
                        {counts.reasons.length > 5 && <li>{counts.reasons.length - 5} more reasons, in the list below</li>}</ul>
                </div>
            )}
            {err && <p className="text-xs text-danger" role="alert">Could not load its signals: {err}</p>}
            {!data && !err && <Spinner label="Loading its signals…" />}
            {data && <SignalsTable rows={data.signals} maxHeight={560} />}
            {data && data.total > data.shown && (
                <p className="text-2xs text-fg-4">The newest {data.shown} of {data.total}. {limit < MOST ? <button type="button" className={BTN} onClick={() => setLimit(MOST)}>Show up to {MOST.toLocaleString('en-IN')}</button> : 'Pick a shorter time above to see the older ones.'}</p>
            )}
        </div>
    );
}
