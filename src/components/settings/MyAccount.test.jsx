/**
 * Settings → My account (multi-user, 23-Dec-2026): every user's own password, Telegram chat and
 * sessions. The password form sends the current and the new password, refuses two different new
 * ones before asking the server, and shows the server's refusal in its own words.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

let meReply;
const post = vi.fn();
const put = vi.fn();
vi.mock('axios', () => {
    const api = {
        get: vi.fn(() => Promise.resolve({ data: meReply })),
        post: (...a) => post(...a), put: (...a) => put(...a),
        defaults: { headers: { common: {} }, withCredentials: true },
        interceptors: { request: { use: vi.fn(), eject: vi.fn() }, response: { use: vi.fn(), eject: vi.fn() } },
    };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});
import MyAccount from './MyAccount.jsx';

beforeEach(() => {
    post.mockReset(); put.mockReset();
    meReply = {
        user: { id: 'u2', username: 'asha', displayName: 'Asha', role: 'trader', telegramChatId: null, lastLoginAt: '2026-12-23T03:00:00Z' },
        policy: { all: false, rules: [], pages: ['/multi-leg', '/settings'] }, scope: { all: false }, signInOn: true, passwordMinLength: 12,
    };
});

const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Settings → My account', () => {
    it('says who you are and what your role may do', async () => {
        render(<MyAccount />);
        expect(await screen.findByText('Asha')).toBeInTheDocument();
        expect(screen.getByText('@asha')).toBeInTheDocument();
        expect(screen.getByText(/Trader: your own multi-leg strategies/)).toBeInTheDocument();
    });

    it('changes the password with the current one; the length rule is the server\'s setting', async () => {
        post.mockResolvedValue({ data: { ok: true, note: 'Password changed. Your other sessions have ended; this one stays signed in.', user: meReply.user } });
        render(<MyAccount />);
        await screen.findByText('Asha');
        expect(screen.getByText(/At least 12 characters/)).toBeInTheDocument();
        fill('Current password', 'old-password-1');
        fill('New password', 'a-much-better-one');
        fill('New password again', 'a-much-better-two');
        expect(screen.getByText('The two new passwords differ.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Change password/ })).toBeDisabled();
        fill('New password again', 'a-much-better-one');
        fireEvent.click(screen.getByRole('button', { name: /Change password/ }));
        await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/me\/password$/), { currentPassword: 'old-password-1', password: 'a-much-better-one' }));
        expect(await screen.findByText('Password changed. Your other sessions have ended; this one stays signed in.')).toBeInTheDocument();
    });

    it('shows the server\'s refusal in its words', async () => {
        post.mockRejectedValue({ response: { data: { error: 'The current password is not right.' } } });
        render(<MyAccount />);
        await screen.findByText('Asha');
        fill('Current password', 'wrong');
        fill('New password', 'a-much-better-one');
        fill('New password again', 'a-much-better-one');
        fireEvent.click(screen.getByRole('button', { name: /Change password/ }));
        expect(await screen.findByText('The current password is not right.')).toBeInTheDocument();
    });

    it('saves a Telegram chat id; the test needs one saved first', async () => {
        put.mockResolvedValue({ data: { ok: true } });
        render(<MyAccount />);
        await screen.findByText('Asha');
        expect(screen.getByRole('button', { name: /Send a test/ })).toBeDisabled();
        fill('Your chat id', '123456789');
        fireEvent.click(screen.getByRole('button', { name: /Save/ }));
        await waitFor(() => expect(put).toHaveBeenCalledWith(expect.stringMatching(/\/me\/telegram$/), { chatId: '123456789' }));
    });

    it('a session with no account behind it (sign-in off) cannot change a password, and says why', async () => {
        meReply = { ...meReply, user: { id: null, username: 'owner', role: 'admin', synthetic: true }, signInOn: false };
        render(<MyAccount />);
        expect(await screen.findByText(/no user account behind this session/)).toBeInTheDocument();
        expect(screen.getByText(/Sign-in is off on this server/)).toBeInTheDocument();
    });
});
