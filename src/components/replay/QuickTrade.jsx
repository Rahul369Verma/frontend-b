/** Sell and Buy at the market right on a chart, with the ticket's lots, stop and target. */
import React from 'react';
import { useChannel } from './hooks';
import { DASH, lotsText, px } from './fmt';
import { orderFrom } from './trade';

export default function QuickTrade({ session, sym, ticket, trade }) {
    const { i } = useChannel(session, 'clock'), { market: m, values } = session, info = sym ? m.info(sym) : null;
    if (!info || !info.tradable) return null;
    const q = m.quote(sym, i), send = (side) => trade.place(orderFrom({ ticket, info, side, type: 'MARKET', bufferPct: values.stopBufferPct }));
    const cls = 'px-2 py-0.5 rounded text-2xs font-semibold tabular-nums text-white disabled:opacity-40 hover:brightness-110';
    return (
        <div className="flex items-center gap-1 px-1.5 py-1 border-b border-line-0 flex-shrink-0">
            <button type="button" disabled={!q} onClick={() => send('SELL')} aria-label={`Sell ${info.short} at the market`} className={`${cls} bg-danger-fill`}>Sell {q ? px(q.bid) : DASH}</button>
            <span className="text-2xs text-fg-5 px-1">{lotsText(ticket.lots)}</span>
            <button type="button" disabled={!q} onClick={() => send('BUY')} aria-label={`Buy ${info.short} at the market`} className={`${cls} bg-info-fill`}>Buy {q ? px(q.ask) : DASH}</button>
            {ticket.sl > 0 && <span className="text-3xs text-fg-5">SL {ticket.unit === 'pct' ? `${ticket.sl}%` : `₹${ticket.sl}`}</span>}
            {ticket.tp > 0 && <span className="text-3xs text-fg-5">TP {ticket.unit === 'pct' ? `${ticket.tp}%` : `₹${ticket.tp}`}</span>}
        </div>
    );
}
