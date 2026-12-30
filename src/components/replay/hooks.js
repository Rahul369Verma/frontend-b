import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import useLocalStorage from '../../hooks/useLocalStorage';
import { useChartTheme } from '../viz/tokens';
import { INDICATORS } from './engine/indicators';
import { TIMEFRAMES } from './engine/bars';
import { TYPES } from './charts/chartView';
import { lookOf } from './charts/look';

/** A picture of one of the session's channels (engine/session.js); the component draws again when it moves. */
export function useChannel(session, channel) { return useSyncExternalStore(session.subscribe[channel], () => session.snap(channel)); }

/** The chart look for the active theme. */
export function useLook(palette, compact) {
    const ct = useChartTheme();
    return useMemo(() => lookOf(ct, { palette, compact, family: (typeof document !== 'undefined' && getComputedStyle(document.documentElement).fontFamily) || 'sans-serif' }), [ct, palette, compact]);
}

/** How this browser likes its screen: charts, time frames, indicators, panels. The practice account is the server's (GET /prefs). */
export const VIEW = Object.freeze({
    layout: 'three', panel: 'trade', panelOpen: true, panelW: 320, bottom: 'positions', bottomOpen: true, bottomH: 200, palette: 'classic', magnet: false, keep: false,
    style: { color: null, width: 1.5, dash: false },
    spot: { tf: '1m', type: 'candle', ind: [{ id: 'vwap0', type: 'vwap' }, { id: 'ema0', type: 'ema', params: { len: 20 } }] },
    opt: { tf: '1m', type: 'candle', ind: [] },
});
export const LAYOUTS = Object.freeze([{ v: 'three', label: 'Index, call and put' }, { v: 'two', label: 'Index and one option' }, { v: 'one', label: 'One chart' }]);
const okChart = (c) => !!c && typeof c === 'object' && (c.tf === '1s' || TIMEFRAMES.some((t) => t.id === c.tf)) && TYPES.some((t) => t.id === c.type) && Array.isArray(c.ind) && c.ind.every((x) => x && x.id && INDICATORS[x.type]);

export function useView() {
    const [saved, setSaved] = useLocalStorage('replay:view', VIEW, { validate: (v) => !!v && typeof v === 'object' });
    // a saved screen from an older page keeps what is still valid
    const view = useMemo(() => ({ ...VIEW, ...saved, spot: okChart(saved.spot) ? saved.spot : VIEW.spot, opt: okChart(saved.opt) ? saved.opt : VIEW.opt, layout: LAYOUTS.some((l) => l.v === saved.layout) ? saved.layout : VIEW.layout }), [saved]);
    const set = useCallback((patch) => setSaved((v) => ({ ...VIEW, ...v, ...patch })), [setSaved]);
    return [view, set];
}

/** The drawings of a session, per symbol, with undo. The list itself is saved with the session (`extra.drawings`). */
export function useDrawings(session) {
    const { extra } = useChannel(session, 'ui');
    const [past, setPast] = useState([]);
    const [future, setFuture] = useState([]);
    const [selected, setSelected] = useState(null);       // { sym, id }
    const all = extra.drawings || NONE;
    const put = useCallback((sym, list) => session.setExtra({ drawings: { ...(session.extra.drawings || {}), [sym]: list } }), [session]);
    const list = useCallback((sym) => (session.extra.drawings || {})[sym] || EMPTY, [session]);
    const change = useCallback((sym, next) => { setPast((p) => [...p.slice(-99), { sym, list: list(sym) }]); setFuture([]); put(sym, next); }, [list, put]);
    const swap = useCallback((from, setFrom, setTo) => {
        const last = from[from.length - 1];
        if (!last) return;
        setFrom(from.slice(0, -1)); setTo((x) => [...x, { sym: last.sym, list: list(last.sym) }]); put(last.sym, last.list); setSelected(null);
    }, [list, put]);
    return {
        all, selected, select: setSelected, change,
        add: (sym, d) => change(sym, [...list(sym), d]),
        edit: (sym, d) => change(sym, list(sym).map((x) => (x.id === d.id ? d : x))),
        remove: (sym, id) => { change(sym, list(sym).filter((x) => x.id !== id)); setSelected(null); },
        clear: () => { for (const s of Object.keys(session.extra.drawings || {})) if (list(s).length) change(s, []); setSelected(null); },
        undo: past.length ? () => swap(past, setPast, setFuture) : null,
        redo: future.length ? () => swap(future, setFuture, setPast) : null,
    };
}
const NONE = Object.freeze({});
const EMPTY = Object.freeze([]);

/** Does the screen match a media query now? */
export function useMedia(query) {
    const sub = useCallback((f) => { const m = window.matchMedia(query); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [query]);
    return useSyncExternalStore(sub, () => window.matchMedia(query).matches);
}
