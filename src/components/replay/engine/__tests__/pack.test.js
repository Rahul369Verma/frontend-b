import { describe, it, expect } from 'vitest';
import { openPack } from '../pack.js';
import sample from './packSample.json';

const bytes = Uint8Array.from(atob(sample.base64), (c) => c.charCodeAt(0));

describe('the replay pack: the page reads what the server writes (the same sample is tested in the backend)', () => {
    it('every column of every symbol, to the number', () => {
        const p = openPack(bytes);
        expect(p.header).toEqual(sample.header);
        expect(p.syms).toEqual(sample.symbols.map((s) => s.meta.sym));
        for (const s of sample.symbols) {
            const x = p.get(s.meta.sym);
            expect(x.meta).toEqual(s.meta);
            for (const k of ['o', 'h', 'l', 'c', 'v', 'bid', 'ask', 'bq', 'aq']) expect(x[k] ? [...x[k]] : undefined, `${s.meta.sym} ${k}`).toEqual(s.cols[k]);
            for (const k of ['iv', 'delta', 'gamma', 'theta', 'vega', 'hs', 'os', 'oi']) expect(x.min(k) ? [...x.min(k)] : undefined, `${s.meta.sym} min ${k}`).toEqual(s.min ? s.min[k] : undefined);
        }
    });

    it('a slot whose book was not recorded reads −1; an empty side reads 0', () => {
        const x = openPack(bytes).get('NSE:TEST26DEC100CE');
        expect(x.bid[1]).toBe(-1); expect(x.ask[1]).toBe(-1); expect(x.bid[2]).toBe(0);
    });

    it('something else than a pack is refused in words', () => {
        expect(() => openPack(new Uint8Array(20))).toThrow(/did not send/);
        expect(() => openPack(bytes.slice(0, bytes.length - 40)).get('NSE:TEST-INDEX').c).toThrow(/ends early/);
    });
});
