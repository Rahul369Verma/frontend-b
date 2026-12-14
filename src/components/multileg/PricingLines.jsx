/**
 * The model's pricing, one line each, never silent — shown with a backtest result and on each
 * Auto champion: which vol priced the premiums (pricing.iv: the vol index × the measured ratio, or
 * the realised proxy and why; the smile, or one vol for every strike and why), and what was
 * checked INSIDE bars (pricing.intrabar).
 */
import React from 'react';

const fmt = (n) => (n == null || !Number.isFinite(Number(n))) ? '—' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 });

/**
 * Which vol priced a MODEL run's premiums (the kernel's pricing.iv): the published index × the
 * measured ratio, or the realised proxy and why — one line, never silent.
 */
export function IvSourceLine({ iv, intrabar = null, testId = 'pricing-iv', className = '' }) {
    if (!iv) return null;
    // strikes away from the money: the measured smile, or one vol for every strike and why
    const smile = iv.smile ? ' · strikes on the measured smile' : iv.smileWhy ? ` · one vol for every strike (${iv.smileWhy})` : '';
    const ib = intrabar ? <IntrabarLine ib={intrabar} /> : null;
    if (iv.source === 'index') {
        const gaps = [
            iv.entries?.realised ? `${iv.entries.realised} ${iv.entries.realised === 1 ? 'entry' : 'entries'} on realised vol (no reading then)` : null,
            iv.carriedMarks ? `${fmt(iv.carriedMarks)} of ${fmt(iv.marks)} marks kept the last IV` : null,
        ].filter(Boolean);
        return (
            <div className={className} data-testid={testId} title={[...(iv.ratioBasis || []), iv.smile].filter(Boolean).join(' · ') || undefined}>
                ● Vol: {iv.label} × measured ratio{iv.kinds ? ` — ${iv.kinds.intraday || 0} entries on the intraday reading, ${iv.kinds.prev_close || 0} on the previous close` : ''}{gaps.length ? ` · ${gaps.join(' · ')}` : ''}{smile}
                {ib}
            </div>
        );
    }
    return (
        <div className={className} data-testid={testId} title={[iv.realisedMult, iv.smile].filter(Boolean).join(' · ') || undefined}>
            ○ Vol: realised proxy{iv.realisedMult ? ' × a multiplier measured on real straddles' : ''} — {iv.why}{smile}
            {ib}
        </div>
    );
}

/** What the backtest found INSIDE bars (pricing.intrabar): stops the closes alone would have missed — or that it looked at closes only. */
export function IntrabarLine({ ib }) {
    if (!ib) return null;
    if (!ib.on) return <div data-testid="pricing-intrabar">○ Stops at bar closes only (intrabar_stops: close) — a stop touched and left inside a bar is missed</div>;
    const exits = (ib.exits?.open || 0) + (ib.exits?.adverse || 0) + (ib.exits?.favourable || 0);
    const legs = (ib.legStops?.open || 0) + (ib.legStops?.adverse || 0);
    return (
        <div data-testid="pricing-intrabar" title={`Each bar's open (a gap), then its high and low (the worst first), then the take-profit. ${fmt(ib.probedBars)} bars probed, ${fmt(ib.gapChecks)} gap checks${ib.noRange ? `, ${fmt(ib.noRange)} bars with no high/low` : ''}. ${ib.minuteBars ? `${fmt(ib.minuteBars)} bars walked minute by minute (their 1-minute bars, in order)${ib.rangeBars ? `; ${fmt(ib.rangeBars)} with no agreeing minutes read as one range` : ''}` : 'No 1-minute bars reached this run: a bar that touched both a stop and the take-profit is booked as the stop'}. A stop fills past its level by what live's stops paid since its 1-second watch — more for a fast option (expiry days, cheap strikes) — plus the half-spread${ib.overshootMeasuredHere ? '' : '. That speed→overshoot rule was measured on Indian index options; here it runs on this venue\'s own option speeds and spreads'}.`}>
            ● Stops checked inside bars: {exits} exit{exits === 1 ? '' : 's'} ({ib.exits?.open || 0} at a gap, {ib.exits?.adverse || 0} stop{ib.exits?.adverse === 1 ? '' : 's'}, {ib.exits?.favourable || 0} take-profit{ib.exits?.favourable === 1 ? '' : 's'}) and {legs} leg stop{legs === 1 ? '' : 's'}{ib.stopFills ? ` · fills ${ib.stopOvershootPct}% past the stop on average (by each option's speed)` : ''}
        </div>
    );
}
