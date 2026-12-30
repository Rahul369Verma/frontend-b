import { useState } from 'react';
import { Panel } from '../viz/primitives.jsx';
import { istDateTime, num } from '../viz/tokens';
import { auditedOn, groupsOf, measured, nameOfCheck, settingsOf, stateOfCheck, sumOf, usedOf, verdictOf } from './auditModel.js';
import { count, isActive, stateOf } from './rlModel.js';
import { Chip } from './parts.jsx';
import { Log } from './RunsPanel.jsx';
import { INPUT, TONE } from './styles.js';

/** One row a check: what was compared, what came out, what was allowed. `notes`: with the row's own words. */
function Checks({ rows, label, notes = false }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left text-xs" aria-label={label}>
                <thead>
                    <tr className="text-2xs text-fg-5 border-b border-line">
                        <th scope="col" className="py-1.5 pr-3 font-semibold">Compared</th>
                        <th scope="col" className="py-1.5 pr-3 font-semibold text-right">Difference</th>
                        <th scope="col" className="py-1.5 pr-3 font-semibold text-right">Allowed</th>
                        <th scope="col" className="py-1.5 font-semibold">Result</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r) => {
                        const m = measured(r), s = stateOfCheck(r), used = usedOf(r), words = nameOfCheck(r.name);
                        return (
                            <tr key={r.name} className="border-b border-line-0 align-top">
                                <th scope="row" className="py-1.5 pr-3 font-normal text-fg-2">
                                    <span className={words === r.name ? 'font-mono break-all' : ''}>{words}</span>
                                    {notes && r.note && <span className={`block text-2xs break-words ${r.passed === false ? 'text-danger' : 'text-fg-5'}`}>{r.note}</span>}
                                </th>
                                <td className="py-1.5 pr-3 text-right font-mono text-fg-3">{m.value}{used !== null && <span className="block text-2xs text-fg-5">{used < 0.01 ? 'under 1' : num(used * 100, 0)}% of the limit</span>}</td>
                                <td className="py-1.5 pr-3 text-right font-mono text-fg-4">{m.limit}</td>
                                <td className="py-1.5"><Chip tone={s.tone}>{s.label}</Chip></td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

/** The indicators: some seventy rows, so they can be searched, and cut down to what is worth a look. */
function Indicators({ rows, speed }) {
    const [find, setFind] = useState(''), [only, setOnly] = useState(false);
    const worth = rows.filter((r) => stateOfCheck(r).look).length;
    const shown = rows.filter((r) => (!only || stateOfCheck(r).look) && r.name.toLowerCase().includes(find.trim().toLowerCase()));
    return (
        <>
            <div className="flex items-center gap-x-4 gap-y-2 flex-wrap mb-2 text-xs">
                <input type="search" aria-label="Find an indicator" placeholder="Find an indicator" value={find} onChange={(e) => setFind(e.target.value)} className={`${INPUT} max-w-[14rem]`} />
                <label className="flex items-center gap-2 text-fg-4 cursor-pointer"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} className="accent-indigo-500" />Only what differs, comes close or was not compared ({count(worth)})</label>
            </div>
            {shown.length ? <Checks rows={shown} label="Indicators" notes /> : <p className="text-xs text-fg-5">{only && !worth ? 'Nothing: every indicator is well inside its limit.' : 'No indicator has that name.'}</p>}
            {speed && Number.isFinite(speed.value) && <p className="text-2xs text-fg-5 mt-2">All of them for {count(speed.bars)} bars took {num(speed.value, 1)} s on this computer, compiling included.</p>}
        </>
    );
}

/** One audit: how it ended, what both engines did with the same moves, and the indicators when they were compared. */
export default function AuditResult({ run }) {
    const { engines, modes, indicators, speed } = groupsOf(run.checks), v = verdictOf(run), s = stateOf(run);
    return (
        <>
            <Panel title="Result" docs="parity-audit#results" storageKey="rl.audit.result" summary={v ? v.words : s.label}>
                <div data-testid="audit-result">
                    <p className="flex items-center gap-2 flex-wrap"><Chip tone={s.tone}>{s.label}</Chip>{v && <span className={`text-sm font-semibold break-words min-w-0 ${TONE[v.tone]}`}>{v.words}</span>}</p>
                    {v?.differs && <p className="text-xs text-fg-3 mt-1">Until this is mended, train with the Standard engine: a Nitro model would learn another game than the one it is tested on and asked in.</p>}
                    <p className="text-2xs text-fg-5 mt-1">{auditedOn(run)}</p>
                    <p className="text-2xs text-fg-5">{[settingsOf(run), `started ${istDateTime(run.startedAt)}`, run.endedAt && `ended ${istDateTime(run.endedAt)}`, run.agentVersion && `agent ${run.agentVersion}`].filter(Boolean).join(' · ')}</p>
                    {isActive(run) && run.doing && <p className="text-2xs text-fg-5 mt-1 break-words">Now: {run.doing}</p>}
                    <Log run={run} />
                </div>
            </Panel>
            {engines.length > 0 && (
                <Panel title="The same moves in both engines" docs="parity-audit#moves" storageKey="rl.audit.moves" summary={sumOf(engines)} subtitle="Both engines play the same random moves on these bars, and must pay, show and end the same. This decides whether a Nitro model learned the game that tests, predictions and the Standard engine play.">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-6 items-start">
                        {modes.map((m) => (
                            <section key={m.mode} aria-label={m.label} className="min-w-0">
                                <h3 className="text-sm font-semibold text-fg">{m.label}</h3>
                                <p className={`text-2xs break-words mb-1 ${m.rows.some((r) => r.passed === false) ? 'text-danger' : 'text-fg-5'}`}>{[m.bars > 0 && `${count(m.bars)} bars`, m.note].filter(Boolean).join(', ')}</p>
                                <Checks rows={m.rows} label={m.label} />
                            </section>
                        ))}
                    </div>
                </Panel>
            )}
            {indicators.length > 0 && (
                <Panel title="Indicators written for JAX" docs="parity-audit#indicators" storageKey="rl.audit.columns" summary={sumOf(indicators)} subtitle={`${sumOf(indicators)}. No training uses them: both engines read their features from one pipeline. A difference here changes no model.`}>
                    <Indicators rows={indicators} speed={speed} />
                </Panel>
            )}
        </>
    );
}
