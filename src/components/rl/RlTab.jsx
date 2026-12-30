import { useEffect, useRef } from 'react';
import { Panel } from '../viz/primitives.jsx';
import { useAnswer } from './rlApi.js';
import KeptDataPanel from './KeptDataPanel.jsx';
import MachinePanel from './MachinePanel.jsx';
import ModelsPanel from './ModelsPanel.jsx';
import RunsPanel, { UnfinishedPanel } from './RunsPanel.jsx';
import TrainForm from './TrainForm.jsx';

const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/**
 * The RL agent: train it on the platform's saved bars (from 5 seconds up) or a broker's history, watch it, judge it, keep it.
 * `runs` and the open run belong to the page, whose tab shows how many are going.
 */
export default function RlTab({ runs, open, onOpen }) {
    const options = useAnswer('/options'), saved = useAnswer('/saved'), settings = useAnswer('/settings');
    const hardware = useAnswer('/hardware', { everyMs: runs.going ? 15000 : 60000 });
    const models = useAnswer('/models/info'), checkpoints = useAnswer('/checkpoints'), data = useAnswer('/data');
    // A run that ended left a model, a recovery copy or a log: read them again.
    const ended = runs.runs.filter((r) => r.endedAt).length, known = useRef(null);
    const { reload: readModels } = models, { reload: readCopies } = checkpoints, { reload: readData } = data;
    useEffect(() => {
        if (!runs.loaded) return;
        if (known.current !== null && known.current !== ended) { readModels(); readCopies(); readData(); }
        known.current = ended;
    }, [ended, runs.loaded, readModels, readCopies, readData]);
    const started = (jobId) => { onOpen(jobId); runs.reload(); readData(); readCopies(); };
    const form = options.data;
    return (
        <div className="space-y-6" data-testid="rl-tab">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                <Panel title="Train a new model" docs="ai-manager#rl" storageKey="rl.form">
                    {options.error && !form && <p role="alert" className="text-xs text-danger">{options.error}</p>}
                    {!form && options.loading && <p className="text-xs text-fg-5">Loading the form…</p>}
                    {form && <TrainForm options={form} saved={saved.error && !saved.data ? { error: saved.error } : saved.data} hardware={hardware.data} runs={runs.runs} models={models.data} checkpoints={checkpoints.data?.checkpoints} today={istToday()} onStarted={started} />}
                </Panel>
                <div className="space-y-6 min-w-0">
                    <RunsPanel state={runs} open={open} onOpen={onOpen} />
                    <UnfinishedPanel state={checkpoints} onStarted={started} />
                    <MachinePanel hardware={hardware} settings={settings} />
                </div>
            </div>
            <ModelsPanel models={models} runs={runs.runs} hub={form?.hub || null} onChange={runs.reload} />
            <KeptDataPanel data={data} onChange={() => { runs.reload(); readModels(); }} />
        </div>
    );
}
