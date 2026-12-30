/**
 * "Each day before expiry on its own" (Research, kind expiry-days) in rows and words. Pure. The numbers, the ways and
 * the defaults are the server's (backend logic/multileg/expiryDayStudy.js, logic/services/research.js).
 */
export const AXES = Object.freeze([
    { key: 'entry', title: 'Entry time', text: (v) => v },
    { key: 'leg_sl_x', title: 'Leg stop', text: (v) => `${v}×` },
    { key: 'sl_x_credit', title: 'Structure stop', text: (v) => (v == null ? 'none' : `${v}×`) },
    { key: 'tp_pct_credit', title: 'Target', text: (v) => (v == null ? 'none' : `${v}%`) },
]);
/** The ways to use the study in a few words, for headings; the server's full words are in the table of ways. */
const SHORT = Object.freeze({ live: "Today's settings", skip: 'Only days that earned', one: 'One better setting', plan: 'A plan by day' });
export const wayShort = (w) => SHORT[w?.key || w?.way] || w?.label || 'The way judged';
export const comboText = (c) => (c ? AXES.map((a) => `${a.title.toLowerCase()} ${a.text(c[a.key])}`).join(', ') : '—');

/** The groups of days a structure can be read in: weekly, monthly, then each index. */
export const groupNames = (structure) => (structure?.tables || []).map((t) => t.group);

/** One group's days as table rows: today's settings, then the day's own best setting, each on both windows. */
export function dayRows(structure, group) {
    const t = (structure?.tables || []).find((x) => x.group === group);
    return (t?.days || []).filter((d) => d.live).map((d) => ({
        days: d.days, label: d.label, live: d.live, pick: d.pick, carries: d.carries, by: d.by, conditions: d.conditions || [],
    }));
}

/**
 * One setting's values on one day, best on the chosen days first marked: `held` says whether it also beat today's value
 * later (null when there is nothing to compare).
 */
export function axisRows(row, axis, live) {
    const xs = row?.by?.[axis] || [];
    const now = xs.find((x) => x.value === live[axis]);
    const best = xs.reduce((a, x) => (x.chosen.avg != null && (!a || x.chosen.avg > a.chosen.avg) ? x : a), null);
    return xs.map((x) => ({
        value: x.value, chosen: x.chosen, judged: x.judged, today: x === now, best: x === best,
        held: x === best && x !== now && now && x.judged.avg != null && now.judged.avg != null ? x.judged.avg > now.judged.avg : null,
    }));
}

const LABEL = Object.freeze({
    indices: 'Indices', from: 'From', to: 'To', structures: 'Structures', structure: 'Verdict on', judge: 'Way judged', live: "Today's settings", entries: 'Entry times', leg_sl_x: 'Leg stops', sl_x_credit: 'Structure stops',
    tp_pct_credit: 'Targets', square_off: 'Square-off', skip_gap_pct: 'No entry on a gap of', lots: 'Lots', days: 'Days to expiry', minChosen: 'Days needed to choose', cuts: 'Asked again up to',
});
const listed = (v) => (v == null ? 'none' : typeof v === 'object' ? v.name || comboText(v) : String(v));
/** Every setting the run used, marked yours (different from the server's default) or default. */
export function settingsRows(settings, defaults) {
    if (!settings) return [];
    const same = (k) => JSON.stringify([].concat(settings[k] ?? null).map(listed).sort()) === JSON.stringify([].concat(defaults?.[k] ?? null).map(listed).sort());
    return Object.keys(LABEL).filter((k) => k in settings).map((k) => ({
        key: k, label: LABEL[k], yours: defaults ? !same(k) : false,
        value: k === 'to' ? settings[k] || 'yesterday' : k === 'live' ? comboText(settings[k]) : Array.isArray(settings[k]) ? settings[k].map(listed).join(', ') || 'none' : k === 'skip_gap_pct' ? (settings[k] == null ? 'off' : `${settings[k]}%`) : listed(settings[k]),
    }));
}

// ── the new-experiment form ──────────────────────────────────────────────────────────────────────────────────────
const textOf = (xs) => (xs || []).map((v) => (v == null ? 'none' : v)).join(', ');
const words = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
const numbers = (s) => words(s).map((x) => (/^(none|off)$/i.test(x) ? null : Number(x)));

/** The form's fields from the server's defaults. */
export function draftOf(D) {
    if (!D) return null;
    return {
        indices: [...D.indices], from: D.from, structure: D.structure, judge: D.judge, lots: String(D.lots), square_off: D.square_off, skip_gap_pct: D.skip_gap_pct == null ? '' : String(D.skip_gap_pct),
        liveEntry: D.live.entry, liveLeg: String(D.live.leg_sl_x), liveSl: D.live.sl_x_credit == null ? '' : String(D.live.sl_x_credit), liveTp: D.live.tp_pct_credit == null ? '' : String(D.live.tp_pct_credit),
        entries: textOf(D.entries), leg_sl_x: textOf(D.leg_sl_x), sl_x_credit: textOf(D.sl_x_credit), tp_pct_credit: textOf(D.tp_pct_credit), days: textOf(D.days), minChosen: String(D.minChosen), cuts: textOf(D.cuts),
    };
}
const orNull = (v) => (String(v ?? '').trim() === '' ? null : Number(v));
/** The form's fields → the experiment's params, the server's defaults left unsaid. */
export function paramsOf(f, D) {
    const p = {
        indices: [...f.indices], from: f.from, structure: f.structure, judge: f.judge, lots: Number(f.lots), square_off: f.square_off, skip_gap_pct: orNull(f.skip_gap_pct),
        live: { entry: f.liveEntry, leg_sl_x: Number(f.liveLeg), sl_x_credit: orNull(f.liveSl), tp_pct_credit: orNull(f.liveTp) },
        entries: words(f.entries), leg_sl_x: numbers(f.leg_sl_x), sl_x_credit: numbers(f.sl_x_credit), tp_pct_credit: numbers(f.tp_pct_credit), days: words(f.days), minChosen: Number(f.minChosen), cuts: words(f.cuts),
    };
    return Object.fromEntries(Object.entries(p).filter(([k, v]) => k === 'indices' || k === 'from' || JSON.stringify(v) !== JSON.stringify(D?.[k] ?? null)));
}
/** What the form still needs; the server checks every value again and says what it refuses. */
export function draftErrors(f, chosenTo) {
    if (!f) return ['a server that knows this study (update it)'];
    const e = [];
    if (!f.indices.length) e.push('at least one index');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f.from || ''))) e.push('the first day to study, as a date');
    else if (chosenTo && chosenTo < f.from) e.push('a "chosen on" end after the first day studied');
    for (const [k, w] of [['leg_sl_x', 'leg stops'], ['sl_x_credit', 'structure stops'], ['tp_pct_credit', 'targets']]) if (numbers(f[k]).some((v) => Number.isNaN(v)) || !words(f[k]).length) e.push(`${w} as numbers with commas (or "none")`);
    if (!words(f.entries).length) e.push('at least one entry time');
    return e;
}
export const ruleOf = (f, ways = []) => `${f.structure}: ${(ways.find((w) => w.key === f.judge) || {}).label || f.judge}, against ${f.liveEntry}, leg stop ${f.liveLeg}×, structure stop ${f.liveSl ? `${f.liveSl}×` : 'none'}, target ${f.liveTp ? `${f.liveTp}%` : 'none'} every day (${f.indices.join(', ')}; ${f.lots} lot${Number(f.lots) === 1 ? '' : 's'}, after charges).`;
