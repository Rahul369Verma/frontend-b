/**
 * How far an Auto champion's record can be trusted (backend logic/multileg/championEvidence.js):
 * ranges by day, the deflated Sharpe after the run's trials, walk-forward selection, its neighbours,
 * and net by kind of day. One line of verdicts; the numbers fold out.
 */
const inr = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : `₹${Math.round(Number(v)).toLocaleString('en-IN')}`);

function Chip({ tone, children, title, testId }) {
    const cls = tone === 'bad' ? 'text-danger border-red-800/50 bg-red-950/20' : tone === 'warn' ? 'text-warning border-amber-800/50 bg-amber-950/20' : tone === 'good' ? 'text-success border-emerald-800/50 bg-emerald-950/20' : 'text-fg-4 border-line bg-slate-800/30';
    return <span className={`inline-block text-3xs px-1.5 py-0.5 rounded border mr-1 mb-1 ${cls}`} title={title} data-testid={testId}>{children}</span>;
}

export default function ChampionEvidence({ evidence: ev, preStabilityRank = null }) {
    if (!ev) return null;
    if (ev.error) return <div className="text-2xs mb-1 text-warning" data-testid="champion-evidence">Evidence could not be worked out: {ev.error}</div>;
    const r = ev.ranges, d = ev.deflated, w = ev.walkForward, s = ev.stability, b = ev.buckets;
    return (
        <div className="mb-2" data-testid="champion-evidence">
            <div className="flex flex-wrap">
                {r && (r.ok
                    ? <Chip tone={r.crossesZero ? 'bad' : 'good'} testId="evidence-range" title={`Its ${r.days} trading days resampled ${r.draws} times: the 5th–95th percentile of the net. ${Math.round(100 * r.probLoss)}% of the draws lost.`}>
                        {r.crossesZero ? '✗' : '✓'} range {inr(r.net.p5)} → {inr(r.net.p95)}
                    </Chip>
                    : <Chip title={r.reason}>range —</Chip>)}
                {d && (d.ok
                    ? <Chip tone={d.verdict === 'survives' ? 'good' : d.verdict === 'weak' ? 'warn' : 'bad'} testId="evidence-deflated"
                        title={`Deflated Sharpe: the chance its daily Sharpe (${d.sharpeAnnual}/yr) beats the best a skill-less strategy shows after ${d.trials.toLocaleString('en-IN')} combinations (${d.dsr})${d.dsrLow != null ? ` or ${d.trialsLow.toLocaleString('en-IN')} distinct strategies (${d.dsrLow})` : ''}. 0.95 clears; under 0.5 is luck.`}>
                        {d.verdict === 'survives' ? '✓ beats luck' : d.verdict === 'weak' ? '~ weakly above luck' : '✗ luck-level'} ({d.dsr}{d.dsrLow != null ? `–${d.dsrLow}` : ''})
                    </Chip>
                    : <Chip title={d.reason}>deflated —</Chip>)}
                {w && (w.ok
                    ? <Chip tone={w.net > 0 ? 'good' : 'bad'} testId="evidence-walkforward"
                        title={`Every ${w.testDays} sessions, the best of ${w.candidates} candidates (its symbol's finalists and this champion's neighbours) over the previous ${w.trainDays} was booked for the next ${w.testDays}: ${w.positiveSteps} of ${w.steps} steps made money; this champion was picked ${w.pickedChampion} times. Over the same span the champion alone made ${inr(w.championSameSpan)}. Only the pick walks forward — each candidate's settings were chosen on the whole range.`}>
                        {w.net > 0 ? '✓' : '✗'} walk-forward {inr(w.net)}
                    </Chip>
                    : <Chip title={w.reason}>walk-forward —</Chip>)}
                {s && (s.ok
                    ? <Chip tone={s.verdict === 'stable' ? 'good' : s.verdict === 'isolated' ? 'bad' : 'warn'} testId="evidence-stability"
                        title={`Neighbours: ${s.neighbours.map((n) => `${n.label} ${inr(n.net)}`).join(' · ')}. Median of it and them ${inr(s.medianNet)}.`}>
                        {s.verdict === 'stable' ? '✓ neighbours hold' : s.verdict === 'isolated' ? '✗ isolated peak' : '~ neighbours mixed'}
                    </Chip>
                    : <Chip title={s.reason}>neighbours —</Chip>)}
                {b && !b.error && (b.concentrated
                    ? <Chip tone="bad" testId="evidence-buckets" title={`${b.concentrated.dimLabel}: ${inr(b.concentrated.net)} on ${b.concentrated.days} of ${b.concentrated.of} days; the rest ${inr(b.concentrated.rest)}.`}>✗ earns it on {b.concentrated.label.toLowerCase()}</Chip>
                    : <Chip tone="good" testId="evidence-buckets" title="No single kind of day (expiry, gap, event, shape, VIX) of a minority of days carries the whole profit.">✓ spread over day kinds</Chip>)}
            </div>
            {preStabilityRank && s && s.verdict === 'isolated' && <div className="text-3xs text-fg-5">Moved below the champions whose neighbours hold (was #{preStabilityRank}).</div>}
            <details className="text-2xs text-fg-4">
                <summary className="cursor-pointer text-fg-5">Evidence in numbers</summary>
                {r && r.ok && <div className="mt-1">Resampled by day ({r.days} days × {r.draws}): net {inr(r.net.p5)} / {inr(r.net.p50)} / {inr(r.net.p95)} (5th / median / 95th); profit factor {r.pf.p5} / {r.pf.p50} / {r.pf.p95}; worst drawdown {inr(r.maxDD.p5)} / {inr(r.maxDD.p50)} / {inr(r.maxDD.p95)}; {Math.round(100 * r.probLoss)}% of draws lost.</div>}
                {d && d.ok && <div className="mt-1">Daily Sharpe {d.sharpeDaily} ({d.sharpeAnnual}/yr), skew {d.skew}, kurtosis {d.kurtosis}. Luck's best after {d.trials.toLocaleString('en-IN')} combinations: {d.benchmarkDaily}{d.trialsLow != null ? `; after ${d.trialsLow.toLocaleString('en-IN')} distinct strategies: ${d.benchmarkDailyLow}` : ''}. One trial: {d.psr}.</div>}
                {w && w.ok && <div className="mt-1">Walk-forward {w.from} → {w.to}: {w.steps} steps of {w.testDays} sessions, look-back {w.trainDays}; {w.positiveSteps} made money; picked this champion {w.pickedChampion}×. Last picks: {w.detail.slice(-6).map((x) => `${x.from} ${x.picked} ${inr(x.net)}`).join(' · ')}</div>}
                {b && b.dims && Object.entries(b.dims).map(([k, dim]) => (
                    <div key={k} className="mt-1"><span className="text-fg-3">{dim.label}</span> <span className="text-fg-5">({dim.known})</span>: {dim.rows.map((x) => `${x.label} ${inr(x.net)} (${x.days}d)`).join(' · ')}</div>
                ))}
                {b && b.dims && b.dims.event && /EIA/.test(JSON.stringify(b.dims.event.rows)) && <div className="mt-1 text-fg-5">EIA days follow the weekday rule (crude Wednesday, gas Thursday, 10:30 ET); a US holiday's one-day shift is not modelled.</div>}
            </details>
        </div>
    );
}
