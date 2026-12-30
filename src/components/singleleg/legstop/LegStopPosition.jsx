/**
 * A leg-stop buy on its Live Positions card: which strategy it is, whose signal it took, and how and by when it sells.
 * It has no broker stop and target pair like other positions, so the card says what it has instead of "unprotected".
 * `x` is the server's `leg_stop` (backend logic/multileg/legStopLink.js openView).
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { istTime, premium } from '../../viz/tokens.js';
import { ROUTES, strategyDetailHref } from '../../../config/routes.js';

/** Its strategy's name, linked to its page. */
export function LegStopName({ pos }) {
    const x = pos.leg_stop;
    return (
        <Link to={strategyDetailHref({ symbol: pos.spotSymbol, deploymentId: pos.deploymentId, strategyName: pos.strategyName, label: x.name })}
            className="text-3xs px-1.5 py-0.5 rounded bg-slate-800 text-fg-3 hover:text-primary-ink" title={`Its own page: results, chart and signals (${x.label})`}>{x.name}</Link>
    );
}

export default function LegStopPosition({ pos }) {
    const x = pos.leg_stop;
    const live = pos.mode === 'LIVE';
    const level = (v) => (v > 0 && pos.ltp > 0 ? ` (${v > pos.ltp ? '+' : '−'}${Math.abs(((v - pos.ltp) / pos.ltp) * 100).toFixed(1)}% from here)` : '');
    return (
        <div className="text-2xs mb-2 pb-2 border-b border-line-0/50 space-y-1" data-testid="leg-stop-position">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span className={x.target ? 'text-success' : 'text-fg-5'}>{x.target ? `Target ${premium(x.target)}${level(x.target)}` : 'No target'}</span>
                <span className={x.stop ? 'text-danger' : 'text-fg-5'}>{x.stop ? `Stop ${premium(x.stop)}${level(x.stop)}` : 'No stop'}</span>
                <span className="text-fg-3">Sold by {istTime(x.endsAt, { seconds: false })} at the latest</span>
            </div>
            <p className="text-3xs text-fg-5">
                Signal from {x.sourceId ? <Link className="text-fg-3 hover:text-primary-ink hover:underline" to={`${ROUTES.multiLegResults}&deployment=${encodeURIComponent(x.sourceId)}`}>{x.sourceName || 'a multi-leg strategy'}</Link> : x.sourceName || 'a multi-leg strategy'}.
                {' '}The engine checks the price each second{live && x.stop ? ', and a stop order rests at the broker' : ''}.{x.stop ? '' : ` The most it can lose is what it cost: ₹${Math.round((pos.entryPrice || 0) * (pos.quantity || 0)).toLocaleString('en-IN')}.`}
            </p>
        </div>
    );
}
