import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Scene3DBackground } from './Scene3DBackground';
import {
  Sparkles,
  Home,
  UploadCloud,
  MessageSquareText,
  History,
  Settings,
  Sun,
  Moon,
  Menu,
  X,
  Activity,
  LogIn,
  LogOut,
  User,
} from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import { useWorkspace } from '../hooks/useWorkspace';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/upload', label: 'Upload Image', icon: UploadCloud },
  { to: '/workspace', label: 'AI Workspace', icon: MessageSquareText },
  { to: '/history', label: 'Chat History', icon: History },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function Layout() {
  const { theme, toggleTheme } = useTheme();
  const { health, healthError, userId, authProfile, logoutUser } = useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);

  const statusBadge = healthError
    ? { dot: 'bg-rose-500', text: 'API Offline', pill: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-300' }
    : health?.groq_configured
      ? { dot: 'bg-emerald-500', text: 'Groq Ready', pill: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/50 dark:text-emerald-300' }
      : { dot: 'bg-amber-500', text: 'API Key Missing', pill: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-300' };

  return (
    <div className="relative min-h-screen flex flex-col bg-gradient-to-br from-[#faf6f0] via-rose-50/40 to-teal-50/45 text-slate-900 dark:from-[#161311] dark:via-indigo-950/30 dark:to-stone-950 dark:text-slate-100 transition-colors duration-200 overflow-x-hidden">
      <Scene3DBackground />
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-stone-200/80 dark:border-stone-800/80 bg-[#fdfbf7]/85 dark:bg-stone-950/80 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand */}
          <NavLink to="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="brand-3d h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500 via-fuchsia-500 to-cyan-400 flex items-center justify-center text-white shadow-md shadow-indigo-500/30">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white block">
                VisionRAG AI
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hidden sm:block">
                Multimodal Intelligence
              </span>
            </div>
          </NavLink>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `nav-3d flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-indigo-50 via-purple-50 to-pink-50 text-indigo-700 border border-indigo-200/80 dark:from-indigo-500/20 dark:via-purple-500/15 dark:to-pink-500/15 dark:text-indigo-200 dark:border-indigo-500/30 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/70'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5">
            <NavLink
              to="/settings"
              className={`hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${statusBadge.pill}`}
              title={`Workspace: ${userId}`}
            >
              <span className={`h-2 w-2 rounded-full ${statusBadge.dot} animate-pulse`} />
              <span>{statusBadge.text}</span>
            </NavLink>

            {authProfile ? (
              <div className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-stone-200/90 dark:border-stone-700 bg-[#f7f1e7]/80 dark:bg-stone-800/80 px-2.5 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200">
                <User className="h-3.5 w-3.5 text-indigo-500" />
                <span className="max-w-[100px] truncate">{authProfile.displayName || userId}</span>
                <button
                  type="button"
                  onClick={logoutUser}
                  className="ml-1 rounded-md p-0.5 text-stone-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <NavLink
                to="/login"
                className="btn-3d hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-500 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:from-indigo-500 hover:to-pink-500 transition-all"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Login</span>
              </NavLink>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="md:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 space-y-1 animate-fade-slide">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </NavLink>
            ))}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-2">
              <span className="inline-flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5" />
                User: <strong className="text-slate-700 dark:text-slate-200">{authProfile?.displayName || userId}</strong>
              </span>
              {authProfile ? (
                <button
                  type="button"
                  onClick={() => {
                    logoutUser();
                    setMobileOpen(false);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              ) : (
                <NavLink
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Login</span>
                </NavLink>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-stone-200/80 dark:border-stone-800/80 bg-[#fdfbf7]/70 dark:bg-stone-950/60 backdrop-blur-sm py-4 text-center text-xs text-stone-600 dark:text-stone-400">
        Multimodal Generative AI — Intelligent Image Understanding &amp; Interaction Platform
      </footer>
    </div>
  );
}
