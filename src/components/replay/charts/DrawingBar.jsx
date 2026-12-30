/** The small bar of a chosen drawing: colour, width, dashes, words, copy, lock, delete. */
import React from 'react';
import { Copy, Lock, LockOpen, Trash2, Type } from 'lucide-react';
import { IconButton } from '../Pop';
import { LINE_COLORS } from './chartView';
import { newId } from './drawings';

export default function DrawingBar({ d, onChange, onRemove, onCopy, onText }) {
    if (!d) return null;
    const small = 'w-3.5 h-3.5';
    return (
        <div role="toolbar" aria-label="The chosen drawing" className="absolute z-20 top-1.5 left-1/2 -translate-x-1/2 flex items-center gap-0.5 bg-card border border-line-2 rounded-md shadow-lg px-1 py-0.5">
            {LINE_COLORS.slice(0, 6).map((c) => <button key={c} type="button" onClick={() => onChange({ ...d, color: c })} aria-label={`Colour ${c}`} aria-pressed={d.color === c} className={`w-4 h-4 mx-0.5 rounded-full border-2 ${d.color === c ? 'border-fg' : 'border-transparent'}`} style={{ background: c }} />)}
            <button type="button" onClick={() => onChange({ ...d, width: d.width >= 3 ? 1 : (d.width || 1.5) + 1 })} aria-label="Line width" title="Line width" className="px-1.5 py-1 text-2xs text-fg-4 hover:text-fg">{Math.round(d.width || 1.5)}px</button>
            <button type="button" onClick={() => onChange({ ...d, dash: !d.dash })} aria-pressed={!!d.dash} title="Dashed" className={`px-1.5 py-1 text-2xs rounded ${d.dash ? 'bg-primary/20 text-primary-ink' : 'text-fg-4 hover:text-fg'}`}>- -</button>
            {(d.type === 'text' || d.type === 'hline') && <IconButton icon={Type} label="Change its words" size={small} className="p-1" onClick={onText} />}
            <IconButton icon={Copy} label="Copy it" size={small} className="p-1" onClick={() => { const hop = Math.max(...d.pts.map((q) => q.p)) * 0.002; onCopy({ ...d, id: newId(), pts: d.pts.map((q) => ({ ...q, p: q.p + hop })) }); }} />
            <IconButton icon={d.locked ? Lock : LockOpen} label={d.locked ? 'Unlock it' : 'Lock it in place'} on={!!d.locked} size={small} className="p-1" onClick={() => onChange({ ...d, locked: !d.locked })} />
            <IconButton icon={Trash2} label="Delete it" size={small} className="p-1 hover:text-danger" onClick={onRemove} />
        </div>
    );
}
