import DocLink from '../../DocLink.jsx';
import { candleRows, keptCandles } from './runCandles.js';

/** The candles a run stands on: each symbol's bars, what they lack, and the copy its next start reads. */
export default function RunCandles({ job }) {
    const rows = candleRows(job), kept = keptCandles(job);
    if (!rows.length) return null;
    return (
        <div className="mt-2 text-2xs text-fg-5" data-testid="run-candles">
            <span className="text-fg-3 font-medium">Candles</span> <DocLink to="multi-leg#auto-tab" />
            <ul className="space-y-0.5">
                {rows.map((r) => (
                    <li key={r.key}>
                        <span className="text-fg-4">{r.name}</span> · <span className="tabular-nums">{r.bars}</span> · {r.from}
                        {r.gap && <span className="text-warning"> · {r.gap}</span>}
                        {r.error && <span className="text-danger"> · {r.error}</span>}
                    </li>
                ))}
            </ul>
            {kept && ['running', 'paused', 'interrupted', 'error'].includes(job.status) && (
                <div>Kept on the server since {kept.when} ({kept.size}). If this run stops, its next start goes on with the same candles and downloads nothing. They are removed when it ends.</div>
            )}
        </div>
    );
}
