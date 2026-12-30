/**
 * The leg-stop buys' words and numbers. What must hold: every ₹ that compares strategies is for one lot; PAPER and LIVE
 * never meet; a strategy with too few buys is never called the best, and the best of losers is said to lose; a line keeps
 * its colour and letter whatever is hidden, sorted or added; a missing number is a dash, never ₹0.
 */
import { describe, it, expect } from 'vitest';
import {
    bestSentence, buysLine, compareRows, createWords, curveRows, endSteps, engineNotes, evidenceWords, exitOptions, firstSlots, isLegStopKey, leftOutWords, lotResults, MAX_LINES, openTotals, optionName, panelSummary,
    pfWords, settingsPatch, signalsToday, sortRows, splitDeployments, stateWord, strategyLabel, toggleSlot, toneLevel, windowWords,
} from './legStopFormat.js';
import { ENGINE, EOD15, M60, overview, results, RULE, strategy } from './legStop.fixture.js';

const many = (n, v) => Array.from({ length: n }, (_, i) => [`2026-12-${String(i + 1).padStart(2, '0')}`, v]);

describe('names', () => {
    it('an option, a state and a tone in words; an unknown one is shown as it is, never hidden', () => {
        expect(optionName('NSE:NIFTY26D2925650CE')).toBe('NIFTY 25650 CE');
        expect(optionName('BSE:SENSEX26DEC83000PE')).toBe('SENSEX 83000 PE');
        expect(optionName('X')).toBe('X');
        expect(optionName(null)).toBe('—');
        expect(stateWord('engine-stopped')).toBe('engine stopped');
        expect(stateWord('something-new')).toBe('something-new');
        expect(toneLevel('stop')).toBe('critical');
        expect(toneLevel('?')).toBe('info');
        expect(windowWords(30)).toBe('last 30 days');
        expect(windowWords(0)).toBe('since it began');
    });

    it('a strategy key reads as the server names it; every other key is left alone', () => {
        for (const t of RULE.triggers) { expect(strategyLabel(t.name)).toBe(t.label); expect(isLegStopKey(t.name)).toBe(true); }
        expect(strategyLabel('orb_breakout')).toBe('orb_breakout');
        expect(isLegStopKey('orb_breakout')).toBe(false);
        expect(strategyLabel(null)).toBe(null);
        expect(strategyLabel(undefined)).toBe(undefined);
    });

    it('what it buys says the lots and, where the lot size is known, the quantity', () => {
        expect(buysLine(strategy('a', { lots: 2 }))).toBe('Buys 2 lots (130) when a sold leg hits its stop and is bought back');
        expect(buysLine(strategy('a', { lotLimit: null }))).toBe('Buys 1 lot when a sold leg hits its stop and is bought back');
    });
});

describe('what stops every strategy from buying', () => {
    it('nothing to say when both engines run', () => { expect(engineNotes(ENGINE)).toEqual([]); expect(engineNotes(null)).toEqual([]); });
    it('engines off on this server: that one reason, not three', () => {
        const n = engineNotes({ ...ENGINE, off: true, running: false, sourceRunning: false });
        expect(n).toHaveLength(1);
        expect(n[0].text).toMatch(/switched off on this server/);
    });
    it('each engine stopped on its own; a halt says why and what lifts it', () => {
        expect(engineNotes({ ...ENGINE, running: false })[0].text).toMatch(/single-leg engine is stopped/);
        expect(engineNotes({ ...ENGINE, sourceRunning: false })[0].text).toMatch(/multi-leg engine is not running/);
        expect(engineNotes({ ...ENGINE, halted: true, haltReason: 'daily loss', haltActor: 'auto' })[0].text).toMatch(/\(daily loss\).*until the next trading day/);
        expect(engineNotes({ ...ENGINE, halted: true, haltActor: 'user' })[0].text).toMatch(/no reason given.*until you resume it/);
    });
});

describe('settings', () => {
    it('only what changed is sent, and nothing when nothing did', () => {
        const s = strategy('a');
        const same = { name: s.name, exit: EOD15, lots: 1, until: '15:00', waitS: 60 };
        expect(settingsPatch(s, same)).toEqual({});
        expect(settingsPatch(s, { ...same, exit: M60, lots: 3 })).toEqual({ exit: M60, lots: 3 });
    });
    it('the ways of selling offered are the rule\'s own grid', () => {
        const o = exitOptions(RULE.grid);
        expect(o.tp.map((x) => x.label)).toEqual(['+5%', '+10%', '+15%', '+20%', '+30%', '+50%', 'none']);
        expect(o.maxMin.at(-1)).toEqual({ v: null, label: 'none (to 15:10)' });
    });
});

describe('signals of today', () => {
    it('how many came, how many were bought, and how many were not', () => {
        expect(signalsToday({ today: { n: 0 } })).toBe('No signal today');
        expect(signalsToday(null)).toBe('No signal today');
        expect(signalsToday({ today: { n: 4, bought: 1, skipped: 2, failed: 1, waiting: 0 } })).toBe('4 signals today: 1 bought, 3 not bought');
        expect(signalsToday({ today: { n: 1, bought: 0, skipped: 0, failed: 0, waiting: 1 } })).toBe('1 signal today: 1 waiting');
    });
});

describe('results for one lot', () => {
    it('none is null, never zeros', () => {
        expect(lotResults(null)).toBe(null);
        expect(lotResults({ n: 0, noPnl: 2 })).toBe(null);
    });
    it('the fall, the worst day and the average are for one lot, whatever size it traded; what it booked is said apart', () => {
        const r = lotResults(results([['2026-12-21', 300], ['2026-12-22', -500], ['2026-12-23', 100]], { lots: 3 }));
        expect([r.n, r.days, r.total, r.booked]).toEqual([3, 3, -100, -300]);
        expect(r.drawdown).toBe(-500);
        expect(r.worstDay).toEqual({ day: '2026-12-22', net: -500 });
        expect(r.pf).toBeCloseTo(0.8);
    });
    it('a first losing day is a fall from ₹0', () => { expect(lotResults(results([['2026-12-21', -200], ['2026-12-22', 50]])).drawdown).toBe(-200); });
    it('no losing buy: the profit factor is ∞, and no worst day is made up', () => {
        const r = lotResults(results([['2026-12-21', 300]]));
        expect(pfWords(r.pf)).toBe('∞');
        expect(r.worstDay).toBe(null);
        expect(r.drawdown).toBe(0);
        expect(pfWords(null)).toBe('—');
    });
});

describe('the lists of candle strategies', () => {
    it('leave leg-stop buys out and say how many', () => {
        const orb = { _id: '1' }, buy = { _id: '2', link: { kind: 'leg-stop', trigger: 'stop' } };
        expect(splitDeployments([orb, buy, buy])).toEqual({ own: [orb], linked: 2 });
        expect(splitDeployments({ error: 'x' })).toEqual({ own: [], linked: 0 });
        expect(leftOutWords(0, 'x')).toBe(null);
        expect(leftOutWords(1, 'listed apart')).toBe('1 leg-stop buy is listed apart');
        expect(leftOutWords(2, 'listed apart')).toBe('2 leg-stop buys are listed apart');
    });
});

describe('open positions', () => {
    it('PAPER leg-stop buys are counted beside the account\'s total, never in it; a LIVE one is in it', () => {
        const link = { kind: 'leg-stop' };
        expect(openTotals([{ pnl: 100, mode: 'PAPER' }, { pnl: -40, mode: 'PAPER', link }, { pnl: 7, mode: 'LIVE', link }, { mode: 'PAPER', link }])).toEqual({ total: 107, paper: -40, n: 2 });
        expect(openTotals(null)).toEqual({ total: 0, paper: 0, n: 0 });
    });
});

describe('which one is better', () => {
    const good = strategy('good', { name: 'good', results: { PAPER: results(many(12, 200)), LIVE: null } });
    const bad = strategy('bad', { name: 'bad', results: { PAPER: results(many(12, -90)), LIVE: null } });
    const lucky = strategy('lucky', { name: 'lucky', results: { PAPER: results(many(2, 9000)), LIVE: null } });
    const none = strategy('none', { name: 'none' });

    it('best first, but a big average over two buys comes after those with enough, and those with none come last', () => {
        expect(sortRows(compareRows([none, lucky, bad, good], 'PAPER'), 'avg', 10).map((x) => x.id)).toEqual(['good', 'bad', 'lucky', 'none']);
    });
    it('steadiest ranks by the weaker half', () => {
        const uneven = strategy('uneven', { results: { PAPER: results([...many(6, 900), ...Array.from({ length: 6 }, (_, i) => [`2026-12-${i + 10}`, -100])]), LIVE: null } });
        const even = strategy('even', { results: { PAPER: results(many(12, 100)), LIVE: null } });
        const rows = compareRows([uneven, even], 'PAPER');
        expect(sortRows(rows, 'avg', 10)[0].id).toBe('uneven');
        expect(sortRows(rows, 'steady', 10)[0].id).toBe('even');
    });
    it('names the best only among those with enough buys, and says how many are not ranked', () => {
        const b = bestSentence(compareRows([lucky, good, bad], 'PAPER'), { minN: 10 });
        expect(b.tone).toBe('good');
        expect(b.text).toBe('Best so far: “good”, +₹200 a buy per lot over 12 buys. Both halves of its days made money. 1 other has under 10 buys and is not ranked.');
    });
    it('says it when only one half made money, when all lose, when it is too early and when there is nothing', () => {
        const half = strategy('half', { name: 'half', results: { PAPER: results([...many(6, 900), ...Array.from({ length: 6 }, (_, i) => [`2026-12-${i + 10}`, -100])]), LIVE: null } });
        expect(bestSentence(compareRows([half], 'PAPER')).text).toMatch(/Only one half of its days made money, so this can still be luck/);
        const worse = strategy('worse', { name: 'worse', results: { PAPER: results(many(12, -500)), LIVE: null } });
        const all = bestSentence(compareRows([bad, worse], 'PAPER'));
        expect(all.tone).toBe('critical');
        expect(all.text).toBe('Both with 10 or more buys lose money so far. The least bad is “bad”, -₹90 a buy per lot over 12 buys.');
        expect(bestSentence(compareRows([bad], 'PAPER')).text).toBe('The only one with 10 or more buys loses money so far: “bad”, -₹90 a buy per lot over 12 buys.');
        // “lucky” has 2 buys and is in profit: the sentence speaks only of those it ranks, never of “all of them”
        const third = strategy('third', { name: 'third', results: { PAPER: results(many(11, -300)), LIVE: null } });
        expect(bestSentence(compareRows([bad, worse, third, lucky], 'PAPER')).text)
            .toBe('All 3 with 10 or more buys lose money so far. The least bad is “bad”, -₹90 a buy per lot over 12 buys. 1 other has under 10 buys and is not ranked.');
        expect(bestSentence(compareRows([lucky], 'PAPER')).text).toMatch(/Too early to say which is better: the most any one has is 2 buys/);
        expect(bestSentence(compareRows([none], 'LIVE'), { mode: 'LIVE' }).text).toMatch(/No LIVE buy has closed/);
    });
    it('a mode reads that mode\'s buys only', () => {
        const both = strategy('both', { results: { PAPER: results(many(12, 200)), LIVE: results([['2026-12-21', -70]]) } });
        expect(compareRows([both], 'LIVE')[0].r.total).toBe(-70);
        expect(compareRows([both], 'PAPER')[0].r.total).toBe(2400);
    });
});

describe('the chart\'s lines', () => {
    const rows = (n, withResult = () => true) => compareRows(Array.from({ length: n }, (_, i) => strategy(`s${i}`, withResult(i) ? { results: { PAPER: results([['2026-12-21', 1]]), LIVE: null } } : {})), 'PAPER');
    it('a strategy\'s colour and letter is its place in the list, also for one that has no result yet', () => {
        expect(firstSlots(rows(3, (i) => i !== 1))).toEqual({ s0: 0, s2: 2 });
    });
    it('one past the sixth takes a place left free; never more than six', () => {
        expect(firstSlots(rows(8, (i) => i !== 1))).toEqual({ s0: 0, s2: 2, s3: 3, s4: 4, s5: 5, s6: 1 });
        expect(Object.keys(firstSlots(rows(9)))).toHaveLength(MAX_LINES);
    });
    it('hiding one repaints none; a new one takes the lowest free place; a seventh is refused', () => {
        const six = firstSlots(rows(6));
        const five = toggleSlot(six, 's2');
        expect(five).toEqual({ s0: 0, s1: 1, s3: 3, s4: 4, s5: 5 });
        expect(toggleSlot(five, 'new')).toEqual({ ...five, new: 2 });
        expect(toggleSlot(six, 'new')).toBe(six);
    });
    it('a running total starts at ₹0 the row before its first day, and stays level on a day it closed nothing', () => {
        const got = curveRows([
            { key: 'a', daily: [{ day: '2026-12-21', perLot: 100 }, { day: '2026-12-23', perLot: -30 }] },
            { key: 'b', daily: [{ day: '2026-12-22', perLot: 50 }] },
        ]);
        expect(got.map((r) => [r.label, r.a, r.b])).toEqual([['start', 0, undefined], ['21/12', 100, 0], ['22/12', 100, 50], ['23/12', 70, 50]]);
        expect(curveRows([{ key: 'a', daily: [] }])).toEqual([]);
    });
    it('letters of lines that end close together stand side by side', () => {
        const r = [{ a: 0, b: 0, c: 0 }, { a: 100, b: 98, c: -100 }];
        expect(endSteps(r, ['a', 'b', 'c'])).toEqual({ a: 0, b: 1, c: 0 });
    });
});

describe('evidence and creating', () => {
    it('no buys is no evidence; the halves and the no-trigger control are said when they are known', () => {
        expect(evidenceWords(null)).toBe(null);
        expect(evidenceWords({ n: 0 })).toBe(null);
        const w = evidenceWords({ n: 739, avg: 307, win: 0.47, A: { n: 1, avg: 551 }, B: { n: 1, avg: 136 }, control: 12 });
        expect(w).toEqual({ avg: 307, head: 'a buy, 47% win, 739 buys', tail: '1st half +₹551, 2nd half +₹136; buying with no trigger +₹12' });
        expect(evidenceWords({ n: 3, avg: 1, win: 0, A: { n: 0 }, B: { n: 3, avg: 1 }, control: null }).tail).toBe(null);
    });
    it('what was created and what was refused, in the server\'s words', () => {
        expect(createWords({ created: [{}, {}], refused: [] })).toEqual({ ok: true, text: 'Created 2 leg-stop buys on PAPER', refused: [] });
        expect(createWords({ created: [], refused: [{ trigger: 'x1.4', why: 'it would never buy' }] }).text).toBe('Nothing was created: it would never buy');
        expect(createWords({ error: 'pick a source' }).text).toBe('Nothing was created: pick a source');
    });
    it('the folded panel says how many, how many are on, LIVE, holding and signalled today', () => {
        expect(panelSummary(null)).toBe(null);
        expect(panelSummary(overview())).toMatch(/^None yet/);
        const o = overview({ strategies: [strategy('a', { mode: 'LIVE', open: [{}] }), strategy('b', { isActive: false, signals: { today: { n: 2 } } })] });
        expect(panelSummary(o)).toBe('2 strategies, 1 on · 1 LIVE · holding 1 option · 2 signals today');
    });
});
