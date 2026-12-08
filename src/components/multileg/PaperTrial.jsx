/**
 * PaperTrial — a change trialled on a LIVE deployment's PAPER twin FIRST (user, 5-Dec-2026: "a pick is checked on
 * recorded data and trialled on a PAPER twin first"). POST /api/multileg/deployments/:id/paper-trial (backend
 * logic/multileg/twins.js trialPlan): the server's dry run says where the change goes (the twin, made from the
 * LIVE settings when there is none), what it changes and every OTHER setting the twin differs from LIVE in; a
 * second click puts it on the twin. The LIVE deployment is never changed here.
 * Used by the builder while it edits a LIVE deployment, and by an Auto champion's expiry-day check.
 */
import React, { useState } from 'react';
import axios from 'axios';
import { FlaskConical } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Spinner } from '../viz/primitives';
import { trialChangeLine, otherDifferenceLine, trialTwinLine } from './paperTrialFormat.js';

const errText = (e) => {
    const d = e?.response?.data;
    if (d?.errors?.length) return d.errors.join(' · ');
    return d?.error || e?.message || 'request failed';
};
const btn = 'px-2.5 py-1 rounded border text-2xs font-semibold disabled:opacity-40 inline-flex items-center gap-1';

function Plan({ plan }) {
    if (!plan) return null;
    const twinLine = trialTwinLine(plan);
    return (
        <div className="space-y-1" data-testid="paper-trial-plan">
            {twinLine && <div className="text-fg-3">{twinLine}</div>}
            {plan.changes?.length > 0 && (
                <ul className="list-disc pl-4 font-mono text-3xs text-fg-2">{plan.changes.map((c) => <li key={c.key}>{trialChangeLine(c)}</li>)}</ul>
            )}
            {plan.otherDifferences?.length > 0 && (
                <div className="text-fg-4">
                    Also differs from LIVE (left as it is, so the comparison tests these too):
                    <ul className="list-disc pl-4 font-mono text-3xs">{plan.otherDifferences.map((d) => <li key={d.key}>{otherDifferenceLine(d)}</li>)}</ul>
                </div>
            )}
            {plan.lotsDiffer && <div className="text-fg-4">The twin trades a different number of lots: compare per lot.</div>}
            {(plan.notes || []).map((n, i) => <div key={i} className="text-fg-5">{n}</div>)}
        </div>
    );
}

/**
 * @param liveId     the LIVE deployment
 * @param liveName   its name (the confirmation words)
 * @param set        { key: value } the settings to trial (null clears one)
 * @param label      the button's words
 * @param blockedWhy a reason it cannot be asked yet, or null
 */
export default function PaperTrial({ liveId, liveName, set, label = 'Trial on its PAPER twin', blockedWhy = null }) {
    const key = JSON.stringify([liveId, set || {}]);
    const [state, setState] = useState({ key: null, status: 'idle' });
    // another change (or deployment) starts again: an older plan never applies to a newer change
    const st = state.key === key ? state : { status: 'idle' };
    const post = (dryRun) => axios.post(`${API_URL}/multileg/deployments/${encodeURIComponent(liveId)}/paper-trial`, { set: set || {}, dryRun }, { timeout: 30000 });
    const check = async () => {
        setState({ key, status: 'checking' });
        try { setState({ key, status: 'review', plan: (await post(true)).data }); }
        catch (e) { setState({ key, status: 'error', error: errText(e), plan: e?.response?.data || null }); }
    };
    const apply = async () => {
        setState((s) => ({ ...s, key, status: 'applying' }));
        try { setState({ key, status: 'done', plan: (await post(false)).data }); }
        catch (e) { setState({ key, status: 'error', error: errText(e), plan: e?.response?.data || null }); }
    };
    const empty = !set || !Object.keys(set).length;
    const why = blockedWhy || (empty ? 'Change a setting first: a trial puts that change on the PAPER twin.' : null);
    return (
        <div className="space-y-1.5 text-2xs" data-testid="paper-trial">
            {(st.status === 'idle' || st.status === 'checking') && (
                <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={check} disabled={!!why || st.status === 'checking'} title={why || `Puts the change on ${liveName}'s PAPER twin; ${liveName} stays as it is`}
                        className={`${btn} border-sky-700/50 bg-sky-900/20 text-sky-300 hover:bg-sky-900/40`}>
                        <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />{label}
                    </button>
                    {st.status === 'checking' ? <Spinner size="xs" label="Asking the server what it would change…" /> : <span className="text-fg-5">{why || 'The LIVE deployment stays as it is.'}</span>}
                </div>
            )}
            {(st.status === 'review' || st.status === 'applying') && (
                <div className="rounded border border-sky-800/50 bg-sky-950/20 p-2 space-y-1.5">
                    <Plan plan={st.plan} />
                    {st.plan?.nothing ? (
                        <button type="button" className={`${btn} border-line text-fg-4`} onClick={() => setState({ key: null, status: 'idle' })}>Close</button>
                    ) : (
                        <div className="flex flex-wrap items-center gap-2">
                            <button type="button" onClick={apply} disabled={st.status === 'applying'} className={`${btn} border-sky-600/60 bg-sky-800/40 text-sky-200 hover:bg-sky-800/60`}>
                                {st.status === 'applying' ? 'Putting it on the twin…' : 'Put it on the PAPER twin'}
                            </button>
                            <button type="button" onClick={() => setState({ key: null, status: 'idle' })} disabled={st.status === 'applying'} className={`${btn} border-line text-fg-4 hover:text-fg`}>Cancel</button>
                            <span className="text-fg-5">{liveName} is not changed.</span>
                        </div>
                    )}
                </div>
            )}
            {st.status === 'done' && (
                <div className="rounded border border-emerald-800/50 bg-emerald-950/20 p-2 space-y-1" role="status" data-testid="paper-trial-done">
                    <div className="text-success font-semibold">Trialling on PAPER: {st.plan?.twin?.name}. {liveName} is unchanged.</div>
                    <Plan plan={{ ...st.plan, twin: null }} />
                    <div className="text-fg-4">Compare the two day by day in Results → Exit fill quality → LIVE vs PAPER twins. Switching LIVE stays your decision: edit {liveName} when the trial has shown enough.</div>
                </div>
            )}
            {st.status === 'error' && (
                <div className="rounded border border-red-800/50 bg-red-950/20 p-2 space-y-1" role="alert">
                    <div className="text-danger">Not trialled: {st.error}</div>
                    {st.plan?.twin?.created && st.plan?.twin?.id && <div className="text-fg-4">The PAPER twin “{st.plan.twin.name}” was made; the change was not put on it.</div>}
                    <button type="button" className={`${btn} border-line text-fg-4 hover:text-fg`} onClick={check}>Try again</button>
                </div>
            )}
        </div>
    );
}
