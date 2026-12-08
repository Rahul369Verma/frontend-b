/**
 * SafetyStopDialog — switch a LIVE deployment's Fyers safety stop on or off, and set where it triggers
 * (4-Dec-2026, user: "how can we remove the safety SL on fyers … can we remove and apply from the
 * frontend?"). Opened from the card's 🛡 chip.
 *
 * The safety stop is a stop-loss order resting at Fyers on each sold leg, for when the app itself is down.
 * Fyers holds its limit price × quantity in cash while it rests. Before anything changes the dialog shows:
 * where it stands, the cash it holds (or would hold, from LIVE capital), the server's dry run of the change
 * (what changes and when it acts, or why it is refused), and what turning it off means. Off on a LIVE
 * deployment needs its name typed. POST /api/multileg/deployments/:id/safety-stop — the same edit as
 * "Save to deployment", built from the deployment's own settings (backend logic/multileg/safetyStop.js).
 */
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Modal, Spinner } from '../viz/primitives';
import { API_URL } from '../../config/api.js';
import { changeLine } from './deploymentEditFormat.js';
import { stateLine, holdLine, OFF_RISK, multProblem } from './safetyStopFormat.js';

const BTN = 'px-3 py-1.5 rounded border text-xs disabled:opacity-40';

export default function SafetyStopDialog({ dep, onClose, onSaved }) {
    const ss0 = dep.safetyStop;
    const isLive = dep.trade_mode === 'LIVE';
    const [on, setOn] = useState(!!ss0.enabled);
    const [multText, setMultText] = useState(ss0.multSet ? String(ss0.mult) : '');
    const [confirm, setConfirm] = useState('');
    const [plan, setPlan] = useState(null);        // the server's dry run of what is chosen now
    const [cap, setCap] = useState(undefined);     // the LIVE capital row: undefined loading, null not there
    const [saving, setSaving] = useState(false);
    const [saveErr, setSaveErr] = useState(null);
    const url = `${API_URL}/multileg/deployments/${dep._id}/safety-stop`;
    const multBad = on ? multProblem(multText, ss0.legStopX) : null;
    const body = { enabled: on, mult: multText.trim() === '' ? null : Number(multText) };
    const bodyKey = JSON.stringify(body);

    useEffect(() => {
        if (!isLive) { setCap(null); return undefined; }
        let dead = false;
        axios.get(`${API_URL}/multileg/live-capital`)
            .then((r) => { if (!dead) setCap((r.data?.deployments || []).find((x) => String(x.id) === String(dep._id)) || null); })
            .catch(() => { if (!dead) setCap(null); });
        return () => { dead = true; };
    }, [dep._id, isLive]);

    useEffect(() => {
        if (multBad) { setPlan(null); return undefined; }
        let dead = false;
        const t = setTimeout(() => {
            axios.post(url, { ...JSON.parse(bodyKey), dryRun: true })
                .then((r) => { if (!dead) setPlan(r.data); })
                .catch((e) => {
                    if (dead) return;
                    const d = e.response?.data || {};
                    setPlan({ ok: false, changes: d.changes || [], notes: d.notes || [], errors: d.errors?.length ? d.errors : [d.error || e.message] });
                });
        }, 300);
        return () => { dead = true; clearTimeout(t); };
    }, [url, bodyKey, multBad]);

    const changes = plan?.changes || [];
    const needName = !!plan?.confirmNeeded;
    const nameOk = !needName || confirm.trim() === String(dep.name || '').trim();
    const canSave = !!plan?.ok && changes.length > 0 && nameOk && !saving && !multBad;
    const turningOff = ss0.enabled && !on;
    const label = saving ? 'Saving…' : !changes.length ? 'No change' : turningOff ? 'Turn off' : !ss0.enabled && on ? 'Turn on' : 'Save';
    const hold = cap === undefined ? undefined : holdLine(cap, ss0.enabled);

    const save = async () => {
        setSaving(true); setSaveErr(null);
        try {
            const r = await axios.post(url, { ...body, ...(needName ? { confirm } : {}) });
            if (!r.data?.ok) throw new Error((r.data?.errors || [r.data?.error || 'not saved']).join('; '));
            onSaved?.(r.data);
        } catch (e) {
            const d = e.response?.data;
            setSaveErr(d?.errors?.length ? d.errors.join(' · ') : (d?.error || e.message));
        } finally { setSaving(false); }
    };

    return (
        <Modal open onClose={saving ? undefined : onClose} title={`Fyers safety stop — ${dep.name}`} docs="multi-leg#deploy-safety-stop" width="max-w-xl"
            footer={<>
                <button type="button" onClick={onClose} disabled={saving} className={`${BTN} border-line-2 text-fg-3`}>Cancel</button>
                <button type="button" onClick={save} disabled={!canSave}
                    className={`${BTN} ${turningOff && isLive ? 'border-danger text-danger' : 'border-primary text-primary-ink'}`}>{label}</button>
            </>}>
            <div className="space-y-3 text-xs text-fg-3" data-testid="safety-stop-dialog">
                <p>A stop-loss order that rests at Fyers on each sold leg, for the moments the app itself is down. The app&apos;s own leg stop sits below it, so while the app runs it buys back first and this order is cancelled.</p>
                <p className="text-fg-2" data-testid="safety-now">Now — {stateLine(ss0)}</p>
                {hold === undefined && isLive && <Spinner label="Asking LIVE capital what the stops hold…" />}
                {hold && <p className="text-fg-4" data-testid="safety-hold">{hold}</p>}
                {!isLive && <p className="text-fg-5">This deployment is PAPER: it places no orders at Fyers, so this only matters once it trades LIVE.</p>}

                <fieldset className="flex items-center gap-4">
                    <legend className="sr-only">Fyers safety stop</legend>
                    <label className="flex items-center gap-1.5"><input type="radio" name="safety-stop" checked={on} onChange={() => setOn(true)} disabled={saving} /> On</label>
                    <label className="flex items-center gap-1.5"><input type="radio" name="safety-stop" checked={!on} onChange={() => setOn(false)} disabled={saving} /> Off</label>
                </fieldset>
                {on && (
                    <label className="block space-y-1">
                        <span className="text-fg-4">Trigger at × the leg&apos;s entry price — empty = the default (3×, or the leg stop + 1 when that is wider)</span>
                        <input type="number" step="0.1" min="1.1" value={multText} onChange={(e) => setMultText(e.target.value)} placeholder="default"
                            aria-label="Safety stop multiple" disabled={saving}
                            className="w-28 h-8 bg-slate-800 border border-line rounded-md px-2 text-xs text-fg-2" />
                        {multBad && <span className="block text-danger">{multBad}</span>}
                    </label>
                )}

                {!multBad && !plan && <Spinner label="Checking the change…" />}
                {plan && changes.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5 font-mono text-2xs" data-testid="safety-changes">{changes.map((c) => <li key={c.key}>{changeLine(c)}</li>)}</ul>
                )}
                {plan && plan.ok && !changes.length && <p className="text-fg-5">Nothing to change: it already runs this way.</p>}
                {(plan?.notes || []).map((n) => <p key={n} className="text-fg-5">{n}</p>)}
                {plan && !plan.ok && (plan.errors || []).map((e) => <p key={e} className="text-danger" role="alert">{e}</p>)}
                {turningOff && isLive && <p className="text-warning" data-testid="safety-risk">{OFF_RISK}</p>}
                {needName && changes.length > 0 && (
                    <label className="block space-y-1">
                        <span className="text-danger">This is a LIVE deployment. Type its name to confirm: <b className="font-mono">{dep.name}</b></span>
                        <input value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Type the deployment name to confirm" disabled={saving}
                            className="w-full h-8 bg-slate-800 border border-line rounded-md px-2 text-xs text-fg-2" />
                    </label>
                )}
                <p className="text-3xs text-fg-5">Recorded in the deployment&apos;s History and journal. The saved strategy it came from is not changed.</p>
                {saveErr && <p className="text-danger" role="alert">{saveErr}</p>}
            </div>
        </Modal>
    );
}
