// Docs: Settings (/settings) — broker keys, the daily loss limit, AI cookies and notifications.
export default {
    id: 'settings',
    title: 'Settings',
    route: '/settings',
    summary: 'App-wide configuration: where live prices come from, the daily loss limit that protects the account, the broker connections (Fyers, Angel One), MCX trading, the AI login cookies and Telegram notifications; your own account; and (admins) who can sign in. Five tabs for an admin: API Configuration, AI Web Cookies, Notifications, My account and Users. Everyone else sees My account only.',
    sections: [
        {
            id: 'data-source',
            title: 'Live data source',
            where: 'API Configuration tab → General Configuration',
            md: `Where the engine reads the market price for its analysis:

- **Spot Price (Index)** — the index value itself (for example NIFTY 50). An index cannot be traded, so it carries no volume.
- **Futures Price (Current Month)** — the near-month future, which tracks the index closely and does carry volume (useful for volume-based strategies).

The default is **Futures**. A symbol can have its own source, which goes first; the page lists those.

Options are always bought and sold as options; this only changes what the strategies *look at*.`,
        },
        {
            id: 'risk-limits',
            title: 'Max Daily Loss — the account circuit breaker',
            where: 'API Configuration tab → General Configuration',
            md: `If the day's loss reaches this amount (closed trades **plus** the current loss on open ones), the engine **halts**: it blocks every new entry, for single-option *and* multi-leg deployments. Positions already open still exit normally on their stop, target or time.

- A halt set by this limit **lifts by itself at the start of the next trading day**.
- A halt you set yourself (the kill switch) does **not** lift by itself — you must resume it.
- Set it to the most you are willing to lose in one day. Too small and one bad morning stops trading; too large and it protects nothing.
- The loss it counts is the **single-option** deployments' loss, **PAPER trades included**. The halt it sets still blocks multi-leg entries, so many PAPER single-option strategies can stop LIVE multi-leg books from entering. On 13-Dec-2026, with 32 PAPER single-option deployments, it was raised to ₹1 crore (effectively off).
- 0 is refused, because it would not turn the limit off (the engine would use ₹2,000). Use a very large number instead.

**Max trades per day** caps new single-option entries per day, across all deployments, PAPER included. **0 = no cap.** Multi-leg deployments do not count toward it.

> **Note:** Each deployment can also have its own limits; this one covers the whole account. Account-wide exposure limits (premium at risk, short volatility) live on [Portfolio Risk → Limits](risk#limits).`,
        },
        {
            id: 'fyers',
            title: 'Fyers broker accounts',
            where: 'API Configuration tab → Fyers broker accounts',
            md: `**Fyers** is the broker the app trades and reads prices through. Its logins are set up **here only**. They are saved in the app's database, never in configuration files, and nothing falls back to those files.

You can save several accounts (for example your own and a family member's). **One is active**, and the whole app uses it for prices, option chains and orders.

**What each account needs**
- **Name**: your own label.
- **Fyers client ID**: the ID you log in to Fyers with.
- **App ID** and **Secret key**: from the Fyers API dashboard (myapi.fyers.in) → your app.
- **Redirect URL**: exactly the one set on that Fyers app. For this app it is the server's own address, which the form shows.
- **PIN**: the 4-digit Fyers login PIN.
- **TOTP key**: the text key Fyers shows when you turn on *External 2FA TOTP*. It is not a 6-digit code.

The secret key, PIN and TOTP key are **encrypted on the server** and are never shown again. To change one, type the new value. A field left empty keeps the saved value.

**Steps to add an account**
1. In the Fyers API dashboard, create an app with this server's address as its redirect URL. Copy the App ID and Secret key.
2. Turn on External 2FA TOTP in the Fyers account's security settings and copy the text key (add it to your authenticator app too).
3. Whitelist the server's IP address on the Fyers app. Without that, Fyers refuses every order.
4. Press **Add Fyers account**, fill every field and save. The first account becomes active and logs in at once. Its card shows whether the login worked, and if not, which step failed.

**Logging in.** A Fyers token lasts one day. The app logs in by itself with the saved PIN and TOTP key whenever the token is missing or expired. **Log in now** does it on demand (10–15 seconds). **Browser login** uses the Fyers website instead.

**Switching accounts.** Press **Make active** on another account. The data feed and every order move to it within seconds. This is **refused while a LIVE position is open**, because that position's orders and stop-loss belong to the account that opened it. Close it first. Deleting the active account has the same rule.

**Downloads only.** Tick it on an account someone else also uses (a relative's account, for example). The platform never makes it active, so it never trades or reads prices on it. Downloads use 90% of its per-minute limit and of its daily cap; they pause at its first per-minute refusal and stop for the day at the second. Give it **its own API app**: if that person logs in through the same app, each of this server's daily logins logs them out.

**Plan.** Each card shows the account's Fyers plan as the download pool knows it: **Prime** once Fyers has served it at Prime limits, **Prime — not proven yet** when it was marked Prime on the Data Manager page but Fyers has not shown it yet, otherwise **Standard plan**. The Plan line adds its download pace and today's requests. Set the plan on Data Manager → Fyers accounts for downloads.

**Accounts that are not active: downloads only.** A saved account that is not active never trades and never feeds prices. Research downloads use it, spreading their requests over every connected account (see [What data we have](data-manager#inventory)). Press **Log in for downloads** to log it in now; downloads also log it in once a day by themselves. The platform's session stays on the active account.

> **Warning:** Fyers keeps **one session per account per app**. Two servers (production, a dev machine, the optimizer box) logged in through the same app keep logging each other out. The same Fyers account can serve two servers if each has **its own API app**: create a second app on that account and save it on the second server. A dev server never logs in the app production trades on (production logs in only its active account). It borrows production's token, read-only, for downloads. Downloads run only on production, after market hours (weekdays 15:50–08:30 IST, all weekend) and while no LIVE position is open. The trading account downloads only from midnight and keeps its day's cap for its trades. You can switch any account off in [What data we have](data-manager#inventory). Live orders also need the server's IP address whitelisted in the Fyers dashboard. A successful [broker drill](go-live#drills) proves everything works.`,
        },
        {
            id: 'angel',
            title: 'Angel One settings',
            md: `An optional second source of **historical candles**, asked only when a backtest or a training picks Angel One. Every order goes through Fyers. The card says whether this server holds a login for it. The login itself is kept in the server's environment file, and there is no permanent connection to show.`,
        },
        {
            id: 'mcx',
            title: 'Commodities (MCX)',
            md: `**Enable MCX Trading** allows single-option deployments on commodity futures such as Gold, Silver and Crude Oil to trade. It is **off** by default, and a deployment with its own mcx_enabled setting follows that one. After you turn it on, their live prices start streaming when the engine next starts. MCX trades much longer hours than NSE (into the night), has different lot sizes and margins (see [Market Rules](market-rules)), and its contracts are named by expiry month.`,
        },
        {
            id: 'ai-cookies',
            title: 'AI Web Cookies',
            md: `The AI confirmation and review features talk to Claude and Gemini through their websites, using your logged-in session. Paste the cookie values from your browser (**Claude sessionKey** and **org_id**; Gemini **__Secure-1PSID**, **__Secure-1PSIDTS** and optionally **__Secure-1PSIDCC**) and press **Save Cookies**. Cookies expire; when the AI starts failing, refresh them.

> **Warning:** These values are logins. Anyone who has them can use your AI accounts — never share them or paste them anywhere else.`,
        },
        {
            id: 'notifications',
            title: 'Notifications',
            md: `The app sends Telegram messages for entries, exits, halts, errors and alerts. **Send Test Notification** sends a test message so you can check the Telegram bot is connected.`,
        },
        {
            id: 'account',
            title: 'My account',
            where: 'My account tab (every user has it)',
            md: `Your own account, whatever your role:

- **You**: your name, username and role, and when you last signed in.
- **Password**: type your current password and the new one twice. The shortest password allowed is an admin's setting (**Shortest password**, default 10 characters), and it may not contain your username. Changing it ends your other sessions; this one stays signed in.
- **Telegram**: your own chat id, and **Send a test** to check it arrives. Until per-user messages are switched on, the platform's messages still go to the platform's chat.
- **Sessions**: **End my other sessions** signs you out everywhere else (a computer you no longer use, or a password someone may know).

A new account, or one an admin gave a new password, must choose its own password at the first sign-in before anything else opens.`,
        },
        {
            id: 'users',
            title: 'Users and access',
            where: 'Users tab (admins)',
            md: `Several people can use the platform, each with their own sign-in. **Each user sees and runs only their own** multi-leg strategies, deployments, trades and results.

**Roles**
- **Admin**: everything, including other users, broker accounts, settings, research runs and LIVE trading.
- **Trader**: their own multi-leg strategies and deployments on **PAPER**, Results and Compare for their own, the Builder and Backtest, and the market pages (Charts, Market rules, Docs). Research runs (Optimizer, Scan, Auto, Research), single-option deployments, the Dashboard and the LIVE broker side are admins' for now.
- **Viewer**: reads only: their own records, or the user an admin sets them to view.

**Whose records the pages show.** An admin has a **Mine / Everyone** switch under their name in the sidebar. Mine shows their own records (and everything saved before users existed, which is the owner's). Everyone shows every user's. The choice is remembered in the browser; switching reloads the page so every panel shows the same choice.

**LIVE money.** Orders go through the platform's broker account, which is the **owner's**. So only the owner's deployments can be made LIVE: Go-Live refuses another user's deployment with the reason, and both engines refuse a LIVE entry for it again. Exits are never refused. Each user trading LIVE through their own broker account is a later step.

**Books.** One user's PAPER structures never take another's slots or loss room: each user's deployments of one mode (PAPER or LIVE) are one book.

**What an admin can do here**
- **New user**: username (cannot change later), name, role and a first password. They choose their own at the first sign-in.
- **Edit**: name, role, the user a viewer views, Telegram chat. The owner's role cannot change, and you cannot change your own.
- **Password**: a new password for them; their sessions end and they choose their own at the next sign-in.
- **Sign out everywhere**, **What they changed** (every change they made in the last 180 days).
- **Disable** (with a reason they and other admins see): they are signed out at once and cannot sign in. Their deployments are **not** stopped: nothing is stopped automatically. Stop them on Multi-Leg if they should not run. **Enable** lets them in again.
- **Delete**: only a user who owns nothing. Anyone else is refused; disable them instead, so their records keep an owner.

**Sign-in settings.** Each shows its value, whether it is the default or yours, and its limits; the server refuses a value outside them. **Use default** removes your value.
- **Session length** (default 4 days, 1–30).
- **Failed sign-ins allowed a minute** (default 5, 3–20), per address and per username, then a **lock** (default 5 minutes, 1–60).
- **Shortest password** (default 10, 8–64). Existing passwords keep working.
- **Server password signs in as the owner** (default on): signing in with no username and the server's LOGIN_PASSWORD is the owner, the way everyone signed in before users existed. Turned off, only the owner's own password works; the server refuses to turn it off while the owner has no password of their own.

> **Note:** On a server with sign-in off (no LOGIN_PASSWORD, as on a developer's computer), everyone who opens it is the owner.`,
        },
    ],
};
