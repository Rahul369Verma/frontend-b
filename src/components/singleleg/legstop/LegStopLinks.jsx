/**
 * From the Multi-Leg page to the leg-stop buys of the single-leg engine (user, 25-Dec-2026: "both will be linked, but I
 * can see them separately"):
 *   LegStopLinksChip  on a strategy's card: how many leg-stop buys follow it; one opens its own page, several the panel
 *   LegStopBuyLink    next to a number about buying at one trigger: open the strategy that already does it, or the
 *                     dialog that creates it (on PAPER, and only when you press Create there)
 *   LegStopBuysLine   one sentence on a strategy's paper-test page: the leg-stop buys that follow it, and "make one"
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { newLegStopBuyHref, ROUTES, strategyDetailHref } from '../../../config/routes.js';
import { linksChip } from './legStopFormat.js';

const ownHref = (l) => strategyDetailHref({ symbol: l.symbol, deploymentId: l.id, strategyName: l.strategyName, label: l.name });
const A = 'text-primary-ink hover:underline';

export function LegStopLinksChip({ list, name = 'this strategy' }) {
    const chip = linksChip(list);
    if (!chip) return null;
    return (
        <Link data-testid="card-leg-stop" to={list.length === 1 ? ownHref(list[0]) : ROUTES.legStopBuys} title={chip.title}
            aria-label={`Leg-stop buys that follow ${name}: ${chip.text.replace('🔗 ', '')}`}
            className={`ml-1 text-3xs px-1.5 py-0.5 rounded border hover:text-fg ${chip.live ? 'border-red-700 text-danger' : 'border-line-2 text-fg-3'}`}>
            {chip.text}
        </Link>
    );
}

/** `list` = the leg-stop buys of this one multi-leg strategy (null = not known). `sourceId` null = no single strategy. */
export function LegStopBuyLink({ sourceId = null, trigger, list = null }) {
    const same = sourceId ? (list || []).filter((l) => l.trigger === trigger) : [];
    if (!same.length) return <Link to={newLegStopBuyHref(sourceId, trigger)} className={A}>{sourceId ? 'Make it a strategy' : 'Leg-stop buys on the Dashboard'}</Link>;
    return <>Already a strategy: {same.map((l, i) => <React.Fragment key={l.id}>{i ? ', ' : ''}<Link to={ownHref(l)} className={A}>{l.name}</Link></React.Fragment>)}</>;
}

export function LegStopBuysLine({ sourceId, list = null }) {
    const some = (list || []).length > 0;
    return (
        <p className="text-2xs text-fg-4 max-w-3xl" data-testid="leg-stop-buys-line">
            {some
                ? <>The single-leg engine makes these buys as strategies of their own: {list.map((l, i) => <React.Fragment key={l.id}>{i ? ', ' : ''}<Link to={ownHref(l)} className={A}>{l.name}</Link> ({l.mode}{l.isActive ? '' : ', off'})</React.Fragment>)}. </>
                : 'The single-leg engine can make these buys as a strategy of its own, with its own results, chart and LIVE switch. '}
            <Link to={newLegStopBuyHref(sourceId)} className={A}>{some ? 'Make another' : 'Make one'}</Link>
        </p>
    );
}
