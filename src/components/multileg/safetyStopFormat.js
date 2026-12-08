/**
 * The broker safety stop's switch on a LIVE Deploy card (4-Dec-2026, user: "can we remove and apply
 * from the frontend?"). The state comes from the server (`dep.safetyStop`, backend
 * logic/multileg/safetyStop.js, the rule the engine and the entry gate use); these only word it.
 */
import { inr } from '../viz/tokens';

/** 2 → "2×", 2.5 → "2.5×" */
export const times = (v) => `${Number(Number(v).toFixed(2))}×`;

/** The card's chip. */
export function chipText(ss) {
    return ss.enabled ? `🛡 Fyers stop ${times(ss.mult)}` : '🛡 Fyers stop off';
}

/** Where it stands now, in a sentence. */
export function stateLine(ss) {
    if (!ss.enabled) return 'Off: no stop-loss order rests at Fyers for this deployment. The app\'s own stops still run while the app is up.';
    const where = `${times(ss.mult)} the leg's entry price${ss.multSet ? '' : ' (the default)'}`;
    const above = ss.legStopX ? `, above the app's own ${times(ss.legStopX)} leg stop` : '';
    return `On: a stop-loss order rests at Fyers on each sold leg, at ${where}${above}.`;
}

/**
 * The cash side, from the LIVE capital row (GET /multileg/live-capital): what Fyers holds for the stops
 * now, or — switched off — what they would hold. null when the row or its figure is not there.
 */
export function holdLine(row, enabled) {
    if (!row) return null;
    if (enabled) {
        if (row.stopHold == null) return null;
        const when = row.stopHoldSource === 'armed' ? 'now' : 'at today\'s prices (estimate)';
        return `Fyers holds ${inr(row.stopHold)} in cash for these stops ${when}, on top of the margin. Turned off, that cash is free for other strategies.`;
    }
    if (row.stopHoldIfOn == null) return null;
    return `Turned on, Fyers would hold about ${inr(row.stopHoldIfOn)} in cash for these stops at today's prices, on top of the margin.`;
}

/** What turning it off means. */
export const OFF_RISK = 'With it off, nothing protects the sold legs at Fyers while the server or the app is down: if that happens, close them yourself in the Fyers app. While the app is up its own stops keep running: the leg stop, the whole-position stop, the square-off and the every-second stop check.';

/** A quick check of the multiple box before asking the server (which has the last word). '' = the default. */
export function multProblem(text, legStopX) {
    const t = String(text ?? '').trim();
    if (t === '') return null;
    const m = Number(t);
    if (!Number.isFinite(m) || m <= 1) return 'The multiple must be a number above 1.';
    if (legStopX && m <= legStopX) return `It must sit above the app's ${times(legStopX)} leg stop, or Fyers would fire before the app does.`;
    return null;
}
