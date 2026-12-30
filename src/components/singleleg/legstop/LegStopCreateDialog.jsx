/**
 * LegStopCreateDialog — make leg-stop buys from a multi-leg strategy: pick the strategy that gives the signals, tick when
 * to buy, choose how to sell and how many lots, and see what each choice made before it exists. One strategy per tick, so
 * they can be compared. Always PAPER: going LIVE is a separate step on its card.
 *
 * The words for what can never buy, what already exists and what is refused are the server's (GET /preview).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Chip, Modal, ModeChip, Spinner } from '../../viz/primitives';
import { inr } from '../../viz/tokens.js';
import { toast } from '../../toastStore.js';
import { createStrategies, errOf, getPreview } from './legStopApi.js';
import { BTN, BTN_MAIN, Evidence, ExitPicker, FIELD, Money } from './parts.jsx';
import { buysWord, createWords } from './legStopFormat.js';

const stopsWords = (src) => (src.legStops || []).map((l) => `${l.x == null ? 'none' : `${l.x}×`}${src.legStops.length > 1 && l.when ? ` (${l.when})` : ''}`).join(', ');

function TriggerRow({ t, meta, pick, row, rule, lotLimit, onPick, onStudy, studyBusy }) {
    const on = !!pick;
    const best = (row?.hints?.best || []).filter((b) => b.exit !== pick?.exit);
    const late = (row?.hints?.byTime || []).filter((b) => b.n);
    const max = lotLimit?.maxLots ?? rule.lots.max;
    return (
        <li className={`rounded-lg border p-3 space-y-2 ${on ? 'border-primary/50 bg-primary/5' : 'border-line/60'} ${t.can ? '' : 'opacity-70'}`} data-testid={`create-${t.trigger}`}>
            <label className="flex items-start gap-2 cursor-pointer">
                <input type="checkbox" className="mt-0.5" checked={on} disabled={!t.can} onChange={(e) => onPick(t.trigger, e.target.checked ? { exit: t.exit, lots: rule.lots.min } : null)} />
                <span className="min-w-0">
                    <span className="block text-xs font-semibold text-fg-2">Buy when {meta.when}</span>
                    {!t.can && <span className="block text-2xs text-warning">Can never buy: {t.text}</span>}
                    {t.can && t.text && <span className="block text-2xs text-warning">Can buy {t.text}</span>}
                    {t.strategies.length > 0 && <span className="block text-2xs text-fg-5">You already have: {t.strategies.map((s) => `“${s.name}”${s.isActive ? '' : ' (off)'}`).join(', ')}</span>}
                </span>
            </label>
            {on && (
                <div className="pl-6 space-y-2">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <ExitPicker value={pick.exit} grid={rule.grid} name={meta.label} onChange={(exit) => onPick(t.trigger, { ...pick, exit })} />
                        <label className="inline-flex items-center gap-1 text-2xs text-fg-4">Lots
                            <input type="number" min={rule.lots.min} max={max} step="1" className={`${FIELD} w-16`} aria-label={`Lots for ${meta.label}`} value={pick.lots} onChange={(e) => onPick(t.trigger, { ...pick, lots: e.target.value === '' ? '' : Number(e.target.value) })} />
                            {lotLimit?.lotSize ? <span className="text-fg-5">= {(Number(pick.lots) || 0) * lotLimit.lotSize} qty, at most {max}</span> : null}
                        </label>
                    </div>
                    {!row ? <Spinner size="xs" label="Looking up what this made…" /> : (
                        <>
                            {row.refusal && <p className="text-2xs text-danger" role="alert">Cannot be created: {row.refusal}</p>}
                            <Evidence e={row.evidence} onStudy={onStudy} studyBusy={studyBusy} />
                            {best.length > 0 && (
                                <div className="text-2xs text-fg-4 space-y-0.5">
                                    <span className="text-fg-3">Best ways to sell it on past data <span className="text-fg-5">(ranked by the weaker half)</span></span>
                                    {best.map((b) => (
                                        <div key={b.exit} className="flex flex-wrap items-center gap-1.5">
                                            <b className="text-fg-3">{b.sells}</b>: <Money v={b.avg} /> a buy over {buysWord(b.n)}
                                            <span className="text-fg-5">(1st half {inr(b.A?.avg, { sign: true, dp: 0 })}, 2nd half {inr(b.B?.avg, { sign: true, dp: 0 })})</span>
                                            <button type="button" className={BTN} onClick={() => onPick(t.trigger, { ...pick, exit: b.exit })} aria-label={`Use ${b.sells} for ${meta.label}`}>Use this</button>
                                        </div>
                                    ))}
                                </div>
                            )}
                            {late.length > 0 && <p className="text-3xs text-fg-5">By time of day{row.hints.bookedSells ? ` (sold ${row.hints.bookedSells})` : ''}: {late.map((b) => `${b.from}–${b.to} ${inr(b.avg, { sign: true, dp: 0 })} over ${b.n}`).join(' · ')}</p>}
                        </>
                    )}
                    {t.livePair && <p className="text-2xs text-fg-5">PAPER only with this source: {t.livePair}.</p>}
                </div>
            )}
        </li>
    );
}

export default function LegStopCreateDialog({ open, onClose, onCreated, sources = [], rule, sourceId: wanted = null, trigger = null, onStudy = null, studyBusy = false }) {
    const covered = useMemo(() => sources.filter((s) => s.covered), [sources]);
    const others = useMemo(() => sources.filter((s) => !s.covered), [sources]);
    const [chosen, setChosen] = useState(null);
    const [picks, setPicks] = useState(null);                       // null until touched: { trigger: { exit, lots } }
    const [preview, setPreview] = useState({ key: null, data: null, err: null });
    const [busy, setBusy] = useState(false);
    const [answer, setAnswer] = useState(null);
    const src = covered.find((s) => s.id === (chosen || wanted)) || (chosen ? null : covered[0]) || null;
    const cannot = !chosen && wanted ? others.find((s) => s.id === wanted) : null;
    // opened for one trigger (a link from the multi-leg side): it starts ticked
    const start = trigger ? src?.triggers.find((t) => t.trigger === trigger && t.can) : null;
    const now = picks || (start ? { [trigger]: { exit: start.exit, lots: rule?.lots?.min ?? 1 } } : {});
    const ticked = Object.entries(now);
    const key = open && src && ticked.length ? JSON.stringify([src.id, ticked]) : null;

    useEffect(() => {
        if (!key) return undefined;
        let alive = true;
        const [id, list] = JSON.parse(key);
        const timer = setTimeout(() => {
            getPreview(id, list.map(([t, p]) => ({ trigger: t, ...p })))
                .then((data) => { if (alive) setPreview({ key, data, err: null }); })
                .catch((e) => { if (alive) setPreview({ key, data: null, err: errOf(e) }); });
        }, 200);
        return () => { alive = false; clearTimeout(timer); };
    }, [key]);

    if (!open) return null;
    const fresh = preview.key === key ? preview.data : null;
    const refusedNow = (fresh?.rows || []).filter((r) => r.refusal);
    const close = () => { setChosen(null); setPicks(null); setAnswer(null); onClose(); };
    const pick = (t, v) => { setAnswer(null); const next = { ...now }; if (v) next[t] = v; else delete next[t]; setPicks(next); };
    const create = async () => {
        setBusy(true); setAnswer(null);
        try {
            const res = await createStrategies({ sourceId: src.id, triggers: ticked.map(([t, p]) => ({ trigger: t, ...p })) });
            const w = createWords(res);
            if (w.ok) { toast.success(w.text); onCreated(res.created); }
            if (w.refused.length || !w.ok) {
                setAnswer(w);
                setPicks(Object.fromEntries(ticked.filter(([t]) => w.refused.some((r) => r.trigger === t))));   // what is left to fix
            } else close();
        } catch (e) { setAnswer({ ok: false, text: errOf(e), refused: [] }); }
        finally { setBusy(false); }
    };

    return (
        <Modal open onClose={close} width="max-w-3xl" docs="dashboard#leg-stop-buys" title="New leg-stop buys" footer={(
            <>
                <span className="mr-auto text-2xs text-fg-5">Created on PAPER: no real order is sent until you switch one to LIVE.</span>
                <button type="button" className={BTN} onClick={close}>Cancel</button>
                <button type="button" className={BTN_MAIN} disabled={busy || !src || !ticked.length || refusedNow.length > 0} onClick={create}>{busy ? 'Creating…' : ticked.length > 1 ? `Create ${ticked.length} strategies` : 'Create strategy'}</button>
            </>
        )}>
            {!covered.length ? <p className="text-xs text-fg-4">No multi-leg strategy can give signals: leg-stop buys follow NSE and BSE index options only. Deploy one on the Multi-Leg page first.</p> : (
                <div className="space-y-4">
                    {cannot && <p className="text-2xs text-warning">“{cannot.name}” cannot give signals: {cannot.why}. Pick another one.</p>}
                    <div className="space-y-1.5">
                        <label className="flex flex-wrap items-center gap-2 text-xs text-fg-3">1. Take signals from
                            <select aria-label="Multi-leg strategy" className={`${FIELD} max-w-full`} value={src?.id || ''} onChange={(e) => { setChosen(e.target.value); setPicks({}); setAnswer(null); }}>
                                {['LIVE', 'PAPER'].map((m) => {
                                    const list = covered.filter((s) => s.mode === m);
                                    return list.length ? <optgroup key={m} label={m}>{list.map((s) => <option key={s.id} value={s.id}>{s.name}{s.status && s.status !== 'ACTIVE' ? ` (${s.status.toLowerCase()})` : ''}</option>)}</optgroup> : null;
                                })}
                            </select>
                            {src && <ModeChip mode={src.mode} />}
                        </label>
                        {src && <p className="text-2xs text-fg-5">Its leg stop: {stopsWords(src) || 'none'}.{src.status && src.status !== 'ACTIVE' ? ` It is ${src.status.toLowerCase()}: no signal comes until you start it.` : ''}</p>}
                        {others.length > 0 && <p className="text-3xs text-fg-5" title={others.map((s) => s.name).join(', ')}>{others.length} more cannot give signals: {others[0].why}.</p>}
                    </div>
                    <div className="space-y-2">
                        <p className="text-xs text-fg-3">2. When to buy the option it sold <span className="text-fg-5">(tick more than one to compare them)</span></p>
                        {src && (
                            <ul className="space-y-2">
                                {src.triggers.map((t) => (
                                    <TriggerRow key={t.trigger} t={t} rule={rule} pick={now[t.trigger]} lotLimit={fresh?.lotLimit} meta={rule.triggers.find((x) => x.trigger === t.trigger) || { label: t.trigger, when: t.trigger }}
                                        row={fresh?.rows.find((r) => r.trigger === t.trigger)} onPick={pick} onStudy={onStudy} studyBusy={studyBusy} />
                                ))}
                            </ul>
                        )}
                    </div>
                    {preview.key === key && preview.err && <p className="text-2xs text-danger" role="alert">Could not check these choices: {preview.err}</p>}
                    {answer && (
                        <div className="text-2xs" role="alert">
                            <p className={answer.ok ? 'text-success' : 'text-danger'}>{answer.text}</p>
                            {answer.ok && answer.refused.map((r) => <p key={r.trigger} className="text-danger">{rule.triggers.find((x) => x.trigger === r.trigger)?.label || r.trigger} was not created: {r.why}</p>)}
                        </div>
                    )}
                    {ticked.length === 0 && <p className="text-2xs text-fg-5">Each tick becomes one strategy with its own on/off, results and chart. <Chip tone="paper">PAPER</Chip></p>}
                </div>
            )}
        </Modal>
    );
}
