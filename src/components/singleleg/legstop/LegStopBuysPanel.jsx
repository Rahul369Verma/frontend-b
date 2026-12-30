/**
 * LegStopBuysPanel — the single-leg dashboard's "Leg-stop buys" (user, 25-Dec-2026: "put all the stop leg strategies in the
 * live engine … link both of them … but I can see them separately … compare them … make them live also from their single
 * leg dashboard").
 *
 * A multi-leg strategy sells options. When one it sold starts losing, or its leg stop buys it back, a strategy here buys
 * that same option: the multi-leg engine gives the signal, the single-leg engine takes the trade. Each is a deployment of
 * its own, with its own on/off, lots, way of selling, results and LIVE switch, listed under the strategy it follows.
 *   Strategies   what each is doing now, why, until when, and its controls
 *   Compare      which one is better, per lot, PAPER and LIVE apart
 * Nothing is created, switched or changed by itself. `?legstop=<multi-leg id>&trigger=<x1.2|…|stop>` (a link from the
 * Multi-Leg page) opens the create dialog for that strategy; `#leg-stop-buys` and `#leg-stop-compare` bring the panel, or
 * its comparison, into view.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Footprints, Plus } from 'lucide-react';
import { Card, Chip, EmptyState, ModeChip, Segmented, Spinner, StatusBadge, Tabs } from '../../viz/primitives';
import { ROUTES } from '../../../config/routes.js';
import { useAuthMaybe } from '../../../context/authState.js';
import { usePolling } from '../../../hooks/usePolling.js';
import useCollapse from '../../../hooks/useCollapse.js';
import useLocalStorage from '../../../hooks/useLocalStorage.js';
import NewTabLink from '../../NewTabLink.jsx';
import { toast } from '../../toastStore.js';
import { errOf, getOverview, LEG_STOP_PATH, runStudy } from './legStopApi.js';
import { BTN, BTN_MAIN, Money } from './parts.jsx';
import LegStopCard from './LegStopCard.jsx';
import LegStopCompare from './LegStopCompare.jsx';
import LegStopCreateDialog from './LegStopCreateDialog.jsx';
import { engineNotes, panelSummary, WINDOWS, windowWords } from './legStopFormat.js';

const multiHref = (id) => `${ROUTES.multiLegResults}&deployment=${encodeURIComponent(id)}`;

/** The multi-leg strategy a group follows: where the signals come from, and what it made itself since they began. */
function SourceHead({ id, src, name, days, onAdd, canEdit }) {
    const b = src?.book;
    return (
        <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
                <span className="text-fg-5">Signals from</span>
                {src ? <><Link to={multiHref(id)} className="font-semibold text-fg hover:text-primary-ink" title="Its results on the Multi-Leg page">{src.name}</Link><NewTabLink href={multiHref(id)} label={src.name} /><ModeChip mode={src.mode} /></> : <span className="font-semibold text-fg-4">{name || 'a deleted strategy'}</span>}
                {src?.status && src.status !== 'ACTIVE' && <Chip tone="warning">{src.status.toLowerCase()}</Chip>}
                {!src && <Chip tone="critical">deleted</Chip>}
                {['LIVE', 'PAPER'].map((m) => (b?.[m] ? (
                    <span key={m} className="text-2xs text-fg-5" title={`What the multi-leg strategy itself made on ${m}, for one lot of it, over the same time as its leg-stop buys (${windowWords(days)})`}>
                        itself {m} <Money v={b[m].perLot} /> per lot, {b[m].n} trade{b[m].n === 1 ? '' : 's'}
                    </span>
                ) : null))}
            </div>
            {canEdit && src?.covered && <button type="button" className={BTN} onClick={() => onAdd(id)}><Plus className="w-3 h-3" aria-hidden="true" />Another way to buy</button>}
        </div>
    );
}

function HowItWorks({ rule }) {
    return (
        <Card variant="inset" title="How it works" storageKey="fold:leg-stop|how" defaultOpen={false} summary="a multi-leg strategy signals, this engine buys, one strategy per way of buying">
            <ul className="space-y-1 text-2xs text-fg-3 max-w-3xl list-disc pl-4">
                <li><b className="text-fg-2">The signal.</b> A multi-leg strategy sold an option. The buy is set off when that option costs 1.2×, 1.3× or 1.4× what it was sold for, or when its own stop buys it back (“stop hit”).</li>
                <li><b className="text-fg-2">The buy.</b> This engine buys the same option, once per option and day, between {rule.hours.firstEntry} and {rule.hours.lastEntry}. PAPER buys at the ask price; LIVE sends a real order.</li>
                <li><b className="text-fg-2">The sale.</b> At your target, stop or time limit, and always by {rule.hours.dayEnd}. The engine checks the price each second. A LIVE buy that has a stop also has a stop order at the broker; without one, the most it can lose is what the option cost.</li>
                <li><b className="text-fg-2">Two books.</b> The multi-leg strategy never changes: the buy is a separate trade, with its own profit and loss, on this page only.</li>
                <li><b className="text-fg-2">LIVE.</b> One account holds one position per contract. While a LIVE strategy still holds the sold leg, buying the same option LIVE is refused, so with a LIVE source only “stop hit” can go LIVE.</li>
                <li><b className="text-fg-2">The daily loss limit.</b> PAPER leg-stop buys never count towards it. LIVE ones do.</li>
            </ul>
        </Card>
    );
}

function LegStopBuysView({ data, days = 0, view, onView, canEdit = true, onReload, onAdd, onStudy, studyBusy = false }) {
    const list = data.strategies || [];
    const notes = engineNotes(data.engine);
    const groups = [...new Map(list.map((s) => [s.source.id, s.source])).entries()];
    return (
        <div className="space-y-3">
            {notes.map((n) => <p key={n.text} className="flex items-start gap-2 text-2xs text-fg-3"><StatusBadge level={n.level}>{n.level === 'info' ? 'note' : 'not buying'}</StatusBadge><span>{n.text}</span></p>)}
            {data.studyJob?.error && <p className="text-2xs text-danger">The last study failed: {data.studyJob.error}</p>}
            {!list.length ? (
                <EmptyState icon={Footprints} title="No leg-stop buy yet"
                    action={canEdit ? <button type="button" className={BTN_MAIN} onClick={() => onAdd(null)}><Plus className="w-3.5 h-3.5" aria-hidden="true" />New leg-stop buys</button> : null}>
                    Pick a multi-leg strategy and when to buy the option it is losing on. Each choice becomes its own strategy here, on PAPER, so you can compare them before any real money.
                </EmptyState>
            ) : (
                <>
                    <Tabs size="sm" ariaLabel="Leg-stop buys views" value={view} onChange={onView} tabs={[
                        { id: 'list', label: `Strategies (${list.length})`, hint: 'What each one is doing now, and its controls' },
                        { id: 'compare', label: 'Compare', hint: 'Which one is better: results per lot, side by side' },
                    ]} />
                    {view === 'compare' ? <LegStopCompare data={data} days={days} /> : groups.map(([id, link]) => (
                        <section key={id} className="space-y-2" aria-label={`Leg-stop buys of ${link.name || 'a deleted strategy'}`}>
                            <SourceHead id={id} src={(data.sources || []).find((x) => x.id === id)} name={link.name} days={days} onAdd={onAdd} canEdit={canEdit} />
                            {list.filter((s) => s.source.id === id).map((s) => <LegStopCard key={s.id} s={s} rule={data.rule} days={days} canEdit={canEdit} onChanged={onReload} onStudy={onStudy} studyBusy={studyBusy} />)}
                        </section>
                    ))}
                </>
            )}
            <HowItWorks rule={data.rule} />
        </div>
    );
}

export default function LegStopBuysPanel({ onChanged = null }) {
    const auth = useAuthMaybe();
    const allowed = auth ? auth.can('GET', LEG_STOP_PATH) : true;
    const canEdit = auth ? auth.can('POST', LEG_STOP_PATH) : true;
    const [params, setParams] = useSearchParams();
    const wanted = params.get('legstop');
    const wantedTrigger = params.get('trigger');
    const { hash } = useLocation();
    const [days, setDays] = useLocalStorage('leg-stop.days', 30, { validate: (v) => WINDOWS.some((w) => w.v === v) });
    const [view, setView] = useLocalStorage('leg-stop.view', 'list', { validate: (v) => v === 'list' || v === 'compare' });
    const [state, setState] = useState({ days: null, data: null, err: null });
    const [create, setCreate] = useState(null);                     // null = closed, { sourceId } = open
    const [starting, setStarting] = useState(false);
    const { open, setOpen } = useCollapse({ storageKey: 'dash:legStopBuysOpen', defaultOpen: true });
    const box = useRef(null);

    const load = useCallback(async () => {
        try { const data = await getOverview(days); setState({ days, data, err: null }); }
        catch (e) { setState((s) => ({ ...s, err: errOf(e) })); }
    }, [days]);
    const running = !!state.data?.studyJob?.running;
    usePolling(load, running ? 5000 : open ? 15000 : 120000, { enabled: allowed, immediate: false });
    useEffect(() => { if (allowed) load(); }, [allowed, load]);
    // a link here from another page: the panel unfolded and in view, on its comparison or with the create dialog open
    const linked = /^#leg-stop-(buys|compare)$/.exec(hash)?.[1] || null;
    const loaded = state.data != null;
    useEffect(() => {
        if (!loaded || (!wanted && !linked)) return;
        if (linked) { setOpen(true); setView(linked === 'compare' ? 'compare' : 'list'); }
        box.current?.scrollIntoView?.({ block: 'start' });
    }, [wanted, linked, loaded, setOpen, setView]);

    if (!allowed) return null;
    const { data, err } = state;
    const reload = async () => { await load(); onChanged?.(); };
    const onStudy = async () => {
        setStarting(true);
        try { await runStudy(); toast.info('The past-data study is running: a few minutes'); await load(); }
        catch (e) { toast.error(`The study did not start: ${errOf(e)}`); }
        finally { setStarting(false); }
    };
    const closeCreate = () => {
        setCreate(null);
        if (wanted) setParams((p) => { const n = new URLSearchParams(p); n.delete('legstop'); n.delete('trigger'); return n; }, { replace: true });
    };
    const dialog = create || (wanted ? { sourceId: wanted, trigger: wantedTrigger } : null);
    return (
        <>
        <Card ref={box} variant="panel" docs="dashboard#leg-stop-buys" icon={Footprints} title="Leg-stop buys" open={open} onOpenChange={setOpen}
            subtitle="Buys the option a multi-leg strategy is losing on. That strategy gives the signal, this engine takes the trade."
            summary={panelSummary(data)}
            right={data ? (
                <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-2xs text-fg-5">Results of the <Segmented options={WINDOWS} value={days} onChange={setDays} /></span>
                    {canEdit && <button type="button" className={BTN_MAIN} onClick={() => setCreate({ sourceId: null })}><Plus className="w-3.5 h-3.5" aria-hidden="true" />New</button>}
                </div>
            ) : null}>
            {err && <p className="text-xs text-danger" role="alert">Could not load the leg-stop buys: {err}</p>}
            {!data && !err && <Spinner label="Loading the leg-stop buys…" />}
            {data && <LegStopBuysView data={data} days={state.days ?? days} view={view} onView={setView} canEdit={canEdit} onReload={reload} onAdd={(sourceId) => setCreate({ sourceId })} onStudy={canEdit ? onStudy : null} studyBusy={running || starting} />}
        </Card>
        {/* outside the card: a folded card unmounts its body, and New and a link from the Multi-Leg page work while folded */}
        {data && dialog && (
            <LegStopCreateDialog open onClose={closeCreate} onCreated={reload} sources={data.sources} rule={data.rule} sourceId={dialog.sourceId} trigger={dialog.trigger || null} onStudy={onStudy} studyBusy={running || starting} />
        )}
        </>
    );
}
