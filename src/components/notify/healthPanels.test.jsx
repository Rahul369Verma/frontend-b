/** AI health and the nightly audit (31-Dec-2026): what is said for every state, a run that is waited for, and one that never reports. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';

vi.mock('axios', () => { const api = { isCancel: () => false }; for (const m of ['get', 'post']) api[m] = vi.fn(); return { default: api, ...api }; });
vi.mock('../../hooks/useNotificationSummary.js', () => ({ refreshNotifications: vi.fn() }));
import axios from 'axios';
import { toast } from '../toastStore.js';
import AiHealthPanel from './AiHealthPanel.jsx';
import AuditPanel from './AuditPanel.jsx';

const NOW = Date.parse('2026-12-30T10:00:00Z'), at = (min) => new Date(NOW + min * 60e3).toISOString();
const fail = (error) => Object.assign(new Error('Network Error'), error ? { response: { data: { error } } } : {});
let net, said;
beforeEach(() => {
    vi.useFakeTimers({ now: NOW }); localStorage.clear(); net = {}; said = [];
    for (const k of ['success', 'error', 'info']) vi.spyOn(toast, k).mockImplementation((t) => { said.push(`${k}: ${t}`); });
    for (const m of ['get', 'post']) axios[m].mockImplementation(async (url) => { const x = net[`${m} ${url.replace(/^.*?\/api\//, '')}`]; return { data: typeof x === 'function' ? await x() : x ?? {} }; });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const wait = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const show = async (el) => { const r = render(el); await wait(); return r; };
const text = () => document.body.textContent;
const press = async (name) => { fireEvent.click(screen.getByRole('button', { name })); await wait(); };

const fold = (title) => press(new RegExp(`^${title}`));
const model = (m, last, more) => ({ model: m, last, deployments: [{ name: 'Alpha', features: ['review'] }, { name: 'Beta', features: ['review', 'confirm'] }], ...more });
const ok = { ok: true, at: at(-60), latencyMs: 4200 }, bad = { ok: false, at: at(-30), reason: 'the session has expired', fix: 'Paste a new cookie', detail: '401' };
const ai = (latest, more) => ({ enabled: true, intervalHours: 4, inUse: latest.length, latest, running: false, lastRunAt: at(-60), nextRunAt: at(180), history: [], ...more });

describe('AI health', () => {
    it('one line per model: working, not answering and why, or not checked yet', async () => {
        net['get ai/health'] = ai([model('claude-web/opus', ok), model('gemini-3', bad, { failClosed: true, lastOkAt: at(-600) }), model('x', null, { deployments: [] })]); await show(<AiHealthPanel />);
        expect(text()).toContain('every 4 hours'); const row = (m) => screen.getByTestId(`ai-model-${m}`).textContent;
        expect(row('claude-web/opus')).toContain('opus (web session)'); expect(row('claude-web/opus')).toContain('Answered the sample prompt in 4 s'); expect(row('claude-web/opus')).toContain('used by 2 deployments');
        expect(row('gemini-3')).toContain('the session has expired'); expect(row('gemini-3')).toContain('entries BLOCKED while it fails'); expect(row('x')).toContain('Not checked yet');
        fireEvent.click(screen.getAllByRole('button', { name: 'Details' })[1]); expect(row('gemini-3')).toContain('How to fix: Paste a new cookie'); expect(row('gemini-3')).toContain('Alpha, Beta (review, confirm)'); expect(row('gemini-3')).toContain('Raw: 401');
    });
    it('a model nobody asked yet is never called working', async () => { net['get ai/health'] = ai([model('a', ok), model('b', null)]); await show(<AiHealthPanel />); await fold('AI health'); expect(text()).toContain('1 of 2 models not checked yet'); expect(text()).not.toContain('2 models working'); });
    it('folded, it says the one thing that matters', async () => {
        for (const [latest, says] of [[[model('a', ok), model('b', bad)], '1 of 2 not answering'], [[model('a', ok)], '1 model working'], [[], 'No deployment uses AI']]) { net['get ai/health'] = ai(latest); const r = await show(<AiHealthPanel />); await fold('AI health'); expect(text()).toContain(says); r.unmount(); localStorage.clear(); }
        net['get ai/health'] = { enabled: false, note: 'n' }; await show(<AiHealthPanel />); await fold('AI health'); expect(text()).toContain('Off');
    });
    it('recent checks say why each ran, on the interval that is set', async () => {
        net['get ai/health'] = ai([model('a', ok)], { history: [{ at: at(-1), model: 'a', trigger: 'schedule', ok: true, latencyMs: 2000 }, { at: at(-2), model: 'a', trigger: 'boot', ok: false, reason: 'timeout' }, { at: at(-3), model: 'a', trigger: 'manual', ok: false }] }); await show(<AiHealthPanel />);
        await press('Recent checks (3)'); const rows = screen.getAllByRole('row').slice(1).map((r) => r.textContent); expect(rows[0]).toContain('every 4 h'); expect(rows[1]).toContain('server start'); expect(rows[1]).toContain('timeout'); expect(rows[2]).toContain('Test now'); await press('Hide recent checks'); expect(screen.queryByRole('table')).toBe(null);
    });
    it('Test now waits for the answer and says how it went', async () => {
        net['get ai/health'] = ai([model('a', ok)]); await show(<AiHealthPanel />); await press('Test now'); expect(said[0]).toContain('info: Sending the sample prompt'); expect(screen.queryByRole('button', { name: 'Test now' })).toBe(null);
        net['get ai/health'] = ai([model('a', bad)], { lastRunAt: at(0.05) }); await wait(5000); expect(said.at(-1)).toContain('error: AI check: 1 model not answering'); expect(screen.getByRole('button', { name: 'Test now' }).disabled).toBe(false);
        await press('Test now'); net['get ai/health'] = ai([model('a', ok)], { lastRunAt: at(0.15) }); await wait(5000); expect(said.at(-1)).toContain('success: AI check: every model answered');
    });
    it('a check that is refused, or never reports, gives the button back', async () => {
        net['get ai/health'] = ai([model('a', ok)]); net['post ai/health/run'] = () => { throw fail('a check is already running'); }; await show(<AiHealthPanel />); await press('Test now'); expect(said).toContain('error: a check is already running'); expect(screen.getByRole('button', { name: 'Test now' }).disabled).toBe(false);
        net['post ai/health/run'] = {}; await press('Test now'); await wait(4 * 60e3 + 10); expect(said.at(-1)).toContain('still running'); expect(screen.getByRole('button', { name: 'Test now' })).toBeInTheDocument();
    });
    it('off, unused and unreadable are three different things', async () => {
        net['get ai/health'] = { enabled: false, note: 'AI checks run on production only.' }; const a = await show(<AiHealthPanel />); expect(text()).toContain('AI checks run on production only.'); expect(screen.queryByRole('button', { name: 'Test now' })).toBe(null); a.unmount();
        net['get ai/health'] = ai([], { lastRunAt: null, nextRunAt: null }); const b = await show(<AiHealthPanel />); expect(text()).toContain('No active deployment has AI review'); expect(text()).toContain('Not checked yet'); b.unmount();
        net['get ai/health'] = () => { throw fail(); }; await show(<AiHealthPanel />); expect(text()).toContain('Could not load AI health: Network Error');
    });
});

const run = (more) => ({ ok: true, at: at(-600), trigger: 'schedule', durationMs: 42000, broker: true, counts: { critical: 0, warn: 0, info: 1 }, findings: [], ...more });
const audit = (last, more) => ({ enabled: true, at: '20:15', running: false, last, history: [], nextRunAt: at(600), ...more });

describe('the nightly audit', () => {
    it('says its own hour, what it found, and lists findings and runs', async () => {
        const last = run({ broker: false, counts: { critical: 1, warn: 1, info: 0 }, findings: [{ severity: 'critical', area: 'charges', message: 'GST is off' }, { severity: 'warn', area: 'expiry', message: 'late' }, { severity: 'odd', area: 'x', message: 'y' }] });
        net['get audit/status'] = audit(last, { history: [last, { ok: false, at: at(-2000), trigger: 'manual', error: 'no database' }, run({ trigger: 'boot' })] }); await show(<AuditPanel />); expect(text()).toContain('every weekday at 20:15 IST'); expect(text()).toContain('Urgent findings'); expect(text()).toContain('broker checks skipped'); expect(text()).toContain('20:15 schedule, 42 s');
        await press('Findings (3)'); expect(screen.getByTestId('audit-findings').textContent).toContain('GST is off'); await press('Recent runs (3)'); expect(screen.queryByTestId('audit-findings')).toBe(null); const rows = screen.getAllByRole('row').slice(1).map((r) => r.textContent); expect(rows[0]).toContain('20:15 schedule'); expect(rows[1]).toContain('Run now'); expect(rows[1]).toContain('no database'); expect(rows[2]).toContain('boot'); await press('Recent runs (3)'); expect(screen.queryByRole('table')).toBe(null);
    });
    it('warnings, all well, failed, and not run yet', async () => {
        for (const [last, says] of [[run({ counts: { warn: 2 } }), 'Warnings'], [run(), 'All reconcile'], [run({ ok: false, error: 'out of memory' }), 'The last run failed: out of memory'], [null, 'The first run is on 31 Dec 2026']]) { net['get audit/status'] = audit(last); const r = await show(<AuditPanel />); expect(text()).toContain(says); r.unmount(); }
    });
    it('while it is being read it is not "not run yet"', async () => { net['get audit/status'] = () => new Promise(() => {}); await show(<AuditPanel />); await fold('Nightly audit'); expect(text()).not.toContain('Not run yet'); });
    it('Run now waits for its result', async () => {
        net['get audit/status'] = audit(run()); await show(<AuditPanel />); await press('Run now'); expect(screen.queryByRole('button', { name: 'Run now' })).toBe(null); net['get audit/status'] = audit(run({ at: at(0.05) })); await wait(4000); expect(said.at(-1)).toContain('success: Audit done'); expect(screen.getByRole('button', { name: 'Run now' }).disabled).toBe(false);
        await press('Run now'); net['get audit/status'] = audit(run({ at: at(0.13), ok: false, error: 'broken' })); await wait(4000); expect(said.at(-1)).toBe('error: Audit failed: broken');
    });
    it('a run the server lost, or refused, gives the button back', async () => {
        net['get audit/status'] = audit(run()); await show(<AuditPanel />); await press('Run now'); await wait(10 * 60e3 + 10); expect(said.at(-1)).toContain('has not reported back'); expect(screen.getByRole('button', { name: 'Run now' })).toBeInTheDocument();
        net['post audit/run'] = () => { throw fail('already running'); }; await press('Run now'); expect(said.at(-1)).toBe('error: already running'); expect(screen.getByRole('button', { name: 'Run now' }).disabled).toBe(false);
    });
    it('off and unreadable', async () => {
        net['get audit/status'] = { enabled: false, note: 'Off on this server.' }; const a = await show(<AuditPanel />); expect(text()).toContain('Off on this server.'); expect(text()).not.toContain('Not run yet'); a.unmount();
        net['get audit/status'] = () => { throw fail('no database'); }; await show(<AuditPanel />); expect(text()).toContain('Could not load the audit: no database');
    });
});
