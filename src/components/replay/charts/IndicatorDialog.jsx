/** Add indicators to a chart, change their settings and colours, take them off. */
import React, { useState } from 'react';
import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../../viz/primitives';
import { INDICATORS, labelOf, paramsOf } from '../engine/indicators';
import { LINE_COLORS } from './chartView';
import { newId } from './drawings';

function Row({ x, color, onChange, onRemove }) {
    const def = INDICATORS[x.type], params = paramsOf(x.type, x.params);
    const [bad, setBad] = useState(null);
    const put = (p, text) => {
        const v = Number(text);
        if (text === '' || !Number.isFinite(v) || v < p.min || v > p.max) { setBad(`${p.name}: ${p.min} to ${p.max}`); return; }
        setBad(null); onChange({ ...x, params: { ...params, [p.key]: v } });
    };
    return (
        <li className="border border-line-0 rounded-md px-2.5 py-2">
            <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-medium text-fg flex-1 min-w-32">{labelOf(x.type, params)}</span>
                {def.params.map((p) => (
                    <label key={p.key} className="inline-flex items-center gap-1 text-2xs text-fg-5">{p.name}
                        <input type="number" defaultValue={params[p.key]} min={p.min} max={p.max} step={p.step} onChange={(e) => put(p, e.target.value)} className="w-16 bg-card-2 border border-line-2 rounded px-1.5 py-0.5 text-xs text-fg" />
                    </label>
                ))}
                <span className="inline-flex gap-1" role="group" aria-label={`Colour of ${def.short}`}>
                    {LINE_COLORS.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={c === color} onClick={() => onChange({ ...x, color: c })} className={`w-4 h-4 rounded-full border-2 ${c === color ? 'border-fg' : 'border-transparent'}`} style={{ background: c }} />)}
                </span>
                <button type="button" onClick={() => onChange({ ...x, hidden: !x.hidden })} aria-label={x.hidden ? `Show ${def.short}` : `Hide ${def.short}`} className="p-1 text-fg-5 hover:text-fg">{x.hidden ? <EyeOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Eye className="w-3.5 h-3.5" aria-hidden="true" />}</button>
                <button type="button" onClick={onRemove} aria-label={`Remove ${def.short}`} className="p-1 text-fg-5 hover:text-danger"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button>
            </div>
            {bad && <p className="text-2xs text-danger mt-1">{bad}</p>}
        </li>
    );
}

export default function IndicatorDialog({ list, onChange, onClose, title, info, volFrom, history }) {
    const [q, setQ] = useState('');
    const all = Object.entries(INDICATORS).filter(([, d]) => !(d.oi && info && info.kind === 'index')).filter(([id, d]) => `${id} ${d.name} ${d.short}`.toLowerCase().includes(q.trim().toLowerCase()));
    const add = (type) => onChange([...list, { id: newId(type), type, params: paramsOf(type) }]);
    return (
        <Modal open onClose={onClose} title={`Indicators on ${title}`} width="max-w-2xl" docs="replay#charts">
            {list.length > 0 && <ul className="space-y-1.5 mb-3">{list.map((x, j) => <Row key={x.id} x={x} color={x.color || LINE_COLORS[j % LINE_COLORS.length]} onChange={(n) => onChange(list.map((y) => (y.id === x.id ? n : y)))} onRemove={() => onChange(list.filter((y) => y.id !== x.id))} />)}</ul>}
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search indicators" aria-label="Search indicators" className="w-full bg-card-2 border border-line-2 rounded px-2.5 py-1.5 text-xs text-fg mb-2" />
            <ul className="grid sm:grid-cols-2 gap-1">
                {all.map(([id, d]) => (
                    <li key={id}><button type="button" onClick={() => add(id)} className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-xs text-fg-3 hover:bg-card-2 hover:text-fg text-left">
                        <span>{d.name}<span className="text-2xs text-fg-6 ml-1.5">{d.pane === 'own' ? 'below the chart' : ''}</span></span><Plus className="w-3.5 h-3.5 text-fg-5" aria-hidden="true" />
                    </button></li>
                ))}
                {!all.length && <li className="text-xs text-fg-5 px-2.5 py-2">No indicator is called that.</li>}
            </ul>
            <p className="text-2xs text-fg-5 mt-3">
                {volFrom ? 'An index has no volume of its own: VWAP, MFI and OBV use its future\'s. ' : ''}
                Every indicator is worked out from candles up to the replay clock.{history && history.error ? ` Earlier days could not be loaded (${history.error}), so long averages start late.` : ''}
            </p>
        </Modal>
    );
}
