/**
 * The Settings page (30-Dec-2026): a value is shown only once the server has said it, saved only when it was changed, and
 * "saved" is only said when it was. "Live Data Source" and "Enable MCX" had said it for months without being kept.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import Settings from './Settings.jsx';

vi.mock('axios');
vi.mock('../components/settings/BrokerAccounts.jsx', () => ({ default: () => <div>broker accounts</div> }));
vi.mock('../components/settings/MyAccount.jsx', () => ({ default: () => <div>my account panel</div> }));
vi.mock('../components/settings/UsersPanel.jsx', () => ({ default: () => <div>users panel</div> }));
vi.mock('../components/notify/TelegramSettingsPanel.jsx', () => ({ default: () => <div>telegram panel</div> }));
let who; vi.mock('../context/authState.js', async (orig) => ({ ...(await orig()), useAuthMaybe: () => who }));

const DEFAULTS = { max_daily_loss: 10000, max_trades_per_day: 0, dataSource: 'FUTURES', mcx_enabled: false };
const copy = (x) => JSON.parse(JSON.stringify(x));
const refuse = (error) => { const e = new Error('Request failed'); e.response = { data: { error } }; return e; };
const text = () => document.body.textContent;
const settle = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
let settings, posts, answers;
beforeEach(() => {
    who = null; posts = []; answers = {};
    settings = { ...DEFAULTS, saved: { max_daily_loss: null, max_trades_per_day: null, dataSource: null, mcx_enabled: null }, defaults: DEFAULTS, dataSourceBySymbol: {}, angel: { configured: false }, engineRunning: false };
    const reply = async (method, url, body) => {
        const p = url.split('/api')[1] || url; if (method !== 'get') posts.push([method, p, body]);
        const a = answers[p]; if (a instanceof Error) throw a; if (typeof a === 'function') return { data: await a(body) }; if (a) return { data: a };
        if (p === '/settings' && method === 'get') return { data: copy(settings) };
        if (p === '/settings') { for (const [k, v] of Object.entries(body)) { const n = k.startsWith('max') ? Number(v) : v; settings[k] = n; settings.saved[k] = n; } return { data: { ignored: [] } }; }
        if (p === '/settings/ai-cookies' && method === 'get') return { data: { claude_web_session_key: { set: true, last4: 'ab12' }, claude_web_org_id: { set: false }, gemini_web_psid: { set: false }, gemini_web_psidts: { set: false }, gemini_web_psidcc: { set: false }, updatedAt: '2026-12-29T06:00:00Z' } };
        return { data: {} };
    };
    axios.get.mockImplementation((u) => reply('get', u)); axios.post.mockImplementation((u, b) => reply('post', u, b)); axios.put.mockImplementation((u, b) => reply('put', u, b));
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const show = async (at = '/settings') => { render(<MemoryRouter initialEntries={[at]}><Settings /></MemoryRouter>); await settle(); };
const box = (name) => screen.getByRole('spinbutton', { name });
const leave = async (el, value) => { if (value != null) fireEvent.change(el, { target: { value } }); fireEvent.blur(el); await settle(); };

describe('General configuration', () => {
    it('shows what is in use and that it is the default', async () => {
        await show();
        expect(screen.getByLabelText('Live data source').value).toBe('FUTURES');
        expect(box('Max daily loss in rupees').value).toBe('10000'); expect(box('Max trades per day').value).toBe('0');
        expect(screen.getAllByText('default')).toHaveLength(4);
    });
    it('a box that was only visited, retyped the same or emptied saves nothing', async () => {
        await show();
        const b = box('Max daily loss in rupees');
        await leave(b); await leave(b, '10000'); await leave(b, '');
        expect(posts).toEqual([]); expect(b.value).toBe('10000');
    });
    it('a changed number is saved once, on Enter or on leaving, and then marked as yours', async () => {
        await show();
        const b = box('Max daily loss in rupees'); b.focus();
        fireEvent.change(b, { target: { value: '15000' } }); expect(posts).toEqual([]);
        fireEvent.keyDown(b, { key: 'Enter' }); await settle();
        expect(posts).toEqual([['post', '/settings', { max_daily_loss: '15000' }]]);
        expect(text()).toContain('Max Daily Loss set to ₹15,000.'); expect(text()).toContain('yours · default ₹10,000');
        await leave(box('Max trades per day'), '12'); expect(text()).toContain('Max trades per day set to 12.'); expect(text()).toContain('yours · default no cap');
        await leave(box('Max trades per day'), '0'); expect(text()).toContain('yours, same as the default');
    });
    it('the server\'s refusal is shown and the number in use comes back', async () => {
        await show();
        axios.post.mockRejectedValueOnce(refuse('Max Daily Loss must be more than ₹0.'));
        await leave(box('Max daily loss in rupees'), '0');
        expect(text()).toContain('Not saved: Max Daily Loss must be more than ₹0.'); expect(box('Max daily loss in rupees').value).toBe('10000');
    });
    it('a setting the server does not keep is never called saved', async () => {
        await show(); axios.post.mockResolvedValueOnce({ data: { ignored: ['dataSource'] } });
        fireEvent.change(screen.getByLabelText('Live data source'), { target: { value: 'SPOT' } }); await settle();
        expect(text()).toContain('Not saved: the server does not know dataSource'); expect(text()).not.toContain('Live data source: Spot');
    });
    it('the price source is saved, and a symbol with its own is named', async () => {
        settings.dataSourceBySymbol = { 'NSE:NIFTYBANK-INDEX': 'SPOT', 'BSE:SENSEX-INDEX': 'FUTURES' };
        await show(); expect(text()).toContain('NIFTYBANK spot, SENSEX futures');
        fireEvent.change(screen.getByLabelText('Live data source'), { target: { value: 'SPOT' } }); await settle();
        expect(posts.at(-1)).toEqual(['post', '/settings', { dataSource: 'SPOT' }]); expect(screen.getByLabelText('Live data source').value).toBe('SPOT');
    });
    it('MCX: the switch shows what the server holds', async () => {
        await show(); const sw = () => screen.getByRole('switch', { name: 'Enable MCX trading' });
        expect(sw().getAttribute('aria-checked')).toBe('false');
        fireEvent.click(sw()); await settle();
        expect(posts.at(-1)[2]).toEqual({ mcx_enabled: true }); expect(sw().getAttribute('aria-checked')).toBe('true'); expect(text()).toContain('start streaming when the engine next starts');
        fireEvent.click(sw()); await settle(); expect(posts.at(-1)[2]).toEqual({ mcx_enabled: false }); expect(text()).toContain('MCX trading off.');
    });
    it('settings that cannot be read are said, no made-up number is shown, and Try again reads them', async () => {
        answers['/settings'] = refuse('database is down'); await show();
        expect(screen.getAllByRole('alert')[0].textContent).toContain('The settings could not be read: database is down');
        expect(screen.queryByRole('spinbutton')).toBeNull(); expect(screen.queryByRole('switch')).toBeNull();
        delete answers['/settings']; fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0]); await settle();
        expect(box('Max daily loss in rupees').value).toBe('10000');
    });
    it('Angel One: only whether a login is set', async () => {
        await show(); expect(text()).toContain('No login is'); cleanup();
        settings.angel.configured = true; await show(); expect(text()).toContain('A login is set on this server');
    });
});

describe('Cookies', () => {
    it('shows which are saved by their last four, and saves only what was typed', async () => {
        await show('/settings?tab=cookies');
        expect(text()).toContain('…ab12'); expect(screen.getAllByText('⚠ missing')).toHaveLength(2); expect(screen.getAllByText('optional')).toHaveLength(2);
        fireEvent.click(screen.getByRole('button', { name: /Save Cookies/ })); await settle();
        expect(text()).toContain('Nothing to save'); expect(posts).toEqual([]);
        fireEvent.change(screen.getByLabelText('sessionKey'), { target: { value: '  test-value  ' } });
        for (const [label, v] of [[/^org_id/, 'org'], ['__Secure-1PSID', 'g1'], ['__Secure-1PSIDTS', 'g2'], [/PSIDCC/, ' ']]) fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
        answers['/settings/ai-cookies'] = undefined; axios.put.mockResolvedValueOnce({ data: { wiped_strategy_copies: 3 } });
        fireEvent.click(screen.getByRole('button', { name: /Save Cookies/ })); await settle();
        expect(axios.put.mock.calls[0][1]).toEqual({ claude_web_session_key: 'test-value', claude_web_org_id: 'org', gemini_web_psid: 'g1', gemini_web_psidts: 'g2' });
        expect(text()).toContain('Wiped 3 stale'); expect(screen.getByLabelText('sessionKey').value).toBe('');
    });
    it('a refused save keeps what was typed', async () => {
        await show('/settings?tab=cookies'); axios.put.mockRejectedValueOnce(refuse('not a session key'));
        fireEvent.change(screen.getByLabelText('sessionKey'), { target: { value: 'x' } }); fireEvent.click(screen.getByRole('button', { name: /Save Cookies/ })); await settle();
        expect(text()).toContain('Save failed: not a session key'); expect(screen.getByLabelText('sessionKey').value).toBe('x');
    });
    it('a list that cannot be read is said, never shown as missing', async () => {
        answers['/settings/ai-cookies'] = refuse('timeout'); await show('/settings?tab=cookies');
        expect(text()).toContain('Which cookies are saved could not be read: timeout'); expect(text()).not.toContain('missing');
    });
});

describe('The rest', () => {
    it('a test notification says sent only when it was', async () => {
        await show('/settings?tab=notifications');
        const send = () => screen.getByRole('button', { name: /Send Test Notification/ });
        fireEvent.click(send()); await settle(); expect(text()).toContain('Test notification sent!');
        answers['/notifications/test'] = refuse('Telegram is not configured'); fireEvent.click(send()); await settle();
        expect(text()).toContain('The test notification was not sent: Telegram is not configured'); expect(text()).not.toContain('sent!');
    });
    it('coming back from the broker\'s login page finishes the login, or says why not', async () => {
        await show('/settings?auth_code=abc'); expect(posts).toEqual([['post', '/auth/fyers/callback', { auth_code: 'abc' }]]); expect(text()).toContain('Fyers Login Successful!'); cleanup();
        answers['/auth/fyers/callback'] = refuse('code expired'); await show('/settings?auth_code=abc'); expect(text()).toContain('Fyers Login Failed: code expired');
    });
    it('someone who is not an admin has only their account, and nothing of the platform is asked for', async () => {
        who = { isAdmin: false }; await show('/settings?tab=cookies&auth_code=abc');
        expect(screen.getAllByRole('tab')).toHaveLength(1); expect(text()).toContain('my account panel'); expect(axios.get).not.toHaveBeenCalled(); expect(posts).toEqual([]);
    });
    it('an admin reaches every tab', async () => {
        who = { isAdmin: true }; await show('/settings?tab=nonsense'); expect(text()).toContain('broker accounts');
        fireEvent.click(screen.getByRole('tab', { name: /Users/ })); expect(text()).toContain('users panel');
        fireEvent.click(screen.getByRole('tab', { name: /My account/ })); expect(text()).toContain('my account panel');
    });
});
