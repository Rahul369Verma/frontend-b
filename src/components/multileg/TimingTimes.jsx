/**
 * TimingTimes — which entry times the "Entry and exit times" replay tries (user, 31-Dec-2026: "we should check the best
 * entry between the market hours, not the traded hours"). They run over the market's hours, whatever time the deployment
 * really entered; its own entry time is always tried too.
 *
 * Shown with whether they are the default or yours; changed here, checked by the server and refused in its words
 * (PUT /api/multileg/timing-times; backend logic/services/timingSettings.js). One list for every deployment.
 */
import React, { useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config/api.js';

export default function TimingTimes({ times, onSaved }) {
    const [text, setText] = useState(null);   // what is being typed; null = closed
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);
    if (!times?.value?.length) return null;
    const { value, mine } = times;
    const save = async (entries) => {
        setSaving(true); setError(null);
        try { await axios.put(`${API_URL}/multileg/timing-times`, { entries }); setText(null); onSaved(); } catch (e) { setError(e.response?.data?.error || e.message); }
        setSaving(false);
    };
    const link = 'underline text-primary-ink disabled:opacity-40';
    return (
        <div className="space-y-1" data-testid="timing-times">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-fg-5">
                <span>Entry times tried: <b className="text-fg-3" title={value.join(', ')}>{value[0]} to {value[value.length - 1]}</b> ({value.length}), whatever time it really entered · {mine ? <span className="text-warning">yours</span> : 'default'}</span>
                {text === null && <button type="button" className={link} onClick={() => { setText(value.join(', ')); setError(null); }}>change</button>}
                {mine && <button type="button" className={link} disabled={saving} onClick={() => save(null)}>back to the default</button>}
            </div>
            {text !== null && (
                <form className="flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); save(text); }}>
                    <input type="text" value={text} disabled={saving} aria-label="Entry times to try" onChange={(e) => { setText(e.target.value); setError(null); }}
                        className="flex-1 min-w-0 basis-60 h-7 bg-slate-800 border border-line rounded px-1.5 text-fg-2 font-mono" />
                    <button type="submit" disabled={saving} className="h-7 px-2.5 rounded border border-line bg-slate-800 text-fg-3 hover:text-fg disabled:opacity-40">Save</button>
                    <button type="button" disabled={saving} className={link} onClick={() => { setText(null); setError(null); }}>cancel</button>
                    <span className="basis-full text-fg-5">{times.from} to {times.to}, commas between, at most {times.most}. For every deployment, from the next calculation; more times take longer.</span>
                </form>
            )}
            {error && <div role="alert" className="text-danger">{error}</div>}
            {times.error && <div className="text-warning">{times.error}</div>}
        </div>
    );
}
