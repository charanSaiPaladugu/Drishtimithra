import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Clock,
  ExternalLink,
  History,
  MessageSquare,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { deleteSession, getHistory, resolveImageUrl } from '../services/api';
import { useWorkspace } from '../hooks/useWorkspace';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Tilt3D } from '../components/Tilt3D';

export default function HistoryPage() {
  const navigate = useNavigate();
  const { userId } = useWorkspace();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [deletingId, setDeletingId] = useState('');

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getHistory(userId);
      setSessions(data.sessions || []);
    } catch (err) {
      setError(err.message || 'Could not retrieve conversation history.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleDelete = async (sessionId) => {
    setDeletingId(sessionId);
    setError('');
    try {
      await deleteSession(sessionId, userId);
      setSessions((prev) => prev.filter((s) => s.session_id !== sessionId));
    } catch (err) {
      setError(err.message || 'Failed to delete conversation.');
    } finally {
      setDeletingId('');
    }
  };

  const filtered = sessions.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.session_id.toLowerCase().includes(q) ||
      (s.image?.image_name || '').toLowerCase().includes(q) ||
      (s.description_preview || '').toLowerCase().includes(q) ||
      (s.last_message_preview || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 animate-fade-slide">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Conversation History
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Workspace user: <strong className="text-slate-800 dark:text-slate-200">{userId}</strong>{' '}
            • Reopen past image analyses or delete stored sessions.
          </p>
        </div>

        <Link
          to="/upload"
          className="btn-3d prism-sheen-3d inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 transition-colors"
        >
          <UploadCloud className="h-4 w-4" />
          <span>New Upload</span>
        </Link>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by filename, description, or message..."
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <LoadingSpinner size="lg" label="Loading sessions..." />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500">
            <History className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {search ? 'No matching sessions found' : 'No saved sessions yet'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Upload an image to start your first multimodal AI session.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item, idx) => {
            const thumb = resolveImageUrl(item.image?.image_url, userId);
            return (
              <Tilt3D
                key={item.session_id}
                maxTilt={7}
                style={{ '--stagger-delay': `${idx * 60}ms` }}
                className="stagger-3d card-3d prism-sheen-3d group flex flex-col rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#fdfaf5]/90 dark:bg-stone-900/90 backdrop-blur-sm overflow-hidden shadow-xs hover:shadow-lg hover:border-amber-400/70 dark:hover:border-amber-500/60 transition-all"
              >
                <div className="h-44 bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-hidden">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={item.image?.image_name || 'Session image'}
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <span className="text-xs text-slate-400">No image preview</span>
                  )}
                </div>

                <div className="flex-1 p-5 space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-slate-900 dark:text-white truncate">
                        {item.image?.image_name || item.session_id}
                      </h3>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          item.has_analysis
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {item.has_analysis ? 'Analyzed' : 'Pending'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {item.description_preview ||
                        item.last_message_preview ||
                        'Click Open to run analysis or chat about this image.'}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="h-3.5 w-3.5" />
                        {item.message_count} messages
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {new Date(item.updated_at).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/workspace/${item.session_id}`)}
                        className="btn-3d flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-500 px-3 py-2 text-xs font-semibold text-white hover:from-indigo-500 hover:via-violet-500 hover:to-pink-500 transition-colors cursor-pointer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open Session</span>
                      </button>

                      <button
                        type="button"
                        disabled={deletingId === item.session_id}
                        onClick={() => handleDelete(item.session_id)}
                        className="inline-flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900/60 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 cursor-pointer"
                        title="Delete session"
                        aria-label={`Delete session ${item.session_id}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </Tilt3D>
            );
          })}
        </div>
      )}
    </div>
  );
}
