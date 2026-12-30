/** Every knob of Replay Trading, with its default. Saved on the server for this user; the cache of prepared days is the admins'. */
import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Spinner } from '../viz/primitives';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../confirmContext';
import { api } from './api';
import { PREF_GROUPS, SERVER_FIELDS } from './prefs';
import SettingField from './SettingField';

function Server() {
    const { isAdmin } = useAuth();
    const [got, setGot] = useState(null), [why, setWhy] = useState(null);
    const ask = useConfirm();
    useEffect(() => { let on = true; api.settings().then((d) => { if (on) setGot(d); }, (e) => { if (on) setWhy(e.message); }); return () => { on = false; }; }, []);
    const save = async (set) => setGot(await api.saveSettings(set));
    const clear = async () => {
        if (!await ask({ title: 'Clear the prepared days?', body: 'Nothing is lost: each day is prepared again (up to half a minute) when it is opened next.' })) return;
        try { setGot(await api.clearCache()); } catch (e) { setWhy(e.message); }
    };
    if (why && !got) return <p className="text-xs text-danger">{why}</p>;
    if (!got || !got.fields) return <Spinner />;
    const { cache } = got;
    return (<>
        {cache && <p className="text-2xs text-fg-5 py-1">{cache.days} prepared day{cache.days === 1 ? '' : 's'} use{cache.days === 1 ? 's' : ''} {Math.round((cache.bytes || 0) / 1e6)} MB.{cache.running ? ` Being prepared now: ${cache.running}${cache.queued ? `, waiting: ${cache.queued}` : ''}.` : ''} {isAdmin && <button type="button" onClick={clear} className="underline text-primary-ink">Clear</button>}</p>}
        {SERVER_FIELDS.map(([name, label, unit, hint]) => <SettingField key={name} name={name} label={label} unit={unit} hint={hint} field={got.fields[name]} onSave={save} disabled={!isAdmin} />)}
        {!isAdmin && <p className="text-2xs text-fg-5">Only an admin can change these.</p>}
        {why && <p className="text-xs text-danger">{why}</p>}
    </>);
}

/** @param {function} onPrefs  gets the server's new view after each save */
export default function SettingsDrawer({ open, onClose, prefs, onPrefs }) {
    const save = useCallback(async (set) => onPrefs(await api.savePrefs(set)), [onPrefs]);
    return (
        <Modal open={open} onClose={onClose} title="Replay settings" width="max-w-xl" docs="replay#settings">
            {PREF_GROUPS.map((g) => (
                <section key={g.title} className="mb-4">
                    <h3 className="text-xs font-semibold text-fg uppercase tracking-wide">{g.title}</h3>
                    {g.note && <p className="text-2xs text-fg-5">{g.note}</p>}
                    {g.fields.map(([name, label, unit, hint, words]) => <SettingField key={name} name={name} label={label} unit={unit} hint={hint} words={words} field={prefs[name]} onSave={save} />)}
                </section>
            ))}
            <details className="border border-line-0 rounded p-2">
                <summary className="text-xs font-semibold text-fg cursor-pointer">This server: prepared days</summary>
                {open && <Server />}
            </details>
        </Modal>
    );
}
