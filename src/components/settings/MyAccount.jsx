import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { LogOut, Send, Save, UserRound } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Card, Chip, StatusBadge } from '../viz/primitives';
import { istDateTime } from '../viz/tokens';
import { useAuthMaybe } from '../../context/authState.js';
import PasswordChangeForm from './PasswordChangeForm.jsx';

const INPUT = 'bg-slate-900 border border-line rounded-lg px-3 py-2 text-sm text-fg placeholder:text-fg-6 focus:outline-none focus:border-primary';

const ROLE_WORDS = {
    admin: 'Admin: everything, including other users, broker accounts and LIVE.',
    trader: 'Trader: your own multi-leg strategies and deployments (PAPER), and the market pages.',
    viewer: 'Viewer: reads only.',
};

/**
 * Settings → My account (GET /api/me): who you are, your password, your Telegram chat, your sessions.
 * Every signed-in user has this tab, whatever their role.
 */
export default function MyAccount() {
    const auth = useAuthMaybe();
    const [me, setMe] = useState(null);
    const [err, setErr] = useState(null);
    const [chat, setChat] = useState('');
    const [msg, setMsg] = useState(null);
    const [busy, setBusy] = useState(null);

    const load = useCallback(async () => {
        try {
            const r = await axios.get(`${API_URL}/me`);
            setMe(r.data || null);
            setChat(r.data?.user?.telegramChatId || '');
            setErr(null);
        } catch (e) { setErr(e?.response?.data?.error || e.message); }
    }, []);
    useEffect(() => { load(); }, [load]);

    const act = async (key, fn, okText) => {
        setBusy(key); setMsg(null);
        try { const r = await fn(); setMsg({ key, ok: true, text: r?.data?.note || okText }); await load(); }
        catch (e) { setMsg({ key, ok: false, text: e?.response?.data?.error || e.message }); }
        finally { setBusy(null); }
    };

    const u = me?.user;
    if (err) return <p className="text-sm text-danger">Your account could not be read: {err}</p>;
    if (!u) return <p className="text-sm text-fg-5">Loading your account…</p>;
    const noAccount = !u.id;   // sign-in off, or the owner signed in while the database was away

    return (
        <div className="space-y-4">
            <Card title="You" icon={UserRound} collapsible={false}>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-fg">{u.displayName || u.username}</span>
                    <span className="text-fg-5 font-mono">@{u.username}</span>
                    <Chip tone={u.role === 'admin' ? 'info' : 'neutral'}>{u.role}</Chip>
                    {u.owner && <Chip tone="live" title="The platform's owner: the broker account that places orders is theirs">owner</Chip>}
                    {me.scope?.all && <StatusBadge level="warning" title="An admin's Everyone switch is on (sidebar)">showing everyone's records</StatusBadge>}
                </div>
                <p className="text-xs text-fg-4 mt-2">{ROLE_WORDS[u.role] || ''}</p>
                <p className="text-2xs text-fg-5 mt-1">
                    {u.lastLoginAt ? `Last sign-in ${istDateTime(u.lastLoginAt)}${u.lastLoginIp ? ` from ${u.lastLoginIp}` : ''}. ` : ''}
                    {u.passwordSetAt ? `Password set ${istDateTime(u.passwordSetAt)}.` : ''}
                </p>
                {!me.signInOn && <p className="text-xs text-warning mt-2">Sign-in is off on this server (no LOGIN_PASSWORD): everyone who opens it is the owner.</p>}
            </Card>

            <Card title="Password" collapsible={false}>
                {noAccount
                    ? <p className="text-xs text-fg-4">There is no user account behind this session. Sign in with your username to change your password.</p>
                    : <PasswordChangeForm minLength={me.passwordMinLength} onChanged={(nu) => { if (nu && auth?.setUser) auth.setUser(nu); load(); }} />}
            </Card>

            <Card title="Telegram" subtitle="Where your own messages go. Until per-user messages are switched on (multi-user phase 3), the platform's messages still go to the platform's chat." collapsible={false}>
                <div className="flex flex-wrap items-end gap-2">
                    <label className="text-xs text-fg-4">Your chat id
                        <input value={chat} onChange={(e) => setChat(e.target.value)} placeholder="e.g. 123456789" inputMode="numeric" disabled={noAccount}
                            className={`${INPUT} mt-1 block w-48 font-mono`} />
                    </label>
                    <button type="button" disabled={noAccount || busy === 'tg'} onClick={() => act('tg', () => axios.put(`${API_URL}/me/telegram`, { chatId: chat }), chat ? 'Chat id saved.' : 'Chat id cleared.')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm bg-card-2 border border-line text-fg-3 hover:text-fg disabled:opacity-50">
                        <Save className="w-4 h-4" /> Save
                    </button>
                    <button type="button" disabled={noAccount || !u.telegramChatId || busy === 'tgt'} onClick={() => act('tgt', () => axios.post(`${API_URL}/me/telegram/test`), 'Test message sent. Check Telegram.')}
                        title={u.telegramChatId ? 'Send a test message to your chat' : 'Save a chat id first'}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm bg-card-2 border border-line text-fg-3 hover:text-fg disabled:opacity-50">
                        <Send className="w-4 h-4" /> Send a test
                    </button>
                </div>
                <p className="text-2xs text-fg-5 mt-2">Open the platform's bot in Telegram and press Start, then send it /start: the chat id is in the chat's details (a group's starts with −).</p>
                {msg && (msg.key === 'tg' || msg.key === 'tgt') && <p role="status" className={`text-xs mt-2 ${msg.ok ? 'text-success' : 'text-danger'}`}>{msg.text}</p>}
            </Card>

            <Card title="Sessions" collapsible={false}>
                <p className="text-xs text-fg-4 mb-2">Signed in on a computer you no longer use, or think someone else knows your password? End every other session; this one stays signed in.</p>
                <button type="button" disabled={noAccount || busy === 'end'} onClick={() => act('end', () => axios.post(`${API_URL}/me/end-other-sessions`), 'Every other session has ended.')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm bg-card-2 border border-line text-fg-3 hover:text-fg disabled:opacity-50">
                    <LogOut className="w-4 h-4" /> End my other sessions
                </button>
                {msg && msg.key === 'end' && <p role="status" className={`text-xs mt-2 ${msg.ok ? 'text-success' : 'text-danger'}`}>{msg.text}</p>}
            </Card>
        </div>
    );
}
