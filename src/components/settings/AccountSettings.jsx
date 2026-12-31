/**
 * The account-wide settings on Settings → API Configuration (GET/POST /api/settings, rules in backend
 * src/domain/settings/accountSettings.js): price source, daily loss limit, trades per day, MCX, Angel One.
 *
 * Nothing is shown before the server has said it, and nothing is saved that was not changed: leaving the loss box used
 * to save whatever it showed, which was a made-up ₹2,000 when the settings had not loaded.
 */
import React, { useState } from 'react';
import DocLink from '../DocLink.jsx';
import { inr } from '../viz/tokens';

const SOURCE_LABEL = { SPOT: 'Spot price (index)', FUTURES: 'Futures price (current month)' };

/** Whether the value in use is the default or one that was saved, with the way back. */
export function Whose({ a, k, show }) {
  const { saved, defaults } = a.s;
  if (saved?.[k] == null) return <span className="text-2xs text-fg-5">default</span>;
  const same = saved[k] === defaults[k];
  return <span className="text-2xs text-fg-5">{same ? 'yours, same as the default' : <>yours · default {show(defaults[k])}</>}</span>;
}

export function Row({ title, doc, text, children }) {
  return (
    <div className="p-4 bg-slate-900/50 rounded-lg border border-line flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 max-w-xl">
        <h3 className="text-fg font-medium">{title} <DocLink to={doc} /></h3>
        <div className="text-sm text-fg-4">{text}</div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/** A number saved when the box is left or Enter is pressed, and only when it was changed. */
export function SavedNumber({ label, value, onSave, ...rest }) {
  const [text, setText] = useState(null);
  const commit = async () => {
    const t = text;
    if (t == null) return;
    if (t.trim() !== '' && Number(t) !== value) await onSave(t);
    setText(null);
  };
  return (
    <input type="number" aria-label={label} {...rest} value={text ?? value} onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      className="w-36 bg-slate-800 text-fg border border-line-2 rounded px-3 py-2 focus:outline-none focus:border-primary text-right" />
  );
}

function Loading({ a }) {
  if (a.err) return <div className="text-sm text-danger" role="alert">The settings could not be read: {a.err} <button type="button" onClick={a.load} className="underline ml-1">Try again</button></div>;
  return <div className="text-sm text-fg-5">Reading the settings…</div>;
}

export function GeneralSettings({ a }) {
  if (!a.s) return <Loading a={a} />;
  const own = Object.entries(a.s.dataSourceBySymbol || {});
  return (
    <>
      {a.err && <Loading a={a} />}
      <Row title="Live Data Source" doc="settings#data-source" text={<>
        The prices the live single-option strategies read: the index itself, or its current-month future.
        {own.length > 0 && <div className="text-2xs text-fg-5 mt-1">Set on the symbol itself, which goes first: {own.map(([s, v]) => `${s.replace(/^\w+:|-INDEX$/g, '')} ${v === 'SPOT' ? 'spot' : 'futures'}`).join(', ')}.</div>}
      </>}>
        <Whose a={a} k="dataSource" show={(v) => SOURCE_LABEL[v]} />
        <select aria-label="Live data source" value={a.s.dataSource} onChange={(e) => a.save({ dataSource: e.target.value }, `Live data source: ${SOURCE_LABEL[e.target.value]}.`)}
          className="bg-slate-800 text-fg border border-line-2 rounded px-3 py-2 focus:outline-none focus:border-primary">
          {Object.entries(SOURCE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </Row>
      <Row title="Max Daily Loss (₹)" doc="settings#risk-limits" text="Circuit breaker: once the day's loss reaches this, no new entries until the next trading day. Must be more than 0.">
        <Whose a={a} k="max_daily_loss" show={(v) => inr(v)} />
        <span className="text-fg-4 text-sm">₹</span>
        <SavedNumber label="Max daily loss in rupees" min="1" step="any" value={a.s.max_daily_loss} onSave={(t) => a.save({ max_daily_loss: t }, `Max Daily Loss set to ${inr(Number(t))}.`)} />
      </Row>
      <Row title="Max trades per day" doc="settings#risk-limits" text="New single-leg entries allowed per day across all deployments, PAPER included. 0 = no cap.">
        <Whose a={a} k="max_trades_per_day" show={(v) => (v ? v : 'no cap')} />
        <SavedNumber label="Max trades per day" min="0" step="1" value={a.s.max_trades_per_day} onSave={(t) => a.save({ max_trades_per_day: t }, Number(t) > 0 ? `Max trades per day set to ${Number(t)}.` : 'Max trades per day: no cap.')} />
      </Row>
    </>
  );
}

export function McxSetting({ a }) {
  if (!a.s) return <Loading a={a} />;
  const on = a.s.mcx_enabled;
  return (
    <Row title="Enable MCX Trading" doc="settings#mcx" text={<>
      Lets single-leg deployments trade commodity futures (gold, silver, crude oil and others). A deployment with its own mcx_enabled setting follows that one.
      {on && <div className="text-2xs text-fg-5 mt-1">Their live prices start streaming when the engine next starts; until then only their candles are read.</div>}
    </>}>
      <Whose a={a} k="mcx_enabled" show={(v) => (v ? 'on' : 'off')} />
      <button type="button" role="switch" aria-checked={on} aria-label="Enable MCX trading" onClick={() => a.save({ mcx_enabled: !on }, `MCX trading ${on ? 'off' : 'on'}.`)}
        className={`relative w-14 h-7 rounded-full transition-colors duration-200 ease-in-out ${on ? 'bg-green-500' : 'bg-slate-700'}`}>
        {/* The knob stays white (knobs are white in light UIs too) but needs the gray-300 hairline that the app's other
            switches carry: without it the face is only 1.3-1.8:1 against the off-track on the light themes. */}
        <span className={`block w-5 h-5 bg-white border border-gray-300 rounded-full shadow transform transition-transform duration-200 ease-in-out ${on ? 'translate-x-8' : 'translate-x-1'}`} />
      </button>
    </Row>
  );
}

/** Angel One has no live connection to show: it is a source of old candles, asked when a backtest or a training picks it. */
export function AngelStatus({ a }) {
  if (!a.s) return <Loading a={a} />;
  const set = !!a.s.angel?.configured;
  return (
    <div className="p-4 bg-slate-900/50 rounded-lg border border-line space-y-1">
      <div className="flex items-center gap-2"><div className={`w-3 h-3 rounded-full ${set ? 'bg-green-500' : 'bg-slate-600'}`} /><span className="text-sm text-fg-3">{set ? 'A login is set on this server' : 'No login is set on this server'}</span></div>
      <p className="text-sm text-fg-4">Used only for historical candles, when a backtest or a training asks for Angel One. It is logged in then, so there is no connection to show here. The login is kept in the server's environment file, not on this page.</p>
    </div>
  );
}
