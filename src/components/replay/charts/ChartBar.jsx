/** The bar over a chart: which contract, time frame, chart type, indicators, view. */
import React, { useState } from 'react';
import { Camera, CandlestickChart, ChevronsRight, LineChart, Maximize, Sigma } from 'lucide-react';
import { useChannel } from '../hooks';
import { px } from '../fmt';
import Pop, { IconButton, PopItem } from '../Pop';
import { timeframesFor } from '../engine/bars';
import { TYPES } from './chartView';
import IndicatorDialog from './IndicatorDialog';

const QUICK = ['1m', '3m', '5m', '15m', '1h', '1D'];

function save(view, name) {
    const a = document.createElement('a');
    a.href = view.shot().toDataURL('image/png'); a.download = `${name}.png`; a.click();
}

export default function ChartBar({ session, sym, title, cfg, onCfg, compact, picker, view, history, children }) {
    const { i } = useChannel(session, 'clock');
    const [adding, setAdding] = useState(false);
    const { market } = session, d = sym ? market.day_(sym, i) : null, info = sym ? market.info(sym) : null;
    const frames = timeframesFor(market.stepMs);
    return (
        <div className="flex items-center gap-0.5 px-1.5 h-8 border-b border-line-0 flex-shrink-0 min-w-0">
            {picker || <span className="px-1 text-xs font-semibold text-fg whitespace-nowrap">{title}</span>}
            {d && <span className="px-1 text-2xs tabular-nums whitespace-nowrap font-semibold text-fg max-sm:hidden">{px(d.ltp)}</span>}
            <span className="flex-1" />
            {!compact && frames.filter((t) => QUICK.includes(t.id)).map((t) => (
                <button key={t.id} type="button" onClick={() => onCfg({ tf: t.id })} aria-pressed={cfg.tf === t.id} className={`hidden 2xl:inline px-1.5 py-1 rounded text-2xs ${cfg.tf === t.id ? 'bg-primary/15 text-primary-ink' : 'text-fg-4 hover:text-fg hover:bg-card-2'}`}>{t.label}</button>
            ))}
            <Pop label={cfg.tf} title="Time frame" align="right">
                {(close) => <div className="grid grid-cols-3 gap-0.5 min-w-40">{frames.map((t) => <PopItem key={t.id} on={cfg.tf === t.id} onClick={() => { onCfg({ tf: t.id }); close(); }}>{t.label}</PopItem>)}</div>}
            </Pop>
            <Pop icon={cfg.type === 'line' || cfg.type === 'area' ? LineChart : CandlestickChart} title="Chart type" align="right" chevron={!compact}>
                {(close) => (<>
                    {TYPES.map((t) => <PopItem key={t.id} on={cfg.type === t.id} onClick={() => { onCfg({ type: t.id }); close(); }}>{t.name}</PopItem>)}
                    <div className="border-t border-line-0 my-1" />
                    <PopItem on={!cfg.log && !cfg.percent} onClick={() => { onCfg({ log: false, percent: false }); close(); }}>Price scale</PopItem>
                    <PopItem on={!!cfg.log} onClick={() => { onCfg({ log: true, percent: false }); close(); }}>Log scale</PopItem>
                    <PopItem on={!!cfg.percent} onClick={() => { onCfg({ log: false, percent: true }); close(); }}>Percent scale</PopItem>
                </>)}
            </Pop>
            <button type="button" onClick={() => setAdding(true)} title="Indicators" aria-label="Indicators" className="inline-flex items-center gap-1 px-1.5 py-1 rounded text-2xs text-fg-3 hover:bg-card-2 hover:text-fg">
                <Sigma className="w-3.5 h-3.5" aria-hidden="true" />{!compact && 'Indicators'}{cfg.ind.length > 0 && <span className="text-fg-5">{cfg.ind.length}</span>}
            </button>
            <IconButton icon={ChevronsRight} label="To the newest candles" size="w-3.5 h-3.5" pad="p-1" onClick={() => view && view.live()} />
            {!compact && <IconButton icon={Maximize} label="Fit all candles" size="w-3.5 h-3.5" pad="p-1" onClick={() => view && view.fit()} />}
            {!compact && <IconButton icon={Camera} label="Save a picture of this chart" size="w-3.5 h-3.5" pad="p-1" onClick={() => view && save(view, `${title} ${cfg.tf}`)} />}
            {children}
            {adding && <IndicatorDialog list={cfg.ind} onChange={(ind) => onCfg({ ind })} onClose={() => setAdding(false)} title={title} info={info} volFrom={view && view.feed ? view.feed.volFrom : null} history={history} />}
        </div>
    );
}
