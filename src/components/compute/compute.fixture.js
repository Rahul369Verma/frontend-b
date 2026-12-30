/** GET /api/research/compute as the server answers it (backend logic/services/researchCompute.js status). */
export const COMPUTE = {
    machine: { cores: 16, threadsInMachine: 16, cpu: 'Test CPU', totalMemMb: 15800, freeMemMb: 12000, swapUsedMb: 0, enginesOn: false },
    settings: {
        mode: { value: 'standard', default: 'standard', yours: false },
        threads: { value: 0, default: 0, yours: false, automatic: 16, label: 'CPU threads', unit: 'threads', max: 16 },
        reserveMb: { value: 0, default: 0, yours: false, automatic: 2370, label: 'Memory kept free', unit: 'MB', min: 1580 },
        workerMb: { value: 0, default: 0, yours: false, automatic: 1495, label: 'Memory a worker needs', unit: 'MB' },
        keepMb: { value: 0, default: 0, yours: false, automatic: 420, label: 'Memory for finished work', unit: 'MB' },
    },
    settingsError: null, bars: 168000,
    modes: [
        { key: 'standard', label: 'Standard', what: 'One worker per CPU thread, less one kept free.', refused: null, workers: 15, target: 15, limitedBy: 'threads', why: '15 workers: 16 CPU threads, one kept free' },
        { key: 'nitro', label: 'Nitro', what: 'Every CPU thread, and as many workers as free memory holds.', refused: null, workers: 6, target: 16, limitedBy: 'memory', workerMb: 1495, reserveMb: 2370, why: '6 workers now, up to 16: 12 GB is free, 2.3 GB stays free, and a worker needs about 1.5 GB. More join as memory frees' },
    ],
    gpu: 'The optimizers run on CPU threads.',
};
export const REFUSED = {
    ...COMPUTE, machine: { ...COMPUTE.machine, enginesOn: true },
    modes: [COMPUTE.modes[0], { ...COMPUTE.modes[1], refused: 'the trading engines run on this server.', workers: 15, target: 15 }],
};
