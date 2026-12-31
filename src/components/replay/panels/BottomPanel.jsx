/** Positions, orders, trades, journal and result, in the strip under the charts. */
import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Download, Undo2 } from 'lucide-react';
import EquityChart from '../../viz/EquityChart';
import { StatTile } from '../../viz/primitives';
import { useChannel } from '../hooks';
import { DASH, ago, inr, istTime, px, upDown } from '../fmt';
import { PRODUCTS, isLive } from '../engine/broker';
import { NumberField } from './TradePanel';
import { statsOf, tradesCsv } from '../stats';

const th = 'px-2 py-1 font-medium text-left whitespace-nowrap', td = 'px-2 py-1 whitespace-nowrap tabular-nums', num = `${td} text-right`;
const small = 'px-1.5 py-0.5 rounded border border-line-2 text-2xs text-fg-3 hover:text-fg hover:bg-card-2 disabled:opacity-40';
const Table = ({ head, children }) => <table className="w-full text-xs text-fg-3"><thead className="sticky top-0 bg-surface text-3xs uppercase text-fg-5 z-[1]"><tr className="border-b border-line-0">{head.map((h, k) => <th key={k} scope="col" className={`${th} ${h.startsWith('>') ? '!text-right' : ''}`}>{h.replace('>', '')}</th>)}</tr></thead><tbody>{children}</tbody></table>;
const Nothing = ({ children }) => <p className="text-xs text-fg-5 text-center py-6 px-3">{children}</p>;

/** A stop or target typed into the table: sent when the field is left or Enter is pressed. */
function Level({ value, label, tick, onSet }) {
    const [v, setV] = useState(undefined);
    const send = () => { if (v !== undefined && v !== value) onSet(v || null); setV(undefined); };
    return <NumberField label={label} value={v === undefined ? value : v} step={tick} onChange={setV} onBlur={send} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} placeholder="none" className="!w-20 !py-0.5" />;
}

function Positions({ session, trade, onPick }) {
    const { positions } = useChannel(session, 'book'), { market: m } = session;
    if (!positions.length) return <Nothing>No open position. Buy or sell from the ticket, the option chain or right on a chart.</Nothing>;
    return (
        <Table head={['Contract', 'Product', '>Lots', '>Average', '>LTP', '>P&L', 'Stop loss', 'Target', 'Best / worst', '']}>
            {positions.map((p) => {
                const info = m.info(p.sym), n = Math.abs(p.units) / p.lot;
                return (
                    <tr key={p.key} className="border-b border-line-0/60 hover:bg-card-2">
                        <td className={td}><button type="button" className="text-fg hover:underline" onClick={() => onPick(p.sym)}>{info ? info.name : p.sym}</button></td>
                        <td className={td}>{PRODUCTS[p.product]}</td>
                        <td className={`${num} font-semibold ${p.units > 0 ? 'text-info' : 'text-danger'}`}>{p.units > 0 ? '+' : '-'}{n} <span className="font-normal text-fg-5">({p.units})</span></td>
                        <td className={num}>{px(p.avg)}</td><td className={num}>{px(p.ltp)}</td>
                        <td className={`${num} font-semibold ${upDown(p.pnl)}`}>{inr(p.pnl, { sign: true })}</td>
                        <td className={td}><Level value={p.sl ? p.sl.trigger : null} label={`Stop loss of ${info ? info.short : ''}`} tick={info ? info.tick : 0.05} onSet={(v) => session.protect(p.key, { sl: v ? { trigger: v, trail: p.sl ? p.sl.trail : null } : null })} />{p.sl && p.sl.trail ? <span className="text-3xs text-fg-5 ml-1">trails by {px(p.sl.trail)}</span> : null}</td>
                        <td className={td}><Level value={p.tp ? p.tp.price : null} label={`Target of ${info ? info.short : ''}`} tick={info ? info.tick : 0.05} onSet={(v) => session.protect(p.key, { tp: v || null })} /></td>
                        <td className={`${td} text-2xs`}><span className="text-success">{inr(p.best, { sign: true })}</span> / <span className="text-danger">{inr(p.worst, { sign: true })}</span></td>
                        <td className={`${td} text-right space-x-1`}>
                            {n > 1 && <button type="button" className={small} onClick={() => trade.exit(p.key, Math.floor(n / 2))}>Exit half</button>}
                            <button type="button" className={small} onClick={() => trade.reverse(p)}>Reverse</button>
                            <button type="button" className={`${small} !text-danger`} onClick={() => trade.exit(p.key)}>Exit</button>
                        </td>
                    </tr>
                );
            })}
        </Table>
    );
}

const STATUS = { OPEN: ['Waiting', 'text-warning'], WAITING: ['Waiting for trigger', 'text-warning'], PART: ['Part filled', 'text-warning'], FILLED: ['Filled', 'text-success'], CANCELLED: ['Cancelled', 'text-fg-5'], REJECTED: ['Refused', 'text-danger'] };
function Orders({ session, trade, onChange }) {
    const { orders } = useChannel(session, 'book'), { market: m } = session;
    if (!orders.length) return <Nothing>No order yet.</Nothing>;
    const mine = new Set(session.log.filter((e) => e.k === 'order').map((e) => e.id));
    return (
        <Table head={['Time', 'Contract', 'Order', '>Lots', '>Price', '>Filled at', '>Charges', 'Status', '']}>
            {[...orders].reverse().map((o) => {
                const [word, tone] = STATUS[o.status], live = isLive(o), info = m.info(o.sym);
                return (
                    <tr key={o.id} className="border-b border-line-0/60 hover:bg-card-2">
                        <td className={td}>{istTime(o.t)}</td><td className={td}>{info ? info.name : o.sym}</td>
                        <td className={td}><span className={o.side === 'BUY' ? 'text-info' : 'text-danger'}>{o.side === 'BUY' ? 'Buy' : 'Sell'}</span> {o.type === 'STOP' ? 'stop' : o.type.toLowerCase()}{o.tag ? ` · ${o.tag}` : ''}</td>
                        <td className={num}>{o.filled && o.filled < o.units ? `${o.filled / o.lot} of ` : ''}{o.lots}</td>
                        <td className={num}>{o.type === 'MARKET' ? 'market' : o.trigger && live && o.status === 'WAITING' ? `${px(o.trigger)} → ${px(o.price)}` : px(o.price)}</td>
                        <td className={num}>{o.avg ? px(o.avg) : DASH}</td><td className={num}>{o.charges ? px(o.charges) : DASH}</td>
                        <td className="px-2 py-1 max-w-md"><span className={tone}>{word}</span>{o.reason && <span className="text-2xs text-fg-5"> {o.reason}</span>}</td>
                        <td className={`${td} text-right space-x-1`}>
                            {live && <button type="button" className={small} onClick={() => onChange(o.id)}>Change</button>}
                            {live && <button type="button" className={small} onClick={() => trade.cancel(o.id)}>Cancel</button>}
                            {mine.has(o.id) && <button type="button" className={small} title="Go back to the moment before this order, as if it had not been placed" onClick={() => trade.undo(o)}><Undo2 className="w-3 h-3 inline" aria-hidden="true" /> Go back here</button>}
                        </td>
                    </tr>
                );
            })}
        </Table>
    );
}

function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

function Trades({ session }) {
    const { trades } = useChannel(session, 'book'), { market: m } = session;
    if (!trades.length) return <Nothing>No trade is closed yet.</Nothing>;
    return (<>
        <div className="flex justify-end px-2 pt-1"><button type="button" className={small} onClick={() => download(`replay-${m.u}-${m.day}.csv`, tradesCsv(trades, m))}><Download className="w-3 h-3 inline" aria-hidden="true" /> CSV</button></div>
        <Table head={['#', 'Contract', 'Side', '>Lots', '>In', '>Out', 'Held', 'Closed by', '>Best / worst', '>Charges', '>Net']}>
            {[...trades].reverse().map((t) => (
                <tr key={t.n} className="border-b border-line-0/60 hover:bg-card-2">
                    <td className={td}>{t.n}</td><td className={td}>{(m.info(t.sym) || { name: t.sym }).name}</td><td className={`${td} ${t.side === 'BUY' ? 'text-info' : 'text-danger'}`}>{t.side === 'BUY' ? 'Bought' : 'Sold'}</td>
                    <td className={num}>{t.lots}</td><td className={num}>{px(t.entry)} <span className="text-3xs text-fg-5">{istTime(t.tIn, { seconds: false })}</span></td><td className={num}>{px(t.exit)} <span className="text-3xs text-fg-5">{istTime(t.tOut, { seconds: false })}</span></td>
                    <td className={td}>{ago(t.tOut - t.tIn)}</td><td className={td}>{t.why}</td><td className={`${num} text-2xs`}>{inr(t.best, { sign: true })} / {inr(t.worst, { sign: true })}</td>
                    <td className={num}>{px(t.charges)}</td><td className={`${num} font-semibold ${upDown(t.net)}`}>{inr(t.net, { sign: true })}</td>
                </tr>
            ))}
        </Table>
    </>);
}

function Journal({ session }) {
    const { news } = useChannel(session, 'book'), { note, name } = useChannel(session, 'ui');
    const box = 'w-full bg-card-2 border border-line-2 rounded px-2 py-1.5 text-xs text-fg';
    return (
        <div className="grid md:grid-cols-2 gap-3 p-2 h-full min-h-0">
            <div className="flex flex-col gap-1.5 min-h-0">
                <input value={name} onChange={(e) => session.setName(e.target.value)} placeholder="Name of this session" aria-label="Name of this session" className={box} maxLength={120} />
                <textarea value={note} onChange={(e) => session.setNote(e.target.value)} placeholder="Why did you enter? What did you see? What will you do differently?" aria-label="Your notes" className={`${box} flex-1 min-h-20 resize-none`} maxLength={20000} />
            </div>
            <ol className="overflow-auto text-2xs space-y-0.5" aria-label="What happened">
                {[...news].reverse().map((x, k) => <li key={news.length - k} className="flex gap-2"><span className="text-fg-5 tabular-nums">{istTime(x.t)}</span><span className={x.kind === 'bad' ? 'text-danger' : x.kind === 'good' ? 'text-fg-2' : 'text-fg-4'}>{x.text}</span></li>)}
                {!news.length && <li className="text-fg-5">Orders, fills and refusals are written down here by themselves.</li>}
            </ol>
        </div>
    );
}

function Result({ session }) {
    const book = useChannel(session, 'book'), { market: m } = session, s = statsOf(book.trades);
    const tone = (x) => (x > 0 ? 'positive' : x < 0 ? 'negative' : 'neutral');
    const tiles = [
        ['Net so far', inr(book.money.net, { sign: true }), `after ${inr(book.money.charges)} charges`, tone(book.money.net)], ['Win rate', s.n ? `${Math.round(s.winRate)}%` : DASH, s.n ? `${s.wins} of ${s.n} trades` : 'no trade closed'],
        ['Average win / loss', s.n ? `${inr(s.avgWin)} / ${inr(s.avgLoss)}` : DASH, s.factor == null ? '' : `profit factor ${s.factor.toFixed(2)}`], ['Deepest fall', inr(-book.maxDrawdown), 'from the best point'],
        ['Kept of the best', s.kept == null ? DASH : `${Math.round(s.kept)}%`, 'of what winning trades showed at their best'], ['Average time held', s.n ? ago(s.held) : DASH, ''],
    ];
    const rows = book.trades.reduce((a, t) => [...a, { cum: (a.length ? a[a.length - 1].cum : 0) + t.net, net: t.net, t: t.tOut, reason: t.why }], []);
    return (
        <div className="p-2 space-y-2">
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">{tiles.map(([label, value, hint, t]) => <StatTile key={label} label={label} value={value} hint={hint} tone={t} />)}</div>
            {rows.length > 0 && <EquityChart rows={rows} unit="trade" storageKey="replay-result" tipLabel={(r) => `trade #${r.i}, ${istTime(r.t, { seconds: false })}, ${(m.info(book.trades[r.i - 1].sym) || { short: '' }).short}, ${r.reason}`} />}
        </div>
    );
}

export default function BottomPanel({ session, tab, onTab, open, onOpen, trade, onPick, onChangeOrder }) {
    const book = useChannel(session, 'book'), { margin, saved } = useChannel(session, 'ui');
    const { money } = book, tabs = [['positions', 'Positions', book.positions.length], ['orders', 'Orders', book.live], ['trades', 'Trades', book.trades.length], ['journal', 'Journal', 0], ['result', 'Result', 0]];
    const save = session.watching ? 'The AI trader\'s day: nothing is saved unless you take over' : { none: 'Not saved yet: it is saved with the first order', saved: 'Saved', saving: 'Saving…', failed: `Not saved: ${saved.error}` }[saved.state];
    return (
        <section aria-label="Account" className="bg-surface border border-line-0 rounded flex flex-col min-h-0 h-full">
            <div className="flex items-center gap-1 px-1 border-b border-line-0 flex-shrink-0 overflow-x-auto">
                <div role="tablist" aria-label="Account" className="flex">
                    {tabs.map(([id, name, n]) => <button key={id} type="button" role="tab" aria-selected={open && tab === id} onClick={() => { onTab(id); onOpen(true); }} className={`px-2.5 py-1.5 text-xs border-b-2 -mb-px whitespace-nowrap ${open && tab === id ? 'border-primary text-fg' : 'border-transparent text-fg-5 hover:text-fg-3'}`}>{name}{n > 0 && <span className="ml-1 text-2xs text-fg-5">({n})</span>}</button>)}
                </div>
                <span className="flex-1" />
                <span className={`text-3xs whitespace-nowrap ${saved.state === 'failed' ? 'text-danger' : 'text-fg-6'} max-md:hidden`} role="status">{save}</span>
                <span className="text-xs whitespace-nowrap px-2 tabular-nums" title={`Booked ${inr(money.realised, { sign: true })}, open ${inr(money.open, { sign: true })}, charges ${inr(money.charges)}`}><span className="text-fg-5">P&amp;L</span> <b className={upDown(money.net)} data-testid="replay-net">{inr(money.net, { sign: true })}</b></span>
                <span className="text-xs whitespace-nowrap px-2 tabular-nums max-md:hidden" title={`Started with ${inr(book.capital)}; blocked ${inr(margin.rupees)}`}><span className="text-fg-5">Funds</span> <b className={book.free < 0 ? 'text-danger' : 'text-fg'}>{inr(book.free)}</b></span>
                <button type="button" onClick={() => onOpen(!open)} aria-expanded={open} aria-label={open ? 'Fold this panel' : 'Open this panel'} className="p-1 text-fg-5 hover:text-fg">{open ? <ChevronDown className="w-4 h-4" aria-hidden="true" /> : <ChevronUp className="w-4 h-4" aria-hidden="true" />}</button>
            </div>
            {open && (
                <div className="flex-1 min-h-0 overflow-auto">
                    {tab === 'positions' && <Positions session={session} trade={trade} onPick={onPick} />}
                    {tab === 'orders' && <Orders session={session} trade={trade} onChange={onChangeOrder} />}
                    {tab === 'trades' && <Trades session={session} />}
                    {tab === 'journal' && <Journal session={session} />}
                    {tab === 'result' && <Result session={session} />}
                </div>
            )}
        </section>
    );
}

