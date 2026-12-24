import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { History, KeyRound, LogOut, Pencil, Plus, ShieldCheck, Trash2, UserCheck, UserX, Users } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import { Card, Chip, DataTable, Modal, StatusBadge } from '../viz/primitives';
import { istDateTime } from '../viz/tokens';
import { useConfirm } from '../confirmContext.js';
import { AUTH_RISK } from './authRisk.js';

const INPUT = 'bg-slate-900 border border-line rounded-lg px-3 py-2 text-sm text-fg placeholder:text-fg-6 focus:outline-none focus:border-primary';
const BTN = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs bg-card-2 border border-line text-fg-3 hover:text-fg disabled:opacity-50';
const errText = (e) => e?.response?.data?.error || e?.message || 'Failed';

const LABEL = {
    session_days: 'Session length',
    login_attempts_per_min: 'Failed sign-ins allowed a minute',
    login_lock_min: 'Lock after too many failures',
    password_min_length: 'Shortest password',
    env_password_login: 'Server password signs in as the owner',
};

function AuthSettings({ auth, onSaved }) {
    const [draft, setDraft] = useState({});
    const [msg, setMsg] = useState(null);
    const [busy, setBusy] = useState(null);
    if (!auth) return null;
    const keys = Object.keys(auth.defaults || {});
    const save = async (k, value) => {
        setBusy(k); setMsg(null);
        try {
            const r = await axios.put(`${API_URL}/users/auth-settings`, { [k]: value });
            setDraft((d) => { const n = { ...d }; delete n[k]; return n; });
            setMsg({ k, ok: true, text: value === null ? 'Back to the default.' : 'Saved.' });
            onSaved?.(r.data);
        } catch (e) { setMsg({ k, ok: false, text: errText(e) }); } finally { setBusy(null); }
    };
    return (
        <Card title="Sign-in settings" icon={ShieldCheck} docs="settings#users" storageKey="settings:auth-settings"
            subtitle="Each has a default in code; a saved value is yours. The server refuses a value outside the limits shown.">
            <div className="divide-y divide-line-0">
                {keys.map((k) => {
                    const cur = auth.value[k];
                    const def = auth.defaults[k];
                    const isBool = typeof def === 'boolean';
                    const lim = auth.limits?.[k];
                    const shown = k in draft ? draft[k] : cur;
                    const val = isBool ? !!shown : Number(shown);
                    const risk = AUTH_RISK[k] ? AUTH_RISK[k](val, def) : null;
                    const changed = k in draft && String(draft[k]) !== String(cur);
                    return (
                        <div key={k} className="py-3 flex flex-wrap items-start gap-3" data-setting={k}>
                            <div className="min-w-[14rem] flex-1">
                                <div className="text-sm text-fg flex items-center gap-2">
                                    {LABEL[k] || k}
                                    {auth.isDefault[k] ? <Chip tone="muted" title="Not saved: the code's default">default</Chip> : <Chip tone="info" title={`Saved; the default is ${String(def)}`}>yours</Chip>}
                                </div>
                                <p className="text-2xs text-fg-5 mt-0.5">{auth.text?.[k]}{lim ? ` Between ${lim.min} and ${lim.max} ${lim.unit}; default ${def}.` : ` Default ${def ? 'on' : 'off'}.`}</p>
                                {risk && <p className="text-2xs text-warning mt-1" role="note">{risk}</p>}
                                {msg && msg.k === k && <p role="status" className={`text-2xs mt-1 ${msg.ok ? 'text-success' : 'text-danger'}`}>{msg.text}</p>}
                            </div>
                            <div className="flex items-center gap-2">
                                {isBool ? (
                                    <label className="inline-flex items-center gap-2 text-xs text-fg-3">
                                        <input type="checkbox" checked={val} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.checked }))} aria-label={LABEL[k]} />
                                        {val ? 'On' : 'Off'}
                                    </label>
                                ) : (
                                    <input type="number" aria-label={LABEL[k]} className={`${INPUT} w-24 text-right`} min={lim?.min} max={lim?.max} step="1"
                                        value={shown} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} />
                                )}
                                <button type="button" className={BTN} disabled={!changed || busy === k} onClick={() => save(k, isBool ? !!draft[k] : Number(draft[k]))}>Save</button>
                                {!auth.isDefault[k] && <button type="button" className={BTN} disabled={busy === k} onClick={() => save(k, null)} title={`Back to ${String(def)}`}>Use default</button>}
                            </div>
                        </div>
                    );
                })}
            </div>
        </Card>
    );
}

function UserForm({ initial = null, roles = [], users = [], onDone, onCancel }) {
    const editing = !!initial;
    const [f, setF] = useState(() => ({
        username: initial?.username || '', displayName: initial?.displayName || '', role: initial?.role || 'trader',
        password: '', viewOf: initial?.viewOf || '', telegramChatId: initial?.telegramChatId || '',
    }));
    const [err, setErr] = useState(null);
    const [busy, setBusy] = useState(false);
    const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
    const submit = async (e) => {
        e.preventDefault();
        setBusy(true); setErr(null);
        try {
            if (editing) {
                const body = { displayName: f.displayName, role: f.role, viewOf: f.role === 'viewer' ? (f.viewOf || null) : null, telegramChatId: f.telegramChatId };
                await axios.patch(`${API_URL}/users/${initial.id}`, body);
            } else {
                await axios.post(`${API_URL}/users`, { ...f, viewOf: f.role === 'viewer' ? (f.viewOf || null) : null });
            }
            onDone?.();
        } catch (e2) { setErr(errText(e2)); } finally { setBusy(false); }
    };
    const viewable = users.filter((u) => u.role !== 'viewer' && (!initial || u.id !== initial.id));
    return (
        <form onSubmit={submit} className="space-y-3" aria-label={editing ? 'Edit user' : 'New user'}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs text-fg-4">Username
                    <input className={`${INPUT} mt-1 w-full font-mono`} value={f.username} onChange={set('username')} disabled={editing} autoComplete="off" placeholder="e.g. asha" />
                    {!editing && <span className="block text-2xs text-fg-5 mt-1">3–32 lower-case letters, digits, . _ -. It cannot be changed later.</span>}
                </label>
                <label className="text-xs text-fg-4">Name shown
                    <input className={`${INPUT} mt-1 w-full`} value={f.displayName} onChange={set('displayName')} placeholder="e.g. Asha Rao" />
                </label>
                <label className="text-xs text-fg-4">Role
                    <select className={`${INPUT} mt-1 w-full`} value={f.role} onChange={set('role')} disabled={editing && (initial.owner)}>
                        {roles.map((r) => <option key={r.id} value={r.id}>{r.id}</option>)}
                    </select>
                    <span className="block text-2xs text-fg-5 mt-1">{roles.find((r) => r.id === f.role)?.text}</span>
                    {f.role === 'admin' && <span className="block text-2xs text-warning mt-1">An admin can do everything: other users, broker accounts, settings and LIVE trading.</span>}
                </label>
                {f.role === 'viewer' && (
                    <label className="text-xs text-fg-4">Views whose records
                        <select className={`${INPUT} mt-1 w-full`} value={f.viewOf} onChange={set('viewOf')}>
                            <option value="">Their own (none yet)</option>
                            {viewable.map((u) => <option key={u.id} value={u.id}>{u.displayName || u.username}</option>)}
                        </select>
                    </label>
                )}
                {!editing && (
                    <label className="text-xs text-fg-4">First password
                        <input type="password" className={`${INPUT} mt-1 w-full`} value={f.password} onChange={set('password')} autoComplete="new-password" />
                        <span className="block text-2xs text-fg-5 mt-1">Tell them privately. They must choose their own at their first sign-in.</span>
                    </label>
                )}
                <label className="text-xs text-fg-4">Telegram chat id (optional)
                    <input className={`${INPUT} mt-1 w-full font-mono`} value={f.telegramChatId} onChange={set('telegramChatId')} inputMode="numeric" />
                </label>
            </div>
            {err && <p role="alert" className="text-xs text-danger">{err}</p>}
            <div className="flex gap-2 justify-end">
                <button type="button" className={BTN} onClick={onCancel}>Cancel</button>
                <button type="submit" disabled={busy || (!editing && (!f.username || !f.password))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-primary text-on-primary disabled:opacity-50">
                    {editing ? 'Save' : 'Create user'}
                </button>
            </div>
        </form>
    );
}

function ActionsList({ user, onClose }) {
    const [rows, setRows] = useState(null);
    const [err, setErr] = useState(null);
    useEffect(() => {
        let dead = false;
        axios.get(`${API_URL}/users/${user.id}/actions`, { params: { limit: 100 } })
            .then((r) => { if (!dead) setRows(r.data?.actions || []); }, (e) => { if (!dead) setErr(errText(e)); });
        return () => { dead = true; };
    }, [user.id]);
    return (
        <Modal open onClose={onClose} title={`What ${user.displayName || user.username} changed`} width="max-w-2xl">
            {err ? <p className="text-xs text-danger">{err}</p> : !rows ? <p className="text-xs text-fg-5">Loading…</p> : (
                <DataTable dense rows={rows} empty="Nothing changed by this user in the last 180 days."
                    columns={[
                        { key: 'at', header: 'When', render: (r) => istDateTime(r.at) },
                        { key: 'method', header: 'What', render: (r) => <span className="font-mono text-2xs">{r.method} {r.path}</span> },
                        { key: 'status', header: 'Answer', render: (r) => <span className={r.status >= 400 ? 'text-danger' : 'text-fg-4'}>{r.status}</span> },
                        { key: 'ip', header: 'From', render: (r) => <span className="font-mono text-2xs text-fg-5">{r.ip || '—'}</span> },
                    ]} />
            )}
            <p className="text-2xs text-fg-5 mt-2">Changes only (reads are not kept). Kept 180 days.</p>
        </Modal>
    );
}

/**
 * Settings → Users (admins): who can sign in, what each may do and owns, and the sign-in settings.
 * Every refusal is the server's own words, shown where the action was taken.
 */
export default function UsersPanel() {
    const confirm = useConfirm();
    const [data, setData] = useState(null);
    const [err, setErr] = useState(null);
    const [msg, setMsg] = useState(null);
    const [mode, setMode] = useState(null);   // { kind: 'new' } | { kind: 'edit', user } | { kind: 'actions', user } | { kind: 'password', user } | { kind: 'disable', user }
    const [text, setText] = useState('');

    const [tick, setTick] = useState(0);
    const load = useCallback(() => setTick((x) => x + 1), []);
    useEffect(() => {
        let dead = false;
        axios.get(`${API_URL}/users`).then(
            (r) => { if (!dead) { setData(r.data); setErr(null); } },
            (e) => { if (!dead) setErr(errText(e)); });
        return () => { dead = true; };
    }, [tick]);

    const run = async (fn, okText) => {
        setMsg(null);
        try { await fn(); setMsg({ ok: true, text: okText }); setMode(null); setText(''); load(); }
        catch (e) { setMsg({ ok: false, text: errText(e) }); }
    };

    const users = useMemo(() => data?.users || [], [data]);
    if (err) return <p className="text-sm text-danger">Users could not be read: {err}</p>;
    if (!data) return <p className="text-sm text-fg-5">Loading users…</p>;
    const you = data.you;

    const owns = (u) => {
        const o = u.owns || {};
        const parts = [];
        if (o.deployments) parts.push(`${o.deployments} deployment${o.deployments === 1 ? '' : 's'}${o.running ? ` (${o.running} running${o.live ? `, ${o.live} LIVE` : ''})` : ''}`);
        if (o.strategies) parts.push(`${o.strategies} saved strateg${o.strategies === 1 ? 'y' : 'ies'}`);
        return parts.length ? parts.join(' · ') : 'nothing yet';
    };

    return (
        <div className="space-y-4">
            {!data.signInOn && (
                <StatusBadge level="warning">Sign-in is off on this server (no LOGIN_PASSWORD): anyone who opens it is the owner. Users take effect once sign-in is on.</StatusBadge>
            )}
            <Card title={`Users (${users.length})`} icon={Users} docs="settings#users" collapsible={false}
                right={<button type="button" className={BTN} onClick={() => { setMode({ kind: 'new' }); setMsg(null); }}><Plus className="w-3.5 h-3.5" /> New user</button>}
                subtitle="Each user sees and runs only their own multi-leg strategies and deployments. LIVE trading stays with the owner's broker account until each user can connect their own.">
                {msg && <p role="status" className={`text-xs mb-2 ${msg.ok ? 'text-success' : 'text-danger'}`}>{msg.text}</p>}
                <DataTable dense rows={users} empty="No users yet."
                    columns={[
                        {
                            key: 'username', header: 'User', render: (u) => (
                                <div>
                                    <div className="text-fg text-sm">{u.displayName || u.username} {u.id === you && <span className="text-2xs text-fg-5">(you)</span>}</div>
                                    <div className="text-2xs text-fg-5 font-mono">@{u.username}</div>
                                </div>
                            ),
                        },
                        {
                            key: 'role', header: 'Role', render: (u) => (
                                <span className="inline-flex gap-1 flex-wrap">
                                    <Chip tone={u.role === 'admin' ? 'info' : 'neutral'}>{u.role}</Chip>
                                    {u.owner && <Chip tone="live" title="The platform's owner: the broker account that places orders is theirs; cannot be disabled or deleted">owner</Chip>}
                                    {u.role === 'viewer' && u.viewOf && <Chip tone="muted">views {users.find((x) => x.id === u.viewOf)?.username || '?'}</Chip>}
                                </span>
                            ),
                        },
                        {
                            key: 'state', header: 'State', render: (u) => u.disabled
                                ? <span title={u.disabledAt ? `Disabled ${istDateTime(u.disabledAt)}` : undefined}><StatusBadge level="critical">disabled</StatusBadge><span className="block text-2xs text-fg-5 mt-0.5">{u.disabledReason || 'no reason given'}</span></span>
                                : u.mustChangePassword ? <StatusBadge level="warning" title="They choose their own password at their next sign-in">new password due</StatusBadge>
                                    : <StatusBadge level="good">active</StatusBadge>,
                        },
                        { key: 'owns', header: 'Owns', render: (u) => <span className="text-2xs text-fg-4">{owns(u)}</span> },
                        {
                            key: 'seen', header: 'Last seen', render: (u) => (
                                <span className="text-2xs text-fg-5">
                                    {u.lastLoginAt ? `signed in ${istDateTime(u.lastLoginAt)}` : 'never signed in'}
                                    {u.lastAction ? <span className="block">changed {istDateTime(u.lastAction.at)}</span> : null}
                                </span>
                            ),
                        },
                        {
                            key: 'do', header: '', render: (u) => (
                                <span className="inline-flex flex-wrap gap-1 justify-end">
                                    <button type="button" className={BTN} title="Edit name, role, chat" onClick={() => { setMode({ kind: 'edit', user: u }); setMsg(null); }}><Pencil className="w-3.5 h-3.5" /><span className="sr-only">Edit {u.username}</span></button>
                                    <button type="button" className={BTN} title="Set a new password (they choose their own at the next sign-in)" onClick={() => { setMode({ kind: 'password', user: u }); setText(''); setMsg(null); }}><KeyRound className="w-3.5 h-3.5" /><span className="sr-only">Password of {u.username}</span></button>
                                    <button type="button" className={BTN} title="Sign them out everywhere" onClick={async () => {
                                        if (await confirm({ title: `Sign ${u.username} out everywhere?`, body: 'Every session of theirs ends now. They can sign in again with their password.', confirmLabel: 'Sign out' })) {
                                            run(() => axios.post(`${API_URL}/users/${u.id}/end-sessions`), `${u.username} is signed out everywhere.`);
                                        }
                                    }}><LogOut className="w-3.5 h-3.5" /><span className="sr-only">Sign out {u.username}</span></button>
                                    <button type="button" className={BTN} title="What they changed" onClick={() => setMode({ kind: 'actions', user: u })}><History className="w-3.5 h-3.5" /><span className="sr-only">Changes by {u.username}</span></button>
                                    {u.disabled ? (
                                        <button type="button" className={BTN} title="Let them sign in again" onClick={() => run(() => axios.patch(`${API_URL}/users/${u.id}`, { disabled: false }), `${u.username} can sign in again.`)}><UserCheck className="w-3.5 h-3.5" /> Enable</button>
                                    ) : (
                                        <button type="button" className={BTN} disabled={u.owner || u.id === you} title={u.owner ? 'The owner cannot be disabled' : u.id === you ? 'You cannot disable yourself' : 'Stop them signing in'}
                                            onClick={() => { setMode({ kind: 'disable', user: u }); setText(''); setMsg(null); }}><UserX className="w-3.5 h-3.5" /> Disable</button>
                                    )}
                                    <button type="button" className={BTN} disabled={u.owner || u.id === you} title={u.owner ? 'The owner cannot be deleted' : u.id === you ? 'You cannot delete yourself' : 'Delete (only a user who owns nothing)'}
                                        onClick={async () => {
                                            if (await confirm({ title: `Delete ${u.username}?`, body: 'Only a user who owns nothing can be deleted; anyone else is refused (disable them instead, so their records keep an owner).', confirmLabel: 'Delete', danger: true })) {
                                                run(() => axios.delete(`${API_URL}/users/${u.id}`), `${u.username} deleted.`);
                                            }
                                        }}><Trash2 className="w-3.5 h-3.5" /><span className="sr-only">Delete {u.username}</span></button>
                                </span>
                            ),
                        },
                    ]} />
            </Card>

            <AuthSettings auth={data.auth} onSaved={(a) => setData((d) => ({ ...d, auth: a }))} />

            {mode?.kind === 'new' && (
                <Modal open onClose={() => setMode(null)} title="New user" width="max-w-2xl">
                    <UserForm roles={data.roles} users={users} onCancel={() => setMode(null)} onDone={() => { setMode(null); setMsg({ ok: true, text: 'User created. They choose their own password at their first sign-in.' }); load(); }} />
                </Modal>
            )}
            {mode?.kind === 'edit' && (
                <Modal open onClose={() => setMode(null)} title={`Edit ${mode.user.username}`} width="max-w-2xl">
                    <UserForm initial={mode.user} roles={data.roles} users={users} onCancel={() => setMode(null)} onDone={() => { setMode(null); setMsg({ ok: true, text: 'Saved.' }); load(); }} />
                </Modal>
            )}
            {mode?.kind === 'actions' && <ActionsList user={mode.user} onClose={() => setMode(null)} />}
            {mode?.kind === 'password' && (
                <Modal open onClose={() => setMode(null)} title={`New password for ${mode.user.username}`}
                    footer={<>
                        <button type="button" className={BTN} onClick={() => setMode(null)}>Cancel</button>
                        <button type="button" className={BTN} disabled={!text} onClick={() => run(() => axios.post(`${API_URL}/users/${mode.user.id}/password`, { password: text }), `New password set. ${mode.user.username} chooses their own at the next sign-in.`)}>Set password</button>
                    </>}>
                    <label className="text-xs text-fg-4 block">New password
                        <input type="password" autoComplete="new-password" className={`${INPUT} mt-1 w-full`} value={text} onChange={(e) => setText(e.target.value)} />
                    </label>
                    <p className="text-2xs text-fg-5 mt-2">Their sessions end now. Tell them the password privately; they must choose their own at their next sign-in.</p>
                    {msg && !msg.ok && <p role="alert" className="text-xs text-danger mt-2">{msg.text}</p>}
                </Modal>
            )}
            {mode?.kind === 'disable' && (
                <Modal open onClose={() => setMode(null)} title={`Disable ${mode.user.username}`}
                    footer={<>
                        <button type="button" className={BTN} onClick={() => setMode(null)}>Cancel</button>
                        <button type="button" className={BTN} disabled={!text.trim()} onClick={() => run(() => axios.patch(`${API_URL}/users/${mode.user.id}`, { disabled: true, disabledReason: text.trim() }), `${mode.user.username} is disabled and signed out.`)}>Disable</button>
                    </>}>
                    <label className="text-xs text-fg-4 block">Why (they and other admins see this)
                        <input className={`${INPUT} mt-1 w-full`} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. left the team" />
                    </label>
                    <p className="text-2xs text-warning mt-2" role="note">
                        They are signed out at once and cannot sign in. Their deployments are NOT stopped
                        ({owns(mode.user)}): nothing is stopped automatically. Stop them on Multi-Leg if they should not run.
                    </p>
                    {msg && !msg.ok && <p role="alert" className="text-xs text-danger mt-2">{msg.text}</p>}
                </Modal>
            )}
        </div>
    );
}
