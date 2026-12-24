/**
 * What the ₹ of a comparison stand on: the two choices, and the sentences that say what is on screen.
 * Shared by the Compare tab and the panel under Results → Strategies (useCompareBasis.js holds the
 * choice; the sentences are compareFormat.js basisNotes, read from the answer).
 */
import React from 'react';
import { Segmented } from '../../viz/primitives';
import { BASES } from './compareFormat.js';

/** Per lot | As traded, and "shared days only". `onChange` gets only what changed: { basis } or { sharedOnly }. */
export function BasisControls({ basis, sharedOnly, onChange }) {
    return (
        <span className="inline-flex flex-wrap items-center gap-2" role="group" aria-label="What the ₹ figures stand on">
            <Segmented options={BASES} value={basis} onChange={(v) => onChange({ basis: v })} />
            <label className="inline-flex items-center gap-1 text-2xs text-fg-3 cursor-pointer"
                title="Count only the days on which every one of them closed a trade, so none is helped or hurt by days the others were not in">
                <input type="checkbox" checked={sharedOnly} onChange={(e) => onChange({ sharedOnly: e.target.checked })} className="accent-sky-500" />shared days only
            </label>
        </span>
    );
}

/** The sentences, each with the control that changes what it says. */
export function BasisNotes({ notes, onChange, className = '' }) {
    if (!notes.length) return null;
    return (
        <ul className={`space-y-1 text-2xs ${className}`} data-testid="compare-basis">
            {notes.map((n) => (
                <li key={n.key} className={n.tone === 'warning' ? 'text-warning' : 'text-fg-4'}>
                    {n.text}
                    {n.action && <>{' '}<button type="button" className="text-primary-ink underline" onClick={() => onChange(n.action.set)}>{n.action.label}</button></>}
                </li>
            ))}
        </ul>
    );
}
