import { Segmented } from '../../viz/primitives';
import { stageText, leftOutTexts } from './autoSearchModel.js';

const inr = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : `₹${Math.round(Number(v)).toLocaleString('en-IN')}`);
const tone = (v) => (v > 0 ? 'text-success' : v < 0 ? 'text-danger' : 'text-fg-5');

/** What each step tested, how much it left out, and what could not be searched. */
export function AutoStages({ result, nameOf, shortSym = (s) => s }) {
    const left = leftOutTexts(result.stages, nameOf, shortSym);
    return (
        <div className="mt-2 text-fg-5" data-testid="auto-stages">
            <div>{result.stages.map(stageText).join(' · ')}{` · total ${Number(result.totalCombos || 0).toLocaleString('en-IN')} backtests`}</div>
            {result.search?.mode && result.search.mode !== 'full' && <div className="mt-1">What a guided search leaves out still counts in the luck check of each finalist.</div>}
            {(result.windows?.notFor || []).map((x) => <div key={x.symbol} className="mt-1 text-warning">{shortSym(x.symbol)}: {x.why}</div>)}
            {left.map((t) => <div key={t} className="mt-1 text-warning">{t}</div>)}
        </div>
    );
}

/** Which day window's finalists to show, with how many each has. */
export function WindowFilter({ windows, value, onChange }) {
    const total = windows.reduce((a, x) => a + x.n, 0);
    return (
        <div className="flex flex-wrap items-center gap-2 text-2xs text-fg-4" data-testid="auto-window-filter">
            <span>Days to expiry</span>
            <Segmented value={value} onChange={onChange} size="sm"
                options={[{ v: '', label: `All (${total})` }, ...windows.map((x) => ({ v: x.w, label: `${x.label} (${x.n})` }))]} />
            {windows.filter((x) => !x.n).map((x) => <span key={x.w} className="text-fg-5">No finalist for {x.label}.</span>)}
        </div>
    );
}

/** A finalist's record by trading days to expiry; the days that lost in training can be left out of its settings. */
export function ChampionDays({ days, onLoadWithout }) {
    if (!days?.rows?.length) return null;
    const { rows, skip } = days;
    return (
        <details className="mb-2 text-2xs text-fg-4" data-testid="champion-days">
            <summary className="cursor-pointer text-fg-5">
                By days to expiry{skip ? <span className="text-warning"> · {skip.days.length} kind{skip.days.length === 1 ? '' : 's'} of day lost in training</span> : ''}
            </summary>
            <table className="w-full mt-1 text-3xs">
                <thead><tr className="text-fg-5 text-left"><th className="font-normal">Entered</th><th className="font-normal text-right">Trades</th><th className="font-normal text-right">Net</th><th className="font-normal text-right">Training</th><th className="font-normal text-right">Validation</th></tr></thead>
                <tbody>
                    {rows.map((r) => (
                        <tr key={r.days} className="border-t border-line-0">
                            <td>{r.label}{r.lostInTraining && <span className="text-danger" title={`Lost over its ${r.train.n} training trades`}> ✗</span>}</td>
                            <td className="text-right">{r.n}</td>
                            <td className={`text-right ${tone(r.net)}`}>{inr(r.net)}</td>
                            <td className={`text-right ${tone(r.train.net)}`}>{inr(r.train.net)}</td>
                            <td className={`text-right ${r.val ? tone(r.val.net) : 'text-fg-5'}`}>{r.val ? inr(r.val.net) : '—'}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            {days.unknown > 0 && <div className="mt-1 text-fg-5">{days.unknown} trade{days.unknown === 1 ? '' : 's'} without a known expiry left out.</div>}
            {skip && (
                <div className="mt-1.5">
                    Without the days that lost in training, the validation part would have made <span className={tone(skip.valNetWithout)}>{inr(skip.valNetWithout)}</span> instead of {inr(skip.valNet)} ({skip.valTradesSkipped} trade{skip.valTradesSkipped === 1 ? '' : 's'} fewer).
                    <button type="button" onClick={onLoadWithout} className="block mt-1 px-2 py-1 rounded border border-line text-fg-3 hover:text-fg">Load without those days → Backtest</button>
                </div>
            )}
        </details>
    );
}
