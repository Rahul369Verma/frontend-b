/**
 * The page's copy of the server's route rule (backend src/domain/access/routePolicy.js): it only hides
 * what a user cannot use, so it must decide as the server does:
 *   - the FIRST rule that covers a call decides (an admin-only rule before a broader public one wins);
 *   - a call no rule covers is an admin's (default deny);
 *   - a viewer's rules allow reads only; admins and an unknown policy allow everything.
 */
import { describe, it, expect } from 'vitest';
import { matchesPattern, policyAllows, policyAllowsPage } from './authState.js';

// the shape GET /api/auth/check returns for a trader (every rule, in order, with what this user may do)
const TRADER = {
    all: false, readOnly: false, pages: ['/multi-leg', '/charts', '/market-rules', '/docs', '/settings'],
    rules: [
        { path: '/api/auth/fyers/*', methods: '*', allow: [], level: 'admin' },
        { path: '/api/auth/*', methods: '*', allow: '*', level: 'public' },
        { path: '/api/me/*', methods: '*', allow: '*', level: 'self' },
        { path: '/api/me', methods: '*', allow: '*', level: 'self' },
        { path: '/api/multileg/scorecard', methods: ['GET', 'HEAD'], allow: ['GET', 'HEAD'], level: 'owned' },
        { path: '/api/multileg/deployments/:id/*', methods: '*', allow: '*', level: 'owned' },
        { path: '/api/multileg/strategies', methods: ['GET', 'HEAD', 'POST'], allow: ['GET', 'HEAD', 'POST'], level: 'owned' },
    ],
};
const VIEWER = {
    ...TRADER, readOnly: true,
    rules: TRADER.rules.map((r) => (r.level === 'owned' ? { ...r, allow: ['GET', 'HEAD'] } : r)),
};

describe('route patterns, as on the server', () => {
    it('":x" is one segment; a trailing "/*" covers everything below', () => {
        expect(matchesPattern('/api/multileg/deployments/:id/*', '/api/multileg/deployments/65ab/stop')).toBe(true);
        expect(matchesPattern('/api/multileg/deployments/:id/*', '/api/multileg/other/65ab/stop')).toBe(false);
        expect(matchesPattern('/api/me', '/api/me/password')).toBe(false);
        expect(matchesPattern('/api/me/*', '/api/meta')).toBe(false);
    });
});

describe('what a user may call', () => {
    it('a trader: their owned and self routes; everything else is an admin\'s', () => {
        expect(policyAllows(TRADER, 'GET', '/api/multileg/scorecard')).toBe(true);
        expect(policyAllows(TRADER, 'get', '/multileg/scorecard?x=1')).toBe(true);
        expect(policyAllows(TRADER, 'POST', '/api/multileg/deployments/abc/stop')).toBe(true);
        expect(policyAllows(TRADER, 'POST', '/api/multileg/scorecard')).toBe(false, 'a method the rule does not name');
        expect(policyAllows(TRADER, 'POST', '/api/deployments')).toBe(false, 'default deny');
        expect(policyAllows(TRADER, 'POST', '/api/me/password')).toBe(true);
    });

    it('the first rule decides: the broker\'s sign-in under /api/auth is still an admin\'s', () => {
        expect(policyAllows(TRADER, 'GET', '/api/auth/check')).toBe(true);
        expect(policyAllows(TRADER, 'GET', '/api/auth/fyers/login-url')).toBe(false);
    });

    it('a viewer reads only, and still manages their own account', () => {
        expect(policyAllows(VIEWER, 'GET', '/api/multileg/scorecard')).toBe(true);
        expect(policyAllows(VIEWER, 'POST', '/api/multileg/strategies')).toBe(false);
        expect(policyAllows(VIEWER, 'POST', '/api/me/password')).toBe(true);
    });

    it('an admin, or no policy known yet, hides nothing (the server still decides)', () => {
        expect(policyAllows({ all: true, rules: [], pages: ['*'] }, 'DELETE', '/api/anything')).toBe(true);
        expect(policyAllows(null, 'POST', '/api/deployments')).toBe(true);
    });
});

describe('which pages a user may open', () => {
    it('their pages and what is below them; nothing else', () => {
        expect(policyAllowsPage(TRADER, '/multi-leg')).toBe(true);
        expect(policyAllowsPage(TRADER, '/docs/:pageId')).toBe(true);
        expect(policyAllowsPage(TRADER, '/docs/multi-leg')).toBe(true);
        expect(policyAllowsPage(TRADER, '/')).toBe(false);
        expect(policyAllowsPage(TRADER, '/optimizer')).toBe(false);
        expect(policyAllowsPage(TRADER, '/multi-legacy')).toBe(false, 'a prefix is whole segments');
        expect(policyAllowsPage({ all: true, pages: ['*'] }, '/optimizer')).toBe(true);
    });
});
