import { useState } from 'react';
import { Panel } from '../viz/primitives.jsx';
import { istDateTime } from '../viz/tokens';
import { toast } from '../toastStore.js';
import { ask, post } from './rlApi.js';
import { machineLines } from './rlModel.js';
import { SettingRow } from './parts.jsx';
import { SMALL } from './styles.js';

/** The computer the training container runs on, a real test of its card, and the settings of this page. */
export default function MachinePanel({ hardware, settings }) {
    const { data: h, error, reload } = hardware;
    const [asking, setAsking] = useState(false);
    const test = async () => {
        setAsking(true);
        try { await post('/hardware/test'); await reload(); } catch (e) { toast.error(`The card test did not start: ${e.message}`); } finally { setAsking(false); }
    };
    const save = async (body) => { const saved = await ask('/settings', { method: 'PUT', body }); settings.reload(); return saved; };
    const t = h?.cardTest, v = h?.versions || {}, p = h?.predictions;
    return (
        <Panel title="The computer it trains on" docs="ai-manager#computer" storageKey="rl.machine" summary={h ? machineLines(h).slice(0, 2).map((l) => l.text).join(' · ') : null}
            right={<button type="button" className={SMALL} onClick={reload}>Refresh</button>}>
            <div className="space-y-3 text-xs" data-testid="rl-machine">
                {error && <p role="alert" className="text-danger">{error}</p>}
                {h && (
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                        {machineLines(h).map((l) => <div key={l.label} className="contents"><dt className="text-fg-5">{l.label}</dt><dd className="text-fg-2 min-w-0 break-words">{l.text}</dd></div>)}
                        {p && <div className="contents"><dt className="text-fg-5">Predictions</dt><dd className={p.running ? 'text-fg-2' : 'text-warning'}>{p.running ? 'the prediction server is running' : `the prediction server is not running${p.ended ? `: ${p.ended}` : ''}`}</dd></div>}
                        <div className="contents"><dt className="text-fg-5">Versions</dt><dd className="text-fg-5">{[h.agentVersion && `agent ${h.agentVersion}`, v.jax && `JAX ${v.jax}`, v.flax && `Flax ${v.flax}`, v.torch && `PyTorch ${v.torch}`].filter(Boolean).join(' · ')}</dd></div>
                    </dl>
                )}
                {h?.problem && <p className="text-warning">{h.problem}</p>}
                {h?.cards?.length > 0 && (
                    <div className="space-y-1">
                        <button type="button" className={SMALL} disabled={asking || h.testing} onClick={test}>{h.testing ? 'Testing the card…' : 'Test the card'}</button>
                        <p className={t ? (t.ok ? 'text-success' : 'text-danger') : 'text-fg-5'}>{t ? `${t.words}${t.at ? ` (${istDateTime(t.at * 1000)})` : ''}` : 'A short piece of real Nitro work on the card and on the processor: it says whether the card works here, and how much faster it is.'}</p>
                    </div>
                )}
                {settings.data?.fields && (
                    <div className="border-t border-line pt-3 space-y-3" data-testid="rl-settings">
                        <h3 className="text-sm font-semibold text-fg-2">Settings</h3>
                        {settings.data.error && <p className="text-warning">The saved settings cannot be read now ({settings.data.error}), so the last ones known are shown.</p>}
                        {settings.data.fields.map((f) => <SettingRow key={`${f.key}|${f.value}|${f.yours}`} field={f} onSave={save} />)}
                    </div>
                )}
            </div>
        </Panel>
    );
}
