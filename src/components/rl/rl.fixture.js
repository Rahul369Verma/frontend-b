/** Real answers of /api/rl (26-Dec-2026, dev machine, production's saved bars), shortened: the RL tab's tests run on them. */
export const OPTIONS = {
    fields: [
        { group: 'main', key: 'timesteps', label: 'Steps to learn', def: 500000, min: 1000, max: 10000000000, help: 'One step is one decision on one bar. Under 100,000 it rarely learns more than to hold still.', int: true },
        { group: 'main', key: 'window_size', label: 'Bars it looks back on', def: 100, min: 20, max: 1000, help: 'What it sees at each decision. More bars need more memory and time.', int: true },
        { group: 'main', key: 'exit_cooldown', label: 'Bars to wait after an exit', def: 0, min: 0, max: 1000, help: 'Entering again sooner costs it reward. 0 = no wait.', int: true },
        { group: 'standard', key: 'n_envs', label: 'Accounts trading side by side', def: 0, min: 0, max: 256, help: 'Each is a process of its own. Auto starts one for every processor thread, 12 at most. Free memory may allow fewer.', int: true, auto: 0 },
        { group: 'nitro', key: 'nitro_n_envs', label: 'Accounts trading side by side', def: 0, min: 0, max: 65536, help: 'Auto sizes it to the graphics card, or to the processor without one.', int: true, auto: 0 },
        { group: 'nitro', key: 'nitro_n_steps', label: 'Steps of each account before it learns', def: 0, min: 0, max: 8192, help: 'Accounts × steps is what one round learns from.', int: true, auto: 0 },
        { group: 'learning', key: 'n_epochs', label: 'Passes over each round', def: 10, min: 1, max: 50, help: 'More passes learn more from the same steps, and drift sooner.', int: true, nitro: 4 },
        { group: 'learning', key: 'batch_size', label: 'Steps in one learning pass', def: 0, min: 0, max: 65536, help: 'Auto fits it to the round.', int: true, auto: 0 },
        { group: 'learning', key: 'lr_initial', label: 'Learning rate at the start', def: 0.0003, min: 1e-07, max: 0.01, help: 'Too high and it collapses to one move, too low and it does not get there.' },
        { group: 'learning', key: 'lr_final', label: 'Learning rate at the end', def: 0.0001, min: 1e-07, max: 0.01, help: 'It falls in a straight line from the start to this.', nitro: 0.0003 },
        { group: 'learning', key: 'gamma', label: 'Weight of later rewards', def: 0.99, min: 0.5, max: 0.9999, help: '0.99: a reward 100 bars away counts 37%. Lower for scalping.' },
        { group: 'learning', key: 'gae_lambda', label: 'Smoothing of the reward estimate', def: 0.95, min: 0.5, max: 1, help: 'Lower for short holds, higher for long ones.' },
        { group: 'learning', key: 'ent_p1_start', label: 'Trying things out: start', def: 0.1, min: 0, max: 1, help: 'How much it is paid for not being sure. Raise it when a model only holds.' },
        { group: 'learning', key: 'ent_p1_end', label: 'after phase 1', def: 0.04, min: 0, max: 1, help: 'Phase 2 starts from here.' },
        { group: 'learning', key: 'ent_p2_end', label: 'after phase 2', def: 0.015, min: 0, max: 1, help: 'Phase 3 starts from here.' },
        { group: 'learning', key: 'ent_p3_end', label: 'at the end', def: 0.005, min: 0, max: 1, help: 'The last value.' },
        { group: 'learning', key: 'checkpoint_freq', label: 'Recovery copy every (steps)', def: 50000, min: 0, max: 1000000000, help: 'A run that dies goes on from its last copy. At most one a minute, 0 = no copies.', int: true },
    ],
    audit: [
        { group: 'engines', key: 'window_size', label: 'Bars it looks back on', def: 100, min: 20, max: 1000, help: 'As in the runs you train: every observation of this many bars is compared.', int: true },
        { group: 'engines', key: 'session_bars', label: 'Bars played as whole sessions', def: 12000, min: 500, max: 200000, help: 'The newest sessions that fit in, one at least. Each is closed at its end.', int: true },
        { group: 'engines', key: 'stretch_bars', label: 'Bars played in one stretch', def: 4000, min: 500, max: 200000, help: 'The newest ones, with positions kept overnight.', int: true },
        { group: 'indicators', key: 'skip', label: 'Bars to skip at the start', def: 100, min: 0, max: 5000, help: 'RSI, ATR and ADX need a run-up, and the two libraries fill it differently.', int: true },
        { group: 'indicators', key: 'tol', label: 'Largest difference allowed', def: 0.001, min: 0.000001, max: 1, help: 'Between the two values of one indicator on the same bar.' },
    ],
    curriculum: { key: 'curriculum', def: '30/30/40', label: 'Steps of the three phases (%)', help: 'Phase 1 trains on the oldest 40% of the training bars, phase 2 on the oldest 75%, phase 3 on all of them.', choices: ['20/20/60', '20/30/50', '30/30/40', '33/33/34', '40/30/30', '50/25/25'] },
    engines: [
        { key: 'STANDARD', label: 'Standard', what: 'Stable-Baselines3 on PyTorch, on the processor. Several accounts, each in a process of its own.' },
        { key: 'NITRO', label: 'Nitro', what: 'JAX: hundreds of accounts side by side in one compiled step. Uses an NVIDIA card when the training container sees one, else the processor.' },
    ],
    brokers: [{ key: 'fyers', label: 'Fyers' }, { key: 'angel_one', label: 'Angel One' }],
    brokerData: [
        { key: 'SPOT', label: 'The symbol itself', what: 'An index or a stock as it is; a commodity as its continuous front month.' },
        { key: 'AUTO', label: 'Auto', what: 'An index under 65 days: the future of its first month, which a broker keeps only while it is listed. Else the symbol itself.' },
        { key: 'ARCHIVE_SPOT', label: 'Archive files, spot', what: 'The files in data_archives/SPOT: the six indexes, June 2025 to February 2026.' },
        { key: 'ARCHIVE', label: 'Archive files, mixed', what: 'The files in data_archives: other dates for every bar size, some of them futures.' },
    ],
    brokerSizes: [{ seconds: 60, label: '1m' }, { seconds: 180, label: '3m' }, { seconds: 300, label: '5m' }, { seconds: 600, label: '10m' }, { seconds: 900, label: '15m' }, { seconds: 1800, label: '30m' }, { seconds: 3600, label: '1h' }, { seconds: 86400, label: '1d' }],
    profiles: [
        { description: 'Core TA + MTF(5m,15m) + SMC/Wyckoff/OB (76 features) — balanced default', features: 76, higher: ['5m', '15m'], key: 'base' },
        { description: 'Full 4-TF stack: 5m+15m+60m+1D macro bias (88 features)', features: 88, higher: ['5m', '15m', '60m', '1d'], key: 'mtf_full' },
        { description: 'Lean core + 16 extra candlestick patterns (77 features)', features: 77, higher: ['5m', '15m'], key: 'lean_cdl' },
    ],
    defaultProfile: 'base', agentVersion: '2.1.0', hub: 'me/rl-models', api: { ok: true, error: null },
};
export const SAVED = {
    items: [
        { symbol: 'NSE:NIFTY50-INDEX', u: 'NIFTY', ex: 'NSE', group: 'Indexes', series: [{ key: 'spot', finest: 5, contracts: 1 }, { key: 'future', finest: 5, contracts: 101 }] },
        { symbol: 'MCX:CRUDEOIL', u: 'CRUDEOIL', ex: 'MCX', group: 'Commodities', series: [{ key: 'future', finest: 5, contracts: 109 }] },
        { symbol: 'NSE:YESBANK-EQ', u: 'YESBANK', ex: 'NSE', group: 'Stocks', series: [{ key: 'spot', finest: 5, contracts: 1 }, { key: 'future', finest: 5, contracts: 3 }] },
    ],
    sizes: [{ seconds: 5, label: '5s' }, { seconds: 10, label: '10s' }, { seconds: 15, label: '15s' }, { seconds: 30, label: '30s' }, { seconds: 60, label: '1m' }, { seconds: 180, label: '3m' }, { seconds: 300, label: '5m' }, { seconds: 600, label: '10m' }, { seconds: 900, label: '15m' }, { seconds: 1800, label: '30m' }, { seconds: 3600, label: '1h' }],
    source: 'production database (SSH tunnel), db trading_bot, read-only',
};
export const COVERAGE = { symbol: 'NSE:NIFTY50-INDEX', series: 'spot', seconds: 5, from: '2026-11-23', to: '2026-12-24', stored: { first: '2026-11-16', last: '2026-12-24', days: 28 }, first: '2026-11-23', last: '2026-12-24', days: 23, bars: 103500, contracts: 1, traded: 0.991, thin: false, onlyMinutes: { n: 0, days: [] }, missing: { n: 0, days: [] }, unknown: { n: 0, days: [] }, fits: { enough: true, needBars: 802, prepareMb: 598, words: null } };
export const HARDWARE = { agentVersion: '2.1.0', cardProblem: null, cardTest: null, cardUsed: false, cards: [], checking: false, cpus: { limit: 3, machine: 12, usable: 3 }, device: 'cpu', memory: { available_mb: 1153, limited: true, total_mb: 3072 }, nitro: { auto: { n_envs: 4, n_steps: 128 }, n_envs: 4, n_steps: 128, why: 'Auto for 3 processor threads, no graphics card' }, predictions: { ended: null, running: true, since: 1798239381.4796777, starts: 1 }, suggested: { engine: null, why: 'No graphics card is used here: both engines learn on the processor. Nitro makes more steps a second and learns from each fewer times.' }, testing: false, versions: { flask: '3.0.0', flax: '0.10.4', gymnasium: '1.4.0', huggingface_hub: '2.8.0', jax: '0.4.38', jaxlib: '0.4.38', numpy: '2.5.5', optax: '0.2.5', optuna: '5.1.0', pandas: '3.1.2', pandas_ta: '0.4.71b0', shimmy: '2.1.0', "stable-baselines3": '2.9.2', tensorboard: '2.22.0', torch: '2.16.0+cpu' } };
export const SETTINGS = {
    fields: [
        { key: 'stop_grace_min', label: 'Time to save after Stop', unit: 'minutes', def: 10, min: 1, max: 240, int: true, what: 'A stopped run finishes its step, saves what it learned and judges it. After this long it is ended without saving.', value: 10, yours: false },
        { key: 'card_share', label: 'Share of the graphics card a run may take', unit: '', def: 0.9, min: 0.1, max: 0.95, what: 'Runs beside it, and the screen when the card also drives one, live in the rest. Applies to runs started from now on.', value: 0.9, yours: false },
        { key: 'spare_disk_gb', label: 'Disk space that stays free', unit: 'GB', def: 2, min: 1, max: 500, what: 'A run whose saved bars would leave less than this is refused before anything is written.', value: 2, yours: false },
    ],
    error: null, updatedAt: null,
};
export const MODELS = [
    { model_name: 'N_base', symbol: 'NSE:NIFTY50-INDEX', engine: 'NITRO', model_file: 'N_base_nitro_final.npz', file_size_kb: 2074, best_model: 'N_base_nitro_best.npz', best_model_size_kb: 2074, _metadata_file: 'N_base_nitro_metadata.json', files: [{ name: 'N_base_nitro_best.npz', kb: 2074, part: 'best' }, { name: 'N_base_nitro_final.npz', kb: 2074, part: 'final' }, { name: 'N_base_nitro_metadata.json', kb: 8, part: 'metadata' }], problem: null, timestamp: '2026-12-25T23:19:50.793327Z', profile: 'base', timesteps: 6000, steps_done: 15360, stopped: null, trained_at: '2026-12-25T23:19:50.793327Z', timeframe: '5sec', bar_seconds: 5, intraday: true, start_date: '2026-12-07', end_date: '2026-12-24', data_length: 63000, data_source: { broker: 'saved spot', from: '2026-12-07', to: '2026-12-24' }, base_model: null, agent_version: '2.1.0', version: 'v6.17', training_duration_human: '0h 14m 44s', description: null, features: 76, window_size: 60, action_distribution: { Hold: 98.1, Buy: 0.1, Sell: 0.6, Exit_Long: 0, Exit_Short: 1.2 }, tests: { final: { n_trades: 93, win_rate: 0.065, total_pnl: -1556.93, avg_pnl: -16.74, sharpe: -24.747, avg_hold_bars: 10.8, long: { count: 27, win_rate: 0.074, total_pnl: -365.96 }, short: { count: 66, win_rate: 0.061, total_pnl: -1190.97 }, sessions: 2 }, best: { n_trades: 93, win_rate: 0.065, total_pnl: -1556.93, avg_pnl: -16.74, sharpe: -24.747, avg_hold_bars: 10.8, long: { count: 27, win_rate: 0.074, total_pnl: -365.96 }, short: { count: 66, win_rate: 0.061, total_pnl: -1190.97 }, sessions: 2 } }, looked_ahead: false, can_predict: true, used_by: [] },
    { model_name: 'E2E_NIFTY_5s', symbol: 'NSE:NIFTY50-INDEX', engine: 'NITRO', model_file: 'E2E_NIFTY_5s_nitro_final.npz', file_size_kb: 2351, best_model: 'E2E_NIFTY_5s_nitro_best.npz', best_model_size_kb: 2351, _metadata_file: 'E2E_NIFTY_5s_nitro_metadata.json', files: [{ name: 'E2E_NIFTY_5s_nitro_best.npz', kb: 2351, part: 'best' }, { name: 'E2E_NIFTY_5s_nitro_final.npz', kb: 2351, part: 'final' }, { name: 'E2E_NIFTY_5s_nitro_metadata.json', kb: 9, part: 'metadata' }], problem: null, timestamp: '2026-12-25T23:04:43.174695Z', profile: 'mtf_full', timesteps: 60000, steps_done: 1024, stopped: { reason: 'stopped', at_step: 1024, of: 59392 }, trained_at: '2026-12-25T23:04:43.174695Z', timeframe: '5sec', bar_seconds: 5, intraday: true, start_date: '2026-11-23', end_date: '2026-12-24', data_length: 103500, data_source: { broker: 'saved spot', from: '2026-11-23', to: '2026-12-24' }, base_model: null, agent_version: '2.1.0', version: 'v6.17', training_duration_human: '0h 4m 53s', description: null, features: 87, window_size: 100, action_distribution: { Hold: 0, Buy: 35.7, Sell: 1.5, Exit_Long: 45.7, Exit_Short: 17.1 }, tests: { final: { n_trades: 183, win_rate: 0.137, total_pnl: -1581.53, avg_pnl: -8.64, sharpe: -19.257, avg_hold_bars: 7.4, long: { count: 175, win_rate: 0.143, total_pnl: -1511.62 }, short: { count: 8, win_rate: 0, total_pnl: -69.92 }, sessions: 3, cut_short: 'cut short by the stop button: not every session was judged' }, best: { n_trades: 183, win_rate: 0.137, total_pnl: -1581.53, avg_pnl: -8.64, sharpe: -19.257, avg_hold_bars: 7.4, long: { count: 175, win_rate: 0.143, total_pnl: -1511.62 }, short: { count: 8, win_rate: 0, total_pnl: -69.92 }, sessions: 3, cut_short: 'cut short by the stop button: not every session was judged' } }, looked_ahead: false, can_predict: true, used_by: [] },
];
export const DATA = { folder: '/app/training_data', items: [{ bars: true, kind: 'train', mb: 4, modified: 1798241128.4915245, name: 'jobs/N_more_1798240795989', status: 'training', usedBy: [] }, { bars: true, kind: 'train', mb: 4, modified: 1798240793.2204242, name: 'jobs/N_base_1798239888375', status: 'completed', usedBy: ['N_base'] }, { bars: true, kind: 'train', mb: 6.6, modified: 1798239885.4732099, name: 'jobs/E2E_NIFTY_5s_1798239556300', status: 'stopped', usedBy: ['E2E_NIFTY_5s'] }] };
/** An audit on 5-second bars as it ended on the dev machine, with three of its 70 indicators (one made to differ, one missing). */
const row = (name, metric, value, threshold, bars, passed, note, about) => ({ name, metric, value, threshold, bars, passed, note, about });
const both = (mode, bars, note, reward, seen) => [
    row(`same_rewards_${mode}`, 'max_abs_diff', reward, 0.00003, bars, true, note, 'engines'), row(`same_observations_${mode}`, 'max_abs_diff', seen, 0.0002, bars, true, note, 'engines'),
    row(`same_ends_${mode}`, 'different_bars', 0, 0, bars, true, note, 'engines'),
];
export const AUDIT_RUN = {
    jobId: 'parity_NSE_NIFTY50-INDEX_1798243000000', kind: 'parity', status: 'completed', symbol: 'NSE:NIFTY50-INDEX', modelName: 'NSE:NIFTY50-INDEX', profile: 'mtf_full', windowSize: 100, indicators: true, skip: 100, tol: 0.001,
    agentVersion: '2.1.0', card: null, source: 'saved spot', barSeconds: 5, days: { n: 3, first: '2026-12-22', last: '2026-12-24', bars: 13500, traded: 0.99 },
    startedAt: '2026-12-26T05:00:00.000Z', endedAt: '2026-12-26T05:01:06.000Z', why: null, progress: null, doing: null, stopping: null,
    result: { engines: { alike: 6, differ: 0, skipped: 0 }, indicators: { alike: 1, differ: 1, skipped: 1 } },
    checks: [
        ...both('sessions', 8998, '972 trades in 2 sessions', 2.2e-7, 0.0000012),
        ...both('one_stretch', 3999, "438 trades, 1 ties (a stop or target on the bar's own price, where 32 and 64 bits may decide differently)", 1.9e-7, 0.00013),
        row('RSI_14_norm', 'max_abs_diff', 1.2e-7, 0.001, 13400, true, '', 'indicators'), row('trend_regime', 'direction_match_%', 97.5, 98, 13400, false, '335 mismatches', 'indicators'),
        row('cdl_star', 'skip', 0, 0, 0, null, 'not in the JAX output', 'indicators'), row('throughput_13,500_bars', 'elapsed_s', 15.5, 0, 13500, null, '', 'speed'),
    ],
    logs: 'THE ENGINES: all 6 checks alike.\n', logBytes: 900, logCut: false,
};
