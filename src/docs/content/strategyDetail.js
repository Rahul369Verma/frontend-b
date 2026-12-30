// Docs: Strategy Detail (/strategy/:symbol) — one deployment's (or one index's) full results.
export default {
    id: 'strategy-detail',
    title: 'Strategy Detail',
    route: '/strategy/NSE:NIFTY50-INDEX',
    summary: 'The results page for one single-option deployment (or every trade on one index): equity curve, day-by-day curves, calendar, every trade with its path, and when in the day it makes or loses money. Reached from a deployment card\'s results buttons or the Live Portfolio.',
    sections: [
        {
            id: 'scope',
            title: 'What is being shown: deployment or index',
            where: 'Header',
            md: `The header names the deployment (its ID can be copied) and says **INACTIVE** if it is switched off. Two scopes:

- **This deployment** — only trades tagged with this exact deployment (deployment tagging started at a certain date, so very old trades may be missing).
- **Every trade on this underlying** — all trades on the index, whichever strategy took them.

**Jump to another deployment** switches without going back. The window selector picks the last 7 / 30 / 90 days or all time.`,
        },
        {
            id: 'leg-stop',
            title: 'The page of a leg-stop buy',
            where: 'Header and the Signals view',
            md: `A [leg-stop buy](dashboard#leg-stop-buys) buys the option a multi-leg strategy is losing on. Its page is this page, with four differences:

- **Takes its signals from** names the multi-leg strategy, with a link to that strategy's own results. **Compare all leg-stop buys** opens the comparison on the Dashboard.
- **Its card** is at the top: what it is doing now, why, and what ends it, with the on/off switch, the PAPER / LIVE switch, Edit, History, Delete and what past data says.
- **PAPER | LIVE** picks which trades the page shows. Every tile, chart and table below follows it. The two are never added together. A buy order that never filled, and a buy that closed without a P&L, are counted beside it and left out of the numbers.
- **Signals** is one more view: every signal it got in the chosen window, whether it bought, why not when it did not, and what the buy made.

If the leg-stop buy was deleted, the page says so and still shows the trades it made.`,
        },
        {
            id: 'summary',
            title: 'Summary tiles',
            md: `**Total P&L**, number of **trades**, **win rate**, **profit factor**, best and worst trade, best and worst day, average win and average loss — all for the chosen scope and window. With no closed trade in the window the tiles show — instead of a number. Profit factor shows **∞** when there were wins and no loss. If the trades could not be read, the page says so and why; it never shows that as "no trades". See [Reading performance statistics](basics#stats) for what each means.`,
        },
        {
            id: 'tabs',
            title: 'The views',
            md: `A link can open one of them directly (\`?tab=trades\`), and the address follows the view you pick.

| View | Shows |
|---|---|
| **Equity Curve** | Cumulative P&L trade by trade. |
| **Day by day** | One curve per trading day — how each day's P&L built up through the session. Some trade paths are rebuilt from the 1-minute option archive: approximate and before costs (marked so). |
| **Calendar** | One square per day, coloured by result. |
| **Trades** | Every trade: entry, exit, contract, the option held (**SOLD CE** for a sold one), worst and best point while open ([MAE/MFE](glossary#mae-mfe)), reason, P&L. Expand a row to see its price path. |
| **P&L · Hours** | The distribution of trade results (how many small wins, big losses…) and a heat-map of P&L by **weekday × time of day** — where in the week and the session the strategy makes or loses money. The hours are the index's own exchange session: MCX runs into the night, Delta all day and all week. Trades outside it are counted under the map. |
| **Signals** | Only on a [leg-stop buy](#leg-stop): every signal it got, and why one was not bought. |`,
        },
    ],
};
