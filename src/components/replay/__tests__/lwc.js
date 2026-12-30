/** A stand-in for lightweight-charts (it needs a real canvas): every chart remembers what it was given. */
import { vi } from 'vitest';

export const made = [];
const axis = () => ({ applyOptions: vi.fn(), width: () => 60 });
export function createChart() {
    const chart = { series: [], range: { from: 0, to: 100 } };
    const scale = { applyOptions: vi.fn(), fitContent: vi.fn(), width: () => 600, options: () => ({ barSpacing: 6, rightOffset: 5 }), getVisibleLogicalRange: () => chart.range, setVisibleLogicalRange: (r) => { chart.range = r; }, scrollToPosition: vi.fn(), scrollToRealTime: vi.fn(), logicalToCoordinate: (x) => x * 6, coordinateToLogical: (x) => x / 6, subscribeVisibleLogicalRangeChange: vi.fn(), unsubscribeVisibleLogicalRangeChange: vi.fn(), subscribeSizeChange: vi.fn(), unsubscribeSizeChange: vi.fn() };
    Object.assign(chart, {
        addSeries: (kind) => { const s = { kind, data: [], setData(d) { s.data = d.slice(); }, update(d) { const e = s.data[s.data.length - 1]; if (e && e.time === d.time) s.data[s.data.length - 1] = d; else s.data.push(d); }, applyOptions: vi.fn(), options: () => ({}), priceScale: axis, attachPrimitive: vi.fn(), detachPrimitive: vi.fn(), createPriceLine: vi.fn(() => ({ applyOptions: vi.fn() })), removePriceLine: vi.fn(), priceToCoordinate: (p) => 1000 - p, coordinateToPrice: (y) => 1000 - y, getPane: () => ({ setHeight: vi.fn(), getHeight: () => 100, setStretchFactor: vi.fn() }), moveToPane: vi.fn() }; chart.series.push(s); return s; },
        removeSeries: (s) => { chart.series = chart.series.filter((x) => x !== s); }, timeScale: () => scale, priceScale: axis, panes: () => [{ setStretchFactor: vi.fn(), getHeight: () => 300, setHeight: vi.fn() }], removePane: vi.fn(), paneSize: () => ({ width: 600, height: 300 }),
        applyOptions: vi.fn(), subscribeCrosshairMove: vi.fn(), unsubscribeCrosshairMove: vi.fn(), subscribeClick: vi.fn(), unsubscribeClick: vi.fn(), setCrosshairPosition: vi.fn(), clearCrosshairPosition: vi.fn(), takeScreenshot: () => document.createElement('canvas'), resize: vi.fn(), remove: vi.fn(),
    });
    made.push(chart);
    return chart;
}
export const AreaSeries = 'Area', BarSeries = 'Bar', BaselineSeries = 'Baseline', CandlestickSeries = 'Candlestick', HistogramSeries = 'Histogram', LineSeries = 'Line';
export const ColorType = { Solid: 'solid' }, CrosshairMode = { Normal: 0, Magnet: 1, Hidden: 2 }, LineStyle = { Solid: 0, Dotted: 1, Dashed: 2, LargeDashed: 3, SparseDotted: 4 }, PriceScaleMode = { Normal: 0, Logarithmic: 1, Percentage: 2 };
