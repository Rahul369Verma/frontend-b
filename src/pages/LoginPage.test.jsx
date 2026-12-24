/**
 * The sign-in page (multi-user, 23-Dec-2026):
 *   - it sends the username (lower case) with the password, and remembers the username here;
 *   - an empty username sends the password alone: the owner's one-field sign-in still works;
 *   - the session length shown is the server's setting, not a constant.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const post = vi.fn();
vi.mock('axios', () => {
    const api = {
        // not signed in: the check answers 401 with how long a session lasts
        get: vi.fn(() => Promise.reject({ response: { status: 401, data: { authenticated: false, sessionDays: 7 } } })),
        post: (...a) => post(...a),
        defaults: { headers: { common: {} }, withCredentials: true },
        interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } },
    };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});
import { AuthProvider } from '../context/AuthContext';
import LoginPage from './LoginPage.jsx';

beforeEach(() => {
    post.mockReset();
    post.mockResolvedValue({ data: { expiresAt: '2026-12-30T00:00:00Z', user: { id: 'u2', username: 'asha', role: 'trader' }, policy: { all: false, rules: [], pages: [] } } });
    window.localStorage.clear();
});

const page = () => render(<AuthProvider><LoginPage /></AuthProvider>);

describe('sign-in', () => {
    it('sends the username and the password, and remembers the username', async () => {
        page();
        expect(await screen.findByText('7 days')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('Username'), { target: { value: '  Asha ' } });
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a-long-password' } });
        fireEvent.click(screen.getByRole('button', { name: /Sign in/ }));
        await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/login$/), { password: 'a-long-password', username: 'asha' }, expect.anything()));
        await waitFor(() => expect(window.localStorage.getItem('login:username')).toBe('asha'));
    });

    it('an empty username is the owner\'s one-field sign-in: the password alone', async () => {
        page();
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'server-password' } });
        fireEvent.click(screen.getByRole('button', { name: /Sign in/ }));
        await waitFor(() => expect(post).toHaveBeenCalledWith(expect.any(String), { password: 'server-password' }, expect.anything()));
    });

    it('a remembered username is filled in', async () => {
        window.localStorage.setItem('login:username', 'ravi');
        page();
        expect(screen.getByLabelText('Username')).toHaveValue('ravi');
    });

    it('a refusal is shown in the server\'s words', async () => {
        post.mockRejectedValue({ response: { status: 401, data: { error: 'Invalid username or password', code: 'BAD_PASSWORD' } } });
        page();
        fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'asha' } });
        fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'nope' } });
        fireEvent.click(screen.getByRole('button', { name: /Sign in/ }));
        expect(await screen.findByText('Invalid username or password')).toBeInTheDocument();
    });
});
