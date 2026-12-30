// Docs: Data Manager (/data-manager) — the stored history that backtests and models run on.
export default {
    id: 'data-manager',
    title: 'Data Manager',
    route: '/data-manager',
    summary: 'Backtests, the optimizer and the AI models all need past prices. The broker only gives limited history (and none for options that have already expired), so the app keeps its own archive. This page shows the live option-chain recorder and lets you download and store more history.',
    sections: [
        {
            id: 'inventory',
            title: 'What data we have',
            md: `The first panel shows **every dataset the platform holds**, measured from the database, never typed in. It measures again every 15 minutes, or when you press **Measure again**.

**The timeline.** One line per kind of price, from the first day stored to the last, grouped by market. The closer the stripes, the finer the prices:

| Stripes | Meaning | Where we have it |
|---|---|---|
| **Every tick** (solid) | each price change the broker sent, several a second | index options near the money: the [quote tape](data-manager#quote-tape), since 2-Nov-2026 |
| **5 seconds** | open, high, low, close, volume and open interest (OI) every 5 seconds | index options and futures and MCX contracts since Oct-2018; the indexes themselves and NSE stocks since 16-Nov-2026 |
| **1 minute** | expired options: price, volume, OI and implied volatility (IV). Recorded chains: bid/ask too | expired index options since 2018; recorded NSE/BSE chains since 15-Sep-2026, MCX since 18-Nov-2026, Delta since 28-Oct-2026 |
| **5 minutes** | Delta's mark price of expired options; what the live engine saw of the indexes | crypto since January 2024; indexes since March 2026 |
| **Daily** | one candle per contract per session | index options (exchange file) since January 2024; MCX since 2018; NSE stocks since March 2020 |

- The dots on the right say which fields each line has: price, volume, OI, IV, bid/ask.
- **What do we have for** a day: pick a date, or point at one on the timeline, and the panel says how fine each market's prices are on that day.
- **Everything / 1 year / 3 months** zooms in. Open a line to see each index, commodity or coin with its own dates.
- A dashed box means nothing is stored yet, and says why.

**What can never be filled in.**
- **Bid/ask** exists only from the day we started recording it. No broker sells its history.
- **IV at 5 seconds**: Fyers does not give it. The 1-minute prices have it.
- **The indexes at 5 seconds before 16-Nov-2026**: an index never expires, so it is not in Fyers' expired-contract data, and Fyers' normal history keeps 5-second bars for about 30 trading days. The nearest index future has them since 2018. The indexes' 1-minute prices are saved from 2018 (see [Where market data lives](data-manager#market-data-home)).

**The five groups.** Below the timeline, each group opens to a table with what each dataset is, its size, how long it is kept and what uses it. *Recorded by the platform*: production saves these while markets are open (dev reads them, read-only, through the database tunnel). *Downloaded history*: fetched once for research. *CSV files*: downloads made on this page. *Asked from the broker when needed*: nothing is kept; every backtest asks again. *Trading records*: what the engines did.

**Broker plan.** Open it under the groups. It shows Fyers' published limits on our plan (**Standard**) next to **Prime**: requests per second, minute and day, live-feed symbols, how far back candles go, expired-contract data, brokerage and price. Below it, **Limit replies from Fyers** counts the days production was refused because it sent more requests in a minute than the plan allows. A row shows **Could not measure** with the reason when a store cannot be reached (on dev, usually the database tunnel is not running).

**Fyers accounts for downloads.** Research downloads (expired options, history) spread their requests over **every connected Fyers account**, each at its own limits, so each account you add makes them faster. The table lists each account:
- **Token used:** this server's own, or **borrowed from production** (read-only). Fyers keeps one session per account per API app, so this server never logs in an app on which production holds a live session: production's active account, and the accounts its downloads log in each morning (e.g. mohit). It logs one in itself only after production's token has ended.
- **Plan:** set **marked Prime** on an account with FYERS Prime. It is paced as Prime only once it has also proved it, by answering more than 10 expired-intraday requests in a day (the Standard cap).
- **Now:** how fast downloads may use it right now, or why it may not. Downloads run **only after market hours** (weekdays 15:50–08:30 IST, from 5 minutes after the NSE/BSE close, and all weekend), only on production, and only while no LIVE position is open. Then each account runs at its share of its limit (see **Limit for downloads**). An account no server trades on uses its **whole daily cap** (Standard: 5,000 requests) unless you set a share.
- **Trading account** (a server's active account, e.g. Main): its daily cap belongs to that day's trades. A request after midnight on a weekday comes off that day's cap, so it downloads on weekday nights only once the platform has **measured** that Fyers does not cap its day. The proof is its server sending more than the plan's daily cap on one of the last 3 days with no daily-cap refusal. Until then it downloads only on Saturday and Sunday. It also runs less what its own server is using, and steps aside while that server sends 10 or more requests a minute.
- **Downloads only** (set in Settings → Broker accounts): someone else also uses that Fyers account, for example a relative's Prime account. Give it its own API app, so this server's daily login never logs that person out. Fyers does not say whether the per-minute limit is counted per app or per account, so by default downloads take **90% of its per-minute limit and of its daily cap** (Prime: 450 a minute, 450,000 a day), pause for a minute at its first per-minute refusal and stop for the day at the second, so at most 2 of that person's refusals are ours before Fyers blocks the account.
- **Limit for downloads:** how much of the account's plan downloads may use, per minute and per day, with the plan's own limits beside it. Choose a share from 5% to 100%, or **default** (90%). A lower share leaves room for anyone else on the account and makes a per-minute refusal less likely. The next run uses it.
- **Today:** requests sent against the day's budget, the expired-intraday allowance, and the **per-minute refusals** so far. Fyers blocks an account's API for the rest of the day after more than 3. **Stop for the day after** sets how many refusals the account takes before downloads leave it until 00:00 IST: by default 1 for a trading account, 2 for a "Downloads only" account and 3 for any other. **Today's refusals** lists each one with its time and Fyers' own words.
- **Last error and today's other errors:** an answer from Fyers that is not a refusal, for example code **-99**, "Something went wrong". Fyers' own server failed on that one request. It does not count toward the block and does not hold the account back. The request is asked again (see **When Fyers' own server fails, ask again at once** in [Where market data lives](data-manager#market-data-home)), and the list says how many worked the second time.
- **Stopped for today:** the row says why and when it comes back (00:00 IST). **Use again now** lets it download until its next refusal, and then it stops again. It is offered only while that refusal stays within Fyers' 3; the dialog says how many it has had, and that refusals from someone else's app count too.
- **Daily pause:** an hour a day when downloads leave the account alone: no request and no login. By default 05:45–06:45 IST for a "Downloads only" account and none for the others. Its token changes at 06:00 IST, and on 23-Dec-2026 Fyers refused it twice just after (06:05, 06:07), which stopped it for the rest of the day. A download running at the start of the pause stops, and its next run goes on after it; research history waits too. **change the pause** sets other times (at most 12 hours), **No pause** switches it off, and **default** forgets yours. The row says "paused now" and when it ends.
- **Stop downloads / Use for downloads:** whether downloads use the account at all. Every account is used by default, so each night uses the limits of every connected account. **default** forgets your choice.

What an account may download is learned from its answers. One that refuses data older than 2 years is not asked for it again that day. To add an account, use Settings → [Fyers broker accounts](settings#fyers).

**Research history (Auto, backtests).** The Auto optimizer, backtests, sweeps and the single-leg optimizer load years of candles. They go through the **Prime account first** (FYERS Prime: 500 requests a minute), so a three-year Auto loads in minutes instead of about 45 minutes on the trading account (Standard: 50 a minute, shared with production's live trading, and 15 a minute on dev while an exchange is open). A chunk the Prime account cannot serve comes through this server's trading account as before. **Live trading never uses it.** The panel shows:
- **Now:** through which account, with whose token and at what pace, or why not. It falls back to the trading account in these cases:
  - you switched it off;
  - production stopped the account for today;
  - production's refusals and this server's together reached the account's limit;
  - production's own Prime downloads are running (research gives way within 15 seconds);
  - no live token exists and the account is not saved here.
- **Settings** (this server's own, default or yours, checked by the server):
  - on/off;
  - the **pace**, 10–450 a minute (default 200; at most 90% of Prime's minute, because the account's owner uses it too);
  - **stop for the day after** 1–2 of this server's own per-minute refusals (default 1).
- **Today:** requests, how many the Prime account served and how many fell back. Also each per-minute refusal, production's and this server's, against the account's limit (Fyers blocks the account for the day after more than 3). **Use again now** appears when research stopped because of its own refusal, and only while one more refusal stays within Fyers' 3.
- **Its token:** production's while it is unexpired. When production's has ended, this server logs the account in itself, if the account is saved here in Settings → Broker accounts as **Downloads only**.`,
        },
        {
            id: 'expiries',
            title: 'Did the latest expiries arrive whole?',
            md: `When an option expires, production downloads its prices from Fyers. Sometimes Fyers has not published the last day yet, and the answer is empty or stops early. This panel checks every expiry of the last 2 weeks, 45 days or 4 months. An option is **whole** when its stored prices reach its expiry day.

For each expiry you see how many contracts are whole at 1 minute and at 5 seconds, and what the rest are:

| Word | Meaning |
|---|---|
| **stop earlier** | prices are stored, but not up to the expiry day |
| **empty** | Fyers answered with no prices at all |
| **not asked for yet** | the download has not reached it. 5-second prices are asked for only once the 1-minute prices exist |

The line underneath says what happens next:
- **asked again each night until** a date: the repair is running. How long it goes on is the setting **Ask again about a just-expired contract for** in [Where market data lives](data-manager#market-data-home).
- **Fyers has nothing more for them:** the time is over. These are nearly always strikes that did not trade on the last day.
- **not asked for again by the version production runs:** production needs the current version of the app. It asks for all of them again at its first run.

**Missing their last day** shows only the expiries where more than 10% of the contracts miss it. **Read again** reads the stored prices now; otherwise the page keeps an answer for 10 minutes.

> **Note:** Fyers serves the 1-minute and 5-second prices of old expired contracts only to a **Prime** account. A gap must be repaired while the Prime plan lasts.`,
        },
        {
            id: 'market-data-home',
            title: 'Where market data lives',
            md: `**Production is the one home of downloaded market data.** That is the data we fetch rather than record: MCX expired option candles and 5-minute prices, Delta's option marks, and the NSE/BSE end-of-day files. Production downloads it and keeps the only original. A dev server or the optimizer box **mirrors** it: it never downloads this data itself, and copies what production has into its own database, so backtests and optimizer runs read it locally and at full speed.

**Nightly collector (production).** Downloads run only on production. By default they start by themselves **after market hours** (weekdays 15:50–08:30 IST and all weekend) and **only while no LIVE position is open**, in any market. A running job stops within a minute when market hours begin or a LIVE position opens, and continues the next night. If the open positions cannot be read, nothing starts. The jobs use every connected Fyers account at its share of its limits; the trading account (Main) keeps its day's cap for its trades (see Fyers accounts for downloads).

**Download settings.** Under the jobs, changed on production (a mirror shows them read-only). Each says **default** or **yours (default …)**; **Use default** forgets yours:
- **Start downloads by themselves after market hours.** Off: nothing starts until you press Run now.
- **Run now works at any hour.** A run you start is not stopped when market hours begin. In market hours it uses only accounts no server trades on, so Main keeps its limit for live trading.
- **Wait while a LIVE position is open.** Off: downloads start and go on beside live trading.
- **Ask again about a just-expired contract for** (default 7 days, 1–30). Fyers sometimes answers a contract that has just expired with no bars, or bars that stop before its expiry day. All 66 NIFTY 15-Dec-2026 contracts came back empty 2½ days after it. Such a contract is asked again each night until this many days after its expiry, and only a fuller answer replaces the stored one. After that it is final, and the job's output says why.
- **Ask once more for an older empty contract within** (default 2 strikes, 0 = never). An empty contract that close to the money at some session surely traded, so it is asked one more time.
- **When Fyers' own server fails, ask again at once** (default 2 times, 0–5). For no answer at all, a server error, or code -99, "Something went wrong". It waits 2 seconds before the first new try, then 6, 12, 20 and 30. A refusal for sending too much is never tried again this way.
- **Try 5-second bars that Fyers' server fails on for** (default 3 nights, 1–30). Such a contract is saved at 1 minute at once, so nothing is lost meanwhile. After this many nights it keeps its 1-minute prices for good. On 25-Dec-2026 these were 97 weekly SENSEX and BANKEX futures: Fyers' server failed on their 5-second bars for every range asked, and served their 1-minute bars whole.
- **Save the indexes' own 1-minute prices from** (default 2018-01-01). Once, through the Prime account (about 300 requests): the 8 indexes, from this day up to their first 5-second day, newest first. Research reads them from the store instead of asking Fyers each time. If Fyers refuses the oldest days, the job's output says which and asks again the next day; a later day here stops asking.

**What is recorded and kept** (23-Dec-2026: "we need to save everything … bid ask … everything fyers have"). Fyers keeps no history of bid/ask: the recorded option chains are the only copy.
- **Keep the recorded NSE/BSE option chains for** (default **forever**, was 180 days), **… MCX option chains** (forever, was 365 days), **… Delta Exchange option chains** (365 days; crypto, about 12.5 GB a year). Tick **forever** or type days. A shorter time is refused while older chains exist. The refusal says how many would go and the least number of days that deletes nothing.
- **Strikes each side of the money in each recorded NSE/BSE chain** (default 50, Fyers' maximum; was 10). It is the same one request a minute per index at any width; only the disk grows (about 4.5 GB a year at 50). PCR, max pain and the OI walls stay measured on the 10 nearest strikes. **… MCX chain**: default 10 (about 4 GB a year already).
- **Save expired index options at 1-minute within** (default 12 strikes; tick **every strike** for all of them). 12 saved 26% of the listed contracts. Every strike is about 327,000 Prime requests (about a week of nights) and 5–10 GB, and the other Prime downloads wait meanwhile.
- **Of those, save 5-second bars within** (default 12 strikes). Farther contracts keep their 1-minute prices; 5-second bars of every strike would need about 100 GB.

Jobs:
- **MCX daily candles:** every expired option of the 8 commodities over the last 2 years.
- **MCX 5-minute prices:** what multi-leg backtests price MCX legs from. They take several nights to complete.
- **Delta 5-minute marks:** BTC, ETH and XAUT.
- **NSE/BSE F&O end-of-day files.**

The jobs are grouped by what they share. Jobs **through the Prime account** run one after the other; the daily save **through the Standard accounts** and the jobs **from public sources** run beside them.

For each job you see its last run in a sentence: how many contracts it asked for and saved, how many had no prices, how many failed, and why few requests can be right (a contract is one request, and a contract already saved is not asked for again). It also shows when it runs next and what it is waiting for, and how the last run ended:
- **complete:** nothing left to download.
- **stopped early:** the night ended, a LIVE position opened, an account used its allowance, or you stopped or paused it. It continues at its next run.
- **waited:** another download held the pool.
- **failed:** a notification is raised.

On production:
- **Run now** starts a job without waiting for its next turn (a paused job too). While a job runs you see its live output.
- **Stop** ends the run that is going; the schedule starts the job again later.
- **Pause** stops it if it runs and keeps it from starting until you press **Resume** (or Run now).
- **Schedule** (under each job). **Use defaults** goes back to the job's own:
  - *When nothing was left to download, look again after*: a run that ended **complete** has everything Fyers has today. Asking again sooner finds nothing new, because new data appears only when a session ends or a contract expires.
  - *When a run stopped early, go on after*: how soon the rest is continued.
  - *Stop one run after*: the most one run may take.

**Downloaded collections.** Every collection has a line on one time axis, with its dates written beside it:

| Mark | Meaning |
|---|---|
| **Saved** (solid) | stored, from the first day to the last |
| **Saved in part** (striped) | some contracts of that period are still to come |
| **Pending** (dashed outline) | nothing of that period is stored yet; a later run downloads it |

- Under the line you read why a period is pending and what it waits for. Collections with a pending period come first.
- **Pending** means exactly what the download job still plans to ask for. A contract Fyers has no prices for is not pending. It is counted under **What cannot be downloaded, source and backup**.
- Open a line to see each index or commodity with its own dates.
- **Measure again** reads the stores now. Otherwise the page shows the last measurement, at most about 30 minutes old while the page is in use.
- The counts say how much production has and how much is stored here. The copy to a mirror runs every 30 minutes, with smaller batches in NSE market hours. It replaces a document that production downloaded again, and never deletes what only this server has. **Sync now** copies immediately. "production has newer documents" means the next copy will bring them.
- The **intraday bars** are kept on production only: they are too large to copy, and a mirror reads them there.

**Backups.** Delta's marks are not backed up, because Delta keeps every listed option's history and a lost copy can be downloaded again. The MCX data and the exchange files are backed up once a week, because Fyers serves expired contracts for 2 years only.

> **Note:** A mirror's download scripts always refuse to run, and say why: only production downloads. A mirror's Fyers pool also stands down while production's collector is active, because both servers share the same Fyers accounts and their limits.`,
        },
        {
            id: 'data-health',
            title: 'Data health',
            md: `The top panel answers four questions: is every recorder saving, is what it saved intact, did last night's backup reach the off-site bucket, and how long until the server disk or the bucket fills up? It checks every 15 minutes. **Check now** runs it at once.

| Priority | Meaning |
|---|---|
| **critical** | Data is being lost now, or will be within two weeks. Examples: a session the quote tape did not record, a stored minute that will not read back, no backup for over a day, a disk or bucket about to fill. |
| **warning** | Something is degraded or heading for trouble. Examples: a session with gaps, a failed upload, a recorder that fell behind, the archive about to delete days nothing else holds. |
| **info** | How things stand. |

Every critical and warning item is also a notification (the bell and the Notifications page, and Telegram by your notification settings). It clears itself when the problem goes away.

**Storage forecast.** For each recorder: its size now, how much it adds per day, how long it is kept, and its size in 30 days, 90 days and a year. The quote tape shows **estimate** until it has recorded a session. Below the table:
- **Server disk:** how full it is and when it reaches 90%.
- **Off-site bucket:** its size against its 18 GB budget (Oracle's free limit is 20 GB), what each recorder keeps there, and when the budget would be reached.
- **Backups:** what the last nightly backup reported.

**Backups.** Each night the server saves everything except the recorders in one small file (14 kept on the server, 7 rotating copies in the bucket). Each finished day of each recorder goes to the bucket once, as its own file. Every run reports to the app. A missed night or a failed upload appears here.

**Staying on the free plan.** The bucket never passes its 18 GB budget. The quote tape keeps its newest 60 sessions there and Delta its newest 30 days: each new day replaces the oldest. The option-chain archive and the decision log keep every day. Older tape and Delta days stay on the server only, where the database keeps them. A day file that would cross the budget waits in the database and shows here as critical.`,
        },
        {
            id: 'option-archive',
            title: 'Live option-chain archive',
            md: `While the market is open, the production server continuously records every index's **option chain** — the premium, open interest, bid/ask and implied volatility of every strike. Once an option expires the broker no longer provides its history, so this recording is the only way to backtest on **real** option prices (including skew — the way far-away strikes are priced differently), instead of estimating them with a formula.

| Tile | Meaning |
|---|---|
| **Total storage** | Disk space used by the archive. |
| **Snapshots saved** | How many chain snapshots have been recorded. |
| **Growth** | Space added per day and the projected size after a year. |
| **Retention** | How many days are kept; older snapshots are deleted automatically, which caps the total size. |

The table shows, per index: snapshots, days covered, strikes, last spot price, first and last snapshot. The capture button takes one snapshot of every index **now** (it works outside market hours, for checking the recorder).

**Repairing holes.** If the recorder misses minutes (for example while the broker is rate-limiting requests), those minutes are refilled from the broker's **1-minute candles**: every weekday at 15:45 IST automatically, or now with **🩹 Repair holes** (today and the two days before). A repaired minute holds the minute's last traded price and the implied volatility worked out from it, but **no bid/ask or open interest** — a candle does not have them — and it is labelled as repaired. It only works while the contract has **not expired**: after expiry the broker keeps no history, so a hole must be repaired before then. Trade replays say how many of their minutes were repaired and shade any hole that is left.

**Why the archive still asks the broker.** Each snapshot costs one broker request per index per minute (about 2,250 a session). The quote tape below records every price, bid/ask and volume of these chains, and on its first session (2 Nov 2026) its prices agreed with these snapshots 97.5–100% of the time. But the live feed sends **no open interest** for options, and open interest — with its change, the put/call ratio, max pain and the OI walls — is only in these snapshots. So the archive keeps asking the broker.`,
        },
        {
            id: 'quote-tape',
            title: 'Live quote tape',
            md: `The option-chain archive above keeps one snapshot a minute. The trading engine looks every 10 seconds, so a stop that trips between two snapshots shows up a minute late in a backtest, at a worse price. The **quote tape** keeps **every** price update instead.

**What is recorded.** Every quote tick (last price, bid/ask and their sizes, volume, open interest) of the NIFTY, BANKNIFTY, FINNIFTY, MIDCPNIFTY and SENSEX option chains: about 15 strikes either side of the index on the two nearest expiries, both calls and puts, plus the indices and India VIX. BANKEX is left out because its options do not trade. Recording runs on exchange days from a minute before the open to six minutes after the derivatives close (09:14–15:46), in production only. Each minute is packed and compressed to about a tenth of its size, and it is **kept forever**, because past ticks cannot be downloaded again.

**Prices for the trading engines.** The recorder also keeps the newest price of every recorded symbol in memory. Both engines read a price from their own live feed first. If that has nothing from the last 15 seconds, they use the recorder's price before asking the broker:
- **Multi-leg engine:** for its marks and its one-second stop check. The option chain it reads for an entry (strike choice, the never-traded and stale-price checks) still comes from the archive above, which has the open interest.
- **Single-leg engine:** when an open position's feed goes quiet, it keeps the position priced and its stops checked from the recorder (a second connection to the same exchange feed) instead of asking the broker every 5 seconds and closing the position after 2 minutes without a price. Entry checks also read the recorder before asking the broker. One check is unchanged: the entry price guard still compares against a fresh broker quote on purpose.

This saves broker requests and makes entries faster. Because the recorder's prices are the tape, a replay sees the same prices. \`MULTILEG_TAPE_QUOTES=false\` or \`LIVE_TAPE_QUOTES=false\` on the server turns this off for one engine.

**Open interest.** The live feed sends none for options (measured on the tape's first session, 2 Nov 2026), so the tape holds prices, the order book and volume only. A replay on the tape reads the option chain from the archive minute the live engine read, open interest included.

**Decision log.** The multi-leg engine also writes down each of its loops: when it looked, every price it read and where it came from (its live feed, the recorder, or a broker request), and where each open structure stood afterwards. This is the record a backtest is checked against. The tape cannot replace it: it records the market, while the log records what the engine did, including what the broker answered.

**Live vs exact replay.** Every evening (with the nightly audit, 19:30 IST) the day's whole multi-leg book is replayed on the tape by the live engine itself, at the moments the live loop actually ran. Each deployment's trades are then compared with what live did:

| Result | Meaning |
|---|---|
| **match** | Same entry and exit moments, strikes, stops and exit reason; P&L within ₹1. |
| **price only** | The same decisions, but a fill price differed: the tape's tick at that moment was not the one the trading feed had. |
| **differs** | A decision was different. The row says which (for example *entry +11s* or *legs stopped*). |
| **missing / extra in replay** | One side traded and the other did not. |

A LIVE deployment fills at the broker, while the replay fills at the paper rule, so for LIVE rows only the decisions decide the result. The panel also shows how often the tape showed the engine the same price its own feed did. **Check today now** runs the comparison immediately. Any difference also appears under Notifications → Nightly audit.`,
        },
        {
            id: 'delta-options',
            title: 'Delta option data (BTC, ETH, gold)',
            md: `What the Multi-Leg backtests, Optimizer and Auto use when you pick a **Delta** symbol (BTC, ETH or XAUT gold options on Delta Exchange India).

**Contract list.** Every option Delta has ever listed — each expiry and strike, and **when** it was listed. A backtest of a date holds only the contracts that existed then: Delta lists a daily expiry every day (about three days ahead), weeklies on Fridays, monthlies on the last Friday, and adds strikes as the price moves. The server rebuilds the list at its first start (several minutes) and updates it every day at 18:05 IST, after Delta's 17:30 IST settlement.

**Recorder.** Delta keeps its old contracts but **not** their minute prices, implied volatility, bid/ask or open interest. The recorder saves them as they happen — every minute for strikes near the price and expiries in the next 10 days, and the whole chain every 15 minutes — for every contract of BTC, ETH and XAUT. It runs in production only, around the clock. These quotes are what will let a Delta strategy be checked against **real** prices later; until then Delta backtests price options with a model (see [Multi-Leg → Delta](multi-leg#delta-options)).

The panel shows the list's coverage, whether the recorder is running (and why not), what it has stored and how much disk it uses (about 40 MB a day; kept for a year by default).`,
        },
        {
            id: 'futures',
            title: 'Futures & AI dataset',
            md: `Download the price history of index **futures** and store it locally — the data the RL models train on and the backtester can use. Choose **Symbols**, a **Resolution** (1, 5 (recommended), 15 minutes, 1 hour, daily, or **All Timeframes (Batch)**) and press **Archive Futures**.`,
        },
        {
            id: 'spot',
            title: 'SPOT data archiver',
            md: `Store the history of the index or stock **itself** (spot) for a chosen date range: **Symbols**, **From / To Date** and **Resolution** (or all timeframes). Backtests set to the *local archive* data source read from here, which is faster and repeatable.`,
        },
        {
            id: 'options',
            title: 'Options archiver',
            md: `Downloads the 1-minute history of one expiry's options (calls and puts) around today's at-the-money strike, while they are still tradable. A weekly expiry gets the weekly contract, a monthly one the month's. Choose the **Target Symbols**, the **Expiry Date** (or **Auto-Select (Current Month) for Batch**) and **Strike Range (+/-)** — how many strikes either side of ATM — then **Archive Option Chain**. The answer says which expiry was saved, and how many contracts the broker had no candles for. A commodity is listed by its future's expiry; its options end some days before, and those are the ones saved.

> **Tip:** Run it before an expiry: after the contract expires the broker will not supply its candles any more.`,
        },
        {
            id: 'archives',
            title: 'Local archives',
            md: `Everything stored, grouped by instrument and tagged **FUT** (futures), **SPOT** (index/stock) or **OPT** (options), with the resolutions available for each.`,
        },
    ],
};
