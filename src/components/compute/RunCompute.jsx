import { useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config/api.js';
import { istDateTime } from '../viz/tokens.js';
import { changeRows, modeOf, runComputeText, workerMemoryText } from './computeModel.js';

/**
 * A run's workers: the mode, how many there are now and why, every change with its time and reason, and the switch to the
 * other mode while the run goes on (POST /api/multileg/optimize/:jobId/compute). `compute` is the run's own record.
 */
export default function RunCompute({ job, status = null, onSwitched }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [open, setOpen] = useState(false);
    const c = job?.compute;
    if (!c) return null;
    const running = job.status === 'running';
    const other = modeOf(status, c.mode === 'nitro' ? 'standard' : 'nitro');
    const changes = changeRows(c, istDateTime);
    const go = async () => {
        setBusy(true); setError(null);
        try { const r = await axios.post(`${API_URL}/multileg/optimize/${job.jobId}/compute`, { mode: other.key }); onSwitched?.(r.data?.compute || null); }
        catch (e) { setError(e.response?.data?.error || e.message); }
        finally { setBusy(false); }
    };
    return (
        <div className="mt-2 text-2xs text-fg-5" data-testid="run-compute">
            <div className="flex items-center gap-2 flex-wrap">
                <span className="text-fg-3 font-medium">{runComputeText(c)}</span>
                {workerMemoryText(c) && <span>{workerMemoryText(c)}</span>}
                {running && other && !other.refused && (
                    <button type="button" disabled={busy} onClick={go} title={`${other.what} The run goes on; its results do not change.`}
                        className="px-1.5 py-0.5 rounded border border-line bg-slate-800 text-fg-3 hover:text-fg disabled:opacity-50">{busy ? 'Switching…' : `Switch to ${other.label}`}</button>
                )}
            </div>
            <div>{changes.length ? changes[0].why : c.why}.</div>
            {c.refused && <div className="text-warning">Nitro was asked for: {c.refused}</div>}
            {changes.length > 0 && (
                <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="text-sky-400 hover:text-sky-300">{open ? '▾ Hide changes' : `▸ ${changes.length} change${changes.length === 1 ? '' : 's'} of its workers`}</button>
            )}
            {open && <ul className="mt-1 space-y-0.5">{changes.map((x) => <li key={x.key}><span className="tabular-nums">{x.when}</span> · {x.text} · {x.why}</li>)}</ul>}
            {error && <div role="alert" className="text-danger">Not switched: {error}</div>}
        </div>
    );
}
