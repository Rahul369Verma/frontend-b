/**
 * Small pieces the leg-stop buys pages share: the on/off switch, the way-of-selling picker, what past data and the
 * paper test said, and the list of signals.
 */
import React from 'react';
import { Chip, DataTable, StatusBadge } from '../../viz/primitives';
import { inr, istDateTime, istTime, pnlTone, premium } from '../../viz/tokens.js';
import { keyOfParts, partsOfKey, verdictTone } from '../../multileg/legStopFollowFormat.js';
import { evidenceWords, exitOptions, optionName, periodWords, SIGNAL_STATUS } from './legStopFormat.js';

export const BTN = 'inline-flex items-center gap-1 px-2 py-1 rounded border border-line-2 bg-card-2 text-2xs text-fg-3 hover:text-fg disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
export const BTN_MAIN = 'inline-flex items-center gap-1 px-3 py-1.5 rounded bg-primary text-on-primary text-xs font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
export const FIELD = 'bg-slate-800 border border-line rounded px-1.5 py-1 text-xs text-fg-2 disabled:opacity-60';

export function Money({ v, dp = 0, sign = true, className = '' }) {
    if (v == null || !Number.isFinite(Number(v))) return <span className="text-fg-5">—</span>;
    return <span className={`tabular-nums ${pnlTone(v)} ${className}`}>{inr(v, { sign, dp })}</span>;
}

/** A real switch: keyboard, announced state, named by `label`. */
export function Switch({ on, onChange, disabled = false, label, title, danger = false }) {
    return (
        <button type="button" role="switch" aria-checked={!!on} aria-label={label} title={title} disabled={disabled} onClick={() => onChange(!on)}
            className={`w-9 h-5 shrink-0 rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 ${on ? (danger ? 'bg-danger-fill' : 'bg-success') : 'bg-slate-600'}`}>
            <span className={`block w-4 h-4 bg-white border border-gray-300 rounded-full transition-transform motion-reduce:transition-none ${on ? 'translate-x-4' : 'translate-x-0'}`} />
        </button>
    );
}

/** Target, stop and time limit: the choices the study has numbers for (the server's grid). */
export function ExitPicker({ value, grid, onChange, disabled = false, name = '' }) {
    const parts = partsOfKey(value);
    const opts = exitOptions(grid);
    const set = (k, v) => onChange(keyOfParts({ ...parts, [k]: v === '' ? null : Number(v) }));
    const one = (k, label) => (
        <label className="inline-flex items-center gap-1 text-2xs text-fg-4">{label}
            <select aria-label={`${label}${name ? ` for ${name}` : ''}`} className={FIELD} disabled={disabled} value={parts[k] == null ? '' : String(parts[k])} onChange={(e) => set(k, e.target.value)}>
                {opts[k].map((o) => <option key={o.v == null ? 'none' : o.v} value={o.v == null ? '' : String(o.v)}>{o.label}</option>)}
            </select>
        </label>
    );
    return <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">{one('tp', 'Target')}{one('sl', 'Stop')}{one('maxMin', 'Time limit')}</span>;
}

const VERDICT = { 'worth-testing': 'Worth testing more', mixed: 'Mixed', loses: 'Loses', thin: 'Too few to judge', none: 'No buys' };
export function VerdictChip({ v }) {
    return v ? <Chip tone={verdictTone(v.key)} title={v.text}>{VERDICT[v.key] || v.key}</Chip> : null;
}

/** One line of evidence: ₹ a buy for one lot after charges, and what stands behind it. */
function EvidenceLine({ what, when, s, none }) {
    const w = evidenceWords(s);
    return (
        <li className="text-2xs text-fg-3">
            <span className="text-fg-2">{what}</span>{when ? <span className="text-fg-5"> ({when})</span> : null}:{' '}
            {w ? <><Money v={w.avg} /> {w.head} <VerdictChip v={s.verdict} />{w.tail ? <span className="block text-3xs text-fg-5">{w.tail}</span> : null}</> : <span className="text-fg-5">{none}</span>}
        </li>
    );
}

/**
 * What is known about one trigger sold one way, for ONE lot after charges: the past-data study over every strategy, the
 * same on this strategy's own legs, and the PAPER test's buys of its own legs. Each absent one says so.
 */
export function Evidence({ e, onStudy = null, studyBusy = false }) {
    if (!e) return null;
    const p = e.period, r = e.recordPeriod;
    return (
        <div className="space-y-1" data-testid="leg-stop-evidence">
            <ul className="space-y-1">
                <EvidenceLine what="Past data, every strategy" when={periodWords(p)} s={e.study} none={!p ? 'no study yet' : e.needsStudy ? 'this way of selling is not in the last study' : 'no buy like this in the study'} />
                <EvidenceLine what="Past data, only the legs this one sold" when={periodWords(p)} s={e.own} none={!p ? 'no study yet' : e.needsStudy ? 'not in the last study' : 'none of its own legs'} />
                <EvidenceLine what="Paper test on its own legs" when={periodWords(r)} s={e.record} none="no paper buy yet" />
            </ul>
            {e.needsStudy && onStudy && (
                <p className="text-2xs text-fg-4">{p ? 'The last study kept only a few ways of selling, and not this one.' : 'No past-data study has run yet.'} <button type="button" className={BTN} onClick={onStudy} disabled={studyBusy}>{studyBusy ? 'Study running…' : 'Run the study'}</button></p>
            )}
        </div>
    );
}

/** Every signal, newest first: bought or not, the reason, and what the buy made. `trade` is there on its own page only. */
export function SignalsTable({ rows, maxHeight = 420, withDay = true }) {
    return (
        <DataTable dense maxHeight={maxHeight} rows={(rows || []).map((s) => ({ ...s, _key: s.id }))} empty="No signal yet"
            columns={[
                { key: 'at', header: 'Signal (IST)', render: (s) => (withDay ? istDateTime(s.at, { seconds: true }) : istTime(s.at)) },
                { key: 'symbol', header: 'Option', render: (s) => <span title={s.symbol}>{optionName(s.symbol)}</span> },
                { key: 'status', header: 'What happened', render: (s) => {
                    const b = SIGNAL_STATUS[s.status] || { level: 'info', text: String(s.status || '—').toLowerCase() };
                    return <span className="inline-flex items-start gap-1.5"><StatusBadge level={b.level}>{b.text}</StatusBadge>{s.reason && s.status !== 'BOUGHT' ? <span className="whitespace-normal text-fg-4 min-w-48 max-w-md">{s.reason}</span> : null}</span>;
                } },
                { key: 'mode', header: 'Mode', render: (s) => <Chip tone={s.mode === 'LIVE' ? 'live' : 'paper'}>{s.mode}</Chip> },
                { key: 'legEntry', header: 'Leg sold at', align: 'right', render: (s) => (s.legEntry != null ? premium(s.legEntry) : '—') },
                { key: 'entryPrice', header: 'Bought at', align: 'right', render: (s) => (s.entryPrice != null ? premium(s.entryPrice) : '—') },
                ...(rows || []).some((s) => s.trade) ? [
                    { key: 'exit', header: 'Sold', align: 'right', render: (s) => (s.trade?.exitPrice != null ? <span title={s.trade.reason || ''}>{premium(s.trade.exitPrice)} · {istTime(s.trade.exitTime, { seconds: false })}</span> : s.trade?.status === 'OPEN' ? 'still open' : '—') },
                    { key: 'net', header: 'It made', align: 'right', render: (s) => <Money v={s.trade?.net} /> },
                ] : [],
            ]} />
    );
}
