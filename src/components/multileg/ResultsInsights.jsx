/**
 * Results → four analyses of the filtered round trips (user, 5-Dec-2026):
 *   LossAnatomyPanel   every leg stop: seconds past the stop, whipsaw (back within 30 min) or trend, and what
 *                      the stop saved or cost against holding the leg to the structure's exit; that number is also
 *                      what buying the option at its stop would have made, so it links to the leg-stop buys (25-Dec-2026)
 *   PnlExplainPanel    each round trip's P&L split into time decay, the index move, the IV change and charges;
 *                      slippage shown as "of which" (it is already inside the fills)
 *   TradePnlExplain    the same for ONE round trip, inside its row in the Results table (its legs one by one)
 *   FillQualityPanel   each exit's decision price against its fill, seconds to fill; the LIVE vs PAPER twins
 *   ReconcilePanel     LIVE orders against the Fyers tradebook kept after each close; charges against the
 *                      contract notes; the monthly statement and the F&O tax P&L (CSV)
 * Each folds closed by default and asks the server only when opened (the body unmounts while folded).
 * Every figure is the server's (backend logic/multileg/stopAnatomy.js, pnlExplain.js, fillQuality.js,
 * reconcile.js); what could not be measured is counted on screen, never dropped.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config/api.js';
import { Panel, DataTable, Waterfall } from '../viz/primitives';
import { inr, istDayLabel, pnlTone } from '../viz/tokens';
import { LegStopBuyLink } from '../singleleg/legstop/LegStopLinks.jsx';
import useLegStopLinks from '../singleleg/legstop/useLegStopLinks.js';
import TwinsPanel from './TwinsPanel.jsx';
import { anatomyNote, anatomyWords, backAfter, onlySource } from './stopAnatomyFormat.js';

const signed = (v) => (v == null ? '—' : inr(v, { dp: 0, sign: true }));
const plain = (v) => (v == null ? '—' : inr(v, { dp: 0 }));
const num = (v, dp = 2) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toFixed(dp));
const istTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(new Date(iso).getTime() + 330 * 60e3);
    return Number.isFinite(d.getTime()) ? `${istDayLabel(d.toISOString().slice(0, 10), { year: false })} ${d.toISOString().slice(11, 19)}` : '—';
};
const Tone = ({ v, children }) => <span className={pnlTone(v)}>{children ?? signed(v)}</span>;
const NOTE_PARTS = [['brokerage', 'Brokerage'], ['stt', 'STT'], ['exchangeCharges', 'Exchange'], ['sebiFees', 'SEBI'], ['stampDuty', 'Stamp'], ['gst', 'GST']];
/** One day's contract-note check (reconcile.noteCheck): the parts that differ, or why the day can't be compared. */
export function NoteParts({ n }) {
    if (!n) return '—';
    const why = Object.entries(n.notPriced?.why || {}).map(([w, c]) => `${c} × ${w}`).join('; ');
    const caveats = [
        n.otherFills ? `${n.otherFills} broker fill${n.otherFills === 1 ? '' : 's'} not from a LIVE multi-leg order` : null,
        n.notPriced?.count ? `${n.notPriced.count} order${n.notPriced.count === 1 ? '' : 's'} not priced` : null,
    ].filter(Boolean);
    const label = n.note == null ? <span className="text-fg-5">no note</span>
        : n.flagged.length ? <span className="text-danger">{n.flagged.map((k) => (NOTE_PARTS.find(([x]) => x === k) || [k, k])[1]).join(', ')} differ</span>
            : <span className="text-success">all match</span>;
    return <span data-testid="note-parts-cell" title={why || undefined}>{label}{caveats.length ? <span className="text-fg-5"> · {caveats.join(' · ')}</span> : null}</span>;
}
const errText = (e) => e?.response?.data?.error || e?.message || 'request failed';

/** GET once per params key while mounted; `reload()` asks again. */
function useGet(url, params, { pollWhile = null, pollMs = 5000 } = {}) {
    const key = JSON.stringify(params || {});
    const [state, setState] = useState({ key: null, data: null, err: null });
    const [nonce, setNonce] = useState(0);
    useEffect(() => {
        let alive = true;
        axios.get(url, { params: JSON.parse(key), timeout: 120000 })
            .then((r) => { if (alive) setState({ key, data: r.data, err: null }); })
            .catch((e) => { if (alive) setState({ key, data: null, err: errText(e) }); });
        return () => { alive = false; };
    }, [url, key, nonce]);
    const fresh = state.key === key;
    const data = fresh ? state.data : null;
    useEffect(() => {
        if (!pollWhile || !data || !pollWhile(data)) return undefined;
        const t = setTimeout(() => setNonce((n) => n + 1), pollMs);
        return () => clearTimeout(t);
    }, [data, pollWhile, pollMs]);
    return { data, err: fresh ? state.err : null, loading: !fresh, reload: () => setNonce((n) => n + 1) };
}

const Loading = ({ what }) => <p className="text-xs text-fg-5 py-3">Loading {what}…</p>;
const Failed = ({ err }) => <p className="text-xs text-danger py-3">Could not load: {err}</p>;
const DayFilterLine = ({ info }) => (info ? <p className="text-3xs text-fg-5">Day types: {info.describe || 'filtered'} — {info.matched} of {info.of} round trips.</p> : null);

// ── Loss anatomy ─────────────────────────────────────────────────────────────────────────────────────

function AnatomyBody({ params }) {
    const busy = useCallback((d) => !!(d && d.job && !['done', 'failed'].includes(d.job.status)), []);
    const { data, err, loading, reload } = useGet(`${API_URL}/multileg/loss-anatomy`, params, { pollWhile: busy });
    // One press = one batch. (The start travelled with every later read: a batch that ended was followed by the next one
    // unasked, and pressing again asked nothing.)
    const [start, setStart] = useState({ busy: false, err: null });
    const measure = () => {
        setStart({ busy: true, err: null });
        axios.get(`${API_URL}/multileg/loss-anatomy`, { params: { ...params, run: 1 }, timeout: 120000 })
            .then((r) => setStart({ busy: false, err: r.data?.job?.status === 'failed' ? r.data.job.error : null }), (e) => setStart({ busy: false, err: errText(e) }))
            .then(reload);
    };
    const buys = useLegStopLinks();
    if (err) return <Failed err={err} />;
    if (loading && !data) return <Loading what="the leg stops" />;
    const t = data.totals || {};
    const job = data.job;
    const cols = [
        { key: 'key', header: '' },
        { key: 'stops', header: 'Stops', align: 'right' },
        { key: 'judged', header: 'Judged', align: 'right' },
        { key: 'whipsaws', header: 'Whipsaws', align: 'right' },
        { key: 'whipsawCost', header: <span title="What the whipsaw stops did together: + they saved money, − they cost it">Whipsaws net</span>, align: 'right', render: (r) => <Tone v={r.whipsawCost} /> },
        { key: 'trends', header: 'Trends', align: 'right' },
        { key: 'trendSaved', header: <span title="What the trend stops did together: + they saved money, − they cost it">Trends net</span>, align: 'right', render: (r) => <Tone v={r.trendSaved} /> },
        { key: 'net', header: 'Stops net', align: 'right', render: (r) => <Tone v={r.net} /> },
        { key: 'medianSecondsPast', header: <span title="How long the price stayed past the stop before it first traded back under it: half the stops took longer, half less">Median time to come back</span>, align: 'right', render: (r) => backAfter({ secondsPast: r.medianSecondsPast }) },
    ];
    const source = (data.byDeployment || []).length > 1 ? null : onlySource(data.rows);
    const note = anatomyNote(t);
    return (
        <div className="space-y-3">
            <DayFilterLine info={data.dayFilter} />
            {t.judged > 0 ? (
                <div className="space-y-1 max-w-3xl">
                    <p className="text-sm text-fg-2" data-testid="anatomy-headline">
                        {anatomyWords(t, data.whipsawMin).map((w, i) => (w.v === undefined ? <React.Fragment key={i}>{w.text}</React.Fragment> : <Tone key={i} v={w.v}>{w.text}</Tone>))}
                    </p>
                    {note && <p className="text-2xs text-fg-4">{note}</p>}
                    <p className="text-2xs text-fg-4" data-testid="anatomy-buy">
                        The same number is what <b>buying</b> each option at its stop, and selling it when the strategy closed, would have made before the spread and charges.
                        {buys.allowed && <>{' '}<LegStopBuyLink sourceId={source} trigger="stop" list={source ? buys.bySource?.get(source) : null} /></>}
                    </p>
                </div>
            ) : <p className="text-xs text-fg-4">No leg stop of these round trips has been measured yet.</p>}
            <div className="flex flex-wrap items-center gap-2 text-2xs text-fg-4">
                <span>{data.analysed} of {data.trades} stopped round trips measured{data.pending ? ` · ${data.pending} not yet (${data.pendingFromTape} on the quote tape, from ${data.tapeFrom}; older ones on the minute chain)` : ''}{data.capped ? ` · only the newest ${data.capped}` : ''}.</span>
                {job && !['done', 'failed'].includes(job.status) ? (
                    <span className="text-primary-ink">Measuring… {job.done || 0}/{job.total || job.queuedNow || '?'}{job.leftAfter ? ` (${job.leftAfter} more after this batch)` : ''}</span>
                ) : data.pending > 0 ? (
                    <button type="button" onClick={measure} disabled={start.busy}
                        className="px-2 py-0.5 rounded border border-primary/50 bg-primary/15 text-primary-ink">Measure {Math.min(400, data.pending)} now</button>
                ) : null}
                {(start.err || job?.status === 'failed') && <span className="text-danger">The last measurement failed: {start.err || job.error}</span>}
            </div>
            {data.byMode?.length > 0 && <DataTable dense columns={cols} rows={data.byMode} />}
            {data.byDeployment?.length > 1 && (
                <details>
                    <summary className="text-2xs text-fg-4 cursor-pointer">By deployment ({data.byDeployment.length})</summary>
                    <DataTable dense columns={cols} rows={data.byDeployment} maxHeight={320} />
                </details>
            )}
            {data.rows?.length > 0 && (
                <details>
                    <summary className="text-2xs text-fg-4 cursor-pointer">Every measured stop ({data.rowsShown} of {data.rowsTotal}, newest first)</summary>
                    <DataTable dense maxHeight={420} rows={data.rows.map((r, i) => ({ ...r, _key: `${r.tradeId}-${r.leg}-${i}` }))} columns={[
                        { key: 'stoppedAt', header: 'Stopped (IST)', render: (r) => istTime(r.stoppedAt) },
                        { key: 'name', header: 'Deployment' },
                        { key: 'mode', header: 'Book' },
                        { key: 'leg', header: 'Leg' },
                        { key: 'kind', header: 'What it was', render: (r) => r.kind || <span className="text-fg-5" title={r.why || ''}>not judged</span> },
                        { key: 'secondsPast', header: <span title="How long the option's price stayed past the stop before it first traded back under it">Back under after</span>, align: 'right', render: backAfter },
                        { key: 'peak30', header: <span title="The option's highest price in the 30 minutes after the stop">Peak 30 min</span>, align: 'right', render: (r) => num(r.peak30) },
                        { key: 'exitPrice', header: <span title="What the strategy paid to buy the option back at the stop">Bought back</span>, align: 'right', render: (r) => num(r.exitPrice) },
                        { key: 'priceAtEnd', header: <span title="The option's price when the whole strategy closed">At the exit</span>, align: 'right', render: (r) => num(r.priceAtEnd) },
                        { key: 'stopDid', header: <span title="(At the exit − Bought back) × quantity: + the stop saved that much, − it cost that much">Stop did</span>, align: 'right', render: (r) => <Tone v={r.stopDid} /> },
                        { key: 'resolution', header: 'Prices' },
                    ]} />
                </details>
            )}
            <p className="text-3xs text-fg-5">“Stop did” = (the option's price when the strategy closed − what it was bought back at) × quantity. + means the stop saved that much against holding the leg, − means it cost that much. The price is the last trade, not a fill. Prices are one a second from {data.tapeFrom}; before that about one a minute, so a dip of a few seconds can be missed.</p>
        </div>
    );
}

export function LossAnatomyPanel({ params }) {
    return (
        <Panel title="Leg stops: whipsaw or trend" docs="multi-leg#results-loss-anatomy" defaultOpen={false}
            summary="Every leg stop measured on the prices after it: whipsaw or trend, and what each saved or cost">
            <AnatomyBody params={params} />
        </Panel>
    );
}

// ── P&L explain ──────────────────────────────────────────────────────────────────────────────────────

function ExplainBody({ params }) {
    const { data, err, loading } = useGet(`${API_URL}/multileg/pnl-explain`, params);
    if (err) return <Failed err={err} />;
    if (loading && !data) return <Loading what="the P&L explain" />;
    const t = data.totals || {};
    const steps = [
        { label: 'Time decay', value: t.time || 0 },
        { label: 'Index move', value: t.index || 0 },
        { label: 'IV change', value: t.vol || 0 },
        ...(t.residual ? [{ label: 'Booked vs legs', value: t.residual }] : []),
        { label: 'Charges', value: t.charges || 0 },
    ];
    const cols = [
        { key: 'key', header: '' },
        { key: 'explained', header: 'Trades', align: 'right' },
        { key: 'time', header: 'Time', align: 'right', render: (r) => <Tone v={r.time} /> },
        { key: 'index', header: 'Index', align: 'right', render: (r) => <Tone v={r.index} /> },
        { key: 'vol', header: 'IV', align: 'right', render: (r) => <Tone v={r.vol} /> },
        { key: 'charges', header: 'Charges', align: 'right', render: (r) => <Tone v={r.charges} /> },
        { key: 'net', header: 'Net', align: 'right', render: (r) => <Tone v={r.net} /> },
    ];
    return (
        <div className="space-y-3">
            <DayFilterLine info={data.dayFilter} />
            <p className="text-xs text-fg-3" data-testid="explain-headline">
                {t.explained} round trips explained{t.notExplained ? ` (${t.notExplained} not: ${(t.why || []).map((w) => `${w.why} ×${w.n}`).join('; ')})` : ''}{data.capped ? ` — the newest ${data.capped} only` : ''}.
                {' '}Net <Tone v={t.net} />.
            </p>
            <Waterfall steps={steps} total={t.net} format={(v) => inr(v, { compact: true, sign: true })} />
            <p className="text-2xs text-fg-4">
                Of which slippage (already inside the fills above): entry <Tone v={t.slippageEntry} /> on {t.slippageMeasured?.entry ?? 0} trades,
                {' '}leg stops <Tone v={t.slippageLegStops} /> on {t.slippageMeasured?.legStops ?? 0},
                {' '}final exits <Tone v={t.slippageExit} /> on {t.slippageMeasured?.exit ?? 0}.
                {t.legsWithoutIv ? ` ${t.legsWithoutIv} leg(s) had no IV to imply (at or under intrinsic): their whole move is under “Index move”.` : ''}
            </p>
            {data.byMode?.length > 0 && <DataTable dense columns={cols} rows={data.byMode} />}
            {data.byDeployment?.length > 1 && (
                <details>
                    <summary className="text-2xs text-fg-4 cursor-pointer">By deployment ({data.byDeployment.length})</summary>
                    <DataTable dense columns={cols} rows={data.byDeployment} maxHeight={320} />
                </details>
            )}
            {data.trades?.length > 0 && (
                <details>
                    <summary className="text-2xs text-fg-4 cursor-pointer">Each round trip ({data.shown} of {data.total}, newest first)</summary>
                    <DataTable dense maxHeight={420} rows={data.trades.map((r) => ({ ...r, _key: r.id }))} columns={[
                        { key: 'exitAt', header: 'Exit (IST)', render: (r) => istTime(r.exitAt) },
                        { key: 'name', header: 'Deployment' },
                        { key: 'mode', header: 'Book' },
                        { key: 'indexMovePct', header: 'Index', align: 'right', render: (r) => (r.ok ? `${r.indexMovePct > 0 ? '+' : ''}${num(r.indexMovePct)}%` : '—') },
                        { key: 'time', header: 'Time', align: 'right', render: (r) => (r.ok ? <Tone v={r.time} /> : <span className="text-fg-5" title={r.why}>—</span>) },
                        { key: 'index', header: 'Index', align: 'right', render: (r) => (r.ok ? <Tone v={r.index} /> : '—') },
                        { key: 'vol', header: 'IV', align: 'right', render: (r) => (r.ok ? <Tone v={r.vol} /> : '—') },
                        { key: 'charges', header: 'Charges', align: 'right', render: (r) => (r.ok ? <Tone v={r.charges} /> : '—') },
                        { key: 'net', header: 'Net', align: 'right', render: (r) => <Tone v={r.net} /> },
                    ]} />
                </details>
            )}
            <p className="text-3xs text-fg-5">{data.method}</p>
        </div>
    );
}

/** One round trip's explain (GET /multileg/pnl-explain?ids=<id>): its waterfall, its legs, its slippage. */
function TradeExplainBody({ tradeId }) {
    const params = useMemo(() => ({ ids: String(tradeId) }), [tradeId]);
    const { data, err, loading } = useGet(`${API_URL}/multileg/pnl-explain`, params);
    if (err) return <Failed err={err} />;
    if (loading && !data) return <Loading what="this round trip's P&L explain" />;
    const r = (data?.trades || [])[0];
    if (!r) return <p className="text-3xs text-fg-5 py-1">Not explained: the server has no closed, counted round trip with this id (a quarantined trade is left out, as in every total).</p>;
    if (!r.ok) return <p className="text-3xs text-fg-5 py-1" data-testid="trade-explain-why">Not explained: {r.why}.</p>;
    const steps = [
        { label: 'Time decay', value: r.time || 0 },
        { label: 'Index move', value: r.index || 0 },
        { label: 'IV change', value: r.vol || 0 },
        ...(r.residual ? [{ label: 'Booked vs legs', value: r.residual }] : []),
        { label: 'Charges', value: r.charges || 0 },
    ];
    const s = r.slippage || {};
    const slip = (v, n, what) => (v == null ? `${what} not measured` : <>{what} <Tone v={v} />{n ? ` (${n} leg${n > 1 ? 's' : ''})` : ''}</>);
    return (
        <div className="mt-1 space-y-2" data-testid="trade-explain">
            <p className="text-3xs text-fg-3">
                Net <Tone v={r.net} /> = time decay <Tone v={r.time} /> + index move <Tone v={r.index} />
                {r.indexMovePct != null ? ` (the index ${r.indexMovePct > 0 ? '+' : ''}${num(r.indexMovePct)}%, ${r.indexMove > 0 ? '+' : ''}${num(r.indexMove, 1)} pts)` : ''}
                {' '}+ IV change <Tone v={r.vol} />
                {r.residual ? <> + booked vs legs <Tone v={r.residual} /></> : null}
                {' '}+ charges <Tone v={r.charges} />.
            </p>
            <Waterfall steps={steps} total={r.net} format={(v) => inr(v, { compact: true, sign: true })} />
            <DataTable dense rows={(r.legs || []).map((l, i) => ({ ...l, _key: `${l.leg}-${i}` }))} columns={[
                { key: 'leg', header: 'Leg' },
                { key: 'early', header: 'Closed', render: (l) => (l.early ? 'by its leg stop' : 'with the structure') },
                { key: 'iv', header: 'IV in → out', align: 'right', render: (l) => (l.noIv ? <span className="text-fg-5" title="At or under intrinsic: no IV to imply — its whole move is under the index">{num(l.iv0, 1)} → —</span> : `${num(l.iv0, 1)} → ${num(l.iv1, 1)}`) },
                { key: 'time', header: 'Time', align: 'right', render: (l) => <Tone v={l.time} /> },
                { key: 'index', header: 'Index', align: 'right', render: (l) => <Tone v={l.index} /> },
                { key: 'vol', header: 'IV', align: 'right', render: (l) => <Tone v={l.vol} /> },
                { key: 'gross', header: 'Leg ₹', align: 'right', render: (l) => <Tone v={l.gross} /> },
            ]} />
            <p className="text-3xs text-fg-4">
                Of which slippage (already inside the fills above): {slip(s.entry, s.entryLegs, 'entry')}; {slip(s.legStops, s.legStopLegs, 'leg stops')}; {slip(s.exit, 0, 'the final exit')}.
                {r.noIv ? ` ${r.noIv} leg(s) had no IV to imply (at or under intrinsic): their whole move is under “Index move”.` : ''}
            </p>
            <p className="text-3xs text-fg-5">{data.method}</p>
        </div>
    );
}

/**
 * A round trip's own P&L explain, inside its row in the Results table (user, 5-Dec-2026: "P&L explain for multi-leg
 * trades"). Folded by default and asked only when opened, so "Expand rows" never sends one request per row.
 */
export function TradePnlExplain({ tradeId }) {
    const [open, setOpen] = useState(false);
    if (!tradeId) return null;
    return (
        <div className="mb-2" data-testid="trade-pnl-explain">
            <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
                className="text-3xs text-fg-4 hover:text-fg inline-flex items-center gap-1">
                <span aria-hidden="true">{open ? '▾' : '▸'}</span>P&L explained: time decay, index move, IV change, charges, slippage
            </button>
            {open && <TradeExplainBody tradeId={tradeId} />}
        </div>
    );
}

export function PnlExplainPanel({ params }) {
    return (
        <Panel title="P&L explain: time, index, IV, charges" docs="multi-leg#results-pnl-explain" defaultOpen={false}
            summary="Each round trip's P&L split into what made it — the option prices revalued one input at a time">
            <ExplainBody params={params} />
        </Panel>
    );
}

// ── Exit fill quality ───────────────────────────────────────────────────────────────────────────────

function FillBody({ params }) {
    const { data, err, loading } = useGet(`${API_URL}/multileg/fill-quality`, params);
    const twins = useGet(`${API_URL}/multileg/twins`, {});
    if (err) return <Failed err={err} />;
    if (loading && !data) return <Loading what="the exit fills" />;
    const legCols = [
        { key: 'key', header: '' },
        { key: 'legs', header: 'Legs', align: 'right' },
        { key: 'measured', header: 'With a decision price', align: 'right' },
        { key: 'rupees', header: 'Fill vs decision', align: 'right', render: (r) => <Tone v={r.rupees} /> },
        { key: 'avgPerUnit', header: 'Avg worse /unit', align: 'right', render: (r) => num(r.avgPerUnit) },
        { key: 'p90PerUnit', header: 'p90 /unit', align: 'right', render: (r) => num(r.p90PerUnit) },
        { key: 'worse', header: 'Worse / better', align: 'right', render: (r) => `${r.worse} / ${r.better}` },
        { key: 'medianSeconds', header: 'Median s to fill', align: 'right', render: (r) => (r.medianSeconds == null ? '—' : r.medianSeconds) },
        { key: 'p90Seconds', header: 'p90 s', align: 'right', render: (r) => (r.p90Seconds == null ? '—' : r.p90Seconds) },
    ];
    const exitCols = [
        { key: 'key', header: '' },
        { key: 'trades', header: 'Exits', align: 'right' },
        { key: 'measured', header: 'Measured', align: 'right' },
        { key: 'rupees', header: 'Booked vs decided', align: 'right', render: (r) => <Tone v={r.rupees} /> },
        { key: 'avg', header: 'Avg', align: 'right', render: (r) => <Tone v={r.avg} /> },
        { key: 'worst', header: 'Worst', align: 'right', render: (r) => <Tone v={r.worst} /> },
    ];
    return (
        <div className="space-y-3">
            <DayFilterLine info={data.dayFilter} />
            <div>
                <div className="text-2xs text-fg-4 mb-1">Each leg's exit: the price it was decided at (a leg stop's trigger quote; a final exit's quote when it was decided) against its fill. Positive = worse.</div>
                <DataTable dense columns={legCols} rows={data.legTotals || []} empty="No exit with a decision price yet" />
            </div>
            <details>
                <summary className="text-2xs text-fg-4 cursor-pointer">By book and kind of exit</summary>
                <DataTable dense columns={legCols} rows={data.legs || []} />
            </details>
            <div>
                <div className="text-2xs text-fg-4 mb-1">Whole exits: the gross the fills booked against the gross the exit was decided at.</div>
                <DataTable dense columns={exitCols} rows={data.exitTotals || []} />
            </div>
            {data.worstLegs?.length > 0 && (
                <details>
                    <summary className="text-2xs text-fg-4 cursor-pointer">The worst fills ({data.worstLegs.length})</summary>
                    <DataTable dense maxHeight={360} rows={data.worstLegs.map((r, i) => ({ ...r, _key: `${r.tradeId}-${i}` }))} columns={[
                        { key: 'at', header: 'When (IST)', render: (r) => istTime(r.at || r.exitAt) },
                        { key: 'name', header: 'Deployment' },
                        { key: 'mode', header: 'Book' },
                        { key: 'leg', header: 'Leg' },
                        { key: 'kind', header: 'Exit' },
                        { key: 'decision', header: 'Decided', align: 'right', render: (r) => num(r.decision) },
                        { key: 'fill', header: 'Filled', align: 'right', render: (r) => num(r.fill) },
                        { key: 'rupees', header: '₹', align: 'right', render: (r) => <Tone v={r.rupees} /> },
                        { key: 'seconds', header: 's', align: 'right', render: (r) => (r.seconds == null ? '—' : r.seconds) },
                    ]} />
                </details>
            )}
            <p className="text-3xs text-fg-5">Seconds to fill and the final exit's decision price are recorded from {data.timedFrom}; before that only leg stops have a decision price (their trigger quote).{data.capped ? ` The newest ${data.capped} round trips only.` : ''}</p>
            <div>
                <div className="text-2xs text-fg-4 mb-1">LIVE against its PAPER twin, day by day (the same structure and settings; the gap is what real trading adds):</div>
                {twins.err ? <Failed err={twins.err} /> : twins.data ? <TwinsPanel data={twins.data} /> : <Loading what="the twins" />}
            </div>
        </div>
    );
}

export function FillQualityPanel({ params }) {
    return (
        <Panel title="Exit fills: decided vs filled" docs="multi-leg#results-fill-quality" defaultOpen={false}
            summary="Each exit's decision price against its fill, seconds to fill, and LIVE against its PAPER twin">
            <FillBody params={params} />
        </Panel>
    );
}

// ── Broker reconciliation ────────────────────────────────────────────────────────────────────────────

const todayIst = () => new Date(Date.now() + 330 * 60e3).toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() + 330 * 60e3 - n * 86400e3).toISOString().slice(0, 10);
const fyNow = () => { const d = todayIst(); const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); const s = m >= 4 ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, '0')}`; };

async function downloadCsv(url, params, filename) {
    const r = await axios.get(url, { params: { ...params, format: 'csv' }, responseType: 'blob', timeout: 60000 }).catch(async (e) => {
        // the server's reason arrives as a file too: read it
        let why = null; try { why = JSON.parse(await e.response.data.text()).error; } catch { /* not a reason */ }
        throw why ? new Error(why) : e;
    });
    const href = URL.createObjectURL(r.data);
    const a = document.createElement('a');
    a.href = href; a.download = filename; document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(href), 1000);
}

const NOTE_FIELDS = [
    ['brokerage', 'Brokerage'], ['stt', 'STT'], ['exchangeCharges', 'Exchange'], ['sebiFees', 'SEBI'],
    ['stampDuty', 'Stamp duty'], ['gst', 'GST'], ['otherCharges', 'Other'], ['totalCharges', 'Total charges'], ['netAmount', 'Net amount'],
];

function ContractNoteForm({ onSaved }) {
    const [f, setF] = useState({ day: daysAgo(1) });
    const [msg, setMsg] = useState(null);
    const save = () => axios.post(`${API_URL}/broker/contract-notes`, f)
        .then(() => { setMsg('Saved.'); onSaved(); })
        .catch((e) => setMsg(`Not saved: ${errText(e)}`));
    const input = 'h-7 w-24 bg-slate-800 border border-line rounded px-1 text-xs text-fg-2';
    return (
        <div className="space-y-1" data-testid="contract-note-form">
            <div className="flex flex-wrap items-end gap-2">
                <label className="text-3xs text-fg-5 flex flex-col">Trade date
                    <input type="date" className={input.replace('w-24', 'w-36')} value={f.day || ''} max={todayIst()} onChange={(e) => setF({ ...f, day: e.target.value })} />
                </label>
                <label className="text-3xs text-fg-5 flex flex-col">Note number
                    <input className={input.replace('w-24', 'w-32')} value={f.noteNumber || ''} onChange={(e) => setF({ ...f, noteNumber: e.target.value })} />
                </label>
                {NOTE_FIELDS.map(([k, label]) => (
                    <label key={k} className="text-3xs text-fg-5 flex flex-col">{label} ₹
                        <input inputMode="decimal" className={input} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
                    </label>
                ))}
                <button type="button" onClick={save} className="h-7 px-2 rounded border border-primary/50 bg-primary/15 text-primary-ink text-xs">Save note</button>
            </div>
            <p className="text-3xs text-fg-5">From the contract note Fyers e-mails after each trading day. Enter the total, or the parts it adds up from.{msg ? ` ${msg}` : ''}</p>
        </div>
    );
}

function ReconcileBody() {
    const [range, setRange] = useState({ from: daysAgo(30), to: todayIst() });
    const [month, setMonth] = useState(todayIst().slice(0, 7));
    const [fy, setFy] = useState(fyNow());
    const [snapMsg, setSnapMsg] = useState(null);
    const [dlMsg, setDlMsg] = useState(null);
    const { data, err, loading, reload } = useGet(`${API_URL}/broker/reconcile`, range);
    const stmt = useGet(`${API_URL}/broker/statement`, { month });
    const snapshot = () => {
        setSnapMsg('Reading the broker…');
        axios.post(`${API_URL}/broker/snapshot`, {}, { timeout: 60000 })
            .then((r) => { setSnapMsg(r.data.kept ? `Kept the earlier copy: ${r.data.why}` : `Saved ${r.data.day}: ${r.data.counts?.fills ?? 0} fills, ${r.data.counts?.orders ?? 0} orders${r.data.errors?.length ? ` — ${r.data.errors.join('; ')}` : ''}`); reload(); })
            .catch((e) => setSnapMsg(`Not taken: ${errText(e)}`));
    };
    const dl = (url, params, name) => { setDlMsg(null); downloadCsv(url, params, name).catch((e) => setDlMsg(`Download failed: ${errText(e)}`)); };
    const dateIn = 'h-7 bg-slate-800 border border-line rounded px-1 text-xs text-fg-2';
    const dates = (
            <div className="flex flex-wrap items-end gap-2 text-xs">
                <label className="text-3xs text-fg-5 flex flex-col">From<input type="date" className={dateIn} value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></label>
                <label className="text-3xs text-fg-5 flex flex-col">To<input type="date" className={dateIn} value={range.to} min={range.from} max={todayIst()} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></label>
                <button type="button" onClick={snapshot} className="h-7 px-2 rounded border border-line bg-slate-800 text-fg-3 hover:text-fg">Snapshot now</button>
                {snapMsg && <span className="text-2xs text-fg-4">{snapMsg}</span>}
            </div>
    );
    // the dates stay on the page while other days are read, and when they could not be
    if (!data) return <div className="space-y-3">{dates}{err ? <Failed err={err} /> : loading ? <Loading what="the reconciliation" /> : null}</div>;
    const c = data.counts || {};
    return (
        <div className="space-y-3">
            {dates}
            <p className="text-sm text-fg-2" data-testid="reconcile-headline">
                {c.checked} of {c.orders} LIVE orders checked against the broker's tradebook: {c.ok} match, <span className={c.flagged ? 'text-danger' : ''}>{c.flagged} differ</span>.
                {c.unchecked ? ` ${c.unchecked} are on days with no kept tradebook (unchecked).` : ''}
                {c.unmatchedFills ? ` ${c.unmatchedFills} broker fill(s) belong to no LIVE multi-leg order.` : ''}
            </p>
            <p className="text-3xs text-fg-5">
                Fyers serves only the current session's tradebook, so it is kept each trading day from 15:45 IST
                {data.firstSnapshotDay ? ` (kept since ${istDayLabel(data.firstSnapshotDay)})` : ' (none kept yet — the first is taken after the next close)'}.
                {data.schedule?.note ? ` ${data.schedule.note}.` : ''} A price differs when it is more than {data.priceTolerance} apart.
            </p>
            {data.days?.length > 0 && (
                <DataTable dense maxHeight={300} rows={data.days.map((d) => ({ ...d, _key: d.day }))} columns={[
                    { key: 'day', header: 'Day', render: (d) => istDayLabel(d.day) },
                    { key: 'snapshot', header: 'Broker record', render: (d) => (d.snapshot ? `${d.snapshot.counts?.fills ?? 0} fills · ${d.snapshot.trigger}${d.snapshot.readErrors?.length ? ' · read errors' : ''}` : <span className="text-fg-5">none</span>) },
                    { key: 'orders', header: 'LIVE orders', align: 'right' },
                    { key: 'flagged', header: 'Differ', align: 'right', render: (d) => <span className={d.flagged ? 'text-danger' : ''}>{d.flagged}</span> },
                    { key: 'unchecked', header: 'Unchecked', align: 'right' },
                    { key: 'unclaimedFills', header: 'Unclaimed fills', align: 'right' },
                    { key: 'ours', header: 'Our charges', align: 'right', render: (d) => <span title="This day's LIVE multi-leg orders, each priced on the day it executed with that day's rate card (a positional trade's entry is on its entry day's note)">{plain(d.noteCheck?.ours ?? d.charges?.ours)}</span> },
                    { key: 'note', header: 'Contract note', align: 'right', render: (d) => plain(d.noteCheck?.note ?? d.charges?.note) },
                    { key: 'diff', header: 'Note − ours', align: 'right', render: (d) => { const v = d.noteCheck ? d.noteCheck.diff : d.charges?.diff; return v == null ? '—' : <Tone v={-v}>{signed(v)}</Tone>; } },
                    { key: 'parts', header: 'Parts', render: (d) => <NoteParts n={d.noteCheck} /> },
                ]} />
            )}
            {data.noteCheck?.some((n) => n.note != null) && (
                <details data-testid="note-parts">
                    <summary className="text-2xs text-fg-4 cursor-pointer">Contract notes part by part ({data.noteCheck.filter((n) => n.note != null).length} days) — {data.noteTolerance}</summary>
                    <DataTable dense maxHeight={260} rows={data.noteCheck.filter((n) => n.note != null).map((n) => ({ ...n, _key: n.day }))} columns={[
                        { key: 'day', header: 'Day', render: (n) => istDayLabel(n.day, { year: false }) },
                        ...NOTE_PARTS.map(([k, label]) => ({ key: k, header: label, align: 'right', render: (n) => { const p = n.parts[k]; return p.note == null ? <span className="text-fg-5">{inr(p.ours, { dp: 2 })} / —</span> : <span className={n.flagged.includes(k) ? 'text-danger' : ''} title={`ours ${inr(p.ours, { dp: 2 })} · note ${inr(p.note, { dp: 2 })}`}>{inr(p.ours, { dp: 2 })} / {inr(p.note, { dp: 2 })}</span>; } })),
                        { key: 'otherCharges', header: 'Other (note)', align: 'right', render: (n) => (n.otherCharges == null ? '—' : inr(n.otherCharges, { dp: 2 })) },
                    ]} />
                    <p className="text-3xs text-fg-5 mt-1">Each cell is ours / the note's. A day whose broker fills include ones no LIVE multi-leg order claims (a single-leg or manual trade) is marked: the note carries those too.</p>
                </details>
            )}
            {data.rows?.some((r) => r.checked && !r.ok) && (
                <div>
                    <div className="text-2xs text-danger mb-1">Orders that differ from the broker</div>
                    <DataTable dense maxHeight={320} rows={data.rows.filter((r) => r.checked && !r.ok).map((r, i) => ({ ...r, _key: `${r.tradeId}-${r.kind}-${i}` }))} columns={[
                        { key: 'day', header: 'Day', render: (r) => istDayLabel(r.day, { year: false }) },
                        { key: 'name', header: 'Deployment' },
                        { key: 'kind', header: '' },
                        { key: 'leg', header: 'Leg' },
                        { key: 'orderId', header: 'Order' },
                        { key: 'ours', header: 'Ours', align: 'right', render: (r) => `${r.ours.qty} @ ${num(r.ours.price)}` },
                        { key: 'broker', header: 'Broker', align: 'right', render: (r) => (r.broker ? `${r.broker.qty} @ ${num(r.broker.vwap)}` : '—') },
                        { key: 'flags', header: 'Difference', render: (r) => r.flags.join('; ') },
                        { key: 'priceDiffRupees', header: '₹', align: 'right', render: (r) => <Tone v={r.priceDiffRupees} /> },
                    ]} />
                </div>
            )}
            {data.unmatchedFills?.length > 0 && (
                <details>
                    <summary className="text-2xs text-fg-4 cursor-pointer">Broker fills no LIVE multi-leg order claims ({data.unmatchedShown}) — a single-leg trade, a manual order or the broker's own square-off</summary>
                    <DataTable dense maxHeight={260} rows={data.unmatchedFills.map((f, i) => ({ ...f, _key: `${f.day}-${f.orderId}-${i}` }))} columns={[
                        { key: 'day', header: 'Day', render: (f) => istDayLabel(f.day, { year: false }) },
                        { key: 'orderId', header: 'Order' },
                        { key: 'symbol', header: 'Symbol' },
                        { key: 'side', header: 'Side', render: (f) => (f.side === 1 ? 'BUY' : f.side === -1 ? 'SELL' : '—') },
                        { key: 'qty', header: 'Qty', align: 'right' },
                        { key: 'vwap', header: 'Avg price', align: 'right', render: (f) => num(f.vwap) },
                    ]} />
                </details>
            )}
            <details>
                <summary className="text-2xs text-fg-4 cursor-pointer">Contract notes ({data.notes?.length || 0} in these dates)</summary>
                <div className="mt-2 space-y-2">
                    <ContractNoteForm onSaved={reload} />
                    {data.notes?.length > 0 && (
                        <DataTable dense rows={data.notes.map((n) => ({ ...n, _key: n.day }))} columns={[
                            { key: 'day', header: 'Day', render: (n) => istDayLabel(n.day) },
                            { key: 'noteNumber', header: 'Note' },
                            { key: 'totalCharges', header: 'Charges', align: 'right', render: (n) => plain(n.totalCharges) },
                            { key: 'netAmount', header: 'Net amount', align: 'right', render: (n) => signed(n.netAmount) },
                            { key: 'del', header: '', render: (n) => <button type="button" className="text-3xs text-fg-5 hover:text-danger" onClick={() => axios.delete(`${API_URL}/broker/contract-notes/${n.day}`).then(reload).catch((e) => setDlMsg(`Note of ${istDayLabel(n.day)} not removed: ${errText(e)}`))}>remove</button> },
                        ]} />
                    )}
                </div>
            </details>
            <div className="border-t border-line-0 pt-2 space-y-2">
                <div className="flex flex-wrap items-end gap-2 text-xs">
                    <label className="text-3xs text-fg-5 flex flex-col">Monthly statement<input type="month" className={dateIn} value={month} max={todayIst().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
                    <button type="button" className="h-7 px-2 rounded border border-line bg-slate-800 text-fg-3 hover:text-fg" onClick={() => dl(`${API_URL}/broker/statement`, { month }, `live-statement-${month}.csv`)}>Download CSV</button>
                    <label className="text-3xs text-fg-5 flex flex-col">F&amp;O tax P&amp;L (financial year)
                        <select className={dateIn} value={fy} onChange={(e) => setFy(e.target.value)}>
                            {[0, 1, 2].map((k) => { const s = Number(fyNow().slice(0, 4)) - k; const v = `${s}-${String((s + 1) % 100).padStart(2, '0')}`; return <option key={v} value={v}>FY {v}</option>; })}
                        </select>
                    </label>
                    <button type="button" className="h-7 px-2 rounded border border-line bg-slate-800 text-fg-3 hover:text-fg" onClick={() => dl(`${API_URL}/broker/tax-pnl`, { fy }, `fno-pnl-FY${fy}.csv`)}>Download CSV</button>
                    {dlMsg && <span className="text-2xs text-danger">{dlMsg}</span>}
                </div>
                {stmt.err && <p className="text-2xs text-danger">The statement of {month} could not be read: {stmt.err}</p>}
                {stmt.data && (
                    <p className="text-2xs text-fg-4" data-testid="statement-line">
                        {month}: {stmt.data.trades} LIVE round trips on {stmt.data.tradingDays} days — gross {signed(stmt.data.gross)}, charges {plain(stmt.data.charges)} (our estimate{stmt.data.notesEntered ? `; contract notes on ${stmt.data.notesEntered} day(s): ${plain(stmt.data.noteCharges)}` : '; no contract note entered'}), net <Tone v={stmt.data.net} />.
                        {stmt.data.byDeployment?.length ? ` ${stmt.data.byDeployment.map((d) => `${d.name} ${signed(d.net)}`).join(' · ')}` : ''}
                    </p>
                )}
                <p className="text-3xs text-fg-5">The tax file lists each contract leg of each LIVE round trip closed in the year, turnover as the absolute profit or loss of each (ICAI Guidance Note on Tax Audit), charges as the platform estimated them. For your records and your accountant — not tax advice.</p>
            </div>
        </div>
    );
}

export function ReconcilePanel() {
    return (
        <Panel title="Broker reconciliation (LIVE)" docs="multi-leg#results-reconcile" defaultOpen={false}
            summary="Every LIVE order against the Fyers tradebook, charges against the contract notes, the monthly statement and the F&O tax P&L">
            <ReconcileBody />
        </Panel>
    );
}
