/** The terminal's small windows: a position's stop and target, a waiting order, starting over, the keys. */
import React, { useState } from 'react';
import { Modal, Segmented } from '../viz/primitives';
import { toTick } from './engine/broker';
import { NumberField } from './panels/TradePanel';
import { KEYS } from './TopBar';
import { inr, istTime, lotsText, pctOf, px } from './fmt';

const main = 'btn-primary !py-1.5 !px-4 text-xs', plain = 'btn-secondary !py-1.5 !px-3 text-xs';

/** One guard: typed as a price, or as a distance in % or ₹ from the average. */
function Guard({ label, value, onChange, p, info, dir }) {
    const [unit, setUnit] = useState('price'), [typed, setTyped] = useState(null), sign = Math.sign(p.units) * dir;
    // what is being typed stays as typed: the price it means is rounded to the contract's step, the text is not
    const shown = value == null ? null : typed != null ? typed : unit === 'price' ? value : Math.round((unit === 'pct' ? ((value - p.avg) / p.avg) * 100 : value - p.avg) * sign * 100) / 100;
    const put = (v) => { setTyped(v); onChange(v == null ? null : toTick(Math.max(info.tick, unit === 'price' ? v : p.avg + sign * (unit === 'pct' ? (p.avg * v) / 100 : v)), info.tick)); };
    const at = value == null ? null : (value - p.avg) * p.units;
    return (
        <div>
            <div className="flex items-end gap-2"><div className="flex-1 text-2xs text-fg-5">{label}<NumberField key={unit} label={label} value={shown} step={unit === 'price' ? info.tick : 'any'} onChange={put} placeholder="none" /></div>
                <Segmented options={[{ v: 'price', label: 'Price' }, { v: 'pct', label: '%' }, { v: 'rs', label: '₹' }]} value={unit} onChange={(v) => { setTyped(null); setUnit(v); }} /></div>
            <p className="text-2xs text-fg-5 mt-0.5 tabular-nums">{value == null ? 'None.' : <>At {px(value)} ({pctOf(((value - p.avg) / p.avg) * 100)}) this position makes <span className={at >= 0 ? 'text-success' : 'text-danger'}>{inr(at, { sign: true })}</span> before charges.</>}</p>
        </div>
    );
}

export function ProtectDialog({ session, pos: p, onClose }) {
    const info = session.market.info(p.sym), [sl, setSl] = useState(p.sl ? p.sl.trigger : null), [tp, setTp] = useState(p.tp ? p.tp.price : null), [trail, setTrail] = useState(!!(p.sl && p.sl.trail));
    const ltp = session.market.ltp(p.sym, session.i), long = p.units > 0;
    const save = () => {
        const away = sl == null ? null : toTick(Math.max(info.tick, Math.abs((ltp ?? p.avg) - sl)), info.tick);
        const kept = p.sl && p.sl.trail && sl === p.sl.trigger ? p.sl.trail : away;       // an unchanged stop keeps its distance
        session.protect(p.key, { sl: sl == null ? null : { trigger: sl, trail: trail ? kept : null }, tp });
        onClose();
    };
    return (
        <Modal open onClose={onClose} title={`${info.name}: stop loss and target`} footer={<><button type="button" className={plain} onClick={onClose}>Cancel</button><button type="button" className={main} onClick={save}>Save</button></>}>
            <div className="space-y-3">
                <p className="text-xs text-fg-4 tabular-nums">{long ? 'Bought' : 'Sold'} {lotsText(Math.abs(p.units) / p.lot)} at {px(p.avg)}; now {px(ltp)}.</p>
                <Guard label="Stop loss" value={sl} onChange={setSl} p={p} info={info} dir={-1} />
                <label className="flex items-center gap-1.5 text-xs text-fg-3"><input type="checkbox" checked={trail} disabled={sl == null} onChange={(e) => setTrail(e.target.checked)} />Trail: the stop follows the best price at this distance</label>
                <Guard label="Target" value={tp} onChange={setTp} p={p} info={info} dir={1} />
            </div>
        </Modal>
    );
}

export function OrderDialog({ session, order: o, onClose }) {
    const info = session.market.info(o.sym), wait = o.status === 'WAITING';
    const [lots, setLots] = useState(o.lots), [price, setPrice] = useState(o.price), [trigger, setTrigger] = useState(o.trigger || null);
    const save = async () => { await session.modify(o.id, { lots, price, ...(wait ? { trigger } : {}) }); onClose(); };
    return (
        <Modal open onClose={onClose} width="max-w-sm" title={`Change the order: ${o.side === 'BUY' ? 'buy' : 'sell'} ${info.name}`} footer={<><button type="button" className={`${plain} !text-danger mr-auto`} onClick={() => { session.cancel(o.id); onClose(); }}>Cancel the order</button><button type="button" className={main} onClick={save}>Save</button></>}>
            <div className="grid grid-cols-2 gap-3 text-2xs text-fg-5">
                <div>Lots<NumberField label="Lots" value={lots} step={1} min={1} required onChange={(v) => setLots(Math.round(v))} /></div>
                {wait && <div>Trigger<NumberField label="Trigger" value={trigger} step={info.tick} onChange={setTrigger} /></div>}
                <div>{wait ? 'Limit after the trigger' : 'Limit price'}<NumberField label="Limit price" value={price} step={info.tick} onChange={setPrice} /></div>
            </div>
        </Modal>
    );
}

export function ResetDialog({ session, onReset, onLeave, onClose }) {
    const { market: m, log } = session, [time, setTime] = useState(istTime(m.timeOf(session.startI), { seconds: false })), [keep, setKeep] = useState(true);
    const go = () => onReset({ startMs: Date.parse(`${m.day}T${time}:00+05:30`), keepDrawings: keep });
    return (
        <Modal open onClose={onClose} title="Start over" footer={<><button type="button" className={`${plain} mr-auto`} onClick={onLeave}>Another day or market</button><button type="button" className={plain} onClick={onClose}>Cancel</button><button type="button" className={main} disabled={!time} onClick={go}>Start over</button></>}>
            <div className="space-y-3 text-xs text-fg-3">
                <p>The clock goes back, and orders, positions and money start afresh with {inr(session.values.capital)}.{log.length > 0 ? ' This attempt stays in your saved sessions.' : ''}</p>
                <div className="flex items-center gap-2"><label htmlFor="replay-again">Start at</label><input id="replay-again" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="bg-card-2 border border-line-2 rounded px-2 py-1 text-xs text-fg" /></div>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Keep my drawings</label>
            </div>
        </Modal>
    );
}

export function KeysDialog({ onClose }) {
    return <Modal open onClose={onClose} title="Keyboard shortcuts" width="max-w-md"><dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">{KEYS.map(([k, t]) => <React.Fragment key={k}><dt className="text-fg font-medium whitespace-nowrap">{k}</dt><dd className="text-fg-4">{t}</dd></React.Fragment>)}</dl></Modal>;
}
