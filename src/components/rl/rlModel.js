/**
 * The RL tab of the AI Strategy Manager without React: what the user picked → a form → a request, and the server's answers
 * → words (26-Dec-2026). Fields, limits, sizes, engines and profiles are the server's (GET /api/rl/options, backend
 * src/domain/rl/trainRequest.js); nothing here decides a rule of its own.
 */
import { formatDuration } from '../multileg/runProgress.js';
import { mbText } from '../compute/computeModel.js';
import { istDayLabel } from '../viz/tokens';

export const count = (n) => (Number.isFinite(Number(n)) && n !== null ? Number(n).toLocaleString('en-IN') : '—');
export const day = (d) => (d ? istDayLabel(d).replace(/^\w+ /, '') : '—');
export const span = (first, last) => (first === last ? day(first) : `${day(first)} to ${day(last)}`);

// ── A run ───────────────────────────────────────────────────────────────────

const ACTIVE = ['collecting', 'starting', 'training', 'stopping'];
export const isActive = (run) => ACTIVE.includes(run?.status);

const KIND = { train: 'Training', evaluate: 'Testing', parity: 'Auditing' };
const STATES = {
    collecting: ['Collecting bars', 'warning'], starting: ['Starting', 'warning'], stopping: ['Saving', 'warning'],
    completed: ['Done', 'success'], stopped: ['Stopped', 'warning'], failed: ['Failed', 'danger'], interrupted: ['Interrupted', 'danger'],
};
/** { label, tone } of a run's state; a state this page does not know keeps its own name. */
export function stateOf(run) {
    if (run.status === 'training') return { label: KIND[run.kind] || KIND.train, tone: 'primary' };
    const [label, tone] = STATES[run.status] || [run.status, 'muted'];
    return { label, tone };
}

const LABELS = { 5: '5s', 10: '10s', 15: '15s', 30: '30s', 3600: '1h', 86400: '1d' };
export const sizeLabel = (seconds) => LABELS[seconds] || (seconds >= 60 ? `${Math.round(seconds / 60)}m` : `${seconds}s`);

export function titleOf(run) {
    if (run.kind === 'evaluate') return `Test of ${run.modelFile || run.modelName}`;
    if (run.kind === 'parity') return `Audit on ${run.symbol}`;
    return run.modelName || run.symbol;
}

const SOURCES = { 'saved spot': 'saved bars', 'saved future': 'saved bars of the near-month future', fyers: 'Fyers', angel_one: 'Angel One', 'made up': '5,000 made-up bars' };
/** "NSE:NIFTY50-INDEX · 5s · saved bars, 23 days (23 Nov 2026 to 24 Dec 2026), 1,03,500 bars" */
export function barsOf(run) {
    const d = run.days;
    return [run.modelName !== run.symbol && run.symbol, run.barSeconds && sizeLabel(run.barSeconds),
        [SOURCES[run.source] || run.source, d && `${count(d.n)} days (${span(d.first, d.last)}), ${count(d.bars)} bars`].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
}

/** { percent, left, speed } of a run that is going. */
export function progressOf(run) {
    const p = run.progress;
    if (!p) return null;
    return {
        percent: Math.max(0, Math.min(100, (p.done || 0) * 100)), text: p.text || '',
        left: Number.isFinite(p.etaS) && p.etaS !== null ? `about ${formatDuration(p.etaS)} left`
            : p.speed === null && p.etaS === null ? 'speed and time left are known after its first learning round' : null,       // the Standard engine: it learns only every few thousand steps
        speed: p.speed ? `${count(Math.round(p.speed))} steps a second` : null,
    };
}

export const MOVES = [['hold', 'Hold', 'Hold'], ['buy', 'Buy', 'Buy'], ['sell', 'Sell', 'Sell'], ['exit_long', 'Exit_Long', 'Exit long'], ['exit_short', 'Exit_Short', 'Exit short']];
/** Its moves in %, from a run (`hold`) or from a model's metadata (`Hold`): [{ label, pct }]. */
export const movesOf = (m) => (m ? MOVES.map(([a, b, label]) => ({ label, pct: m[a] ?? m[b] })).filter((x) => x.pct !== undefined && x.pct !== null) : []);
/** One move nearly always: it has learned to stand still, or to do one thing. */
export const oneMove = (m) => movesOf(m).find((x) => x.pct >= 95) || null;

/** How long `steps` take at the speed the last run of this engine had on this computer: { seconds, speed, name }. */
export function estimateOf(runs, engine, steps) {
    const last = (runs || []).find((r) => r.kind === 'train' && r.engineMode === engine && r.progress?.speed > 0);
    return last && steps > 0 ? { seconds: steps / last.progress.speed, speed: last.progress.speed, name: titleOf(last), profile: last.profile, going: isActive(last) } : null;
}

// ── The form ────────────────────────────────────────────────────────────────

const PROFILE_WORDS = { mtf: 'MTF', cdl: 'CDL' };
/** 'mtf_full' → 'MTF Full' */
export const profileLabel = (key) => String(key).split('_').map((w) => PROFILE_WORDS[w] || w[0].toUpperCase() + w.slice(1)).join(' ');

const oneOf = (list, v, otherwise) => (list.some((x) => (x.key ?? x.seconds) === v) ? v : otherwise);
export const defaultOf = (field, engine) => (engine === 'NITRO' && field.nitro !== undefined ? field.nitro : field.def);
/** The fields this engine has, by group. */
export const fieldsOf = (options, engine, group) => (options?.fields || []).filter((f) => f.group === group && (group !== 'nitro' || engine === 'NITRO') && (group !== 'standard' || engine === 'STANDARD'));
const ownFields = (options, engine) => ['main', 'standard', 'nitro', 'learning'].flatMap((g) => fieldsOf(options, engine, g));

const daysBefore = (today, n) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10);

/**
 * The form that is shown: what the user picked where it is possible now, else the default. So a symbol, a size or a profile
 * that went away never stays chosen behind the user's back.
 */
export function formOf(picks, { options, saved, suggested = null, today }) {
    const source = picks.source === 'broker' ? 'broker' : 'saved';
    const items = saved?.items || [];
    const symbol = source === 'saved' && items.length && !items.some((i) => i.symbol === picks.symbol) ? (items.find((i) => i.symbol === 'NSE:NIFTY50-INDEX') || items[0]).symbol : picks.symbol || 'NSE:NIFTY50-INDEX';
    const item = items.find((i) => i.symbol === symbol) || null, kinds = item?.series || [];
    const series = oneOf(kinds, picks.series, kinds[0]?.key || (symbol.startsWith('MCX:') ? 'future' : 'spot'));
    const finest = kinds.find((s) => s.key === series)?.finest || 5;
    const sizes = source === 'saved' ? (saved?.sizes || []).filter((s) => s.seconds >= finest) : options?.brokerSizes || [];
    const seconds = oneOf(sizes, picks.seconds, 60);
    const engine = oneOf(options?.engines || [], picks.engine, suggested || 'STANDARD');
    const broker = source === 'broker';
    return {
        source, symbol, item, series, sizes, seconds, engine,
        from: picks.from || (broker ? daysBefore(today, 180) : ''), to: picks.to || (broker ? daysBefore(today, 1) : ''), ownDays: !!(picks.from || picks.to),
        broker: oneOf(options?.brokers || [], picks.broker, 'fyers'), dataSource: oneOf(options?.brokerData || [], picks.dataSource, 'SPOT'),
        profile: oneOf(options?.profiles || [], picks.profile, options?.defaultProfile || 'base'),
        intraday: seconds < 86400 && picks.intraday !== false, name: picks.name || '', base: picks.base || '', exo: picks.exo || '',
        curriculum: picks.curriculum || options?.curriculum?.def || '', numbers: picks.numbers || {}, replace: !!picks.replace,
    };
}

/** The name a run gets without one: the symbol, in letters a file's name can have. */
export const nameOf = (form) => form.name.trim() || form.symbol.replace(/[^A-Za-z0-9._-]/g, '_');

/** A number as it is typed here: 5,00,000 is one too. NaN for nothing. */
export const readNumber = (text) => { const t = String(text ?? '').replace(/[,\s]/g, ''); return t === '' ? NaN : Number(t); };
const given = (text) => String(text ?? '').trim() !== '';

/** What is wrong with a typed number, or null. */
export function numberProblem(field, text) {
    if (!given(text)) return null;
    const n = readNumber(text);
    if (!Number.isFinite(n)) return 'not a number';
    if (field.int && !Number.isInteger(n)) return 'a whole number, please';
    return n < field.min || n > field.max ? `between ${field.min.toLocaleString('en-IN', { maximumFractionDigits: 10 })} and ${field.max.toLocaleString('en-IN', { maximumFractionDigits: 10 })}` : null;
}
export const numberIn = (form, options, key) => {
    const f = (options?.fields || []).find((x) => x.key === key), typed = form.numbers[key];
    return !f ? null : given(typed) && !numberProblem(f, typed) ? readNumber(typed) : defaultOf(f, form.engine);
};

/** The body of POST /api/rl/train: only what was chosen, so everything else is the server's default. */
export function requestOf(form, options) {
    const numbers = Object.fromEntries(ownFields(options, form.engine).filter((f) => given(form.numbers[f.key])).map((f) => [f.key, readNumber(form.numbers[f.key])]));
    return {
        symbol: form.symbol, source: form.source, bar_seconds: form.seconds, start_date: form.from, end_date: form.to,
        ...(form.source === 'saved' ? { series: form.series } : { broker: form.broker, dataSource: form.dataSource }),
        engine_mode: form.engine, profile: form.profile, intraday: form.intraday, customName: form.name.trim(), baseModel: form.base, exo_csv: form.exo.trim(),
        curriculum: form.curriculum, ...numbers, ...(form.replace ? { replace: true } : {}),
    };
}

/** The model or unfinished run this run would write over: { words, used_by }, or null. */
export function replaces(form, models, checkpoints) {
    const name = nameOf(form), nitro = form.engine === 'NITRO';
    const ends = nitro ? [`${name}_nitro_final.npz`, `${name}_nitro_best.npz`] : [`${name}_ppo_final.zip`, `${name}_best.zip`];
    const old = (models || []).find((m) => ends.includes(m.model_file) || ends.includes(m.best_model));
    if (old) return { words: `the ${nitro ? 'Nitro' : 'Standard'} model “${name}”`, at: old.timestamp || old.trained_at || null, used_by: old.used_by || [] };
    return (checkpoints || []).some((c) => c.model_name === name) ? { words: `the unfinished run “${name}”`, at: null, used_by: [] } : null;
}

/** Why the run cannot start now, in the order the form shows it. */
export function blocks(form, { options, saved, coverage, over }) {
    const out = [];
    if (!options) return ['The form is loading.'];
    if (options.api && !options.api.ok) out.push(options.api.error);
    if (form.source === 'saved') {
        if (saved?.error) out.push(saved.error);
        else if (coverage?.error) out.push(coverage.error);
        else if (!coverage?.data) out.push('Counting the saved bars.');
        else if (!coverage.data.days) out.push('There are no saved bars in these days.');
        else if (coverage.data.fits && !coverage.data.fits.enough) out.push(coverage.data.fits.words);
    }
    if (!form.from || !form.to) { if (form.source === 'broker') out.push('Choose a first and a last day.'); } else if (form.from > form.to) out.push('The first day is after the last one.');
    for (const f of ownFields(options, form.engine)) { const p = numberProblem(f, form.numbers[f.key]); if (p) out.push(`${f.label}: ${p}.`); }
    if (over && !form.replace) out.push(`It would write over ${over.words}. Allow that, or type another name.`);
    return out;
}

// ── Words for what the server found ─────────────────────────────────────────

const listed = (l) => (l.n > l.days.length ? `${count(l.n)} days, the last ones ${l.days.map(day).join(', ')}` : l.days.map(day).join(', '));

/** What a run on these saved bars gets: { main, stored, notes: [{ tone, text }] }. */
export function coverageWords(c, { seconds, freeMb = null } = {}) {
    const notes = [];
    const note = (text, tone = 'warning') => notes.push({ text, tone });
    if (c.onlyMinutes?.n) note(`Left out, because only 1-minute bars of them are saved: ${listed(c.onlyMinutes)}.`);
    if (c.missing?.n) note(`Trading days without saved bars: ${listed(c.missing)}.`);
    if (c.unknown?.n) note(`Weekdays without saved bars (holidays, or never saved): ${listed(c.unknown)}.`, 'muted');
    if (c.thin) note(`It traded in only ${Math.round(c.traded * 100)}% of these ${sizeLabel(seconds)} bars. In the rest the price stands still, and a model learns little from that. Longer bars, or another symbol, give it more.`);
    if (c.contracts > 1) note(`${count(c.contracts)} contracts, one after the other, joined without the jump between them.`, 'muted');
    const mb = c.fits?.prepareMb;
    if (mb && freeMb !== null && mb > freeMb) note(`Preparing them takes about ${mbText(mb)} of memory and the training container has ${mbText(freeMb)} free. Take fewer days or longer bars, or stop something else first.`);
    else if (mb) note(`Preparing them takes about ${mbText(mb)} of memory.`, 'muted');
    return {
        main: c.days ? `${count(c.bars)} bars of ${count(c.days)} day${c.days === 1 ? '' : 's'}, ${span(c.first, c.last)}` : 'No saved bars in these days',
        stored: c.stored?.days ? `Saved in all: ${count(c.stored.days)} days, ${span(c.stored.first, c.stored.last)}` : null, notes,
    };
}

/** The training container's machine as lines: [{ label, text }]. */
export function machineLines(h) {
    if (!h) return [];
    const c = h.cpus || {}, m = h.memory || {};
    const cards = (h.cards || []).map((g) => `${g.name}, ${g.memory_mb ? mbText(g.memory_mb) : 'memory unknown'}${g.used_mb ? ` (${mbText(g.used_mb)} in use)` : ''}${g.driver ? `, driver ${g.driver}` : ''}`);
    return [
        { label: 'Processor', text: c.usable === c.machine ? `${c.machine} threads` : `${c.usable} of ${c.machine} threads (the container's limit)` },
        { label: 'Memory', text: m.total_mb ? `${mbText(m.available_mb)} free of ${mbText(m.total_mb)}${m.limited ? " (the container's limit)" : ''}` : 'unknown' },
        { label: 'Graphics card', text: cards.length ? cards.join(' · ') : h.cardProblem || 'none that the container can see: both engines run on the processor' },
        h.nitro ? { label: 'Nitro on Auto', text: `${count(h.nitro.n_envs)} accounts × ${count(h.nitro.n_steps)} steps (${h.nitro.why})` } : null,
    ].filter(Boolean);
}

/** A test's numbers: "183 trades, 13.7% won, −1,581.53 points, …" as parts. null = never tested. `cut`: the stop button ended it early. */
export function testOf(t) {
    if (!t) return null;
    if (t.error) return { error: t.error };
    const more = { sessions: t.sessions || null, cut: t.cut_short || (/^cut short/.test(t.note || '') ? t.note : null) };
    if (!t.n_trades) return { trades: 0, ...more };
    return { trades: t.n_trades, winRate: t.win_rate, pnl: t.total_pnl, avg: t.avg_pnl, sharpe: t.sharpe, hold: t.avg_hold_bars, ...more };
}

/** "5s bars, closed every day": what a model trades like. */
export const styleOf = (m) => [m.bar_seconds ? `${sizeLabel(m.bar_seconds)} bars` : m.timeframe || null, m.intraday === true ? 'closed every day' : m.intraday === false ? 'may hold overnight' : null, m.window_size && `looks back ${m.window_size} bars`].filter(Boolean).join(', ');
/** Backtests and live trading load bars of a minute and longer. */
export const underAMinute = (seconds) => Number(seconds) > 0 && Number(seconds) < 60;

/**
 * The trained models as choices for a backtest or a deployment on bars of `resolution` ('5' minutes, 'D'): one entry a weights
 * file, { file, name, tag, why, other }. `why`: it cannot be chosen, and that is the reason. `other`: it can, but it learned on
 * bars of another length and refuses these.
 */
export function choicesOf(models, resolution) {
    const seconds = resolution === 'D' ? 86400 : Number(resolution) * 60;
    return (models || []).flatMap((m) => {
        const name = m.model_name ? (m.symbol && m.symbol !== m.model_name ? `${m.model_name} (${m.symbol})` : m.model_name) : m.symbol || m.model_file || m.best_model;
        const short = underAMinute(m.bar_seconds);
        const why = m.problem || (short ? `It learned on ${sizeLabel(m.bar_seconds)} bars, and backtests and live trading load bars of 1 minute and longer.` : null);
        const other = !why && m.bar_seconds && seconds > 0 && m.bar_seconds !== seconds ? sizeLabel(m.bar_seconds) : null;
        return [[m.model_file, 'Final'], [m.best_model, 'Best on validation']].filter(([file], i) => file && (i === 0 || file !== m.model_file)).map(([file, tag]) => ({ file, name, tag, why, other }));
    });
}
