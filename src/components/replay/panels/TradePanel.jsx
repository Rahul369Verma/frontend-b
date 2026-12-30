/** The order ticket: size, product and stops once, then one card for the call and one for the put (and a commodity's future). */
import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Segmented } from '../../viz/primitives';
import { useChannel } from '../hooks';
import { DASH, inr, lotsText, pctOf, px, qty, quoteWords, upDown, whole } from '../fmt';
import { orderFrom } from '../trade';
import { PartState } from './OptionChain';

const TYPES = [{ v: 'MARKET', label: 'Market' }, { v: 'LIMIT', label: 'Limit' }, { v: 'STOP', label: 'Stop' }];
const PRODUCTS = [{ v: 'INTRADAY', label: 'Intraday', hint: 'Closed for you before the market closes' }, { v: 'NORMAL', label: 'Overnight', hint: 'Can be carried to the next day' }];
const field = 'bg-card-2 border border-line-2 rounded px-1.5 py-1 text-xs text-fg tabular-nums w-full';

const shownAs = (v) => (v == null || v === 0 ? '' : String(v));

/**
 * A number the user types: empty means none. `required`: there is always one (lots). Then an emptied box, or one below
 * `min`, is only somebody still typing: the number stays what it was, and the box shows it again when it is left.
 */
export function NumberField({ value, onChange, label, step = 'any', min = 0, required = false, className = '', onBlur, ...rest }) {
    const [text, setText] = useState(shownAs(value)), [seen, setSeen] = useState(value);
    if (value !== seen) { setSeen(value); if (Number(text || 0) !== Number(value || 0)) setText(shownAs(value)); }
    const typed = (t) => { setText(t); const v = t === '' ? null : Number(t); if (!required || v >= min) onChange(v); };
    const left = (e) => { if (required) setText(shownAs(value)); if (onBlur) onBlur(e); };
    return <input type="number" inputMode="decimal" aria-label={label} title={label} step={step} min={min} value={text} className={`${field} ${className}`} onChange={(e) => typed(e.target.value)} onBlur={left} {...rest} />;
}

/** What each side of the ticket would block, asked from the server's margin rules a moment after the last change. */
function useNeed(session, sym, ticket, moment) {
    const [need, setNeed] = useState({ key: null });
    const { market } = session, info = market.info(sym), key = `${market.day}|${sym}|${ticket.lots}|${ticket.product}|${moment}`;
    useEffect(() => {
        if (!info || !info.tradable || !(ticket.lots >= 1)) return undefined;
        let on = true;
        const t = setTimeout(() => {
            const ask = (side) => session.askMargin({ sym, side, type: 'MARKET', lots: ticket.lots, product: ticket.product }).catch((e) => ({ error: e.message }));
            Promise.all([ask('BUY'), ask('SELL')]).then(([BUY, SELL]) => { if (on) setNeed({ key, BUY, SELL }); });
        }, 500);
        return () => { on = false; clearTimeout(t); };
    }, [session, sym, ticket.lots, ticket.product, key, info]);
    return need.key === key ? need : null;
}

function Card({ session, sym, side, ticket, trade, picker, expiry, name }) {
    const { i } = useChannel(session, 'clock'), book = useChannel(session, 'book');
    const [price, setPrice] = useState(null);
    const { market: m, values } = session, info = sym ? m.info(sym) : null;
    const minute = m.minuteOf(i), need = useNeed(session, sym, ticket, `${Math.floor(minute / 5)}|${book.positions.length}|${book.live}`);
    if (!info) return <section className="border border-line-0 rounded-md"><div className="px-2 pt-2">{picker}</div><PartState session={session} expiry={expiry} /></section>;
    const d = m.day_(sym, i), q = m.quote(sym, i), mine = book.positions.filter((p) => p.sym === sym);
    const at = ticket.type === 'MARKET' ? null : price ?? (d ? d.ltp : null);
    const send = (s) => trade.place(orderFrom({ ticket, info, side: s, price: at, bufferPct: values.stopBufferPct }));
    const range = d && d.high > d.low ? (100 * (d.ltp - d.low)) / (d.high - d.low) : null;
    const why = need && ['BUY', 'SELL'].map((s) => need[s] && need[s].ok === false && !need[s].error && need[s]).find(Boolean);
    const button = (s) => (
        <button key={s} type="button" onClick={() => send(s)} disabled={!d} className={`flex-1 rounded px-2 py-1.5 text-white text-xs font-semibold disabled:opacity-40 ${s === 'BUY' ? 'bg-info-fill hover:brightness-110' : 'bg-danger-fill hover:brightness-110'}`}>
            {s === 'BUY' ? 'Buy' : 'Sell'} <span className="tabular-nums font-normal">{ticket.type !== 'MARKET' ? px(at) : q ? px(s === 'BUY' ? q.ask : q.bid) : DASH}</span>
        </button>
    );
    return (
        <section aria-label={name} className={`border rounded-md p-2 space-y-1.5 ${side === 'CE' ? 'border-danger/30' : side === 'PE' ? 'border-success/30' : 'border-line-0'}`}>
            <div className="flex items-center justify-between gap-2">{picker}
                {d ? <span className="text-right tabular-nums"><span className="text-sm font-semibold text-fg">{px(d.ltp)}</span> <span className={`text-2xs ${upDown(d.change)}`}>{pctOf(d.changePct)}</span></span> : <span className="text-2xs text-fg-5">not traded yet</span>}
            </div>
            {ticket.type !== 'MARKET' && <div className="flex items-center gap-2 text-2xs text-fg-5">{ticket.type === 'STOP' ? 'Trigger' : 'Price'}<NumberField label={`${ticket.type === 'STOP' ? 'Trigger' : 'Limit'} price of ${info.short}`} value={at} step={info.tick} onChange={setPrice} />
                <button type="button" className="text-2xs text-primary-ink whitespace-nowrap" onClick={() => setPrice(d ? d.ltp : null)}>LTP</button></div>}
            <div className="flex gap-1.5">{button('SELL')}{button('BUY')}</div>
            {q && q.kind && (
                <div className="flex justify-between text-3xs text-fg-5 tabular-nums">
                    <span>Bid {px(q.bid)}{q.bq ? ` × ${qty(q.bq)}` : ''}</span>
                    <span title={quoteWords(q)[1]}>{quoteWords(q)[0]}</span>
                    <span>Ask {px(q.ask)}{q.aq ? ` × ${qty(q.aq)}` : ''}</span>
                </div>
            )}
            {range != null && (
                <div className="flex items-center gap-1.5 text-3xs text-fg-5 tabular-nums" title="Low and high of the day so far">{px(d.low)}<span className="relative flex-1 h-1 rounded bg-card-2"><span className="absolute -top-0.5 w-1 h-2 rounded bg-fg-3" style={{ left: `calc(${range}% - 2px)` }} /></span>{px(d.high)}</div>
            )}
            <p className="text-3xs text-fg-5">{need && need.BUY && !need.BUY.error ? <>Blocks {inr(need.SELL.extra)} to sell, {inr(need.BUY.extra)} to buy {lotsText(ticket.lots)} ({whole(ticket.lots * info.lot)} units)</> : need && need.BUY && need.BUY.error ? need.BUY.error : `${lotsText(ticket.lots)} = ${whole(ticket.lots * info.lot)} units`}</p>
            {why && <p className="text-3xs text-warning">{why.why}</p>}
            {mine.map((p) => (
                <div key={p.key} className="flex items-center justify-between gap-2 rounded bg-card-2 px-2 py-1 text-2xs tabular-nums">
                    <span className={p.units > 0 ? 'text-info' : 'text-danger'}>{p.units > 0 ? 'Bought' : 'Sold'} {lotsText(Math.abs(p.units) / p.lot)} at {px(p.avg)}</span>
                    <span className={upDown(p.pnl)}>{inr(p.pnl, { sign: true })}</span>
                    <button type="button" onClick={() => trade.exit(p.key)} className="px-1.5 py-0.5 rounded border border-line-2 text-fg-3 hover:text-fg">Exit</button>
                </div>
            ))}
        </section>
    );
}

export default function TradePanel({ session, ticket, onTicket, trade, cards }) {
    const book = useChannel(session, 'book'), { margin, busy, costsWhy } = useChannel(session, 'ui');
    const set = (p) => onTicket({ ...ticket, ...p }), lots = Math.max(1, Math.round(ticket.lots || 1));
    const bump = (k) => set({ lots: Math.max(1, lots + k) });
    return (
        <div className="p-2 space-y-2 overflow-auto h-full">
            {costsWhy && <p className="text-xs text-danger border border-danger/40 rounded p-2">Orders are off: {costsWhy}. Reload the page.</p>}
            <div className="grid grid-cols-2 gap-2 items-end">
                <div><span className="block text-2xs text-fg-5 mb-0.5">Lots</span>
                    <div className="flex">
                        <button type="button" onClick={() => bump(-1)} aria-label="One lot less" className="px-1.5 border border-line-2 rounded-l text-fg-3 hover:bg-card-2"><Minus className="w-3 h-3" aria-hidden="true" /></button>
                        <NumberField label="Lots" value={lots} step={1} min={1} required onChange={(v) => set({ lots: Math.round(v) })} className="text-center !rounded-none" />
                        <button type="button" onClick={() => bump(1)} aria-label="One lot more" className="px-1.5 border border-line-2 rounded-r text-fg-3 hover:bg-card-2"><Plus className="w-3 h-3" aria-hidden="true" /></button>
                    </div>
                </div>
                <Segmented options={PRODUCTS} value={ticket.product} onChange={(product) => set({ product })} />
            </div>
            <Segmented options={TYPES} value={ticket.type} onChange={(type) => set({ type })} className="w-full [&>button]:flex-1 [&>button]:justify-center" />
            <div className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
                <div className="text-2xs text-fg-5">Stop loss<NumberField label={`Stop loss, ${ticket.unit === 'pct' ? '% from the entry' : '₹ from the entry'}`} value={ticket.sl} onChange={(sl) => set({ sl })} placeholder="none" /></div>
                <div className="text-2xs text-fg-5">Target<NumberField label={`Target, ${ticket.unit === 'pct' ? '% from the entry' : '₹ from the entry'}`} value={ticket.tp} onChange={(tp) => set({ tp })} placeholder="none" /></div>
                <Segmented options={[{ v: 'pct', label: '%' }, { v: 'rs', label: '₹' }]} value={ticket.unit} onChange={(unit) => set({ unit })} />
            </div>
            <label className="flex items-center gap-1.5 text-2xs text-fg-4"><input type="checkbox" checked={!!ticket.trail} disabled={!(ticket.sl > 0)} onChange={(e) => set({ trail: e.target.checked })} />Trail the stop behind the best price</label>
            {cards.map((c) => <Card key={`${c.side}|${c.sym}`} session={session} ticket={ticket} trade={trade} {...c} />)}
            <div className="flex gap-1.5">
                <button type="button" disabled={!book.positions.length || busy} onClick={() => trade.exitAll()} className="flex-1 rounded border border-danger/40 text-danger px-2 py-1.5 text-xs disabled:opacity-40 hover:bg-danger/10">Exit all</button>
                <button type="button" disabled={!book.live} onClick={() => trade.cancelAll()} className="flex-1 rounded border border-line-2 text-fg-3 px-2 py-1.5 text-xs disabled:opacity-40 hover:bg-card-2">Cancel orders</button>
            </div>
            <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-2xs text-fg-5 tabular-nums">
                <dt>Funds left</dt><dd className={`text-right ${book.free < 0 ? 'text-danger' : 'text-fg-2'}`}>{inr(book.free)}</dd>
                <dt>Blocked</dt><dd className="text-right text-fg-2">{inr(margin.rupees)}</dd>
            </dl>
            {book.free < 0 && <p className="text-2xs text-danger">The account is short by {inr(-book.free)}. A broker would ask for the money or close positions.</p>}
            {margin.state === 'failed' && <p className="text-2xs text-warning">The margin shown is from before: {margin.error}</p>}
        </div>
    );
}
