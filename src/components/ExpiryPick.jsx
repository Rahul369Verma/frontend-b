/** Which futures contract a backtest on "Current Month Future" reads: the month current on each day, or one picked contract. */
import React from 'react';

export default function ExpiryPick({ id, value, expiries = [], onChange }) {
  const listed = expiries.some((e) => e.date === value);
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-purple-400 mb-1">Futures Expiry Date</label>
      <select id={id} className="w-full bg-slate-900 border border-purple-900 rounded p-2 text-fg" value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">Auto: the month that is current on each day</option>
        {value && !listed && <option value={value}>{value} (no longer in the list)</option>}
        {expiries.map((e) => <option key={e.date} value={e.date}>{e.label}</option>)}
      </select>
      <div className="text-3xs text-fg-5 mt-1">
        {value ? 'One contract for the whole range: the future of that month. Days before it was listed have no prices.' : 'Contracts are joined at each expiry.'}
      </div>
    </div>
  );
}

/** Real option prices need no pick: each trade has its own contract. */
export const RealOptionNote = () => <p className="text-3xs text-fg-5 mt-1">Each trade uses the option that was trading on its own day, so there is no expiry to pick.</p>;
