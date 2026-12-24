import { describe, it, expect } from 'vitest';
import {
    METRICS, rankRow, scoreboard, configRows, curveRows, histogramRows, seriesColors, csvRowsOf, diversificationLine, holdText, shortDay, compactRup,
    BASES, isPerLot, lotSuffix, sizeText, comparable, basisNotes,
} from './compareFormat.js';

const dep = (id, results = {}, extra = {}) => ({ id, name: `dep ${id}`, results: { trades: 30, ...results }, behaviour: {}, daily: [], config: [], ...extra });
const cfg = (key, display, group = 'exits', extra = {}) => ({ key, label: key.replace(/_/g, ' '), group, display, ...extra });

describe('rankRow', () => {
    it('marks the best and worst by direction', () => {
        expect(rankRow([10, 30, 20], 'high')).toEqual({ best: new Set([1]), worst: new Set([0]) });
        expect(rankRow([10, 30, 20], 'low')).toEqual({ best: new Set([0]), worst: new Set([1]) });
    });
    it('ranks nothing when every value is equal, only one value exists, or the row is not ranked', () => {
        expect(rankRow([5, 5, 5], 'high').best.size).toBe(0);
        expect(rankRow([5, null, null], 'high').best.size).toBe(0);
        expect(rankRow([1, 2], null).best.size).toBe(0);
    });
    it('skips a missing value instead of reading it as zero', () => {
        const r = rankRow([-500, null, -100], 'high');
        expect([...r.best]).toEqual([2]);
        expect([...r.worst]).toEqual([0]);
    });
    it('marks every deployment tied for the best', () => {
        expect([...rankRow([3, 3, 1], 'high').best]).toEqual([0, 1]);
    });
});

describe('scoreboard', () => {
    it('counts the ranked rows each deployment leads', () => {
        const a = dep('a', { net: 1000, winRate: 40 });
        const b = dep('b', { net: 500, winRate: 60 });
        const { wins, ranked } = scoreboard([a, b]);
        expect(ranked).toBe(2);             // net and win rate are the only rows with two values
        expect(wins).toEqual([1, 1]);
    });
    it('every ranked metric has a formatter and a reader', () => {
        for (const m of METRICS) {
            expect(typeof m.get).toBe('function');
            expect(typeof m.fmt(null)).toBe('string');
        }
    });
});

describe('configRows', () => {
    const groups = [{ id: 'entry' }, { id: 'exits' }];
    it('one row per setting across all, flagged when they differ, in group order', () => {
        const a = dep('a', {}, { config: [cfg('leg_sl_x', '1.4×'), cfg('entry_time', '09:20', 'entry')] });
        const b = dep('b', {}, { config: [cfg('leg_sl_x', '1.4×'), cfg('entry_time', '10:00', 'entry'), cfg('max_loss_rupees', '₹3,000')] });
        const rows = configRows([a, b], groups);
        expect(rows.map((r) => r.key)).toEqual(['entry_time', 'leg_sl_x', 'max_loss_rupees']);
        expect(rows.find((r) => r.key === 'entry_time').differs).toBe(true);
        expect(rows.find((r) => r.key === 'leg_sl_x').differs).toBe(false);
        // set on one, absent on the other: a difference, and the absent cell is null (shown as —)
        const ml = rows.find((r) => r.key === 'max_loss_rupees');
        expect(ml.differs).toBe(true);
        expect(ml.cells[0]).toBeNull();
    });
});

describe('curveRows', () => {
    it('carries each equity forward over days it did not trade; daily net is empty there', () => {
        const a = dep('a', {}, { daily: [{ day: '2026-10-01', net: 100, equity: 100, drawdown: 0 }, { day: '2026-10-03', net: -50, equity: 50, drawdown: -50 }] });
        const b = dep('b', {}, { daily: [{ day: '2026-10-02', net: 200, equity: 200, drawdown: 0 }] });
        const rows = curveRows([a, b], { daily: [{ day: '2026-10-01', equity: 100, drawdown: 0 }, { day: '2026-10-02', equity: 300, drawdown: 0 }, { day: '2026-10-03', equity: 250, drawdown: -50 }] });
        expect(rows.map((r) => r.day)).toEqual(['2026-10-01', '2026-10-02', '2026-10-03']);
        expect(rows[1].eq_a).toBe(100);
        expect(rows[1].net_a).toBeNull();
        expect(rows[0].eq_b).toBeNull();     // before its first trade: no line, not a zero
        expect(rows[2].eq_b).toBe(200);
        expect(rows[2].eq_combined).toBe(250);
        expect(rows[0].label).toBe('1 Oct');
    });
});

describe('histogramRows', () => {
    it('one row per bucket, a count per deployment', () => {
        const rows = histogramRows({ edges: [-1000, 0, 1000], byId: { a: { counts: [2, 5] }, b: { counts: [1] } } }, [dep('a'), dep('b')]);
        expect(rows).toHaveLength(2);
        expect(rows[0]).toMatchObject({ n_a: 2, n_b: 1 });
        expect(rows[1]).toMatchObject({ n_a: 5, n_b: 0 });
    });
    it('no edges, no rows', () => expect(histogramRows({ edges: [] }, [dep('a')])).toEqual([]));
});

describe('seriesColors', () => {
    it('six distinct colours from the theme, the three categorical slots first', () => {
        const ct = { mode: 'dark', categorical: ['#1', '#2', '#3'], hue: (f, s) => `${f}-${s}` };
        const c = seriesColors(ct, 6);
        expect(c).toEqual(['#1', '#2', '#3', 'purple-400', 'yellow-400', 'pink-400']);
        expect(new Set(c).size).toBe(6);
        expect(seriesColors({ ...ct, mode: 'light' }, 4)[3]).toBe('purple-600');
    });
    it('works without a theme', () => expect(seriesColors(null, 2)).toHaveLength(2));
});

describe('csv, sentences and formatters', () => {
    it('csv has a results row per metric and a row per setting, a column per deployment', () => {
        const a = dep('a', { net: 1200 }, { config: [cfg('leg_sl_x', '1.4×')] });
        const rows = csvRowsOf([a], []);
        expect(rows.find((r) => r.section === 'results: Net P&L')['dep a']).toBe(1200);
        expect(rows.find((r) => r.section === 'setting: leg sl x')['dep a']).toBe('1.4×');
    });
    it('csv says what its ₹ stand on: the basis, each size, the days counted, and "per lot" on the ₹ rows only', () => {
        const a = dep('a', { net: 1200, winRate: 60, lotsTraded: { min: 1, max: 1, sum: 5, n: 5 } });
        const b = dep('b', { net: 900, winRate: 50, lotsTraded: { min: 2, max: 2, sum: 10, n: 5 } });
        const rows = csvRowsOf([a, b], [], { basis: 'lot', sharedOnly: true, coverage: { sharedDays: 20 } });
        const at = (section) => rows.find((r) => r.section === section);
        expect(at('₹ figures')).toEqual({ section: '₹ figures', 'dep a': 'per lot', 'dep b': 'per lot' });
        expect(at('lots its trades were')).toMatchObject({ 'dep a': '1 lot', 'dep b': '2 lots' });
        expect(at('days counted')['dep a']).toBe('only the 20 days all of them traded');
        expect(at('results: Net P&L (per lot)')['dep b']).toBe(900);
        expect(at('results: Win rate')['dep b']).toBe(50);          // a share has no size
        const traded = csvRowsOf([a], [], { basis: 'traded', sharedOnly: false });
        expect(traded.find((r) => r.section === '₹ figures')['dep a']).toBe('as traded');
        expect(traded.find((r) => r.section === 'days counted')['dep a']).toBe('every day it traded');
        expect(traded.some((r) => /per lot/.test(r.section))).toBe(false);
    });
    it('diversification sentence by how far the combined drawdown sits below the sum', () => {
        expect(diversificationLine({ drawdownRatio: 0.95, maxDrawdown: -950, sumOfMemberDrawdowns: -1000 })).toMatch(/little diversification/);
        expect(diversificationLine({ drawdownRatio: 0.6, maxDrawdown: -600, sumOfMemberDrawdowns: -1000 })).toMatch(/Some diversification/);
        expect(diversificationLine({ drawdownRatio: 0.3, maxDrawdown: -300, sumOfMemberDrawdowns: -1000 })).toMatch(/did not coincide/);
        expect(diversificationLine({ drawdownRatio: null })).toBeNull();
    });
    it('hold, day and compact rupees', () => {
        expect(holdText(45)).toBe('45m');
        expect(holdText(135)).toBe('2h 15m');
        expect(holdText(2880)).toBe('2.0d');
        expect(holdText(null)).toBe('—');
        expect(shortDay('2026-11-02')).toBe('2 Nov');
        expect(compactRup(-125000)).toBe('-₹1.3L');
        expect(compactRup(2500)).toBe('₹2.5k');
        expect(compactRup(null)).toBe('—');
    });
});

describe('what the ₹ stand on (24-Dec-2026: 2 lots beside 1 lot read as twice the loss)', () => {
    const lots = (min, max = min, n = 20) => ({ min, max, sum: max * n, n });
    const one = dep('one', { trades: 62, net: 51153, lotsTraded: lots(1, 1, 62), asTraded: { net: 51153 } });
    const two = dep('two', { trades: 20, net: 14186, lotsTraded: lots(2), asTraded: { net: 28371 } });
    const cover = (over = {}) => ({ sharedDays: 20, anyDays: 62, from: '2026-11-23', to: '2026-12-21', members: [{ id: 'one', days: 62, trades: 62, sharedTrades: 20 }, { id: 'two', days: 20, trades: 20, sharedTrades: 20 }], ...over });
    const texts = (data, deps) => Object.fromEntries(basisNotes(data, deps).map((n) => [n.key, n]));

    it('per lot comes first, and exactly the rows that grow with the lots are for one lot', () => {
        expect(BASES[0].v).toBe('lot');
        expect(METRICS.filter((m) => isPerLot(m, 'lot')).map((m) => m.key))
            .toEqual(['net', 'perTrade', 'gap', 'avgWin', 'avgLoss', 'best', 'worst', 'dd', 'mae', 'charges', 'margin', 'open']);
        // ratios, counts and the credit (already per unit) read the same at any size
        expect(METRICS.filter((m) => isPerLot(m, 'traded') || isPerLot(m, undefined))).toEqual([]);
    });
    it('the label reads as a sentence: "Net P&L per lot", "Per trade, per lot"', () => {
        const label = (k) => { const m = METRICS.find((x) => x.key === k); return m.label + lotSuffix(m.label); };
        expect(['net', 'perTrade', 'gap', 'avgLoss', 'charges', 'margin'].map(label)).toEqual(['Net P&L per lot', 'Per trade, per lot', 'vs backtest, per trade, per lot', 'Average loss per lot', 'Charges per trade, per lot', 'Margin per structure, per lot']);
        expect(lotSuffix('vs backtest /trade')).toBe(', per lot');
    });
    it('the size as text: one size, a range when it was resized, nothing when none was saved', () => {
        expect(sizeText(lots(1))).toBe('1 lot');
        expect(sizeText(lots(2))).toBe('2 lots');
        expect(sizeText(lots(1, 3))).toBe('1–3 lots');
        expect(sizeText(null)).toBeNull();
        expect(sizeText({ min: null, max: null })).toBeNull();
    });
    it('per lot: names the rupees really booked by whoever traded more than one lot', () => {
        const n = texts({ basis: 'lot', coverage: cover() }, [one, two]);
        expect(n.size).toMatchObject({ tone: 'info', action: null });
        expect(n.size.text).toMatch(/Every ₹ is for 1 lot: each trade's amount ÷ the lots it traded\. As traded: dep two \+₹28,371 at 2 lots\./);
        expect(n.size.text).not.toMatch(/dep one/);
        expect(texts({ basis: 'lot' }, [one]).size.text).toMatch(/All of these trades were 1 lot/);
    });
    it('as traded: warns when the sizes differ and offers per lot; says nothing when they are the same', () => {
        const n = texts({ basis: 'traded' }, [one, two]);
        expect(n.size.tone).toBe('warning');
        expect(n.size.text).toMatch(/Different sizes: dep one 1 lot, dep two 2 lots\..*not like for like/);
        expect(n.size.action).toEqual({ label: 'Show per lot', set: { basis: 'lot' } });
        expect(texts({ basis: 'traded' }, [two]).size).toBeUndefined();
        // one deployment resized along the way is two sizes on its own
        expect(texts({ basis: 'traded' }, [dep('r', { lotsTraded: lots(1, 3) })]).size.text).toMatch(/dep r 1–3 lots/);
    });
    it('trades with no size saved are counted, not hidden', () => {
        const old = dep('old', { trades: 10, lotsTraded: lots(2, 2, 9), asTraded: { net: 100 } });
        expect(texts({ basis: 'lot' }, [old]).unsized).toMatchObject({ tone: 'warning', text: '1 trade has no size saved and counts as 1 lot.' });
        expect(texts({ basis: 'lot' }, [dep('none', { trades: 3, lotsTraded: null })]).unsized.text).toBe('3 trades have no size saved and count as 1 lot.');
    });
    it('different days: how many are shared, with the filter one click away', () => {
        const n = texts({ basis: 'lot', sharedOnly: false, coverage: cover() }, [one, two]);
        expect(n.days.text).toMatch(/both traded on 20 of 62 days/);
        expect(n.days.action).toEqual({ label: 'Count only the shared days', set: { sharedOnly: true } });
        // the same days: nothing to say
        expect(texts({ basis: 'lot', coverage: cover({ sharedDays: 62 }) }, [one, two]).days).toBeUndefined();
        // none shared: a filter would empty it, so it is not offered
        const none = texts({ basis: 'lot', coverage: cover({ sharedDays: 0, from: null, to: null }) }, [one, two]);
        expect(none.days.text).toMatch(/never closed a trade on the same day/);
        expect(none.days.action).toBeNull();
    });
    it('shared days only: how many, from when, and what was left out of whom', () => {
        const n = texts({ basis: 'lot', sharedOnly: true, coverage: cover() }, [one, two]);
        expect(n.days.text).toBe('Counting only the 20 days both traded (23 Nov – 21 Dec). Left out: 42 of the 62 trades of dep one.');
        expect(n.days.action).toEqual({ label: 'Count every day', set: { sharedOnly: false } });
        const single = texts({ basis: 'lot', sharedOnly: true, coverage: cover({ sharedDays: 1, from: '2026-12-21', to: '2026-12-21' }) }, [one, two]);
        expect(single.days.text).toMatch(/only the 1 day both traded \(21 Dec\)/);
        const empty = texts({ basis: 'lot', sharedOnly: true, coverage: cover({ sharedDays: 0, from: null, to: null }) }, [one, two]);
        expect(empty.days).toMatchObject({ tone: 'warning', action: { set: { sharedOnly: false } } });
        expect(empty.days.text).toMatch(/nothing is counted/);
    });
    it('three deployments are "all 3"; one alone, or one that never traded, has no days to share', () => {
        const three = cover({ members: ['one', 'two', 'c'].map((id) => ({ id, days: 20, trades: 20, sharedTrades: 20 })) });
        expect(texts({ basis: 'lot', coverage: three }, [one, two, dep('c')]).days.text).toMatch(/all 3 traded on 20 of 62 days/);
        const idle = cover({ members: [{ id: 'one', days: 62, trades: 62, sharedTrades: 62 }, { id: 'two', days: 0, trades: 0, sharedTrades: 0 }] });
        expect(texts({ basis: 'lot', coverage: idle }, [one]).days).toBeUndefined();
    });
    it('a backend from before the choice: says it ignores both, and offers no switch that does nothing', () => {
        const n = texts({ deployments: [] }, [one, two]);
        expect(n.old).toMatchObject({ tone: 'warning', action: null });
        expect(n.old.text).toMatch(/as traded, over every day/);
        expect(n.size.text).toMatch(/not like for like/);
        expect(n.size.action).toBeNull();
        expect(basisNotes(null, [])).toEqual([]);
    });
    it('comparable: exists, or traded in the window even when no shared day kept a trade of it', () => {
        const data = {
            deployments: [
                dep('live', { trades: 0 }, { found: true }),
                dep('deleted', { trades: 0 }, { found: false }),     // traded, but on none of the shared days
                dep('gone', { trades: 0 }, { found: false }),
                dep('extra', {}, { found: true }),
            ],
            coverage: { members: [{ id: 'deleted', trades: 7, sharedTrades: 0 }, { id: 'gone', trades: 0, sharedTrades: 0 }] },
        };
        expect(comparable(data, ['live', 'deleted', 'gone']).map((d) => d.id)).toEqual(['live', 'deleted']);
        expect(comparable(null, ['live'])).toEqual([]);
    });
});
