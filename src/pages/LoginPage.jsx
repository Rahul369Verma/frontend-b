import React, { useState, useRef, useEffect } from 'react';
import { Lock, Shield, Eye, EyeOff, AlertTriangle, Loader2, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAME_KEY = 'login:username';

/**
 * LoginPage — username + password (multi-user, 23-Dec-2026). No sign-up: an admin makes accounts on
 * Settings → Users. The username is remembered in this browser. Left empty, the password is checked
 * as the platform owner's (the server's own password, while the setting "server password signs in as
 * the owner" is on): the one-field sign-in everyone used before users existed keeps working.
 */
export default function LoginPage() {
    const { login, error, sessionDays } = useAuth();
    const [username, setUsername] = useState(() => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } });
    const [password, setPassword] = useState('');
    const [show, setShow] = useState(false);
    const [busy, setBusy] = useState(false);
    const inputRef = useRef(null);

    const nameRef = useRef(null);
    // focus the first empty field: the name on a new browser, the password where the name is remembered
    useEffect(() => { (username ? inputRef : nameRef).current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const onSubmit = async (e) => {
        e.preventDefault();
        if (!password || busy) return;
        setBusy(true);
        try {
            const r = await login(password, username);
            if (r && r.ok) { try { if (username.trim()) localStorage.setItem(NAME_KEY, username.trim().toLowerCase()); else localStorage.removeItem(NAME_KEY); } catch { /* private mode */ } }
            // On success, AuthGate will swap to the app automatically.
        } finally {
            setBusy(false);
            setPassword('');  // Always clear after attempt
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-background p-6">
            {/* Background flair */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="absolute -top-40 -left-40 w-96 h-96 bg-violet-600/10 rounded-full blur-3xl" />
                <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-cyan-600/10 rounded-full blur-3xl" />
            </div>

            <div className="relative w-full max-w-md">
                <div className="bg-surface border border-line rounded-2xl shadow-2xl overflow-hidden">
                    {/* Header */}
                    <div className="p-8 pb-6 border-b border-line/50">
                        <div className="flex items-center gap-3 mb-2">
                            <div className="w-10 h-10 rounded-xl bg-violet-500/10 border border-violet-500/30 flex items-center justify-center">
                                <Shield className="w-5 h-5 text-violet-400" />
                            </div>
                            <div>
                                <h1 className="text-xl font-bold text-fg">AlgoBot Dashboard</h1>
                                <p className="text-xs text-fg-5">Sign in to your account</p>
                            </div>
                        </div>
                    </div>

                    {/* Form */}
                    <form onSubmit={onSubmit} className="p-8 space-y-5">
                        <div>
                            <label htmlFor="login-username" className="block text-xs font-semibold uppercase tracking-wider text-fg-4 mb-2">
                                Username
                            </label>
                            <div className="relative">
                                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-5" />
                                <input
                                    id="login-username"
                                    ref={nameRef}
                                    type="text"
                                    value={username}
                                    onChange={e => setUsername(e.target.value)}
                                    placeholder="Your username"
                                    autoComplete="username"
                                    autoCapitalize="none"
                                    spellCheck={false}
                                    disabled={busy}
                                    className="w-full bg-slate-900 border border-line rounded-lg pl-10 pr-3 py-3 text-fg placeholder:text-fg-6 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 transition"
                                />
                            </div>
                            <p className="text-2xs text-fg-5 mt-1">Empty = the owner, with the server's password (the old one-field sign-in).</p>
                        </div>
                        <div>
                            <label htmlFor="login-password" className="block text-xs font-semibold uppercase tracking-wider text-fg-4 mb-2">
                                Password
                            </label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-5" />
                                <input
                                    id="login-password"
                                    ref={inputRef}
                                    type={show ? 'text' : 'password'}
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    placeholder="Your password"
                                    autoComplete="current-password"
                                    disabled={busy}
                                    className="w-full bg-slate-900 border border-line rounded-lg pl-10 pr-12 py-3 text-fg placeholder:text-fg-6 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 transition"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShow(s => !s)}
                                    aria-label={show ? 'Hide password' : 'Show password'}
                                    // tabIndex -1 is deliberate: tabbing should go
                                    // password field -> submit, not via this toggle.
                                    // It stays reachable by screen readers and mouse.
                                    tabIndex={-1}
                                    // grid+size gives a 24px hit area around a 16px
                                    // glyph: WCAG 2.2 AA 2.5.8 wants ≥24×24, and the
                                    // bare icon measured 16×16.
                                    className="absolute right-2 top-1/2 -translate-y-1/2 grid place-items-center w-6 h-6 rounded text-fg-5 hover:text-fg-3"
                                >
                                    {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>

                        {/* Error */}
                        {error && (
                            <div className="flex items-start gap-2 bg-red-900/20 border border-red-700/50 rounded-lg p-3 text-sm text-danger">
                                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                                <span>{error}</span>
                            </div>
                        )}

                        {/* Submit */}
                        <button
                            type="submit"
                            disabled={busy || !password}
                            className={`w-full py-3 rounded-lg font-bold text-sm transition-all flex items-center justify-center gap-2 ${
                                busy || !password
                                    ? 'bg-slate-800 text-fg-5 cursor-not-allowed'
                                    : 'bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-600/20'
                            }`}
                        >
                            {busy ? (
                                <><Loader2 className="w-4 h-4 animate-spin" /> Verifying…</>
                            ) : (
                                <>🔓 Sign in</>
                            )}
                        </button>

                        {/* Info */}
                        <p className="text-2xs text-fg-5 text-center leading-relaxed">
                            {sessionDays
                                ? <>A session lasts <span className="text-fg-4 font-mono">{sessionDays} {sessionDays === 1 ? 'day' : 'days'}</span> (an admin sets this on Settings → Users). </>
                                : null}
                            Your password is checked on the server; a signed HttpOnly cookie
                            keeps you signed in. No account? Ask an admin to make one.
                        </p>
                    </form>
                </div>

                {/* Footer hint */}
                <p className="text-center text-3xs text-fg-5 mt-4">
                    🔒 Rate-limited · HMAC-signed · HttpOnly · SameSite
                </p>
            </div>
        </div>
    );
}
