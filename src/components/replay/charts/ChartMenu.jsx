/** The menu at a price: opened by the "+" beside the price axis, a right click, or a long press. */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { px } from '../fmt';
import { PopItem } from '../Pop';
import { newId } from './drawings';

export default function ChartMenu({ menu, onClose, box, info, ltp, trade, sym, view, draw }) {
    const me = useRef(null);
    const [at, setAt] = useState({ left: menu.x, top: menu.y });
    useLayoutEffect(() => {
        const b = box.current, m = me.current;
        if (b && m) setAt({ left: Math.max(4, Math.min(menu.x, b.clientWidth - m.offsetWidth - 6)), top: Math.max(4, Math.min(menu.y, b.clientHeight - m.offsetHeight - 6)) });
    }, [menu, box]);
    useEffect(() => {
        const out = (e) => { if (me.current && !me.current.contains(e.target)) onClose(); };
        const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
        document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', key, true);
        return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true); };
    }, [onClose]);
    const { price, drawing } = menu, p = px(price), below = ltp != null && price < ltp;
    const go = (f) => () => { f(); onClose(); };
    const held = trade.positionsOf(sym);
    return (
        <div ref={me} role="menu" className="absolute z-30 bg-card border border-line-2 rounded-md shadow-xl p-1 min-w-52" style={at}>
            {drawing && (<>
                <PopItem danger onClick={go(() => draw.remove(sym, drawing.id))} hint="Del">Delete this drawing</PopItem>
                <PopItem onClick={go(() => draw.edit(sym, { ...drawing, locked: !drawing.locked }))}>{drawing.locked ? 'Unlock it' : 'Lock it in place'}</PopItem>
                <div className="border-t border-line-0 my-1" />
            </>)}
            {info && info.tradable && ltp != null && (<>
                <PopItem onClick={go(() => trade.at(sym, below ? 'BUY' : 'SELL', 'LIMIT', price))} hint="waits">{below ? 'Buy' : 'Sell'} limit at {p}</PopItem>
                <PopItem onClick={go(() => trade.at(sym, below ? 'SELL' : 'BUY', 'STOP', price))} hint="waits">{below ? 'Sell' : 'Buy'} stop at {p}</PopItem>
                {held.map((h) => <PopItem key={h.key} onClick={go(() => trade.guard(h, price))}>{(h.units > 0) === below ? 'Stop loss' : 'Target'} of my {h.units > 0 ? 'bought' : 'sold'} {Math.abs(h.units) / h.lot} at {p}</PopItem>)}
                <div className="border-t border-line-0 my-1" />
            </>)}
            <PopItem onClick={go(() => trade.alert(sym, price))}>Alert at {p}</PopItem>
            <PopItem onClick={go(() => draw.add(sym, { id: newId(), type: 'hline', pts: [{ t: menu.t || (view.feed.t[view.feed.length - 1] || 0), p: price }] }))}>Horizontal line at {p}</PopItem>
            <PopItem onClick={go(() => view.live())}>Reset the view</PopItem>
        </div>
    );
}
