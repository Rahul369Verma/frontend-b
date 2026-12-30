// Docs: Parity Audit (/parity-audit) — the two training engines must play the same game.
export default {
    id: 'parity-audit',
    title: 'Parity Audit',
    route: '/parity-audit',
    summary: 'Two engines train the RL agent: Standard and Nitro. This page plays both side by side on the same bars, with the same moves, and compares what each one showed the agent and paid it. If they differ, a model trained on one has learned another game than the other plays.',
    sections: [
        {
            id: 'overview',
            title: 'Why it matters',
            md: `The [RL agent](ai-manager#overview) learns from what each move earns. The rules of that game (costs, stops, targets, the reward for holding, the penalty for overtrading) are written twice: once for **Standard** and once for **Nitro**, which needs them in a form a graphics card can run. When one is changed and the other is not, nothing fails: the models just learn different things. In 2026 four such rules had drifted apart.

Run it after any change to the engines or the features, on the bars you train on. It takes about half a minute to a minute, and twice that with the indicators.`,
        },
        {
            id: 'config',
            title: 'Compare the engines',
            md: `- **Bars to compare on**: saved bars, a broker's history or made-up bars. The choices are the same as in [training](ai-manager#rl). Made-up bars need no data, and real ones test more.
- **What it sees** and the **window**: as in the training you want to check.
- **Bars played as whole sessions** and **as one stretch**: how much is played in each of the two ways below. More bars test more and take longer.
- **Also compare the indicators written for JAX**: a second set of indicators that no training uses. It never decides the result.

An audit is a run like any other: it appears under [Runs](ai-manager#jobs) too.`,
        },
        {
            id: 'results',
            title: 'Reading the result',
            md: `**The engines are alike in all 6 checks** means that a model trained on either has learned the same game. **The engines differ** is a bug to fix before you compare or continue models across engines. The log names the first bar where they part.

The list keeps every audit, with the bars and the settings it ran on.`,
        },
        {
            id: 'moves',
            title: 'The same moves in both engines',
            md: `Both engines get the same random moves on the same bars, in two ways: **closed every day** (whole sessions) and **positions kept overnight** (one long stretch). Three things are compared in each:

| Compared | Meaning |
|---|---|
| **What it was paid** | the reward of every bar |
| **What it was shown** | everything the agent sees at every bar |
| **When it was over** | whether both ended at the same bar |

Each row says how much of the allowed difference was used. A small one is normal: Standard counts with 64 bits and Nitro with 32. For the same reason a stop or a target that lies within 0.002 points of a bar's high or low may be hit in one engine and not in the other. These ties are counted and named, and they are not a failure.`,
        },
        {
            id: 'indicators',
            title: 'The indicators written for JAX',
            md: `A second implementation of about 70 indicators exists for a graphics card. Neither engine trains on it: both take their features from the same code. The comparison is here for the day somebody wants to use it. Rows that fail or come close to their limit are listed first; the filter finds one by name.`,
        },
    ],
};
