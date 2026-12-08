import { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Database,
  Info,
  Moon,
  RefreshCw,
  Server,
  Shield,
  Sun,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import { useWorkspace } from '../hooks/useWorkspace';
import { API_BASE_URL } from '../services/api';

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { userId, setUserId, health, healthError, healthLoading, refreshHealth } = useWorkspace();

  const [draftUser, setDraftUser] = useState(userId);
  const [userNotice, setUserNotice] = useState('');
  const [userError, setUserError] = useState('');

  const handleSaveUser = (e) => {
    e.preventDefault();
    setUserError('');
    setUserNotice('');
    try {
      setUserId(draftUser);
      setUserNotice(`Active workspace switched to "${draftUser.trim()}".`);
    } catch (err) {
      setUserError(err.message);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-slide">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">Settings</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Configure appearance, user workspace isolation, and inspect backend/AI readiness.
        </p>
      </div>

      {/* Theme Settings */}
      <section className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#fdfaf5]/95 dark:bg-stone-900/95 p-6 space-y-4 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Appearance</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`card-3d flex items-center gap-3 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
              theme === 'light'
                ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 ring-2 ring-indigo-500/20'
                : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <div className="h-10 w-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center">
              <Sun className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-sm text-slate-900 dark:text-white">Light Mode</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Clean daylight interface</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`card-3d flex items-center gap-3 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
              theme === 'dark'
                ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 ring-2 ring-indigo-500/20'
                : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <div className="h-10 w-10 rounded-xl bg-slate-800 text-indigo-400 flex items-center justify-center">
              <Moon className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-sm text-slate-900 dark:text-white">Dark Mode</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Low-glare studio theme</p>
            </div>
          </button>
        </div>
      </section>

      {/* Workspace User Isolation */}
      <section className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#fdfaf5]/95 dark:bg-stone-900/95 p-6 space-y-4 shadow-xs">
        <div className="flex items-center gap-2">
          <UserCheck className="h-4 w-4 text-indigo-500" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            User Session Isolation
          </h2>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Sessions, uploaded images, and ChromaDB vector embeddings are strictly scoped to your
          active User ID (<code className="font-mono">X-User-Id</code>). Switch IDs to isolate
          separate users or demos.
        </p>

        <form onSubmit={handleSaveUser} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={draftUser}
            onChange={(e) => setDraftUser(e.target.value)}
            placeholder="e.g. default_user or student_demo"
            className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
          <button
            type="submit"
            className="btn-3d rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-500 px-5 py-2.5 text-sm font-semibold text-white hover:from-indigo-500 hover:via-violet-500 hover:to-pink-500 transition-colors cursor-pointer"
          >
            Apply User ID
          </button>
        </form>

        {userNotice && (
          <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{userNotice}</p>
        )}
        {userError && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{userError}</p>
        )}
      </section>

      {/* Backend & AI Status */}
      <section className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#fdfaf5]/95 dark:bg-stone-900/95 p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-indigo-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Backend &amp; AI Service Status
            </h2>
          </div>

          <button
            type="button"
            disabled={healthLoading}
            onClick={refreshHealth}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {healthError ? (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
            <XCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Backend Unreachable</p>
              <p className="text-xs mt-0.5">{healthError}</p>
            </div>
          </div>
        ) : health ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <StatusTile
              icon={Shield}
              label="Groq API Key"
              value={health.groq_configured ? 'Configured on Server' : 'Not Configured'}
              ok={health.groq_configured}
            />
            <StatusTile
              icon={Cpu}
              label="Vision-Language Model"
              value={health.vision_model}
              ok={true}
            />
            <StatusTile
              icon={Database}
              label="SQLite3 & ChromaDB"
              value={`SQLite: ${health.sqlite_status} • Chroma: ${health.chromadb_status}`}
              ok={health.sqlite_status === 'connected' && health.chromadb_status === 'connected'}
            />
            <StatusTile
              icon={Cpu}
              label="Hugging Face Embeddings"
              value={health.embedding_model}
              ok={true}
            />
          </div>
        ) : null}

        {health && !health.groq_configured && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs text-amber-800 dark:text-amber-300">
            <strong>Action Required:</strong> Set <code className="font-mono">GROQ_API_KEY</code> in{' '}
            <code className="font-mono">backend/.env</code> and restart the FastAPI backend to
            enable live Groq Vision inference.
          </div>
        )}
      </section>

      {/* Application Information */}
      <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3 shadow-xs">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-indigo-500" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Application Information
          </h2>
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
          <p>
            <strong>Platform:</strong> Multimodal Generative AI – Intelligent Image Understanding and
            Interaction Platform
          </p>
          <p>
            <strong>API Endpoint:</strong>{' '}
            <code className="font-mono">{API_BASE_URL || 'Vite Proxy (/api -> 127.0.0.1:8000)'}</code>
          </p>
          <p>
            <strong>Supported Image Formats:</strong> JPG, JPEG, PNG, WEBP (up to 10 MB)
          </p>
        </div>
      </section>
    </div>
  );
}

function StatusTile({ icon: Icon, label, value, ok }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 flex items-start gap-3">
      <div className="mt-0.5">
        {ok ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
        ) : (
          <XCircle className="h-4 w-4 text-amber-500" />
        )}
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
          <Icon className="h-3 w-3" />
          {label}
        </p>
        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-0.5">
          {value}
        </p>
      </div>
    </div>
  );
}
