/** The days that can be replayed, month by month, coloured by how real their prices are. */
import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Shuffle } from 'lucide-react';
import { IconButton } from './Pop';
import { GRADES, ORDER } from './grades';
import { istDayLabel, whole } from './fmt';
import { addMonths, monthRows, pad } from './months';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** @param {[string, string][]} days  [[iso, grade]], oldest first */
export default function DayPicker({ days, value, onChange, onRandom, hidden, missing = 0, why = {} }) {
    const [off, setOff] = useState([]);                       // grades switched off
    const by = useMemo(() => new Map(days), [days]);
    const counts = useMemo(() => days.reduce((a, [, g]) => ({ ...a, [g]: (a[g] || 0) + 1 }), {}), [days]);
    const first = days[0][0].slice(0, 7), last = days[days.length - 1][0].slice(0, 7);
    const [at, setAt] = useState((value || days[days.length - 1][0]).slice(0, 7)), [seen, setSeen] = useState(value);
    if (value !== seen) { setSeen(value); if (value) setAt(value.slice(0, 7)); }
    const ym = at < first ? first : at > last ? last : at;
    const open = days.filter(([, g]) => !off.includes(g)), [y0, y1] = [Number(first.slice(0, 4)), Number(last.slice(0, 4))];
    const sel = 'bg-card-2 border border-line-2 rounded px-1.5 py-1 text-xs text-fg';
    const toMonth = (m) => setAt(`${ym.slice(0, 4)}-${pad(m)}`), toYear = (y) => setAt(`${y}-${ym.slice(5)}`);
    return (
        <div>
            <div className="flex items-center gap-1 mb-2">
                <IconButton icon={ChevronLeft} label="Month before" disabled={ym <= first} onClick={() => setAt(addMonths(ym, -1))} />
                <select aria-label="Month" className={sel} value={Number(ym.slice(5))} onChange={(e) => toMonth(Number(e.target.value))}>{MONTHS.map((n, k) => <option key={n} value={k + 1}>{n}</option>)}</select>
                <select aria-label="Year" className={sel} value={Number(ym.slice(0, 4))} onChange={(e) => toYear(Number(e.target.value))}>{Array.from({ length: y1 - y0 + 1 }, (_, k) => y1 - k).map((y) => <option key={y}>{y}</option>)}</select>
                <IconButton icon={ChevronRight} label="Month after" disabled={ym >= last} onClick={() => setAt(addMonths(ym, 1))} />
                <span className="flex-1" />
                <button type="button" disabled={!open.length} onClick={() => onRandom(open)} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-line-2 text-xs text-fg-3 hover:text-fg hover:bg-card-2 disabled:opacity-40"><Shuffle className="w-3.5 h-3.5" aria-hidden="true" />Surprise me</button>
            </div>
            {hidden ? <p className="text-xs text-fg-4 border border-line-0 rounded p-4 text-center">A day was picked for you. Its date stays hidden while you trade.</p> : (
                <table className="w-full text-center text-xs tabular-nums" aria-label={`${MONTHS[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`}>
                    <thead><tr className="text-3xs text-fg-5">{WEEK.map((d) => <th key={d} scope="col" className="py-1 font-medium">{d}</th>)}</tr></thead>
                    <tbody>{monthRows(ym).map((row, r) => (
                        <tr key={r}>{row.map((iso, k) => {
                            if (!iso) return <td key={k} />;
                            const g = by.get(iso), G = g && GRADES[g], can = G && !off.includes(g), on = iso === value;
                            return (
                                <td key={k} className="p-0.5">
                                    <button type="button" disabled={!can} aria-pressed={on} onClick={() => onChange(iso)} title={G ? `${istDayLabel(iso)}: ${G.name}` : `${istDayLabel(iso)}: no trading, or nothing stored`}
                                        className={`w-full h-9 rounded flex flex-col items-center justify-center gap-0.5 ${on ? 'bg-primary/20 ring-1 ring-primary text-fg font-semibold' : can ? 'text-fg-2 hover:bg-card-2' : 'text-fg-6 opacity-50'}`}>
                                        {Number(iso.slice(8))}{G && <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${G.dot}`} />}
                                    </button>
                                </td>
                            );
                        })}</tr>
                    ))}</tbody>
                </table>
            )}
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2" role="group" aria-label="Which days to offer">
                {ORDER.filter((g) => counts[g]).map((g) => (
                    <label key={g} className="inline-flex items-center gap-1.5 text-2xs text-fg-4 cursor-pointer" title={GRADES[g].text}>
                        <input type="checkbox" checked={!off.includes(g)} onChange={() => setOff(off.includes(g) ? off.filter((x) => x !== g) : [...off, g])} />
                        <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${GRADES[g].dot}`} />{GRADES[g].name} <span className="text-fg-6">{whole(counts[g])}</span>
                    </label>
                ))}
            </div>
            {value && !hidden && by.get(value) && <p className="text-2xs text-fg-5 mt-2">{GRADES[by.get(value)].text}</p>}
            {missing > 0 && <p className="text-3xs text-fg-6 mt-1">{missing} trading day{missing === 1 ? ' is' : 's are'} not offered: {Object.entries(why).map(([w, n]) => `${w} (${n})`).join(', ')}.</p>}
        </div>
    );
}
