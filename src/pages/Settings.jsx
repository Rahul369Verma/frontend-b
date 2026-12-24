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
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (!isAdmin) return;
    const authCode = searchParams.get('auth_code');
    if (authCode) {
      handleAuthCallback(authCode);
    } else {
      fetchConfig();
    }
  }, [searchParams, isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAuthCallback = async (code) => {
    setLoading(true);
    setMessage({ type: 'info', text: 'Processing Fyers Login...' });
    try {
      await axios.post(`${API_URL}/auth/fyers/callback`, { auth_code: code });
      setMessage({ type: 'success', text: 'Fyers Login Successful!' });
      // Remove auth_code from URL without reloading
      setSearchParams({});
      fetchConfig();
    } catch (err) {
      console.error("Auth Error", err);
      setMessage({ type: 'error', text: 'Fyers Login Failed: ' + (err.response?.data?.error || err.message) });
    } finally {
      setLoading(false);
    }
  };

  const fetchConfig = async () => {
    setLoading(true);
    try {
      // In a real app, we'd fetch this from backend. 
      // For now, we'll mock or fetch status.
      const res = await axios.get(`${API_URL}/engine/status`);
      const data = res.data;
      // Flatten strategy_params for easier access
      if (data.strategy_params) {
        Object.assign(data, data.strategy_params);
      }
      setConfig(data);
    } catch (err) {
      console.error("Failed to fetch config", err);
      setMessage({ type: 'error', text: 'Failed to load settings. Backend might be down.' });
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
    } catch {
      setMessage({ type: 'error', text: 'Failed to send notification.' });
    } finally {
      setLoading(false);
    }
  };

  // ── AI Web Cookies state ─────────────────────────────────────────────
  // Global single-source-of-truth for Claude.ai + Gemini web-session cookies.
  // Replaces the per-strategy copies that used to live in SymbolConfig.params.
  // Browser never receives raw saved values back — only metadata (set/last4/updatedAt).
  const [cookieMeta, setCookieMeta] = useState(null);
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
    } catch (err) {
      console.error('Failed to fetch cookie metadata', err);
    }
  };

  useEffect(() => { if (isAdmin) fetchCookieMeta(); }, [isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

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
                <div className="p-4 bg-slate-900/50 rounded-lg border border-line flex items-center justify-between">
                     <div>
                        <h3 className="text-fg font-medium">Live Data Source <DocLink to="settings#data-source" /></h3>
                        <p className="text-sm text-fg-4">Select the price source for analysis (Spot vs Futures).</p>
                     </div>
                     <select 
                        value={config?.dataSource || 'SPOT'}
                        onChange={async (e) => {
                             try {
                                 const newVal = e.target.value;
                                 await axios.post(`${API_URL}/settings`, { dataSource: newVal }); // Ensure /settings endpoint handles partial updates
                                 setConfig(prev => ({ ...prev, dataSource: newVal }));
                                 setMessage({ type: 'success', text: `Data Source set to ${newVal}` });
                             } catch {
                                 setMessage({ type: 'error', text: 'Failed to update Data Source' });
                             }
                        }}
                        className="bg-slate-800 text-fg border border-line-2 rounded px-3 py-2 focus:outline-none focus:border-primary"
                     >
                        <option value="SPOT">Spot Price (Index)</option>
                        <option value="FUTURES">Futures Price (Current Month)</option>
                     </select>
                </div>
                <div className="p-4 bg-slate-900/50 rounded-lg border border-line flex items-center justify-between">
                     <div>
                        <h3 className="text-fg font-medium">Max Daily Loss (₹) <DocLink to="settings#risk-limits" /></h3>
                        <p className="text-sm text-fg-4">Circuit breaker: blocks new entries when daily loss hits this limit.</p>
                     </div>
                     <div className="flex items-center gap-2">
                        <span className="text-fg-4 text-sm">₹</span>
                        <input
                           type="number"
                           min="0"
                           step="100"
                           value={config?.max_daily_loss ?? 2000}
                           onChange={(e) => setConfig(prev => ({ ...prev, max_daily_loss: Number(e.target.value) }))}
                           onBlur={async (e) => {
                              try {
                                 const newVal = Number(e.target.value);
                                 await axios.post(`${API_URL}/settings`, { max_daily_loss: newVal });
                                 setMessage({ type: 'success', text: `Max Daily Loss set to ₹${newVal}` });
                              } catch {
                                 setMessage({ type: 'error', text: 'Failed to update Max Daily Loss' });
                              }
                           }}
                           className="w-28 bg-slate-800 text-fg border border-line-2 rounded px-3 py-2 focus:outline-none focus:border-primary text-right"
                        />
                     </div>
                </div>
                <div className="p-4 bg-slate-900/50 rounded-lg border border-line flex items-center justify-between">
                     <div>
                        <h3 className="text-fg font-medium">Max trades per day <DocLink to="settings#risk-limits" /></h3>
                        <p className="text-sm text-fg-4">New single-leg entries allowed per day across all deployments, PAPER included. 0 = no cap.</p>
                     </div>
                     <input
                        type="number"
                        min="0"
                        step="1"
                        value={config?.max_trades_per_day ?? 0}
                        onChange={(e) => setConfig(prev => ({ ...prev, max_trades_per_day: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))}
                        onBlur={async (e) => {
                           const newVal = Math.max(0, Math.floor(Number(e.target.value) || 0));
                           try {
                              const r = await axios.post(`${API_URL}/settings`, { max_trades_per_day: newVal });
                              // Show what the server SAVED: a server without the field in its schema drops it silently.
                              const saved = Number(r.data?.settings?.max_trades_per_day ?? NaN);
                              if (saved !== newVal) {
                                 setMessage({ type: 'error', text: `The server did not save Max trades per day (it still has ${Number.isFinite(saved) ? saved : 'nothing'}). Update the backend.` });
                                 return;
                              }
                              setMessage({ type: 'success', text: newVal > 0 ? `Max trades per day set to ${newVal}` : 'Max trades per day: no cap' });
                           } catch {
                              setMessage({ type: 'error', text: 'Failed to update Max trades per day' });
                           }
                        }}
                        className="w-28 bg-slate-800 text-fg border border-line-2 rounded px-3 py-2 focus:outline-none focus:border-primary text-right"
                     />
                </div>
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
                <div className="grid gap-4 p-4 bg-slate-900/50 rounded-lg border border-line">
                   <div>
                    <label className="block text-sm font-medium text-fg-4 mb-1">API Key</label>
                    <div className="font-mono text-fg bg-slate-800 p-2 rounded border border-line">
                      MbQS****
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-2">
                    <div className={`w-3 h-3 rounded-full ${config?.angel_connected ? 'bg-green-500' : 'bg-red-500'}`}></div>
                    <span className="text-sm text-fg-3">
                      {config?.angel_connected ? 'Connected' : 'Disconnected'}
                    </span>
                  </div>
                </div>
              </div>

              <hr className="border-line" />

              {/* MCX Section */}
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-fg flex items-center gap-2">
                  <div className="w-2 h-8 bg-yellow-500 rounded-full"></div>
                  Commodities (MCX)
                  <DocLink to="settings#mcx" />
                </h2>
                <div className="p-4 bg-slate-900/50 rounded-lg border border-line flex items-center justify-between">
                  <div>
                    <h3 className="text-fg font-medium">Enable MCX Trading</h3>
                    <p className="text-sm text-fg-4">Allow the bot to trade Gold, Silver, and Crude Oil Futures.</p>
                  </div>
                  
                  <button 
                    onClick={async () => {
                      try {
                        const newValue = !config?.mcx_enabled;
                        await axios.post(`${API_URL}/settings`, { mcx_enabled: newValue }); // Fixed endpoint
                        setConfig(prev => ({ ...prev, mcx_enabled: newValue }));
                        setMessage({ type: 'success', text: `MCX Trading ${newValue ? 'Enabled' : 'Disabled'}` });
                      } catch (err) {
                        console.error("MCX Toggle Error:", err);
                        setMessage({ type: 'error', text: 'Failed to update setting' });
                      }
                    }}
                    className={`relative w-14 h-7 rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
                      config?.mcx_enabled ? 'bg-green-500' : 'bg-slate-700'
                    }`}
                  >
                    {/* The knob stays white (knobs are white in light UIs too) but needs the
                        gray-300 hairline that the app's <input peer> switches carry: without it
                        the face is only 1.3-1.8:1 against the off-track on the light themes.
                        With it, the ring does the delineating there (4.4-6.3:1) and the face
                        does it on the dark themes (7.5-10.4:1). */}
                    <span
                      className={`block w-5 h-5 bg-white border border-gray-300 rounded-full shadow transform transition-transform duration-200 ease-in-out ${
                        config?.mcx_enabled ? 'translate-x-8' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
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
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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
              </div>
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
