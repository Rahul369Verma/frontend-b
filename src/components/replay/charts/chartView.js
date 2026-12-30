/**
 * One chart of the replay, outside React: the library's chart, its candles, volume and indicators, and one layer on top
 * that paints drawings, order lines and fills. React hands it what to show (setFeed, setLevels …) and `tick(i)` when the
 * clock moved; it answers through `on` (hover, menu, drags). It draws only what the feed holds: slots up to the clock.
 */
import { createChart, AreaSeries, BarSeries, BaselineSeries, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle, PriceScaleMode } from 'lightweight-charts';
import { heikinAshi } from '../engine/bars';
import { INDICATORS, paramsOf } from '../engine/indicators';
import { IST, candleAt, indexOf, timeAt } from './scale';
import { hitOf, paint, shapeOf } from './drawings';
import { hitLevel, layout, paintLevels, paintMarks } from './levels';
import { Pointer } from './pointer';
import { fade } from './look';

export const TYPES = Object.freeze([
    { id: 'candle', name: 'Candles' }, { id: 'hollow', name: 'Hollow candles' }, { id: 'ha', name: 'Heikin Ashi' }, { id: 'bar', name: 'Bars' },
    { id: 'line', name: 'Line' }, { id: 'area', name: 'Area' }, { id: 'baseline', name: 'Baseline (yesterday\'s close)' },
]);
const CLEAR = 'rgba(0,0,0,0)';
const MANY = 300;                    // more changed candles than this: hand over all of them at once
const NONE = Object.freeze([]);
/** Colours of indicator lines, in the order they are added. Chosen to read on light and dark. */
export const LINE_COLORS = Object.freeze(['#f59e0b', '#3b82f6', '#a855f7', '#14b8a6', '#ec4899', '#84cc16', '#f97316', '#06b6d4']);
const two = (n) => String(n).padStart(2, '0');

export class ChartView {
    constructor(el, { look, on = {}, compact = false }) {
        Object.assign(this, { el, on, look, compact });
        this.feed = null; this.type = 'candle'; this.ind = []; this.levels = NONE; this.marks = NONE; this.drawings = NONE;
        this.selected = null; this.tool = null; this.style = {}; this.draft = null; this.ruler = null; this.dragging = null; this.hot = null;
        this.magnet = false; this.locked = false; this.hidden = false; this.pills = []; this.tick_ = 0.05; this.dayName = null;
        this.chart = createChart(el, { autoSize: true, ...this._options() });
        this.layer = this._layer();
        this.volume = null; this.main = null;
        this._cross = (p) => this._onCross(p);
        this.chart.subscribeCrosshairMove(this._cross);
        this.pointer = new Pointer(el, this, on);
    }

    destroy() { this.pointer.destroy(); this.chart.unsubscribeCrosshairMove(this._cross); this.chart.remove(); this.main = null; this.feed = null; }

    // ── looks ────────────────────────────────────────────────────────────────
    _options() {
        const { look: k, compact } = this;
        return {
            layout: { background: { type: ColorType.Solid, color: CLEAR }, textColor: k.muted, fontSize: k.size, fontFamily: k.family, attributionLogo: false, panes: { separatorColor: k.grid, separatorHoverColor: k.grid, enableResize: true } },
            grid: { vertLines: { color: k.grid }, horzLines: { color: k.grid } },
            crosshair: { mode: CrosshairMode.Normal, vertLine: { color: k.axis, labelBackgroundColor: k.label }, horzLine: { color: k.axis, labelBackgroundColor: k.label } },
            rightPriceScale: { borderColor: k.grid, scaleMargins: { top: 0.08, bottom: 0.2 }, minimumWidth: compact ? 0 : 66 },
            timeScale: { borderColor: k.grid, timeVisible: true, rightOffset: compact ? 4 : 10, minBarSpacing: 0.3, tickMarkFormatter: (t, kind) => this._tickMark(t, kind) },
            localization: { timeFormatter: (t) => this._time(t) },
            handleScale: { axisPressedMouseMove: true, axisDoubleClickReset: true, mouseWheel: true, pinch: true },
        };
    }

    setLook(look) { this.look = look; this.chart.applyOptions(this._options()); if (this.feed) this.setFeed(this.feed, { type: this.type, tick: this.tick_, base: this.base, dayName: this.dayName, keep: true }); }

    /** The time under the crosshair. `t` is on India's clock already. A hidden date reads as days before the replay's. */
    _time(t) {
        const d = new Date(t * 1000), hm = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}${this.feed && this.feed.sec < 60 ? `:${two(d.getUTCSeconds())}` : ''}`;
        const day = this._day(t);
        return this.feed && this.feed.sec >= 86400 ? day : `${day}  ${hm}`;
    }

    _day(t) { const iso = new Date(t * 1000).toISOString().slice(0, 10); return this.dayName ? this.dayName(iso) : iso; }

    _tickMark(t, kind) {
        const d = new Date(t * 1000);
        // 0 year · 1 month · 2 day · 3 time · 4 time with seconds
        if (kind <= 2) return this._day(t).replace(/ \d{4}$/, '');
        return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}${kind === 4 ? `:${two(d.getUTCSeconds())}` : ''}`;
    }

    // ── what is shown ────────────────────────────────────────────────────────
    /**
     * @param {BarFeed} feed   candles of one symbol and time frame
     * @param {object} o       { type, tick (₹), base: yesterday's close, dayName(iso) → text, keep: do not move the view }
     */
    setFeed(feed, { type = 'candle', tick = 0.05, base = null, dayName = null, keep = false } = {}) {
        const { chart, look: k } = this;
        const old = keep && this.feed ? chart.timeScale().getVisibleLogicalRange() : null, more = old ? feed.length - this.feed.length : 0;
        const range = old && { from: old.from + more, to: old.to + more };          // earlier sessions arrived: the same candles stay in view
        for (const s of this.ind.flatMap((x) => x.series)) chart.removeSeries(s);
        for (const x of this.ind) x.series = [];
        if (this.main) { this.main.detachPrimitive(this.layer); chart.removeSeries(this.main); }
        if (this.volume) chart.removeSeries(this.volume);
        Object.assign(this, { feed, type, tick_: tick, base, dayName });
        const fmt = { priceFormat: { type: 'price', precision: 2, minMove: tick } };
        const cs = { upColor: k.up, downColor: k.down, borderUpColor: k.up, borderDownColor: k.down, wickUpColor: k.up, wickDownColor: k.down, ...fmt };
        this.volume = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false });
        this.volOn = true;
        chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
        this.main = type === 'line' ? chart.addSeries(LineSeries, { color: k.line, lineWidth: 2, ...fmt })
            : type === 'area' ? chart.addSeries(AreaSeries, { lineColor: k.line, topColor: fade(k.line, 0.33), bottomColor: fade(k.line, 0.02), lineWidth: 2, ...fmt })
                : type === 'baseline' ? chart.addSeries(BaselineSeries, { baseValue: { type: 'price', price: base || feed.c[0] || 0 }, topLineColor: k.up, bottomLineColor: k.down, topFillColor1: fade(k.up, 0.27), topFillColor2: fade(k.up, 0.03), bottomFillColor1: fade(k.down, 0.03), bottomFillColor2: fade(k.down, 0.27), lineWidth: 2, ...fmt })
                    : type === 'bar' ? chart.addSeries(BarSeries, cs) : chart.addSeries(CandlestickSeries, cs);
        this.main.attachPrimitive(this.layer);
        chart.timeScale().applyOptions({ secondsVisible: feed.sec < 60 });
        this._fill();
        this._indicatorSeries();
        if (range) chart.timeScale().setVisibleLogicalRange(range); else this.live();
    }

    _bar(k) {
        const b = this.feed, time = b.t[k] + IST, { type, look } = this;
        if (type === 'line' || type === 'area' || type === 'baseline') return { time, value: b.c[k] };
        const s = type === 'ha' ? this.ha : b, x = { time, open: s.o[k], high: s.h[k], low: s.l[k], close: s.c[k] };
        if (type !== 'hollow') return x;
        const c = k && b.c[k] < b.c[k - 1] ? look.down : k ? look.up : b.c[k] >= b.o[k] ? look.up : look.down;
        return { ...x, color: b.c[k] >= b.o[k] ? CLEAR : c, borderColor: c, wickColor: c };
    }

    _vol(k) { const b = this.feed; return { time: b.t[k] + IST, value: b.v[k], color: fade(b.c[k] >= b.o[k] ? this.look.up : this.look.down, 0.4) }; }

    _fill() {
        const n = this.feed.length, ks = Array.from({ length: n }, (_, k) => k);
        if (this.type === 'ha') this.ha = heikinAshi(this.feed);
        this.main.setData(ks.map((k) => this._bar(k)));
        this.volume.setData(ks.map((k) => this._vol(k)));
        this._showVolume(0);
    }

    /** No volume recorded: no row of empty bars. */
    _showVolume(from) { const v = this.feed.v; let on = from > 0 && this.volOn; for (let k = from; k < v.length && !on; k++) on = v[k] > 0; if (on !== this.volOn) { this.volOn = on; this.volume.applyOptions({ visible: on }); } }

    /** The clock moved to slot `i`: only the candles that changed are touched. */
    tick(i) {
        const { feed } = this;
        if (!feed || !this.main) return;
        const { from, reset } = feed.advance(i), n = feed.length;
        if (reset || n - from > MANY) { this._fill(); this._calc(0, true); }
        else if (from < n) {
            if (this.type === 'ha') this.ha = heikinAshi(feed);
            for (let k = from; k < n; k++) { this.main.update(this._bar(k)); this.volume.update(this._vol(k)); }
            this._showVolume(from);
            this._calc(from, false);
        }
        this.repaint();
    }

    // ── indicators ───────────────────────────────────────────────────────────
    /** @param {Array} list  [{ id, type, params, color, hidden }] */
    setIndicators(list) {
        for (const s of this.ind.flatMap((x) => x.series)) this.chart.removeSeries(s);
        this.ind = list.filter((x) => INDICATORS[x.type] && !x.hidden).map((x, j) => ({ ...x, params: paramsOf(x.type, x.params), color: x.color || LINE_COLORS[j % LINE_COLORS.length], series: [], lines: [] }));
        if (this.feed) this._indicatorSeries();
    }

    _indicatorSeries() {
        const { chart, look: k } = this;
        let pane = 1;
        for (const x of this.ind) {
            const def = INDICATORS[x.type], at = def.pane === 'own' ? pane++ : 0;
            x.lines = def.calc(this.feed, x.params);
            x.series = x.lines.map((l, j) => {
                const color = l.tone === 'up' ? k.up : l.tone === 'down' ? k.down : j && !l.soft ? LINE_COLORS[(LINE_COLORS.indexOf(x.color) + j) % LINE_COLORS.length] || x.color : x.color;
                const o = { lastValueVisible: at > 0 && j === 0, priceLineVisible: false, crosshairMarkerVisible: false, title: '' };
                if (l.bars) return chart.addSeries(HistogramSeries, { ...o, lastValueVisible: false }, at);
                return chart.addSeries(LineSeries, { ...o, color: l.soft ? fade(color, 0.7) : color, lineWidth: l.soft ? 1 : 2, lineStyle: l.soft ? LineStyle.Dotted : LineStyle.Solid, ...(l.dots ? { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.5 } : {}) }, at);
            });
            for (const g of def.guides || []) x.series[0].createPriceLine({ price: g, color: k.axis, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
        }
        const panes = chart.panes();
        if (panes.length > 1) panes.forEach((p, j) => p.setStretchFactor(j ? 1 : Math.max(2.4, panes.length)));
        this._put(0, true);
    }

    _calc(from, all) { for (const x of this.ind) x.lines = INDICATORS[x.type].calc(this.feed, x.params); this._put(from, all); }

    /** Hand the lines over: whole, or from the first candle that changed. */
    _put(from, all) {
        const { feed: b, look } = this, n = b.length;
        for (const x of this.ind) x.lines.forEach((l, j) => {
            const v = l.values, s = x.series[j];
            // a line with gaps is hidden from the last point before a gap on, or the library would draw across it
            const item = (k) => (v[k] !== v[k] ? { time: b.t[k] + IST } : { time: b.t[k] + IST, value: v[k], ...(l.bars ? { color: fade(v[k] >= 0 ? look.up : look.down, 0.6) } : l.gaps && k + 1 < n && v[k + 1] !== v[k + 1] ? { color: CLEAR } : {}) });
            if (all) s.setData(Array.from({ length: n }, (_, k) => item(k)));
            else for (let k = Math.max(0, l.gaps ? from - 1 : from); k < n; k++) s.update(item(k), k < from);
        });
    }

    /** What the legend says at candle `k` (the last one when null). */
    read(k = null) {
        const b = this.feed;
        if (!b || !b.length) return null;
        const j = k == null || k < 0 || k >= b.length ? b.length - 1 : k, prev = j ? b.c[j - 1] : this.base;
        return { t: b.t[j], o: b.o[j], h: b.h[j], l: b.l[j], c: b.c[j], v: b.v[j], prev, ind: this.ind.map((x) => ({ id: x.id, color: x.color, values: x.lines.filter((l) => !l.tone || l.values[j] === l.values[j]).slice(0, 3).map((l) => l.values[j]) })) };
    }

    // ── the layer: drawings, order lines, fills ──────────────────────────────
    setLevels(levels) { this.levels = levels; this.repaint(); }

    setMarks(marks) { this.marks = marks; this.repaint(); }

    setDrawings(list, selected) { this.drawings = list; this.selected = selected; this.repaint(); }

    setTools({ tool = null, style = {}, magnet = false, locked = false, hidden = false }) { if (tool !== this.tool) this.pointer.drop(); Object.assign(this, { tool, style, magnet, locked, hidden }); this.pointer.cursor(null); this.repaint(); }

    repaint() { if (this._ask) this._ask(); }

    /** Screen ↔ market. `null` while the chart has no candles. */
    P() {
        const { main, feed, chart } = this;
        if (!main || !feed || !feed.length) return null;
        const ts = chart.timeScale(), last = feed.length - 1, x0 = ts.logicalToCoordinate(last), sp = ts.options().barSpacing, { w, h } = this.pane();
        const idx = (t) => indexOf(feed, t);
        return { w, h, bar: sp, idx, x: (t) => x0 + (idx(t) - last) * sp, xi: (k) => x0 + (k - last) * sp, close: (k) => feed.c[Math.max(0, Math.min(last, k))], y: (p) => { const c = main.priceToCoordinate(p); return c == null ? NaN : c; }, at: (x) => last + (x - x0) / sp, p: (y) => main.coordinateToPrice(y), fmt: (p) => p.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) };
    }

    pane() { return { w: this.chart.timeScale().width(), h: this.chart.paneSize(0).height }; }

    inside(x, y) { const { w, h } = this.pane(); return x >= 0 && y >= 0 && x <= w && y <= h; }

    toTick(p) { const t = this.tick_; return Math.round(Math.round(p / t) * t * 100) / 100; }

    /** The market point under the pointer: on a candle, on the price step, on the candle's own prices with the magnet. */
    snap(x, y) {
        const P = this.P();
        if (!P) return null;
        const k = Math.round(P.at(x)), b = this.feed;
        let p = P.p(y);
        if (p == null) return null;
        if (this.magnet && k >= 0 && k < b.length) { const near = [b.o[k], b.h[k], b.l[k], b.c[k]].map((q) => ({ q, d: Math.abs(P.y(q) - y) })).sort((a, z) => a.d - z.d)[0]; if (near.d <= 14) p = near.q; }
        return { t: timeAt(b, k), p: this.toTick(p) };
    }

    hitLevel(x, y, o) { return hitLevel(this.pills, x, y, o); }

    hitDrawing(x, y, o) {
        if (this.hidden) return null;
        const P = this.P();
        if (!P) return null;
        const list = [...this.drawings].sort((a, b) => (a.id === this.selected) - (b.id === this.selected));
        for (let j = list.length - 1; j >= 0; j--) { const s = this._shapes.get(list[j].id); const part = hitOf(s, x, y, o); if (part != null) return { d: list[j], part }; }
        return null;
    }

    _layer() {
        const self = this;
        this._shapes = new Map();
        const views = { price: NONE };
        const draw = (ctx) => {
            const P = self.P(), { look } = self;
            if (!P) return;
            self._shapes.clear();
            if (!self.hidden) for (const d0 of self.drawings) {
                const d = self.draft && self.draft.id === d0.id ? self.draft : d0, s = shapeOf(d, P);
                paint(ctx, s, d, look, { active: d.id === self.selected });
                self._shapes.set(d.id, s);
            }
            if (self.draft && self.draft.id === 'new') paint(ctx, shapeOf(self.draft, P), self.draft, look, { active: true });
            if (self.ruler) paint(ctx, shapeOf(self.ruler, P), self.ruler, look);
            paintMarks(ctx, self.marks, P, look);
            ctx.font = look.font;
            const shown = self.dragging ? [...self.levels.filter((l) => l.id !== self.dragging.id), self.dragging.level] : self.levels;
            self.pills = layout(shown, P, (t) => ctx.measureText(t).width);
            paintLevels(ctx, self.pills, P.w, look, { hot: self.dragging ? self.dragging.id : self.hot });
        };
        const view = { zOrder: () => 'top', renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context }) => draw(context)) }) };
        const panes = [view];
        const axis = (price, color, text, ink = null) => ({ coordinate: () => { const y = self.main && self.main.priceToCoordinate(price); return y == null ? -100 : y; }, text: () => text, textColor: () => ink || self.look.onFill, backColor: () => color, visible: () => true });
        return {
            attached: ({ requestUpdate }) => { self._ask = requestUpdate; },
            detached: () => { self._ask = null; },
            paneViews: () => panes,
            updateAllViews: () => {
                const { look: k } = self, T = { buy: k.buy, sell: k.sell, stop: k.stop, target: k.up, alert: k.alert };
                const shown = self.dragging ? [...self.levels.filter((l) => l.id !== self.dragging.id), self.dragging.level] : self.levels;
                const list = [...shown.map((l) => [l.price, T[l.tone] || k.label]), ...(self.hidden ? [] : self.drawings.filter((d) => d.type === 'hline').map((d) => [d.pts[0].p, d.color || k.color]))];
                const left = self._left();
                const key = JSON.stringify([list, left]);
                if (key === views.key) return;
                views.key = key;
                views.price = [...list.map(([p, c]) => axis(p, c, p.toFixed(2))), ...(left ? [axis(self.feed.c[self.feed.length - 1], k.label, left, k.text)] : [])];
            },
            priceAxisViews: () => views.price,
        };
    }

    /** Time left in the candle being formed, for its label under the last price. */
    _left() {
        const b = this.feed;
        if (!b || !b.length || b.sec < 60 || b.sec >= 86400 || b.i < 0) return null;
        const s = Math.round(b.t[b.length - 1] + b.sec - b.market.timeOf(b.i) / 1000);
        return s > 0 && s <= b.sec ? (s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`) : null;
    }

    // ── the crosshair ────────────────────────────────────────────────────────
    _onCross(p) {
        const inside = p.point && p.logical != null && this.feed;
        const k = inside ? Math.max(0, Math.min(this.feed.length - 1, p.logical)) : null;
        if (this.on.hover) this.on.hover(inside ? k : null);
        if (this.on.cross && p.sourceEvent) this.on.cross(inside && this.feed.length ? this.feed.t[k] : null);
    }

    /** Follow another chart's crosshair (its moment, on this chart's candle). */
    crossAt(t) {
        const k = t == null || !this.feed ? -1 : candleAt(this.feed.t, t);
        if (k < 0 || !this.main) this.chart.clearCrosshairPosition(); else this.chart.setCrosshairPosition(this.feed.c[k], this.feed.t[k] + IST, this.main);
    }

    // ── moving about ─────────────────────────────────────────────────────────
    zoom(f) { const ts = this.chart.timeScale(), r = ts.getVisibleLogicalRange(); if (!r) return; const half = ((r.to - r.from) / 2) * f; if (half < 1) return; const right = r.to; ts.setVisibleLogicalRange({ from: right - 2 * half, to: right }); }

    pan(n) { const ts = this.chart.timeScale(), r = ts.getVisibleLogicalRange(); if (r) ts.setVisibleLogicalRange({ from: r.from + n, to: r.to + n }); }

    fit() { this.chart.priceScale('right').applyOptions({ autoScale: true }); this.chart.timeScale().fitContent(); }

    /** The newest candles at a readable width, with room on the right to draw into. */
    live() {
        const n = this.feed ? this.feed.length : 0, w = this.pane().w || 600, show = Math.max(20, Math.round(w / (this.compact ? 7 : 9)));
        this.chart.priceScale('right').applyOptions({ autoScale: true });
        this.chart.timeScale().setVisibleLogicalRange({ from: n - show, to: n - 1 + (this.compact ? 4 : 10) });
    }

    setScale({ log = false, percent = false }) { this.chart.priceScale('right').applyOptions({ mode: percent ? PriceScaleMode.Percentage : log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal }); }

    /** A picture of the chart as it stands. */
    shot() { return this.chart.takeScreenshot(true, false); }
}
