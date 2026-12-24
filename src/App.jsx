import React, { useState, useEffect, useLayoutEffect, useRef, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, Navigate, useLocation, useNavigationType, matchPath } from 'react-router-dom';
import { LogOut, Palette, PanelLeftClose, PanelLeftOpen, Shield, Terminal, Lock } from 'lucide-react';
import LoginPage from './pages/LoginPage';
import { AuthProvider, useAuth } from './context/AuthContext';
import { GlobalProvider } from './context/GlobalContext';
import ThemeProvider from './theme/ThemeContext.jsx';
import ThemePanel from './theme/ThemePanel.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import ConfirmProvider from './components/ConfirmDialog.jsx';
import Toaster from './components/Toast.jsx';
import keepIfSame from './utils/keepIfSame.js';
import { pollInterval } from './hooks/usePolling.js';
import { ALL_ROUTES, NAV_ITEMS } from './config/nav.js';
import { useT } from './config/useT.js';
import { useConfirm } from './components/confirmContext.js';
import { assertMatchesServer } from './config/marketSession.js';
import { API_URL } from './config/api.js';
import NotificationBell from './components/notify/NotificationBell.jsx';
import PasswordChangeForm from './components/settings/PasswordChangeForm.jsx';
import { getScope, setScope } from './utils/scope.js';

/**
 * App shell — provider stack, sidebar rail and the route table.
 *
 * ── THREE THINGS THIS FILE NO LONGER OWNS ───────────────────────────────────
 *   1. the page list  -> src/config/nav.js     (NAV_ITEMS / ALL_ROUTES)
 *   2. the wording    -> src/config/strings.js (via t())
 *   3. the colours    -> src/theme/*           (semantic tokens only)
 *
 * The nav array and the <Route> table used to be two hand-maintained lists that
 * happened to agree; they are now the SAME array, so a rail link can no longer
 * point at a path with no route (which renders a blank <main> and reads as a
 * broken page rather than a missing route). Adding a page is one object in
 * nav.js — no edit here.
 *
 * ── WHY ThemeProvider IS THE OUTERMOST PROVIDER ─────────────────────────────
 * Above AuthProvider, deliberately. Everything AuthGate can render instead of
 * the app — the "checking session" splash and the whole LoginPage — has to be
 * themed too, and on a light theme an unthemed login screen is not a cosmetic
 * problem: it is white text on white. It also means the palette is resolved and
 * applied before any authenticated component mounts and starts painting.
 *
 * ── COLOUR RULE ─────────────────────────────────────────────────────────────
 * Semantic tokens only. The chrome in this file is the frame around all 12
 * themes, so a literal `slate-*` here is visible in ten of them.
 */

/** Keyboard-only ring, matching ThemePanel's. Mouse clicks leave no halo. */
const FOCUS = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/**
 * The rail's status light, driven by GET /api/health.
 *
 * It used to be a literal `bg-success animate-pulse` dot with a fixed "System
 * Online" label — green on every route, in every state, including with the
 * backend down. A health indicator that cannot report ill-health is worse than
 * none, because it actively asserts something false.
 *
 * /api/health already grades itself: `healthy` / `degraded` (an optional check
 * such as the broker is down) / `unhealthy` (a REQUIRED check such as Mongo is
 * down — it answers 503). A failed fetch is its own, worst state: the backend
 * is unreachable, which the old dot rendered as green.
 *
 * Polled, not socket-driven, because this is a 30s-granularity signal and a
 * dead socket is one of the things it has to be able to report.
 */
function useHealth(pollMs = 30000) {
    const [health, setHealth] = useState({
        dot: 'bg-fg-5', pulse: false, label: 'checking', detail: 'Checking backend health…',
    });
    const t = useT();

    useEffect(() => {
        let dead = false;
        const read = async () => {
            try {
                const res = await fetch(`${API_URL}/health`, { credentials: 'include' });
                const j = await res.json().catch(() => null);
                if (dead) return;
                const status = j && j.status;
                if (status === 'healthy') {
                    setHealth(prev => keepIfSame(prev, { dot: 'bg-success', pulse: true, label: t('sidebar.systemOnline'),
                        detail: 'All required checks passing' }));
                } else if (status === 'degraded') {
                    const which = (j.degraded || []).join(', ') || 'an optional check';
                    setHealth({ dot: 'bg-warning', pulse: true, label: t('sidebar.systemDegraded'),
                        detail: `Degraded — ${which} down (trading may still run)` });
                } else {
                    const which = (j && j.failed || []).join(', ') || 'a required check';
                    setHealth({ dot: 'bg-danger', pulse: true, label: t('sidebar.systemDown'),
                        detail: `Unhealthy — ${which} down` });
                }
            } catch {
                if (!dead) setHealth({ dot: 'bg-danger', pulse: true, label: t('sidebar.systemDown'),
                    detail: 'Could not reach the backend' });
            }
        };
        read();
        // pollInterval: pauses in hidden tabs, and skips a tick while the last
        // health read is still in flight (read is async → returns its promise).
        const stop = pollInterval(read, pollMs);
        return () => { dead = true; stop(); };
    }, [pollMs, t]);

    return health;
}

function Sidebar() {
  const t = useT();
  const location = useLocation();
  const health = useHealth();
  const { canPage, isAdmin } = useAuth();
  const isActive = (path) => location.pathname === path;
  // multi-user: the rail lists only the pages this user may open (the server refuses the rest anyway)
  const items = NAV_ITEMS.filter((item) => canPage(item.path));

  // Collapsed state persisted to localStorage so it survives reload.
  // Defaults to COLLAPSED on first visit (no stored preference) to maximise
  // content width; once the user toggles, their choice is remembered.
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const v = localStorage.getItem('sidebar:collapsed');
      return v === null ? true : v === '1';
    } catch { return true; }
  });
  const toggle = () => {
    setCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem('sidebar:collapsed', next ? '1' : '0'); } catch { /* private mode: forget, do not throw */ }
      return next;
    });
  };

  // The appearance slide-over. State lives HERE, next to its trigger, rather
  // than in App: nothing else in the tree needs to know the panel is open, and
  // lifting it would make every route re-render on a theme-panel toggle.
  const [appearanceOpen, setAppearanceOpen] = useState(false);

  return (
    /*
      `overflow-x-hidden overflow-y-auto` on the rail is the LAST-RESORT guarantee
      that the footer below (which owns the only Appearance trigger) can always be
      reached. The nav's own scroller handles the normal case; this handles the one
      it structurally cannot — when the header plus the footer plus the nav's own
      padding already exceed `h-screen`, the nav has nothing left to give and the
      footer gets pushed out regardless. Measured at 1280x400 / fontScale 1.60 the
      footer sat 92.1px below the fold and `scrollTop` would not move (an
      `overflow: visible` box reports a scrollHeight it will not actually scroll);
      with this it scrolls 92px and lands flush.

      overflow-x is pinned to `hidden` rather than left to default because setting
      overflow-y to a non-visible value forces overflow-x to `auto` too, which would
      raise a horizontal scrollbar on the rail for the 200ms the width transition
      spends narrower than the labels it is revealing.

      ThemePanel is `position: fixed` and overflow does not create a containing
      block, so it still anchors to the viewport — verified in the same harness
      (a fixed `right-0` child stayed at the viewport edge, not the rail's).
    */
    <div className={`${collapsed ? 'w-16' : 'w-64'} bg-card border-r border-line h-screen flex flex-col overflow-x-hidden overflow-y-auto transition-[width] duration-200`}>
      <div className="p-4 border-b border-line flex items-center justify-between gap-2">
        {!collapsed && (
          <h1 className="text-xl font-bold text-primary-ink flex items-center gap-2">
            <Terminal className="w-6 h-6" />
            {t('app.name')}
          </h1>
        )}
        <button
          onClick={toggle}
          title={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
          aria-label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
          aria-expanded={!collapsed}
          className={`text-fg-4 hover:text-fg hover:bg-fg/10 rounded p-2 transition-colors ml-auto ${FOCUS}`}
        >
          {collapsed ? <PanelLeftOpen className="w-5 h-5" /> : <PanelLeftClose className="w-5 h-5" />}
        </button>
      </div>

      {/* The rail IS NAV_ITEMS. No labels and no icons are named in this file. */}
      {/*
        `min-h-0 overflow-y-auto` is load-bearing, not tidiness. `flex-1` is
        `flex: 1 1 0%`, but a flex item's default `min-height: auto` floors it at
        CONTENT height, so the nav could only ever grow — never shrink — and the
        overflow was paid for by shoving the footer out of the `h-screen` column,
        where it painted outside the card background and off the bottom of the
        viewport. Measured (1280x800, 10 nav items): the footer sat 93px below the
        fold at fontScale 1.00 and 575px at 1.60. With these two classes the nav
        becomes the scroller and the spill is 0px at every scale.

        This is an accessibility failure, not a cosmetic one: the footer holds the
        Appearance button, the only route back to the theme panel app-wide, so a
        reader who raised the text size lost the control that would lower it again.

        The collapsed branch was immune only by accident — `overflow-x-hidden`
        promotes overflow-y to `auto` per CSS Overflow L3. Stating both explicitly
        means the behaviour no longer depends on that side effect, and the
        collapsed measurements are unchanged (spill 0px, same scrollHeight).
      */}
      <nav className={`flex-1 min-h-0 overflow-y-auto p-4 space-y-2 ${collapsed ? 'overflow-x-hidden' : ''}`}>
        {items.map((item) => {
          const label = t(item.labelKey);
          const Icon = item.icon;
          return (
            <Link
              key={item.path}
              to={item.path}
              // Collapsed, the icon is the only affordance, so the label has to
              // survive as a tooltip AND as the accessible name.
              title={collapsed ? label : undefined}
              aria-label={collapsed ? label : undefined}
              aria-current={isActive(item.path) ? 'page' : undefined}
              // `text-primary-ink`, not `text-primary-ink`: the active pill paints the
              // brand hue at 10% over the card and then asks for the SAME hue as
              // ink, which is a fill being read as text. Measured on the shipped
              // palette that is 2.47:1 on nord, 2.61 nightshift, 2.73 abyss, 2.80
              // evergreen — and 4.03:1 on midnight itself, i.e. every theme fails
              // WCAG AA. `--color-primary-ink` is the same hue re-cut at the accent
              // INK role, which is what the token exists for; it takes midnight to
              // 6.59:1 and the worst of the twelve to 4.97:1.
              className={`flex items-center ${collapsed ? 'justify-center' : 'gap-3'} px-3 py-3 rounded-lg transition-colors ${FOCUS} ${
                isActive(item.path)
                  ? 'bg-primary/10 text-primary-ink'
                  : 'text-fg-4 hover:bg-fg/10 hover:text-fg'
              }`}
            >
              <Icon className="w-5 h-5 flex-shrink-0" />
              {!collapsed && <span className="font-medium">{label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-line space-y-2">
        {/* Everything that needs a person: warnings, failures, notices (also sent to Telegram). The platform's: admins only. */}
        {isAdmin && <NotificationBell collapsed={collapsed} focusClass={FOCUS} />}
        {/*
          Appearance. Deliberately in the footer rather than the rail: it is not
          a page, it does not change the route, and it must not read as one. The
          collapsed form is the icon alone with the label as tooltip + accessible
          name, which is the same contract the nav links use — so the panel is
          reachable in BOTH sidebar states, by mouse and by keyboard.
        */}
        <button
          type="button"
          onClick={() => setAppearanceOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={appearanceOpen}
          title={collapsed ? t('sidebar.appearance') : t('sidebar.appearanceTitle')}
          aria-label={t('sidebar.appearance')}
          className={`w-full flex items-center ${collapsed ? 'justify-center' : 'gap-3 px-3'} py-2 rounded-lg text-fg-4 hover:bg-fg/10 hover:text-fg transition-colors ${FOCUS}`}
        >
          <Palette className="w-5 h-5 flex-shrink-0" />
          {!collapsed && <span className="font-medium text-sm">{t('sidebar.appearance')}</span>}
        </button>

        <div className={`flex items-center ${collapsed ? 'justify-center' : 'gap-3 px-4'} py-2 text-sm text-fg-4`}>
          <div
              className={`w-2 h-2 rounded-full flex-shrink-0 ${health.dot} ${health.pulse ? 'animate-pulse' : ''}`}
              title={health.detail}
          />
          {!collapsed && <span title={health.detail}>{health.label}</span>}
        </div>
        <UserChip collapsed={collapsed} />
        {!collapsed && <SessionFooter />}
      </div>

      {/*
        Mounted inside the sidebar so it sits next to the button that owns its
        state. Position is unaffected: the panel is `position: fixed` and no
        ancestor here creates a containing block (no transform, no filter, no
        `will-change`), so it anchors to the viewport either way.
      */}
      <ThemePanel open={appearanceOpen} onClose={() => setAppearanceOpen(false)} />
    </div>
  );
}

/**
 * UserChip — who is signed in, their role, and (admins) whose records the pages show: their own,
 * or everyone's. The choice is remembered in this browser and switching reloads the page, so every
 * panel and live feed shows the same one (utils/scope.js).
 */
function UserChip({ collapsed }) {
    const t = useT();
    const { user, isAdmin, status } = useAuth();
    if (!user) return null;
    const name = user.displayName || user.username || '?';
    const scope = getScope();
    const everyone = isAdmin && scope === 'all';
    const initial = String(name).trim().charAt(0).toUpperCase() || '?';
    if (collapsed) {
        return (
            <div className="flex justify-center" title={`${t('sidebar.signedInAs', { name })} · ${user.role}${everyone ? ` · ${t('sidebar.everyone')}` : ''}`}>
                <span className={`w-7 h-7 rounded-full grid place-items-center text-xs font-bold ${everyone ? 'bg-warning/20 text-warning' : 'bg-primary/15 text-primary-ink'}`}>{initial}</span>
            </div>
        );
    }
    return (
        <div className="px-3 py-2 rounded-lg bg-fg/5 space-y-2" data-testid="user-chip">
            <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 flex-shrink-0 rounded-full grid place-items-center text-xs font-bold bg-primary/15 text-primary-ink">{initial}</span>
                <div className="min-w-0">
                    <div className="text-sm text-fg font-medium truncate" title={t('sidebar.signedInAs', { name })}>{name}</div>
                    <div className="text-2xs text-fg-5">{user.role}{user.owner ? ` · ${t('sidebar.owner')}` : ''}{status === 'disabled' ? ` · ${t('sidebar.signInOff')}` : ''}</div>
                </div>
            </div>
            {isAdmin && (
                <div>
                    <div role="group" aria-label={t('sidebar.scopeTitle')} className="flex rounded-md border border-line overflow-hidden text-2xs">
                        {[['mine', t('sidebar.mine'), t('sidebar.scopeMineHelp')], ['all', t('sidebar.everyone'), t('sidebar.scopeEveryoneHelp')]].map(([v, label, help]) => (
                            <button key={v} type="button" aria-pressed={scope === v} title={help}
                                onClick={() => { if (scope !== v) setScope(v); }}
                                className={`flex-1 px-2 py-1 transition-colors ${FOCUS} ${scope === v ? 'bg-primary/15 text-primary-ink font-semibold' : 'text-fg-5 hover:text-fg-3'}`}>
                                {label}
                            </button>
                        ))}
                    </div>
                    {everyone && <p className="text-3xs text-warning mt-1">{t('sidebar.scopeEveryoneOn')}</p>}
                </div>
            )}
        </div>
    );
}

/**
 * SessionFooter — small block under the sidebar showing session expiry +
 * a logout button. Only renders when auth is actually on (not 'disabled').
 */
function SessionFooter() {
    const t = useT();
    const confirm = useConfirm();
    const { status, expiresAt, logout } = useAuth();
    // `Date.now()` read during render is impure: React may render at any time,
    // and the value it produces is not derived from props or state, so two
    // renders of the same inputs can disagree. It also meant the countdown was
    // only ever as fresh as the last unrelated re-render — it could sit at
    // "3h 20m" for an hour. A minute-ticking state value fixes both: the render
    // is a pure function of (expiresAt, now), and the label actually counts down.
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const stop = pollInterval(() => setNow(Date.now()), 60000);
        return () => stop();
    }, []);
    if (status !== 'authenticated') return null;
    // Format "in 3 days" / "in 12 hours" / "in 45 min"
    let expiryStr = null;
    if (expiresAt) {
        const ms = new Date(expiresAt).getTime() - now;
        if (ms > 0) {
            const days  = Math.floor(ms / 86400000);
            const hours = Math.floor((ms % 86400000) / 3600000);
            const mins  = Math.floor((ms % 3600000) / 60000);
            if (days > 0)  expiryStr = `${days}d ${hours}h`;
            else if (hours > 0) expiryStr = `${hours}h ${mins}m`;
            else expiryStr = `${mins}m`;
        }
    }
    return (
        <button
            onClick={async () => { if (await confirm({ title: t('sidebar.logoutConfirm'), confirmLabel: t('sidebar.logout') })) logout(); }}
            className={`w-full flex items-center justify-between gap-2 px-4 py-2 text-xs text-fg-5 hover:text-fg-2 hover:bg-fg/10 rounded transition ${FOCUS}`}
            title={t('sidebar.logoutTitle')}
        >
            <span className="flex items-center gap-2">
                <Shield className="w-3 h-3" />
                {expiryStr ? t('sidebar.session', { time: expiryStr }) : t('sidebar.sessionActive')}
            </span>
            <LogOut className="w-3 h-3" />
        </button>
    );
}

/**
 * A new account (or one an admin reset) chooses its own password before anything else.
 */
function FirstPassword() {
    const t = useT();
    const { user, setUser, logout } = useAuth();
    return (
        <div className="min-h-screen flex items-center justify-center bg-bg p-6">
            <div className="w-full max-w-md bg-surface border border-line rounded-2xl p-8 space-y-4">
                <div className="flex items-center gap-2">
                    <Lock className="w-5 h-5 text-primary-ink" />
                    <h1 className="text-lg font-bold text-fg">{t('auth.firstPasswordTitle')}</h1>
                </div>
                <p className="text-sm text-fg-4">{t('auth.firstPasswordBody', { name: user?.displayName || user?.username || '' })}</p>
                <PasswordChangeForm submitLabel={t('auth.firstPasswordSave')} onChanged={(nu) => setUser(nu ? { ...nu, mustChangePassword: false } : { ...user, mustChangePassword: false })} />
                <button type="button" onClick={logout} className="text-xs text-fg-5 hover:text-fg-3 underline">{t('sidebar.logout')}</button>
            </div>
        </div>
    );
}

/**
 * A page this user may not open: the rail does not list it, and a typed address lands here. The home
 * page sends them to the first page they may open instead.
 */
function PageGate({ path, children }) {
    const t = useT();
    const { canPage, policy } = useAuth();
    if (canPage(path)) return children;
    // their home: the first page their policy names (the server lists Multi-Leg first), else the first in the rail
    const home = (policy?.pages || []).map((p) => NAV_ITEMS.find((item) => item.path === p)).find(Boolean);
    const first = home || NAV_ITEMS.find((item) => canPage(item.path));
    if (path === '/' && first) return <Navigate to={first.path} replace />;
    return (
        <div className="p-8 max-w-xl space-y-2" role="alert">
            <h1 className="text-lg font-bold text-fg flex items-center gap-2"><Lock className="w-5 h-5" /> {t('auth.notForYou')}</h1>
            <p className="text-sm text-fg-4">{t('auth.notForYouHelp')}</p>
            {first && <Link to={first.path} className="text-sm text-primary-ink hover:underline">{t(first.labelKey)} →</Link>}
        </div>
    );
}

/**
 * AuthGate — wraps the routed app. While checking, shows a spinner. If
 * unauthenticated, shows LoginPage. Once authenticated (or when auth is
 * disabled server-side), shows the children.
 */
function AuthGate({ children }) {
    const t = useT();
    const { status, user } = useAuth();
    if (status === 'checking') {
        return (
            <div className="min-h-screen flex items-center justify-center bg-bg text-fg-5 text-sm">
                <div className="flex items-center gap-2">
                    {/* Was bg-violet-500 — an arbitrary hue with no meaning. The
                        brand accent is the one colour guaranteed to be visible
                        and on-palette in every theme. */}
                    <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                    {t('auth.checking')}
                </div>
            </div>
        );
    }
    if (status === 'unauthenticated') return <LoginPage />;
    if (status === 'authenticated' && user && user.mustChangePassword) return <FirstPassword />;
    // 'authenticated' or 'disabled' → render the app
    return children;
}

/** Shown while a lazily-loaded page chunk is in flight. Deliberately quiet —
 *  a chunk fetch is usually a few milliseconds on a warm cache, and a big
 *  spinner flashing on every navigation reads as slower than nothing. */
function RouteFallback() {
    return (
        <div className="p-6 text-sm text-fg-5" role="status" aria-live="polite">
            Loading…
        </div>
    );
}

/**
 * Sets the browser-tab title from the route's own label.
 *
 * All fifteen routes reported the same title — the literal <title>AlgoBot</title>
 * in index.html — which made a pinned tab, a bookmark and a back-button history
 * entry indistinguishable from each other. Measured by
 * scripts/ui-consistency-audit.mjs (DOC_TITLE).
 *
 * Driven by nav.js like everything else about a page, so a new page gets a tab
 * title from the same one-object edit and cannot be forgotten. Renders nothing.
 */
/**
 * Scroll behaviour for the <main> scroll container.
 *
 * THE BUG. The shell is `h-screen overflow-hidden` with `<main>` owning the
 * scroll, and <main> is never unmounted across routes — so its scrollTop
 * SURVIVED every navigation. Clicking a rail link while scrolled down dropped
 * you into the middle, or the bottom, of the page you arrived at. It hid from
 * the obvious check because `window.scrollY` is always 0 in this layout; the
 * document itself never scrolls.
 *
 * THE BEHAVIOUR. A new navigation starts at the top, which is what a link is
 * expected to do. Browser Back restores where you actually were, keyed on
 * `location.key` so two visits to the same path keep separate positions. The
 * restore is re-applied on the next frame because a lazy page is still
 * suspended on the first one, and a container with no content yet cannot be
 * scrolled to where it will eventually reach.
 *
 * Cleanup is what saves the position: it runs against the location being LEFT,
 * before the next effect body moves the scroller.
 */
function MainScrollManager({ scrollerRef }) {
    const location = useLocation();
    const navType = useNavigationType();
    const positions = useRef(new Map());

    useLayoutEffect(() => {
        const el = scrollerRef.current;
        if (!el) return undefined;
        const key = location.key;
        const target = navType === 'POP' ? (positions.current.get(key) ?? 0) : 0;
        el.scrollTop = target;

        // A restore cannot land in one frame: the route is lazy, so it is still
        // suspended, and a container with no content yet CLAMPS scrollTop to
        // whatever little height it has (a 1200px restore landed at 226). Keep
        // re-applying while the page grows, and stop as soon as it lands — or
        // after ~half a second, so a page that never gets that tall cannot spin.
        let raf = 0;
        if (target > 0) {
            let tries = 0;
            const apply = () => {
                const node = scrollerRef.current;
                if (!node) return;
                node.scrollTop = target;
                if (node.scrollTop < target - 1 && tries++ < 30) {
                    raf = window.requestAnimationFrame(apply);
                }
            };
            raf = window.requestAnimationFrame(apply);
        }

        return () => {
            if (raf) window.cancelAnimationFrame(raf);
            if (scrollerRef.current) positions.current.set(key, scrollerRef.current.scrollTop);
        };
    }, [location.key, navType, scrollerRef]);

    return null;
}

function DocumentTitle() {
    const location = useLocation();
    const t = useT();
    useEffect(() => {
        const hit = ALL_ROUTES.find((r) => matchPath({ path: r.path, end: true }, location.pathname));
        const label = hit && hit.labelKey ? t(hit.labelKey) : null;
        document.title = label ? `${label} · ${t('app.name')}` : t('app.name');
    }, [location.pathname, t]);
    return null;
}

/** Per-route error boundary. Separated out so it can call useLocation() — the
 *  pathname is the reset key that lets navigation clear a caught error. */
function RouteBoundary({ route, children }) {
    const location = useLocation();
    const t = useT();
    return (
        <ErrorBoundary label={route.labelKey ? t(route.labelKey) : route.path} resetKey={location.pathname}>
            {children}
        </ErrorBoundary>
    );
}

function App() {
  // The <main> scroll container, handed to MainScrollManager — see there for why
  // the app needs one at all (window.scrollY is always 0 in this layout).
  const mainRef = useRef(null);

  // Handle malformed Fyers redirect (e.g. http://localhost:5173/s=ok&code=...)
  useEffect(() => {
    if (window.location.pathname.startsWith('/s=ok')) {
      const search = window.location.pathname.substring(1); // remove leading /
      // Redirect to settings with query params
      window.location.href = `/settings?${search}`;
    }
  }, []);

  // The UI carries its own copy of the trading-day shape (the browser cannot
  // import server code). Check it against what the engine is ACTUALLY running
  // with, once, at boot. A silent disagreement here is how a card ends up
  // projecting a close the engine will never make. Warns in the console; never
  // blocks rendering.
  useEffect(() => {
    assertMatchesServer(() => fetch(`${API_URL}/market-session`, { credentials: 'include' }).then(r => r.json()));
  }, []);

  return (
    <ThemeProvider>
      <AuthProvider>
        <ConfirmProvider>
          {/* One mount, near the root: notifications must outlive the page that
              raised them (a deploy toast should survive navigating away). */}
          <Toaster />
        <AuthGate>
          <GlobalProvider>
            <Router>
              {/*
                `h-screen overflow-hidden`, NOT `min-h-screen`. The rail is
                `position: static` and stays put by being a flex child of a box
                that is exactly the viewport tall — so the shell must not be
                allowed to grow. Under `min-h-screen` the container stretches to
                fit whatever the page renders, which leaves <main> with a
                content-driven height, which means its `overflow-auto` never has
                anything to overflow: the BODY scrolls instead, and the rail
                (h-screen, pinned to the top of a now-taller container) scrolls
                off with it. Bounding the shell to 100vh is what hands the
                scrolling to <main> and makes the rail hold.

                `min-w-0` on <main> is the companion guard: a flex item defaults
                to `min-width: auto`, so one wide table (MultiLeg and Backtest
                both have them) would refuse to shrink and squeeze the rail
                narrower instead of scrolling inside its own box.

                `relative` on <main> (18-Nov-2026): an absolutely positioned
                element with no positioned ancestor (every chart's screen-reader
                labels in ZoomControls, `sr-only` anywhere) takes the VIEWPORT as
                its containing block, so <main>'s overflow neither clips nor
                scrolls it. Sitting at its place deep in a long page, it made the
                DOCUMENT that tall: a second scroll bar beside <main>'s, which
                scrolled the whole shell, rail included. Positioned, <main>
                contains them.
              */}
              <div className="flex h-screen overflow-hidden bg-bg text-fg font-sans">
                <Sidebar />
                <DocumentTitle />
                <MainScrollManager scrollerRef={mainRef} />
                <main ref={mainRef} className="relative flex-1 min-w-0 overflow-auto">
                  {/*
                    One <Route> per entry in ALL_ROUTES (= the rail, then the
                    pages reached from inside another page or from the broker
                    redirect). React Router v6 ranks routes by specificity, not
                    by declaration order, so `/strategy/:symbol` and `/callback`
                    coming last is not a behavioural change from the hand-written
                    table this replaces.
                  */}
                  {/*
                    <Suspense> is REQUIRED, not optional: nav.js makes every page
                    a lazy() import, and a lazy element that suspends with no
                    boundary above it throws instead of waiting.
                  */}
                  <Suspense fallback={<RouteFallback />}>
                    <Routes>
                      {ALL_ROUTES.map((route) => (
                        // <route.component /> rather than a destructured `Page`:
                        // a dotted JSX name is always resolved as a component, and
                        // it avoids binding a local that this eslint config (no
                        // eslint-plugin-react, so JSX usage is not tracked) would
                        // report as an unused parameter.
                        //
                        // Each page gets its OWN ErrorBoundary rather than relying
                        // on the root one, so a page that throws is a broken PANEL
                        // and not a broken app: the rail, the theme panel and
                        // navigation all keep working, and you can leave the page
                        // that broke. `resetKey` is the pathname, so navigating
                        // away clears the error instead of pinning the fallback.
                        <Route
                          key={route.path}
                          path={route.path}
                          element={(
                            <RouteBoundary route={route}>
                              <PageGate path={route.path}>
                                <route.component />
                              </PageGate>
                            </RouteBoundary>
                          )}
                        />
                      ))}
                    </Routes>
                  </Suspense>
                </main>
              </div>
            </Router>
          </GlobalProvider>
        </AuthGate>
        </ConfirmProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
