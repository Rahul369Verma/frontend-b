/** The words of "Leg stops: whipsaw or trend": they follow the money, never the name of the stop. */
import { describe, it, expect } from 'vitest';
import { anatomyNote, anatomyWords, backAfter, did, onlySource } from './stopAnatomyFormat.js';

const say = (t, min) => anatomyWords(t, min).map((w) => w.text).join('');

describe('leg stops: the words', () => {
    it('a whipsaw stop that saved money is said to have saved it (17 LIVE stops of a real month)', () => {
        const t = { judged: 17, whipsaws: 13, whipsawCost: 10948, trends: 4, trendSaved: 51136, net: 62084 };
        expect(say(t, 30)).toBe('13 of 17 stops were whipsaws (back under the stop within 30 min, if only for a second): those stops saved ₹10,948. 4 were trends (not back within 30 min): those stops saved ₹51,136. Net, the stops saved ₹62,084 against holding those legs until the strategy closed.');
        expect(anatomyNote(t)).toMatch(/whipsaw stop can still save money/);
    });
    it('the usual case, and the amounts carry their sign for the colour', () => {
        const t = { judged: 3, whipsaws: 2, whipsawCost: -900, trends: 1, trendSaved: 400, net: -500 };
        expect(say(t)).toMatch(/those stops cost ₹900\. 1 was a trend .*: that stop saved ₹400\. Net, the stops cost ₹500 against/);
        expect(anatomyWords(t).filter((w) => w.v !== undefined).map((w) => w.v)).toEqual([-900, 400, -500]);
        expect(anatomyNote(t)).toBeNull();
    });
    it('none of one kind claims nothing about its money', () => {
        const t = { judged: 1, whipsaws: 0, whipsawCost: 0, trends: 1, trendSaved: -50, net: -50 };
        expect(say(t)).toMatch(/^0 of 1 stops were whipsaws \([^)]*\)\. 1 was a trend/);
        expect(say(t)).toMatch(/that stop cost ₹50\./);
        expect(anatomyNote(t)).toMatch(/trend stop can still cost money/);
        expect(did(0)).toBe('changed nothing');
    });
    it('the time to come back, in the unit a person reads', () => {
        expect([backAfter({ secondsPast: 0 }), backAfter({ secondsPast: 89 }), backAfter({ secondsPast: 280 }), backAfter({ secondsPast: null, cameBack: false }), backAfter({ secondsPast: null })])
            .toEqual(['0 s', '89 s', '5 min', 'never back', '—']);
    });
    it('names the strategy only when every stop is its own', () => {
        expect(onlySource([{ deploymentId: 'a' }, { deploymentId: 'a' }])).toBe('a');
        expect(onlySource([{ deploymentId: 'a' }, { deploymentId: 'b' }])).toBeNull();
        expect(onlySource([])).toBeNull();
        expect(onlySource(undefined)).toBeNull();
    });
});
