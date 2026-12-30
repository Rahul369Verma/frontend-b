/** The drawing tools, down the left side of the charts. The tool in hand works on whichever chart is drawn on. */
import React from 'react';
import { ArrowUpRight, Brush, Eye, EyeOff, Lock, LockOpen, Magnet, Minus, MousePointer2, MoveDiagonal, MoveRight, MoveUpRight, Pin, Redo2, Rows3, Ruler, SeparatorVertical, Square, Trash2, TrendingDown, TrendingUp, Type, Undo2, AlignJustify } from 'lucide-react';
import { IconButton } from '../Pop';
import { TOOLS } from './drawings';

const ICONS = { trend: TrendingUp, ray: MoveUpRight, extended: MoveDiagonal, arrow: ArrowUpRight, hline: Minus, hray: MoveRight, vline: SeparatorVertical, channel: AlignJustify, rect: Square, fib: Rows3, long: TrendingUp, short: TrendingDown, brush: Brush, text: Type, measure: Ruler };
const Gap = () => <span className="w-5 border-t border-line-0 my-px max-md:w-0 max-md:h-5 max-md:border-t-0 max-md:border-l" aria-hidden="true" />;

export default function ToolRail({ tools, onTools, draw, onClear }) {
    const small = 'w-4 h-4 max-md:m-0.5', set = (p) => onTools(p);
    return (
        <div role="toolbar" aria-label="Drawing tools" className="flex md:flex-col items-center gap-px py-1 px-0.5 bg-surface border border-line-0 rounded overflow-auto flex-shrink-0">
            <IconButton pad="p-1" icon={MousePointer2} label="Pointer (Esc)" on={!tools.tool} size={small} onClick={() => set({ tool: null })} />
            {TOOLS.map((t) => (
                <React.Fragment key={t.id}>
                    {(t.id === 'channel' || t.id === 'long' || t.id === 'measure') && <Gap />}
                    <IconButton pad="p-1" icon={ICONS[t.id]} label={`${t.name}${t.key ? ` (Alt+${t.key})` : ''}`} on={tools.tool === t.id} size={small} className={t.id === 'long' ? 'text-success' : t.id === 'short' ? 'text-danger' : ''} onClick={() => set({ tool: tools.tool === t.id ? null : t.id })} />
                </React.Fragment>
            ))}
            <Gap />
            <IconButton pad="p-1" icon={Magnet} label="Magnet: snap to the candles' prices" on={tools.magnet} size={small} onClick={() => set({ magnet: !tools.magnet })} />
            <IconButton pad="p-1" icon={Pin} label="Keep the tool after drawing" on={tools.keep} size={small} onClick={() => set({ keep: !tools.keep })} />
            <IconButton pad="p-1" icon={tools.locked ? Lock : LockOpen} label={tools.locked ? 'Unlock all drawings' : 'Lock all drawings'} on={tools.locked} size={small} onClick={() => set({ locked: !tools.locked })} />
            <IconButton pad="p-1" icon={tools.hidden ? EyeOff : Eye} label={tools.hidden ? 'Show the drawings' : 'Hide the drawings'} on={tools.hidden} size={small} onClick={() => set({ hidden: !tools.hidden })} />
            <Gap />
            <IconButton pad="p-1" icon={Undo2} label="Undo (Ctrl+Z)" disabled={!draw.undo} size={small} onClick={() => draw.undo()} />
            <IconButton pad="p-1" icon={Redo2} label="Redo (Ctrl+Y)" disabled={!draw.redo} size={small} onClick={() => draw.redo()} />
            <IconButton pad="p-1" icon={Trash2} label="Delete all drawings" size={small} onClick={onClear} />
        </div>
    );
}
