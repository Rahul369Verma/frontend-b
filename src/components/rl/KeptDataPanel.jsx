import { Panel } from '../viz/primitives.jsx';
import { istDateTime } from '../viz/tokens';
import { mbText } from '../compute/computeModel.js';
import { toast } from '../toastStore.js';
import { useConfirm } from '../confirmContext.js';
import { post } from './rlApi.js';
import { isActive } from './rlModel.js';
import { Chip } from './parts.jsx';
import { SMALL } from './styles.js';

const KIND = { train: 'training', evaluate: 'test', parity: 'audit', old: 'from before 26 Dec 2026' };

/** What runs keep on the disk: their bars, needed to test their model again, and their log. */
export default function KeptDataPanel({ data, onChange }) {
    const confirm = useConfirm(), items = data.data?.items || [], total = items.reduce((s, i) => s + (i.mb || 0), 0);
    const changed = () => { data.reload(); onChange?.(); };
    const remove = async (list, what) => {
        const used = [...new Set(list.flatMap((i) => i.usedBy || []))];
        if (!await confirm({ title: 'Delete kept data', danger: true, confirmLabel: 'Delete', body: `Delete ${what} (${mbText(list.reduce((s, i) => s + (i.mb || 0), 0))}), with the bars and the logs?${used.length ? ` ${used.map((u) => `“${u}”`).join(', ')} cannot be tested again after that. The model${used.length === 1 ? ' itself stays' : 's themselves stay'}.` : ''}` })) return;
        const failed = [];
        for (const i of list) { try { await post('/data/delete', { name: i.name }); } catch (e) { failed.push(`${i.name}: ${e.message}`); } }
        if (failed.length) toast.error(`Not deleted: ${failed.slice(0, 3).join(' ')}${failed.length > 3 ? ` and ${failed.length - 3} more` : ''}`);
        changed();
    };
    const idle = items.filter((i) => !isActive(i)), free = idle.filter((i) => !(i.usedBy || []).length);
    return (
        <Panel title="Kept bars and logs" docs="ai-manager#data" storageKey="rl.data" defaultOpen={false} summary={data.data ? `${items.length} kept, ${mbText(total)}` : null}
            right={free.length > 0 && <button type="button" className={SMALL} onClick={() => remove(free, `the ${free.length} no model needs`)}>Delete what no model needs</button>}>
            {data.error && <p role="alert" className="text-xs text-danger">{data.error}</p>}
            {data.data && items.length === 0 && <p className="text-xs text-fg-5">Nothing is kept.</p>}
            <ul className="divide-y divide-line/60">
                {items.map((i) => (
                    <li key={i.name} className="py-2 flex items-center gap-2 flex-wrap text-xs">
                        <span className="min-w-0 flex-1 basis-56 break-all text-fg-2">{i.name.replace(/^jobs\//, '')}</span>
                        <Chip>{KIND[i.kind] || i.kind || 'file'}</Chip>
                        <span className="text-fg-5">{mbText(i.mb)}{i.bars === false ? ', the log only' : ''}{i.modified ? `, ${istDateTime(i.modified * 1000)}` : ''}</span>
                        {(i.usedBy || []).length > 0 && <span className="text-fg-4">needed to test {i.usedBy.join(', ')} again</span>}
                        <button type="button" className={SMALL} disabled={isActive(i)} title={isActive(i) ? 'This run is still going.' : undefined} onClick={() => remove([i], i.name.replace(/^jobs\//, ''))}>Delete</button>
                    </li>
                ))}
            </ul>
        </Panel>
    );
}
