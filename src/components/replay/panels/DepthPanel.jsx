/** The book of one contract, and where the open interest stands: what the record holds, and what it does not. */
import React from 'react';
import { useChannel } from '../hooks';
import { DASH, inr, lotsText, px, qty, quoteWords, upDown } from '../fmt';
import { depthExtra } from '../engine/costs';
import { toTick } from '../engine/broker';

const SIZES = [1, 2, 5, 10, 20, 50];

function Book({ session, sym }) {
    const { i } = useChannel(session, 'clock');
    const { market: m, values } = session, info = m.info(sym), q = info && m.quote(sym, i);
    if (!info) return null;
    if (!q || !q.kind) return <p className="text-2xs text-fg-5 p-2">{info.name} has no quote yet.</p>;
    const lots = (units) => (units > 0 ? Math.floor(units / info.lot) : null);
    const avg = (side, n) => {
        const best = side === 'BUY' ? q.ask : q.bid, there = side === 'BUY' ? q.aq : q.bq;
        if (best == null) return null;
        const D = there > 0 ? Math.max(1, Math.floor(there / info.lot)) : m.rules.depth.lots, dir = side === 'BUY' ? 1 : -1;
        return toTick(best + dir * (values.depthCost ? depthExtra({ lots: n, D, half: q.half, tick: info.tick }) : 0), info.tick, dir);
    };
    return (
        <section className="border border-line-0 rounded-md p-2 text-2xs tabular-nums" aria-label={`Book of ${info.short}`}>
            <h3 className="text-xs font-semibold text-fg mb-1">{info.short} <span className="font-normal text-fg-5">{quoteWords(q)[0]}</span></h3>
            <div className="grid grid-cols-2 gap-px rounded overflow-hidden mb-2">
                <div className="bg-info/10 px-2 py-1.5"><span className="text-3xs text-fg-5 block">Bid</span><span className="text-sm text-info font-semibold">{px(q.bid)}</span><span className="block text-fg-4">{q.bq ? `${qty(q.bq)} units, ${lotsText(lots(q.bq))}` : DASH}</span></div>
                <div className="bg-danger/10 px-2 py-1.5 text-right"><span className="text-3xs text-fg-5 block">Ask</span><span className="text-sm text-danger font-semibold">{px(q.ask)}</span><span className="block text-fg-4">{q.aq ? `${qty(q.aq)} units, ${lotsText(lots(q.aq))}` : DASH}</span></div>
            </div>
            <table className="w-full"><thead className="text-3xs text-fg-5"><tr><th className="text-left font-normal">An order now of</th><th className="text-right font-normal">sells at</th><th className="text-right font-normal">buys at</th></tr></thead>
                <tbody>{SIZES.map((n) => <tr key={n} className="border-t border-line-0/60"><td className="py-0.5">{lotsText(n)}</td><td className="text-right">{px(avg('SELL', n))}</td><td className="text-right">{px(avg('BUY', n))}</td></tr>)}</tbody></table>
        </section>
    );
}

/** Open interest by strike: calls to the left, puts to the right. */
function OpenInterest({ session, expiry }) {
    const { i } = useChannel(session, 'clock');
    const { market: m, values } = session, list = m.strikes(expiry), { at } = m.atm(expiry, i), n = Math.min(values.chainStrikes, 12);
    const rows = list.slice(Math.max(0, at - n), at + n + 1).map((r) => ({ k: r.k, ce: (r.CE && m.facts(r.CE, i)) || {}, pe: (r.PE && m.facts(r.PE, i)) || {} }));
    const max = Math.max(1, ...rows.flatMap((r) => [r.ce.oi || 0, r.pe.oi || 0])), top = (s) => rows.reduce((a, r) => ((r[s].oi || 0) > ((a && a[s].oi) || 0) ? r : a), null);
    if (!rows.length || max === 1) return <p className="text-2xs text-fg-5 p-2">No open interest is stored for this moment.</p>;
    return (
        <section className="border border-line-0 rounded-md p-2 text-2xs tabular-nums" aria-label="Open interest by strike">
            <h3 className="text-xs font-semibold text-fg mb-1">Open interest</h3>
            <p className="text-3xs text-fg-5 mb-1">Most calls at {(top('ce') || {}).k ?? DASH}, most puts at {(top('pe') || {}).k ?? DASH}. The small number is the change since yesterday.</p>
            {rows.map((r) => (
                <div key={r.k} className={`grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 py-px ${list[at] && list[at].k === r.k ? 'bg-card-2' : ''}`}>
                    <span className="flex items-center justify-end gap-1"><span className={`text-3xs ${upDown(r.ce.oiChange)}`}>{r.ce.oiChange == null ? '' : qty(r.ce.oiChange)}</span><span className="text-3xs text-fg-4">{qty(r.ce.oi)}</span><span className="h-2 bg-danger/70 rounded-l" style={{ width: `${(45 * (r.ce.oi || 0)) / max}%` }} /></span>
                    <span className="w-12 text-center text-fg-2">{r.k}</span>
                    <span className="flex items-center gap-1"><span className="h-2 bg-success/70 rounded-r" style={{ width: `${(45 * (r.pe.oi || 0)) / max}%` }} /><span className="text-3xs text-fg-4">{qty(r.pe.oi)}</span><span className={`text-3xs ${upDown(r.pe.oiChange)}`}>{r.pe.oiChange == null ? '' : qty(r.pe.oiChange)}</span></span>
                </div>
            ))}
        </section>
    );
}

export default function DepthPanel({ session, syms, expiry }) {
    const { free } = useChannel(session, 'book');
    return (
        <div className="p-2 space-y-2 overflow-auto h-full">
            {syms.map((s) => <Book key={s} session={session} sym={s} />)}
            <p className="text-3xs text-fg-5">Only the best bid and ask were ever recorded, not the five levels behind them. What a larger order pays is worked out from the units quoted, or from the depth measured on recorded days. Funds left: {inr(free)}.</p>
            {session.market.has(expiry) && <OpenInterest session={session} expiry={expiry} />}
        </div>
    );
}
