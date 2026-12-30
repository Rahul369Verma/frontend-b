/** A button that opens a small panel under itself; a click elsewhere or Escape closes it. */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export default function Pop({ label, icon: Icon = null, title, children, align = 'left', up = false, chevron = true, className = '', panel = '' }) {
    const [open, setOpen] = useState(false);
    const box = useRef(null);
    useEffect(() => {
        if (!open) return undefined;
        const out = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
        const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
        document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', key, true);
        return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true); };
    }, [open]);
    return (
        <div ref={box} className="relative inline-flex">
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={title} title={title}
                className={`inline-flex items-center gap-1 px-1.5 py-1 rounded text-2xs text-fg-3 hover:bg-card-2 hover:text-fg whitespace-nowrap ${open ? 'bg-card-2 text-fg' : ''} ${className}`}>
                {Icon && <Icon className="w-3.5 h-3.5" aria-hidden="true" />}{label}
                {chevron && <ChevronDown className="w-3 h-3 text-fg-5" aria-hidden="true" />}
            </button>
            {open && (
                <div className={`absolute z-40 ${up ? 'bottom-full mb-1' : 'top-full mt-1'} ${align === 'right' ? 'right-0' : 'left-0'} min-w-max bg-card border border-line-2 rounded-md shadow-xl p-1 max-h-[60vh] overflow-auto ${panel}`}>
                    {typeof children === 'function' ? children(() => setOpen(false)) : children}
                </div>
            )}
        </div>
    );
}

/** One line of such a panel. */
export function PopItem({ on = false, onClick, children, hint = null, disabled = false, danger = false }) {
    return (
        <button type="button" onClick={onClick} disabled={disabled} aria-pressed={on}
            className={`w-full flex items-center justify-between gap-4 px-2.5 py-1.5 rounded text-xs text-left disabled:opacity-40 ${on ? 'bg-primary/15 text-primary-ink' : danger ? 'text-danger hover:bg-danger/10' : 'text-fg-3 hover:bg-card-2 hover:text-fg'}`}>
            <span>{children}</span>{hint && <span className="text-2xs text-fg-5">{hint}</span>}
        </button>
    );
}

/** A square button with an icon only. */
export function IconButton({ icon: Icon, label, onClick, on = false, disabled = false, className = '', size = 'w-4 h-4', pad = 'p-1.5' }) {
    return (
        <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} aria-pressed={on || undefined}
            className={`${pad} rounded inline-flex items-center justify-center disabled:opacity-35 ${on ? 'bg-primary/20 text-primary-ink' : 'text-fg-4 hover:bg-card-2 hover:text-fg'} ${className}`}>
            <Icon className={size} aria-hidden="true" />
        </button>
    );
}
