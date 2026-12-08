import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Sparkles,
  User,
  UserPlus,
} from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { Tilt3D } from '../components/Tilt3D';

const ACCOUNTS_KEY = 'visionrag_accounts';
const USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,64}$/;

async function hashSecret(secret) {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const data = new TextEncoder().encode(secret);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return btoa(unescape(encodeURIComponent(secret)));
}

function loadAccounts() {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { loginUser } = useWorkspace();

  const [mode, setMode] = useState('signin'); // 'signin' | 'register'
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const destination = location.state?.from || '/';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanUser = username.trim();
    if (!USERNAME_REGEX.test(cleanUser)) {
      setError('Username must be 3–64 characters using letters, numbers, _ or -.');
      return;
    }
    if (password.length < 4) {
      setError('Password must be at least 4 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const accounts = loadAccounts();
      const hashed = await hashSecret(password);

      if (mode === 'register') {
        if (accounts[cleanUser]) {
          setError('An account with this username already exists. Please sign in instead.');
          setSubmitting(false);
          return;
        }
        accounts[cleanUser] = {
          username: cleanUser,
          displayName: displayName.trim() || cleanUser,
          passwordHash: hashed,
          createdAt: new Date().toISOString(),
        };
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
        loginUser(cleanUser, accounts[cleanUser].displayName);
        navigate(destination, { replace: true });
        return;
      }

      // Sign-in mode
      const existing = accounts[cleanUser];
      if (!existing) {
        setError('Account not found on this browser. Switch to "Create Account" or continue as guest.');
        setSubmitting(false);
        return;
      }
      if (existing.passwordHash !== hashed) {
        setError('Incorrect password. Please try again.');
        setSubmitting(false);
        return;
      }

      loginUser(cleanUser, existing.displayName);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuestLogin = () => {
    loginUser('default_user', 'Guest');
    navigate(destination, { replace: true });
  };

  return (
    <div className="mx-auto max-w-md py-6 sm:py-10 animate-fade-slide">
      <Tilt3D
        maxTilt={5}
        scale={1.01}
        className="depth-panel-3d rounded-3xl border border-stone-200/90 dark:border-stone-800 bg-gradient-to-br from-[#fdfaf5]/95 via-rose-50/40 to-teal-50/40 dark:from-stone-900/95 dark:via-indigo-950/30 dark:to-stone-900/95 backdrop-blur-md p-7 sm:p-8 shadow-xl shadow-amber-900/10"
      >
        <div className="space-y-6">
          {/* Header */}
          <div className="text-center space-y-2.5">
            <div className="badge-float-3d mx-auto h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-400 via-purple-400 to-pink-400 flex items-center justify-center text-white shadow-lg shadow-indigo-400/30">
              <Sparkles className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {mode === 'signin' ? 'Welcome Back' : 'Create Your Workspace'}
            </h1>
            <p className="text-xs text-stone-600 dark:text-stone-400">
              Sign in to access your isolated images, ChromaDB vectors, and chat history.
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-stone-200/80 dark:border-stone-800 bg-[#f7f1e7]/80 dark:bg-stone-950/60 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError('');
              }}
              className={`rounded-xl py-2 text-xs font-semibold transition-all cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white dark:bg-stone-800 text-indigo-700 dark:text-indigo-200 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`rounded-xl py-2 text-xs font-semibold transition-all cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-stone-800 text-indigo-700 dark:text-indigo-200 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/90 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Display Name
                </label>
                <div className="relative">
                  <UserPlus className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Charan Sai"
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white/90 dark:bg-stone-950/80 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-stone-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-400/20"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Username / Workspace ID
              </label>
              <div className="relative">
                <User className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. charan_01"
                  autoComplete="username"
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white/90 dark:bg-stone-950/80 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-stone-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-400/20"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white/90 dark:bg-stone-950/80 pl-10 pr-10 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-stone-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-400/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-3d w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 hover:from-indigo-500 hover:via-violet-500 hover:to-pink-500 disabled:opacity-50 cursor-pointer"
            >
              <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Divider + Guest Option */}
          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-stone-200 dark:border-stone-800" />
            <span className="mx-3 text-[11px] font-medium uppercase tracking-wider text-stone-400">
              or
            </span>
            <div className="flex-grow border-t border-stone-200 dark:border-stone-800" />
          </div>

          <button
            type="button"
            onClick={handleGuestLogin}
            className="btn-3d w-full inline-flex items-center justify-center gap-2 rounded-xl border border-amber-300/80 dark:border-stone-700 bg-gradient-to-r from-[#f7efe4] to-[#eef4ec] dark:from-stone-800/90 dark:to-stone-800/70 px-4 py-2.5 text-xs font-semibold text-stone-800 dark:text-stone-200 hover:border-amber-400 cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Continue as Guest (default_user)</span>
          </button>
        </div>
      </Tilt3D>
    </div>
  );
}
