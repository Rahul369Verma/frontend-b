/**
 * How much of this computer an optimizer run may use, in words (26-Dec-2026). The server owns the modes, the machine and
 * every number (GET /api/research/compute, backend src/domain/research/computeProfile.js); this only turns them into text.
 */
export const mbText = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    return n >= 10240 ? `${Math.round(n / 1024)} GB` : n >= 1024 ? `${(n / 1024).toFixed(1)} GB` : `${Math.round(n)} MB`;
};
export const isComputeStatus = (d) => Array.isArray(d?.modes) && !!d.machine && !!d.settings?.mode;
export const modeOf = (status, key) => (status?.modes || []).find((m) => m.key === key) || null;
/** The mode a run gets: the one picked for it, else this computer's. A picked mode this server refuses is not used. */
export const modeInForce = (status, picked) => (picked && modeOf(status, picked) && !modeOf(status, picked).refused ? picked : status?.settings?.mode?.value || 'standard');

const workers = (n) => `${n} worker${n === 1 ? '' : 's'}`;
/** "11 workers", or "6 now, up to 16 workers" for a pool that follows free memory. */
export const workersText = (m) => (!m ? '' : m.target > m.workers ? `${m.workers} now, up to ${workers(m.target)}` : workers(m.workers));

export function machineText(machine) {
    if (!machine) return '';
    const mem = machine.totalMemMb ? ` · ${mbText(machine.totalMemMb)} of memory, ${mbText(machine.freeMemMb)} free now` : '';
    const held = machine.threadsInMachine && machine.threadsInMachine > machine.cores ? ` (of ${machine.threadsInMachine}: this container is limited)` : '';
    return `${machine.cores} CPU threads${held}${mem}${machine.cpu ? ` · ${machine.cpu}` : ''}`;
}

/** This computer's settings as rows (the first three are the Nitro mode's): what each is now, what automatic comes to, and whether it is the user's. */
export function settingRows(settings) {
    const show = (k, v) => (v == null ? 'worked out for each run' : k === 'threads' ? `${v}` : mbText(v));
    const help = {
        threads: 'How many CPU threads Nitro may use.',
        reserveMb: 'Nitro never takes this much. When less is free, workers leave until it is free again.',
        workerMb: 'Used to choose how many workers a run starts with. After five minutes the measured number is used.',
        keepMb: 'Multi-Leg Auto, both modes: each worker keeps what it worked out, so the next tests read it instead of working it out again. Less makes a run slower. The results are the same. Counts from the next start.',
    };
    return ['threads', 'reserveMb', 'workerMb', 'keepMb'].filter((k) => settings?.[k]).map((k) => {
        const s = settings[k];
        return { key: k, label: s.label, unit: s.unit, value: s.value, yours: s.yours, min: s.min, max: s.max, help: help[k], automatic: show(k, s.automatic), text: s.yours ? show(k, s.value) : `automatic (${show(k, s.automatic)})` };
    });
}

/** What a run says about its workers: "Nitro: 9 of up to 16 workers". */
export function runComputeText(c) {
    if (!c) return '';
    const label = c.mode === 'nitro' ? 'Nitro' : 'Standard';
    return `${label}: ${c.follows && c.target > c.workers ? `${c.workers} of up to ${workers(c.target)}` : workers(c.workers)}`;
}

/** What each worker holds, when it was measured: "about 700 MB each". */
export const workerMemoryText = (c) => (c?.workerMb ? `${c.workerMbMeasured ? 'measured' : 'expected'} ${mbText(c.workerMb)} each` : '');

/** One change of a run's workers: { when, text, why }. */
export function changeRows(c, istTime) {
    return [...(c?.changes || [])].reverse().map((x, i) => ({ key: `${x.at}-${i}`, when: istTime(x.at), text: x.from === x.to ? workers(x.to) : `${x.from} → ${workers(x.to)}`, why: x.why }));
}
