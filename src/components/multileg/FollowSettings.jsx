/**
 * FollowSettings — the leg-stop follow's settings, shown and edited here (user, 23-Dec-2026: "make the booked exit a
 * setting per trigger and can system find the best one in a study").
 *
 * GET / PUT /api/multileg/follows/settings (backend logic/services/legStopFollowJob.js settingsView / saveSettings;
 * the rule and its refusals: logic/multileg/legStopFollow.js followSettingsRefusal). Per trigger: the exit its NEW
 * paper buys are booked at (default: the +15% target, else 15:10), whether that is the default or yours, what any
 * target / stop / time limit made on past data and on the new buys before you save it, the study's best ways to sell
 * (ranked by the weaker half) each with "Use this", and the honesty check: the exit the study picks on the first half
 * of its period alone, and what that exit then made on the second half, which it never saw. Using one is always your
 * click: nothing changes by itself. A buy already open keeps the exit it was bought with. The capital the results
 * tables measure drawdown % and Sharpe on is a setting too. The last changes are listed with their times.
 */
import React, { useCallback, useEffect, useState } from 'react';   // useEffect: the first read only
import axios from 'axios';
import { API_URL } from '../../config/api.js';
import { Card, Chip, Spinner, Placeholder, StatusBadge } from '../viz/primitives';
import { inr, istDateTime, pnlTone } from '../viz/tokens.js';
import { useAuthMaybe } from '../../context/authState.js';
import { toast } from '../toastStore.js';
import { gridLabel, gridCell, keyOfParts, partsOfKey, triggerPlain, verdictTone } from './legStopFollowFormat.js';

export const FOLLOW_SETTINGS_PATH = '/api/multileg/follows/settings';
const VERDICT_SHORT = { 'worth-testing': 'Worth testing more', mixed: 'Mixed', loses: 'Loses', thin: 'Too few to judge', none: 'No buys' };
const fin = (v) => v != null && Number.isFinite(Number(v));
const pctOf = (x) => `${Math.round(Number(x) * 100)}%`;

function Net({ v }) {
    if (!fin(v)) return <span className="text-fg-5">—</span>;
    return <span className={pnlTone(v)}>{inr(v, { sign: true })}</span>;
}

/** "+₹410 a buy · 66% win · 312 buys" from { n, avg, win }. */
function Avg({ s, unit = 'buys' }) {
    if (!s || !s.n) return <span className="text-fg-5">no buy</span>;
    return <span className="whitespace-nowrap"><Net v={s.avg} /> a buy{fin(s.win) ? ` · ${pctOf(s.win)} win` : ''} · {s.n} {unit}</span>;
}

const selectCls = 'bg-slate-800 border border-line rounded px-1 py-0.5 text-xs text-fg-2 disabled:opacity-60';

function PartSelect({ label, value, options, onChange, disabled }) {
    return (
        <label className="inline-flex items-center gap-1 text-2xs text-fg-5">{label}
            <select aria-label={label} className={selectCls} disabled={disabled} value={value == null ? '' : String(value)}
                onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}>
                {options.map((o) => <option key={o.v == null ? 'none' : o.v} value={o.v == null ? '' : String(o.v)}>{o.label}</option>)}
            </select>
        </label>
    );
}

/** The honesty check: the exit picked on the first half alone, and what it then made on the second. */
function PickCheck({ pick }) {
    if (!pick) return null;
    const held = fin(pick.B?.avg) && pick.B.avg > 0;
    return (
        <p className={`text-3xs ${pick.B?.n ? (held ? 'text-success' : 'text-warning') : 'text-fg-5'}`} data-testid="follow-pick-check">
            Picked on the 1st half alone: <b>{pick.label}</b> (<Net v={pick.A?.avg} /> a buy over {pick.A?.n || 0}).
            {pick.B?.n ? <> On the 2nd half, which it never saw: <Net v={pick.B.avg} /> a buy over {pick.B.n}: {held ? 'it held up' : 'it did not hold up'}.</> : ' The 2nd half has no buy to check it on.'}
        </p>
    );
}

/**
 * One trigger: its exit now, the choice, what the choice made, the study's best and the honesty check.
 * Keyed by its saved exit (FollowSettingsView), so a save starts a fresh choice from the new value.
 */
function TriggerSetting({ k, t, grid, defaultLabel, canEdit, saving, onSave }) {
    const [draft, setDraft] = useState(t.key);
    const [error, setError] = useState(null);
    const parts = partsOfKey(draft);
    const set = (part, v) => { setDraft(keyOfParts({ ...parts, [part]: v })); setError(null); };
    const past = gridCell(t.study?.grid?.[draft]);
    const liveC = t.live?.grid?.[draft];
    const liveS = Array.isArray(liveC) ? { n: liveC[0], avg: liveC[1], win: liveC[2] } : null;
    const changed = draft !== t.key;
    const busy = saving === k;
    const save = async (key) => {
        const r = await onSave(k, { booked: { [k]: key } });
        if (!r.ok) setError(r.error);
    };
    const tpOpts = (grid?.tp || []).map((v) => ({ v, label: v == null ? 'none' : `+${Math.round(v * 100)}%` }));
    const slOpts = (grid?.sl || []).map((v) => ({ v, label: v == null ? 'none' : `−${Math.round(v * 100)}%` }));
    const tOpts = (grid?.maxMin || []).map((v) => ({ v, label: v == null ? 'to 15:10' : `${v} min` }));
    return (
        <div className="rounded-lg border border-line/60 p-2 space-y-1.5 text-2xs" data-testid={`follow-setting-${k}`}>
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-fg-2">{triggerPlain(k)}</span>
                <span className="text-fg-3">booked at <b data-testid={`follow-setting-${k}-now`}>{t.label}</b></span>
                <Chip tone={t.yours ? 'live' : 'muted'} title={t.yours ? `Your setting. The default is ${defaultLabel}.` : 'The default: no setting saved'}>{t.yours ? 'yours' : 'default'}</Chip>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <PartSelect label="Target" value={parts.tp} options={tpOpts} onChange={(v) => set('tp', v)} disabled={!canEdit || busy} />
                <PartSelect label="Stop" value={parts.sl} options={slOpts} onChange={(v) => set('sl', v)} disabled={!canEdit || busy} />
                <PartSelect label="Time limit" value={parts.maxMin} options={tOpts} onChange={(v) => set('maxMin', v)} disabled={!canEdit || busy} />
                {canEdit && changed && (
                    <button type="button" onClick={() => save(draft)} disabled={busy}
                        className="px-2 py-0.5 rounded bg-primary/20 text-primary-ink border border-primary/40 hover:bg-primary/30 disabled:opacity-50">
                        {busy ? 'Saving…' : `Save: ${gridLabel(draft)}`}
                    </button>
                )}
                {canEdit && changed && <button type="button" onClick={() => setDraft(t.key)} className="text-fg-5 hover:text-fg-3">Undo</button>}
                {canEdit && t.yours && !changed && (
                    <button type="button" onClick={() => save(null)} disabled={busy} className="text-fg-4 hover:text-fg underline-offset-2 hover:underline"
                        title={`Back to the default: ${defaultLabel}`}>Back to default</button>
                )}
            </div>
            {error && <p className="text-2xs text-danger" role="alert" data-testid={`follow-setting-${k}-error`}>Not saved: {error}</p>}
            <div className="text-fg-4" data-testid={`follow-setting-${k}-made`}>
                {changed ? <>What <b>{gridLabel(draft)}</b> made: </> : 'What it made: '}
                past data {past ? <><Avg s={past.all} /> <span className="text-fg-5">(1st half <Net v={past.A.avg} /> · 2nd half <Net v={past.B.avg} />)</span></> : <span className="text-fg-5">{t.study ? 'no buy' : 'no study yet'}</span>}
                {' · '}new paper buys {liveS ? <Avg s={liveS} /> : <span className="text-fg-5">none re-priced yet</span>}
            </div>
            {t.study?.best?.length > 0 && (
                <div className="space-y-0.5" data-testid={`follow-setting-${k}-best`}>
                    <div className="text-fg-3">The study&apos;s best ways to sell <span className="text-fg-5">(ranked by the weaker half: it has to work in both)</span></div>
                    {t.study.best.map((g, i) => (
                        <div key={g.key} className="flex flex-wrap items-center gap-1.5 text-fg-3">
                            <span className="text-fg-5">{i + 1}.</span><b>{g.label}</b>: <Avg s={g.all} />
                            <span className="text-fg-5"> · 1st half <Net v={g.A?.avg} /> · 2nd half <Net v={g.B?.avg} /> · no-trigger buy <Net v={g.control} /></span>
                            <Chip tone={verdictTone(g.verdict?.key)} title={g.verdict?.text}>{VERDICT_SHORT[g.verdict?.key] || '—'}</Chip>
                            {canEdit && (draft === g.key ? <span className="text-fg-5">{t.key === g.key ? '(in use)' : '(chosen: save it above)'}</span> : (
                                <button type="button" onClick={() => { setDraft(g.key); setError(null); }}
                                    className="px-1.5 py-px rounded border border-line-2 text-fg-3 hover:text-fg" aria-label={`Use ${g.label} for ${triggerPlain(k)}`}>Use this</button>
                            ))}
                        </div>
                    ))}
                    <PickCheck pick={t.study.pick} />
                </div>
            )}
        </div>
    );
}

/** The capital; keyed by its saved value (FollowSettingsView), so a save starts a fresh draft. */
function CapitalSetting({ data, canEdit, saving, onSave }) {
    const cap = data.settings?.capital;
    const [draft, setDraft] = useState(String(cap ?? ''));
    const [error, setError] = useState(null);
    const range = data.capitalRange || {};
    const n = Number(draft);
    const changed = draft !== String(cap ?? '');
    const save = async (v) => { const r = await onSave('capital', { capital: v }); if (!r.ok) setError(r.error); };
    return (
        <div className="space-y-1 text-2xs" data-testid="follow-setting-capital">
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-fg-2">Capital for the results tables</span>
                <span className="text-fg-3">{inr(cap)}</span>
                <Chip tone={data.set?.capital ? 'live' : 'muted'} title={`The default is ${inr(data.defaults?.capital)}, the single-leg backtester's own`}>{data.set?.capital ? 'yours' : 'default'}</Chip>
            </div>
            <p className="text-fg-5 max-w-3xl">Drawdown % and Sharpe are measured on it, as a single-leg backtest measures them on its capital. It changes no buy and no rupee result.</p>
            {canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                    <input type="number" aria-label="Capital in rupees" className={`${selectCls} w-32`} min={range.min} max={range.max} step={1000}
                        value={draft} onChange={(e) => { setDraft(e.target.value); setError(null); }} />
                    {changed && <button type="button" disabled={saving === 'capital' || !Number.isFinite(n)} onClick={() => save(n)}
                        className="px-2 py-0.5 rounded bg-primary/20 text-primary-ink border border-primary/40 hover:bg-primary/30 disabled:opacity-50">{saving === 'capital' ? 'Saving…' : 'Save'}</button>}
                    {data.set?.capital && !changed && <button type="button" onClick={() => save(null)} className="text-fg-4 hover:text-fg hover:underline">Back to default</button>}
                    <span className="text-fg-5">whole rupees, {inr(range.min)} to {inr(range.max)}</span>
                </div>
            )}
            {error && <p className="text-danger" role="alert" data-testid="follow-setting-capital-error">Not saved: {error}</p>}
        </div>
    );
}

const changeText = (c) => (String(c.what || '').startsWith('booked')
    ? `${c.what.replace('booked ', 'booked at, ')}: ${gridLabel(c.from)} → ${gridLabel(c.to)}`
    : `${c.what}: ${inr(c.from)} → ${inr(c.to)}`);

/** The view, given GET /multileg/follows/settings. `onSave(what, patch)` → { ok, error }. */
export function FollowSettingsView({ data, canEdit = true, saving = null, onSave }) {
    if (!data) return null;
    const keys = ['x1.2', 'x1.3', 'x1.4', 'stop'].filter((k) => data.triggers?.[k]);
    const defaultLabel = data.defaults?.bookedLabel || gridLabel(data.defaults?.booked);
    return (
        <div className="space-y-3" data-testid="follow-settings">
            <p className="text-2xs text-fg-4 max-w-3xl">
                <b>How each trigger&apos;s paper buys are booked.</b> Each buy is sold, for the test&apos;s count, at the exit set for its trigger (default:
                {' '}{defaultLabel}). Pick a target, a stop and a time limit; what that choice made on past data and on the new buys shows before you save it.
                The study ranks every choice by its weaker half and the best ones have <b>Use this</b>. Nothing changes until you save, and every buy is
                still priced at every other exit too.
            </p>
            {data.engineRunning
                ? <StatusBadge level="info">Saved on this server and used at once: each NEW paper buy is booked at its trigger&apos;s exit. A buy already open keeps the exit it was bought with. The study books at these settings when it runs.</StatusBadge>
                : <StatusBadge level="info">This server does not run the multileg engine: a change here sets how this server&apos;s study books its buys and the &quot;your setting&quot; rows of its tables. The paper buys are made where the engine runs (production), with production&apos;s own setting: change it there.</StatusBadge>}
            {!canEdit && <StatusBadge level="warning">Only an admin can change these settings: they are shown read-only.</StatusBadge>}
            {!data.study && <p className="text-2xs text-fg-5">No study yet: run it (Past-data study) to see what each choice made on the recorded days and which is best.</p>}
            {data.study && <p className="text-3xs text-fg-5">Past data: the study of {data.study.from} → {data.study.to} ({data.study.days} days; 1st half {data.study.halves?.A}, 2nd half {data.study.halves?.B}). New paper buys: since {data.liveSince}.</p>}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
                {keys.map((k) => <TriggerSetting key={`${k}|${data.triggers[k].key}`} k={k} t={data.triggers[k]} grid={data.grid} defaultLabel={defaultLabel} canEdit={canEdit} saving={saving} onSave={onSave} />)}
            </div>
            <CapitalSetting key={String(data.settings?.capital)} data={data} canEdit={canEdit} saving={saving} onSave={onSave} />
            <Card variant="inset" title={`Last changes (${(data.changes || []).length})`} storageKey="fold:multi-leg|follow-settings-changes" defaultOpen={false}
                summary={data.changes?.[0] ? `${istDateTime(data.changes[0].at)} · ${data.changes[0].what}` : 'none yet'}>
                {!data.changes?.length ? <p className="text-2xs text-fg-5">No change yet: every trigger is at the default.</p> : (
                    <ul className="text-2xs text-fg-3 space-y-0.5" data-testid="follow-settings-changes">
                        {data.changes.map((c, i) => <li key={`${c.at}|${c.what}|${i}`}><span className="text-fg-5">{istDateTime(c.at)}</span> · {changeText(c)}</li>)}
                    </ul>
                )}
            </Card>
        </div>
    );
}

/** The settings with their data; `onSaved` lets the panel reload what depends on them. */
export default function FollowSettings({ onSaved = null }) {
    const auth = useAuthMaybe();
    const canEdit = auth ? auth.can('PUT', FOLLOW_SETTINGS_PATH) : true;
    const [data, setData] = useState(null);
    const [err, setErr] = useState(null);
    const [saving, setSaving] = useState(null);
    const load = useCallback(async () => {
        try { const r = await axios.get(`${API_URL}/multileg/follows/settings`, { timeout: 60000 }); setData(r.data); setErr(null); }
        catch (e) { setErr(e?.response?.data?.error || e.message); }
    }, []);
    useEffect(() => { load(); }, [load]);
    const onSave = async (what, patch) => {
        setSaving(what);
        try {
            const r = await axios.put(`${API_URL}/multileg/follows/settings`, patch);
            const n = r.data?.changed?.length || 0;
            toast.success(n ? `Saved: ${r.data.changed.map((c) => c.what).join(', ')}` : 'Nothing changed');
            await load();
            if (onSaved) onSaved();
            return { ok: true };
        } catch (e) {
            return { ok: false, error: e?.response?.data?.error || e.message };
        } finally { setSaving(null); }
    };
    if (err) return <Placeholder>Could not load the settings: {err}</Placeholder>;
    if (!data) return <Spinner label="Loading the settings…" />;
    return <FollowSettingsView data={data} canEdit={canEdit} saving={saving} onSave={onSave} />;
}
