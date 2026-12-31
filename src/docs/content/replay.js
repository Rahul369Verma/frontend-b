// Docs: Replay Trading (/replay) — manual practice trading on past market days.
export default {
    id: 'replay',
    title: 'Replay Trading',
    route: '/replay',
    summary: 'Practise by hand on a real past day. Pick an index or commodity, a day and a time; the charts, the option chain and the prices then move on as they did, and you buy and sell with practice money. Nothing here reaches a broker.',
    sections: [
        {
            id: 'start',
            title: 'Choosing a market, a day and a time',
            md: `1. Pick an **index** or a **commodity**.
2. Pick a **day** in the calendar. The dot under a day says how real its prices are (see [How real the prices are](#real)). The boxes below the calendar hide the kinds you do not want.
3. Pick the **time** to start from and press **Start**.

You see the market only up to that moment: no later candle, high, low or volume is shown. **Surprise me** picks a random day, and with **Hide the date** in Settings you cannot remember what happened next.

The first time a day is opened it is prepared from the stored prices, up to about half a minute. After that it opens at once. On the production server days are prepared only when the live market does not need the machine; the page says so when it has to wait.

**Saved sessions** lists every session with its result. **Go on** continues exactly where you stopped.`,
        },
        {
            id: 'screen',
            title: 'The trading screen',
            md: `- **Left:** the drawing tools.
- **Middle:** the index (or future), the call and the put, each with its own time frame. **Layout** shows three, two or one of them.
- **Right:** the ticket to buy and sell, the option chain, and the depth.
- **Below:** the replay clock, then your positions, orders, trades, journal and result.

**The clock.** Play and pause with **Space**. One step is 5 seconds; the speed goes from 1× (as it was) to 300×. Drag the slider or type a time to jump.

- **Forward:** everything in between happens, so waiting orders and stops fill on the way.
- **Back:** the market and your account return to that moment, and what you did later is undone. The page asks first.

**Start over** (the round arrow) begins again on the same day at any time you choose, with fresh money. The old attempt stays in your saved sessions. **Next day** carries Overnight positions to the next trading day.

**Keys**

| Key | Does |
|---|---|
| Space | play or pause |
| → / ← | one step forward or back; with Shift one minute |
| C | to the end of the candle |
| B / S | buy or sell the option chart you clicked last |
| O | option chain |
| Alt + T, H, V, R, F, M | trend line, horizontal, vertical, rectangle, Fibonacci, measure |
| Esc | put the tool down, close a window |`,
        },
        {
            id: 'chain',
            title: 'The option chain',
            md: `**Option Chain** opens the whole chain as it stood at the replay clock: calls on the left, puts on the right, the money in the middle. It moves with the clock.

- **B** and **S** beside a price buy or sell that contract at once. Click a strike to put its call or put on the chart.
- **LTP, change, volume, OI and its change and IV** are those of that moment. Tick **Greeks** to add delta, gamma, theta and vega, and **All strikes** to see every stored one.
- Above the table: the implied volatility at the money, the days left, the lot of that date and the put/call ratio (PCR). The bars behind the OI show where it is large.
- Change the **expiry** at the top. An expiry loads the first time you choose it.

A dash means it was not known at that moment: the contract had not traded yet, or its open interest was not stored. Only strikes that were stored can be shown, usually about 12 on each side of the money. On a day with a very large move the strikes at the money can run out, and then the list ends there.`,
        },
        {
            id: 'charts',
            title: 'Charts, drawings and trading on the chart',
            md: `**Time frames** go from 5 seconds to 1 day. The candle being formed holds only what has traded by the clock, like a live one. **Chart type** offers candles, hollow candles, Heikin Ashi, bars, line, area and a baseline at yesterday's close. **Indicators** (moving averages, VWAP, Bollinger Bands, Supertrend, RSI, MACD, ADX, CPR and more) are worked out from candles up to the clock, with the earlier sessions so they are right from the first candle.

**Drawings:** trend line, ray, horizontal and vertical line, channel, rectangle, Fibonacci, long and short position, brush, text and ruler. Click a drawing to change its colour, copy, lock or delete it. They are saved with the session.

**Trading on the chart**

- **Sell** and **Buy** above an option chart send a market order.
- The **+** beside the price axis, or a right click, places a limit order, a stop order or an alert at that price.
- An open position is a line with **SL** and **TP** handles: **drag SL to set the stop loss, drag TP to set the target**. Drag either line again to move it; the × removes it. You can also type both in the Positions table.
- Waiting orders are lines too: drag to change the price. **Change** in the Orders table does the same with numbers, and changes the lots.

If an earlier session is not stored, the chart names it ("Not stored: …") instead of joining the candles silently.`,
        },
        {
            id: 'orders',
            title: 'How orders fill',
            md: `The practice broker does what a real one does.

- **Market:** a buy fills at the ask, a sell at the bid. An order larger than what is quoted gets a worse price. It is refused when the contract has not traded for a while and no quote was recorded, because nobody could have had that price.
- **Limit:** waits, and fills at its own price once the market trades through it, a share of the traded units at a time. Touching the price is not enough.
- **Stop:** exchanges take no stop-loss-market order on options, so a stop is a trigger with a limit. It usually fills a little past its trigger. If the price jumps past the limit it is **not filled**, as in real trading.
- Inside one 5-second step the order of prices is not known, so the worse case is taken: the stop before the target.
- **Margin** is checked before every order that opens something, with the same rule the backtests use. **Lots, taxes, exchange fees, the largest order size and the expiry days** are those of that date.
- **Intraday** positions are closed for you before the market closes. **Overnight** ones can be carried. An option held to its expiry settles against the index's official close.
- Index futures are shown, not traded. Commodity futures can be traded.`,
        },
        {
            id: 'real',
            title: 'How real the prices are',
            md: `| Mark | Days | What you see |
|---|---|---|
| Every tick | from 2 November 2026 | every trade, with the real bid, ask and sizes near the money |
| 5 seconds + real quotes | from 15 September 2026 | every 5 seconds of trading; the real gap between bid and ask, read about once a minute |
| 5 seconds | from October 2018 | every 5 seconds of trading; the gap between bid and ask is estimated from days on which it was measured |
| Once a minute | newest commodity days | one price a minute, until the 5-second prices are stored about two weeks later |

The best source is chosen for every contract and every moment by itself. The mark beside the date opens the day's own notes: what was recorded, what was worked out, and what is missing.

- **The index itself** was stored every 5 seconds only from 16 November 2026. On older days its line is worked out from its options: a call and a put of one strike together say where the index stands. It is usually within a few points, and the day's note says how close.
- **BANKEX** options have hardly traded since November 2024. Choose 2023 or 2024 for it.
- Only the best bid and ask were ever recorded, not the five levels of a live screen.
- Margin is a rule fitted to real broker quotes, so it can differ a little from what your broker would have asked.`,
        },
        {
            id: 'ai-trader',
            title: 'The AI trader',
            md: `A small learning program that practises past days by itself, on this computer, for as long as you leave it on. Open **Replay Trading → AI trader** and press **Start practising**. It goes on after a restart until you press **Pause**.

It uses the same prices, fills, charges and margin as your own practice. It **never places a real order** and never changes a deployment, and it does not run on the server that trades real money.

**How it learns.** Every 10 minutes of a past day it looks at what the charts show: the move so far, volatility, time to expiry, the last days and more. Then it tries every way to trade from that moment on, and notes what each one made after charges. From those notes it learns three things:

- **What to trade, and when to wait.** Buying a call or a put, selling one, or selling both: at the money or further out, on the nearest expiry or the one after it, with or without a bought option as protection.
- **How large.** On moments when it expects a much bigger move than the options price in, it sells fewer lots.
- **When to close early.** At every decision it asks itself whether its open trade is still worth holding. It acts on that only when doing so clearly paid on days it had left out while learning.

A new **brain** is grown each time it has practised 50% more days.

**How you know whether it is any good.** It is only ever judged on days it never learned from:

- **The newest 12 months** are kept from it completely.
- **The long exam** goes back over every earlier year. Each year is traded by a brain that knew only the days before that year, just as you would have had to trade it then. That makes about 1,500 days, enough to tell skill from luck much better than one year can.

The page compares both with 200 traders who only guess, with the simplest habit (the same trade at the same time every day) and with doing nothing. **What its other two skills add** shows the same days without the smaller size and without closing early.

| It says | It means |
|---|---|
| Too early | fewer than 60 exam days so far |
| Could be luck | it makes money in the exam, but chance could do the same |
| Better than guessing | even the careful end of the range is a profit, and hardly any guesser did as well |
| Does not pay | it loses in the exam |
| Waits | it found nothing that pays after charges, so it does not trade |

A good exam is still a past result with practice fills. It is a reason to look closer, not to trade it with real money. And each time you change its settings because of the exam and look again, a good exam is worth a little less.

**Watch its days.** Press **Watch** beside a day: it opens in the replay, and the strip on top says at every decision what it saw, what it expected and why it traded, waited, held or closed. **To its next trade** jumps ahead. **Take over** hands you the day from that moment, with its open position. At the close you see what it made without you.

**Why it is fast, and what slows it.** A day has to be read from the database once. After that it stays on this computer, and practising it again takes a fraction of a second, whatever you change. So the first round over all days is slow and every later one is quick. Several days are read at once, and as many are practised at once as this computer can spare; both numbers are settings.

**When it waits** the page says why and until when. While the market is open it reads no new day, because the days come from the database the live platform trades on. It also waits while an optimizer runs here.

**Settings** (admins): the markets it practises, the ways it may trade with their strikes, protection, stops and targets, its account and lots, the exam, how it learns, and how much of this computer it uses. After you change the ways to trade it practises its days again, because what it learned was about other trades. **Start over** forgets everything about one market.`,
        },
        {
            id: 'settings',
            title: 'Settings',
            md: `Open them with the sliders button. Each one shows its value, whether it is the default or yours, and can be put back.

- **Practice account:** the capital, brokerage per order, the lots and product a new ticket starts with, a stop loss and target placed with every entry, and when Intraday positions are closed.
- **How orders fill:** whether large orders pay for depth, how much of the traded units a waiting order can get, how old a price may be, and how far a stop order's limit sits past its trigger.
- **Replay:** the start time and speed offered, pause when a waiting order fills, ask before every order, hide the date, and second-by-second movement on recorded days.
- **Charts and option chain:** how many earlier sessions the charts load and how many strikes the chain shows.
- **This server** (admins): the disk used for prepared days, how many are prepared at once, and a button to forget them all.

Lots, margin, charges and session times are facts of the market on that day. They are shown, never set.`,
        },
    ],
};
