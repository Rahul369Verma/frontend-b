/**
 * Settings → Users (multi-user, 23-Dec-2026):
 *   - every user is listed with their role, state (a disabled one with its reason) and what they own;
 *   - each sign-in setting shows its value, whether it is the default or yours, and saves through the
 *     server (null = back to the default); a risky value shows its risk at the control;
 *   - a refusal is the server's own words, shown where the action was taken;
 *   - disabling needs a reason and says the user's deployments are NOT stopped.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

let listReply;
const put = vi.fn();
const post = vi.fn();
const patch = vi.fn();
const del = vi.fn();
vi.mock('axios', () => {
    const api = {
        get: vi.fn(() => Promise.resolve({ data: listReply })),
        post: (...a) => post(...a), put: (...a) => put(...a), patch: (...a) => patch(...a), delete: (...a) => del(...a),
        defaults: { headers: { common: {} }, withCredentials: true },
        interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } },
    };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});
import UsersPanel from './UsersPanel.jsx';
import { AUTH_RISK } from './authRisk.js';

const AUTH = {
    value: { session_days: 7, login_attempts_per_min: 5, login_lock_min: 5, password_min_length: 10, env_password_login: true },
    isDefault: { session_days: false, login_attempts_per_min: true, login_lock_min: true, password_min_length: true, env_password_login: true },
    defaults: { session_days: 4, login_attempts_per_min: 5, login_lock_min: 5, password_min_length: 10, env_password_login: true },
    limits: { session_days: { min: 1, max: 30, unit: 'days' }, login_attempts_per_min: { min: 3, max: 20, unit: 'attempts' }, login_lock_min: { min: 1, max: 60, unit: 'minutes' }, password_min_length: { min: 8, max: 64, unit: 'characters' } },
    text: { session_days: 'How long a sign-in lasts.', login_attempts_per_min: 'Failed tries.', login_lock_min: 'Lock.', password_min_length: 'Length.', env_password_login: 'Server password.' },
};
const OWNER = { id: 'u1', username: 'owner', displayName: 'Owner', role: 'admin', owner: true, owns: { deployments: 12, running: 5, live: 2, strategies: 30 }, lastLoginAt: '2026-12-23T03:00:00Z' };
const ASHA = { id: 'u2', username: 'asha', displayName: 'Asha', role: 'trader', owns: { deployments: 2, running: 1, live: 0, strategies: 3 }, mustChangePassword: true };
const RAVI = { id: 'u3', username: 'ravi', displayName: 'Ravi', role: 'viewer', viewOf: 'u2', disabled: true, disabledReason: 'left the team', owns: { deployments: 0, running: 0, live: 0, strategies: 0 } };

beforeEach(() => {
    put.mockReset(); post.mockReset(); patch.mockReset(); del.mockReset();
    listReply = {
        users: [OWNER, ASHA, RAVI], auth: AUTH, signInOn: true, you: 'u1',
        roles: [{ id: 'admin', text: 'Everything.' }, { id: 'trader', text: 'Their own.' }, { id: 'viewer', text: 'Reads.' }],
    };
});

const row = (name) => screen.getByText(`@${name}`).closest('tr');

describe('Settings → Users', () => {
    it('lists every user with role, state and what they own', async () => {
        render(<UsersPanel />);
        await screen.findByText('@asha');
        expect(within(row('owner')).getByText('owner', { selector: 'span' })).toBeInTheDocument();
        expect(within(row('owner')).getByText(/12 deployments \(5 running, 2 LIVE\)/)).toBeInTheDocument();
        expect(within(row('asha')).getByText('new password due')).toBeInTheDocument();
        expect(within(row('ravi')).getByText('disabled')).toBeInTheDocument();
        expect(within(row('ravi')).getByText('left the team')).toBeInTheDocument();
        expect(within(row('ravi')).getByText('views asha')).toBeInTheDocument();
        // the owner cannot be disabled or deleted, and says why
        expect(within(row('owner')).getByRole('button', { name: /Disable/ })).toBeDisabled();
    });

    it('shows each sign-in setting with its value and default/yours, and saves a change', async () => {
        put.mockResolvedValue({ data: { ...AUTH, value: { ...AUTH.value, login_lock_min: 10 }, isDefault: { ...AUTH.isDefault, login_lock_min: false } } });
        render(<UsersPanel />);
        await screen.findByText('Session length');
        const session = document.querySelector('[data-setting="session_days"]');
        expect(within(session).getByText('yours')).toBeInTheDocument();
        expect(within(session).getByLabelText('Session length')).toHaveValue(7);
        expect(within(session).getByText(/Between 1 and 30 days; default 4/)).toBeInTheDocument();
        // a value above the default shows its risk
        expect(within(session).getByText(/a lost or shared computer stays signed in longer/)).toBeInTheDocument();
        const lock = document.querySelector('[data-setting="login_lock_min"]');
        expect(within(lock).getByText('default')).toBeInTheDocument();
        fireEvent.change(within(lock).getByLabelText('Lock after too many failures'), { target: { value: '10' } });
        fireEvent.click(within(lock).getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(put).toHaveBeenCalledWith(expect.stringMatching(/\/users\/auth-settings$/), { login_lock_min: 10 }));
        expect(await within(lock).findByText('Saved.')).toBeInTheDocument();
    });

    it('"Use default" sends null; a refusal shows the server\'s words at the control', async () => {
        put.mockResolvedValueOnce({ data: { ...AUTH, value: { ...AUTH.value, session_days: 4 }, isDefault: { ...AUTH.isDefault, session_days: true } } });
        render(<UsersPanel />);
        await screen.findByText('Session length');
        fireEvent.click(within(document.querySelector('[data-setting="session_days"]')).getByRole('button', { name: 'Use default' }));
        await waitFor(() => expect(put).toHaveBeenCalledWith(expect.any(String), { session_days: null }));

        put.mockRejectedValueOnce({ response: { data: { error: 'Not turned off: the owner has no password of their own yet, so nobody could sign in as the owner.' } } });
        const env = document.querySelector('[data-setting="env_password_login"]');
        fireEvent.click(within(env).getByLabelText('Server password signs in as the owner'));
        expect(within(env).getByText(/only someone with database access can reset it/)).toBeInTheDocument();
        fireEvent.click(within(env).getByRole('button', { name: 'Save' }));
        expect(await within(env).findByText(/the owner has no password of their own yet/)).toBeInTheDocument();
    });

    it('disabling needs a reason and says their deployments keep running', async () => {
        patch.mockResolvedValue({ data: { ok: true } });
        render(<UsersPanel />);
        await screen.findByText('@asha');
        fireEvent.click(within(row('asha')).getByRole('button', { name: /Disable/ }));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText(/Their deployments are NOT stopped/)).toBeInTheDocument();
        expect(within(dialog).getByText(/2 deployments \(1 running\)/)).toBeInTheDocument();
        const go = within(dialog).getByRole('button', { name: 'Disable' });
        expect(go).toBeDisabled();
        fireEvent.change(within(dialog).getByPlaceholderText('e.g. left the team'), { target: { value: 'on leave' } });
        fireEvent.click(go);
        await waitFor(() => expect(patch).toHaveBeenCalledWith(expect.stringMatching(/\/users\/u2$/), { disabled: true, disabledReason: 'on leave' }));
    });

    it('a new user posts what the form says; a refused delete shows why', async () => {
        post.mockResolvedValue({ data: { ok: true } });
        del.mockRejectedValue({ response: { data: { error: 'asha owns 2 deployments and 3 saved strategies. Disable the account instead.' } } });
        render(<UsersPanel />);
        await screen.findByText('@asha');
        fireEvent.click(screen.getByRole('button', { name: /New user/ }));
        const dialog = await screen.findByRole('dialog');
        fireEvent.change(within(dialog).getByPlaceholderText('e.g. asha'), { target: { value: 'meera' } });
        fireEvent.change(within(dialog).getByLabelText(/First password/), { target: { value: 'a-long-first-one' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Create user' }));
        await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/users$/), expect.objectContaining({ username: 'meera', role: 'trader', password: 'a-long-first-one', viewOf: null })));

        // no confirm provider here: the hook falls back to window.confirm
        const prev = window.confirm;
        window.confirm = () => true;
        try {
            await screen.findByText('@asha');
            fireEvent.click(within(row('asha')).getByRole('button', { name: /Delete asha/ }));
            expect(await screen.findByText(/Disable the account instead/)).toBeInTheDocument();
            expect(del).toHaveBeenCalledWith(expect.stringMatching(/\/users\/u2$/));
        } finally { window.confirm = prev; }
    });
});

describe('sign-in setting risks', () => {
    it('only a riskier value than the default carries a warning', () => {
        expect(AUTH_RISK.session_days(4, 4)).toBeNull();
        expect(AUTH_RISK.session_days(30, 4)).toMatch(/longer/);
        expect(AUTH_RISK.password_min_length(8, 10)).toMatch(/weaker/);
        expect(AUTH_RISK.password_min_length(12, 10)).toBeNull();
        expect(AUTH_RISK.env_password_login(true)).toBeNull();
        expect(AUTH_RISK.env_password_login(false)).toMatch(/database access/);
    });
});
