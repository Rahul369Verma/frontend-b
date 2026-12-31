// Docs: Multi-Leg (/multi-leg) — build, test, optimise, deploy and review option structures.
export default {
    id: 'multi-leg',
    title: 'Multi-Leg',
    route: '/multi-leg',
    summary: 'Everything about multi-option structures (spreads, straddles, strangles, condors, butterflies): draw one, test it on history, search for good settings, run it live or on paper, and review what it earned. The page has ten tabs, used roughly left to right.',
    sections: [
        {
            id: 'overview',
            title: 'What this page is for, and the order to use it',
            md: `A [multi-leg structure](basics#multi-leg-idea) holds several options at once. This page is a full workshop for them:

| Tab | Use it to… |
|---|---|
| **Builder** | Draw any structure leg by leg and see its payoff, greeks, probability of profit and margin. |
| **Backtest** | Run one structure on past data and see every trade. |
| **Optimizer** | Try many settings for one structure, ranked honestly on data they were not chosen on. |
| **Scan** | Run every structure on several indexes at default settings — a quick leaderboard. |
| **Auto ⚡** | The big search: strategies × settings × structures × indexes, in four stages. |
| **Deploy** | Run your strategies, in four views: **Today** (what is running), **Start a strategy** (deploy a saved one), **LIVE & broker** (real money) and **Activity log** (what the engine did). |
| **Results** | Review everything the deployments have booked. |
| **Compare** | Up to six deployments side by side. |
| **Research** | Ideas being tested before they touch money: saved **Experiments**, the **Leg-stop follow** paper test and the **Market regime** read. None of them changes a deployment. |
| **Calendar** | Expiries (holiday-moved ones too), events and holidays; who trades each day and on which times; past days by P&L and day type. |

A typical path: find an idea in **Scan** or **Auto**, check it in **Backtest**, **Save** it, deploy it as PAPER from **Deploy**, then judge it in **Results** before ever considering LIVE.`,
        },
        {
            id: 'setup-panel',
            title: 'The setup panel (Backtest, Optimizer, Scan, Auto)',
            where: 'Left side of the research tabs',
            md: `The research tabs share one setup panel. Each setting has a tooltip; the important ones:

### What to test
- **⭐ Professional preset** — a ready-made setup for the chosen structure (strikes, stops, entry time). A starting point, not a recommendation.
- **🧭 Market read** — reads the index's recent momentum and where option sellers are positioned, and suggests a preset. In testing, its *direction* call did not beat chance; use it as context, not as a signal.
- **Structure** — the template (iron condor, short strangle, butterfly, …). The **Payoff at expiry** chart beside it shows its shape: profit (above zero) or loss (below) for each index level on expiry day, per unit.
- **Symbol** — the index. **From / To** — the date range.
- **Data source** — *Broker candles + model chain* prices options from a volatility model for any dates (estimated prices). *Live option-chain archive* uses real recorded bid/ask prices, but only exists from 15 Sep 2026 (the August recording was lost when the old server died). Real prices are more trustworthy; model prices reach further back.
- **Option prices** (with *Broker candles* or *Stitched*) — *Real traded prices where stored* (the default, 22-Dec-2026): every leg is entered, marked, stopped and closed at that option's own traded price, from Fyers' history of expired contracts — NSE index options from Oct 2018, BSE from Aug 2023, MCX and Delta the same way. These are the last trade in each 5 minutes, not a bid/ask quote. A strike or day with no stored price is refused and counted (the result says how many), never priced by the model. Recent days whose contracts have not expired yet are not stored, so end the range at the last stored expiry. *Model* prices every leg with Black-Scholes instead; on MCX and Delta it priced sold premium 21–26% too rich, and on 2-Nov-2026 it gave the NIFTY straddle +₹2,962 a lot where the real trade made −₹328. With a **zone** structure (Zone Strangle, Zone Iron Condor) the strikes are then chosen on the **real chain** at the entry: every stored strike's last traded price and its open interest at that moment (bid/ask from the measured spread model), so the OI walls are the market's own. The result says how many entries used the real chain and why any fell back to the model's chain.
- **Validation (OOS)** — hold out the last 20–40% of the period as an [out-of-sample](glossary#oos) check. Always on in Auto.

### When to enter
- **Entry trigger** — *Time* enters at a fixed clock time; *Strategy signal* waits for a single-option strategy (for example Breakout Range) to signal, then opens the structure in that direction. **Tuned signal params** come from an optimizer champion or a save; discard them to run the strategy at its defaults.

### How big, and what to refuse
- **Risk per trade (₹)** — size each structure so its worst case risks about this much; lots = budget ÷ worst-case loss per lot, capped by **max lots**.
- **Daily loss cap** — the deployment stops entering for the day after losing this much.
- **Max short vega / max |delta|** — refuse structures that are too exposed to a volatility jump, or that start out already leaning one way. Enforced in both the backtest and the live engine.
- **Entry slippage cap** — LIVE entries are limit orders no more than this % away from the quote.

### Strike placement
- **Offset** uses the template's fixed distances from the current price. **Zone** chooses the short strikes from the market's own probability picture (see [Builder](#builder-tab)), within a **delta band** (for example 0.15–0.45) and with **wings** a set number of strike steps further out. Far wings did better on return-on-margin in testing.
- **AI zone review** — *off*; *shadow* (an AI second opinion is stored but never changes anything); *gate* (skip the entry if the AI objects).

### Volatility and realism
- **Min / max IVP** — only sell premium when volatility is rich, or only buy when it is cheap ([IVP](glossary#ivp)).
- **Delta alert** — warn when a "neutral" structure has drifted directional.
- **Spread model** (backtest only) — a minimum ₹ cost per leg and wider spreads further from the money, so backtests pay realistic costs. The spread also follows the time of day as measured on recorded quotes: wider at the open and on expiry afternoons (\`spread_shape: flat\` turns it off). An order larger than the measured depth at the best price pays one more price level for each extra block (\`depth_impact: off\`). Entries go through live's own order rule: a leg sold with no bid waits for the next bar, and a price more than 10% worse than decided is not sent and the day stands down (\`entry_order_rules: off\`).
- **Charges by date** — each trade pays the rates in force that day: STT 0.15% on option sales from 1-Apr-2026 (0.1% before), NSE's fee 0.03553%, BSE's 0.0325%, ₹20 per order. Enter your broker's contract notes under Results → reconcile and each day is compared part by part (brokerage, STT, exchange, SEBI, stamp, GST).
- **Volatility source** — model prices use the volatility index known at that moment: India VIX for NIFTY, BANKNIFTY, FINNIFTY, MIDCPNIFTY, SENSEX and BANKEX; the CBOE gold and oil indices (GVZ, OVX) for MCX gold and crude. Each is scaled by a ratio measured on real option prices, separately for expiry day and for each hour of the session. On real straddles this lands 6–11% from the market price, against 12–37% for the old realised-vol estimate. Each result says which source priced it. Strikes away from the money are priced on the smile measured on real options for that underlying, so a sold strike the market runs to gets dearer as it really does. Where no vol index exists (natural gas), a multiplier measured on real straddles replaces the default. Each result also says how many recorded days its ratio rests on; MCX has few, so read its premiums as a band. Against real quotes (Sep–Dec 2026) the model made 1.01× real on NIFTY short straddles and 0.93× on BANKNIFTY, but it still overstates NIFTY expiry days (₹6,568 against ₹625 real over 12 days) and understates ordinary days a little. It is neither an upper nor a lower bound: use the real-quote check, or the stitched source, as the number to trust. The nightly audit compares each deployment's real days with the model by kind of day. A close anchor (\`anchor: on\`) prices premiums nearer the exchange's close but made day-by-day results less like real, so it is off by default.
- **Stops inside bars** — a backtest bar shows only its open, high, low and close; live watches every second. So each bar is checked in order: its open (a gap fills at the open's price), then the worst its high or low could do (leg stops, then the structure stop and the rupee stop), then the take-profit, then the close. Where the broker's 1-minute bars agree with the bar, the bar is walked minute by minute, in order, so a take-profit reached before the stop counts as the take-profit. Only a minute (or a bar with no agreeing minutes) that touched both counts as the stop. A stop fills past its level by what live's own stops paid since its 1-second watch began: about 0.6% on an ordinary day and 1% on expiry days, more for a fast or cheap option, plus the half-spread. Each result counts what fired inside bars and how many bars were walked by the minute. \`intrabar_stops: close\` restores the old close-only check; \`intrabar_path: range\` reads each bar whole.
- **IV multiplier** — used only where no index is measured (silver, natural gas, stocks, Delta): recent realised volatility × this number. **Calibrate** sets it from today's live chain.
- **Option forward** (backtest only) — index options are priced off the index **future**, as the market prices them, not the index × an interest rate (measured 14-Dec-2026: 22 points from the real forward on BANKNIFTY and 12 on NIFTY, against 88 and 19). \`forward: rate\` gives the old rule.
- **MCX contract switch** (backtest only) — MCX options trade on a futures contract, and in the days between an option's expiry and its future's they sit on the **next** contract. Those bars are priced at the next contract's level, so the jump in the broker's continuous series at the switch (natural gas +9% to +14%) is not taken as a move that stops structures out. \`contract_switch: raw\` reads the series as it is.
- **Unconfirmed highs/lows** — a bar whose high or low sticks far out past its neighbours is counted, with any stop it fired, but kept: the largest measured were real. \`bad_ticks: clamp\` cuts them.
- **Account capital (funds check)** — with \`capital\` set, each backtest entry is checked as live checks a LIVE one: margin plus what the broker holds for the safety stops, against capital plus the net so far. Fewer lots when fewer fit; none, and the day stands down. The result says how many entries were resized or skipped.

### Parameters
Every structure setting (profit target, stop loss, hold days, entry time, …) is listed and editable. In the Optimizer each one can be given a range to sweep.`,
        },
        {
            id: 'builder-tab',
            title: 'Builder tab',
            md: `Draw any structure by hand — no template needed.

- **Index, expiry, spot, IV** — leave spot and IV blank to use live market values. The chain shows the prices of the expiry you picked: live quotes first, the recorded chain when there are none. With neither, it says so.
- **Legs** — each row is one option: BUY or SELL, CE or PE, strike, **ratio** (lots of this leg per lot of the structure) and premium (blank = priced live; you can **pin** a price). Buttons flip every leg (turn a structure into its mirror image), set all legs to one expiry, scale all ratios, duplicate or remove a leg.
- **Summary** — net credit or debit, max profit, max loss, break-evens, **risk/reward** (max loss ÷ max profit), **intrinsic** (the part of the premium that cannot decay) and **time value** (the part that does — positive means you are paid to wait), **DTE** on the trading clock (what the maths uses) and on the calendar (what your broker shows).
- **Standard-deviation levels** — how far the index typically moves by expiry: about 2 in 3 days end within ±1σ.

### Analysis tabs
| Tab | Shows |
|---|---|
| **Payoff** | The structure's P&L at expiry and **now** across index levels, with σ bands and (optional) open interest per strike behind it. Hover to read the P&L and how far that level is from the current spot, in points and %. |
| **P&L Table** | A grid of P&L for index level × date, colour-coded. |
| **Greeks** | [Delta, theta, vega](basics#greeks) per leg and for the whole structure. |
| **Legs** | What each leg was priced at, from which quote (mid, last trade or pinned). |

### Zone finder
Suggests short strikes for a strangle or iron condor from the market's implied distribution. **Choose by** *EV ÷ tail* (expected value per unit of worst-case risk), *Max EV* or *Max POP*. It respects a delta band, wing width, an entry time and a planned exit time. **Load** puts the pick into the builder; **Score** rates the legs you already have. An optional AI reviewer can comment on event risk, but it cannot change the arithmetic.

### Chain ladder
The live option chain around the money: calls left, puts right, with open interest, bid/ask, half-spread, change, volume and vega columns you can toggle.

**Save** stores the structure as a saved strategy, which can then be backtested or deployed.`,
        },
        {
            id: 'backtest-tab',
            title: 'Backtest tab',
            md: `Runs the structure in the setup panel over the chosen dates and shows what it would have done.

### Headline tiles
**Trades**, **Win rate**, **Net P&L**, **Profit factor**, **Sharpe / Sortino** (return versus bumpiness), **Avg win / Avg loss**, **Max DD** (worst fall from a peak), **Avg margin**, **ROI on margin** (the whole test's net ÷ one trade's margin — it grows with the length of the test), **Capital needed** (average margin + the worst drawdown: the account one lot really needed) and **Return / yr on capital** (net per year ÷ capital needed; read this one to compare venues — on Delta's 1% margin, ROI on margin runs into thousands of percent), **Worst Δ/unit** (the most directional the structure ever got) and **Exits** (how trades ended: target, stop, time, expiry…). Hover any tile with a ⓘ for the exact definition.

### Equity chart
Running net profit trade by trade. A steady upward line is what you want; long flat or falling stretches are periods the structure did not work.

### Trades table
| Column | Meaning |
|---|---|
| **Entry / Exit / Hold** | When it opened, closed, and how long it was held. |
| **Reason** | Why it closed. |
| **Spot in→out** | The index at entry and exit. |
| **Credit** | Net premium received (or paid, if negative) per unit. |
| **Lots** | Size taken; "risk" sizing varies per trade. |
| **Worst Δ/u** | The most directional the structure was at any point while open. |
| **Margin** | Estimated margin blocked. |
| **Net ₹** | Profit after charges. |

### Option prices
The **Option prices** setting chooses what the backtest prices options with:

| Choice | What it is | Dates |
|---|---|---|
| **Broker candles + model chain** | Index candles from the broker; option prices worked out with a formula. Read the result as the best case, not a forecast. | Any |
| **Live option-chain archive** | Real bid/ask from the recorder, one snapshot a minute, checked by a separate copy of the exit rules: a quick first look, not what the live engine would have done. Stops are checked at each snapshot. | From 15 Sep 2026 |
| **Live engine replay** | **The live engine itself**, run on recorded prices: the same 10-second loop and one-second stop check, strike choice, stops, rupee stop, square-off and expiry handling. Fills follow the paper rule (the last traded price, raised to the bid when the bid is above it), exactly as live paper trades do, so the result is what a paper deployment with these settings would have done. A second figure shows how much the same fills would have cost as real orders (sell at the bid, buy at the ask). Sessions on the [quote tape](data-manager#quote-tape) use every tick. Sessions before the tape use the archive, one quote a minute: the decisions are the same, but a stop that trips between two snapshots fills at the next one. The result says how many sessions came from each. | Tape: from the day it started recording. Archive: from 15 Sep 2026 |

In a live engine replay, a setting that calls an outside service (the AI zone review) cannot be replayed. It is switched off for the run, and the result says so. Each night the replay is checked against the day's live trades; the result is on the Data Manager page.

The archive and the quote tape are recorded only in production. On a development copy of the app, both are read from production's database, read-only, through an SSH tunnel. The line under **Option prices** shows where recorded prices come from and whether that source answers. If it does not answer, it says so instead of reporting an empty archive.

### Attribution
Splits the profit into what came from the index moving (delta), time passing (theta), volatility changing (vega) and costs — useful to see *why* a structure made or lost money.

**Save** stores the configuration as a saved strategy (it then appears on the [Deploy](#deploy-saved-strategies) tab).`,
        },
        {
            id: 'optimizer-tab',
            title: 'Optimizer tab (grid sweep)',
            md: `Tries many combinations of settings for **one** structure on **one** index and ranks them.

- **Sweep configuration** — for each parameter you can enter several values (for example stop loss 1.2, 1.5, 2.0). Every combination is backtested, up to a **cap**. **Refine** re-tests finer values around the best results.
- **Ranking metric** — what "best" means (net P&L, profit factor, Sharpe…).

### Reading the results table
Each row is one combination. The **Val** columns (validation trades, win %, net, PF, Sharpe, ROI) are measured on the held-out period the settings were *not* chosen on — rank by these. **Train net** is the in-sample result, shown for comparison. A combination that is great in Train but poor in Val is overfitted.

**Apply** loads that combination into the setup panel and runs the full backtest.`,
        },
        {
            id: 'scan-tab',
            title: 'Scan tab',
            md: `Runs **every structure** on each selected index at **default settings**, producing one leaderboard. It answers "which kinds of structure have worked here lately?" before you spend time tuning one.

Columns: structure, its **outlook** (bullish / bearish / neutral / volatile), index, number of trades (validation trades if a hold-out is set), win %, net, profit factor, **ROI/margin**, train net. **Full backtest** opens the row in the Backtest tab; **Optimize** opens it in the Optimizer with the structure and index preloaded.`,
        },
        {
            id: 'delta-options',
            title: 'Delta Exchange options (BTC, ETH, gold)',
            md: `Pick **BTC · Delta**, **ETH · Delta** or **Gold (XAUT) · Delta** as the symbol to backtest, optimize, scan or run **Auto** on Delta Exchange India's options. They are **research only** for now: deploying one is refused (paper and live trading on Delta are not built yet).

What is real:
- **Contracts** — the expiries and strikes Delta had listed **at that moment** (from its own records, kept for every option since Dec-2023). Strikes are placed on Delta's real strike ladder. **Expiry:** the nearest (a daily, settling 17:30 IST); set **expiry_type** to WEEKLY (Friday) or MONTHLY (last Friday). A positional structure takes the nearest expiry at least **min_dte_entry** days away.
- **Size** — one lot is **one contract** (0.001 BTC, 0.01 ETH, 0.001 XAUT), valued at Delta's fixed **₹85 per USD**. Raise **lots** for a realistic size.
- **Option prices** — every leg is entered, marked, stopped and closed at **Delta's own MARK price** of that option at that moment. Delta keeps a 5-minute MARK history for every option it ever listed; this server stores it (\`scripts/syncDeltaMarks.js\`, from Jan-2024). A leg with no stored price refuses that day's entry, and the result counts it. Candles must be 5 minutes or longer. The result banner says **Delta's real option prices** and how many contracts it read.
- **Underlying** — Delta's **spot index** that the options settle on (BTC \`.DEXBTUSD\`, ETH \`.DEETHUSD\`, gold \`.DEXAUTUSD\`), not the perpetual future. Delta India's perpetuals barely traded at first (BTC's candles are one frozen price for most of Jan-2024).
- **Costs** — Delta's own fee on every fill: 0.01% of the underlying's value, at most 3.5% of the option's price, plus 18% GST. **Spreads** in dollars by the option's price, measured on Delta's books by the recorder (a $1,500 BTC leg ~$10 each way, a $10 one ~$0.85).
- **Margin** — Delta's isolated-margin rule: each sold option posts 1% of the index plus its price; a bought option costs its price. Delta's portfolio margin would be lower for hedged structures.
- **Clock** — crypto trades every day around the clock: entries can happen on any day (Saturday and Sunday included), time to expiry is calendar time, and there is no interest rate.

What is **not** real: a mark is Delta's fair value, not a trade; stops are decided on each bar's closing mark, so a spike inside a bar is not seen. If the stored prices are missing for a range, the run falls back to the old Black–Scholes model and says so in red — measured 7-Dec-2026, that model paid **21–26% more premium** than Delta's real prices, and the best four modelled BTC/ETH short straddles and strangles lost money on real prices. The recorder also saves Delta's real bid/ask every minute ([Data Archivist → Delta option data](data-manager#delta-options)).`,
        },
        {
            id: 'auto-tab',
            title: 'Auto ⚡ tab (the full race)',
            md: `The most thorough search: **every selected strategy × its settings × every structure × every index**, run in four stages so the time goes to the promising ideas.

| Stage | What happens |
|---|---|
| **1 · Broad race** | Every combination at default (plus a few random) settings. Only the best survive. |
| **2 · Signal tuning** | The survivors' entry-signal settings are searched. |
| **3 · Structure tuning** | The survivors' structure settings (targets, stops, strikes…) are swept, then refined. |
| **4 · Final check** | The champions are re-run over the whole period, optionally through the AI confirmation gate. |

### Settings
- **Structures** — all, or only bullish / bearish / neutral / volatile ones. **Symbols** — up to four indexes.
- **Signal strategies** — which single-option strategies may trigger entries (**AI Filtered** is a group of AI-assisted ones).
- **Rank by** and **Validation (OOS)** — always on here; you only choose how much to hold out.
- **Budget level** — how many combinations each stage may try (quick → deep). **Advanced budget** edits every number.
- **Search** — *Guided* (the default) goes in rounds towards what earns and leaves what only loses. *Fast* does the same with fewer tests. *Every combination* skips nothing and takes about ten times the tests.
- **Combinations per structure, at most** — shown with *Every combination*, the same at every budget level. A structure with more than this is tuned without its IV-percentile gate, then without the signal-exit switch; if it is still too big it keeps its default settings. The page names the structures this touches before you start, and the results name them after. It is 2,00,000 until you save another number (10 to 10,00,000). Yours is kept on the server for every later run; a run that is going or waiting keeps the one it was started with.
- **Entries** — *Signals + time-based neutrals* (directional structures wait for a signal, neutral ones enter on the clock) or *Strategy signals only*.
- **AI-validate champions** — replay each champion's entries through the AI gate in stage 4.
- **Consistent strategies first** (on by default) — see *Consistency* below.
- **Option prices** — *Real traded prices where stored* (default) or *Model*, as on the Backtest tab. The line under the results names each index's source: real (with how many contracts and their settlement dates) or MODEL with the reason.
- **OI walls** — on an NSE/BSE index with real prices, zone structures race *OI-wall weight* 0 (the walls carry nothing) against 0.5 (half the moves past the biggest put/call open interest stop at it), judged out of sample like every other setting. On 35 days of recorded quotes (Nov–Dec 2026), booking profit at OI walls lost money; this lets years of real OI settle it.
- **Computer power** — *Standard* or *Nitro*: how many tests run at once. The results are the same. See [Computer power](optimizer#computer-power).

### While it runs
The progress card shows the stage, % done, an estimated finish time and the workers, with a switch between Standard and Nitro. **Pause** stops it and keeps its place (a [checkpoint](glossary#checkpoint), saved every few minutes and at the exact point on any stop), so **Resume** continues where it stopped. **Cancel run** ends it for good.

### Recent runs
Every run is saved, so you can re-attach after a page refresh. The legend reads: **crash or resource guard → auto-resume · paused by you → stays paused**:
- a run that **crashed** (server restart, error) restarts itself from its checkpoint, up to 3 times in a row;
- a run the [resource guard](glossary#resource-guard) **parked** (low memory, or market hours on the production server) restarts by itself as soon as the reason clears — the row shows the reason in plain words;
- a run **you** paused stays paused until you press Resume.

**A run keeps its candles.** They are saved on the server at its first start, and every later start reads them back in about a second. Before 29 Dec 2026 each restart downloaded them again: up to 50 minutes for three indexes in market hours. It also means one run is judged on one set of candles from start to end. The running card says how many bars each index has and how many lack their 1-minute bars. **New candles** on a stopped run downloads them again at its next start; the copy is removed when the run ends.

### Champions and the leaderboard
The best results appear as cards (🏆 = first). Each shows **Val net** (the honest number), **Train net**, **Full net** (whole period) and the exact settings. Load a champion into the Backtest tab to inspect it, or save it as a strategy. The **Full leaderboard** lists every stage-3 survivor; the **OOS** column marks with ✓ the ones that held up on validation and with ⚠ the ones that did not.

### A champion with an expiry-day time
Auto also tries a later [expiry-day entry](#expiry-day-times) (10:30 against the every-day time) for intraday NSE/BSE structures at the deeper budget levels. Its option prices are modelled, and least reliable on expiry days, so a champion that picked one shows two steps on its card:
1. **Check on the recorded quotes** replays the champion's own settings on every recorded day (from 15-Sep-2026) at its expiry-day pair and at its every-day pair, and compares them on expiry days. The recorded days inside the Auto run's range show how the pick holds on real prices; only the expiry days **after** that range are judged, so the verdict is *too early* until 4 have passed. The check is a [Research](#research-tab) experiment (marked *from Auto*) and re-runs every Saturday. Nothing is deployed by it.
2. **Trial on PAPER** puts the expiry-day time on the [PAPER twin](#deploy-twins) of each LIVE deployment that runs the same structure on the same index, once the check has run. The LIVE deployment is not changed. With no such LIVE deployment, save the champion as a strategy and deploy it: a new deployment trades on PAPER until the Go-Live gates pass.

A signal-entry champion has no recorded check: the replay moves clock entries only.

### Evidence chips on each champion
Stage 4 also measures how much of a champion's result could be luck, and shows it as chips under its settings (**Evidence in numbers** opens them):
- **Range** — its net over 2,000 resamplings of its own days (5th to 95th percentile). A range that crosses zero is flagged.
- **Deflated Sharpe** — its Sharpe after allowing for how many settings the run tried. Shown at every combination tried and at the distinct strategies of stage 1; the truth sits between. 0.95 or more survives.
- **Walk-forward** — picking the best result of the last 60 days, then trading it for the next 20, over and over. A loss is flagged.
- **Neighbours** — the same settings with the leg stop ±0.1 and the entry ±15 minutes. If a neighbour loses, the champion is an **isolated peak** and moves to the end of the list (the card says what rank it had).
- **Day types** — its net by expiry day, opening gap and event day (including the weekly US oil and gas inventory reports on MCX). One that earns it all on one kind of day is flagged.

### Consistency: rising, falling and sideways markets
Validation alone cannot tell a strategy that wins in **any** market from one that only wins in a **falling** one when the training and validation windows come from the same year. So every result is also split two ways:
- **By market.** Each day is *rising*, *falling* or *sideways*, from the index's move over the previous 20 sessions (known before that day opens). The band is half that index's typical 20-session move. A trade counts in the market it was entered in.
- **By month.** Each trade counts in the month it closed in.

A result is:
- **✓ Consistent** when it is profitable in each market, with at least 5 trades in each, and no single month carries more than half of its profit;
- **◐ Partly tested** when nothing loses but one market had too few trades to judge. The range had too few such days, or the strategy rarely trades in them;
- **✗ Not consistent** when it loses in some market, depends on one month, or is not profitable.

With **Consistent strategies first** on, the search ranks them in that order. Within each group it ranks by the worse of train, validation and *every trade at its worst market's average*, so a structure carried by one market ranks by its weak side. Each card shows the verdict, its reasons and the net per market; the leaderboard has the same in its **Cons.** and ↑ ↓ → columns. **Show** reorders (*Consistent first*) or filters (*Consistent only*), and says how many it hides and why. The line above the cards gives each index's rising / falling / sideways days in the range. A range with few rising days cannot test a strategy in rising markets: run over a longer range that holds both.

A run from before this check has no verdicts. **Check consistency of these N strategies** replays each listed strategy over the run's range (about a minute) and stores the answer with the run.

*Example (17-Oct-2026 run, FINNIFTY + MIDCPNIFTY + SENSEX, Jan–Oct 2026):* every Put Ratio Backspread champion owed its profit to the March 2026 crash. Several made more than 100% of their profit that month, so the other months lost, and several lost in rising markets. The time-based short straddles and strangles were profitable in 7–8 of 8 months and in each market. Remember the multi-leg backtest prices options with a model, which flatters intraday premium selling: replay a consistent result on real recorded quotes before trusting it.`,
        },
        {
            id: 'deploy-views',
            title: 'Deploy · The four views',
            where: 'The bar under the Deploy tab',
            md: `The Deploy tab does four different jobs, so it has four views. The bar remembers the last one you opened, and a link can name one (\`?tab=deploy&view=live\`).

| View | It answers | What is in it |
|---|---|---|
| **Today** | Is everything all right, and how are my strategies doing right now? | The [summary cards](#deploy-summary), the [filters and bulk actions](#deploy-toolbar) and every [deployment card](#deployment-card) with its open position. |
| **Start a strategy** | Which saved strategy do I put to work? | [Saved strategies](#deploy-saved-strategies): look one over, then deploy it on PAPER or LIVE. |
| **LIVE & broker** | Is the real-money side right? | [LIVE capital](#deploy-live-capital), [broker orders](#deploy-broker-orders) and [LIVE vs PAPER twins](#deploy-twins). Nothing here is read until you open the view, because each read asks the broker. |
| **Activity log** | What did the engine do, and why? | The [signal timeline](#deploy-signal-timeline), the [engine journal](#engine-journal) and the last finished structure trades. A card's **📜 journal** opens this view, filtered to that deployment. |

Each tab on the bar shows a count: structures open now, saved strategies, LIVE deployments. The **engine banner** (halted, stale or switched off) shows above the bar on every view: it matters whichever view is open.

On a server whose trading engine is switched off (a development copy), **Today** still lists every deployment, read from the database, and says so above the cards: their prices do not move, and buttons that act on the engine do nothing there. A development server never sends a real broker order either (it says so under the engine line); only production trades.

The **market regime** read and the **leg-stop follow** test used to sit at the top of this tab. They never act on a deployment, so they moved to the [Research tab](#research-tab).`,
        },
        {
            id: 'deploy-today',
            title: 'Deploy · Each card\'s "Today" line',
            where: 'On every deployment card',
            md: `Every card says what its deployment did today, and why. The **headline** is the reason that matters most:
- *entry failed*, with the broker's own words, for example a leg rejected for margin, and what was bought back;
- *no entry today*: a stand-down and its reason;
- *traded today*;
- *not entered yet*: the refusal it keeps hitting, with how many times.

**All today** lists every entry, failure, refusal, exit, leg stop and setting change since the morning, from the engine's journal. A repeat is one line with a count, so a refusal that recurs all morning reads *entry refused ×42 · 09:20–11:05*.

One structure a day means a failed entry also uses the day's slot. The card says so, instead of "already traded today".

**How a LIVE entry order is priced, and retried.** Each leg's order is priced from a quote read just before it is sent: a live tick at most 2 seconds old, otherwise a fresh quote from the broker. A SELL is priced off the bid, a BUY off the ask, with **entry_slippage_cap_pct** (1.5%) beyond it. If the market does not take the order within about 4 seconds, it is cancelled, re-priced at the newest quote and sent again, **entry_retries** times (default 1, at most 2; 0 turns it off). A broker rejection, such as a margin shortfall, is never retried. No order is sent when the bid or ask has moved more than **entry_max_drift_pct** (10%) against the price the structure was decided at: the day's entry then fails, and says why. Paper deployments place no orders, so none of this applies to them.

**Every attempt is kept.** Each order is a row in the engine journal: *ENTRY_ORDER* (the quote, its source and age, the price it was set off, the limit, the order id), *ENTRY_RETRY*, *LEG_FILLED* (the fill, and how far it was from the decided price) and *ENTRY_FAILED*. Open **details** under a row for the whole story. The same record stays on the trade, or on the day's failure when nothing was booked.

**Prices the engine doubts are said.** *QUOTE_STALE*: a decision or an order was priced on a quote more than 5 seconds old (LIVE: also in the alerts chat). *CHAIN_LAG*: the option chain row (saved once a minute) was more than 10% from the live price. The live quote decides; the chain is re-priced from live ticks wherever one is fresh. On 9-Nov-2026 a minute-old chain row made both LIVE NIFTY entries send SELL orders about ₹14 above the bid. Neither filled.

**Re-arm today** appears on a card that was *stood down* (a refusal that used the day's entry without trading, for example the funds check). It lifts today's stand-down, so the deployment enters at its **next check** while its entry window is open. It enters at the prices of that moment, not at its entry time, and every check (funds, liquidity, stops) runs again first. A LIVE one asks you to type its name. It is never offered after a trade, or while a structure is open.

**The funds check** for a LIVE entry asks Fyers' own margin calculator, fresh, what this structure adds to the margin in use and what is available. Without the calculator it reads the balance fresh and subtracts only structures still being entered.

In Results, a round trip that was **unwound** (its entry could not complete) says why. It names the leg that failed, the broker's words, what was bought back and at what prices, and what that cost. The legs table also shows the leg that failed and any leg never sent. **What happened while it was open** lists the journal of that trade.`,
        },
        {
            id: 'deploy-gap-day',
            title: 'Deploy · No entry on a big gap day',
            where: 'every multi-leg entry with the setting on; LIVE deployments have it',
            md: `A deployment with the setting **No entry when the index opens this far from its previous close** (*skip_gap_pct*) does not enter on a day its index **opens that far or more from the previous close**, up or down. It stands down for the day and the journal says *the index opened +1.22% from its previous close … no entry on a 1%+ gap day*; for a LIVE one the bell shows it too.

**Who has it.** Going LIVE sets it to **1%** (the go-live promotion and *Clone as LIVE*), unless the deployment already has its own value — 0 keeps it off. A PAPER twin copies it with every other setting. Other PAPER deployments trade those days unless you set it.

Why: on 25-Nov-2026 NIFTY opened +1.22% after Monday's steepest fall in five months, rallied 230 points and fell 310; the LIVE straddle lost ₹20,196. On the earlier 1%+ gap days it ended small after deep swings during the day. With only four such days so far this is a **safety rule**, not a proven edge.

**Backtests decide the same.** The backtest skips the same days (the first bar's open against the previous session's close) and counts each one under *skipped*, and a replay on recorded quotes reads the same open and close live read. The gap is the exchange's official open against the previous close, read once a day from the index quote. If that read fails or carries no open yet, the entry waits and asks again at the next check. After 3 minutes without an answer, the rule is off and the journal says so.`,
        },
        {
            id: 'deploy-live-capital',
            title: 'Deploy · LIVE capital',
            where: 'Deploy tab → LIVE & broker',
            md: `What your LIVE multi-leg deployments need in **margin**, alone and all together, against the money in the Fyers account. Every figure is the **broker's margin calculator**, which places nothing:
- **Account** — total balance, what is in use, what is available now.
- **All together** — every LIVE structure on at once, priced as one basket. The exchange nets legs that offset each other, so this can be less than the sum of each one alone. If it is more than the account's total, they cannot all trade on the same day.
- **Each deployment** — an *open* one is priced at the legs it holds now (a leg already stopped out needs nothing). A *flat* one is priced at the legs it would enter **right now** at the live index level. **Blocked at entry** is what it needed when it opened.
- **Still to enter today** — the flat ones that have not entered today, in entry order, against what is available. The one the account cannot fund is named. At its entry time the engine refuses it before sending any order and stands it down for the day, with a Telegram message.
- **Safety stops** — margin is not all the broker takes. A LIVE structure keeps a resting stop-loss order at the broker on every short leg (the safety stop, in case the app is down), and Fyers holds cash for each one: its limit price × quantity. The stop sits at **2×** the leg's entry premium on the LIVE deployments (the setting *Disaster stop (× leg premium)*; 3× when unset), always above the leg stop. The 🛡 chip on a LIVE card turns it off or on (see *Fyers safety stop*); a deployment with it off shows nothing held here. **Total** is margin + that hold, which is what the entry check compares with the balance since 11-Nov-2026. That morning two entries fitted on margin alone with ₹63K to spare; 13 seconds later their four stops held ₹2.56L more and the account read −₹1.07L. A *~* figure is an estimate: the stops are not resting yet (they are placed 10 s after the fills), or the structure is still flat.

**Margin priority.** The table lists the LIVE deployments in their **priority** order; ▲ / ▼ change it, and each LIVE card shows its place. Priority decides who gets the margin:
- On the same tick (for example everyone at 09:20) the first in priority enters first. The next is then checked against what is left.
- Across the day, a lower deployment only uses margin that the higher ones **still due today** do not need. Still due means flat, active, not yet entered or stood down today, an entry day, and the window not yet closed. If it would need that margin, it **waits**, and the card says *waiting for margin priority … held for X*. It is not stood down: once X has entered, or X's window has closed, it is checked again on the broker's real numbers. A waiting deployment can therefore enter later than its own entry time.
- Deployments without a number come after the numbered ones, oldest first. The still-to-enter list follows the same priority order.

**The entry check asks Fyers twice (21-Dec-2026).** Before the first order of a LIVE entry the engine asks Fyers' margin calculator what the structure needs and what is free, and it reads Fyers' funds (*Available Balance*: the account's limit less the margin already blocked). The room is the **smaller** of the two. On 21-Dec-2026 the calculator said the MIDCPNIFTY strangle (₹2,52,066) fitted, so the call was sold. Fyers then refused the put: *Margin Shortfall ₹23,235.88, Available ₹9,67,671.08*. ₹9,67,671.08 + ₹23,235.88 = ₹9,90,906.96, which is the three LIVE structures' margins as each was quoted at its entry (₹4,66,304 + ₹2,72,538 + ₹2,52,066). The funds figure shows exactly that, so the check now refuses such an entry before any order is sent. A funds read that fails is treated as unknown, not as zero: the calculator then decides alone, as before.

**Margin kept spare %** (the setting *margin_buffer_pct*, in the builder under *Deployment risk*; empty = 0%) keeps that share of the margin free on top. What the check saw (the calculator's figures, the funds, the spare, the room and the verdict) is in the journal (*FUNDS*), on the card under the margin, on the booked trade, and in the message when Fyers still refuses a leg.

Expiry days need more margin: the exchange charges extra on short options expiring that day. *Unavailable* means the calculator did not answer; no estimate is shown in its place. The panel asks the broker when the tab opens and on **Refresh**, never in the background, and at the lowest priority so it never delays a trading request. PAPER books use no account margin and are not counted.`,
        },
        {
            id: 'deploy-safety-stop',
            title: 'Deploy · Fyers safety stop',
            where: 'LIVE deployment card → 🛡 Fyers stop',
            md: `A **safety stop** is a stop-loss order that rests at Fyers on each sold leg of a LIVE structure. It is there for the moments the app itself is down: a server failure, a crash, a lost feed. While the app runs, its own **leg stop** sits below it and buys the leg back first, and the app then cancels this order. It never applies to PAPER books, which place no orders.

**What it costs.** Fyers holds each stop's **limit price × quantity** in cash while it rests, on top of the margin. That cash cannot fund another strategy. The LIVE capital panel shows it under *Safety stops*.

**The 🛡 chip** on a LIVE card shows whether it is on and where it triggers, for example *🛡 Fyers stop 2×* (2× the leg's entry price). Click it to:
- **Turn it off.** Fyers then holds nothing for it, and the entry check stops counting it. It needs the deployment's name typed, because the legs are no longer protected at Fyers if the app is down. If that happens, close them yourself in the Fyers app.
- **Turn it on**, or **change the multiple**. It must sit above the leg stop, or Fyers would fire before the app does. Empty means the default: 3×, or the leg stop + 1 when that is wider.

Before you save, the dialog shows the cash the stops hold now (or would hold, if they are off) and what the change does and when.

**When it acts.** Flat: from the next entry. With a structure open: at its next check. Switched off, its resting stops are cancelled; switched on, they are placed. A new multiple applies to stops placed from then on; the ones already resting keep their price. Each change is in the deployment's **History** and journal. The strategy editor (✏️ Edit) has the same switch, and the same name check for LIVE.

**The record.** From 19-Oct to 3-Dec-2026 the app placed 100 of these on LIVE legs. Fyers filled none: the app's leg stop always bought back first, at 1.83× the entry price at worst. They held ₹1.2 lakh a day on average. On 4-Dec-2026 they were turned off on all three LIVE deployments.`,
        },
        {
            id: 'deploy-stop-price',
            title: 'Deploy · Which price a stop reads',
            where: 'Every open structure: leg stops, the structure stop, the rupee stop, the target',
            md: `Every stop and the target judge a held leg on its **last traded price, raised to the bid when the bid stands above it**:
- **At or above the bid:** the last trade. On a busy strike nothing changes.
- **Under the bid:** the bid. The last trade is old and the book has moved past it.
- **Never lowered:** a trade above the ask counts as it is. Lowering it to the ask made 7 of NIFTY's LIVE stops fire 2 to 12 seconds later.

**A stop only the bid shows waits a minute.** When the bid is past a leg's stop but no trade is, the stop fires only if the bid is still past it a minute later. A trade at or past the stop fires it at once. The structure stop and the rupee stop follow the same rule: they close every leg, so when only a bid carries the structure past them they wait the same minute, and when the last trades carry it there they fire at once. The target does not wait. On 11-Dec-2026 a MIDCPNIFTY call's book stood past its stop for 49 seconds with no trade, then fell; the leg closed 9% under the stop. Waiting the minute let that pass. A new trading day starts a new minute.

**Your setting.** The wait is each deployment's own setting, *Bid-only stop waits (s)* (*book_stop_hold_s*) in the builder, next to the safety stop. Empty means the default, 60 s; 0 fires on the bid at once; the most is 600 s. The card's *manages to* line shows the value and whether it is the default or yours. A change reaches an open structure at its next check. Live, the exact replay and every recorded-quote what-if read the same setting.

**Why (17-Dec-2026).** MIDCPNIFTY 14375 CE (LIVE) was sold at ₹201.80, with its leg stop at 1.3× = ₹262.34. Its last trade stayed at ₹256.90 from 11:55 to 12:10 while its book rose past the stop: at 12:06 the bid was ₹266.05 and the ask ₹268.80. The app read ₹256.90 and waited. The stop fired at 12:10 on a new trade at ₹282.10 and bought back at ₹282.60, a loss of ₹9,696 on that leg. Read from the book, with its minute, it fires at about 12:07, near ₹270, three minutes before the trade at ₹282.10.

**What it changes.** Every trade since 2-Nov-2026 (1,578, LIVE and PAPER) was run again on the recorded ticks under both rules (19-Dec-2026). The new rule saved ₹11,783 in all. It changed 39 trades: 37 for the better and 2 worse, by at most ₹45. Of the 62 structure and rupee stops, 3 changed, all for the better (₹394 in all). NIFTY, BANKNIFTY and SENSEX stop exactly as before. The savings come from the thinner FINNIFTY and MIDCPNIFTY strikes. A stop can only come earlier than before, never later. Shorter waits (10 to 45 seconds) also fired on the 11-Dec book and lost. Longer ones (90 seconds to 5 minutes) saved less.

**What a stopped leg keeps:** the price that fired it, and the bid, ask and last trade it saw then.

**What does not change:**
- the buy-back is still a market order;
- entries keep their own price rule;
- after the closing bell a leg is marked on its last trade, because the book is gone then.

The backtests and the replays use the same rule.`,
        },
        {
            id: 'deploy-lots',
            title: 'Deploy · Lots',
            where: 'Deployment card → 📦 lots',
            md: `How many lots a deployment trades. Each leg's quantity is *lot size × lots × the leg's ratio*. Margin, premium, P&L and charges all scale with it. **📦 lots** on a card opens the sizing dialog; the **Deploy lots** box in Saved strategies sets the size of a new deployment.

Before you save, the dialog shows:
- **Units per leg.** NIFTY's lot is 65, so 3 lots is 195 units in each leg's order.
- **The most lots.** The exchange rejects an order above its **freeze quantity**, and the app does not split orders. A structure can therefore carry at most *freeze ÷ (lot × largest leg ratio)* lots: 27 for NIFTY (1,755 ÷ 65) and 50 for SENSEX (1,000 ÷ 20). A template with a 2× leg gets half that. The freeze quantity is a market fact, synced from the broker instrument files (see Market rules). Deploying or saving more lots than that is refused, and so is a live entry. A backtest takes no trade at that size and counts it under *skipped*.
- **Margin** for the new size, from the broker's calculator for the legs it would enter now, against what the account has available (LIVE).
- **₹ limits** (the rupee stop, the daily loss cap, max vega at entry) apply to the **whole structure**. With the box ticked they scale with the lots, so 3 lots behave as 3 copies of the 1-lot strategy. Unticked, the same rupees act at a smaller loss per lot.

When it acts: from the **next entry**. An open structure keeps the size it entered with.

**LIVE.** A bigger LIVE size needs the deployment's name typed, because more real money is at stake; a smaller one does not. A deployment that sizes by risk (*size mode "risk"*) takes its lots from *risk_per_trade* at each entry, so this number is not used.

**The go-live canary comes first.** A LIVE deployment whose canary is still running trades the canary's size (1 lot), whatever is set here. That lasts until its first live trades (10 by default) are done **and** you lift the size cap on the Go-Live page; then it trades the size set here. To go to full size sooner, tick **Skip the rest of the go-live canary** in this dialog (or press **Skip the canary** on the Go-Live page). It needs the deployment's name typed, works even when the lots are not changing, and applies from the next entry. After that the canary no longer asks you at its loss cap. The card says so: **📦 2 lots · trading 1 (canary 8/10)**, in amber. The entry in the journal and on Telegram names the size too (*1 of 2 lots of 65 (go-live canary)*).

**When the account cannot margin every lot (LIVE).** Before the first order, the broker's calculator is asked what the structure needs and what is free. If all the lots don't fit, the entry goes in with **the most lots that do**, instead of being refused. Each smaller size is asked of the calculator before any order is sent. For example, a straddle set to 2 lots that needs ₹4.1 lakh, with ₹2.5 lakh free, enters 1 lot.
- The deployment stays at 2 lots. The next entry tries 2 again.
- The journal shows a **SIZING** line, and an urgent alert says what it wanted, needed and had. The card shows *open: 1 lot (margin)*, and the trade shows *1 of 2*.
- The ₹ limits act in proportion to the lots held, as below.
- If not even 1 lot fits, or the calculator stops answering, the entry is refused and the deployment stands down for the day. **Re-arm today** lifts that.
- PAPER has no funds check, so it always trades its full size.

**₹ limits follow the size actually held.** The ₹ limits are written for the lots set here. A structure that holds fewer lots gets them in proportion, so each lot keeps the same stop: a ₹20,000 rupee stop set for 2 lots acts at ₹10,000 on the 1 lot the canary allows. This covers the rupee stop, the daily loss cap and max vega at entry. The same applies to a structure that was open when you resized with the ₹ box ticked: it keeps its size and the stop it had. The stop and target replays in Results use the same rule for each past trade's own size.

**Where the size shows.** The **Lots** column of Structure round-trips (*1 of 2* = the canary, or the account's margin, held it below the size set; sortable), each leg's **Qty** when a row is opened, the lots per day in Day by day, **Lots traded** and **Net per lot** under More figures, a **Size (lots)** breakdown with Lots and Per lot ₹ columns in every breakdown, the size on each Strategies row and in Open now, and a **Lots** row in Compare. Every ₹ figure is for the whole structure, so a 2-lot trade earns or loses twice a 1-lot one. **Per lot ₹** puts trades of different sizes side by side, and [Compare](multi-leg#compare-tab) does it for every figure: it shows ₹ per lot unless you ask for them as traded.`,
        },
        {
            id: 'deploy-broker-orders',
            title: 'Deploy · Broker orders today',
            where: 'Deploy tab → LIVE & broker',
            md: `Today's **Fyers order book** — filled, pending, cancelled and rejected — with the **strategy that placed each order** and what it was for: entry, leg stop, exit, unwind, or safety stop at the broker.

Every order the app places carries a **tag** at Fyers (letters and digits, at most 20). For example \`mlen86a4761422550PES\` is a **m**ulti-**l**eg **en**try by the deployment whose id ends \`86a47614\`, selling the 22550 PE. Single-leg orders carry \`sl…\` tags from 27-Oct-2026. The panel turns each tag back into the deployment's name. An order from before tags were written is matched by the order id the app recorded. The app's own orders that belong to no deployment are named for what placed them: **go-live drill** (the daily broker drill's order that cannot fill) and **kill switch**. An order the app did not place (by hand, another tool) is listed as **not from this app**, in amber, and never hidden.

The chips filter by strategy and count its pending and rejected orders. A **pending** order is usually a resting stop: the safety stop a LIVE multi-leg structure keeps at the broker in case the app is down.`,
        },
        {
            id: 'deploy-twins',
            title: 'Deploy · LIVE vs PAPER twins',
            where: 'Deploy tab → LIVE & broker',
            md: `A **paper twin** is a PAPER copy of a LIVE deployment: the same structure, settings, entry trigger and lots, with simulated fills and no broker orders. Make one with **Paper twin** on a LIVE card. It starts at its next entry time.

The panel lists each pair day by day, from the day both existed: each book's net, and **LIVE − PAPER**. Because the rules are the same, a difference comes from what real trading adds:
- fill prices and slippage;
- a broker rejection, for example margin;
- the funds check refusing an entry;
- an entry that had to be unwound;
- a stop filled at the broker.

The LIVE events that explain a day's difference are listed on that day, and so are the settings in which the two books' trades differed — an [expiry-day time](#expiry-day-times) set on one book only reads *expiry_entry_time off vs 10:30*. Pairs made by hand before twins existed, like nifty-atm-straddle (LIVE / PAPER), are paired by name, structure and index. If their lots differ, the panel says the rupees are not like for like.

**Clone as LIVE** (on a PAPER card) goes the other way: it makes a LIVE copy of a PAPER deployment and keeps the PAPER one running as its twin. For example, *fifth (PAPER)* makes *fifth (LIVE)*: the same structure, settings and entry trigger, placing real orders from its next entry. The PAPER one is not changed, and a structure it holds stays open.
- The copy goes through the same **go-live checks** as promoting: broker, evidence and risk. It also starts with the **canary**: its first live trades at a capped size. See [Promoting](go-live#promote).
- **Lots for the LIVE copy** can differ from the paper one's. Its ₹ limits are scaled to that size, so each lot keeps the same stop.
- One LIVE copy per PAPER deployment. To promote the PAPER deployment itself instead, so that it switches to LIVE, use the Go-Live page.

**Trial a change on the PAPER twin first.** While the builder edits a LIVE deployment (its **Edit**, or *Backtest & update* from Results), **Trial on its PAPER twin** puts the same settings change on its twin instead. With no twin yet, one is made from the LIVE settings first. The server's dry run shows what goes on the twin and every other setting in which the twin differs from LIVE (those stay as they are — the comparison then tests them too); a second click applies it through the same edit rules as any edit. The LIVE deployment is never changed; switching it stays your decision. Size, name and signal settings are not trialled.`,
        },
        {
            id: 'deploy-regime',
            title: 'Research · Market regime & structure fit',
            where: 'Research tab → Market regime',
            md: `A pure-maths estimate (no AI) of **what kind of afternoon is likely** — quiet, normal or wild — and which deployed structures suit it. It runs in **Shadow**: every entry records the read and verdict, but nothing is resized or blocked until the scorecards below show it would help.

- **Read per index** — built from the morning's range, yesterday's range and recent volatility compared with that index's own last year, giving the probability of a quiet, normal or wild rest of session. **NO READ** means no calibration exists yet for that index — press **Rebuild profiles**.
- **Rebuild profiles** — replays every deployment and saved strategy over the last year to learn how each one did on quiet, normal and wild days. It takes a few minutes. Until it has run, every row says *no profile yet*.
- **Structure fit for today** — per structure: what it needs, its average ₹ per lot on quiet · normal · wild days in the replay, and **today's verdict**:

| Verdict | Meaning |
|---|---|
| **FULL** | Expected to be worth trading at full size under today's read. |
| **HALF** | Today reads wild-leaning and this structure does worse than usual on wild days — half size cut the worst losses in testing. |
| **STAND ASIDE** | Expected value under today's read is zero or negative (or it lost in every regime last year). |
| **NO READ / UNMEASURED** | Not enough information to judge. |

- **Is the read right?** — scores the daily 11:00 read against how the afternoon actually went. It needs about 20 scored days before it means anything. The **Brier** score measures forecast accuracy (lower is better; about 0.67 is no better than guessing).
- **Would acting on it have helped?** — real trades grouped by the verdict they had, and what halving HALF trades or skipping STAND ASIDE trades would have changed.

> **Note:** The replay uses model option prices (one volatility per day): trust the *ordering* of quiet/normal/wild more than the exact ₹ amounts. The direction lean is display only — it failed to predict in testing.`,
        },
        {
            id: 'deploy-leg-stop-follow',
            title: 'Research · Leg-stop follow (PAPER test)',
            where: 'Research tab → Leg-stop follow (the whole book) · Results tab → Leg-stop follow (each strategy) · the 👣 chip on a Deploy card',
            md: `When a short leg is losing, the sellers on that side are losing. This card tests whether **buying that same option** then makes money. It runs on **PAPER only: no order is ever placed**, and it does not count toward any cap, margin, daily loss or halt.

**When a follow opens.** On any deployment, PAPER or LIVE, a short leg that:
- reaches **1.2×**, **1.3×** or **1.4×** what it was sold for. These are only checked below that deployment's own leg stop: the one you set, or its structure's default when you set none.
- has its **leg stop** fire.

Each one opens a 1-lot paper **buy** of that option at the ask. There is one follow per option, per trigger, per day. Other deployments reaching the same option are listed on it as **+N more**.

**What it records.** Each follow is **booked** at the exit set for its trigger: **your setting**, one per trigger (1.2×, 1.3×, 1.4× and the leg stop). The default is a **+15% target**, sold at 15:10 if that is never reached. On the recorded leg stops, this quick target won 69% of the time at +₹232 a lot. The 60-minute exit made more per trade (+₹404), but won only 48%.

**Your setting: the booked exit per trigger** (When to sell → *Your setting*). For each trigger, pick a **target** (+5 to +50% or none), a **stop** (−10 to −25% or none) and a **time limit** (5 to 60 min, or to 15:10). The card shows whether each trigger is at the default or yours. Before you save, it shows what the choice made on past data (with both halves) and on the new paper buys. The study's **best ways to sell** (ranked by the weaker half) each have **Use this**, which fills in the choice; **Save** applies it. Nothing changes by itself. The **honesty check** under them names the exit the study would have picked from the 1st half of its period alone, and what that exit then made on the 2nd half, which it never saw. A save applies to **new** buys at once; a buy already open keeps the exit it was bought with. **Back to default** returns a trigger to +15%. A choice outside the grid is refused in the rule's own words. The last changes are listed with their times. The setting belongs to the server that runs the engine (production): on a server without the engine, a change sets only that server's study and tables, and the card says so. **Capital** (default ₹1,00,000, the single-leg backtester's) is a setting too: drawdown % and Sharpe are measured on it, and it changes no rupee result.

Every other exit is recorded on the same trade: 15, 30 and 60 minutes, held to 15:10, +30% target / −20% stop, and +50% / −25%. The option's price is saved every 15 s up to 15:10. **Any target, stop or time limit can be re-run** on those saved prices, and the card shows the best ones so far.

Follows saved before 23-Dec-2026 kept too few prices to re-run (about 8 a day instead of one every 15 s). Their booked exits stand, but the re-run leaves them out, and **When to sell** says how many.

**Tags, not filters.** A follow on an **expiry day**, or one **after 13:30**, is marked. Both were weak in the study, so they are measured rather than skipped. A trigger the rule does not take is counted under **Not followed**, with its reason.

**The study** runs the same rule over every short leg of every recorded multileg trade, priced on the option-chain archive. It only uses a leg's price while the leg was still held, so nothing from later in the day leaks in. It compares each trigger with a **control**: the at-the-money option of the same side, bought at the same time of day on every day with no trigger. Exits are ranked by the **worse half** of the period, so an exit must hold up in both halves.

**Reading the card.** It has five views, one question each:
- **Is it working?** One row per trigger, in plain words (*Sold option up 20% (1.2×)* … *Its stop-loss fired*): the new paper buys next to the past-data study, both at the booked exit; whether the study made money in **both halves**; and what **buying with no trigger** made. Below it, the best way to sell each one on past data. With fewer than 10 finished days it says the new buys are too few to judge alone.
- **Paper buys.** One day at a time (newest first), filterable by trigger, with that day's count and booked result. Columns: *Why it bought*, *Option bought*, *Losing strategy*, *Paid*, *Result*, *If sold after 60 min*, *If held to 15:10*.
- **When to sell.** Your setting (above), then every recorded exit on the new buys, per trigger, and the best re-run so far.
- **Full results.** The test reported like a single-leg backtest. **How much the paper buys made**: per trigger at the exit each buy was booked at, and every buy together. **Where the money was steady**: the ways of selling with at least 10 buys that made money overall **and** in both halves, the most consistent first, on past data and on the new buys. Below, per trigger, **every way of selling over the same buys**: *as booked* (what the test made, new buys only), *your setting*, the best ways, and every recorded exit. Each row has trades, win rate, total P&L, average a trade, average win and loss, profit factor, max drawdown (₹ and %), Sharpe, consistency, best and worst trade and day, charges, both halves, the no-trigger buy (past data) and the verdict. Hover a row for all its numbers. A buy an exit cannot price (an older follow's prices) is counted as *not priced*, never left out silently. A re-priced exit keeps only its net, so its charges show as *in the net*. A way of selling that lost more than the capital shows its Sharpe as *n/a* (hover it for the lowest balance): a Sharpe on that line means nothing until Capital is raised. On a narrow screen the rows become cards.
- **Past-data study.** The study grid with each cell's 1st half, 2nd half and no-trigger buy, the best exits per trigger, time of day, expiry days and after 13:30, and **Run study**.

**What the words mean** (folded at the bottom of the card) explains 1.2×, stop-loss, booked, win %, halves and the no-trigger buy.

**Each strategy's own results** (Results tab → **Leg-stop follow**; the Deployment filter picks one). A strategy gets **its own buys**. When it reached the same option within 15 s of the strategy that opened the follow, it shares that buy. When it reached it later (a PAPER twin can be hours behind), its buy is priced at its own moment, from the first saved price after it. A later strategy is never credited with an earlier buy.
- **Every strategy**: one row each. It shows the new paper buys of the last 7, 30 or 90 days (how many joined another strategy's buy, are still open, or were not followed), the booked result (hover it for trades, win rate, profit factor, drawdown and consistency), the best way to sell so far, the best trigger and way to sell on past data, the verdict, and **Steady on past data**: where its money was steady (enough buys, money in both halves, the most consistent). **Sort by** puts the best first: *Booked result* (the new buys' booked money), *Past data* (as the study ranks: strategies with at least 10 buys first, then the weaker half of their best way to sell) or *Steadiest*. A strategy with nothing to rank goes last. **Open ›** narrows Results to that strategy.
- **One strategy**: *How this strategy's losing legs could make money*. For each trigger, it gives the best way to sell on past data in one sentence, with both halves and the no-trigger buy. It also says **how long that holds the option** (up to 15 / 30 / 60 min, or to 15:10) and the **best time of day to buy** (the 75-minute bucket that did best, with at least 3 buys). Below that: **Full results, like a single-leg backtest** for this strategy's own buys (the same tables as the card's Full results), every way of selling on its new buys and on past data, then its buys one by one, each saying **whose buy** it is.
- **Verdict**: *Worth testing more* means at least 10 buys on past data, a profit in both halves of the period, and more than buying with no trigger. *Mixed* means it made money but missed one of those. *Loses* means it lost money. *Too few to judge* means under 10 buys. The verdict never trades and never changes a strategy.
- The past data per strategy comes from the study. A study run before 23-Dec-2026 has none: the view says so, and **Run study** fills it in.
- **On the Deploy card**: the 👣 chip shows the card's paper buys and booked money for the last 30 days. Hover it for the profit factor, drawdown and consistency, the best way to sell, where its past-data money was steady and the verdict; click it to open that strategy's results. A strategy with no follow shows no chip.

**Make it a strategy.** Next to each trigger, *Make it a strategy* creates a [leg-stop buy](dashboard#leg-stop-buys) from it: a strategy of the single-leg engine with its own on/off switch, lots, results, chart and LIVE switch. This test keeps running as it is. The two never mix: these paper buys are not trades of that strategy.

The leg-stop follow views are for admins only, like the rest of the test.

> **Note:** fewer than half of the trades win at the time exits. The money comes from trend days. Judge it on the new trades as they collect, and go LIVE only by your own decision.`,
        },
        {
            id: 'deploy-saved-strategies',
            title: 'Deploy · Saved strategies',
            where: 'Deploy tab → Start a strategy',
            md: `Every structure you saved from Backtest, Builder or an optimizer champion. It is the whole of **Start a strategy**, open when you get there; folded, its header shows how many there are and how many are deployed.

- **Filter** by name, structure, index or signal; **Sort** by date, backtest result, live result and more.
- A **deployed** chip shows the live track record of strategies already running: deployments, booked trades and net.
- **Deploy lots** — the size new deployments will start with.
- Per strategy: **Load** (into the setup panel), **Deploy** as PAPER or LIVE, **Delete**, and **details** (settings and the backtest that justified saving it).

### The result columns
- **Full window** — the whole backtest the strategy was saved with: net, profit factor, win %, return on margin and trades.
- **Val / Train** — the same window cut into its first 70% (*Train*) and last 30% (*Val*). Two kinds of saves fill them:
  - an **Auto-optimize** champion (marked *Auto #rank*): the optimizer chose the settings on Train only, so Val is a true out-of-sample test. The verdict reads **✓ Holds** or **⚠ Overfit**.
  - a **backtest split** of hand-set settings: nothing was tuned on either part, so Val only shows whether the edge was still there most recently. The verdict reads **✓ Held up**, **⚠ Faded**, or **↗ Better lately** when the first part lost and only the last part made money. It is never used as Go Live evidence.
- A plain backtest save without a split shows the full window only.

Deploying opens a **pre-deploy review** that checks the settings for mistakes. LIVE deployments then continue to the [Go Live](go-live) checks.`,
        },
        {
            id: 'deploy-summary',
            title: 'Deploy · Summary cards and engine banner',
            where: 'Deploy tab → Today (the banner: above the bar, on every view)',
            md: `| Card | Meaning |
|---|---|
| **Combined P&L (all books)** | Realised today + open MTM, PAPER and LIVE together. |
| **Structures closed today** | Booked round-trips today, and how many deployments have used today's one entry slot. |
| **Daily Loss Used** | The worse book's loss as a share of its daily cap. |
| **Engine Status** | RUNNING, HALTED or STOPPED, with what is open. "⚠ loop Ns ago" means the engine's 10-second loop has not run recently. |

A red **halt** banner explains why the engine stopped taking entries (reason, who, when) and whether it clears itself next trading day or needs **Resume engine**. An amber banner means the engine loop is stale — open structures may not be managed. A grey **engines switched off** banner means this server is configured not to run the trading engines (for example \`DISABLE_TRADING_ENGINES=true\` on a development copy). It is not a fault, and there is no Resume button for it: only changing that setting and restarting the server starts them. A red **engine not running** banner means the engine failed to start; that also needs a restart, because Resume only lifts a halt.`,
        },
        {
            id: 'deploy-signal-timeline',
            title: 'Deploy · Signal Status Timeline',
            where: 'Deploy tab → Activity log (folded until opened)',
            md: `One row per deployment: its current state, the reason, and a ribbon of its recent checks (newest on the right; hover for time and reason). Click a name to open its engine journal. When folded, the header shows a count per state.

| State | Colour | Meaning |
|---|---|---|
| **ENTRY** | Green | A structure was entered. |
| **READY** | Blue | Conditions met, about to enter. |
| **WAIT** | Amber | Waiting — outside the entry window, wrong weekday, … |
| **NEUTRAL** | Faint | A signal deployment saw no signal on the last candle. |
| **DONE** | Grey | Already entered today (one structure per deployment per day). |

Changes of state are also saved permanently in the journal, so "why didn't it trade on Tuesday?" can be answered later.`,
        },
        {
            id: 'deploy-toolbar',
            title: 'Deploy · Filters, bulk actions and book exposure',
            where: 'Deploy tab → Today, above the cards',
            md: `The filter row above the cards (each choice is remembered on this browser):
- **Book** — all books, LIVE only, PAPER only, **Open only** (deployments holding a structure).
- **Structure** — one structure (Short Straddle, Long Straddle, Iron Condor…), each with how many cards it has.
- **Market** — index options (NSE/BSE), commodities (MCX) or crypto (Delta), or one underlying (NIFTY50, CRUDEOIL, GOLDM…). CRUDEOIL does not include its mini, CRUDEOILM.
- **Consistency**, on the deployment's **own booked trades**: the score from 0 to 100 that Results → Strategies shows (the share of profitable months, or weeks under 120 days, × how straight the equity line is). **Steady** is 60 or more; 50 is the bar the live check uses. Under **10 trades** a deployment is not scored and counts as *too few trades to tell*.
- **Consistency**, as the **Auto tier**: the backtest's steadiness verdict its saved strategy was deployed with. **A**: profitable in rising, falling and flat markets and out-of-sample. **B**: one steadiness check. **C**: a tier-A strategy's settings copied to the mini contract. Strategies saved by hand have no tier.
- **Sort** — by state, MTM, total P&L, consistency, win % or name. LIVE cards always come first; cards without the number (no trades yet) go last.
- **Clear N filters · M hidden** — appears when a filter is set, and says how many cards it hides. The panel title shows *shown/total*.
- **Stop all** stops every deployment from entering (open structures are still managed). **Close all** closes every open structure now. Both ask for confirmation; if any LIVE structure is open, Close all also makes you type **CLOSE ALL**.
- **Book exposure** — the whole book's greeks against the engine's limits: Δ (₹ per index point), V (₹ per volatility point — **short vega** is what the vega cap limits) and Θ (₹ per day).
- **live · updated hh:mm:ss** — the cards are **pushed** by the server. Each open structure's MTM updates every second from live prices, and an entry, exit or leg stop shows the moment it happens. The page also re-reads everything once a minute, so nothing missed stays missed. Without the **live** label the push is not connected, and the cards refresh every 5 seconds as before.

### How often the engine checks
The engine runs its full check every **10 seconds** (every 4 seconds while a structure is entering or exiting). Between checks, **every second**, it prices each open structure from live prices and asks: would a stop, the profit target, the ₹ stop or a deadline fire on these prices? If so, it runs the full check **at once** instead of waiting up to 10 seconds. A stop therefore acts within about a second, closer to its trigger price. The full check decides exactly as before; the one-second look only decides **when** to check. Each leg's stop is checked on that leg's own price, so a quiet leg cannot hide its partner's stop. On 17-Dec a strangle's put had not traded for 19 seconds when its call crossed its stop, and the stop waited for the next 10-second check. The profit target and the structure stops still need every leg's price. A woken check first handles the structure that woke it (LIVE before PAPER), then the other LIVE structures, then the rest. After waking for a structure, the engine waits 4 seconds before waking for it again, so a failed buy-back is retried at the normal fast pace. Backtests on the quote tape do the same, so they decide when live would.`,
        },
        {
            id: 'deployment-card',
            title: 'Deploy · A deployment card',
            md: `One card per deployment. **REAL MONEY** on a red border means LIVE.

### Header
Name, mode (PAPER / LIVE), status (ACTIVE / STOPPED) and position state (IDLE, ENTERING, OPEN, EXITING). Buttons:
- **📈 chart** — the live risk graph (next section). **📊 activity** — its equity curve. **journal** — its own engine events. **🧾 results** — opens the [Results tab](#results-tab) showing only this deployment. **details** — full order detail.

Under the name: structure, underlying, lots, entry, then:
- **consistency 69 · win 71% · 56 trades · checks 7/8**: its consistency score, win rate and trade count, and how many of the live checks it passes (hover for the failing ones). These are the Results → Strategies numbers and are refreshed every 2 minutes. Under 10 trades it reads *too few trades to tell (N)* or *no trades yet*.
- **🔗 2 leg-stop buys · 1 LIVE**: the strategies of the single-leg engine that buy what this one is losing on. One opens its own page, several open the [list](dashboard#leg-stop-buys). A deployment with none shows no chip.
- **Auto tier A/B/C**: the steadiness tier its saved strategy was deployed with (see the filters above).

### Tiles
- **MTM net** — what you would keep if you closed now, after charges. When the market is closed it is marked with its age ("⚠ … 9.6h old") because it is a snapshot that may pre-date the closing prices; opening details re-prices it from the broker.
- Under it, **gross** (before charges) and **chg** (estimated round-trip charges).
- **Today** and **Total (N)** — booked net today, and over all N trades.
- **MTM today** — a small line of the open structure's value through the day.
- **Greeks line** — Δ ₹/pt, V ₹/IV-pt (of legs still open), Θ ₹/day and the volatility percentile at entry.

For time-entry deployments the card says when the next entry arms; a **stood down** note explains why no structure was entered today.

### Editing a deployment
**✏️ Edit** loads the deployment's own settings into the builder. Change what you need (and backtest it if you like), then press **Save to deployment**. While you edit, the banner lists **Changes from the deployment** (the server's check, kept up to date). **Backtest the deployment's own settings…** backtests what it runs now over the same days, so the banner can set the two side by side. Before anything is saved you see every change, its old and new value, and when it takes effect:
- **Exit settings** — stops (leg stop, structure stop, rupee stop), profit target, square-off, hold days, days-to-expiry exit — act on an **open structure at its next check** (within about 10 seconds; at once if one would fire).
- **Everything else** — entry time and days, strikes, size, filters — acts from the **next entry**.

Not editable here: the structure, the symbol, the entry trigger (time or signal) and the trading mode — those make it a different strategy (save and deploy it) or belong to the go-live gate. A **LIVE** deployment can be sized **down** but not up (demote it, edit, promote it again). A structure with unlimited loss must keep **both** a leg stop and a structure stop, and the broker's safety stop must stay **above** the leg stop: an edit that puts *Disaster stop (× leg premium)* at or below *Leg stop (× entry premium)* is refused. Every edit is written to the deployment's journal; the saved strategy it came from is not changed.`,
        },
        {
            id: 'risk-graph',
            title: 'Deploy · The live risk graph (📈 chart)',
            md: `How the open structure's profit depends on where the index goes.

- **Solid line — expiry**: P&L if held to expiry at each index level.
- **Dashed line — now (T+0)**: P&L if closed right now at each level. **Dotted line — next open**: the same at the next trading open, after one more day of time decay.
- **Shaded band — ±1σ move**: the range the index typically stays inside until expiry.
- **Vertical lines** — **now** (current spot), **entry** (spot when opened) and strikes. **Horizontal dashed lines** — the take-profit (green) and stop-loss (red) levels in ₹.
- **Dot** — your P&L right now.
- **Hover** anywhere: the tooltip shows that index level, how far it is from entry and from now in points and %, and the P&L at expiry, at the next open and now.
- The header shows **BE** (break-evens), **IV**, **DTE** and **POP** (probability of finishing in profit).
- The footer gives MTM gross and net, max profit and max loss — **UNBOUNDED** in red means the loss has no limit (an uncovered short option).

### If nothing moves
Below the chart: how much the structure would gain or lose by the next open from time decay alone, how much a 1-point volatility change would be worth then, and how far the index typically moves overnight — because one volatility point often outweighs a whole day of decay.`,
        },
        {
            id: 'order-details',
            title: 'Deploy · Order details',
            where: '"details" button on a card',
            md: `The professional view of one deployment:

- **Deployment** — created, mode, entry rule, when it entered and the spot at entry.
- **Legs table** — strike, entry price, current or exit price, filled quantity, status and broker order ID for each leg.
- **Margin**, **TP level** and **SL level** in ₹, and **MTM now**.
- **Projected close** — when the structure will close by time if the price does nothing, and which rule decides it (hold limit, days-to-expiry exit, square-off…).
- **Broker reconciliation** (LIVE) — our recorded prices against the broker's average fill price; **Drift** is the difference.
- Buttons: **Resume** (re-activate), **Close now** (exit the structure immediately) and **Delete** (only when flat).`,
        },
        {
            id: 'engine-journal',
            title: 'Deploy · Engine journal',
            where: 'Deploy tab → Activity log',
            md: `Every event the multi-leg engine raised: signals, skips (with the reason), stand-downs, entries, exits, recoveries and errors — paged back to the first day. Filter by deployment, event type or text; **Show only it** narrows to one deployment.

When the same event repeats (for example "no signal" every 10 seconds), it is counted rather than written again, and booked as one **REPEATS** row every 15 minutes while it continues.

Below it, **Structure trades** lists every completed round-trip of the deployments on this tab; the [Results tab](#results-tab) analyses them in depth.`,
        },
        {
            id: 'results-tab',
            title: 'Results tab',
            md: `What the deployments have booked. Everything here counts **closed** round-trips; open structures appear separately under *Open now*.

### Five views
The filters below scope every view (**Leg-stop follow** uses only the Deployment filter, with its own window). The bar remembers the last one, and a link can name one (\`?tab=results&view=trades\`).

| View | What is in it |
|---|---|
| **Overview** | *Open now*, the **Summary**, the strategies scorecard, **P&L over time** and the **Breakdowns**: what the book earned. |
| **Trades** | Every round trip (with its legs, story and stop replay when opened), and **How each day went**, minute by minute. The tab shows how many round trips the filter holds. |
| **What-if replays** | **How trades travelled** (worst and best point while open), then, with ONE deployment picked: [which stops](#results-stop-grid), [which target](#results-target-grid), [both together](#results-combo-grid) and [entry and exit times](#results-timing-grid). |
| **Checks** | [Loss anatomy](#results-loss-anatomy), [P&L explained](#results-pnl-explain), [exit fill quality](#results-fill-quality) and the [broker reconciliation](#results-reconcile). |
| **Leg-stop follow** | The [paper test](#deploy-leg-stop-follow) of buying an option a strategy sold once it is losing, **strategy by strategy**: each one's own paper buys, the best way to sell them on past data, how long to hold, the best time of day and the verdict. It shows even for a strategy with no booked round trip. Admins only. |

### Filters
**Book** (all / LIVE / PAPER), **Deployment** (a deployment opened from a card's 🧾 results link is preselected and highlighted; **✕ all** clears it), **Structure**, **Symbol**, and the **window** (last 30 / 90 days / all, by exit date) — or **Dates**: a From → To range of whole IST days by exit, and for **one day** set From and To to the same date (**Today**, and ◀ ▶ step a trading day). The window scopes the whole page: the figures, the breakdowns, the round-trips table and the day curves. It is kept in the address (\`?from=…&to=…\`), so a day can be bookmarked.

**Day types** (the row of toggles under the filters) keeps only the round trips entered on the kinds of day you pick, across the whole page — the figures, breakdowns, scorecard, the analyses below and the table:
- **Expiry** — the expiry day of the contract it traded, or the day before (from the shared contract rule, so a holiday-moved expiry counts); known before the open.
- **Opening gap** — the index's open against its previous close, in bands from *gap down 1%+* to *gap up 1%+*; known at the open.
- **India VIX at entry** — the VIX the trade saw when it entered (its previous close when no intraday value was recorded).
- **Event day** — RBI policy, the Union Budget, and the US CPI and Fed decisions of the evening or night before.
- **Day shape** — trend day up or down, range day, or neither, labelled **after the close**: it explains results, it cannot pick trades in advance.

Within a group the choices are *or*; across groups *and*. A round trip whose day could not be labelled (its data was missing) is **left out and counted** beside the filter — never guessed. The choice is kept in the address, so a filtered view can be bookmarked.

**One day's results:** click a bar in *Daily net P&L* or a day in the *Calendar* tab — the page switches to that day. Then **Breakdowns → Deployment** ranks the strategies by that day's net, and sorting the round-trips by **Net ₹** puts the best and worst trades first. **One strategy's trades:** pick it in **Deployment** (or click its name in the Deployment breakdown).

### Scorecard
It reads the newest 5,000 trades of the period, and says so when there are more. One row per deployment with a **verdict** that compares its live per-trade result with its own saved backtest:

| Verdict | Meaning |
|---|---|
| **No trades yet / Too few trades** | Not enough booked trades to judge. |
| **On track** | The backtest's per-trade result sits inside live's likely range — they agree. |
| **Ahead of backtest** | Live is making more per trade than the backtest. |
| **Below backtest** | Live is lower, but not by enough to call it drift. |
| **Drifting** | Live per-trade is more than half below the backtest — a prompt to look. |
| **Profitable · no backtest / Bleeding** | Enough trades, but no saved backtest to compare: making or losing money. |

**Fading** marks a profitable deployment whose most recent trades lost. **Open now** lists structures currently open with their net MTM. **Compare** overlays the equity curves of the deployments you tick, under this page's filters. Its ₹ are **per lot** by default, so a strategy trading 2 lots shows half of what its own row says; the panel names the booked figure, and [the same two choices](multi-leg#compare-tab) as the Compare tab are at its top.

### Which strategies are ready for real money?
Each row has a **Live check** — click it (or the ▸ before the name) for the full list:
- **Go-live evidence** — the *same* checks the [Go-Live page](go-live) makes before a promotion: an out-of-sample backtest (an Auto-optimize save linked to this deployment), at least 20 paper trades over 5 days, positive after charges, and whether the edge is more than noise (t ≥ 2). **Ready** means every *required* one passes; **Not yet · 6/8** counts every check that passes. The broker checks (login, IP whitelist, funds, a drill) stay on the Go-Live page.
- **Quality** — four checks the gates do not make: **consistency ≥ 50**, **charges ≤ 50% of gross**, the **last 10 trades** still positive, and **net at least 2× the worst drawdown**.

The details also show the worst and best trade, average win / loss, **t**, days traded, the **margin per lot** and the **return ÷ margin** per trade, and the **consistency** chart: profit week by week (month by month over a longer range).

**Consistency** (0–100) is the single-leg backtest's score: how many periods made money × how straight the equity line is. A strategy that made all its money in one good week scores low even with a fine total.

**Return ÷ margin** is net per trade ÷ the margin it blocks, per lot — it is what makes a ₹400 trade on a ₹25k condor better than a ₹900 trade on a ₹2L straddle. It uses the broker's SPAN margin when the trades have it (since 19-Oct-2026); older trades carry the engine's estimate, marked *.

**Margin** is what one trade blocks at the size the deployment trades now: the margin per lot × its lots, from the broker's own calculator when the trades recorded it. Hover it for the per-lot figure and how many trades it comes from. **Filters → Max margin ₹ a trade** finds the strategies a smaller account can run.

**Why MCX needs so much.** One MCX lot is a large contract: GOLD is 1 kg (about ₹1.2 crore of gold), SILVER 30 kg, CRUDEOIL 100 barrels. Fyers also margins every sold option on its own: each blocks about the margin of one futures lot plus its premium, a straddle's call and put get no offset, and bought wings barely reduce it. So a 1-lot GOLD short straddle blocks about ₹27 lakh. One lot is the smallest order, so the way to trade smaller is the mini contract: GOLDM (100 g) runs the same straddle for about ₹2.7 lakh, a tenth, and SILVERM (5 kg) for about ₹2.3 lakh. Profit and margin both scale with the contract, so the return per rupee of margin stays about the same. The flat ₹20 brokerage per order is a larger share of a mini's smaller profit.

**Filters** (the button above the table): minimum trades, consistency, win %, profit factor, per trade, return ÷ margin and t; a maximum drawdown and charges ÷ gross; Live check; profitable only, hide fading, active only. Presets: **Live candidates** (20+ trades, consistency ≥ 50, profit factor ≥ 1.5, charges ≤ 50%, profitable, not fading), **Ready for go-live** and **Needs attention** (drifting or bleeding). The verdict chips filter too — click one or more. The card always says how many rows the filters hide. **Sort** offers every figure; **Columns** picks which show (a narrow panel folds the low-priority ones into the details). Filters and columns are remembered in this browser.

With a date window set, the Live check is judged on that window's trades; the Go-Live page always judges the whole paper record.

### Summary tiles
Net P&L, per trade (total ÷ trades — the true average), win rate, profit factor, max drawdown, **per trade ÷ margin** and **avg margin**, gross (pre-cost) and charges paid, average hold, best / worst trade and day, average win / loss, trading days.

> **Note:** Since 19-Oct-2026 the margin is the broker's **SPAN** figure. Trades before that carry the engine's **estimate**, which ran about twice the broker's for naked strangles and straddles, so per-trade ÷ margin over an older window is only a rough guide.

### P&L over time
Daily net P&L bars (by exit day) and the equity curve with the drawdown shaded beneath it.

### Breakdowns
The same trades grouped by **Symbol, Structure, Exit reason, Deployment, Weekday, Month, IV regime at entry, Days to expiry at entry, Hold length, Entry hour, Entry slippage**, plus a **Calendar** of daily results. Columns: trades, win %, net, per trade, avg margin, per trade ÷ margin, costs ÷ gross. Click a column to sort.

### How trades travelled
Each trade's worst and best point while open ([MAE / MFE](glossary#mae-mfe)), and what a tighter stop or a profit target would have done to the totals. **Hover a dot** to see which trade it is, when it closed, and its worst point, best point and result.

**Stop-loss from these trades** prices a rupee stop on the trades in view:
- **Suggested stop** — the level that would have added most on the **older 70%** of trades, then checked on the **newest 30%** it never saw. It is only suggested when it helped on both; otherwise the panel says why not.
- **Lowest loss on all trades** — the level whose total result is best on every trade in view (or *no stop*, when every level would have cut it), with how many trades it stops and its worst trade against the worst without a stop. It is hindsight, so it is shown apart from the suggestion. **every level** lists round levels with their result, change and worst trade (★ lowest loss, ✓ the suggestion).
- **Stop at −₹** — type any level: how many trades it would have closed, how many of those had gone on to finish in profit, and the net change (all trades, older, newest). The dashed line on the chart marks it.
- **Set this stop on deployments…** — sets it as each chosen deployment's **Max loss ₹**: the whole structure closes once its mark, **net of the estimated charges to close it**, reaches minus that amount (exit reason **MAX_LOSS**). It applies from the next check, including to a structure that is open now (one already past the level closes at once — the window says which). The live engine and every backtest apply the same rule. **Turn off** removes it.

The figures are upper bounds: every trade that touched the level is booked at exactly that loss, while a real stop fills a little worse and marks are about a minute apart. Filter Results to one deployment to price a stop for that deployment alone.

### Round-trips table
Every booked structure: entry → exit, deployment, structure, index, mode, exit reason, credit per unit, IV percentile at entry, **margin** (~ = estimated), gross, charges, net and net ÷ margin. Click a row (or **Expand page**) to see its legs, its MTM path and details — including **India VIX**: its value at entry and at exit, the move, and its low and high while the structure was held, also drawn on the path chart (switch it with the chart's *India VIX* box). Short premium loses when VIX rises even if the index stands still. Search and page through long lists.

**Replay without stops or target** (under an opened trade's path) replays that one trade on the recorded prices (the quote tape from 2 Nov, the archive before), keeping its strikes, fills and size, and follows it past its real exit. Once calculated it is saved: opening the row again shows it at once, and **Recalculate** replaces it:
- **its stops**: the settings it ran with, a check on the replay;
- **no stop-loss (leg stops kept)**: the structure stop and the rupee stop off;
- **no stops at all**: the leg stops off too (the target and the time exits stay);
- **no profit target (stops kept)**: the target off, every stop and time exit kept. This answers "what if the target had not fired?": when the target did fire, it is drawn as a line that carries on past the target, and one sentence says where the trade went after it (its best, its worst, how it would have finished) and whether the target **saved** or **cost** money on that trade. A target that never fired changes nothing, and the sentence says how close the trade came.

Compare the replays with each other, not with the booked number: the replay marks short legs at the ask once a minute. One trade is an anecdote; *Which target, on these trades* asks the same question over the deployment's recent trades.

### Four analyses of the filtered trades
Each folds closed and asks the server only when opened; each respects the filters and the day types above.
- [Loss anatomy](#results-loss-anatomy) — every leg stop: whipsaw or trend, and what the stop saved or cost.
- [P&L explained](#results-pnl-explain) — each round trip split into time decay, the index move, the IV change and charges.
- [Exit fill quality](#results-fill-quality) — each exit's decision price against its fill, and LIVE against its PAPER twin.
- [Broker reconciliation](#results-reconcile) — LIVE orders against the Fyers tradebook and the contract notes; the monthly statement and the F&O P&L for tax.

Results load **on demand**, so the tab opens fast however long the history: the table fetches only the 50 rows on screen (already filtered, searched and sorted by the server), a row's legs and path are fetched when you open it, and **Day by day** fetches the recorded paths when you scroll to it. A row **struck through** is [quarantined](glossary#quarantined): booked on a price that was not real, shown but excluded from every total.`,
        },
        {
            id: 'results-loss-anatomy',
            title: 'Results · Loss anatomy (every leg stop)',
            where: 'Results tab → Checks',
            md: `When an option the strategy sold reaches its [leg stop](#deploy-stop-price), the strategy buys it back. This panel asks what the price did **next**: was the stop right?

- **Whipsaw** — the price was back under the stop within **30 minutes**, even if only for one second.
- **Trend** — it was not back within 30 minutes.
- **Stop did** — (the option's price when the whole strategy closed − what it was bought back at) × quantity. **+** means the stop **saved** that much: the option got dearer after the stop. **−** means it **cost** that much: the option got cheaper, and holding it would have been better.
- **Back under after** — how long the price stayed past the stop before it first traded back under it. *Never back* means not once that day.

**The name does not tell you the money.** Many whipsaws dip back for a second and then run on, so a whipsaw stop can still save money. Read *Stop did*, and the headline, which says *saved* or *cost* for each kind.

**The same number is a trade.** *Stop did* is also what **buying** that option at the stop, and selling it when the strategy closed, would have made before the spread and charges. **Make it a strategy** under the headline creates a [leg-stop buy](dashboard#leg-stop-buys) that does this in the single-leg engine, with its own results, chart and LIVE switch. You choose when it sells, so its result will not be the same number. If one exists already, the line links to it.

Totals by mode (LIVE / PAPER) and by deployment, then every stop. **Measure N now** measures the stops not yet measured (a background job, a day at a time); each result is saved with its trade. A stop with too few prices after it is **not judged** and counted, never guessed. Prices are one a second from 2-Nov-2026. Before that they are about one a minute, so a dip of a few seconds can be missed.

The Research tab re-checks a stop multiple week by week on stops it was not chosen on.`,
        },
        {
            id: 'results-pnl-explain',
            title: 'Results · P&L explained',
            where: 'Results tab → Checks',
            md: `Each multi-leg round trip's P&L split by cause, from each leg's own entry and exit prices and the index at entry and exit:
- **Time decay** — what the legs earned or lost from the clock running down (the trading clock: only market hours count).
- **Index move** — what the move of the index did to the legs.
- **IV change** — what the change in implied volatility did.
- **Charges** — brokerage, taxes and fees, a cost.

The three causes add up to each leg's price change exactly (they are taken in that order, so nothing is double counted); a small **residual** is rounding and legs closed earlier. **Slippage** is shown as *of which*: it is already inside the fills — at entry, the fill against the price the engine decided on; at exit, the booked gross against the gross when the exit was decided — so it is never added twice.

Not explained, and counted: Delta (crypto) contracts, and trades without the index price at entry or exit.

**One round trip.** Open a row in the round-trips table and then **P&L explained**: that trade's own split, leg by leg — each leg's implied volatility at entry and exit, whether it closed by its own leg stop or with the structure, and its time, index and IV parts — with its slippage at entry, at its leg stops and at the final exit (*not measured* where a trade did not record it). It is asked only when opened, so *Expand rows* never sends one request per row.`,
        },
        {
            id: 'results-fill-quality',
            title: 'Results · Exit fill quality',
            where: 'Results tab → Checks',
            md: `How well exits filled:
- each **leg stop** against the quote that triggered it;
- each **final exit** against the price when the exit was decided;
- **seconds to fill** from the decision to the fill.

A positive figure per unit means a short leg was bought back **above** its decision price (worse); negative means better. Totals by mode and by kind of exit (leg stop, structure stop, target, time), **whole exits** (the structure's gross at the decision against what was booked), and the worst fills.

**LIVE vs its PAPER twin** — where a LIVE deployment has a PAPER twin on the same settings, their day-by-day gap: what real orders cost against simulated fills on the same days.`,
        },
        {
            id: 'results-reconcile',
            title: 'Results · Broker reconciliation, statement and tax P&L',
            where: 'Results tab → Checks',
            md: `Every LIVE multi-leg order matched to the broker's own record.

**The tradebook.** Fyers serves only the current session's tradebook, so the server **keeps a copy each trading day after 15:45** (and catches up before 09:00 the next morning if it missed one). **Snapshot now** takes one at once. A snapshot is never replaced by one with fewer fills, and an empty tradebook beside filled orders is treated as a failed read. Days before the first snapshot cannot be checked: their orders show as **unchecked**, not as differences.

**Each order** (an entry and its top-up are summed) is matched by order id: **quantity** and **price** against the broker's average fill (a difference over ₹0.05 or 0.1% is flagged), or *not in the tradebook*. **Unclaimed fills** are broker fills no booked trade claims — a manual trade, or one the app lost.

**Charges.** Type in each day's contract note (its total, or its parts); the day's booked charges are compared with it. A day with differences raises a notification.

**Monthly statement** (CSV) — each day's LIVE round trips, gross, charges and net.

**F&O P&L for tax** (CSV, by financial year) — one row per leg: the contract, buy and sell value, gross, charges and net, and the **turnover** (the absolute profit or loss of each trade, per the ICAI Guidance Note on Tax Audit, Aug-2022). LIVE multi-leg round trips only, each in the year it closed; charges are the platform's estimate spread over the legs, and the contract notes are the record. For your records and your accountant — not tax advice.`,
        },
        {
            id: 'results-structure',
            title: 'Results · Structure of one deployment',
            md: `Pick ONE deployment in the Deployment filter and the Results tab shows its structure, the way the backtest shows one:

- **Open now** — the structure as it stands: each leg's entry premium and its price now, the entry credit, the mark now.
- **Not open** — how it would enter **right now**: the legs resolved at the live index level by the engine's own leg rules (a zone-finder deployment picks its strikes from the live chain at entry, so its strikes can differ — the panel says so).

Every leg shows its **leg stop** (the premium at which a short leg is bought back) and the index level at which that stop would fire today. Below the legs: credit, max profit, max loss (or *UNBOUNDED*), breakevens, and each of its **stops** — the structure stop, the rupee stop (it fires on the mark **net** of the round-trip costs, so the line before costs sits that much higher) and the target — with the index levels at which each would fire today. A target is usually reached by time decay, not by a move, and the panel says so.

The chart has the payoff **at expiry** and **today** (each leg at its own implied volatility), the spot now, and a line for every stop and the target. The levels are the engine's own (the shared exit rules), so the picture cannot show a stop the engine would not take. It is fetched when you pick the deployment and when you press **Refresh** — never polled.`,
        },
        {
            id: 'results-stop-grid',
            title: 'Results · Which stops, on these trades',
            where: 'Results tab → What-if replays (one deployment picked)',
            md: `With ONE deployment picked, this replays its most recent closed trades (up to 30) on the **recorded prices**, through the same exit rules the engine uses. Each trade keeps its own strikes, fills and size. Only the stops change.

**Which prices.** From 2 Nov 2026 the replay runs on the **quote tape**, which recorded every tick. For each minute it takes the moments a stop or a target could have been crossed: each short leg's running highs and the position's highs and lows, within 1%. Like the engine, it decides the stops and the target on the **last traded price, raised to the bid when the bid is above it** (see [Which price a stop reads](#deploy-stop-price)), and it buys a leg back at the ask. Trades before 2 Nov run on the option-chain archive, about one quote a minute, which can miss a stop crossed between two minutes. The line above the grid says how many trades ran on each.

**Saved replays.** A replay is saved once calculated. Opening the section shows the saved one at once, with when it was calculated and how long it took; nothing is recalculated on its own. It says when newer trades exist, when the deployment's settings were edited since, or when it came from an older method. **Recalculate** runs it again on the current settings and the latest trades and replaces the saved one; the old one stays on screen until the new one is ready. The same holds for each round trip's own replay and for the target and the combination sections.

**The grid.** Rows are the **leg stop** (a short leg is bought back when its premium reaches that multiple of its entry; *off* = no leg stop). Columns are the **rupee stop** (the whole structure closes when its net mark reaches −that; *off* = none). Each cell is the **total net P&L** over those trades with that pair of settings, and *worst* is its worst single trade. The **★** cell made the most; the **ringed** cell is what the deployment runs now. The structure stop (× credit) stays on in every cell.

**The lines above it.**
- *Lowest loss (best net)*: the ★ cell.
- *Smallest worst trade*: the setting whose worst trade lost least, the safest one, often with less net.
- *Current*: the ringed cell.
- *No stops at all*: leg, structure and rupee stops all off, while the target and the time exits still apply.

**The table under it** lists the trades the current stops closed early. *With stops* and *No stops* are the two replays. *Stops did* is the difference: *saved* means the stop cut a loss that grew afterwards, *cost* means the trade would have ended better held. *After the first stop* says whether the held trade went back above ₹0. Touching profit is not keeping it, so the count of trades that "finished better" is the one that matters.

**How to read it.**
- Compare the cells with each other first. From 2 Nov the replay of the current settings stays close to *Booked* (on nifty-wide-tail's 30 trades: +₹26,070 replayed, +₹25,714 booked); it buys a leg back the second its stop is crossed, where the engine takes a few seconds. Before 2 Nov, minute quotes can miss a stop.
- Look at the **neighbourhood**, not only the ★. A setting whose neighbours are also good is robust; a lone ★ surrounded by much worse cells is probably luck.
- A cell that is ₹1,000 better over 20 trades is about ₹50 a trade: inside the noise of a small sample. A cheaper **worst trade** for the same net is a more solid reason to change.
- *No stops* winning on a few weeks of trades does not make stops useless: stops are insurance against the day that is not in the sample (a gap, a trend day). Judge it on the worst-trade column too.
- Every number is hindsight on these trades. Nothing here changes the deployment: use **Edit** to change its stops.`,
        },
        {
            id: 'results-target-grid',
            title: 'Results · Which target, on these trades',
            where: 'Results tab → What-if replays (one deployment picked)',
            md: `The twin of *Which stops*: the same trades, replayed with other **profit targets** × rupee stops. Every other setting (the leg stop, the structure stop, the time exits) stays as the deployment runs it now.

A credit structure's target is a **% of the credit** it took in (a debit structure's is a % of its max profit, or a multiple of the debit). The target is checked on the mark **before** costs, as in the engine; the ₹ in the cells are **net** of estimated costs. Under each cell, *target ×N* counts the trades that exited at the target with that setting, and *never fired* means the target changed nothing.

**Under the grid** each trade shows its **best point before costs**, in the target's unit. Any target at or below that point would have fired on it, so the spread of those numbers tells you which targets are reachable at all. *Target did* compares the trade with and without the current target: *added* means it banked a profit the trade later gave back, *cost* means holding on made more.

**How to read it.**
- A target that **never fires** is not protecting anything. That is common for intraday structures on a monthly contract: the credit is large and a day's decay is a few % of it.
- A **low target** takes small wins early and gives up the rest of the decay into the close. If the strategy earns its money at square-off, low targets show up as worse rows.
- A target that wins on **one or two trades** is noise. The panel says so when the best target fired that rarely.
- Nothing here changes the deployment: use **Edit** to change its target.

Both per-trade tables say what **both** exits did on each trade, under the current settings. The stop table has **Target did**, and the target table has **Stops did**. Under each net is how the trade ended, for example *leg stop 10:45 → square-off 15:10*. A line above each table adds them up over all the trades.

**Booked (real) is not a replay.** It is what happened, with the engine's own fills. Every other column replays the current settings (named above the columns) on the recorded prices: from 2 Nov the quote tape, every tick, deciding on the last traded price, raised to the bid when the bid is above it, as the engine does; before that the archive's minute quotes. On nifty-wide-tail's 17-Nov trade the minute quotes missed the PE's spike past its stop at 09:37 and showed +₹595; on the tape the replay takes that stop at 09:37:04 and shows −₹1,798 against −₹1,964 booked. To see each trade under the **best** stops and target, use *Stops and target together*.`,
        },
        {
            id: 'results-combo-grid',
            title: 'Results · Stops and target together',
            where: 'Results tab → What-if replays (one deployment picked)',
            md: `The two grids above each change **one** thing: the stops, or the target. But the two depend on each other. A target closes a trade before a stop can hit it, and a stop decides which trades are still open to reach the target. So the best stops plus the best target are not always the best pair. This section replays the same trades with every **leg stop × rupee stop × target** at once. The current value of each is always in the grid.

**What it shows:**
- **The settings side by side.** The current settings (ringed) next to:
  - the **★ best net**;
  - the **best without a worse worst trade** than now (more money without a bigger worst day);
  - the **smallest worst trade**;
  - **neither** (every stop and the target off).

  Each row has its net, the difference from the current settings, its worst trade, its winners, and how many trades its stops and target acted on.
- **Held-out check.** The combination that did best on the first 70% of the trades alone, measured on the last 30%, which it never saw, against the current settings on those same trades. This is the fairer guide. The ★ best is chosen in hindsight on every trade, so it always looks good. If the held-out check says the early best did not hold up, the ★ best is probably fitted to these trades.
- **What the stops and the target did.** For the current settings and for the best, in total:
  - how many trades the stops acted on, and what they saved or cost;
  - how many times the target fired, and what it added or cost;
  - the result against holding every trade with neither.
- **Every combination, best net first.** The current one is marked with its rank. Tick *show all* for the full list.
- **Each trade, current vs best.** For each settings, how the trade ended and what its stops and its target did. **Best − current** is the difference.

**How the per-trade figures are worked out.**
- **Stops did** is the trade with those settings minus the same trade with every stop off; the target stays on.
- **Target did** is the trade minus the same trade with the target off; the stops stay on.

The two overlap, so they do not add up to the difference from *neither*.

Every trade keeps its own strikes, fills and size, and the structure stop and time exits stay as set. The replay uses the quote tape from 2 Nov (every tick, deciding on the last traded price) and the archive's minute quotes before that. Several hundred combinations take a few minutes the first time; the result is saved and shown again until you press **Recalculate**. Nothing here changes the deployment: try a setting on paper before trading it live.

**Settings the live engine would refuse.** A structure with unlimited loss (a short straddle or strangle) must keep both a leg stop and a structure stop. Combinations that turn its leg stop off are still listed, greyed and marked *live refuses*, but they are never picked as best and have no button.

### Backtest & update…
Every combination other than the current one has a **Backtest & update…** button (*backtest* in the ranked list). It opens the builder's Backtest tab with that deployment loaded for editing (see *Editing a deployment*) and the combination's leg stop, rupee stop and target applied. A target of another kind that the deployment has on is turned off, as in the replay. It then runs two backtests over the days the replay covered, on the same recorded quotes:
1. the deployment's **own** settings;
2. the **combination**.

The edit banner shows:
- the combination and what the replay said about it;
- the two backtests side by side: net, trades, win rate, average loss, max drawdown and profit factor, each with its change (green better, red worse);
- **Changes from the deployment**: the server's check of exactly what *Save to deployment* would change, kept up to date as you edit. A setting it would refuse is shown in red.

Nothing is saved until you press **Save to deployment** and confirm. The confirmation lists every change and the two backtests' nets. A LIVE deployment also asks you to type its name. If you change a setting after the backtest ran, the banner says the comparison is out of date. Run the backtest again before saving.

**A stopped deployment** opens the same way: it is backtested with all its settings and can be updated. The banner and the confirmation say it is stopped; the changes act once you start it again. On a server where the trading engines are off (dev), the deployment is read from the database and a saved change is written there; the engine reads it when it starts. A deleted deployment has no settings left to open, and the page says so; its trades stay in Results.`,
        },
        {
            id: 'results-timing-grid',
            title: 'Results · Entry and exit times',
            where: 'Results tab → What-if replays (one deployment picked)',
            md: `When should it open, and when should it square off? This section replays the days the deployment traded (its last 30 trades) at every **entry time × square-off time**:
- entry times from the open, **09:15**, to 14:30 (every 15 minutes or closer until 11:00, then every 30);
- square-off times from 10:00 to 15:20;
- its own pair always included.

An exit less than 30 minutes after its entry is not tried.

**It searches the market's hours, not the hours you traded.** A deployment that enters at 11:00 is still tried at 09:15, 09:20 and every other time. The prices are there: they are recorded for the whole market from before the open until after the close, not per strategy and not from its entry. The other what-if sections (stops, target, both together) do keep each trade's real entry, because they ask a different question: which stops, not when.

**Change the entry times.** The line *Entry times tried* shows the list and whether it is the default or yours. *change* edits it (09:15 to 14:50, at most 30 times), for every deployment, from the next calculation. *back to the default* removes yours. A saved replay that did not try a time in the list says so; **Recalculate** includes it.

**The first seconds after 09:15.** Quotes are wider then, and the last traded price can lag the bid and ask. The entry sells at the bid, so its own price is real, but a stop judged in those seconds is less certain than one later in the day. Try a 09:15 result on PAPER first.

**Another entry time is another trade.** At 11:00 the money has moved, so the strikes and premiums differ from those at 09:20. For each day and entry time, the replay opens the structure **its own rule** would open then:
- the template's strike offsets, or the zone finder with its retry window moved with the entry;
- short legs sold at the bid;
- the contract and lot size of that day.

That structure is then managed with the deployment's **current** stops and target, exactly as the live engine manages it, and squared off at each exit time. Each day keeps the size (lots) of its real trade.

**Which prices.**
- **From 2 Nov 2026.** The entry is read on the chain as the quote tape had it **5 seconds after the entry time**. That is when live enters: a median 5 s after its time, because of its 10-second loop. The rest of the day runs on the tape's every tick, and stops and the target decide on the last traded price.
- **Before 2 Nov.** The replay uses the archive's minute quotes. The entry is at the first recorded chain at or after the time, so it can be a minute or two late.

**What it shows:**
- **The pairs side by side.** Its own times (ringed) next to:
  - the **★ best net**;
  - the **best without a worse worst day**;
  - the **smallest worst day**.

  Each row has its net, the difference from its own times, its worst day, its winners, how many days its stops acted on, and how many times its target was hit.
- **Held-out check.** The pair that did best on the first 70% of the days alone, measured on the last 30%, which it never saw. This is the fairer guide; the ★ best is chosen in hindsight.
- **Every entry × square-off time.** A table with the entry time down the side and the square-off across the top. Each cell is that pair's net, shaded green for a gain and red for a loss, deeper the larger it is. Hover a cell for its worst day and winners.
- **No entry at some times.** If the rule could not open a structure at some time on some day, the count and the reason are listed. Examples: a strike that never traded, or the zone finder declining. That day counts as ₹0 in that row.
- **Every pair, best net first.** Tick *show all* for the full list.
- **Each day, own vs best.** For each side: when it entered, which strikes, and how it ended (a leg stop, the target, the square-off). **Best − own** is the difference.

**Why its own times differ from the stops-and-target sections.** Here its own pair is replayed like every other pair: entered by its rule on the recorded chain, not from its real fills. That way the pairs compare fairly. The stops-and-target sections keep each trade's real entry. On tape days the two agree closely. Before the tape, an entry here can be a minute or two late, so they differ more.

**Not for every deployment.**
- A **positional** structure is not closed by a time of day. Its exits are its days held, its expiry and its stops, so there is no square-off to choose.
- A **signal** deployment enters when its signal fires, not at a time.

For both, the section says so instead of showing a grid.

**Times the live engine would refuse.** A deployment with a minimum runway (*min_minutes_to_square_off*) refuses an entry that leaves less than that before its square-off. Those pairs are struck through in the table, marked *live refuses*, and never picked.

**Backtest & update…** works as for the combinations above. It opens the builder with that entry time and square-off. It backtests them next to the deployment's own settings over the same days. Nothing is saved until you confirm.

**Judge on: all days, expiry days, days before expiry, not expiry days.** The same replay summed over one kind of day, each view with its own ★ best, its own held-out check and its own per-day list. The expiry days are those of the contract the deployment trades, from the shared contract rule, so a holiday-moved expiry counts. On the **Expiry days** view, *Backtest & update expiry days…* sets only the deployment's [expiry-day times](#expiry-day-times) — every other day keeps its times. The **days before expiry** have no setting of their own: that view shows, it does not set. On **Not expiry days**, the button sets the every-day times (which also apply on expiry days unless expiry-day times are set).

When the deployment already has expiry-day times, a line says so and gives the replay **as it runs**: each day under the pair it really uses.

**Days: the last it traded, or every recorded day.** *Every recorded day* replays every recorded trading day from a date (default 15-Sep-2026) — not only the days it traded — at its own lots, with its opening-gap rule applied as live applies it. More days make the expiry-day views worth reading: a weekly index has only about one expiry day a week.

About 150 pairs take a few minutes the first time. The result is saved and shown again until you press **Recalculate**. The filters that let its real entries through (VIX, funds, the daily-loss halt) are not asked again at other times. Every figure is in hindsight on these days: try a new time on paper first.`,
        },
        {
            id: 'expiry-day-times',
            title: 'Expiry-day times',
            where: 'Builder → Parameters; a deployment\'s Edit',
            md: `A deployment can enter and square off at other times on the day its contract expires: **Expiry-day entry** and **Expiry-day square-off**. Empty means off — every day uses *entry_time* and *square_off*, exactly as before.

**Which day is an expiry day.** The day the NEAR contract the deployment trades expires, from the shared contract rule: the broker's expiry list when live, the dated exchange record in backtests and replays. A holiday-moved expiry counts (NIFTY expired on Monday 9-Nov and Monday 23-Nov-2026). A deployment on the monthly contract has fewer expiry days than its index. Not applied on Delta, whose contracts expire every day.

**One rule everywhere.** The live engine, backtests, the Optimizer and Auto (which can search the expiry-day entry time), the archive replay and the timing grid all ask the same rule, so a backtest decides exactly what live decides. The expiring contract's own 15:00 close still applies whatever the square-off.

**Why it exists.** On 1-Dec-2026 the NIFTY straddle had lost ₹14,843 over its 6 expiry-day trades while its 24 other trades made ₹28,873, and on the recorded quotes a 10:30 entry beat 09:20 on expiry days in all four NIFTY/SENSEX straddle and wide-strangle cells (21 expiry days). It was close day by day, so the [Research tab](#research-tab) re-checks it every week on expiry days it never saw.

**Try it on PAPER first.** On a LIVE deployment, *Backtest & update expiry days* from the timing grid opens it in the builder, where **Trial on its PAPER twin** puts the expiry-day times on its [PAPER twin](#deploy-twins) and leaves LIVE as it is. An [Auto](#auto-tab) champion that picked an expiry-day time is first checked on the recorded quotes, then trialled the same way.`,
        },
        {
            id: 'near-expiry-entry',
            title: 'Enter only near expiry',
            where: 'Builder → Parameters; a deployment\'s Edit',
            md: `**Enter only near expiry (trading days)** lets a deployment trade only on the last days of the contract it trades:
- **0**: only on the expiry day.
- **1**: the expiry day and the trading day before.
- **Empty** (the default): every day, exactly as before.

**How days are counted.** In trading days on the exchange's calendar: weekends and exchange holidays do not count. A Friday is 1 day before a Monday expiry. Thursday 24-Dec-2026 is 2 days before Tuesday 29-Dec, because Friday 25-Dec is closed. The contract is the one the deployment trades (its nearest leg), from the shared contract rule. Unlike *min_dte_entry*, it applies to intraday structures too.

**On the other days** the engine stands down at its entry time, and the card says why ("2 trading days to the 2026-12-29 expiry — max_dte_entry 1 …"). The [Calendar tab](#calendar-tab) marks those days off in the same words. Backtests, the archive replay and Auto runs of the deployment's settings skip the same days and count them under one line.

**Combine it with the [expiry-day times](#expiry-day-times).** With *entry_time* 11:00, *Expiry-day entry* empty and 1 here, it enters at 11:00 on the day before expiry and on the expiry day.

**Why it exists.** On real stored option prices from Jan-2024 to Nov-2026, the BANKNIFTY, FINNIFTY and MIDCPNIFTY straddles earned on the expiry day and the day before at every entry time, and lost on the days further out at every entry time. Rules were picked on the days up to 30-Jun-2025 and judged on the days after. An 11:00 entry on those days was best on the earlier days and stayed best on the later ones: +₹98.4k on 88 later trades, 1 lot each. NIFTY's own result was weaker, so try it on PAPER first.

**Refused by the server:** anything but a whole number from 0 to 30. Also refused: a positional structure whose value sits below its *min_dte_entry*, because it could rarely or never enter.`,
        },
        {
            id: 'day-plan',
            title: 'Settings by day to expiry',
            where: 'Builder → Parameters; a deployment\'s Edit',
            md: `**Settings by day to expiry** gives a day before expiry its own settings, or no trade at all. It is **off** by default: every day uses the settings above it.

**A row is a day**, counted in trading days to the expiry of the contract the deployment trades: **0** is the expiry day, **1** the trading day before. Press a day under *Add*, or type a range: \`2-4\`, \`5+\`. Two rows cannot cover the same day.

**What a row can set:**

| Setting | On that day |
|---|---|
| Trade | *no trade* stands the deployment down for the day; the card says why |
| Entry, square-off | its own times |
| No entry on a gap of | its own opening-gap limit; 0 trades every gap |
| Leg stop, structure stop | its own multiple, above 1 and at most 10. A row cannot switch a stop off |
| Target | its own target; 0 = no target |

**An empty box keeps the every-day value**, which is shown greyed in it. A day without a row keeps every one of them. The page marks a value outside its range, and the server refuses it on a save, an edit, a deploy and a backtest.

**An open structure** is managed to the values of the day it is on. Its card says so: *manages to (its settings for the expiry day)*. A waiting deployment's card lists the whole plan.

**A structure held over days** may only change its entry (whether it trades, its time, its gap rule). Its stops would otherwise move on the way. **Delta** lists an expiry every day, so the plan is not used there.

**One rule everywhere.** Live, backtests, the archive replay, the exact replay, [Auto](#auto-tab) and the [Calendar tab](#calendar-tab) ask the same rule. It works with [Enter only near expiry](#near-expiry-entry): a day either one rules out is not traded. The [expiry-day times](#expiry-day-times) and a row for day 0 may not both set the same time.

**What the study found.** Under the rows, *What the study found* lists each kind of day for this index and structure: what it made on the days it was chosen on, and on the later ones. **Switch those days off here** adds *no trade* for the days that lost and still trade here. It only fills the rows: backtest it, then save. A row of yours that covers part of those days is left as it is and named. The study is [on the Research tab](#research-tab).

**Change little.** On the 25-Dec-2026 study, leaving out the days that lost carried over to later days. A full plan, with its own best stops and target for every day, looked best on the days it was chosen on and lost more afterwards.`,
        },
        {
            id: 'research-tab',
            title: 'Research tab',
            md: `Ideas being tested before they touch money, in three views:
- **Experiments**: the saved experiments below.
- **Leg-stop follow**: the [paper test](#deploy-leg-stop-follow) of buying an option a strategy sold once it starts losing.
- **Market regime**: the [read](#deploy-regime) of how much the market is likely to move, and which structures suit it (shadow only).

None of them changes a deployment. A link can name a view (\`?tab=research&view=follow\`).

### Experiments

Every idea tested on the platform, kept as an **experiment**: the rule, the question it answers, the days it was **chosen on**, the days it is **judged on**, its result and its **verdict**. Nothing here changes a deployment — applying a rule that holds is your decision.

**Judged only on days it never saw.** A rule is judged from the day after the last day it was chosen on. The chosen days are shown beside it as *in-sample*, for comparison only.

**Kinds of experiment:**
- **Entry / exit time on a day type** — a deployment's days replayed at the rule's pair and at a baseline pair (on the recorded quotes, every recorded day from a date), compared day by day on one kind of day (expiry days, the days before, the others, or all). It **holds** when the rule made more in total *and* was better on at least half the days the two differed; **mixed** when it made more but lost more days than it won; **fails** when it made no more. At least **4** judged days are needed — before that the verdict is **too early**.
- **Leg stops: whipsaw or trend** — the leg stops of an index (or deployments) at a stop multiple, measured as in [Loss anatomy](#results-loss-anatomy). It **holds** when the stops, whipsaws and trends together, saved more than they cost. At least **10** judged stops are needed.
- **Good mornings given back: book, trail or hold** — the at-the-money straddle sold at the entry time (09:20) and held to the end (15:10) on every index-day since 2023, priced on the **real** 1-minute trades of the contract the engine picks that day, for the lots it names (2), after charges. A price at a time is the trade that ended by it, so no decision sees a later trade. It shows how often a good morning (25% of the credit by 14:30) was given back (70% of it by the end), by index and by day kind; what holding added when in profit at each check; what was knowable at the first check in profit (OI build-up, put/call ratio, volume, momentum, the move so far, days to expiry) against the rest of the day, with a p-value from shuffles and the sign on the days it never saw; and rules against holding: book half the lots at 10/20/30% of the credit, trailing locks, closing at 12:00–14:30, and later entries. The rule judged is the one that did best on the chosen days. It **holds** when it kept more than holding on at least **20** index-days it never saw, in total and on at least half the days they differed; **fails** means holding kept more. Every day left out is listed with its reason (an exchange holiday, a contract not yet stored, an option that barely traded). Every setting it ran with is shown, marked *yours* or *default*. The first study (22–23-Dec-2026, 4,379 index-days) found no rule that beat holding on both windows: the give-backs sit on expiry days.
- **Each day before expiry on its own** — the at-the-money straddle and the 2-step strangle, sold on every index-day since 2024 at every setting tried: 9 entry times × 6 leg stops × 4 structure stops × 4 targets = 864, on the **real** 1-minute prices of the contract the engine picks that day, 1 lot, after charges. Every day to expiry (0, 1, 2, 3, 4, 5–9, 10+) is read apart, for weekly and monthly contracts and for each index.
  - **Ways to use it** compares four, on the same index-days: today's settings every day; today's settings only on the days that earned; one better setting every day; and a full plan, each day its own setting. The verdict is on the second (an experiment may name another), on at least **20** index-days after the chosen ones. It **holds** when it made more in total *and* was better on at least half the days they differed; **mixed** when it made more on fewer than half.
  - **Chosen up to other dates** asks the same again with the choice made up to other dates. A way that wins at one date only was luck.
  - **Day by day** opens each day: every entry time, stop and target, the best one on the chosen days and whether it *held later*, and the conditions known at the entry (each cut in three). It is read when you open it.
  - **Left out** lists every day not priced, with its reason. It needs the index's own 1-minute bars; where they are not stored yet the verdict is **too early** and says so.
  - Nothing is applied by itself: [Settings by day to expiry](#day-plan) in the Builder shows the same days for its index and structure.
- **From Auto** — a champion's expiry-day time (Auto → *Check on the recorded quotes*): the champion itself, never deployed, replayed like the entry/exit time kind on expiry days. Chosen on the Auto run's range (modelled prices); judged on the expiry days after it. It can be deleted.
- **Finished studies** — earlier research kept as it was, with its table and notes (re-entry, order-flow adjustments, adjustments). They are not re-run.

**Weekly runs.** Active experiments run again every **Saturday 09:00 IST** on the new days, one at a time, when the research guard allows (memory, and never in market hours on the server). The guard's answer is shown at the top. **Run now** runs one at once. Each run is kept: when, by whom (weekly or by hand), its verdict and its figures; the newest 5 show, **show all** lists every one.

**Pause** stops the weekly runs; **Run only by hand** keeps it but drops the schedule; **Archive** keeps it as it is. Seeded experiments cannot be deleted (they would come back at the next start); ones you made can.

**New experiment.** Write the rule down **before** it is judged: give it a title, the last day it was chosen on, and for a time rule the deployment, the day type, the rule's pair and the baseline; for stops, the index, the stop multiple and the mode; for good mornings given back, the indices, the first day, the entry and end times, the lots and what counts as a good morning and as given back; for each day before expiry, the indices, today's settings, what is tried and the way that is judged (the server checks each). A rule's settings and dates are its identity — a different rule is a new experiment.`,
        },
        {
            id: 'calendar-tab',
            title: 'Calendar tab',
            md: `Three months at a time (◀ ▶ move a month; **Today** comes back):
- **Expiries** of every index, from the shared contract rule — a weekly one by its index, a monthly one marked **M**. One moved by a holiday is marked **\\*** in amber, with the weekday it moved from.
- **The day before expiry**, **events** (⚑ RBI, Budget, US CPI and Fed) with their time, and **exchange holidays** by name.
- **Coming days** — how many ACTIVE deployments trade, and how many on their [expiry-day times](#expiry-day-times). Click a day for the list: each deployment, whether it trades that day, its times, which day rule (its own [day to expiry](#day-plan) and what that sets, expiry-day times or every-day times), and why not (its entry weekdays, the exchange closed). The day itself still decides each one's conditions — the opening gap, VIX, IV percentile, a signal — so a deployment listed may still stand aside.
- **Past days** — the P&L booked that day (by exit day; **All**, **LIVE** or **PAPER**), and the day type of one index (NIFTY by default; *Day types of* picks another): expiry, gap, VIX, event and shape.

**Colour past days by** P&L (green a profit, red a loss, deeper the larger, scaled to the largest day on screen), day shape (↗ trend up, ↘ trend down, ↔ range), opening gap or VIX. A day without a label — its data was missing — is left uncoloured and counted.

**Deployments' day rules** lists every ACTIVE deployment: its weekdays, every-day times, expiry-day times and the conditions the day still decides.`,
        },
        {
            id: 'compare-tab',
            title: 'Compare tab',
            md: `Deployed strategies side by side: up to **six** at a time, running, stopped, or deleted but with trades. Nothing on this tab changes a deployment.

### Choosing
**Choose deployments** opens a searchable list (name, structure, index, mode), each with its net (per lot, unless you chose *As traded*), the trades, their size and the win rate in the window. **Quick picks**: the top four by that net, every LIVE deployment, every deployment with the same structure as the first chosen, or on the same index. Each one gets a **colour** that it keeps in every table and chart on the tab. The choice is kept in the address (\`?tab=compare&cmp=…\`), so a comparison can be bookmarked or shared, and in this browser across a refresh. On the Results tab's scorecard, pick strategies to compare and press **Full comparison →** to open them here.

The **window** (30 days, 90 days, all time) counts trades by exit date, as on the Results tab. Figures are after charges, and quarantined trades are left out. **CSV** downloads the results and settings of the chosen deployments, and says in its first rows what the figures stand on.

### Per lot or as traded, every day or shared days
Two choices at the top decide what every ₹ on the tab stands on. The sentences under them say what you are looking at, and the panel under Results → Strategies follows the same choices.

- **Per lot** (the default): each trade's amount divided by the lots **that trade** traded. A deployment trading 2 lots books twice the rupees of the same strategy on 1 lot, so side by side its average loss looks twice as bad and its net twice as good; per lot they are alike. It works trade by trade, so a deployment that was resized along the way is right too. The size of each one's trades, and its net as really booked, stay on its card. Between two **different indexes** one lot is not the same money either (each index has its own lot size and margin): compare those by **return on margin**.
- **As traded**: the rupees each deployment really booked. When the sizes differ, the tab says so.
- **Shared days only** (off by default): counts only the days on which **every** one of them closed a trade. A deployment with 62 trades has had three times as many chances of a very good or very bad day as one with 20. The tab says how many days they share, and how many trades are left out of which deployment.

Win rate is the same either way. Profit factor, return on margin, recovery, t-stat and consistency are too, as long as a deployment's trades were all **one size**; for one that was resized they differ, because as traded its bigger trades weigh more. Against the backtest, per lot holds one lot of its trades against one lot of the backtest. Charges are the one cost that really depends on size: the flat ₹20 an order is shared by a trade's lots, so a bigger trade pays less per lot. The go-live checks always read the trades as booked.

### Cards
One per deployment: structure, index, the size of its trades, mode, status, an open position with its mark, the legs, a small equity curve, net, per trade, trades and win rate, and its verdict against its backtest. Per lot, one that traded more than 1 lot also shows its net as traded. **Leads on N of M** counts the rows of the results table where it is the best (a trophy marks the leader). An open position whose last mark is more than 30 minutes old says how old it is (*mark 12d old*), in amber: with the engines off, or a deployment stopped while open, the stored mark can be days old and is not a current price. The list of deployments to choose from flags these as *open · old mark*.

On a narrow screen, or at a large Text Size, the tables below switch to one block per row with a line per deployment, so nothing has to be scrolled sideways.

### Results side by side
The Results tab's own figures, grouped: returns (net, per trade, versus the backtest, return on margin, profit factor, t-stat), hit rate, risk (max drawdown, recovery, consistency, the typical worst point while open, profit handed back), costs (charges **per trade**, so a deployment that traded less does not win by default; charges as a share of gross profit) and activity. In each row that can be ranked, the **best** is marked ▲ and the **worst** ▼; rows such as trade count or margin are not ranked. The small bars compare sizes within a row. Hover a label for what it measures. With fewer than 20 trades a lead can be luck, and the table says so.

### Equity, drawdown and daily P&L
The curves overlaid by trading day, in each deployment's colour: **Equity**, **Drawdown**, **Daily P&L** and **P&L distribution** (how many trades fell in each rupee bucket, one set of buckets for all, with each one's percentiles below). **All of them as one book** (per lot: **one lot of each**) adds the dashed curve of their sum. Every chart zooms, pans, hides a series from its legend and exports, like every chart in the app.

### Deployed settings
Every setting as the engine **runs** it: the structure's defaults, then the deployment's own values (the same merge the engine makes). A dot ● marks a value the deployment changed from its structure's default (hover for the default). **Only the differences** (on by default) hides settings that are the same everywhere, and the header counts how many differ. A dash means the setting is not set and the engine's own fallback applies. A ₹ limit is one number for the whole structure, so on more than 1 lot it also shows what it comes to per lot: ₹20,000 on 2 lots is the same stop as ₹10,000 on 1. The top rows show the structure, legs, index, entry trigger (time, or a signal strategy), mode and status, when it was deployed and how often it was edited.

### Where the money came from
A grid by **exit reason**, **entry hour** (IST) or **weekday**: each cell has the net, the trades and the win rate, shaded by the size of the gain or loss. Hover for per trade.

### Together
- **As one book** (per lot: one lot of each): the net, the worst drawdown of the combined daily P&L, and their drawdowns added up. When the combined drawdown is well below the sum, their bad days did not coincide: running them together smoothed the curve.
- **Correlation** of daily P&L over the days both traded, for each pair: near +1 they win and lose together (no protection), near 0 or below they offset. A pair needs at least five shared trading days for a number; otherwise the cell shows how many days there were.
- **Head to head**: on the days both traded, how often each made more, and their net on those days.`,
        },
        {
            id: 'history',
            title: 'History and restore (every strategy and deployment)',
            md: `Every saved strategy and every deployment, multileg and single-leg, keeps its **versions**. Each change to its settings is recorded as a version, saying what changed (\`leg_sl_x: 1.4 → 1.5\`) and when. That includes the builder, Edit, the rupee-stop and lots buttons, the go-live gate and the optimizer's *Save as strategy*.

Open it with **History**: on a deployment card, on a saved strategy's row, or under *Start from Saved Config* when creating a single-leg deployment.

**Restore.** Pick a version and the panel first shows exactly what restoring it would change (a dry run), or why it is refused. Restoring writes those settings as a **new** version, so a restore can itself be undone. Nothing is ever rewritten.
- *A deployment* goes back through the same rules as Edit: exit settings act on an open structure at its next check, the rest from the next entry; a LIVE deployment cannot be sized up; a naked short keeps both stops. Its name and trading mode stay. A LIVE one asks you to type its name.
- *A saved strategy* gets its settings, structure, entry trigger and the backtest saved with it back. Its name stays. Deployments made from it are not changed.
- *A deleted saved strategy* keeps its last state: **Deleted strategies…** under the saved list re-creates it.

**From before history was kept.** The first change to something saved before 27-Oct-2026 first records the state it had, so even that first change can be undone. A change made around the app (a script on the database) is recorded as *changed outside the app* the next time it changes. A multileg deployment's older edit log, which records the changes but not the states, is listed below its versions.`,
        },
    ],
};
