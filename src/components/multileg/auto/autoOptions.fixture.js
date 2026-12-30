/** GET /api/multileg/optimize/options as the server answers it (backend logic/multileg/autoSearch.js describe). */
export const OPTIONS = {
    searches: [
        { key: 'guided', label: 'Guided', recommended: true, what: 'Goes in rounds towards what earns.', plan: { parts: [0.25, 0.5, 1], signalFirst: 48, signalStep: 16, signalPatience: 3, gridFirst: 200, gridStep: 40, gridPatience: 3, gridMost: 2400 } },
        { key: 'fast', label: 'Fast', what: 'The same with smaller rounds.', plan: { parts: [0.25, 0.5, 1], signalFirst: 24, signalStep: 10, signalPatience: 2, gridFirst: 120, gridStep: 20, gridPatience: 2, gridMost: 1200 } },
        { key: 'full', label: 'Every combination', what: 'Nothing is skipped.', plan: null },
    ],
    planKeys: {
        signalFirst: { least: 4, most: 600, what: 'signal search: tests of its first round, per survivor' },
        signalStep: { least: 2, most: 200, what: 'signal search: tests of each later round' },
        signalPatience: { least: 1, most: 10, what: 'signal search: rounds without a better result before it stops' },
        gridFirst: { least: 20, most: 5000, what: 'structure sweep: tests of its first round, per survivor' },
        gridStep: { least: 5, most: 1000, what: 'structure sweep: tests of each later round' },
        gridPatience: { least: 1, most: 10, what: 'structure sweep: rounds without a better result before it stops' },
        gridMost: { least: 40, most: 20000, what: 'structure sweep: most tests per survivor' },
    },
    windows: {
        max: 6, notFor: 'Delta lists an expiry every day, so its days are not told apart.',
        presets: [{ v: 'all', label: 'every day' }, { v: '0', label: 'the expiry day' }, { v: '1', label: 'the day before expiry' }, { v: '0-1', label: 'the expiry day and the day before' }, { v: '2+', label: '2+ days before expiry' }],
        sets: [
            { label: 'Every day', windows: ['all'] },
            { label: 'Last 2 days vs the days before', windows: ['all', '0-1', '2+'] },
            { label: 'Each day of a weekly expiry', windows: ['all', '0', '1', '2', '3', '4+'] },
        ],
    },
    costs: { signalMsPerBar: 0.45, testMsPerBar: 0.018, workers: 11 },
    limit: { value: 200000, mine: null, default: 200000, least: 10, most: 1000000 },
    grids: { short_straddle: [36, 3600, 19440], bull_put_spread: [108, 3600, 15552], short_strangle: [108, 10800, 97200], zone_strangle: [108, 21600, 194400] },
    gridsNoGate: { short_straddle: [18, 1200, 6480], bull_put_spread: [54, 1200, 5184], short_strangle: [54, 3600, 32400], zone_strangle: [54, 7200, 64800] },
};
