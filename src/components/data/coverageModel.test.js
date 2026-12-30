import { describe, it, expect } from 'vitest';
import { dayOf, familiesOf, finestOn, holds, placeBar, spanOf, spanText, textureOf, ticksOf, dayNo } from './coverageModel.js';

const timeline = {
    families: [{ key: 'index-options', title: 'Index options', note: '' }, { key: 'index', title: 'The indexes themselves', note: '' }, { key: 'crypto', title: 'Crypto options', note: '' }],
    steps: [{ key: 'tick', label: 'Every tick', seconds: 0 }, { key: '5s', label: '5 seconds', seconds: 5 }, { key: '1m', label: '1 minute', seconds: 60 }],
    fields: [{ key: 'price', label: 'Price' }],
};
const ds = (o) => ({ parts: [], fields: ['price'], family: 'index-options', ...o });
const data = { timeline, groups: [{ datasets: [
    ds({ key: 'm', step: '1m', first: '2018-08-27T10:00:00Z', last: '2026-12-24T10:00:00Z' }),
    ds({ key: 't', step: 'tick', first: '2026-11-02T03:44:00Z', last: '2026-12-24T10:21:00Z' }),
    ds({ key: 's', step: '5s', first: '2018-10-10', last: '2026-12-24', parts: [{ name: 'NIFTY', first: '2018-10-10', last: '2026-12-22' }, { name: 'SENSEX', first: '2023-08-07', last: '2026-12-24' }] }),
    ds({ key: 'ix', family: 'index', step: '1m', absent: true, note: 'not saved yet' }),
    ds({ key: 'bad', family: 'index', step: '5s', error: 'operation exceeded time limit' }),
    { key: 'trades', name: 'Trades' },
] }] };

describe('coverage timeline: the arithmetic', () => {
    it('groups what is a price history, finest first; what failed or is not saved keeps its row and its words', () => {
        const f = familiesOf(data);
        expect(f.map((x) => x.key)).toEqual(['index-options', 'index']);   // a family with nothing is not drawn; trades are not prices
        expect(f[0].rows.map((r) => r.key)).toEqual(['t', 's', 'm']);
        expect(f[1].rows.map((r) => [r.key, r.state, r.text])).toEqual([['bad', 'error', 'Could not measure it: operation exceeded time limit'], ['ix', 'absent', 'Not saved yet.']]);
        expect(familiesOf({ groups: [] })).toBeNull();   // an older server
    });
    it('places a bar in the range, cut at its start, and leaves out one that ended before it', () => {
        const span = { from: dayNo('2026-01-01'), to: dayNo('2026-12-31') };
        expect(placeBar('2026-01-01', '2026-12-31', span)).toEqual({ left: 0, width: 100, cut: false });
        const p = placeBar('2018-10-10', '2026-07-01', span);
        expect(p.cut).toBe(true);
        expect(p.left).toBe(0);
        expect(p.width).toBeGreaterThan(49);
        expect(placeBar('2018-10-10', '2025-12-31', span)).toBeNull();
        expect(placeBar(null, null, span)).toBeNull();
    });
    it('the span starts at the first stored day, or the range\'s length back; its marks fit it', () => {
        const f = familiesOf(data);
        const all = spanOf(f, 'all', '2026-12-25');
        expect(all.from).toBe(dayNo('2018-08-27'));
        expect(ticksOf(all).map((t) => t.label)).toEqual(['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026']);
        const q = spanOf(f, '3m', '2026-12-25');
        expect(q.to - q.from).toBe(92);
        expect(ticksOf(q).map((t) => t.label)).toContain('16 Dec');
        expect(ticksOf(spanOf(f, '1y', '2026-12-25')).length).toBeGreaterThan(4);
    });
    it('the finest prices for a day: an instrument\'s own range decides, not the dataset\'s', () => {
        const f = familiesOf(data);
        expect(finestOn(f, '2026-12-01').map((x) => x.row && x.row.key)).toEqual(['t', null]);
        expect(finestOn(f, '2022-03-15')[0].row.key).toBe('s');
        expect(finestOn(f, '2018-09-03')[0].row.key).toBe('m');
        expect(holds(f[0].rows[1], '2018-10-01')).toBe(false);
    });
    it('days, words and textures', () => {
        expect(dayOf('2026-12-24T20:00:00Z')).toBe('2026-12-25');   // the IST day
        expect(dayOf(null)).toBeNull();
        expect(spanText('2018-10-10', '2026-12-24')).toBe('10 Oct 2018 to 24 Dec 2026');
        expect(spanText('2018-08-27', '2026-12-24', 'expiry')).toBe('27 Aug 2018, last expiry 24 Dec 2026');
        expect(textureOf('tick', '#123')).toBe('#123');
        expect(textureOf('5s', '#123')).not.toBe(textureOf('1m', '#123'));
    });
});
