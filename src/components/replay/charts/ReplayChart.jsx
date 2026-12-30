/**
 * One chart of the replay with its own bar on top (contract, time frame, type, indicators), the legend, quick Buy and Sell,
 * the "+" beside the price axis and the right-click menu. The canvas is chartView.js; orders and drawings belong to the terminal.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, Plus } from 'lucide-react';
import useStableCallback from '../../../hooks/useStableCallback';
import { BarFeed, gapsOf, sessionsFor, timeframe } from '../engine/bars';
import { useChannel, useLook } from '../hooks';
import { DASH, chg, istDayLabel, pctOf, px, qty } from '../fmt';
import { ChartView } from './chartView';
import ChartBar from './ChartBar';
import ChartMenu from './ChartMenu';
import { newId } from './drawings';
import DrawingBar from './DrawingBar';
import { INDICATORS, labelOf, paramsOf } from '../engine/indicators';

const NONE = Object.freeze([]);

const ASK_AGAIN_MS = 5000;

/** Earlier sessions of a symbol: null while they load. Asked again while the server still prepares one of them. */
function useHistory(session, sym, sessions) {
    const [got, setGot] = useState({ key: null, data: null, error: null });
    const { market } = session, key = `${market.day}|${sym}|${sessions}`;
    useEffect(() => {
        if (!sym || !sessions) return undefined;
        let on = true, timer = null, had = null;
        const ask = () => session.history(sym, sessions).then((data) => {
            if (!on) return;
            const waits = (data.pending || []).join();
            if (waits !== had) { had = waits; setGot({ key, data, error: null }); }      // the same answer again does not redraw the chart
            if (waits) timer = setTimeout(ask, ASK_AGAIN_MS);
        }, (e) => { if (on) setGot({ key, data: null, error: e.message }); });
        ask();
        return () => { on = false; clearTimeout(timer); };
    }, [session, sym, sessions, key]);
    return !sessions ? { data: null, error: null } : got.key === key ? got : { data: null, error: null, loading: true };
}

const NAMED = 3;
/** Which earlier sessions the chart does not have, in words. With the date hidden only how many. */
function GapNote({ history, sec, hideDate }) {
    const { missing, pending } = gapsOf(history, sec);
    const words = (days) => (hideDate ? `${days.length} earlier session${days.length === 1 ? '' : 's'}` : days.slice(0, NAMED).map(istDayLabel).join(', ') + (days.length > NAMED ? ` and ${days.length - NAMED} more` : ''));
    if (!missing.length && !pending.length) return null;
    return (
        <div className="text-fg-5" role="status">
            {pending.length > 0 && <div>Preparing {words(pending)}…</div>}
            {missing.length > 0 && <div className="text-warning" title="The candles before and after are joined, but nothing is stored for these sessions.">Not stored: {words(missing)}</div>}
        </div>
    );
}

function Legend({ session, sym, legend, cfg, onCfg, look, hideDate, history, sec }) {
    const info = session.market.info(sym), L = legend;
    if (!info || !L) return null;
    const d = L.prev ? L.c - L.prev : null, tone = L.c >= L.o ? look.up : look.down;
    const drop = (id) => onCfg({ ind: cfg.ind.filter((x) => x.id !== id) });
    return (
        <div className="absolute top-1 left-2 z-10 pointer-events-none text-2xs leading-5 max-w-[85%]">
            <div className="flex flex-wrap gap-x-2 text-fg-4 tabular-nums">
                {[['O', L.o], ['H', L.h], ['L', L.l], ['C', L.c]].map(([k, v]) => <span key={k}>{k} <span style={{ color: tone }}>{px(v)}</span></span>)}
                {d != null && <span style={{ color: d >= 0 ? look.up : look.down }}>{chg(d)} ({pctOf((d / L.prev) * 100)})</span>}
                {L.v > 0 && <span>Vol {qty(L.v)}</span>}
                {!hideDate && cfg.tf === '1D' && <span>{istDayLabel(new Date((L.t + 19800) * 1000).toISOString().slice(0, 10))}</span>}
            </div>
            {cfg.ind.map((x) => {
                const v = L.ind.find((q) => q.id === x.id), def = INDICATORS[x.type];
                return (
                    <div key={x.id} className="flex items-center gap-1.5 text-fg-4 tabular-nums">
                        <span style={{ color: v ? v.color : undefined }}>{labelOf(x.type, paramsOf(x.type, x.params))}</span>
                        {v && <span>{v.values.map((n) => (Number.isFinite(n) ? (def.volume && def.pane === 'own' ? qty(n) : px(n)) : DASH)).join('  ')}</span>}
                        <button type="button" onClick={() => drop(x.id)} aria-label={`Remove ${def.short}`} className="pointer-events-auto px-1 text-fg-6 hover:text-fg">×</button>
                    </div>
                );
            })}
            <GapNote history={history} sec={sec} hideDate={hideDate} />
        </div>
    );
}

export default function ReplayChart({ session, sym, title, cfg, onCfg, compact = false, active, onActivate, big, onBig, tools, onTool, draw, bus, levels = NONE, marks = NONE, trade, quick, picker, palette, onReady }) {
    const look = useLook(palette, compact);
    const [view, setView] = useState(null);
    const [legend, setLegend] = useState(null);
    const [menu, setMenu] = useState(null);
    const [typing, setTyping] = useState(null);       // text being written on the chart
    const plus = useRef(null), box = useRef(null), hoverK = useRef(null);
    const { market, values } = session;
    const tf = timeframe(cfg.tf), info = sym ? market.info(sym) : null;
    const hist = useHistory(session, sym, sym ? sessionsFor(tf.sec, values.historyDays) : 0);
    useChannel(session, 'ui');
    const loaded = !!(sym && market.sym(sym));        // an expiry's contracts appear when its part has loaded

    // ── the canvas lives as long as its element ──
    const hover = useStableCallback((k) => { hoverK.current = k; if (view) setLegend(view.read(k)); });
    const on = {
        hover,
        cross: useStableCallback((t) => bus.emit(sym, t)),
        over: useStableCallback((p) => { const b = plus.current; if (!b) return; b.style.visibility = p && !p.fat ? 'visible' : 'hidden'; if (p) { b.style.transform = `translate(${Math.round(p.w - 22)}px, ${Math.round(p.y - 10)}px)`; b.dataset.y = p.y; } }),
        menu: useStableCallback((m) => setMenu(m)),
        select: useStableCallback((id) => draw.select(id ? { sym, id } : null)),
        drawn: useStableCallback((d) => { if (d) { draw.add(sym, d); draw.select({ sym, id: d.id }); } if (!tools.keep) onTool(null); }),
        changed: useStableCallback((d) => draw.edit(sym, d)),
        edit: useStableCallback((d, p) => { if (d.type === 'text' || d.type === 'hline') setTyping({ x: p.x, y: p.y, d, text: d.text || '' }); }),
        text: useStableCallback(({ x, y, q }) => { setTyping({ x, y, q, text: '' }); if (!tools.keep) onTool(null); }),
        dragText: useStableCallback((id, price) => trade.dragText(id, price)),
        drop: useStableCallback((id, price) => trade.drop(id, price)),
        remove: useStableCallback((id) => trade.remove(id)),
        chip: useStableCallback((id) => trade.chip(id)),
        pick: useStableCallback((id) => trade.pick(id)),
    };
    const [handlers] = useState(on), [first] = useState(look), [small] = useState(compact);
    const attach = useCallback((el) => {
        if (!el) return undefined;
        const v = new ChartView(el, { look: first, on: handlers, compact: small });
        setView(v);
        return () => { v.destroy(); setView(null); };
    }, [handlers, first, small]);

    // ── candles ──
    const dayName = useStableCallback((iso) => {
        if (!values.hideDate) return istDayLabel(iso);
        const days = view && view.feed ? [...new Set(view.feed.day)] : [], at = days.indexOf(iso);
        return at < 0 || iso === market.day ? 'Today' : `Day −${days.length - 1 - at}`;
    });
    const shown = useRef('');
    useEffect(() => {
        if (!view || !loaded) return;
        const feed = new BarFeed({ market, sym, sec: tf.sec, history: hist.data });
        feed.advance(session.i);
        const what = `${market.day}|${sym}|${tf.id}`;
        const s = market.sym(sym), q = market.info(sym);
        view.setFeed(feed, { type: cfg.type, tick: q.tick, base: s.meta.pc ? s.meta.pc / 100 : null, dayName, keep: shown.current === what });
        shown.current = what;
        view.crossAt(null);
        hover(null);
    }, [view, market, sym, tf.id, tf.sec, hist.data, cfg.type, session, loaded, dayName, hover]);
    useEffect(() => { if (view) view.setLook(look); }, [view, look]);
    useEffect(() => { if (view) { view.setIndicators(cfg.ind); hover(hoverK.current); } }, [view, cfg.ind, hover]);
    useEffect(() => { if (view) view.setScale(cfg); }, [view, cfg]);
    useEffect(() => { if (view) view.setLevels(levels); }, [view, levels]);
    useEffect(() => { if (view) view.setMarks(marks); }, [view, marks]);
    const drawings = (sym && draw.all[sym]) || NONE, chosen = draw.selected && draw.selected.sym === sym ? draw.selected.id : null;
    useEffect(() => { if (view) view.setDrawings(drawings, chosen); }, [view, drawings, chosen]);
    useEffect(() => { if (view) view.setTools(tools); }, [view, tools]);

    // ── the clock, straight to the canvas ──
    useEffect(() => {
        if (!view) return undefined;
        return session.subscribe.clock(() => { if (view.feed && view.feed.market === session.market) { view.tick(session.i); setLegend(view.read(hoverK.current)); } });
    }, [view, session]);
    useEffect(() => { if (!view) return undefined; return bus.on(sym, (t) => view.crossAt(t)); }, [view, bus, sym]);
    useEffect(() => { if (onReady) onReady(view); }, [view, onReady]);

    const openPlus = () => { const y = Number(plus.current.dataset.y), P = view.P(); if (P) setMenu({ x: P.w - 12, y, price: view.toTick(P.p(y)), t: null, drawing: null }); };
    const saveText = () => {
        const { d, q, text } = typing;
        if (d) draw.edit(sym, { ...d, text }); else if (text.trim()) draw.add(sym, { id: newId(), type: 'text', pts: [q], text: text.trim(), ...tools.style });
        setTyping(null);
    };
    const part = info || !sym ? null : 'This contract is not loaded.';
    const empty = useMemo(() => (sym && market.sym(sym) && market.sym(sym).meta.first > session.i ? 'It has not traded yet today.' : null), [sym, market, session.i]);

    return (
        <section aria-label={title} onPointerDownCapture={onActivate} className={`relative flex flex-col min-h-0 min-w-0 h-full bg-surface border ${active ? 'border-primary/60' : 'border-line-0'} rounded`}>
            <ChartBar session={session} sym={sym} title={title} cfg={cfg} onCfg={onCfg} compact={compact} picker={picker} view={view} history={hist}>
                <button type="button" onClick={onBig} className="p-1 rounded text-fg-5 hover:text-fg hover:bg-card-2" aria-label={big ? 'Show all charts' : 'Show only this chart'} title={big ? 'Show all charts' : 'Show only this chart'}>
                    {big ? <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" /> : <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />}
                </button>
            </ChartBar>
            {quick}
            <div ref={box} className="relative flex-1 min-h-0 overflow-hidden">
                <div ref={attach} className="absolute inset-0" data-testid={`replay-chart-${compact ? 'option' : 'main'}`} />
                <Legend session={session} sym={sym} legend={legend} cfg={cfg} onCfg={onCfg} look={look} hideDate={values.hideDate} history={hist.data} sec={tf.sec} />
                {chosen && <DrawingBar key={chosen} d={drawings.find((x) => x.id === chosen)} onChange={(d) => draw.edit(sym, d)} onRemove={() => draw.remove(sym, chosen)} onCopy={(d) => { draw.add(sym, d); draw.select({ sym, id: d.id }); }} onText={() => { const d = drawings.find((x) => x.id === chosen), P = view.P(); setTyping({ x: P.x(d.pts[0].t), y: P.y(d.pts[0].p), d, text: d.text || '' }); }} />}
                <button ref={plus} type="button" onClick={openPlus} style={{ visibility: 'hidden' }} aria-label="Order or alert at this price" title="Order or alert at this price"
                    className="absolute top-0 left-0 z-10 w-5 h-5 rounded bg-card-2 border border-line-2 text-fg-3 hover:bg-info-fill hover:text-white flex items-center justify-center">
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                {(part || empty) && <p className="absolute inset-0 flex items-center justify-center text-xs text-fg-5 pointer-events-none">{part || empty}</p>}
                {menu && <ChartMenu menu={menu} onClose={() => setMenu(null)} box={box} info={info} ltp={market.ltp(sym, session.i)} trade={trade} sym={sym} view={view} draw={draw} />}
                {typing && (
                    <form className="absolute z-20" style={{ left: Math.max(4, typing.x - 4), top: Math.max(4, typing.y - 14) }} onSubmit={(e) => { e.preventDefault(); saveText(); }}>
                        {/* the box opens because the user clicked to write: it takes the keys at once */}
                        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
                        <input autoFocus value={typing.text} aria-label="Text on the chart" onChange={(e) => setTyping({ ...typing, text: e.target.value })} onBlur={saveText} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setTyping(null); }}
                            className="bg-card border border-primary rounded px-2 py-1 text-xs text-fg w-48 outline-none" />
                    </form>
                )}
            </div>
        </section>
    );
}
