/**
 * stopAnatomyFormat — the words of "Leg stops: whipsaw or trend" (pure; tested).
 *
 * A stop's money is read from its SIGN, never from its name: a price back under the stop for one second makes it a
 * whipsaw, and many of those ran on afterwards, so a whipsaw stop can SAVE money (backend logic/multileg/stopAnatomy.js).
 */
import { inr } from '../viz/tokens.js';

/** + = those stops saved money, − = they cost it. */
export const did = (v) => (Number(v) > 0 ? `saved ${inr(v, { dp: 0 })}` : Number(v) < 0 ? `cost ${inr(Math.abs(Number(v)), { dp: 0 })}` : 'changed nothing');

/** The panel's sentence, in parts so each amount can wear its colour: [{ text } | { text, v }]. */
export function anatomyWords(t, whipsawMin = 30) {
    const those = (n) => (n === 1 ? 'that stop' : 'those stops');
    const part = (n, what) => (n ? [{ text: `${what}: ${those(n)} ` }] : [{ text: `${what}` }]);
    return [
        ...part(t.whipsaws, `${t.whipsaws} of ${t.judged} stops ${t.whipsaws === 1 ? 'was a whipsaw' : 'were whipsaws'} (back under the stop within ${whipsawMin} min, if only for a second)`),
        ...(t.whipsaws ? [{ text: did(t.whipsawCost), v: t.whipsawCost }] : []),
        { text: '. ' },
        ...part(t.trends, `${t.trends} ${t.trends === 1 ? 'was a trend' : 'were trends'} (not back within ${whipsawMin} min)`),
        ...(t.trends ? [{ text: did(t.trendSaved), v: t.trendSaved }] : []),
        { text: '. Net, the stops ' }, { text: did(t.net), v: t.net }, { text: ' against holding those legs until the strategy closed.' },
    ];
}

/** Said when the names mislead: whipsaw stops that saved money, or trend stops that cost it. */
export function anatomyNote(t) {
    if (t.whipsaws && t.whipsawCost > 0) return 'A whipsaw stop can still save money: the price dipped back for a moment, then ran on.';
    if (t.trends && t.trendSaved < 0) return 'A trend stop can still cost money: the price came back later in the day, before the strategy closed.';
    return null;
}

/** How long until it first traded back under the stop: '6 s', '4 min', 'never back'. */
export function backAfter(r) {
    if (r.secondsPast == null) return r.cameBack === false ? 'never back' : '—';
    return r.secondsPast < 90 ? `${r.secondsPast} s` : `${Math.round(r.secondsPast / 60)} min`;
}

/** The one multi-leg strategy these stops belong to, or null (none, or several). */
export function onlySource(rows) {
    const ids = [...new Set((rows || []).map((r) => r.deploymentId).filter(Boolean).map(String))];
    return ids.length === 1 ? ids[0] : null;
}
