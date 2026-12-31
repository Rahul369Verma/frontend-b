/** The ways the AI trader may trade, as a table to edit: buy, sell, or sell both; how far from the money, protected or not, which expiry; stop, target and longest holding time. */
import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

const HOW = [['BUY', 'Buy a call or a put'], ['SELL', 'Sell a call or a put'], ['BOTH', 'Sell the call and the put']];
const box = 'bg-card-2 border border-line-2 rounded px-1.5 py-1 text-xs text-fg tabular-nums';
const WHERE = [['away', 'Away %'], ['wing', 'Protection %']], NUMBERS = [['sl', 'Stop %'], ['tp', 'Target %'], ['hold', 'At most, min']];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** As it is saved. A bought option has no protection: it cannot lose more than it cost. */
const typed = (p) => ({ how: p.how, away: Number(p.away || 0), wing: p.how === 'BUY' ? 0 : Number(p.wing || 0), next: !!p.next, sl: Number(p.sl), tp: Number(p.tp), trail: p.trail, hold: Number(p.hold) });

export default function PlansField({ field: f, name = 'plans', onSave, disabled = false }) {
    const [rows, setRows] = useState(f.value), [why, setWhy] = useState(null), [busy, setBusy] = useState(false);
    const saved = JSON.stringify(f.value);
    useEffect(() => { setRows(JSON.parse(saved)); setWhy(null); }, [saved]);
    const off = disabled || busy, changed = !same(rows.map(typed), f.value.map(typed));
    const set = (k, p) => setRows(rows.map((r, j) => (j === k ? { ...r, ...p } : r)));
    const save = async (v) => { setBusy(true); setWhy(null); try { await onSave({ [name]: v }); } catch (e) { setWhy(e.message); } finally { setBusy(false); } };
    const number = (r, k, [key, h], no = false) => <td key={key} className="px-1"><input type="number" aria-label={`${h}, way ${k + 1}`} value={no ? '' : r[key] ?? 0} min={0} step={key === 'hold' ? 1 : 0.5} disabled={off || no} onChange={(e) => set(k, { [key]: e.target.value })} className={`${box} w-14 text-right`} /></td>;
    const tick = (r, k, key, label) => <td className="px-1 text-center"><input type="checkbox" aria-label={`${label}, way ${k + 1}`} checked={!!r[key]} disabled={off} onChange={(e) => set(k, { [key]: e.target.checked })} /></td>;
    const head = 'font-medium px-1';
    return (
        <div className="py-2 border-b border-line-0/60">
            <p className="text-xs text-fg-2">Ways to trade</p>
            <div className="overflow-x-auto">
                <table className="w-full text-xs mt-1">
                    <thead><tr className="text-left text-3xs uppercase text-fg-5"><th scope="col" className="font-medium py-1">Way</th>{WHERE.map(([k, h]) => <th key={k} scope="col" className={head}>{h}</th>)}<th scope="col" className={head}>Next expiry</th>{NUMBERS.map(([k, h]) => <th key={k} scope="col" className={head}>{h}</th>)}<th scope="col" className={head}>Trailing</th><th><span className="sr-only">Delete</span></th></tr></thead>
                    <tbody>{rows.map((r, k) => (
                        <tr key={k}>
                            <td className="py-0.5"><select aria-label={`Way ${k + 1}`} value={r.how} disabled={off} onChange={(e) => set(k, { how: e.target.value })} className={box}>{HOW.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
                            {WHERE.map((w) => number(r, k, w, w[0] === 'wing' && r.how === 'BUY'))}
                            {tick(r, k, 'next', 'Next expiry')}
                            {NUMBERS.map((w) => number(r, k, w))}
                            {tick(r, k, 'trail', 'Trailing stop')}
                            <td><button type="button" aria-label={`Delete way ${k + 1}`} disabled={off || rows.length < 2} onClick={() => setRows(rows.filter((_, j) => j !== k))} className="p-1 rounded text-fg-5 hover:text-danger disabled:opacity-40"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button></td>
                        </tr>
                    ))}</tbody>
                </table>
            </div>
            <div className="flex items-center gap-2 flex-wrap mt-1.5">
                <button type="button" disabled={off} onClick={() => setRows([...rows, { how: 'BUY', away: 0, wing: 0, next: false, sl: 20, tp: 40, trail: false, hold: 0 }])} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-line-2 text-2xs text-fg-3 hover:bg-card-2 disabled:opacity-40"><Plus className="w-3 h-3" aria-hidden="true" />Add a way</button>
                {changed && <><button type="button" disabled={off} onClick={() => save(rows.map(typed))} className="btn-primary !py-1 !px-2.5 text-2xs">Save the ways</button><button type="button" disabled={off} onClick={() => setRows(f.value)} className="text-2xs underline text-fg-4">Undo</button></>}
            </div>
            <p className="text-3xs text-fg-5 mt-1">
                {f.yours ? <>Yours. <button type="button" disabled={off} onClick={() => save(null)} className="underline text-primary-ink">Back to the default ways</button> </> : 'Default. '}
                Away: how far out of the money the strike lies, in percent of the index (0 = at the money). Protection: an option bought this much further out, so that a sold one can only lose so much (0 = none). Stop and target are percent of the entry price, 0 = none; 0 minutes = until the square-off. A sold option always needs a stop.
            </p>
            {why && <p role="alert" className="text-2xs text-danger mt-0.5">Not saved: {why}</p>}
        </div>
    );
}
