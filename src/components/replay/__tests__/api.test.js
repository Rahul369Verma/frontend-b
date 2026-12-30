/** Replay Trading's requests: a day still being prepared is waited for, and every failure is said in plain words. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock('../engine/pack', () => ({ openPack: vi.fn((b) => ({ opened: b.length })) }));
import axios from 'axios';
import { api, errorText } from '../api';

const bytes = (o) => new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o)).buffer;
beforeEach(() => { vi.useFakeTimers(); for (const f of Object.values(axios)) f.mockReset(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('one part of a day', () => {
    it('asks again while it is being prepared and says how far it is', async () => {
        const answers = [{ status: 202, data: bytes({ pct: 10, phase: 'reading' }) }, { status: 202, data: bytes({ pct: 60 }) }, { status: 200, data: new ArrayBuffer(8) }], seen = [];
        axios.get.mockImplementation(async () => answers.shift());
        const p = api.pack({ u: 'NIFTY', day: '2024-06-04', onProgress: (x) => seen.push(x.pct) });
        await vi.advanceTimersByTimeAsync(1100);
        expect(await p).toEqual({ opened: 8 }); expect(seen).toEqual([10, 60]);
        expect(axios.get.mock.calls[0][1].params).toEqual({ u: 'NIFTY', day: '2024-06-04', part: 'base', step: 5000 });
    });

    it('a refusal is the server\'s words, or its number when it said none', async () => {
        axios.get.mockResolvedValueOnce({ status: 404, data: bytes({ error: 'This day is not stored.' }) });
        await expect(api.pack({ u: 'X', day: 'd' })).rejects.toMatchObject({ message: 'This day is not stored.', status: 404 });
        axios.get.mockResolvedValueOnce({ status: 502, data: bytes('<html>') });
        await expect(api.pack({ u: 'X', day: 'd' })).rejects.toThrow('The server answered 502.');
        axios.get.mockRejectedValueOnce(new Error('Network Error'));
        await expect(api.pack({ u: 'X', day: 'd' })).rejects.toThrow('The server cannot be reached.');
        axios.get.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'CanceledError' }));
        await expect(api.pack({ u: 'X', day: 'd' })).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('leaving the page stops the waiting', async () => {
        const stop = new AbortController(); axios.get.mockResolvedValue({ status: 202, data: bytes({}) });
        const p = api.pack({ u: 'X', day: 'd', signal: stop.signal }), end = expect(p).rejects.toMatchObject({ name: 'AbortError' });
        await vi.advanceTimersByTimeAsync(100); stop.abort(); await end;
        await vi.advanceTimersByTimeAsync(5000); expect(axios.get).toHaveBeenCalledTimes(1);
    });
});

describe('saving a session', () => {
    it('as the page closes, the browser finishes a small one by itself; a large one goes the usual way', async () => {
        const send = vi.fn(async () => ({ ok: true, json: async () => ({ id: 's1' }) })); vi.stubGlobal('fetch', send);
        expect(await api.updateSession('s1', { a: 1 }, { last: true })).toEqual({ id: 's1' });
        expect(send.mock.calls[0][1]).toMatchObject({ method: 'PUT', keepalive: true, body: '{"a":1}', credentials: 'include' });
        axios.post.mockResolvedValue({ data: { id: 's2' } });
        expect(await api.createSession({ a: 'x'.repeat(61e3) }, { last: true })).toEqual({ id: 's2' });
        expect(send).toHaveBeenCalledTimes(1); expect(axios.post.mock.calls[0][2].transformRequest[0]({ b: 2 })).toBe('{"b":2}');
        send.mockResolvedValueOnce({ ok: false, status: 413, json: async () => { throw new Error('no json'); } });
        await expect(api.updateSession('s1', {}, { last: true })).rejects.toThrow('The server answered 413.');
    });
});

describe('the rest', () => {
    it('each asks its own address', async () => {
        for (const f of Object.values(axios)) f.mockResolvedValue({ data: { instruments: [1] } });
        expect(await api.instruments()).toEqual([1]);
        await api.days('NIFTY', true); await api.days('NIFTY'); await api.day('NIFTY', 'd', 0); await api.day('NIFTY', 'd'); await api.history({ sym: 'S' }); await api.close({ sym: 'S' }); await api.prefs(); await api.settings(); await api.sessions(); await api.session('s1');
        expect(axios.get.mock.calls.slice(1).map(([u, o]) => [u.replace(/^.*replay-trading/, ''), o && o.params])).toEqual([['/days', { u: 'NIFTY', fresh: 1 }], ['/days', { u: 'NIFTY' }], ['/day', { u: 'NIFTY', day: 'd', brokerage: 0 }], ['/day', { u: 'NIFTY', day: 'd' }], ['/history', { sym: 'S' }], ['/close', { sym: 'S' }], ['/prefs', undefined], ['/settings', undefined], ['/sessions', { limit: 100 }], ['/sessions/s1', undefined]]);
        await api.check({ legs: [] }); await api.savePrefs({ lots: 2 }); await api.saveSettings({ x: 1 }); await api.clearCache(); await api.deleteSession('s1');
        expect([...axios.post.mock.calls, ...axios.put.mock.calls, ...axios.delete.mock.calls].map(([u, b]) => [u.replace(/^.*replay-trading/, ''), b])).toEqual([['/check', { legs: [] }], ['/prefs', { lots: 2 }], ['/settings', { x: 1 }], ['/cache', undefined], ['/sessions/s1', undefined]]);
        axios.get.mockResolvedValueOnce({ data: null }); expect(await api.instruments()).toEqual([]);
    });

    it('words for every kind of failure', () => {
        expect(errorText({ response: { status: 400, data: { error: 'No.' } } })).toBe('No.');
        expect(errorText({ response: { status: 500, data: '<html>' } })).toBe('The server answered 500.');
        expect([errorText({ message: 'boom' }), errorText({}), errorText(null)]).toEqual(['boom', 'Something went wrong.', 'Something went wrong.']);
    });
});
