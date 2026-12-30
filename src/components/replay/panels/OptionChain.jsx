/**
 * The option chain as it stood at the replay clock. `wide`: every column, calls left and puts right of the strike, as a
 * broker's chain shows it; else the slim one beside the charts. A row's price opens its chart; B and S trade it.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useChannel } from '../hooks';
import { DASH, chg, pctOf, px, qty, upDown } from '../fmt';
import { shortDate } from '../engine/market';
import { Spinner } from '../../viz/primitives';

const COLS = [
    { id: 'oi', name: 'OI', tip: 'Open interest at the start of this minute' }, { id: 'oiChg', name: 'OI chg', tip: 'Change of open interest since yesterday' }, { id: 'vol', name: 'Volume', tip: 'Units traded so far today' },
    { id: 'theta', name: 'Theta', greek: true, tip: '₹ a day' }, { id: 'vega', name: 'Vega', greek: true, tip: '₹ for one point of IV' }, { id: 'gamma', name: 'Gamma', greek: true }, { id: 'delta', name: 'Delta', greek: true },
    { id: 'iv', name: 'IV', tip: 'Implied volatility, percent a year' }, { id: 'bid', name: 'Bid' }, { id: 'ask', name: 'Ask' }, { id: 'ltp', name: 'LTP', tip: 'Last price and its change since yesterday' },
];

/** The expiries of the day, as buttons; one not loaded yet loads when it is chosen. */
export function Expiries({ session, value, onChange }) {
    const { parts } = useChannel(session, 'ui');
    return (
        <div role="group" aria-label="Expiry" className="flex items-center gap-1 flex-wrap">
            {session.market.rules.expiries.map((e) => {
                const p = parts[e.expiry], on = e.expiry === value;
                const when = e.calendarDays === 0 ? 'today' : `${e.calendarDays} day${e.calendarDays === 1 ? '' : 's'}`;
                return (
                    <button key={e.expiry} type="button" aria-pressed={on} onClick={() => onChange(e.expiry)} title={`${e.monthly ? 'Monthly' : 'Weekly'}, ${when}`}
                        className={`px-2 py-0.5 rounded-full border text-2xs whitespace-nowrap ${on ? 'bg-primary/15 border-primary/40 text-primary-ink' : 'border-line-2 text-fg-4 hover:text-fg'}`}>
                        {session.values.hideDate ? when : shortDate(e.expiry)}{e.monthly ? ' M' : ''}{p && p.state === 'loading' ? ` ${Math.round(p.pct || 0)}%` : ''}
                    </button>
                );
            })}
            {!session.market.rules.expiries.length && <span className="text-2xs text-fg-5">No options are stored for this day.</span>}
        </div>
    );
}

/** What an expiry is doing when its options are not on the screen yet. */
export function PartState({ session, expiry }) {
    const { parts } = useChannel(session, 'ui'), p = parts[expiry];
    if (p && p.state === 'ready') return null;
    if (p && p.state === 'failed') return <div className="p-4 text-xs text-danger">{p.error} <button type="button" className="underline" onClick={() => session.loadExpiry(expiry)}>Try again</button></div>;
    return <div className="p-4"><Spinner label={p && p.phase ? `${p.phase} ${Math.round(p.pct || 0)}%` : 'Loading the options…'} /></div>;
}

function cell(id, m, f, q, d, i, sym) {
    if (id === 'oi') return qty(f.oi);
    if (id === 'oiChg') return f.oiChange == null ? DASH : <span className={upDown(f.oiChange)}>{qty(f.oiChange)}</span>;
    if (id === 'vol') return d ? qty(d.volume) : DASH;
    if (id === 'iv') return f.iv == null ? DASH : f.iv.toFixed(1);
    if (id === 'delta') return f.delta == null ? DASH : f.delta.toFixed(2);
    if (id === 'gamma') return f.gamma == null ? DASH : f.gamma.toFixed(4);
    if (id === 'theta' || id === 'vega') return f[id] == null ? DASH : f[id].toFixed(1);
    if (id === 'bid' || id === 'ask') return !q || q[id] == null ? DASH : <span className={q.kind === 'est' ? 'text-fg-5 italic' : ''} title={q.kind === 'est' ? 'Estimated: no quote was recorded at this moment' : q[id === 'bid' ? 'bq' : 'aq'] ? `${qty(q[id === 'bid' ? 'bq' : 'aq'])} units` : undefined}>{px(q[id])}</span>;
    return !d ? <span title={sym ? 'It has not traded yet today' : 'No prices of this contract are stored'}>{DASH}</span> : <><span className="font-semibold text-fg">{px(d.ltp)}</span> <span className={`text-3xs ${upDown(d.change)}`}>{pctOf(d.changePct, 1)}</span></>;
}

const Row = React.memo(function Row({ session, r, i, cols, side, maxOi, itm, onPick, onTrade, wide, chosen }) {
    const m = session.market, sym = r[side];
    const d = sym ? m.day_(sym, i) : null, f = (sym && m.facts(sym, i)) || {}, q = sym ? m.quote(sym, i) : null;
    const list = side === 'CE' ? cols : [...cols].reverse();
    return list.map((c, j) => {
        const price = c.id === 'ltp', bar = c.id === 'oi' && maxOi > 0 && f.oi > 0 ? Math.min(100, (100 * f.oi) / maxOi) : 0;
        return (
            <td key={c.id} className={`relative ${wide ? 'px-1.5' : 'px-1'} py-1 tabular-nums whitespace-nowrap ${side === 'PE' ? 'text-left' : 'text-right'} ${itm ? (side === 'CE' ? 'bg-warning/10' : 'bg-info/10') : ''} ${j === 0 && side === 'CE' ? 'pl-2' : ''}`}>
                {bar > 0 && <span aria-hidden="true" className={`absolute bottom-0 h-0.5 ${side === 'CE' ? 'right-0 bg-danger' : 'left-0 bg-success'}`} style={{ width: `${bar}%` }} />}
                {price && sym ? (
                    <span className={`relative inline-flex items-center gap-1 ${side === 'PE' ? 'flex-row-reverse' : ''}`}>
                        {/* beside the price where there is room; over the open interest in the slim chain */}
                        <span className={`inline-flex gap-0.5 ${wide ? '' : `absolute z-[1] ${side === 'PE' ? 'left-full' : 'right-full'}`} opacity-0 group-hover/row:opacity-100 focus-within:opacity-100`}>
                            <button type="button" onClick={() => onTrade(sym, 'BUY')} disabled={!d} aria-label={`Buy ${r.k} ${side}`} className="w-5 h-5 rounded text-3xs font-bold bg-info-fill text-white disabled:opacity-40">B</button>
                            <button type="button" onClick={() => onTrade(sym, 'SELL')} disabled={!d} aria-label={`Sell ${r.k} ${side}`} className="w-5 h-5 rounded text-3xs font-bold bg-danger-fill text-white disabled:opacity-40">S</button>
                        </span>
                        <button type="button" onClick={() => onPick(sym, side)} aria-label={`Open the chart of ${r.k} ${side}`} title="Open its chart" className={`px-1 rounded hover:bg-card-2 ${chosen === sym ? 'ring-1 ring-primary' : ''}`}>{cell(c.id, m, f, q, d, i, sym)}</button>
                    </span>
                ) : cell(c.id, m, f, q, d, i, sym)}
            </td>
        );
    });
});

export default function OptionChain({ session, expiry, onExpiry, onPick, onTrade, wide = false, ce, pe }) {
    const { i } = useChannel(session, 'clock');
    useChannel(session, 'ui');
    const [greeks, setGreeks] = useState(false), [all, setAll] = useState(false);
    const { market: m, values } = session, mid = useRef(null);
    const loaded = m.has(expiry), list = m.strikes(expiry), { at, spot, outside } = m.atm(expiry, i), oi = m.oiTotals(expiry, i);
    const n = wide ? values.chainStrikes : Math.min(values.chainStrikes, 12);
    const rows = all ? list : list.slice(Math.max(0, at - n), at + n + 1);
    const cols = wide ? COLS.filter((c) => !c.greek || greeks) : COLS.filter((c) => c.id === 'ltp' || c.id === 'oi');
    const maxOi = useMemo(() => Math.max(0, ...rows.flatMap((r) => ['CE', 'PE'].map((s) => (r[s] ? (m.facts(r[s], i) || {}).oi || 0 : 0)))), [rows, m, i]);
    useEffect(() => { if (loaded && mid.current) mid.current.scrollIntoView({ block: 'center' }); }, [loaded, expiry, wide]);
    const e = m.expiries.get(expiry), atm = at >= 0 ? list[at] : null;
    const iv = atm ? ['CE', 'PE'].map((s) => atm[s] && m.facts(atm[s], i).iv).filter((x) => x > 0) : [];
    const lot = atm && (m.info(atm.CE) || m.info(atm.PE) || {});
    const above = rows.findIndex((r) => spot != null && r.k > spot);     // the price sits on the line above this row
    const head = (side) => (side === 'CE' ? cols : [...cols].reverse()).map((c) => <th key={side + c.id} scope="col" title={c.tip} className={`px-1.5 py-1 font-medium ${side === 'PE' ? 'text-left' : 'text-right'}`}>{c.name}</th>);
    return (
        <div className="flex flex-col min-h-0 h-full">
            <div className="flex items-center gap-x-3 gap-y-1 flex-wrap px-2 py-1.5 border-b border-line-0 text-2xs text-fg-4 flex-shrink-0">
                <Expiries session={session} value={expiry} onChange={onExpiry} />
                {loaded && <>
                    {iv.length > 0 && <span>ATM IV <b className="text-fg">{(iv.reduce((s, x) => s + x, 0) / iv.length).toFixed(1)}</b></span>}
                    {e && <span>{e.calendarDays === 0 ? 'Expires today' : `${e.calendarDays} days left`}</span>}
                    {lot && lot.lot && <span title={lot.lotSource && lot.lotSource.source === 'trades' ? 'Read off this day\'s own trades' : lot.lotSource && lot.lotSource.asOf ? `As of ${lot.lotSource.asOf}` : undefined}>Lot <b className="text-fg">{lot.lot}</b></span>}
                    {oi.pcr != null && <span title="Put open interest ÷ call open interest, over the stored strikes">PCR <b className="text-fg">{oi.pcr.toFixed(2)}</b></span>}
                </>}
                {wide && loaded && (<span className="ml-auto inline-flex gap-3">
                    <label className="inline-flex items-center gap-1"><input type="checkbox" checked={greeks} onChange={(x) => setGreeks(x.target.checked)} />Greeks</label>
                    <label className="inline-flex items-center gap-1"><input type="checkbox" checked={all} onChange={(x) => setAll(x.target.checked)} />All {list.length} strikes</label>
                </span>)}
            </div>
            {outside && <p className="px-2 py-1 text-2xs text-warning bg-warning/10 flex-shrink-0">The market has moved past the strikes stored for this day: there is no at-the-money option to show.</p>}
            {!loaded ? <PartState session={session} expiry={expiry} /> : (
                <div className="flex-1 min-h-0 overflow-auto">
                    <table className="w-full text-xs text-fg-3 border-collapse">
                        <thead className="sticky top-0 z-10 bg-surface text-3xs uppercase text-fg-5">
                            <tr><th scope="colgroup" colSpan={cols.length} className="py-1 text-center text-danger">Calls</th><th /><th scope="colgroup" colSpan={cols.length} className="py-1 text-center text-success">Puts</th></tr>
                            <tr className="border-b border-line-0">{head('CE')}<th scope="col" className="px-2 text-center">Strike</th>{head('PE')}</tr>
                        </thead>
                        <tbody>
                            {rows.map((r, j) => (
                                <React.Fragment key={r.k}>
                                    {j === above && (
                                        <tr ref={mid}><td colSpan={cols.length * 2 + 1} className="p-0 relative h-0 border-t border-success/60"><span className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 z-[5] px-2 rounded-full bg-success-fill text-white text-3xs font-semibold tabular-nums whitespace-nowrap">{px(spot)}{!wide ? '' : ` (${chg((m.day_(m.undOf(expiry), i) || {}).change)})`}</span></td></tr>
                                    )}
                                    <tr className={`group/row border-b border-line-0/60 hover:bg-card-2 ${list[at] === r ? 'font-medium' : ''}`}>
                                        <Row session={session} r={r} i={i} cols={cols} side="CE" maxOi={maxOi} itm={spot != null && r.k < spot} onPick={onPick} onTrade={onTrade} wide={wide} chosen={ce} />
                                        <th scope="row" className={`px-2 text-center tabular-nums font-semibold bg-card-2 ${list[at] === r ? 'text-primary-ink' : 'text-fg-2'}`}>{r.k}</th>
                                        <Row session={session} r={r} i={i} cols={cols} side="PE" maxOi={maxOi} itm={spot != null && r.k > spot} onPick={onPick} onTrade={onTrade} wide={wide} chosen={pe} />
                                    </tr>
                                </React.Fragment>
                            ))}
                        </tbody>
                    </table>
                    {!rows.length && <p className="p-4 text-xs text-fg-5">No strike of this expiry has a price yet.</p>}
                    {wide && <p className="px-2 py-2 text-3xs text-fg-5">Prices in italics are estimated from the last trade and the measured spread. Greeks, IV and open interest are as of the start of each minute.</p>}
                </div>
            )}
        </div>
    );
}
