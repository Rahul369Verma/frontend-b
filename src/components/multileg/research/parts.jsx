/** Small pieces the Research tab's results share. */
import React from 'react';
import { inr, istDayLabel, pnlTone } from '../../viz/tokens';

/* eslint-disable react-refresh/only-export-components -- two formatters used by every result beside its components */
export const signed = (v) => (v == null ? '—' : inr(v, { dp: 0, sign: true }));
export const day = (d) => (d ? istDayLabel(d) : '—');
/* eslint-enable react-refresh/only-export-components */

export const Tone = ({ v }) => <span className={pnlTone(v)}>{signed(v)}</span>;

/** A section of a long result that folds (the user's rule: long panels are accordions). `onOpen` runs when it is opened. */
export function Fold({ title, hint, open = false, children, testId, onOpen }) {
    return (
        <details className="rounded border border-line/60 px-2 py-1" open={open} data-testid={testId} onToggle={onOpen ? (e) => { if (e.currentTarget.open) onOpen(); } : undefined}>
            <summary className="cursor-pointer text-2xs text-fg-3">{title}{hint ? <span className="text-fg-5"> — {hint}</span> : null}</summary>
            <div className="pt-2 space-y-2">{children}</div>
        </details>
    );
}
