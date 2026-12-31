/**
 * The trading screen of a replay, laid out like a broker's option scalper: the index large, the call and the put beside it,
 * ticket, option chain and book on the right, the clock and the account below. It joins the session (engine/session.js)
 * to the charts and panels; what an action means is decided there and in trade.js, never here.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { Modal, StatTile } from '../viz/primitives';
import { useConfirm } from '../confirmContext';
import { toast } from '../toastStore';
import useStableCallback from '../../hooks/useStableCallback';
import ErrorBoundary from '../ErrorBoundary';
import { useChannel, useDrawings, useMedia, useView } from './hooks';
import { choose, chosenOf, mainOf, openExpiry, openFirst } from './choice';
import { dragWords, dropped, levelsOf, marksOf, partOf, removed, orderFrom } from './trade';
import { timeframe } from './engine/bars';
import { TOOLS } from './charts/drawings';
import ReplayChart from './charts/ReplayChart';
import ToolRail from './charts/ToolRail';
import PlaybackBar from './panels/PlaybackBar';
import OptionChain from './panels/OptionChain';
import TradePanel from './panels/TradePanel';
import DepthPanel from './panels/DepthPanel';
import BottomPanel from './panels/BottomPanel';
import { KeysDialog, OrderDialog, ProtectDialog, ResetDialog } from './Dialogs';
import QuickTrade from './QuickTrade';
import StrikePicker from './StrikePicker';
import Pop, { IconButton, PopItem } from './Pop';
import TopBar from './TopBar';
import WatchBar from './trader/WatchBar';
import { inr, istTime, lotsText, px } from './fmt';

const PANELS = [['trade', 'Trade'], ['chain', 'Option chain'], ['depth', 'Depth & OI']];
const PAGES = [['charts', 'Charts'], ['trade', 'Trade'], ['chain', 'Chain'], ['depth', 'Depth'], ['account', 'Account']];
const NONE = Object.freeze([]);
const typing = (e) => { const t = e.target; return !!(t && t.closest && t.closest('input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable=true]')); };

/** The crosshair of one chart, told to the others. */
function newBus() {
    const all = new Set();
    return { emit: (sym, t) => { for (const x of all) if (x.sym !== sym) x.fn(t); }, on: (sym, fn) => { const x = { sym, fn }; all.add(x); return () => all.delete(x); } };
}

/** A chart with the orders and fills of its contract: draws again when the book moves, not the whole terminal. */
function Pane({ session, sym, ...rest }) {
    const book = useChannel(session, 'book'), { alerts } = useChannel(session, 'ui'), { market } = session, { fills } = book;
    const levels = useMemo(() => { const l = sym ? levelsOf({ book, alerts, sym, market }) : NONE; return l.length ? l : NONE; }, [book, alerts, sym, market]);
    const marks = useMemo(() => (sym && fills.length ? marksOf({ fills, sym, market }) : NONE), [fills, sym, market]);
    return <ReplayChart session={session} sym={sym} levels={levels} marks={marks} {...rest} />;
}

/** A bar between two panels that moves with the pointer or the arrow keys. */
function Splitter({ label, vertical, value, min, max, onChange }) {
    const clamp = (v) => Math.round(Math.max(min, Math.min(max, v)));
    const down = (e) => {
        e.preventDefault();
        const from = vertical ? e.clientX : e.clientY, was = value;
        const move = (x) => onChange(clamp(was + from - (vertical ? x.clientX : x.clientY)));
        const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    };
    const key = (e) => { const k = { ArrowUp: 1, ArrowLeft: 1, ArrowDown: -1, ArrowRight: -1 }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); onChange(clamp(value + k * 20)); } };
    return <button type="button" role="slider" aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max} onPointerDown={down} onKeyDown={key} className={`flex-shrink-0 rounded bg-transparent hover:bg-primary/40 focus-visible:bg-primary/60 touch-none ${vertical ? 'w-1.5 cursor-col-resize' : 'h-1.5 cursor-row-resize'}`} />;
}

/** The day is over: what it brought, and where to go from here. */
function DayDone({ session, onNextDay, onReset, onLeave, onResult, busy }) {
    const { money, trades, positions } = useChannel(session, 'book'), { status } = useChannel(session, 'ui'), next = session.market.rules.nextDay;
    if (status !== 'ended') return null;
    const wins = trades.filter((t) => t.net > 0).length, b = 'px-2.5 py-1 rounded border border-line-2 text-xs text-fg-2 hover:bg-card-2 disabled:opacity-40';
    return (
        <div role="status" className="flex items-center gap-2 flex-wrap px-3 py-2 rounded border border-primary/40 bg-primary/10 text-xs text-fg-2 flex-shrink-0">
            <span><b className="text-fg">The market has closed.</b> {trades.length ? <>Net <b className={money.net >= 0 ? 'text-success' : 'text-danger'}>{inr(money.net, { sign: true })}</b> after charges, {wins} of {trades.length} trade{trades.length === 1 ? '' : 's'} won.</> : 'No trade was closed.'}{positions.length > 0 ? ` ${positions.length} Overnight position${positions.length === 1 ? ' is' : 's are'} still open.` : ''}</span>
            <span className="flex-1" />
            <button type="button" className={b} onClick={onResult}>See the result</button>
            <button type="button" className={b} disabled={!next || busy} onClick={onNextDay}>{busy ? 'Loading…' : 'Next day'}</button>
            <button type="button" className={b} onClick={onReset}>Start over</button>
            <button type="button" className={b} onClick={onLeave}>Another day</button>
        </div>
    );
}

export default function Terminal({ session, onLeave, onSettings }) {
    const ui = useChannel(session, 'ui'), { market: m, values } = session;
    const [view, setView] = useView(), wide = useMedia('(min-width: 1024px)');
    const draw = useDrawings(session), ask = useConfirm();
    const [bus] = useState(newBus);
    const [ticket, setTicket] = useState(() => ({ lots: values.lots, product: values.product, type: 'MARKET', sl: values.slPct || null, tp: values.tpPct || null, trail: false, unit: 'pct' }));
    const [active, setActive] = useState('main'), [big, setBig] = useState(null), [chain, setChain] = useState(false), [page, setPage] = useState('charts');
    const [box, setBox] = useState(null);                 // the open window: { kind, … }
    const [hold, setHold] = useState({ tool: null, locked: false, hidden: false });
    const [going, setGoing] = useState(null);             // loading the next day: { pct, phase }
    const chosen = chosenOf(session), mainSym = mainOf(session), { style, magnet, keep } = view, { tool, locked, hidden } = hold;
    const tools = useMemo(() => ({ tool, locked, hidden, magnet, keep, style }), [tool, locked, hidden, magnet, keep, style]);
    const onTools = (p) => {
        const mine = Object.fromEntries(Object.entries(p).filter(([k]) => k in hold)), kept = Object.fromEntries(Object.entries(p).filter(([k]) => !(k in hold)));
        if (Object.keys(mine).length) setHold((h) => ({ ...h, ...mine }));
        if (Object.keys(kept).length) setView(kept);
    };
    const onTool = useStableCallback((id) => setHold((h) => ({ ...h, tool: id })));
    const symOf = (w) => (w === 'ce' ? chosen.ce : w === 'pe' ? chosen.pe : mainSym);

    // ── the clock ──
    const go = async (ms) => {
        if (ui.busy) return;
        if (ms > session.now) { session.pause(); session.forwardTo(ms); return; }
        const lost = session.lostBy(ms);
        session.pause();
        if (lost && !await ask({ title: `Go back to ${istTime(Math.max(ms, m.timeOf(session.base.i)))}?`, body: `${lost === 1 ? 'One thing you did after it is' : `${lost} things you did after it are`} undone: orders, changes and their results.` })) return;
        session.rewindTo(ms);
    };
    const nextDay = async () => {
        if (going) return;
        setGoing({ pct: 0 });
        try { await session.nextDay({ onProgress: (p) => setGoing({ pct: p.pct || 0, phase: p.phase }) }); await openFirst(session); } catch (e) { if (e.name !== 'AbortError') toast.error(e.message); } finally { setGoing(null); }
    };
    const startOver = () => (session.watching ? session.reset() : setBox({ kind: 'reset' }));      // a watched day goes back to its start
    const reset = async (how) => { setBox(null); try { await session.reset(how); } catch (e) { toast.error(e.message); } };

    // ── orders ──
    const book = () => session.snap('book'), posOf = (key) => book().positions.find((p) => p.key === key);
    const ok = async (title, body) => !values.confirmOrders || ask({ title, body });
    const call = (r) => { if (r) session[r.call](...r.args); };
    const actions = {
        positionsOf: (sym) => book().positions.filter((p) => p.sym === sym),
        dragText: (id, price) => dragWords({ id, price, book: book(), ltp: ltpOf(id) }),
        drop: (id, price) => call(dropped({ id, price, book: book(), tick: tickOf(id) })),
        remove: async (id) => { if (partOf(id).kind === 'pos') { actions.exit(partOf(id).key); return; } call(removed({ id })); },
        chip: (id) => setBox({ kind: 'protect', key: partOf(id).key }),
        pick: (id) => { const { kind, key } = partOf(id); if (kind === 'ord') setBox({ kind: 'order', id: Number(key) }); else if (kind !== 'al') setBox({ kind: 'protect', key }); },
        at: (sym, side, type, price) => actions.place(orderFrom({ ticket, info: m.info(sym), side, price, type, bufferPct: values.stopBufferPct })),
        guard: (p, price) => { const stop = (p.units > 0) === (price < m.ltp(p.sym, session.i)); session.protect(p.key, stop ? { sl: { trigger: price, trail: (p.sl && p.sl.trail) || null } } : { tp: price }); },
        alert: (sym, price) => { if (session.addAlert(sym, price)) toast.info(`Alert set at ${px(price)}.`); },
        place: async (o) => { const q = m.info(o.sym); if (await ok(`${o.side === 'BUY' ? 'Buy' : 'Sell'} ${lotsText(o.lots)} of ${q.name}?`, o.type === 'MARKET' ? 'At the market price.' : o.type === 'STOP' ? `Trigger ${px(o.trigger)}, limit ${px(o.price)}.` : `Limit ${px(o.price)}.`)) await session.order(o); },
        exit: async (key, lots = null) => { const p = posOf(key); if (p && await ok(`Close ${m.info(p.sym).name}?`, `${lots ? lotsText(lots) : 'The whole position'} at the market price.`)) await session.exit(key, lots); },
        exitAll: async () => { if (await ok('Close every position?', 'Waiting orders are cancelled first.')) await session.exitAll(); },
        reverse: async (p) => { if (await ok(`Turn ${m.info(p.sym).name} round?`, `One order closes ${lotsText(Math.abs(p.units) / p.lot)} and opens as many the other way.`)) await session.order({ sym: p.sym, side: p.units > 0 ? 'SELL' : 'BUY', type: 'MARKET', lots: (2 * Math.abs(p.units)) / p.lot, product: p.product }); },
        cancel: (id) => session.cancel(id), cancelAll: () => session.cancelAll(),
        undo: async (o) => { const n = session.lostBy(o.t) + 1; if (await ask({ title: 'Go back to before this order?', body: n > 1 ? `The clock returns to ${istTime(o.t)}. This order and what you did after it are undone.` : `The clock returns to ${istTime(o.t)} and this order is undone.` })) session.undoOrder(o.id); },
    };
    const symOfLine = (id) => { const { kind, key } = partOf(id); return kind === 'ord' ? (book().orders.find((o) => String(o.id) === key) || {}).sym : kind === 'al' ? (session.alerts.find((a) => a.id === key) || {}).sym : key.split('|')[0]; };
    const ltpOf = (id) => m.ltp(symOfLine(id), session.i), tickOf = (id) => (m.info(symOfLine(id)) || { tick: 0.05 }).tick;
    const run = useStableCallback((name, args) => actions[name](...args));
    // one object for the life of the terminal: charts keep it, and always reach the newest actions
    const T = useMemo(() => Object.fromEntries(ACTIONS.map((k) => [k, (...a) => run(k, a)])), [run]);

    const pick = useCallback((sym, side) => { if (sym) { choose(session, { [side === 'PE' ? 'pe' : 'ce']: sym }); setActive(side === 'PE' ? 'pe' : 'ce'); } }, [session]);
    const quickAt = (sym, side) => { const q = m.info(sym); if (q) T.place(orderFrom({ ticket, info: q, side, type: 'MARKET', bufferPct: values.stopBufferPct })); };
    const show = (sym) => { const q = m.info(sym); if (!q) return; if (q.kind !== 'option') { choose(session, { main: sym }); return; } if (q.expiry !== chosen.expiry) choose(session, { expiry: q.expiry, ce: null, pe: null }); pick(sym, q.type); openExpiry(session, q.expiry); };

    // ── keys ──
    const onKey = useStableCallback((e) => {
        if (typing(e) || e.defaultPrevented || document.querySelector('[role=dialog]')) return;
        const k = e.key, low = k.toLowerCase(), slot = m.stepMs, stop = () => e.preventDefault();
        if (e.altKey) { const t = TOOLS.find((x) => x.key && e.code === `Key${x.key}`); if (t) { stop(); onTool(t.id); } return; }
        if (e.ctrlKey || e.metaKey) { if (low === 'z' && !e.shiftKey && draw.undo) { stop(); draw.undo(); } else if ((low === 'y' || (low === 'z' && e.shiftKey)) && draw.redo) { stop(); draw.redo(); } return; }
        const on = e.target.closest && e.target.closest('button, [role=slider], [role=tab], a, summary');
        if (k === ' ' && !on) { stop(); session.toggle(); } else if (k === 'ArrowRight' && !on) { stop(); session.pause(); session.step_(e.shiftKey ? Math.round(60e3 / slot) : 1); } else if (k === 'ArrowLeft' && !on) { stop(); go(session.now - (e.shiftKey ? 60e3 : slot)); } else if (low === 'c') { const len = Math.max(1, Math.round((candleSec * 1000) / slot)); session.pause(); session.step_(len - ((session.i + 1) % len)); } else if (low === 'o') setChain(true);
        else if ((low === 'b' || low === 's') && !e.repeat) { const sym = symOf(active), q = sym && m.info(sym); if (q && q.tradable) quickAt(sym, low === 'b' ? 'BUY' : 'SELL'); else toast.info(`Click the chart of an option first: ${q ? q.name : 'this chart'} cannot be traded.`); } else if (k === 'Escape') { if (tool) onTool(null); else if (big) setBig(null); } else if ((k === 'Delete' || k === 'Backspace') && draw.selected) { stop(); draw.remove(draw.selected.sym, draw.selected.id); }
    });
    useEffect(() => { document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey); }, [onKey]);
    // a hidden tab may be closed without another word: what is not saved yet is saved now
    useEffect(() => { const f = () => { if (document.visibilityState === 'hidden') { session.save({ last: true }); session.pause(); } }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [session]);

    // ── what each chart is ──
    const layout = wide ? view.layout : 'one', option = active === 'main' ? (chosen.ce ? 'ce' : 'pe') : active;
    const shown = big ? [big] : layout === 'three' ? ['main', 'ce', 'pe'] : layout === 'two' ? ['main', option] : [active];
    const candleSec = timeframe((active === 'main' ? view.spot : view.opt).tf).sec;
    const bases = m.parts.get('base').metas, mainInfo = m.info(mainSym);
    const mainPicker = bases.length > 1 ? (
        <Pop title="What the main chart shows" className="!text-xs font-semibold !text-fg" label={mainInfo ? (mainInfo.kind === 'index' ? m.name : mainInfo.short) : m.name}>
            {(close) => bases.map((x) => { const q = m.info(x.sym); return <PopItem key={x.sym} on={x.sym === mainSym} hint={px(m.ltp(x.sym, session.i))} onClick={() => { choose(session, { main: x.sym === m.undOf(chosen.expiry) ? null : x.sym }); close(); }}>{q.name}</PopItem>; })}
        </Pop>
    ) : null;
    const picker = (side, up) => <StrikePicker session={session} expiry={chosen.expiry} side={side} sym={side === 'CE' ? chosen.ce : chosen.pe} onPick={(sym) => pick(sym, side)} up={up} />;
    const chart = (w) => {
        const sym = symOf(w), kind = w === 'main' ? 'spot' : 'opt', q = sym ? m.info(sym) : null;
        return (
            <ErrorBoundary key={w} label="chart">
                <Pane session={session} sym={sym} title={q ? q.name : w === 'ce' ? 'Call' : w === 'pe' ? 'Put' : m.name} cfg={view[kind]} onCfg={(p) => setView({ [kind]: { ...view[kind], ...p } })} compact={w !== 'main' && !big && layout !== 'one'}
                    active={active === w} onActivate={() => setActive(w)} big={big === w} onBig={() => setBig(big === w ? null : w)} tools={tools} onTool={onTool} draw={draw} bus={bus} trade={T} palette={view.palette}
                    picker={w === 'main' ? mainPicker : picker(w === 'ce' ? 'CE' : 'PE')} quick={<QuickTrade session={session} sym={sym} ticket={ticket} trade={T} />} />
            </ErrorBoundary>
        );
    };
    const mainTrades = mainInfo && mainInfo.kind === 'future' && mainInfo.tradable;
    const cards = [...(mainTrades ? [{ sym: mainSym, side: 'FUT', name: mainInfo.name, picker: <span className="text-xs font-semibold text-fg">{mainInfo.short}</span> }] : []), ...['CE', 'PE'].map((s) => ({ sym: s === 'CE' ? chosen.ce : chosen.pe, side: s, name: s === 'CE' ? 'Call' : 'Put', picker: picker(s), expiry: chosen.expiry }))];
    const setExpiry = (x) => openExpiry(session, x);
    const panel = (id) => (id === 'trade' ? <TradePanel session={session} ticket={ticket} onTicket={setTicket} trade={T} cards={cards} />
        : id === 'chain' ? <OptionChain session={session} expiry={chosen.expiry} onExpiry={setExpiry} onPick={(s, side) => { pick(s, side); if (!wide) setPage('charts'); }} onTrade={quickAt} ce={chosen.ce} pe={chosen.pe} />
            : <DepthPanel session={session} syms={[...(mainTrades ? [mainSym] : []), chosen.ce, chosen.pe].filter(Boolean)} expiry={chosen.expiry} />);
    const account = (open, onOpen) => <BottomPanel session={session} tab={view.bottom} onTab={(bottom) => setView({ bottom })} open={open} onOpen={onOpen} trade={T} onPick={show} onChangeOrder={(id) => setBox({ kind: 'order', id })} />;
    const tabs = (list, value, onChange) => (
        <div role="tablist" className="flex border-b border-line-0 flex-shrink-0">{list.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)} className={`flex-1 px-2 py-1.5 text-xs border-b-2 -mb-px whitespace-nowrap ${value === id ? 'border-primary text-fg font-semibold' : 'border-transparent text-fg-5 hover:text-fg-3'}`}>{name}</button>)}</div>
    );
    const rail = <ToolRail tools={tools} onTools={onTools} draw={draw} onClear={async () => { if (await ask({ title: 'Delete all drawings?', body: 'Every line and shape on every chart. Undo brings them back.' })) draw.clear(); }} />;
    const playback = <PlaybackBar session={session} onGo={go} onNextDay={nextDay} onReset={startOver} busyNext={!!going} candleSec={candleSec} />;
    const pos = box && box.kind === 'protect' ? posOf(box.key) : null, order = box && box.kind === 'order' ? book().orders.find((o) => o.id === box.id) : null, shut = () => setBox(null);
    return (
        <div className="h-full flex flex-col gap-1 p-1 overflow-hidden" data-testid="replay-terminal">
            <TopBar session={session} chosen={chosen} onExpiry={setExpiry} onChain={() => setChain(!chain)} chainOpen={chain} view={view} onView={setView} onSettings={onSettings} onLeave={onLeave} onKeys={() => setBox({ kind: 'keys' })} />
            {ui.watch && <WatchBar session={session} onShow={show} onAgain={() => reset({})} />}
            {ui.costsWhy && <p role="alert" className="text-xs text-danger px-2">Orders are off: {ui.costsWhy}. Reload the page.</p>}
            {wide ? (<>
                <div className="flex-1 min-h-0 flex gap-1">
                    {rail}
                    <div className={`flex-1 min-w-0 min-h-0 grid gap-1 ${shown.length === 3 ? 'grid-cols-[3fr_2fr] grid-rows-2 [&>*:first-child]:row-span-2' : shown.length === 2 ? 'grid-cols-[3fr_2fr]' : 'grid-cols-1'}`}>{shown.map(chart)}</div>
                    {view.panelOpen ? (<>
                        <Splitter label="Width of the right panel" vertical value={view.panelW} min={260} max={640} onChange={(panelW) => setView({ panelW })} />
                        <aside aria-label="Trading" style={{ width: view.panelW }} className="flex-shrink-0 min-h-0 flex flex-col bg-surface border border-line-0 rounded">
                            <div className="flex items-stretch"><div className="flex-1 min-w-0">{tabs(PANELS, view.panel, (p) => setView({ panel: p }))}</div><IconButton icon={PanelRightClose} label="Fold the right panel" onClick={() => setView({ panelOpen: false })} /></div>
                            <div className="flex-1 min-h-0">{panel(view.panel)}</div>
                        </aside>
                    </>) : <div className="bg-surface border border-line-0 rounded"><IconButton icon={PanelRightOpen} label="Open the right panel" onClick={() => setView({ panelOpen: true })} /></div>}
                </div>
                <DayDone session={session} onNextDay={nextDay} onReset={startOver} onLeave={onLeave} busy={!!going} onResult={() => setView({ bottom: 'result', bottomOpen: true })} />
                {playback}
                {view.bottomOpen && <Splitter label="Height of the account panel" value={view.bottomH} min={110} max={520} onChange={(bottomH) => setView({ bottomH })} />}
                <div className="flex-shrink-0 min-h-0" style={{ height: view.bottomOpen ? view.bottomH : 'auto' }}>{account(view.bottomOpen, (bottomOpen) => setView({ bottomOpen }))}</div>
            </>) : (<>
                {tabs(PAGES, page, setPage)}
                <div className="flex-1 min-h-0 flex flex-col gap-1">
                    {page === 'charts' && <>{tabs([['main', m.u], ['ce', 'Call'], ['pe', 'Put']], active, (w) => { setBig(null); setActive(w); })}{rail}<div className="flex-1 min-h-0">{shown.map(chart)}</div></>}
                    {page === 'account' ? account(true, () => setPage('charts')) : page !== 'charts' && <div className="flex-1 min-h-0 bg-surface border border-line-0 rounded overflow-hidden">{panel(page)}</div>}
                </div>
                <DayDone session={session} onNextDay={nextDay} onReset={startOver} onLeave={onLeave} busy={!!going} onResult={() => { setView({ bottom: 'result' }); setPage('account'); }} />
                {playback}
            </>)}
            <Modal open={chain} onClose={() => setChain(false)} title={`${m.name}: option chain`} width="max-w-6xl" docs="replay#chain">
                <div className="h-[70vh] -mx-4 -my-3"><OptionChain session={session} wide expiry={chosen.expiry} onExpiry={setExpiry} onPick={(s, side) => { pick(s, side); setChain(false); if (!wide) setPage('charts'); }} onTrade={quickAt} ce={chosen.ce} pe={chosen.pe} /></div>
            </Modal>
            {pos && <ProtectDialog key={pos.key} session={session} pos={pos} onClose={shut} />}
            {order && <OrderDialog key={order.id} session={session} order={order} onClose={shut} />}
            {box && box.kind === 'reset' && <ResetDialog session={session} onReset={reset} onLeave={onLeave} onClose={shut} />}
            {box && box.kind === 'keys' && <KeysDialog onClose={shut} />}
            {going && <Modal open title="Loading the next day"><StatTile label={going.phase || 'Preparing'} value={`${Math.round(going.pct)}%`} hint="The rest of today was played out first; Overnight positions come along." /></Modal>}
        </div>
    );
}
const ACTIONS = Object.freeze(['positionsOf', 'dragText', 'drop', 'remove', 'chip', 'pick', 'at', 'guard', 'alert', 'place', 'exit', 'exitAll', 'reverse', 'cancel', 'cancelAll', 'undo']);
