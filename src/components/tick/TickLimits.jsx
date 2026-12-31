/**
 * Tick Strategies → Day limits: how much the tick engine may lose in a day and how many entries it may make (GET/PUT
 * /api/tick-strategies/limits, rules in backend src/domain/settings/tickLimits.js). Shows what is in force, whose it is and
 * how far today is; a save works at once. Until 31-Dec-2026 both could be set only in the server's environment.
 */
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { API_URL } from '../../config/api.js';
import DocLink from '../DocLink.jsx';
import { Row, SavedNumber, Whose } from '../settings/AccountSettings.jsx';
import { inr } from '../viz/tokens';
import { toast } from '../toastStore.js';

const URL = `${API_URL}/tick-strategies/limits`;
const why = (e) => e?.response?.data?.error || e.message;
const loss = (v) => (v > 0 ? inr(v, { dp: 0 }) : 'no limit');
const count = (v) => (v > 0 ? `${v} entries` : 'no limit');

/** `engine`: the engine block of the snapshot (today's numbers); `onSaved`: reads the page again. */
export default function TickLimits({ engine = {}, onSaved }) {
    const [state, setState] = useState({ s: null, err: null });
    const load = useCallback(async () => {
        try { const r = await axios.get(URL); setState({ s: r.data?.limits || null, err: r.data?.limits ? null : 'the server did not answer with them' }); }
        catch (e) { setState((x) => ({ s: x.s, err: why(e) })); }
    }, []);
    useEffect(() => { load(); }, [load]);

    const save = async (patch, said) => {
        try {
            const { data } = await axios.put(URL, { ...patch, actor: 'operator' });
            setState({ s: data.limits, err: null });
            toast.success(`${said}${data.resumed ? ' The halt it had caused is lifted.' : ''}`);
        } catch (e) { toast.error(`Not saved: ${why(e)}`); }
        await onSaved?.();
    };

    const { s, err } = state;
    const back = (k, said) => s.saved[k] != null && <button type="button" className="text-2xs underline text-fg-4 whitespace-nowrap" onClick={() => save({ [k]: null }, said)}>use the default</button>;
    return (
        <section aria-label="Day limits" className="bg-surface p-6 rounded-xl border border-line space-y-3">
            <h2 className="text-lg font-bold text-fg flex items-center gap-2">Day limits <DocLink to="tick-strategies#limits" /></h2>
            {err && <div role="alert" className="text-sm text-danger">The day limits could not be read: {err} <button type="button" onClick={load} className="underline ml-1">Try again</button></div>}
            {!s ? !err && <div className="text-sm text-fg-5">Reading the limits…</div> : (
                <>
                    <Row title="Daily loss limit (₹)" doc="tick-strategies#limits" text={<>
                        Once today&apos;s net loss of all tick strategies reaches this, no new entries until 09:15 on the next trading day. 0 = no limit.
                        <div className="text-2xs text-fg-5 mt-1">Today: {inr(engine.dailyNetPnl, { sign: true, dp: 0 })}. {s.values.dailyLossLimit > 0 ? 'Paper money: no real order is ever sent from here.' : <span className="text-warning">No limit: a bad day goes on losing (paper money) until the market closes.</span>}</div>
                    </>}>
                        <Whose a={{ s }} k="dailyLossLimit" show={loss} />{back('dailyLossLimit', `Daily loss limit: back to ${loss(s.defaults.dailyLossLimit)}.`)}
                        <SavedNumber label="Daily loss limit in rupees" min="0" step="any" value={s.values.dailyLossLimit} onSave={(t) => save({ dailyLossLimit: t }, `Daily loss limit: ${loss(Number(t))}.`)} />
                    </Row>
                    <Row title="Entries a day" doc="tick-strategies#limits" text={<>
                        New entries of all tick strategies together. At this many, no more until 09:15 on the next trading day. 0 = no limit.
                        <div className="text-2xs text-fg-5 mt-1">Today: {engine.dailyEntries ?? '—'}. {s.values.maxEntriesPerDay > 0 ? 'Every entry pays charges and the spread.' : <span className="text-warning">No limit: a strategy that keeps firing pays charges and the spread each time.</span>}</div>
                    </>}>
                        <Whose a={{ s }} k="maxEntriesPerDay" show={count} />{back('maxEntriesPerDay', `Entries a day: back to ${count(s.defaults.maxEntriesPerDay)}.`)}
                        <SavedNumber label="Entries a day" min="0" step="1" value={s.values.maxEntriesPerDay} onSave={(t) => save({ maxEntriesPerDay: t }, `Entries a day: ${count(Number(t))}.`)} />
                    </Row>
                </>
            )}
        </section>
    );
}
