/** The contract of an option chart or ticket card: its strike in a list around the money, and one strike up or down. */
import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useChannel } from './hooks';
import Pop, { PopItem } from './Pop';
import { px } from './fmt';
import { atMoney, neighbour } from './choice';

function Strikes({ session, expiry, side, sym, onPick, close }) {
    const { market: m, i } = session, list = m.strikes(expiry).filter((r) => r[side]), money = atMoney(m, expiry, side, i);
    const at = list.findIndex((r) => r[side] === money), n = session.values.chainStrikes, near = list.slice(Math.max(0, at - n), at + n + 1);
    return (<>
        <PopItem onClick={() => { onPick(money); close(); }} hint="at the money">{(m.info(money) || { short: '' }).short}</PopItem>
        <div className="border-t border-line-0 my-1" />
        {near.map((r) => <PopItem key={r.k} on={r[side] === sym} hint={px(m.ltp(r[side], i))} onClick={() => { onPick(r[side]); close(); }}>{r.k} {side}{r[side] === money ? ' ·' : ''}</PopItem>)}
    </>);
}

export default function StrikePicker({ session, expiry, side, sym, onPick, up = false }) {
    useChannel(session, 'ui');                                   // a contract's options may have just loaded
    const { market: m } = session, info = sym ? m.info(sym) : null, low = info ? neighbour(m, sym, -1) : null, high = info ? neighbour(m, sym, 1) : null;
    const step = 'text-fg-5 hover:text-fg disabled:opacity-30 leading-none';
    return (
        <span className="inline-flex items-center">
            <Pop up={up} title={side === 'CE' ? 'Choose the call' : 'Choose the put'} className={`!text-xs font-semibold ${side === 'CE' ? '!text-danger' : '!text-success'}`} label={info ? info.short : side === 'CE' ? 'Call' : 'Put'}>
                {(close) => (m.has(expiry) ? <Strikes session={session} expiry={expiry} side={side} sym={sym} onPick={onPick} close={close} /> : <p className="p-2 text-xs text-fg-5">The options are loading.</p>)}
            </Pop>
            <span className="inline-flex flex-col">
                <button type="button" className={step} disabled={!high} onClick={() => onPick(high)} aria-label="One strike up" title="One strike up"><ChevronUp className="w-3 h-3" aria-hidden="true" /></button>
                <button type="button" className={step} disabled={!low} onClick={() => onPick(low)} aria-label="One strike down" title="One strike down"><ChevronDown className="w-3 h-3" aria-hidden="true" /></button>
            </span>
        </span>
    );
}
