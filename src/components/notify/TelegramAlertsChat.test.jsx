/**
 * Settings → Telegram: the alerts chat (2-Nov-2026; every alert since 5-Nov). Not set, set, refusing — each said;
 * the chats that added the bot are listed with their ids; the test says where the message went.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

let SETTINGS = {};
let TEST_ANSWER = {};
vi.mock('axios', () => {
    const get = vi.fn(() => Promise.resolve({ data: SETTINGS }));
    const post = vi.fn((url, body) => Promise.resolve({ data: /test-telegram$/.test(url) && body && body.chat === 'alerts' ? TEST_ANSWER : { ok: true } }));
    const api = { get, post, defaults: { headers: { common: {} } }, interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } } };
    api.create = vi.fn(() => api);
    return { default: api, ...api };
});
import axios from 'axios';
import { toast } from '../toastStore.js';
import TelegramSettingsPanel from './TelegramSettingsPanel.jsx';

const BASE = { telegram: true, telegramLevels: ['critical', 'warning'], reminderHours: 6, resolvedToTelegram: true, telegramConfigured: true, env: 'production' };
const openPanel = () => { const b = screen.getAllByRole('button').find((x) => x.getAttribute('aria-expanded') === 'false' && x.textContent.includes('Telegram')); if (b) fireEvent.click(b); };

describe('TelegramSettingsPanel — alerts chat', () => {
    beforeEach(() => { SETTINGS = {}; TEST_ANSWER = {}; });

    it('not set: says alerts go to the main chat, how to set it, and lists the group that added the bot with its id', async () => {
        SETTINGS = { ...BASE, alerts: { configured: false, sameAsMain: false, chatId: null, seenChats: [{ id: '-1002233445566', title: 'Trading alerts', type: 'supergroup', status: 'member', lastAt: '2026-11-02T04:00:00Z' }] } };
        render(<TelegramSettingsPanel />);
        openPanel();
        await waitFor(() => expect(screen.getByTestId('alerts-chat')).toBeTruthy());
        const t = screen.getByTestId('alerts-chat').textContent;
        expect(t).toMatch(/Not set: alerts go to the main chat/);
        expect(t).toMatch(/create a group/);
        expect(t).toMatch(/TELEGRAM_ALERTS_CHAT_ID=<that id>/);
        expect(t).toMatch(/Trading alerts supergroup · bot member — -1002233445566/);
    });

    it('set but refusing: the failure and the fallback are said; the test answer names the chat it reached', async () => {
        SETTINGS = { ...BASE, alerts: { configured: true, chatId: '-1001', lastOkAt: '2026-11-02T03:00:00Z', lastErrorAt: '2026-11-02T04:00:00Z', lastError: '403 Forbidden: bot is not a member of the supergroup chat', seenChats: [] } };
        TEST_ANSWER = { ok: true, chat: 'main (the alerts chat refused it)', error: '403 Forbidden: bot is not a member of the supergroup chat' };
        render(<TelegramSettingsPanel />);
        openPanel();
        await waitFor(() => expect(screen.getByTestId('alerts-chat')).toBeTruthy());
        const t = screen.getByTestId('alerts-chat').textContent;
        expect(t).toMatch(/Set: alerts go to chat -1001/);
        expect(t).toMatch(/refused the last alert at .*bot is not a member.*sent to the main chat instead/);
        fireEvent.click(screen.getByRole('button', { name: /Test the alerts chat/ }));
        await waitFor(() => expect(screen.getByTestId('alerts-chat').textContent).toMatch(/Sent — to the main \(the alerts chat refused it\) chat\./));
        expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/notifications\/test-telegram$/), { chat: 'alerts' });
    });

    it('repeats: says the rule and lists what is held now (19-Dec-2026: one alert came several times a minute)', async () => {
        SETTINGS = { ...BASE, alerts: { configured: true, chatId: '-1001', seenChats: [], repeats: { heldSinceStart: 177, summariesSinceStart: 3, holdingNow: 1, windowsMin: [10, 30, 60], holding: [{ route: 'alerts', held: 59, since: '2026-12-18T04:00:10Z', summaryAt: '2026-12-18T04:10:00Z', text: '❌ *Loop Error* (NSE:NIFTY50-INDEX):' }] } } };
        render(<TelegramSettingsPanel />);
        openPanel();
        await waitFor(() => expect(screen.getByTestId('repeats-held')).toBeTruthy());
        const t = screen.getByTestId('repeats-held').textContent;
        expect(t).toMatch(/same message again within 10 minutes is held back and counted/);
        expect(t).toMatch(/after 30 minutes, then every 60/);
        expect(t).toMatch(/Holding 1 message now · 177 held and 3 summaries sent since the server started/);
        expect(t).toMatch(/59× alerts chat · since .* · summary at .* — ❌ \*Loop Error\* \(NSE:NIFTY50-INDEX\):/);
    });

    it('an older server (no alerts field): the panel still renders, without the section', async () => {
        SETTINGS = { ...BASE };
        render(<TelegramSettingsPanel />);
        openPanel();
        await waitFor(() => expect(screen.getByText(/Send notifications to Telegram/)).toBeTruthy());
        expect(screen.queryByTestId('alerts-chat')).toBeNull();
        expect(screen.queryByTestId('repeats-held')).toBeNull();
    });

    it('the main chat\'s test says sent only when Telegram took it', async () => {
        SETTINGS = { ...BASE, alerts: { configured: false, seenChats: [] } };
        const said = [];
        const spy = [vi.spyOn(toast, 'success').mockImplementation((m) => said.push(['ok', m])), vi.spyOn(toast, 'error').mockImplementation((m) => said.push(['bad', m]))];
        render(<TelegramSettingsPanel />); openPanel();
        const button = await screen.findByRole('button', { name: /Send a test|test message/i });
        fireEvent.click(button); await waitFor(() => expect(said.at(-1)?.[0]).toBe('ok'));
        axios.post.mockImplementationOnce(() => Promise.resolve({ data: { ok: false, error: '403 Forbidden: bot was blocked' } }));
        fireEvent.click(button); await waitFor(() => expect(said.at(-1)).toEqual(['bad', 'Telegram did not take the message: 403 Forbidden: bot was blocked']));
        spy.forEach((x) => x.mockRestore());
    });
});
