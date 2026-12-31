'use strict';
/**
 * Replay Trading: practise on past market days (backend docs/REPLAY_TRADING.md). This page only says which session is
 * open: the setup screen (components/replay/SetupScreen.jsx) starts or reopens one, the terminal (Terminal.jsx) trades it.
 *
 * The address keeps the session (`?session=id` once it is saved), so a reload goes on where it was, and the tab (`?view=ai`:
 * the AI trader, whose days open here too).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Modal, Spinner } from '../components/viz/primitives';
import { toast } from '../components/toastStore';
import { api } from '../components/replay/api';
import { useChannel } from '../components/replay/hooks';
import { ReplaySession } from '../components/replay/engine/session';
import { openFirst } from '../components/replay/choice';
import { okPrefs, valuesOf } from '../components/replay/prefs';
import SettingsDrawer from '../components/replay/SettingsDrawer';
import SetupScreen from '../components/replay/SetupScreen';
import Terminal from '../components/replay/Terminal';

const say = ({ kind, text }) => ({ good: toast.success, bad: toast.error })[kind]?.(text) ?? toast.info(text);

/** Keeps the address in step with the open session. */
function Address({ session, onId }) {
    const { saved } = useChannel(session, 'ui');
    useEffect(() => { onId(saved.id); }, [saved.id, onId]);
    return null;
}

function Opening({ what, onCancel }) {
    const { name, pct = 0, phase, part, queued } = what;
    return (
        <Modal open title={`Opening ${name}`} onClose={onCancel} footer={<button type="button" onClick={onCancel} className="btn-secondary !py-1.5 !px-3 text-xs">Cancel</button>}>
            <p className="text-xs text-fg-3 mb-2">{queued ? 'Waiting for another day to be prepared first…' : phase ? `${phase}${part && part !== 'base' ? ' (options)' : ''}…` : 'Asking for the day…'}</p>
            <div role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Preparing the day" className="h-2 rounded bg-card-2 overflow-hidden"><div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} /></div>
            <p className="text-2xs text-fg-5 mt-2">The first time a day is opened it is prepared from the stored prices, up to half a minute. After that it opens at once.</p>
        </Modal>
    );
}

export default function Replay() {
    const [params, setParams] = useSearchParams();
    const [prefs, setPrefs] = useState(null), [why, setWhy] = useState(null), [tries, setTries] = useState(0);
    const [session, setSession] = useState(null), [opening, setOpening] = useState(null), [settings, setSettings] = useState(false);
    const being = useRef(null), asked = params.get('session'), tab = params.get('view') === 'ai' ? 'ai' : 'you';
    const values = useMemo(() => valuesOf(prefs), [prefs]);

    useEffect(() => {
        let on = true;
        api.prefs().then((p) => { if (!on) return; if (okPrefs(p)) { setPrefs(p); setWhy(null); } else setWhy('The server did not send the practice settings. It may be an older version.'); }, (e) => { if (on) setWhy(e.message); });
        return () => { on = false; };
    }, [tries]);

    const setId = useCallback((id) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set('session', id); else n.delete('session'); return n; }, { replace: true }), [setParams]);
    const setTab = (id) => setParams((p) => { const n = new URLSearchParams(p); if (id === 'ai') n.set('view', 'ai'); else n.delete('view'); return n; }, { replace: true });
    const open = useCallback(async (what, name) => {
        const s = new ReplaySession({ api, values, onNews: say });
        if (being.current) being.current.close();
        being.current = s;
        setOpening({ name });
        try {
            const saved = what.id ? await api.session(what.id) : what.watch ? await api.traderDay(what.watch) : null;
            await s.open({ ...what, saved, onProgress: (p) => { if (being.current === s) setOpening({ name, ...p }); } });
            if (being.current !== s) return;
            openFirst(s);                                // the options load while the index's chart is there already
            setSession(s);
        } catch (e) {
            if (being.current === s && e.name !== 'AbortError') { toast.error(e.message); if (what.id) setId(null); }
            s.close();
            if (being.current === s) being.current = null;
        } finally { if (being.current === s || !being.current) setOpening(null); }
    }, [values, setId]);

    // a reload, or a link to a saved session
    const ready = !!prefs;
    useEffect(() => { if (ready && asked && !being.current) open({ id: asked }, 'your session'); }, [ready, asked, open]);
    // leaving the page: what is not saved yet is saved, then the session stops
    useEffect(() => { if (!session) return undefined; return () => { session.pause(); session.save().finally(() => session.close()); }; }, [session]);

    const cancel = () => { const s = being.current; being.current = null; if (s) s.close(); setOpening(null); setId(null); };
    const leave = async () => {
        being.current = null;
        session.pause();
        await Promise.race([session.save(), new Promise((ok) => setTimeout(ok, 3000))]);       // so the list shows it as it is now
        setSession(null); setId(null);
    };
    const onPrefs = useCallback((p) => { setPrefs(p); if (session) session.setValues(valuesOf(p)); }, [session]);

    if (!prefs) return <div className="p-6">{why ? <p className="text-sm text-danger" role="alert">Replay Trading cannot start: {why} <button type="button" className="underline" onClick={() => setTries(tries + 1)}>Try again</button></p> : <Spinner label="Opening Replay Trading…" />}</div>;
    return (<>
        {session ? <><Address session={session} onId={setId} /><Terminal session={session} onLeave={leave} onSettings={() => setSettings(true)} /></>
            : <SetupScreen tab={tab} onTab={setTab} onWatch={(w) => open({ watch: w }, `the AI trader's day`)} prefs={prefs} busy={!!opening} onSettings={() => setSettings(true)} onStart={(w) => open(w, w.u)} onResume={(r) => open({ id: r.id }, r.name || r.u)} />}
        {opening && <Opening what={opening} onCancel={cancel} />}
        <SettingsDrawer open={settings} onClose={() => setSettings(false)} prefs={prefs} onPrefs={onPrefs} />
    </>);
}
