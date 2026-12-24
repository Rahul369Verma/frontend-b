import { createContext, useContext } from 'react';

/**
 * The sign-in context and the policy rules, in a NON-component file (Fast Refresh keeps state only
 * for modules that export components alone; see confirmContext.js). The provider is AuthContext.jsx.
 */
export const AuthContext = createContext(null);

/** useAuth for components that may render without the provider (tests, isolated panels): null then. */
export function useAuthMaybe() {
    return useContext(AuthContext);
}

const segs = (p) => String(p || '').split('?')[0].split('/').filter(Boolean);

/** The backend's pattern rule, exactly (src/domain/access/routePolicy.js matches): ':x' one segment, a trailing '/*' a prefix. */
export function matchesPattern(pattern, path) {
    const pp = segs(pattern);
    const ps = segs(path);
    const prefix = pp[pp.length - 1] === '*';
    const body = prefix ? pp.slice(0, -1) : pp;
    if (prefix ? ps.length < body.length : ps.length !== body.length) return false;
    for (let i = 0; i < body.length; i++) {
        if (body[i].startsWith(':')) { if (!ps[i]) return false; continue; }
        if (body[i] !== ps[i]) return false;
    }
    return true;
}

/**
 * May a user with `policy` call `method path`? (path with or without the /api prefix)
 * The first rule that covers the call decides, as on the server; a call no rule covers is an admin's.
 */
export function policyAllows(policy, method, path) {
    if (!policy || policy.all) return true;
    const p = String(path || '').split('?')[0];
    const full = p.startsWith('/api/') ? p : `/api${p.startsWith('/') ? '' : '/'}${p}`;
    const m = String(method || 'GET').toUpperCase();
    if (m === 'OPTIONS') return true;
    const rule = (policy.rules || []).find((r) => (r.methods === '*' || (Array.isArray(r.methods) && r.methods.includes(m))) && matchesPattern(r.path, full));
    if (!rule) return false;
    return rule.allow === '*' || (Array.isArray(rule.allow) && rule.allow.includes(m));
}

/** May a user with `policy` open page `path`? */
export function policyAllowsPage(policy, path) {
    if (!policy || policy.all) return true;
    const pages = policy.pages || [];
    if (pages.includes('*')) return true;
    const p = String(path || '/');
    return pages.some((pg) => p === pg || p.startsWith(`${pg}/`));
}

