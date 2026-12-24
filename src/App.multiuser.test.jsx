/**
 * The app shell for a signed-in TRADER (multi-user, 23-Dec-2026):
 *   - the rail lists only the pages their policy opens (no Optimizer, no Dashboard, no Go Live);
 *   - the platform's notification bell is not theirs, and there is no Mine/Everyone switch;
 *   - the home page sends them to their first page (Multi-Leg); a page they may not open says so;
 *   - a new account chooses its own password before anything else opens.
 * And for an ADMIN: everything, with the Mine/Everyone switch.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';

let checkReply;
vi.mock('axios', () => {
    const api = {
        get: vi.fn((url) => (String(url).endsWith('/auth/check') ? Promise.resolve({ data: checkReply }) : Promise.resolve({ data: [] }))),
        post: vi.fn(() => Promise.resolve({ data: {} })), put: vi.fn(() => Promise.resolve({ data: {} })),
        delete: vi.fn(() => Promise.resolve({ data: {} })), patch: vi.fn(() => Promise.resolve({ data: {} })),
        defaults: { headers: { common: {} }, withCredentials: true },
        interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } },
    };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});
vi.mock('socket.io-client', () => ({
    io: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false }),
    default: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn(), connected: false }),
}));
// the pages themselves have their own tests: here only which one opens matters
vi.mock('./pages/MultiLeg', () => ({ default: () => <div>multi-leg page</div> }));
vi.mock('./pages/Docs', () => ({ default: () => <div>docs page</div> }));
vi.mock('./pages/Dashboard', () => ({ default: () => <div>dashboard page</div> }));

import App from './App.jsx';

const TRADER_POLICY = {
    all: false, readOnly: false, pages: ['/multi-leg', '/charts', '/market-rules', '/docs', '/settings'],
    rules: [{ path: '/api/me', methods: '*', allow: '*', level: 'self' }],
};
const trader = (extra = {}) => ({ authenticated: true, expiresAt: '2026-12-27T00:00:00Z', user: { id: 'u2', username: 'asha', displayName: 'Asha', role: 'trader', ...extra }, policy: TRADER_POLICY });

let fetchBefore;
beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem('sidebar:collapsed', '0');
    fetchBefore = globalThis.fetch;
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ status: 'healthy' }) }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { globalThis.fetch = fetchBefore; vi.restoreAllMocks(); });

const at = (path) => window.history.pushState({}, '', path);
// every page is a lazy() import (nav.js): under a full parallel run the first one can take over a second
const LAZY = { timeout: 5000 };

describe('the shell for a trader', () => {
    it('lists only their pages, without the bell or the Mine/Everyone switch', async () => {
        checkReply = trader();
        at('/docs');
        render(<App />);
        expect(await screen.findByText('docs page', {}, LAZY)).toBeInTheDocument();
        const nav = screen.getByRole('navigation');
        for (const name of ['Multi-Leg', 'Charts', 'Market Rules', 'Docs', 'Settings']) expect(within(nav).getByRole('link', { name })).toBeInTheDocument();
        for (const name of ['Dashboard', 'Optimizer', 'Go Live', 'Backtest', 'Data Manager']) expect(within(nav).queryByRole('link', { name })).not.toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /notification/i })).not.toBeInTheDocument();
        const chip = screen.getByTestId('user-chip');
        expect(within(chip).getByText('Asha')).toBeInTheDocument();
        expect(within(chip).getByText('trader')).toBeInTheDocument();
        expect(within(chip).queryByRole('group')).not.toBeInTheDocument();
    });

    it('the home page sends them to Multi-Leg; a page not theirs says so', async () => {
        checkReply = trader();
        at('/');
        const { unmount } = render(<App />);
        expect(await screen.findByText('multi-leg page', {}, LAZY)).toBeInTheDocument();
        await waitFor(() => expect(window.location.pathname).toBe('/multi-leg'));
        unmount();
        at('/optimizer');
        render(<App />);
        expect(await screen.findByText('This page is not open to your account', {}, LAZY)).toBeInTheDocument();
    });

    it('a new account chooses its password before anything else opens', async () => {
        checkReply = trader({ mustChangePassword: true });
        at('/multi-leg');
        render(<App />);
        expect(await screen.findByText('Choose your password', {}, LAZY)).toBeInTheDocument();
        expect(screen.queryByText('multi-leg page')).not.toBeInTheDocument();
        expect(screen.getByLabelText('Current password')).toBeInTheDocument();
    });
});

describe('the shell for an admin', () => {
    it('every page, and the Mine/Everyone switch', async () => {
        checkReply = { authenticated: true, user: { id: 'u1', username: 'owner', displayName: 'Owner', role: 'admin', owner: true }, policy: { all: true, rules: [], pages: ['*'] } };
        at('/');
        render(<App />);
        expect(await screen.findByText('dashboard page', {}, LAZY)).toBeInTheDocument();
        const nav = screen.getByRole('navigation');
        for (const name of ['Dashboard', 'Optimizer', 'Go Live', 'Multi-Leg']) expect(within(nav).getByRole('link', { name })).toBeInTheDocument();
        const group = within(screen.getByTestId('user-chip')).getByRole('group', { name: 'Whose records the pages show' });
        expect(within(group).getByRole('button', { name: 'Mine' })).toHaveAttribute('aria-pressed', 'true');
        expect(within(group).getByRole('button', { name: 'Everyone' })).toHaveAttribute('aria-pressed', 'false');
    });
});
