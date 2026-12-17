import { API_URL } from '../../config/api.js';
import { istDateTime } from '../viz/tokens';

// The pieces of Settings → Broker accounts that are not components (BrokerAccounts.jsx).

// this server's own address — what a Fyers app's redirect URL should be (GET / takes the auth_code)
export const serverAddress = () => String(API_URL || '').replace(/\/api\/?$/, '/');

export const FIELDS = [
    { key: 'label', label: 'Name', help: 'Your name for this account, e.g. "Main" or "Family".' },
    { key: 'clientId', label: 'Fyers client ID', help: 'The ID you log in to Fyers with, e.g. XY12345.' },
    { key: 'appId', label: 'App ID', help: 'From the Fyers API dashboard (myapi.fyers.in), e.g. ABCD1234EF-100.' },
    { key: 'secretKey', label: 'Secret key', help: 'The app\'s secret, shown next to its App ID.', secret: true },
    { key: 'redirectUrl', label: 'Redirect URL', help: 'Exactly the redirect URL set on that Fyers app. For this server it is the address shown below.' },
    { key: 'pin', label: 'PIN', help: 'Your 4-digit Fyers login PIN.', secret: true, inputMode: 'numeric' },
    { key: 'totpKey', label: 'TOTP key', help: 'The text key Fyers shows when you turn on External 2FA TOTP (letters and digits) — not a 6-digit code.', secret: true },
];

/** What the card says about an account's session. */
export function sessionLine(account, session) {
    if (account.active && session) {
        if (session.authenticated && !session.tokenExpired) {
            return { tone: 'good', text: session.tokenExpiresAt ? `Logged in — token valid until ${istDateTime(session.tokenExpiresAt)}` : 'Logged in' };
        }
        return { tone: 'critical', text: session.tokenExpired ? 'Token expired — log in again' : 'Not logged in' };
    }
    if (account.token && !account.token.expired && account.token.expiresAt) {
        return { tone: 'neutral', text: account.active ? `Saved token valid until ${istDateTime(account.token.expiresAt)}` : `Logged in for downloads — token valid until ${istDateTime(account.token.expiresAt)}` };
    }
    if (!account.active) return { tone: 'muted', text: 'Used for downloads once logged in' };
    return { tone: 'muted', text: 'Not in use' };
}


/**
 * The Fyers plan of a saved account, as the download pool knows it (GET /api/data/fyers-accounts, 18-Dec-2026):
 * the pool row whose sources include this account on this server. `plan` is what the pool paces it at — Prime only
 * once Fyers has proven it (more than 10 expired-intraday requests served in a day); `declaredPlan` is what was
 * marked on the Data Manager page. null = the pool does not list this account (nothing to show).
 */
export function planLine(account, poolRows) {
    const row = (poolRows || []).find((r) => (r.sources || []).some((s) => s.origin === 'this stack' && s.label === account.label && (!s.appId || !account.appId || s.appId === account.appId)));
    if (!row) return null;
    const today = row.today || {};
    const used = Number(today.requests) || 0;
    const pace = Number(row.pacePerMin) > 0 ? `paced at ${row.pacePerMin}/min` : 'not downloading now';
    const tail = [pace, `${used.toLocaleString('en-IN')} request${used === 1 ? '' : 's'} today`, today.retired ? `stopped for today: ${today.retired}` : null].filter(Boolean).join(' · ');
    if (row.plan === 'prime') return { tone: 'good', chip: 'Prime', text: `FYERS Prime — ${tail}`, title: 'Fyers serves this account at Prime limits (proven by its replies)' };
    if (row.declaredPlan === 'prime') return { tone: 'warning', chip: 'Prime — not proven yet', text: `Marked Prime, paced as Standard until Fyers serves it more than 10 expired-intraday requests in a day — ${tail}`, title: 'Marked Prime on the Data Manager page; Fyers has not served it at Prime limits yet' };
    return { tone: 'muted', chip: 'Standard plan', text: `Standard — ${tail}`, title: 'Set the plan on Data Manager → Fyers accounts for downloads' };
}
