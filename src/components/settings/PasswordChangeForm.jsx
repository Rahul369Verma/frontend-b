import React, { useId, useState } from 'react';
import axios from 'axios';
import { KeyRound, Loader2 } from 'lucide-react';
import { API_URL } from '../../config/api.js';

const INPUT = 'w-full bg-slate-900 border border-line rounded-lg px-3 py-2 text-sm text-fg placeholder:text-fg-6 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20';

/**
 * Change your own password (POST /api/me/password). The server checks the current password and the
 * password rule (its length is the setting password_min_length) and answers in words, shown here.
 * Your other sessions end; this one stays signed in.
 *
 * @param {{ minLength?: number|null, onChanged?: (user) => void, submitLabel?: string }} props
 */
export default function PasswordChangeForm({ minLength = null, onChanged, submitLabel = 'Change password' }) {
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [again, setAgain] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const id = useId();

    const mismatch = again && next !== again;
    const short = minLength && next && next.length < minLength;
    const ready = current && next && again && !mismatch && !busy;

    const submit = async (e) => {
        e.preventDefault();
        if (!ready) return;
        setBusy(true);
        setMsg(null);
        try {
            const r = await axios.post(`${API_URL}/me/password`, { currentPassword: current, password: next });
            setMsg({ ok: true, text: r.data?.note || 'Password changed.' });
            setCurrent(''); setNext(''); setAgain('');
            onChanged?.(r.data?.user || null);
        } catch (err) {
            setMsg({ ok: false, text: err?.response?.data?.error || err.message || 'The password was not changed.' });
        } finally { setBusy(false); }
    };

    return (
        <form onSubmit={submit} className="space-y-3 max-w-sm" aria-label="Change password">
            <div>
                <label htmlFor={`${id}-cur`} className="block text-xs text-fg-4">Current password</label>
                <input id={`${id}-cur`} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={`${INPUT} mt-1`} />
            </div>
            <div>
                <label htmlFor={`${id}-new`} className="block text-xs text-fg-4">New password</label>
                <input id={`${id}-new`} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={`${INPUT} mt-1`}
                    aria-describedby={minLength ? `${id}-rule` : undefined} />
                {minLength ? <span id={`${id}-rule`} className={`block mt-1 text-2xs ${short ? 'text-warning' : 'text-fg-5'}`}>At least {minLength} characters{next ? ` (this one has ${next.length})` : ''}; not your username.</span> : null}
            </div>
            <div>
                <label htmlFor={`${id}-again`} className="block text-xs text-fg-4">New password again</label>
                <input id={`${id}-again`} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={`${INPUT} mt-1`}
                    aria-describedby={mismatch ? `${id}-diff` : undefined} />
                {mismatch ? <span id={`${id}-diff`} className="block mt-1 text-2xs text-warning">The two new passwords differ.</span> : null}
            </div>
            {msg && <p role="status" className={`text-xs ${msg.ok ? 'text-success' : 'text-danger'}`}>{msg.text}</p>}
            <button type="submit" disabled={!ready}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-primary text-on-primary disabled:opacity-50">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                {submitLabel}
            </button>
        </form>
    );
}
