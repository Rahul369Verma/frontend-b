// Docs: AI Strategy Manager (/ai-manager) — train and test the platform's own machine-learning models.
export default {
    id: 'ai-manager',
    title: 'AI Manager',
    route: '/ai-manager',
    summary: 'Trains the app\'s own models on past prices: an RL agent, which learns to trade by trial and error on the platform\'s saved bars from 5 seconds up, and a simpler "static" model that scores signals. They are separate from the Claude/Gemini AI that confirms trades.',
    sections: [
        {
            id: 'overview',
            title: 'Two kinds of model',
            md: `- **RL Agent** (the first tab): an agent that trades a simulated market, bar after bar, and learns from what each move earned. It decides entries, exits, stop, target and size. The strategy **RL Agent** in [Backtest](backtest#ai-options) and in live trading asks it.
- **Static Model**: a small network that says how likely the next 5-minute bar is to close higher. The **AI Backtest** on its own tab trades with it.

> **Warning:** a model that does well on the days it learned from proves nothing, because it has seen the answers. Every RL model is tested on its last 15% of bars, which it never saw. Judge it by that test and by a backtest on days **after** its data ([out of sample](basics#backtest-oos)).`,
        },
        {
            id: 'rl',
            title: 'Train a new model',
            md: `**Bars to learn from**

- **Saved bars** come from the platform's own database and ask no broker. A development machine reads production's. Bar sizes run from **5 seconds** to an hour. **What the run gets** counts the days that are really there before you start, and names what is missing, what only exists as 1-minute bars, and how much memory they take.
- **A broker's history** starts at 1 minute and uses the broker's request limit.
- **Its near-month future** joins one contract to the next without the jump between them. Commodities only have this one.
- A thin symbol gets a warning: when it trades in few of its 5-second bars, the price stands still in the rest and the model learns little. Take longer bars.

> A model on bars **under a minute** can be trained, tested and asked for predictions. It cannot be backtested or traded yet, because backtests and live trading load bars of 1 minute and longer.

**Engine**

| Engine | Runs on | Good to know |
|---|---|---|
| **Standard** | the processor | PyTorch. Several environments, each a process of its own. |
| **Nitro** | an NVIDIA card when there is one, else the processor | JAX. Many accounts at once inside one program. |

Both learn the same game by the same rules, and the [Parity Audit](parity-audit) checks that on real bars. The page suggests Nitro where a card works. Without a card there is no favourite: on three threads of a laptop Nitro made 28 steps a second and Standard 17, but Nitro goes over each round 4 times and Standard 10 times (**Passes over each round**).

**The numbers.** Every field shows its default, and a changed one says **Yours** with a way back. A run without a changed number behaves as it always did.

- **Steps**: how many decisions it practises.
- **Window**: how many bars it looks back at each decision.
- **Closed every day**: every position is closed at the end of the session, in training and in the test.
- **What it sees**: from *lean* (few core indicators) to *comprehensive*. More is not better: noise hides the signal.
- **Go on from**: start from a model of the same engine instead of from nothing.
- **A second price to watch**: a CSV inside the training container with a date and a close column. Its bars count once they are over. Predictions, backtests and live trading have no such file, so there the model sees 0 for it.

A run never writes over a model of the same name unless you allow it.`,
        },
        {
            id: 'jobs',
            title: 'Runs: watch, stop, go on',
            md: `**Runs** lists every training, test and audit, with what it does now, its speed, the time that is left, and how it ended and why. The Standard engine collects a few thousand steps, then learns from them, which takes longer: its speed and time left appear after the first such round.

- **Stop and save** lets it finish its step, save what it learned and test that, within the time set under [the computer](#computer). A test that the stop button cut short says so next to its numbers.
- **Stop now** ends it at once. What it learned since its last recovery copy is lost.
- **Interrupted** means that the training container was restarted meanwhile.

**Unfinished runs** appears when a run died on the way. **Go on** continues from its last recovery copy with the steps that were left, 10,000 at least.

While it learns, a run is tested now and then on the 15% of bars before its last ones (validation), always on the same sessions. The best version so far is kept as **Best on validation**.`,
        },
        {
            id: 'models',
            title: 'Trained models',
            md: `Each model shows what it learned from, its moves (hold, buy, sell, exit) and its **test on days it never saw**: trades, share won, points, Sharpe, bars held. Points are the traded symbol's own, for one unit, after costs.

- **Final** is the model at the end of the run, **Best on validation** the version that did best on the way. Both have their own test.
- **Test it again** repeats the test. It needs the run's [kept bars](#data).
- **cannot be asked** says why, for example that it was trained before version 6.6 and must be trained again.
- **train it again** marks models from before 26 December 2026 that saw higher-timeframe bars before these were over. Their old tests are too good.
- **used by …**: a deployment trades with it, so it cannot be deleted here.
- One move above 95% means that it has settled on one thing and learned nothing useful.

**Upload a model trained elsewhere** needs its metadata file too. Without it the model is only kept: it can be neither tested nor asked. A file of the same name is written over only when you tick that, and never while a deployment trades with that model or a run is training it.`,
        },
        {
            id: 'computer',
            title: 'The computer it trains on',
            md: `Shows what the training container may really use: processor threads, free memory, the graphics card, and the sizes that **Auto** gives a Nitro run there.

**Test the card** does a short piece of real Nitro work on the card and on the processor. It says whether the card computes the same thing here, and how many times faster it is. A card that fails the test is not used.

**Settings** (each shows its default and whether the value is yours):

- **Time to save after Stop**: how long a stopped run may take to save and test itself.
- **Share of the graphics card a run may take**: the rest is for other runs and for the screen.
- **Disk space that stays free**: a run whose bars would leave less is refused before anything is written.

On the NITRO computer \`make nitro-check\` says whether it is ready, and \`make nitro-deploy\` starts the platform there with training on the card and the [optimizers](optimizer#computer-power) on every thread. \`backend/ops/nitro/README.md\` has the whole way.`,
        },
        {
            id: 'data',
            title: 'Kept bars and logs',
            md: `Every run keeps the bars it learned from and its log. The bars are needed to test its model again and to go on with an unfinished run, so each entry names the models that need it. **Delete what no model needs** removes the rest. A deleted entry never deletes a model.`,
        },
        {
            id: 'static',
            title: 'Static Model',
            md: `Pick a **Symbol**, the **Start / End Date** of the training data and **Epochs** (how many passes over the data). **Training Results** show **Accuracy** (share of correct calls), **F1 Score** (a balance of catching good signals and avoiding false ones; 100% is perfect), iterations and loss (the training error: lower is better).

Its 15-minute and 1-hour numbers come from bars that are over. Before 26 December 2026 the running bar was included, so the accuracy shown was too high: on prices made up by pure chance it claimed 56% right calls, where 50% is all there is.

There is one static model at a time, and it lives inside the backend's container. After a new deploy the one that comes with the code (February 2026) is back, so train yours again.

> **Warning:** nothing outside this tab can use it yet. The **AI Confirmation** checkbox in [Backtest](backtest#ai-options) lets every trade through, and the strategy **AI Filtered** never enters, because their questions reach the model without the times of the bars and come back as errors.`,
        },
        {
            id: 'backtest',
            title: 'Backtesting a model',
            md: `**An RL model**: on the [Backtest](backtest) page choose the strategy **RL Agent**, then the model under **Target RL model**. Set the **Resolution** to the bars it learned on: it refuses any other length. Models that cannot be backtested are listed with their reason.

**The static model**: the **AI Backtest** on the Static Model tab. Its **Symbol** follows the one you trained on, and you can pick another.

- **Standard AI**: fixed risk per trade; the model only decides which trades are taken.
- **Adaptive AI**: target and stop follow the model's confidence.
- **Confidence Threshold**: predictions below it are ignored.

Always test on dates after the model's own data.`,
        },
    ],
};
