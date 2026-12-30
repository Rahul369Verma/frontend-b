import { INSTRUMENT_CONFIG } from '../../constants';
import { coverageWords, sizeLabel } from './rlModel.js';
import { Choices, Field } from './parts.jsx';
import { INPUT, LABEL, LINK, TONE } from './styles.js';

const SOURCES = [
    { key: 'saved', label: 'Saved bars', what: 'From 5 seconds up, from the platform’s own database. No broker is asked.' },
    { key: 'broker', label: 'A broker’s history', what: 'From 1 minute up. Uses the broker’s request limit.' },
];
const SERIES = {
    spot: { key: 'spot', label: 'The symbol itself', what: 'The index or the stock.' },
    future: { key: 'future', label: 'Its near-month future', what: 'One contract after the other, without the jump between them.' },
};

/** The symbols a broker's history can be asked for, in the page's groups. */
function brokerGroups() {
    const all = Object.entries(INSTRUMENT_CONFIG).map(([symbol, c]) => ({ symbol, label: c.displayName || c.underlying || symbol }));
    const group = (s) => (s.startsWith('MCX:') ? 'Commodities' : s.includes('-EQ') ? 'Stocks' : 'Indexes');
    return ['Indexes', 'Stocks', 'Commodities'].map((label) => ({ label, items: all.filter((x) => group(x.symbol) === label) }));
}
const savedGroups = (items) => [...new Set(items.map((i) => i.group))].map((label) => ({ label, items: items.filter((i) => i.group === label).map((i) => ({ symbol: i.symbol, label: i.u })) }));

/**
 * Which bars a run gets, and what is really there. `more`: other sources after the two ({ key, label, what }), which need
 * no symbol and no days.
 */
export default function BarsPicker({ legend, form, options, saved, coverage, freeMb, pick, more = [] }) {
    const own = form.source === 'saved', groups = own ? savedGroups(saved?.items || []) : brokerGroups();
    const known = groups.some((g) => g.items.some((i) => i.symbol === form.symbol));
    const c = coverage.data, words = c && coverageWords(c, { seconds: form.seconds, freeMb });
    const from = form.from || c?.from || '', to = form.to || c?.to || '';
    // one typed day keeps the other one that was shown
    const typed = (days) => pick({ from, to, ...days });
    const choice = <Choices legend={legend} items={[...SOURCES, ...more]} value={form.source} onPick={(source) => pick({ source, from: '', to: '' })} />;
    if (more.some((m) => m.key === form.source)) return <div data-testid="rl-bars">{choice}</div>;
    return (
        <div className="space-y-3" data-testid="rl-bars">
            {choice}
            {own && saved?.error && <p role="alert" className="text-xs text-danger">{saved.error}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Symbol">
                    {(id) => (
                        <select id={id} value={form.symbol} onChange={(e) => pick({ symbol: e.target.value })} className={INPUT}>
                            {!known && <option value={form.symbol}>{form.symbol}{own && !saved ? ' (loading the list)' : ''}</option>}
                            {groups.map((g) => <optgroup key={g.label} label={g.label}>{g.items.map((i) => <option key={i.symbol} value={i.symbol}>{i.label}</option>)}</optgroup>)}
                        </select>
                    )}
                </Field>
                <Field label="Bar size">
                    {(id) => (
                        <select id={id} value={form.seconds} onChange={(e) => pick({ seconds: Number(e.target.value) })} className={INPUT}>
                            {!form.sizes.some((s) => s.seconds === form.seconds) && <option value={form.seconds}>{sizeLabel(form.seconds)}</option>}
                            {form.sizes.map((s) => <option key={s.seconds} value={s.seconds}>{s.label}</option>)}
                        </select>
                    )}
                </Field>
            </div>
            {own && (form.item?.series || []).length > 1 && <Choices legend="Series" value={form.series} onPick={(series) => pick({ series })} items={form.item.series.map((s) => ({ ...SERIES[s.key], what: `${SERIES[s.key].what}${s.finest >= 60 ? ' Only 1-minute bars are saved.' : ''}` }))} />}
            {!own && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Broker">{(id) => <select id={id} value={form.broker} onChange={(e) => pick({ broker: e.target.value })} className={INPUT}>{(options?.brokers || []).map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}</select>}</Field>
                    <Field label="What to read" hint={(options?.brokerData || []).find((d) => d.key === form.dataSource)?.what}>{(id) => <select id={id} value={form.dataSource} onChange={(e) => pick({ dataSource: e.target.value })} className={INPUT}>{(options?.brokerData || []).map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</select>}</Field>
                </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="First day">{(id) => <input id={id} type="date" value={from} max={to || undefined} onChange={(e) => typed({ from: e.target.value })} className={INPUT} />}</Field>
                <Field label="Last day">{(id) => <input id={id} type="date" value={to} min={from || undefined} onChange={(e) => typed({ to: e.target.value })} className={INPUT} />}</Field>
            </div>
            {own && (
                <div className="text-xs bg-slate-900 border border-line rounded p-3 space-y-1" data-testid="rl-coverage" aria-live="polite">
                    <span className={LABEL}>What the run gets</span>
                    {coverage.error ? <p className="text-danger">{coverage.error}</p>
                        : !words ? <p className="text-fg-5">{saved?.error ? 'Unknown while the saved bars cannot be read.' : 'Counting the saved bars…'}</p> : (
                            <>
                                <p className="text-fg-2 font-semibold">{words.main}</p>
                                {c.fits && !c.fits.enough && <p className="text-danger">{c.fits.words}</p>}
                                {words.notes.map((n) => <p key={n.text} className={TONE[n.tone]}>{n.text}</p>)}
                                <p className="text-fg-5">{words.stored}{form.ownDays && <>{words.stored ? ' · ' : ''}<button type="button" className={LINK} onClick={() => pick({ from: '', to: '' })}>use the suggested days</button></>}</p>
                            </>
                        )}
                </div>
            )}
        </div>
    );
}
