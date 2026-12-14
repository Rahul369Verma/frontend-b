/**
 * SellersVsBuyersPanel — who is winning today, the option SELLERS or the BUYERS, per index,
 * and is the index trending or going nowhere (backend src/domain/market/marketState.js,
 * GET /api/market/sellers-vs-buyers).
 *
 * The link between the two engines (user, 13-Dec-2026): the multi-leg book sells exactly the
 * straddle shown here, so "sellers" is what our own short-premium structures are living
 * through, and "our multi-leg book" is their real P&L on that index. The single-leg engine
 * stamps the same reading on every trade it opens.
 *
 * WHAT IT DOES NOT CLAIM. On 2,839 measured instants the sellers' P&L so far did not predict
 * what an option buyer makes afterwards: the premium has already repriced the move. What
 * the market state gate can act on is the direction of a trending market (shown here as
 * "for buyers"). See the "What this measures" fold.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { Scale } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Card, Chip, DataTable, Spinner, Placeholder } from '../viz/primitives';
import { inr, istTime, pnlTone } from '../viz/tokens.js';
import { usePolling } from '../../hooks/usePolling.js';
import useRemWidth from '../../hooks/useRemWidth.js';
import useCollapse from '../../hooks/useCollapse.js';
import {
    stateMeta, shortIndex, fmtMove, fmtPct, fmtOneWay, fmtVol, sellersTone, sellersWord, premiumWord, summaryLine,
} from './marketStateFormat.js';

const dash = <span className="text-fg-5">—</span>;
const WIDE_REM = 70;

/** The sellers' P&L since 09:20 as a tiny line (one point per chain snapshot). */
export function SellerSparkline({ path, width = 96, height = 24 }) {
    const pts = (path || []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[2]));
    if (pts.length < 2) return null;
    const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
    const vals = pts.map((p) => p[2]);
    const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const span = hi - lo || 1;
    const x = (t) => (t1 > t0 ? ((t - t0) / (t1 - t0)) * (width - 2) + 1 : 1);
    const y = (v) => height - 1 - ((v - lo) / span) * (height - 2);
    const d = pts.map((p) => `${x(p[0]).toFixed(1)},${y(p[2]).toFixed(1)}`).join(' ');
    const last = vals[vals.length - 1];
    return (
        <svg width={width} height={height} role="img" aria-label={`sellers' P&L since 09:20, now ${fmtPct(last)}`} className="inline-block align-middle">
            <line x1="0" x2={width} y1={y(0)} y2={y(0)} className="stroke-line" strokeWidth="1" strokeDasharray="2 2" />
            <polyline points={d} fill="none" strokeWidth="1.5" className={last >= 0 ? 'stroke-warning' : 'stroke-info'} />
        </svg>
    );
}

function OurBook({ book, kind }) {
    if (!book) return <span className="text-fg-5">none</span>;
    if (kind === 'today') {
        const parts = [];
        if (book.open) parts.push(`${book.open} open${book.sellersOpen ? ` (${book.sellersOpen} selling)` : ''}`);
        if (book.tradesToday) parts.push(`${book.tradesToday} closed`);
        return (
            <span title={`open MTM ${inr(book.openMtm, { sign: true })} + booked today ${inr(book.realizedToday, { sign: true })}${book.unmarked ? ` · ${book.unmarked} open without a mark yet` : ''}`}>
                <span className={pnlTone(book.net)}>{inr(book.net, { sign: true })}</span>
                {parts.length > 0 && <span className="text-fg-5"> · {parts.join(', ')}</span>}
            </span>
        );
    }
    return (
        <span title={`${book.trades} multi-leg trade${book.trades === 1 ? '' : 's'} entered that day (${book.sellerTrades} selling premium)`}>
            <span className={pnlTone(book.net)}>{inr(book.net, { sign: true })}</span>
            <span className="text-fg-5"> · {book.trades} trade{book.trades === 1 ? '' : 's'}</span>
        </span>
    );
}

function StateChip({ day }) {
    const m = stateMeta(day && day.state);
    const why = day && !day.ok && day.reason ? day.reason : null;
    return <Chip tone={m.tone} title={why || undefined}>{m.label}</Chip>;
}

function SellersCell({ seller, path }) {
    if (!seller || !seller.ok) return <span className="text-fg-5" title={seller && seller.reason}>{seller && seller.reason ? 'no chain read' : '—'}</span>;
    const prem = premiumWord(seller.vsThetaPct);
    return (
        <span className="inline-flex items-center gap-2" title={`ATM ${seller.strike} straddle (${seller.expiry}) sold at 09:20 for ₹${seller.refPremium}, now ₹${seller.premium}.${seller.thetaPct != null ? ` Time decay alone would have paid ${fmtPct(seller.thetaPct)}.` : ''}${prem ? ` ${prem}.` : ''}`}>
            <Chip tone={sellersTone(seller.sellerPct)}>{sellersWord(seller.sellerPct)}</Chip>
            <SellerSparkline path={path} />
        </span>
    );
}

export default function SellersVsBuyersPanel() {
    const [data, setData] = useState(null);
    const [err, setErr] = useState(null);
    // controlled + remembered here, so the poll runs exactly while the card is open
    const { open, setOpen } = useCollapse({ storageKey: 'dash:sellersVsBuyers', defaultOpen: false });
    const wrapRef = useRef(null);
    const rem = useRemWidth(wrapRef);
    const wide = rem == null || rem >= WIDE_REM;

    const load = useCallback(async () => {
        try {
            const r = await axios.get(`${API_URL}/market/sellers-vs-buyers`);
            setData(r.data);
            setErr(null);
        } catch (e) {
            setErr(e.response?.data?.error || e.message);
        }
    }, []);
    // a minute is the chain's own cadence; nothing to fetch while folded
    usePolling(load, 60 * 1000, { enabled: open });

    const indexes = useMemo(() => (data && Array.isArray(data.indexes) ? data.indexes : []), [data]);
    const kind = data && data.bookKind;

    const columns = [
        { key: 'index', header: 'Index', render: (r) => <span className="font-medium">{shortIndex(r.symbol)}</span> },
        { key: 'state', header: 'Market', render: (r) => <StateChip day={r.dayState} /> },
        { key: 'move', header: 'Move vs priced day', align: 'right', render: (r) => {
            const d = r.dayState;
            if (!d || d.move == null) return dash;
            return <span title={`moved ${fmtMove(d.move)} of the day's priced move (±${Math.round(d.pricedDay)} pts from India VIX)`}>{fmtMove(d.move)}</span>;
        } },
        { key: 'eff', header: 'One-way', align: 'right', render: (r) => (r.dayState && r.dayState.efficiency != null ? fmtOneWay(r.dayState.efficiency).replace(' one-way', '') : dash) },
        { key: 'sellers', header: 'Sellers since 09:20', render: (r) => <SellersCell seller={r.seller} path={r.path} /> },
        { key: 'speed', header: 'Last 30 min', align: 'right', render: (r) => (r.seller && r.seller.ok && r.seller.speedPct != null ? <span title="change in the sellers' P&L over the last ~30 minutes">{fmtPct(r.seller.speedPct)}</span> : dash) },
        { key: 'iv', header: 'ATM IV', align: 'right', render: (r) => (r.seller && r.seller.ok && r.seller.ivChange != null ? <span title={`${r.seller.ivRef} → ${r.seller.iv}`}>{fmtVol(r.seller.ivChange)}</span> : dash) },
        { key: 'book', header: kind === 'today' ? 'Our multi-leg today' : 'Our multi-leg that day', align: 'right', render: (r) => <OurBook book={r.ourBook} kind={kind} /> },
    ];

    const session = data && data.session;
    const right = session ? (
        <span className="inline-flex items-center gap-1.5">
            <Chip tone={session.source === 'live' ? 'live' : 'muted'}>{session.label}</Chip>
        </span>
    ) : null;

    return (
        <Card ref={wrapRef} title="Sellers vs buyers" icon={Scale} docs="dashboard#sellers-vs-buyers"
            open={open} onOpenChange={setOpen}
            summary={indexes.length ? summaryLine(indexes) : 'how the option sellers are doing, and whether the market is trending or going nowhere'}
            right={right}>
            {err && <Placeholder>Could not read the market state: {err}</Placeholder>}
            {!data && !err && <Spinner label="Reading the chain…" />}
            {data && (
                <div className="space-y-3">
                    {(data.notes || []).length > 0 && (
                        <ul className="text-2xs text-warning space-y-0.5">{data.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                    )}
                    {wide ? (
                        <DataTable dense columns={columns} rows={indexes.map((x) => ({ ...x, _key: x.symbol }))} empty="No index read yet" />
                    ) : (
                        <div className="grid gap-2">
                            {indexes.map((r) => (
                                <div key={r.symbol} className="rounded border border-line/60 p-2 text-xs space-y-1">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-medium">{shortIndex(r.symbol)}</span>
                                        <StateChip day={r.dayState} />
                                    </div>
                                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-fg-4">
                                        <span>move {fmtMove(r.dayState && r.dayState.move)}</span>
                                        <span>{fmtOneWay(r.dayState && r.dayState.efficiency)}</span>
                                        <span>IV {r.seller && r.seller.ok ? fmtVol(r.seller.ivChange) : '—'}</span>
                                    </div>
                                    <SellersCell seller={r.seller} path={r.path} />
                                    <div className="text-fg-4">our multi-leg: <OurBook book={r.ourBook} kind={kind} /></div>
                                    {r.read && r.read.buyers && <div className="text-fg-5">{r.read.buyers}</div>}
                                </div>
                            ))}
                        </div>
                    )}
                    {wide && (
                        <ul className="text-2xs text-fg-4 space-y-0.5">
                            {indexes.filter((r) => r.read && r.read.buyers).map((r) => (
                                <li key={r.symbol}><span className="font-medium text-fg-3">{shortIndex(r.symbol)}</span>: {r.read.buyers}</li>
                            ))}
                        </ul>
                    )}
                    {indexes.some((r) => r.lastSnapshotAt) && (
                        <p className="text-3xs text-fg-5">
                            Last chain snapshot {istTime(indexes.map((r) => r.lastSnapshotAt).filter(Boolean).sort().pop(), { seconds: false })} IST
                            {indexes.some((r) => r.stale && r.lastSnapshotAt) && session && session.source === 'live' ? ' · some indexes have no snapshot in the last 5 minutes' : ''}
                        </p>
                    )}
                    <details className="text-2xs text-fg-4">
                        <summary className="cursor-pointer">What this measures, and what it does not</summary>
                        <div className="mt-1 space-y-1">
                            <p><b>Sellers</b>: an ATM straddle of the nearest expiry sold at 09:20 and marked on the real chain, the same structure our multi-leg book sells. "Time decay alone" is what that straddle would have paid if spot and IV had not moved.</p>
                            <p><b>Move vs priced day</b>: today's move from the open ÷ the index's one-day implied move (India VIX's previous close × the index's measured IV ratio ÷ √252). <b>One-way</b>: how much of the day's range is net move. Trending = moved ≥ 0.4 of a priced day, ≥ 50% one-way. Sideways = moved under 0.2.</p>
                            <p><b>Measured before this was built</b> (real option prices, 57 sessions × 6 indices): the sellers' P&L so far did <i>not</i> predict what a buyer makes afterwards (the premium has already repriced the move). After a big one-way move, buying <i>with</i> it beat buying against it in Sep–Dec 2026, but on the previous year of index data the same pattern was a coin flip. On our real single-leg trades the against-the-trend rule would have blocked none (the breakout strategies already trade with the move).</p>
                            <p>So every single-leg trade now carries this reading (<code>market_state</code>), and the per-strategy <code>market_state_gate</code> is <b>off</b> unless you choose <i>shadow</i> (record what it would block) or <i>enforce</i>. Test it on any strategy in the Backtester first.</p>
                        </div>
                    </details>
                </div>
            )}
        </Card>
    );
}
