import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  Database,
  Eye,
  FileText,
  Languages,
  Layers,
  Maximize2,
  MessageSquareText,
  Pause,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  UploadCloud,
  User,
  Volume2,
  X,
} from 'lucide-react';
import {
  analyzeImage,
  askQuestion,
  getHistory,
  getSessionDetail,
  resolveImageUrl,
} from '../services/api';
import { useWorkspace } from '../hooks/useWorkspace';
import { PLAYBACK_RATES, useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { getUiLabels, SUPPORTED_LANGUAGES } from '../utils/languages';

export default function WorkspacePage() {
  const { sessionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { userId } = useWorkspace();

  const [session, setSession] = useState(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(location.state?.initialError || '');
  const [question, setQuestion] = useState('');
  const [includeRag, setIncludeRag] = useState(true);
  const [targetLanguage, setTargetLanguage] = useState(
    location.state?.targetLanguage || 'English'
  );
  const [copiedOcrOriginal, setCopiedOcrOriginal] = useState(false);
  const [copiedOcrTranslated, setCopiedOcrTranslated] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [ragByMessageId, setRagByMessageId] = useState({});

  const tts = useSpeechSynthesis(targetLanguage);
  const chatEndRef = useRef(null);

  const loadSession = useCallback(async () => {
    setLoadingSession(true);
    setError((prev) => prev || '');
    try {
      let targetId = sessionId;
      if (!targetId) {
        const hist = await getHistory(userId);
        if (hist.sessions && hist.sessions.length > 0) {
          targetId = hist.sessions[0].session_id;
          navigate(`/workspace/${targetId}`, { replace: true });
          return;
        }
        setSession(null);
        return;
      }
      const detail = await getSessionDetail(targetId, userId);
      setSession(detail);
      const resolvedLang =
        detail?.target_language ||
        detail?.analysis?.target_language ||
        location.state?.targetLanguage ||
        'English';
      setTargetLanguage(resolvedLang);
    } catch (err) {
      setError(err.message || 'Could not load session details.');
      setSession(null);
    } finally {
      setLoadingSession(false);
    }
  }, [sessionId, userId, navigate, location.state?.targetLanguage]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.messages?.length, sending]);

  const handleRunAnalysis = async (languageOverride = null) => {
    if (!session?.image?.image_id) return;
    tts.stop();
    const activeLang = languageOverride || targetLanguage;
    setError('');
    setAnalyzing(true);
    try {
      const analysis = await analyzeImage(
        session.image.image_id,
        session.session_id,
        userId,
        activeLang
      );
      setSession((prev) =>
        prev ? { ...prev, target_language: activeLang, analysis } : prev
      );
    } catch (err) {
      setError(err.message || 'Image analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleLanguageChange = async (nextLang) => {
    setTargetLanguage(nextLang);
    if (session?.image?.image_id) {
      await handleRunAnalysis(nextLang);
    }
  };

  const handleAsk = async (textOverride = null) => {
    const promptText = (textOverride ?? question).trim();
    if (!promptText || !session?.session_id || sending) return;

    setError('');
    setSending(true);
    if (!textOverride) setQuestion('');

    const tempUserMsg = {
      message_id: `temp_${Date.now()}`,
      session_id: session.session_id,
      role: 'user',
      message_content: promptText,
      timestamp: new Date().toISOString(),
    };

    setSession((prev) =>
      prev ? { ...prev, messages: [...prev.messages, tempUserMsg] } : prev
    );

    try {
      const res = await askQuestion(
        session.session_id,
        promptText,
        userId,
        includeRag,
        targetLanguage
      );
      const assistantMsg = {
        message_id: res.message_id,
        session_id: res.session_id,
        role: 'assistant',
        message_content: res.answer,
        timestamp: res.timestamp,
      };
      if (res.retrieved_context?.length) {
        setRagByMessageId((prev) => ({
          ...prev,
          [res.message_id]: res.retrieved_context,
        }));
      }
      setSession((prev) =>
        prev ? { ...prev, messages: [...prev.messages, assistantMsg] } : prev
      );
    } catch (err) {
      // Remove optimistic user message since backend only saves on successful completion
      setSession((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.filter((m) => m.message_id !== tempUserMsg.message_id),
            }
          : prev
      );
      if (!textOverride) setQuestion(promptText);
      setError(err.message || 'Failed to generate AI response.');
    } finally {
      setSending(false);
    }
  };

  const handleCopyText = async (txt, kind) => {
    if (!txt) return;
    await navigator.clipboard.writeText(txt);
    if (kind === 'translated') {
      setCopiedOcrTranslated(true);
      setTimeout(() => setCopiedOcrTranslated(false), 1800);
    } else {
      setCopiedOcrOriginal(true);
      setTimeout(() => setCopiedOcrOriginal(false), 1800);
    }
  };

  if (loadingSession) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <LoadingSpinner size="lg" label="Loading AI Workspace..." />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="max-w-xl mx-auto my-12 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4 animate-fade-slide">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
          <UploadCloud className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          No Active Image Session
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {error || 'Upload an image to inspect AI-extracted insights and start a multimodal chat.'}
        </p>
        <Link
          to="/upload"
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 transition-colors"
        >
          <UploadCloud className="h-4 w-4" />
          <span>Upload an Image</span>
        </Link>
      </div>
    );
  }

  const imageUrl = resolveImageUrl(session.image?.image_url, userId);
  const analysis = session.analysis;
  const labels = getUiLabels(targetLanguage);
  const originalOcr = analysis?.extracted_text || '';
  const translatedOcr = analysis?.translated_extracted_text || originalOcr;

  return (
    <div className="space-y-5 animate-fade-slide">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            AI Image Analysis &amp; Visual Chat
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Session: <code className="font-mono">{session.session_id}</code> • File:{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {session.image?.image_name}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5">
            <label
              htmlFor="workspace-output-language"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              <Languages className="h-3.5 w-3.5 text-indigo-500" />
              <span>Select Output Language</span>
            </label>
            <select
              id="workspace-output-language"
              value={targetLanguage}
              disabled={analyzing || sending}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none disabled:opacity-60"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={analyzing}
            onClick={() => handleRunAnalysis()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${analyzing ? 'animate-spin' : ''}`} />
            <span>{analysis ? labels.reanalyzeImage : labels.analyzeImageNow}</span>
          </button>

          <Link
            to="/upload"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors"
          >
            <UploadCloud className="h-3.5 w-3.5" />
            <span>New Image</span>
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="flex-1">{error}</div>
          <button
            type="button"
            onClick={() => setError('')}
            className="text-rose-500 hover:text-rose-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Image + Structured Analysis */}
        <div className="lg:col-span-5 space-y-5">
          {/* Uploaded Image Card */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            <div className="relative bg-slate-100 dark:bg-slate-950 flex items-center justify-center min-h-56 max-h-80">
              {imageUrl && (
                <img
                  src={imageUrl}
                  alt={session.image?.image_name || 'Uploaded image'}
                  className="max-h-80 w-full object-contain"
                />
              )}
              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                className="absolute bottom-3 right-3 rounded-lg bg-slate-900/75 text-white p-2 hover:bg-slate-900 transition-colors cursor-pointer"
                title="Expand image"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Structured Analysis Results */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Eye className="h-4 w-4 text-indigo-500" />
                <span>{labels.aiImageAnalysis}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                  {targetLanguage}
                </span>
                {analysis?.model_used && (
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                    {analysis.model_used}
                  </span>
                )}
              </div>
            </div>

            {analyzing ? (
              <div className="py-8 flex justify-center">
                <LoadingSpinner label={labels.analyzing} />
              </div>
            ) : !analysis ? (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 text-sm text-slate-600 dark:text-slate-400 space-y-3">
                <p>No structured analysis has been generated for this image yet.</p>
                <button
                  type="button"
                  onClick={() => handleRunAnalysis()}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{labels.analyzeImageNow}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4 text-sm">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {labels.description}
                    </h3>
                    <SectionListenButton
                      id="description"
                      text={analysis.description}
                      tts={tts}
                      labels={labels}
                    />
                  </div>
                  <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                    {analysis.description}
                  </p>
                  <InlineAudioControls
                    id="description"
                    text={analysis.description}
                    tts={tts}
                    labels={labels}
                    alwaysShowBar
                  />
                  {tts.ttsNotice && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                      <span>{tts.ttsNotice}</span>
                      <button
                        type="button"
                        onClick={tts.dismissNotice}
                        className="text-amber-600 hover:text-amber-800 dark:text-amber-400 cursor-pointer"
                        aria-label="Dismiss audio notice"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>

                {analysis.scene && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {labels.sceneAndEnvironment}
                      </h3>
                      <SectionListenButton
                        id="scene"
                        text={analysis.scene}
                        tts={tts}
                        labels={labels}
                      />
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">{analysis.scene}</p>
                    {tts.activeId === 'scene' && (
                      <InlineAudioControls
                        id="scene"
                        text={analysis.scene}
                        tts={tts}
                        labels={labels}
                      />
                    )}
                  </div>
                )}

                {analysis.objects?.length > 0 && (
                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      <Layers className="h-3.5 w-3.5" />
                      <span>{labels.detectedObjects}</span>
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.objects.map((obj, idx) => (
                        <span
                          key={`${obj}-${idx}`}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200"
                        >
                          {obj}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {analysis.contextual_insights?.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {labels.contextualInfo}
                      </h3>
                      <SectionListenButton
                        id="context"
                        text={analysis.contextual_insights.join('. ')}
                        tts={tts}
                        labels={labels}
                      />
                    </div>
                    <ul className="space-y-1.5 list-disc list-inside text-slate-700 dark:text-slate-300">
                      {analysis.contextual_insights.map((insight, idx) => (
                        <li key={idx}>{insight}</li>
                      ))}
                    </ul>
                    {tts.activeId === 'context' && (
                      <InlineAudioControls
                        id="context"
                        text={analysis.contextual_insights.join('. ')}
                        tts={tts}
                        labels={labels}
                      />
                    )}
                  </div>
                )}

                <div className="space-y-3">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <FileText className="h-3.5 w-3.5" />
                    <span>{labels.extractedTextOcr}</span>
                  </h3>

                  {/* Original Extracted Text View */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {labels.originalExtractedText}
                      </span>
                      {originalOcr && (
                        <button
                          type="button"
                          onClick={() => handleCopyText(originalOcr, 'original')}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          {copiedOcrOriginal ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> {labels.copied}
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> {labels.copy}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                      {originalOcr || labels.noOcrDetected}
                    </div>
                  </div>

                  {/* Translated Extracted Text View */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                        {labels.translatedExtractedText} ({targetLanguage})
                      </span>
                      {translatedOcr && (
                        <button
                          type="button"
                          onClick={() => handleCopyText(translatedOcr, 'translated')}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          {copiedOcrTranslated ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> {labels.copied}
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> {labels.copy}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <div className="rounded-xl border border-indigo-200/70 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/25 p-3 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {translatedOcr || labels.noOcrDetected}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: AI Chat Interface */}
        <div className="lg:col-span-7 flex flex-col rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs h-[680px]">
          {/* Chat Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <MessageSquareText className="h-4 w-4 text-indigo-500" />
              <span>{labels.chatWithImage}</span>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeRag}
                onChange={(e) => setIncludeRag(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <Database className="h-3.5 w-3.5 text-cyan-500" />
              <span>Use ChromaDB RAG Context</span>
            </label>
          </div>

          {/* Messages List */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {session.messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                <div className="h-12 w-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                  <Bot className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white">
                    {labels.askAnythingTitle}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {labels.askAnythingSubtitle}
                  </p>
                </div>

                {analysis?.suggested_questions?.length > 0 && (
                  <div className="w-full space-y-2 pt-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {labels.suggestedQuestions}
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {analysis.suggested_questions.map((q, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleAsk(q)}
                          className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/60 dark:bg-indigo-950/40 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors cursor-pointer text-left"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              session.messages.map((msg) => {
                const isUser = msg.role === 'user';
                const ragSources = ragByMessageId[msg.message_id];

                return (
                  <div
                    key={msg.message_id}
                    className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white shrink-0 mt-1">
                        <Bot className="h-4 w-4" />
                      </div>
                    )}

                    <div className={`max-w-[82%] space-y-1.5 ${isUser ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                          isUser
                            ? 'bg-indigo-600 text-white rounded-br-sm'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm'
                        }`}
                      >
                        {msg.message_content}
                      </div>

                      {!isUser && msg.message_content && (
                        <div className="space-y-1.5 pl-1">
                          <SectionListenButton
                            id={`chat:${msg.message_id}`}
                            text={msg.message_content}
                            tts={tts}
                            labels={labels}
                          />
                          {tts.activeId === `chat:${msg.message_id}` && (
                            <InlineAudioControls
                              id={`chat:${msg.message_id}`}
                              text={msg.message_content}
                              tts={tts}
                              labels={labels}
                            />
                          )}
                        </div>
                      )}

                      {ragSources && ragSources.length > 0 && (
                        <details className="text-[11px] text-slate-500 dark:text-slate-400 pl-1">
                          <summary className="cursor-pointer hover:text-indigo-600 dark:hover:text-indigo-400 font-medium">
                            Retrieved {ragSources.length} vector context chunk(s)
                          </summary>
                          <div className="mt-1.5 space-y-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5">
                            {ragSources.map((src) => (
                              <div key={src.id} className="text-[11px]">
                                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                                  [{src.metadata?.chunk_type || 'context'} • {Math.round(src.score * 100)}%]
                                </span>{' '}
                                <span className="text-slate-600 dark:text-slate-300">{src.text}</span>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>

                    {isUser && (
                      <div className="h-8 w-8 rounded-xl bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 mt-1">
                        <User className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {sending && (
              <div className="flex gap-3 justify-start">
                <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white shrink-0">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="rounded-2xl rounded-bl-sm bg-slate-100 dark:bg-slate-800 px-4 py-3">
                  <LoadingSpinner size="sm" label={labels.thinking} />
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Chat Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk();
            }}
            className="border-t border-slate-200 dark:border-slate-800 p-4"
          >
            <div className="flex items-end gap-2.5">
              <textarea
                rows={1}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleAsk();
                  }
                }}
                placeholder={labels.chatPlaceholder}
                className="flex-1 resize-none rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              <button
                type="submit"
                disabled={sending || !question.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">{labels.send}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {zoomOpen && imageUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            className="absolute top-4 right-4 rounded-full bg-white/15 p-2.5 text-white hover:bg-white/25 cursor-pointer"
            aria-label="Close expanded image"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={imageUrl}
            alt={session.image?.image_name || 'Zoomed image'}
            className="max-h-[90vh] max-w-[92vw] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

function SectionListenButton({ id, text, tts, labels }) {
  const isCurrent = tts.activeId === id;
  const isPlaying = isCurrent && tts.status === 'playing';
  const isPaused = isCurrent && tts.status === 'paused';

  const buttonLabel = isPlaying
    ? labels.pause
    : isPaused
      ? labels.resume
      : labels.listen;

  return (
    <button
      type="button"
      disabled={!tts.isSupported || !text?.trim()}
      onClick={() => tts.togglePlayPause(id, text)}
      title={
        tts.isSupported
          ? `${buttonLabel} (${tts.locale})`
          : 'Text-to-speech is not supported in this browser'
      }
      aria-label={buttonLabel}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
        isCurrent
          ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300'
      }`}
    >
      {isPlaying ? (
        <Pause className="h-3.5 w-3.5" />
      ) : isPaused ? (
        <Play className="h-3.5 w-3.5" />
      ) : (
        <Volume2 className="h-3.5 w-3.5" />
      )}
      <span>{buttonLabel}</span>
    </button>
  );
}

function InlineAudioControls({ id, text, tts, labels, alwaysShowBar = false }) {
  const isCurrent = tts.activeId === id;
  const isPlaying = isCurrent && tts.status === 'playing';
  const isPaused = isCurrent && tts.status === 'paused';

  if (!alwaysShowBar && !isCurrent) return null;

  const playPauseLabel = isPlaying
    ? labels.pause
    : isPaused
      ? labels.resume
      : labels.listen;

  return (
    <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/80 px-3 py-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!tts.isSupported || !text?.trim()}
            onClick={() => tts.togglePlayPause(id, text)}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{playPauseLabel}</span>
          </button>

          <button
            type="button"
            disabled={!isCurrent}
            onClick={tts.stop}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Square className="h-3 w-3" />
            <span>{labels.stop}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {isCurrent ? `${tts.progress}%` : tts.locale}
          </span>
          <select
            aria-label="Playback speed"
            value={tts.rate}
            onChange={(e) => tts.setRate(Number(e.target.value))}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 focus:border-indigo-500 focus:outline-none cursor-pointer"
          >
            {PLAYBACK_RATES.map((r) => (
              <option key={r} value={r}>
                {r}x
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Audio Progress Indicator */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={isCurrent ? tts.progress : 0}
        className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-200"
          style={{ width: `${isCurrent ? tts.progress : 0}%` }}
        />
      </div>
    </div>
  );
}
