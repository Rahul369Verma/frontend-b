/**
 * ChampionExpiryCheck — an Auto champion that picked an EXPIRY-DAY entry time (user, 5-Dec-2026: "Auto can search
 * the expiry-day time; a pick is checked on recorded data and trialled on a PAPER twin first").
 *   1. Check on the recorded quotes: the champion's own settings replayed on every recorded day at its expiry-day
 *      pair and its every-day pair, compared on expiry days (a Research experiment, re-run weekly — backend
 *      logic/multileg/autoExpiryCheck.js). Auto chose it on modelled option prices, least reliable on expiry days.
 *   2. Trial on PAPER: the expiry-day time on the PAPER twin of a LIVE deployment that runs the same structure on
 *      the same index (PaperTrial), once the check has run. Nothing here changes a LIVE deployment.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { Spinner } from '../viz/primitives';
import { VerdictBadge } from './ResearchTab.jsx';
import PaperTrial from './PaperTrial.jsx';
import { checkLines, championTrialSet, championExpiryTime, liveFor } from './paperTrialFormat.js';

const shortSym = (s) => String(s || '').replace(/^[A-Z]+:/, '').replace('-INDEX', '');
const btn = 'px-2.5 py-1 rounded border border-line text-2xs text-fg-3 hover:text-fg disabled:opacity-40';

/**
 * @param champion     the champion card's row
 * @param rank         1-based
 * @param check        its check (useExpiryChecks().checks[rank]) or undefined
 * @param ask          { busy, why } of its last "Check" click
 * @param onRun        (rank) → starts the check
 * @param deployments  every deployment's name, mode, structure and index (lite)
 */
export default function ChampionExpiryCheck({ champion: ch, rank, check, ask = {}, onRun, deployments = [], deploymentsLoaded = true }) {
    const entry = championExpiryTime(ch);
    if (!entry) return null;
    const sp = ch.structure_params || {};
    const everyDay = sp.entry_time || '09:20';
    const lines = checkLines(check);
    const running = !!check?.running;
    const progress = check?.live?.progress;
    const lives = liveFor(deployments, ch);
    const checked = !!check && !running && check.verdict && check.verdict !== 'error';
    return (
        <div className="mb-2 rounded border border-line bg-slate-800/30 p-2 text-2xs space-y-1.5" data-testid="champion-expiry">
            <div className="text-fg-2">
                <span className="font-semibold">Expiry days: enters at {entry}</span>
                {sp.expiry_square_off ? `, squares off at ${sp.expiry_square_off}` : ''} (other days {everyDay}).
            </div>
            <div className="text-fg-5">
                Auto chose this on modelled option prices, which are least reliable on expiry days. Check it on the recorded quotes,
                then trial it on PAPER. Nothing here changes a deployment.
            </div>

            {ch.signal_strategy ? (
                <div className="text-fg-4">The recorded check replays clock entries only: this champion enters on a signal ({ch.signal_strategy}).</div>
            ) : (
                <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={btn} disabled={ask.busy || running} onClick={() => onRun(rank)}
                        title="Replays this champion's own settings on every recorded day at both times and compares them on expiry days. A Research experiment: it re-runs every Saturday.">
                        {running ? 'Checking…' : check ? 'Check again' : 'Check on the recorded quotes'}
                    </button>
                    {check && <VerdictBadge verdict={check.verdict} />}
                    {running && <Spinner size="xs" label={`Replaying every recorded day${progress?.total ? ` ${progress.done || 0}/${progress.total}` : ''}…`} />}
                </div>
            )}
            {ask.why && <div className="text-danger" role="alert">{ask.why}</div>}
            {check && !running && check.verdict === 'error' && <div className="text-danger">The check failed: {check.why}</div>}
            {lines && (
                <div className="space-y-0.5" data-testid="champion-expiry-result">
                    {lines.recorded && <div className="text-fg-3">{lines.recorded}</div>}
                    {lines.judged && <div className="text-fg-4">{lines.judged} {check.verdict === 'too early' ? '' : check.why}</div>}
                    {lines.warn && <div className="text-warning">{lines.warn}</div>}
                    <div className="text-fg-5">Re-checked every Saturday on the new expiry days: <Link to="/multi-leg?tab=research" className="text-primary-ink hover:underline">Research tab</Link>.</div>
                </div>
            )}

            {!ch.signal_strategy && (
                <div className="pt-1 border-t border-line-0 space-y-1.5">
                    <div className="text-fg-4 font-semibold">Trial on PAPER</div>
                    {!deploymentsLoaded ? <Spinner size="xs" label="Loading the deployments…" />
                        : lives.length === 0 ? (
                            <div className="text-fg-5">
                                No LIVE deployment runs {ch.name || ch.template} on {shortSym(ch.symbol)}. To trial the whole champion, save it as a strategy and deploy it:
                                a new deployment trades on PAPER until the Go-Live gates pass.
                            </div>
                        ) : lives.map((d) => (
                            <div key={d._id} className="space-y-1">
                                <div className="text-fg-5">The check replayed the champion&apos;s settings; {d.name} keeps its own (its own check: Results → entry and exit times → Expiry days).</div>
                                <PaperTrial liveId={d._id} liveName={d.name} set={championTrialSet(sp)}
                                    label={`Trial ${entry} on ${d.name}'s PAPER twin`}
                                    blockedWhy={checked ? null : 'Check it on the recorded quotes first.'} />
                            </div>
                        ))}
                </div>
            )}
        </div>
    );
}
