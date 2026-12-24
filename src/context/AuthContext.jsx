import React, { useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import axios from 'axios';
import { API_URL } from '../config/api.js';
import { getScope } from '../utils/scope.js';
import { AuthContext, policyAllows, policyAllowsPage } from './authState.js';

/**
 * AuthContext — who is signed in, and what they may use.
 *
 * Status values:
 *   'checking'        initial — calling /api/auth/check
 *   'authenticated'   cookie valid; show app
 *   'unauthenticated' show login screen
 *   'disabled'        backend has no LOGIN_PASSWORD set; sign-in is off (everything is the owner's)
 *
 * The session token is in an HttpOnly cookie set by the backend, so React never touches it.
 *
 * MULTI-USER (backend docs/MULTI_USER_ARCHITECTURE.md): the server answers with the user and their
 * POLICY: the routes and pages they may use. `can(method, path)` and `canPage(path)` read it to hide
 * what a user cannot use; the SERVER still refuses it (a hidden button is a courtesy, not the rule).
 * With no policy known (tests, an old server) nothing is hidden.
 */
export function AuthProvider({ children }) {
    const [status, setStatus] = useState('checking');
    const [expiresAt, setExpiresAt] = useState(null);
    const [error, setError] = useState(null);
    const [user, setUser] = useState(null);
    const [policy, setPolicy] = useState(null);
    const [sessionDays, setSessionDays] = useState(null);

    const signedOut = useCallback((why = null) => {
        setStatus('unauthenticated');
        setUser(null);
        setPolicy(null);
        if (why) setError(why);
    }, []);

    const checkSession = useCallback(async () => {
        try {
            const res = await axios.get(`${API_URL}/auth/check`, { withCredentials: true });
            const d = res.data || {};
            if (d.mode === 'disabled') {
                setStatus('disabled');
                setUser(d.user || null);
                setPolicy(d.policy || null);
            } else if (d.authenticated) {
                setStatus('authenticated');
                setExpiresAt(d.expiresAt || null);
                setUser(d.user || null);
                setPolicy(d.policy || null);
            } else {
                signedOut();
            }
        } catch (err) {
            // 401 → not signed in (the answer says how long a session lasts). Anything else → sign in.
            const d = err?.response?.data || {};
            if (d.sessionDays) setSessionDays(d.sessionDays);
            signedOut(d.code === 'SESSION_ENDED' ? 'Your session was ended (a password change, "end sessions", or the account was disabled). Sign in again.' : null);
        }
    }, [signedOut]);

    useEffect(() => { checkSession(); }, [checkSession]);

    // ── every API call: the cookie, and an admin's Mine/Everyone (utils/scope.js) ────────
    useEffect(() => {
        axios.defaults.withCredentials = true;
        const id = axios.interceptors.request.use((config) => {
            if (getScope() === 'all') {
                config.headers = config.headers || {};
                if (typeof config.headers.set === 'function') config.headers.set('X-Scope', 'all');
                else config.headers['X-Scope'] = 'all';
            }
            return config;
        });
        return () => axios.interceptors.request.eject(id);
    }, []);

    // ── 401 → sign in again; a disabled account → signed out with its reason ────────
    const signedOutRef = useRef(signedOut);
    useEffect(() => { signedOutRef.current = signedOut; }, [signedOut]);
    useEffect(() => {
        const id = axios.interceptors.response.use(
            (resp) => resp,
            (err) => {
                const url = err?.config?.url || '';
                const st = err?.response?.status;
                const code = err?.response?.data?.code;
                // Don't recurse if the failed call IS the auth check
                if (st === 401 && !url.includes('/auth/')) signedOutRef.current(code === 'SESSION_ENDED' ? 'Your session was ended. Sign in again.' : null);
                if (st === 403 && code === 'USER_DISABLED') signedOutRef.current(err.response.data.error || 'This account is disabled.');
                return Promise.reject(err);
            }
        );
        return () => axios.interceptors.response.eject(id);
    }, []);

    const login = useCallback(async (password, username = '') => {
        setError(null);
        try {
            const body = { password };
            const name = String(username || '').trim().toLowerCase();
            if (name) body.username = name;
            const res = await axios.post(`${API_URL}/auth/login`, body, { withCredentials: true });
            setStatus('authenticated');
            setExpiresAt(res.data?.expiresAt || null);
            setUser(res.data?.user || null);
            setPolicy(res.data?.policy || null);
            return { ok: true };
        } catch (err) {
            const data = err?.response?.data || {};
            const code = data.code || 'UNKNOWN';
            const msg = data.error || err.message || 'Login failed';
            if (code === 'RATE_LIMITED') {
                setError(`Too many failed attempts. Try again in ${data.retryAfterSec || 60}s.`);
            } else if (code === 'NOT_CONFIGURED') {
                setError('Server has no password configured. Set LOGIN_PASSWORD in env and restart.');
            } else {
                setError(msg);
            }
            return { ok: false, code, message: msg };
        }
    }, []);

    const logout = useCallback(async () => {
        try { await axios.post(`${API_URL}/auth/logout`, {}, { withCredentials: true }); }
        // Deliberate: the local sign-out below happens whether or not the server
        // acknowledges, so a failure here must not block it — but it should be visible.
        catch (err) { console.warn('Server logout failed; clearing local session anyway:', err); }
        signedOut();
        setExpiresAt(null);
    }, [signedOut]);

    const value = useMemo(() => {
        const isAdmin = !policy || !!policy.all;
        return {
            status, expiresAt, error, login, logout, refresh: checkSession,
            user, policy, sessionDays,
            isAdmin,
            readOnly: !!(policy && policy.readOnly),
            can: (method, path) => policyAllows(policy, method, path),
            canPage: (path) => policyAllowsPage(policy, path),
            /** after /api/me/password: the server's answer replaces the user (mustChangePassword cleared) */
            setUser,
        };
    }, [status, expiresAt, error, login, logout, checkSession, user, policy, sessionDays]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
    return ctx;
}

