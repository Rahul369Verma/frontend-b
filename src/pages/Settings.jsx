import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { Key, Bell, RefreshCw, Trash2, CheckCircle, AlertTriangle, Cookie, Save, Settings as SettingsIcon, UserRound, Users } from 'lucide-react';
import { PageHeader, Tabs } from '../components/viz/primitives';
import { istDateTime } from '../components/viz/tokens';
import { API_URL } from '../config/api.js';
import DocLink from '../components/DocLink.jsx';
import BrokerAccounts from '../components/settings/BrokerAccounts.jsx';
import MyAccount from '../components/settings/MyAccount.jsx';
import UsersPanel from '../components/settings/UsersPanel.jsx';
import { GeneralSettings, McxSetting, AngelStatus } from '../components/settings/AccountSettings.jsx';
import { useAccountSettings } from '../components/settings/useAccountSettings.js';
import { useAuthMaybe } from '../context/authState.js';

const ADMIN_TABS = ['api', 'cookies', 'notifications', 'account', 'users'];


export default function Settings() {
  // multi-user: an admin has every tab; anyone else only their own account (the others are the platform's)
  const auth = useAuthMaybe();
  const isAdmin = auth ? auth.isAdmin : true;
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => {
    const want = searchParams.get('tab');
    if (!isAdmin) return 'account';
    return ADMIN_TABS.includes(want) ? want : 'api';
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const account = useAccountSettings(isAdmin, setMessage);

  useEffect(() => {
    if (!isAdmin) return;
    const authCode = searchParams.get('auth_code');
    if (authCode) handleAuthCallback(authCode);
  }, [searchParams, isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAuthCallback = async (code) => {
    setLoading(true);
    setMessage({ type: 'info', text: 'Processing Fyers Login...' });
    try {
      await axios.post(`${API_URL}/auth/fyers/callback`, { auth_code: code });
      setMessage({ type: 'success', text: 'Fyers Login Successful!' });
      // Remove auth_code from URL without reloading
      setSearchParams({});
    } catch (err) {
      console.error("Auth Error", err);
      setMessage({ type: 'error', text: 'Fyers Login Failed: ' + (err.response?.data?.error || err.message) });
    } finally {
      setLoading(false);
    }
  };

  const handleTestNotification = async () => {
    setLoading(true);
    setMessage(null);
    try {
      await axios.post(`${API_URL}/notifications/test`);
      setMessage({ type: 'success', text: 'Test notification sent!' });
    } catch (err) {
      setMessage({ type: 'error', text: 'The test notification was not sent: ' + (err.response?.data?.error || err.message) });
    } finally {
      setLoading(false);
    }
  };

  // ── AI Web Cookies state ─────────────────────────────────────────────
  // Global single-source-of-truth for Claude.ai + Gemini web-session cookies.
  // Replaces the per-strategy copies that used to live in SymbolConfig.params.
  // Browser never receives raw saved values back — only metadata (set/last4/updatedAt).
  const [cookieMeta, setCookieMeta] = useState(null);
  const [cookieErr, setCookieErr] = useState(null);
  const [cookieDraft, setCookieDraft] = useState({
    claude_web_session_key: '',
    claude_web_org_id: '',
    gemini_web_psid: '',
    gemini_web_psidts: '',
    gemini_web_psidcc: '',
  });
  const [cookieSaving, setCookieSaving] = useState(false);

  const fetchCookieMeta = async () => {
    try {
      const r = await axios.get(`${API_URL}/settings/ai-cookies`);
      setCookieMeta(r.data);
      setCookieErr(null);
    } catch (err) {
      setCookieErr(err.response?.data?.error || err.message);
    }
  };

  useEffect(() => { if (isAdmin) fetchCookieMeta(); }, [isAdmin]);

  const handleSaveCookies = async () => {
    // Only send fields the user actually filled in this session — empty = "leave alone".
    const payload = {};
    for (const k of Object.keys(cookieDraft)) {
      if (cookieDraft[k] && cookieDraft[k].trim()) payload[k] = cookieDraft[k].trim();
    }
    if (Object.keys(payload).length === 0) {
      setMessage({ type: 'error', text: 'Nothing to save — paste at least one cookie value.' });
      return;
    }
    setCookieSaving(true);
    setMessage(null);
    try {
      const r = await axios.put(`${API_URL}/settings/ai-cookies`, payload);
      setMessage({
        type: 'success',
        text: `Cookies saved. Wiped ${r.data?.wiped_strategy_copies ?? 0} stale per-strategy copies.`,
      });
      setCookieDraft({ claude_web_session_key: '', claude_web_org_id: '', gemini_web_psid: '', gemini_web_psidts: '', gemini_web_psidcc: '' });
      fetchCookieMeta();
    } catch (err) {
      setMessage({ type: 'error', text: 'Save failed: ' + (err.response?.data?.error || err.message) });
    } finally {
      setCookieSaving(false);
    }
  };

  const tabs = isAdmin ? [
    { id: 'api', label: 'API Configuration', icon: Key },
    { id: 'cookies', label: 'AI Web Cookies', icon: Cookie },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'account', label: 'My account', icon: UserRound },
    { id: 'users', label: 'Users', icon: Users },
  ] : [
    { id: 'account', label: 'My account', icon: UserRound },
  ];

  return (
    <div className="p-6 space-y-6 max-w-4xl mx-auto">
      <PageHeader docs="settings" icon={SettingsIcon} title="Settings" subtitle={isAdmin ? 'Broker keys, AI web cookies, notifications, your account and users.' : 'Your account: password, Telegram and sessions.'} />

      {message && (
        <div className={`p-4 rounded-lg flex items-center gap-2 ${
          message.type === 'success' ? 'bg-green-500/10 text-success border border-green-500/20' :
          message.type === 'info'    ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' :
                                       'bg-red-500/10 text-danger border border-red-500/20'
        }`}>
          {message.type === 'success' ? <CheckCircle className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
          {message.text}
        </div>
      )}

      <div className="bg-surface rounded-xl border border-line overflow-hidden">
        <Tabs className="px-2 pt-1" ariaLabel="Settings sections" tabs={tabs} value={activeTab} onChange={setActiveTab} />

        <div className="p-8">
          {activeTab === 'api' && (
            <div className="space-y-8">
              {/* General Configuration */}
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-fg flex items-center gap-2">
                   <div className="w-2 h-8 bg-purple-500 rounded-full"></div>
                   General Configuration
                   <DocLink to="settings#data-source" />
                </h2>
                <GeneralSettings a={account} />
              </div>

              <hr className="border-line" />

              {/* Fyers: accounts saved in the database (never env), one active */}
              <BrokerAccounts onMessage={setMessage} />

              <hr className="border-line" />

              {/* Angel Section */}
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-fg flex items-center gap-2">
                  <div className="w-2 h-8 bg-orange-500 rounded-full"></div>
                  Angel One Settings
                  <DocLink to="settings#angel" />
                </h2>
                <AngelStatus a={account} />
              </div>

              <hr className="border-line" />

              {/* MCX Section */}
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-fg flex items-center gap-2">
                  <div className="w-2 h-8 bg-yellow-500 rounded-full"></div>
                  Commodities (MCX)
                  <DocLink to="settings#mcx" />
                </h2>
                <McxSetting a={account} />
              </div>
            </div>
          )}

          {activeTab === 'cookies' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-fg flex items-center gap-2">
                  <div className="w-2 h-8 bg-amber-500 rounded-full"></div>
                  AI Web Cookies (Global)
                  <DocLink to="settings#ai-cookies" />
                </h2>
                <p className="text-sm text-fg-4 mt-2">
                  Update Claude.ai and Gemini web-session cookies in ONE place. Every backtest
                  and every deployed live strategy reads from here — you no longer need to
                  paste cookies per-strategy. Saving wipes stale per-strategy copies automatically.
                </p>
              </div>

              {/* Current state summary */}
              {cookieErr && <div className="text-sm text-danger" role="alert">Which cookies are saved could not be read: {cookieErr} <button type="button" onClick={fetchCookieMeta} className="underline ml-1">Try again</button></div>}
              {!cookieMeta && !cookieErr && <div className="text-sm text-fg-5">Reading which cookies are saved…</div>}
              {cookieMeta && <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  { key: 'claude_web_session_key', label: 'Claude sessionKey', vendor: 'claude' },
                  { key: 'claude_web_org_id',      label: 'Claude org_id',     vendor: 'claude' },
                  { key: 'gemini_web_psid',        label: 'Gemini __Secure-1PSID',   vendor: 'gemini' },
                  { key: 'gemini_web_psidts',      label: 'Gemini __Secure-1PSIDTS', vendor: 'gemini' },
                  { key: 'gemini_web_psidcc',      label: 'Gemini __Secure-1PSIDCC (optional)', vendor: 'gemini' },
                ].map(({ key, label, vendor }) => {
                  const m = cookieMeta?.[key];
                  const isSet = !!m?.set;
                  const optional = key === 'claude_web_org_id' || key === 'gemini_web_psidcc';
                  return (
                    <div key={key} className={`p-3 rounded-lg border ${isSet ? 'border-line bg-slate-900/40' : optional ? 'border-line-0 bg-slate-900/20' : 'border-amber-500/30 bg-amber-500/5'}`}>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-fg-4 font-medium">{label}</span>
                        <span className={`text-3xs px-2 py-0.5 rounded-full ${isSet ? 'bg-green-500/20 text-success' : optional ? 'bg-slate-700 text-fg-4' : 'bg-amber-500/20 text-warning'}`}>
                          {isSet ? 'set' : optional ? 'optional' : '⚠ missing'}
                        </span>
                      </div>
                      <div className="font-mono text-sm text-fg mt-1">
                        {isSet ? <>…{m.last4} <span className="text-fg-5 text-xs">({vendor})</span></> : <span className="text-fg-5">—</span>}
                      </div>
                    </div>
                  );
                })}
              </div>}
              {cookieMeta?.updatedAt && (
                <div className="text-xs text-fg-5">
                  Last updated: {istDateTime(cookieMeta.updatedAt)}
                </div>
              )}

              <hr className="border-line" />

              {/* Edit form — paste in new values; leave blank to keep existing */}
              <div className="space-y-4">
                <h3 className="text-fg font-semibold">Update cookies</h3>
                <p className="text-xs text-fg-5">
                  Paste fresh values from <code className="text-fg-3">claude.ai</code> or
                  <code className="text-fg-3"> gemini.google.com</code> (DevTools → Application → Cookies).
                  Leave any field empty to keep its current saved value.
                </p>

                {/* Claude */}
                <div className="p-4 bg-slate-900/50 rounded-lg border border-line space-y-3">
                  <div className="text-warning font-medium text-sm">🟠 Claude.ai</div>
                  <div>
                    <label htmlFor="settings-sessionkey-1" className="block text-xs text-fg-4 mb-1">sessionKey</label>
                    <input id="settings-sessionkey-1"
                      type="text"
                      autoComplete="off"
                      value={cookieDraft.claude_web_session_key}
                      onChange={e => setCookieDraft({ ...cookieDraft, claude_web_session_key: e.target.value })}
                      placeholder="sk-ant-sid01-…"
                      className="w-full bg-slate-800 text-fg border border-line-2 rounded px-3 py-2 font-mono text-xs focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="settings-org-id-optional-auto-detecte-2" className="block text-xs text-fg-4 mb-1">org_id (optional — auto-detected if blank)</label>
                    <input id="settings-org-id-optional-auto-detecte-2"
                      type="text"
                      autoComplete="off"
                      value={cookieDraft.claude_web_org_id}
                      onChange={e => setCookieDraft({ ...cookieDraft, claude_web_org_id: e.target.value })}
                      placeholder="UUID, e.g. abcdef12-3456-…"
                      className="w-full bg-slate-800 text-fg border border-line-2 rounded px-3 py-2 font-mono text-xs focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                {/* Gemini */}
                <div className="p-4 bg-slate-900/50 rounded-lg border border-line space-y-3">
                  <div className="text-cyan-400 font-medium text-sm">🔵 Gemini (gemini.google.com)</div>
                  <div>
                    <label htmlFor="settings-secure-1psid-3" className="block text-xs text-fg-4 mb-1">__Secure-1PSID</label>
                    <input id="settings-secure-1psid-3"
                      type="text"
                      autoComplete="off"
                      value={cookieDraft.gemini_web_psid}
                      onChange={e => setCookieDraft({ ...cookieDraft, gemini_web_psid: e.target.value })}
                      placeholder="g.a000…"
                      className="w-full bg-slate-800 text-fg border border-line-2 rounded px-3 py-2 font-mono text-xs focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="settings-secure-1psidts-4" className="block text-xs text-fg-4 mb-1">__Secure-1PSIDTS</label>
                    <input id="settings-secure-1psidts-4"
                      type="text"
                      autoComplete="off"
                      value={cookieDraft.gemini_web_psidts}
                      onChange={e => setCookieDraft({ ...cookieDraft, gemini_web_psidts: e.target.value })}
                      placeholder="sidts-…"
                      className="w-full bg-slate-800 text-fg border border-line-2 rounded px-3 py-2 font-mono text-xs focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label htmlFor="settings-secure-1psidcc-optional-5" className="block text-xs text-fg-4 mb-1">__Secure-1PSIDCC (optional)</label>
                    <input id="settings-secure-1psidcc-optional-5"
                      type="text"
                      autoComplete="off"
                      value={cookieDraft.gemini_web_psidcc}
                      onChange={e => setCookieDraft({ ...cookieDraft, gemini_web_psidcc: e.target.value })}
                      placeholder="ABjs…"
                      className="w-full bg-slate-800 text-fg border border-line-2 rounded px-3 py-2 font-mono text-xs focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <button
                  onClick={handleSaveCookies}
                  disabled={cookieSaving}
                  className="bg-primary hover:bg-red-600 text-on-primary px-6 py-2 rounded-lg flex items-center gap-2 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {cookieSaving ? 'Saving…' : 'Save Cookies'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'account' && <MyAccount />}
          {activeTab === 'users' && isAdmin && <UsersPanel />}

          {activeTab === 'notifications' && (
             <div className="space-y-6">
                <h2 className="text-xl font-bold text-fg flex items-center gap-2">Telegram Notifications <DocLink to="settings#notifications" /></h2>
                <p className="text-sm text-fg-4">Which warnings go to Telegram, how often an open problem is repeated, and the AI health check now live on the <a href="/notifications#telegram" className="text-primary-ink hover:underline">Notifications page</a>.</p>
                <div className="p-4 bg-slate-900/50 rounded-lg border border-line space-y-4">
                    <p className="text-fg-4 text-sm">Send a test message to verify your Telegram bot integration.</p>
                    <button 
                        onClick={handleTestNotification}
                        disabled={loading}
                        className="bg-primary hover:bg-blue-600 text-on-primary px-4 py-2 rounded flex items-center gap-2 disabled:opacity-50"
                    >
                        <Bell className="w-4 h-4" /> 
                        {loading ? 'Sending...' : 'Send Test Notification'}
                    </button>
                </div>
             </div>
          )}
        </div>
      </div>
    </div>
  );
}
