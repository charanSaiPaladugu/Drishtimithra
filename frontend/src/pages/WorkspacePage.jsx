import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  Database,
  Download,
  Eye,
  FileText,
  Globe,
  Headphones,
  Images,
  Layers,
  Link2,
  Maximize2,
  MessageSquareText,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  UploadCloud,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  analyzeImage,
  askQuestion,
  getHistory,
  getSessionDetail,
  resolveImageUrl,
  transcribeAudio,
  translateTexts,
} from '../services/api';
import { useWorkspace } from '../hooks/useWorkspace';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Tilt3D } from '../components/Tilt3D';
import { MULTI_BATCH_STORAGE_KEY } from './UploadPage';

const RESPONSE_LANGUAGES = [
  { label: 'Auto', langTag: 'en-IN' },
  { label: 'English', langTag: 'en-IN' },
  { label: 'Hindi', langTag: 'hi-IN' },
  { label: 'Telugu', langTag: 'te-IN' },
  { label: 'Tamil', langTag: 'ta-IN' },
  { label: 'Kannada', langTag: 'kn-IN' },
  { label: 'Malayalam', langTag: 'ml-IN' },
  { label: 'Marathi', langTag: 'mr-IN' },
  { label: 'Bengali', langTag: 'bn-IN' },
  { label: 'Gujarati', langTag: 'gu-IN' },
  { label: 'Punjabi', langTag: 'pa-IN' },
  { label: 'Spanish', langTag: 'es-ES' },
  { label: 'French', langTag: 'fr-FR' },
  { label: 'German', langTag: 'de-DE' },
  { label: 'Portuguese', langTag: 'pt-BR' },
  { label: 'Arabic', langTag: 'ar-SA' },
  { label: 'Japanese', langTag: 'ja-JP' },
  { label: 'Chinese', langTag: 'zh-CN' },
];

const DEFAULT_UI_LABELS = {
  pageTitle: 'AI Image Analysis & Visual Chat',
  reanalyze: 'Re-analyze Image',
  runAnalysis: 'Run AI Analysis',
  newImage: 'New Image',
  analysisTitle: 'AI Image Analysis',
  noAnalysis: 'No structured analysis has been generated for this image yet.',
  analyzeNow: 'Analyze Image Now',
  description: 'Description',
  scene: 'Scene & Environment',
  objects: 'Detected Objects',
  insights: 'Contextual Information',
  ocr: 'Extracted Text (OCR)',
  noOcr: 'No legible text detected in this image.',
  copy: 'Copy',
  copied: 'Copied',
  chatTitle: 'Chat with Image',
  useRag: 'Use ChromaDB RAG Context',
  voiceAssistant: 'Voice Assistant',
  askAnythingTitle: 'Ask Anything About This Image',
  askAnythingSubtitle:
    'Questions are answered using the original image, conversation history, and retrieved ChromaDB semantic context.',
  suggestedQuestions: 'Suggested Questions',
  inputPlaceholder: 'Ask a question or use the mic to speak...',
  listeningPlaceholder: 'Listening... speak your question now',
  send: 'Send',
  share: 'Share',
  shareChat: 'Share Chat',
  listen: 'Listen',
  stop: 'Stop',
  thinking: 'Thinking with vision + RAG context...',
};

function encodeSharedPayload(payload) {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeSharedPayload(hashString) {
  if (!hashString || !hashString.startsWith('#shared=')) return null;
  try {
    const raw = hashString.slice('#shared='.length);
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '==='.slice((b64.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

function cleanForSpeech(rawText) {
  return String(rawText || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSpeechChunks(text, maxLen = 210) {
  const clean = cleanForSpeech(text);
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?।])\s+/);
  const chunks = [];
  let buf = '';
  for (const s of sentences) {
    if (!s) continue;
    if ((buf + ' ' + s).trim().length <= maxLen) {
      buf = (buf + ' ' + s).trim();
    } else {
      if (buf) chunks.push(buf);
      if (s.length <= maxLen) {
        buf = s;
      } else {
        for (let i = 0; i < s.length; i += maxLen) {
          chunks.push(s.slice(i, i + maxLen));
        }
        buf = '';
      }
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

function pickVoiceForLang(synth, langTag) {
  const voices = synth.getVoices?.() || [];
  if (!voices.length) return null;
  const lower = (langTag || 'en-IN').toLowerCase();
  const base = lower.split('-')[0];
  return (
    voices.find((v) => v.lang?.toLowerCase() === lower) ||
    voices.find((v) => v.lang?.toLowerCase().startsWith(`${base}-`)) ||
    voices.find((v) => v.lang?.toLowerCase() === base) ||
    null
  );
}

export default function WorkspacePage() {
  const { sessionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { userId, selectedLanguage, setSelectedLanguage } = useWorkspace();

  const [session, setSession] = useState(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(location.state?.initialError || '');
  const [question, setQuestion] = useState('');
  const [includeRag, setIncludeRag] = useState(true);
  const [speechInputLang, setSpeechInputLang] = useState(() => {
    const match = RESPONSE_LANGUAGES.find((l) => l.label === selectedLanguage);
    return match?.langTag || 'en-IN';
  });
  const [voiceAssistantEnabled, setVoiceAssistantEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState(null);
  const [speechNotice, setSpeechNotice] = useState('');
  const [translatingLang, setTranslatingLang] = useState(false);
  const [translatedByLang, setTranslatedByLang] = useState({});
  const [copiedOcr, setCopiedOcr] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [isSharedPreview, setIsSharedPreview] = useState(false);
  const [batchDismissed, setBatchDismissed] = useState(false);
  const [ragByMessageId, setRagByMessageId] = useState({});

  const chatEndRef = useRef(null);
  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const speechRunIdRef = useRef(0);
  const speechKeepAliveRef = useRef(null);
  const inFlightTranslationKeyRef = useRef('');
  const activeTargetRef = useRef('');
  const translatedCacheRef = useRef(translatedByLang);
  translatedCacheRef.current = translatedByLang;
  const voiceAssistantRef = useRef(voiceAssistantEnabled);
  voiceAssistantRef.current = voiceAssistantEnabled;

  const speechRecognitionSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const speechSynthesisSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const loadSession = useCallback(async () => {
    setLoadingSession(true);
    setError('');
    setTranslatedByLang({});
    setIsSharedPreview(false);
    try {
      const sharedSnapshot =
        typeof window !== 'undefined' ? decodeSharedPayload(window.location.hash) : null;
      if (sharedSnapshot && !sessionId) {
        setIsSharedPreview(true);
        setSession({
          session_id: sharedSnapshot.sessionId || 'shared_snapshot',
          image: {
            image_name: sharedSnapshot.imageName || 'Shared Visual Chat',
            image_url: null,
          },
          analysis: sharedSnapshot.analysis || null,
          messages: Array.isArray(sharedSnapshot.messages) ? sharedSnapshot.messages : [],
        });
        if (sharedSnapshot.language && sharedSnapshot.language !== 'Auto') {
          setSelectedLanguage(sharedSnapshot.language);
        }
        return;
      }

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
    } catch (err) {
      setError(err.message || 'Could not load session details.');
      setSession(null);
    } finally {
      setLoadingSession(false);
    }
  }, [sessionId, userId, navigate, setSelectedLanguage]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.messages?.length, sending]);

  useEffect(() => {
    if (speechSynthesisSupported && window.speechSynthesis.getVoices) {
      window.speechSynthesis.getVoices();
    }
    return () => {
      speechRunIdRef.current += 1;
      if (speechKeepAliveRef.current) clearInterval(speechKeepAliveRef.current);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [speechSynthesisSupported]);

  // Translate ALL displayed labels, left-side analysis, and right-side chat messages when language changes
  useEffect(() => {
    if (!session || selectedLanguage === 'Auto') {
      inFlightTranslationKeyRef.current = '';
      activeTargetRef.current = `${session?.session_id || ''}:Auto`;
      setTranslatingLang(false);
      return;
    }

    const currentTarget = `${session.session_id}:${selectedLanguage}`;
    activeTargetRef.current = currentTarget;

    const langCache = translatedCacheRef.current[selectedLanguage] || {
      ui: null,
      analysisKey: null,
      analysis: null,
      messages: {},
    };

    const itemsToTranslate = [];
    const uiKeys = Object.keys(DEFAULT_UI_LABELS);
    const needUi = !langCache.ui;
    if (needUi) {
      uiKeys.forEach((k) => itemsToTranslate.push({ kind: 'ui', key: k, text: DEFAULT_UI_LABELS[k] }));
    }

    const ana = session.analysis;
    const anaKey = ana ? `${ana.analyzed_at || ''}:${ana.description || ''}` : null;
    const needAnalysis = Boolean(ana && langCache.analysisKey !== anaKey);
    if (needAnalysis && ana) {
      if (ana.description) itemsToTranslate.push({ kind: 'ana_desc', text: ana.description });
      if (ana.scene) itemsToTranslate.push({ kind: 'ana_scene', text: ana.scene });
      (ana.objects || []).forEach((obj, idx) =>
        itemsToTranslate.push({ kind: 'ana_obj', idx, text: obj })
      );
      (ana.contextual_insights || []).forEach((ins, idx) =>
        itemsToTranslate.push({ kind: 'ana_ins', idx, text: ins })
      );
      (ana.suggested_questions || []).forEach((sq, idx) =>
        itemsToTranslate.push({ kind: 'ana_sq', idx, text: sq })
      );
    }

    const untranslatedMsgs = (session.messages || []).filter(
      (m) =>
        m.message_content &&
        !String(m.message_id).startsWith('temp_') &&
        !langCache.messages?.[m.message_id]
    );
    untranslatedMsgs.forEach((m) =>
      itemsToTranslate.push({ kind: 'msg', id: m.message_id, text: m.message_content })
    );

    if (itemsToTranslate.length === 0) {
      setTranslatingLang(false);
      return;
    }

    const requestKey = `${currentTarget}:${anaKey || 'none'}:${itemsToTranslate
      .map((it) => `${it.kind}:${it.id || it.key || it.idx || ''}`)
      .join('|')}`;
    if (inFlightTranslationKeyRef.current === requestKey) {
      return;
    }
    inFlightTranslationKeyRef.current = requestKey;
    setTranslatingLang(true);

    translateTexts(
      itemsToTranslate.map((it) => it.text),
      selectedLanguage,
      userId
    )
      .then((res) => {
        if (activeTargetRef.current !== currentTarget) return;
        const out = res.translations || [];
        const latestCache = translatedCacheRef.current[selectedLanguage] || langCache;
        const nextUi = latestCache.ui ? { ...latestCache.ui } : {};
        const nextAna =
          needAnalysis && ana
            ? {
                ...ana,
                objects: [...(ana.objects || [])],
                contextual_insights: [...(ana.contextual_insights || [])],
                suggested_questions: [...(ana.suggested_questions || [])],
              }
            : latestCache.analysis;
        const nextMsgs = { ...(latestCache.messages || {}) };

        itemsToTranslate.forEach((meta, idx) => {
          const val = out[idx] || meta.text;
          if (meta.kind === 'ui') nextUi[meta.key] = val;
          else if (meta.kind === 'ana_desc' && nextAna) nextAna.description = val;
          else if (meta.kind === 'ana_scene' && nextAna) nextAna.scene = val;
          else if (meta.kind === 'ana_obj' && nextAna) nextAna.objects[meta.idx] = val;
          else if (meta.kind === 'ana_ins' && nextAna) nextAna.contextual_insights[meta.idx] = val;
          else if (meta.kind === 'ana_sq' && nextAna) nextAna.suggested_questions[meta.idx] = val;
          else if (meta.kind === 'msg') nextMsgs[meta.id] = val;
        });

        setTranslatedByLang((prev) => ({
          ...prev,
          [selectedLanguage]: {
            ui: nextUi,
            analysisKey: anaKey,
            analysis: nextAna,
            messages: nextMsgs,
          },
        }));
      })
      .catch((err) => {
        if (activeTargetRef.current === currentTarget) {
          setError(err.message || 'Translation failed.');
        }
      })
      .finally(() => {
        if (inFlightTranslationKeyRef.current === requestKey) {
          inFlightTranslationKeyRef.current = '';
        }
        if (activeTargetRef.current === currentTarget) {
          setTranslatingLang(false);
        }
      });
  }, [session, selectedLanguage, userId]);

  const stopSpeaking = useCallback(() => {
    speechRunIdRef.current += 1;
    if (speechKeepAliveRef.current) {
      clearInterval(speechKeepAliveRef.current);
      speechKeepAliveRef.current = null;
    }
    if (speechSynthesisSupported) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  }, [speechSynthesisSupported]);

  const primeSpeech = useCallback(() => {
    if (!speechSynthesisSupported) return;
    try {
      const synth = window.speechSynthesis;
      synth.resume();
      const silent = new SpeechSynthesisUtterance(' ');
      silent.volume = 0;
      silent.rate = 10;
      synth.speak(silent);
    } catch {
      // ignore
    }
  }, [speechSynthesisSupported]);

  const speakText = useCallback(
    (text, messageId = 'voice_assistant') => {
      if (!speechSynthesisSupported) return;
      const chunks = splitSpeechChunks(text);
      if (!chunks.length) return;

      const synth = window.speechSynthesis;
      speechRunIdRef.current += 1;
      const runId = speechRunIdRef.current;
      if (speechKeepAliveRef.current) {
        clearInterval(speechKeepAliveRef.current);
        speechKeepAliveRef.current = null;
      }
      synth.cancel();
      setSpeechNotice('');

      const langMeta = RESPONSE_LANGUAGES.find((l) => l.label === selectedLanguage);
      const langTag = langMeta?.langTag || 'en-IN';
      const voice = pickVoiceForLang(synth, langTag);
      const voicesLoaded = (synth.getVoices?.() || []).length > 0;
      if (voicesLoaded && !voice && selectedLanguage !== 'Auto' && selectedLanguage !== 'English') {
        setSpeechNotice(
          `No ${selectedLanguage} TTS voice installed in this browser (Microsoft Edge includes ${selectedLanguage} voices).`
        );
      }

      setSpeakingId(messageId);
      speechKeepAliveRef.current = setInterval(() => {
        if (synth.speaking && !synth.paused) {
          synth.pause();
          synth.resume();
        }
      }, 10000);

      const finish = () => {
        if (speechKeepAliveRef.current) {
          clearInterval(speechKeepAliveRef.current);
          speechKeepAliveRef.current = null;
        }
        if (speechRunIdRef.current === runId) setSpeakingId(null);
      };

      const speakNext = (idx) => {
        if (speechRunIdRef.current !== runId || idx >= chunks.length) {
          finish();
          return;
        }
        const utterance = new SpeechSynthesisUtterance(chunks[idx]);
        utterance.lang = voice?.lang || langTag;
        if (voice) utterance.voice = voice;
        utterance.rate = 1.0;
        utterance.onend = () => speakNext(idx + 1);
        utterance.onerror = () => finish();
        synth.resume();
        synth.speak(utterance);
      };

      // Small delay after cancel() avoids Chrome dropping the first utterance on Windows
      setTimeout(() => {
        if (speechRunIdRef.current === runId) speakNext(0);
      }, 65);
    },
    [selectedLanguage, speechSynthesisSupported]
  );

  const handleSpeakMessage = (msg, displayText) => {
    if (!speechSynthesisSupported) return;
    if (speakingId === msg.message_id) {
      stopSpeaking();
      return;
    }
    speakText(displayText || msg.message_content, msg.message_id);
  };

  const handleAsk = useCallback(
    async (textOverride = null, forceAutoSpeak = false) => {
      const promptText = (textOverride ?? question).trim();
      if (!promptText || !session?.session_id || sending) return;

      if (forceAutoSpeak || voiceAssistantRef.current) {
        primeSpeech();
      }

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
          selectedLanguage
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
        if (selectedLanguage !== 'Auto') {
          setTranslatedByLang((prev) => {
            const cur = prev[selectedLanguage] || {
              ui: null,
              analysisKey: null,
              analysis: null,
              messages: {},
            };
            return {
              ...prev,
              [selectedLanguage]: {
                ...cur,
                messages: {
                  ...cur.messages,
                  [tempUserMsg.message_id]: promptText,
                  [assistantMsg.message_id]: res.answer,
                },
              },
            };
          });
        }
        setSession((prev) =>
          prev ? { ...prev, messages: [...prev.messages, assistantMsg] } : prev
        );
        if (forceAutoSpeak || voiceAssistantRef.current) {
          speakText(res.answer, res.message_id);
        }
      } catch (err) {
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
    },
    [question, session, sending, selectedLanguage, userId, includeRag, speakText, primeSpeech]
  );

  const finalizeSpokenText = useCallback(
    async (rawSpoken) => {
      let clean = (rawSpoken || '').trim();
      if (!clean) return;

      if (selectedLanguage !== 'Auto') {
        try {
          const tr = await translateTexts([clean], selectedLanguage, userId);
          if (tr?.translations?.[0]?.trim()) {
            clean = tr.translations[0].trim();
          }
        } catch {
          // Keep original transcript if translation endpoint fails
        }
      }

      setQuestion(clean);
      if (voiceAssistantRef.current) {
        handleAsk(clean, true);
      }
    },
    [selectedLanguage, userId, handleAsk]
  );

  const startWhisperRecording = useCallback(async () => {
    if (!navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const chunks = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        setListening(false);
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        if (!chunks.length) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        try {
          const res = await transcribeAudio(blob, userId, speechInputLang);
          if (res?.text) {
            await finalizeSpokenText(res.text);
          }
        } catch (err) {
          setError(err.message || 'Voice transcription failed.');
        }
      };

      setListening(true);
      recorder.start();
    } catch (err) {
      setListening(false);
      setError(err.message || 'Microphone access was denied.');
    }
  }, [userId, speechInputLang, finalizeSpokenText]);

  const handleToggleVoiceInput = () => {
    if (listening) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setListening(false);
      return;
    }

    stopSpeaking();
    primeSpeech();
    setError('');

    if (!speechRecognitionSupported) {
      startWhisperRecording();
      return;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRec();
    recognition.lang = speechInputLang;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    let finalTranscript = '';
    let latestTranscript = '';
    let fellBackToWhisper = false;

    recognition.onstart = () => setListening(true);
    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) finalTranscript += piece + ' ';
        else interim += piece;
      }
      latestTranscript = (finalTranscript + interim).trim();
      setQuestion(latestTranscript);
    };
    recognition.onerror = (event) => {
      setListening(false);
      if (event.error === 'network' || event.error === 'service-not-allowed') {
        fellBackToWhisper = true;
        startWhisperRecording();
        return;
      }
      if (event.error !== 'aborted' && event.error !== 'no-speech') {
        setError(`Voice input error: ${event.error}`);
      }
    };
    recognition.onend = () => {
      setListening(false);
      if (fellBackToWhisper) return;
      const spoken = (finalTranscript.trim() || latestTranscript.trim());
      if (spoken) {
        finalizeSpokenText(spoken);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      startWhisperRecording();
    }
  };

  const handleTranslateDraft = async () => {
    const raw = question.trim();
    if (!raw || selectedLanguage === 'Auto' || translatingLang) return;
    try {
      setTranslatingLang(true);
      const res = await translateTexts([raw], selectedLanguage, userId);
      if (res?.translations?.[0]?.trim()) {
        setQuestion(res.translations[0].trim());
      }
    } catch (err) {
      setError(err.message || 'Translation failed.');
    } finally {
      setTranslatingLang(false);
    }
  };

  const activeLangCache = selectedLanguage !== 'Auto' ? translatedByLang[selectedLanguage] : null;
  const ui = useMemo(
    () => ({ ...DEFAULT_UI_LABELS, ...(activeLangCache?.ui || {}) }),
    [activeLangCache]
  );

  const displayedAnalysis = activeLangCache?.analysis || session?.analysis;
  const analysisSpeechText = useMemo(() => {
    if (!displayedAnalysis) return '';
    return [
      displayedAnalysis.description,
      displayedAnalysis.scene ? `${ui.scene}: ${displayedAnalysis.scene}` : '',
      displayedAnalysis.objects?.length
        ? `${ui.objects}: ${displayedAnalysis.objects.join(', ')}`
        : '',
      ...(displayedAnalysis.contextual_insights || []),
      displayedAnalysis.extracted_text
        ? `${ui.ocr}: ${displayedAnalysis.extracted_text}`
        : '',
    ]
      .filter(Boolean)
      .join('. ');
  }, [displayedAnalysis, ui]);

  const handleToggleVoiceAssistant = () => {
    const next = !voiceAssistantEnabled;
    setVoiceAssistantEnabled(next);
    if (!next) {
      stopSpeaking();
      if (listening && recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        setListening(false);
      }
      return;
    }
    if (analysisSpeechText) {
      speakText(analysisSpeechText, 'analysis_summary');
    }
  };

  const handleRunAnalysis = async () => {
    if (!session?.image?.image_id) return;
    setError('');
    setAnalyzing(true);
    try {
      const analysis = await analyzeImage(
        session.image.image_id,
        session.session_id,
        userId,
        selectedLanguage
      );
      setSession((prev) => (prev ? { ...prev, analysis } : prev));
    } catch (err) {
      setError(err.message || 'Image analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCopyText = async (txt) => {
    if (!txt) return;
    await navigator.clipboard.writeText(txt);
    setCopiedOcr(true);
    setTimeout(() => setCopiedOcr(false), 1800);
  };

  const buildShareTranscript = useCallback(() => {
    if (!session) return '';
    const lines = [
      `# ${ui.pageTitle}`,
      `Image: ${session.image?.image_name || 'Untitled Image'}`,
      `Session: ${session.session_id}`,
      `Language: ${selectedLanguage}`,
      '',
    ];

    if (displayedAnalysis) {
      lines.push(`## ${ui.analysisTitle}`);
      if (displayedAnalysis.description) {
        lines.push(`${ui.description}: ${displayedAnalysis.description}`);
      }
      if (displayedAnalysis.scene) {
        lines.push(`${ui.scene}: ${displayedAnalysis.scene}`);
      }
      if (displayedAnalysis.objects?.length > 0) {
        lines.push(`${ui.objects}: ${displayedAnalysis.objects.join(', ')}`);
      }
      if (displayedAnalysis.contextual_insights?.length > 0) {
        lines.push(`${ui.insights}:`);
        displayedAnalysis.contextual_insights.forEach((item) => {
          lines.push(`- ${item}`);
        });
      }
      if (displayedAnalysis.extracted_text) {
        lines.push(`${ui.ocr}:\n${displayedAnalysis.extracted_text}`);
      }
      lines.push('');
    }

    lines.push(`## ${ui.chatTitle}`);
    if (!session.messages?.length) {
      lines.push('(No messages yet)');
    } else {
      session.messages.forEach((msg) => {
        const speaker = msg.role === 'user' ? 'You' : 'AI Assistant';
        const text = activeLangCache?.messages?.[msg.message_id] || msg.message_content;
        lines.push(`**${speaker}:** ${text}`);
      });
    }

    return lines.join('\n');
  }, [session, ui, selectedLanguage, displayedAnalysis, activeLangCache]);

  const buildShareUrl = useCallback(() => {
    if (!session || typeof window === 'undefined') return '';
    const payload = {
      sessionId: session.session_id,
      imageName: session.image?.image_name || 'Visual Chat',
      language: selectedLanguage,
      analysis: displayedAnalysis
        ? {
            description: displayedAnalysis.description,
            scene: displayedAnalysis.scene,
            objects: displayedAnalysis.objects?.slice(0, 12),
            contextual_insights: displayedAnalysis.contextual_insights?.slice(0, 6),
            extracted_text: displayedAnalysis.extracted_text?.slice(0, 600),
            model_used: displayedAnalysis.model_used,
          }
        : null,
      messages: (session.messages || []).slice(-30).map((msg) => ({
        message_id: msg.message_id,
        role: msg.role,
        message_content: activeLangCache?.messages?.[msg.message_id] || msg.message_content,
      })),
    };
    const encoded = encodeSharedPayload(payload);
    return `${window.location.origin}/workspace#shared=${encoded}`;
  }, [session, selectedLanguage, displayedAnalysis, activeLangCache]);

  const handleCopyTranscript = async () => {
    const text = buildShareTranscript();
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 1800);
  };

  const handleCopyShareLink = async () => {
    const url = buildShareUrl();
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 1800);
  };

  const handleDownloadTranscript = () => {
    const text = buildShareTranscript();
    if (!text) return;
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `visionrag-chat-${session?.session_id || 'export'}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleNativeShare = async () => {
    const text = buildShareTranscript();
    const url = buildShareUrl();
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `VisionRAG Chat — ${session?.image?.image_name || 'Visual Analysis'}`,
          text,
          url,
        });
        return;
      } catch {
        // User cancelled or native share unsupported for payload; fall back cleanly
      }
    }
    await handleCopyTranscript();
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
  const analysis = displayedAnalysis;

  const multiSessions = useMemo(() => {
    if (isSharedPreview || batchDismissed || !session?.session_id) return [];
    let list = Array.isArray(location.state?.multiSessions)
      ? location.state.multiSessions
      : null;
    if (!list) {
      try {
        const raw = sessionStorage.getItem(MULTI_BATCH_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed?.userId === userId && Array.isArray(parsed?.sessions)) {
          list = parsed.sessions;
        }
      } catch {
        list = null;
      }
    }
    if (!list || list.length <= 1) return [];
    const belongs = list.some((item) => item.session_id === session.session_id);
    return belongs ? list : [];
  }, [isSharedPreview, batchDismissed, location.state, session?.session_id, userId]);

  const handleSelectBatchImage = (targetSessionId) => {
    if (!targetSessionId || targetSessionId === session.session_id) return;
    stopSpeaking();
    navigate(`/workspace/${targetSessionId}`, {
      state: { multiSessions },
    });
  };

  return (
    <>
      {imageUrl && (
        <div
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          aria-hidden="true"
        >
          <img
            src={imageUrl}
            alt=""
            className="h-full w-full object-cover scale-125 blur-[96px] saturate-150 opacity-40 dark:opacity-28 transition-all duration-700"
          />
          <div className="absolute inset-0 bg-white/25 dark:bg-slate-950/35" />
        </div>
      )}
      <div className="relative z-10 space-y-5 animate-fade-slide">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {ui.pageTitle}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Session: <code className="font-mono">{session.session_id}</code> • File:{' '}
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {session.image?.image_name}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {!isSharedPreview && (
              <button
                type="button"
                disabled={analyzing}
                onClick={handleRunAnalysis}
                className="btn-3d prism-sheen-3d inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${analyzing ? 'animate-spin' : ''}`} />
                <span>{analysis ? ui.reanalyze : ui.runAnalysis}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="btn-3d inline-flex items-center gap-1.5 rounded-xl border border-amber-300/80 dark:border-stone-700 bg-gradient-to-r from-[#faf4ea] via-rose-50/70 to-teal-50/70 dark:from-stone-800 dark:to-indigo-950/50 px-3.5 py-2 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:border-amber-400 cursor-pointer"
              title={ui.shareChat}
            >
              <Share2 className="h-3.5 w-3.5 text-amber-700 dark:text-amber-300" />
              <span>{ui.share}</span>
            </button>

            <Link
              to="/upload"
              className="btn-3d prism-sheen-3d inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>{ui.newImage}</span>
            </Link>
          </div>
        </div>

        {isSharedPreview && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200/90 dark:border-amber-800/60 bg-gradient-to-r from-amber-50/90 via-rose-50/70 to-teal-50/80 dark:from-stone-900/90 dark:to-indigo-950/60 px-4 py-2.5 text-xs text-stone-700 dark:text-stone-200">
            <span className="font-medium">
              Viewing a shared read-only conversation snapshot. You can still translate, listen, or export it.
            </span>
            <Link
              to="/upload"
              className="font-semibold text-indigo-600 dark:text-indigo-300 hover:underline"
            >
              Analyze a new image →
            </Link>
          </div>
        )}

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

        {/* Separate Multi-Image Switcher Bar (when multiple images were uploaded together) */}
        {multiSessions.length > 1 && (
          <div className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#fdfaf5]/88 dark:bg-stone-900/85 backdrop-blur-md p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-700 dark:text-stone-200">
                <Images className="h-4 w-4 text-indigo-500" />
                <span>Separate Uploaded Images ({multiSessions.length})</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBatchDismissed(true);
                  sessionStorage.removeItem(MULTI_BATCH_STORAGE_KEY);
                }}
                className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                title="Hide image switcher bar"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {multiSessions.map((item, idx) => {
                const isActive = item.session_id === session.session_id;
                const thumbUrl = resolveImageUrl(`/api/images/${item.image_id}`, userId);
                return (
                  <button
                    key={item.session_id}
                    type="button"
                    onClick={() => handleSelectBatchImage(item.session_id)}
                    className={`btn-3d flex items-center gap-3 rounded-xl border p-2 text-left transition-all cursor-pointer ${
                      isActive
                        ? 'border-indigo-500 bg-gradient-to-r from-indigo-50/90 via-amber-50/70 to-teal-50/70 dark:from-indigo-950/60 dark:to-stone-800 ring-2 ring-indigo-500/20'
                        : 'border-stone-200/90 dark:border-stone-800 bg-white/80 dark:bg-stone-950/60 hover:border-amber-400 dark:hover:border-amber-500/60'
                    }`}
                  >
                    <div className="h-11 w-11 rounded-lg bg-slate-100 dark:bg-slate-900 overflow-hidden shrink-0 border border-stone-200/70 dark:border-stone-700">
                      <img
                        src={thumbUrl}
                        alt={`Image ${item.index || idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-block rounded-md bg-gradient-to-r from-amber-100 to-rose-100 dark:from-amber-500/25 dark:to-indigo-500/25 px-1.5 py-0.5 text-[10px] font-bold text-stone-800 dark:text-amber-200">
                          Image {item.index || idx + 1}
                        </span>
                        {isActive && (
                          <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-300">
                            • Active
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate mt-0.5">
                        {item.image_name}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Split Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Image + Structured Analysis */}
          <div className="lg:col-span-5 space-y-5">
            {/* Uploaded Image Card */}
            <Tilt3D
              maxTilt={6}
              scale={1.01}
              className="rounded-2xl border border-indigo-200/70 dark:border-indigo-900/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md overflow-hidden shadow-md shadow-indigo-500/10"
            >
              <div className="relative bg-slate-100 dark:bg-slate-950 flex items-center justify-center min-h-56 max-h-80 overflow-hidden">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={session.image?.image_name || 'Uploaded image'}
                    className="max-h-80 w-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                    <div className="float-tilt-3d h-12 w-12 rounded-2xl bg-gradient-to-br from-amber-100 via-rose-100 to-teal-100 dark:from-stone-800 dark:to-indigo-900/50 flex items-center justify-center text-amber-700 dark:text-amber-300 shadow-sm">
                      <Share2 className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {session.image?.image_name || 'Shared Visual Chat'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Shared chat transcript snapshot
                    </p>
                  </div>
                )}
                {analyzing && <div className="scan-beam-3d" aria-hidden="true" />}
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setZoomOpen(true)}
                    className="btn-3d absolute bottom-3 right-3 rounded-lg bg-slate-900/75 text-white p-2 hover:bg-slate-900 transition-colors cursor-pointer"
                    title="Expand image"
                  >
                    <Maximize2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </Tilt3D>

            {/* Structured Analysis Results */}
            <div className="depth-panel-3d rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#fdfaf5]/82 dark:bg-stone-900/80 backdrop-blur-md p-5 space-y-5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <Eye className="h-4 w-4 text-indigo-500" />
                  <span>{ui.analysisTitle}</span>
                </div>
                <div className="flex items-center gap-2">
                  {analysis && speechSynthesisSupported && (
                    <button
                      type="button"
                      onClick={() => {
                        if (speakingId === 'analysis_summary') stopSpeaking();
                        else speakText(analysisSpeechText, 'analysis_summary');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-white/80 dark:bg-stone-800 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 cursor-pointer"
                      title={speakingId === 'analysis_summary' ? 'Stop reading analysis' : 'Read analysis aloud'}
                    >
                      {speakingId === 'analysis_summary' ? (
                        <>
                          <VolumeX className="h-3.5 w-3.5" />
                          <span>{ui.stop}</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-3.5 w-3.5" />
                          <span>{ui.listen}</span>
                        </>
                      )}
                    </button>
                  )}
                  {analysis?.model_used && (
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                      {analysis.model_used}
                    </span>
                  )}
                </div>
              </div>

              {analyzing ? (
                <div className="py-8 flex justify-center">
                  <LoadingSpinner label="Running Groq Vision analysis..." />
                </div>
              ) : !analysis ? (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 text-sm text-slate-600 dark:text-slate-400 space-y-3">
                  <p>{ui.noAnalysis}</p>
                  <button
                    type="button"
                    onClick={handleRunAnalysis}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{ui.analyzeNow}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4 text-sm">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                      {ui.description}
                    </h3>
                    <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                      {analysis.description}
                    </p>
                  </div>

                  {analysis.scene && (
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        {ui.scene}
                      </h3>
                      <p className="text-slate-700 dark:text-slate-300">{analysis.scene}</p>
                    </div>
                  )}

                  {analysis.objects?.length > 0 && (
                    <div>
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                        <Layers className="h-3.5 w-3.5" />
                        <span>{ui.objects}</span>
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {analysis.objects.map((obj, idx) => (
                          <span
                            key={`${obj}-${idx}`}
                            className="chip-3d rounded-lg border border-amber-200/80 dark:border-stone-700 bg-gradient-to-r from-[#faf4ea] via-rose-50/70 to-teal-50/70 dark:from-stone-800 dark:to-indigo-950/40 px-2.5 py-1 text-xs font-medium text-stone-700 dark:text-stone-200"
                          >
                            {obj}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {analysis.contextual_insights?.length > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        {ui.insights}
                      </h3>
                      <ul className="space-y-1.5 list-disc list-inside text-slate-700 dark:text-slate-300">
                        {analysis.contextual_insights.map((insight, idx) => (
                          <li key={idx}>{insight}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <FileText className="h-3.5 w-3.5" />
                        <span>{ui.ocr}</span>
                      </h3>
                      {analysis.extracted_text && (
                        <button
                          type="button"
                          onClick={() => handleCopyText(analysis.extracted_text)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          {copiedOcr ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> {ui.copied}
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> {ui.copy}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                      {analysis.extracted_text || ui.noOcr}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: AI Chat Interface */}
          <div className="depth-panel-3d lg:col-span-7 flex flex-col rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-[#fdfaf5]/82 dark:bg-stone-900/80 backdrop-blur-md shadow-xs h-[680px]">
            {/* Chat Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <MessageSquareText className="h-4 w-4 text-indigo-500" />
                <span>{ui.chatTitle}</span>
                {translatingLang && (
                  <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-300 animate-pulse">
                    ({selectedLanguage}...)
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* Whole-Text Target Language Selector */}
                <label
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
                  title="Translate entire workspace & responses to selected language"
                >
                  <Globe className="h-3.5 w-3.5 text-indigo-500" />
                  <select
                    aria-label="Response language"
                    value={selectedLanguage}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSelectedLanguage(next);
                      const meta = RESPONSE_LANGUAGES.find((l) => l.label === next);
                      if (meta) setSpeechInputLang(meta.langTag);
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-indigo-500 focus:outline-none cursor-pointer"
                  >
                    {RESPONSE_LANGUAGES.map((opt) => (
                      <option key={opt.label} value={opt.label}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Voice Assistant Auto-Speak & Hands-Free Mode */}
                <button
                  type="button"
                  onClick={handleToggleVoiceAssistant}
                  className={`btn-3d inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all cursor-pointer ${
                    voiceAssistantEnabled
                      ? 'ring-pulse-3d border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-500/60 dark:bg-indigo-500/20 dark:text-indigo-200'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                  title="Toggle hands-free Voice Assistant (auto-submits speech and speaks answers)"
                >
                  <Headphones className="h-3.5 w-3.5" />
                  <span>{ui.voiceAssistant}</span>
                </button>

                {/* Share Chat Button */}
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="btn-3d inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 dark:border-stone-700 bg-gradient-to-r from-[#faf4ea] to-teal-50/70 dark:from-stone-800 dark:to-indigo-950/50 px-2.5 py-1 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:border-amber-400 transition-all cursor-pointer"
                  title={ui.shareChat}
                >
                  <Share2 className="h-3.5 w-3.5 text-amber-700 dark:text-amber-300" />
                  <span>{ui.share}</span>
                </button>

                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeRag}
                    onChange={(e) => setIncludeRag(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <Database className="h-3.5 w-3.5 text-cyan-500" />
                  <span>{ui.useRag}</span>
                </label>
              </div>
            </div>

            {/* Active Voice Assistant Status Strip */}
            {(voiceAssistantEnabled || listening || speakingId || speechNotice) && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/70 dark:bg-indigo-950/35 px-5 py-2 text-xs">
                <div className="flex items-center gap-2 font-medium text-indigo-700 dark:text-indigo-200">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      listening
                        ? 'bg-rose-500 animate-ping'
                        : speakingId
                          ? 'bg-emerald-500 animate-pulse'
                          : sending
                            ? 'bg-amber-500 animate-pulse'
                            : 'bg-indigo-500'
                    }`}
                  />
                  <span>
                    {listening
                      ? 'Voice Assistant: Listening...'
                      : speakingId
                        ? `Voice Assistant: Speaking (${selectedLanguage})...`
                        : sending
                          ? 'Voice Assistant: Generating reply...'
                          : speechNotice || `Voice Assistant Active (${selectedLanguage}) — tap Mic to speak`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {analysisSpeechText && (
                    <button
                      type="button"
                      onClick={() => {
                        if (speakingId === 'analysis_summary') stopSpeaking();
                        else speakText(analysisSpeechText, 'analysis_summary');
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-indigo-500/15 px-2.5 py-0.5 font-semibold text-indigo-700 dark:text-indigo-200 hover:bg-indigo-500/25 cursor-pointer"
                      title="Read left-side AI Image Analysis aloud"
                    >
                      <Volume2 className="h-3 w-3" />
                      <span>{speakingId === 'analysis_summary' ? ui.stop : ui.analysisTitle}</span>
                    </button>
                  )}
                  {speakingId && (
                    <button
                      type="button"
                      onClick={stopSpeaking}
                      className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                    >
                      <VolumeX className="h-3 w-3" />
                      <span>{ui.stop}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleToggleVoiceInput}
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-0.5 font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    {listening ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                    <span>{listening ? ui.stop : 'Speak'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Messages List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {session.messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                  <div className="float-tilt-3d h-12 w-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shadow-sm">
                    <Bot className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      {ui.askAnythingTitle}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {ui.askAnythingSubtitle}
                    </p>
                  </div>

                  {analysis?.suggested_questions?.length > 0 && (
                    <div className="w-full space-y-2 pt-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {ui.suggestedQuestions}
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
                  const displayedText =
                    activeLangCache?.messages?.[msg.message_id] || msg.message_content;

                  return (
                    <div
                      key={msg.message_id}
                      className={`chat-pop-3d flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      {!isUser && (
                        <div className="brand-3d h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center text-white shrink-0 mt-1 shadow-sm">
                          <Bot className="h-4 w-4" />
                        </div>
                      )}

                      <div className={`max-w-[82%] space-y-1.5 ${isUser ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                            isUser
                              ? 'bubble-3d-user bg-indigo-600 text-white rounded-br-sm'
                              : 'bubble-3d-ai bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm'
                          }`}
                        >
                          {displayedText}
                        </div>

                        {!isUser && speechSynthesisSupported && (
                          <button
                            type="button"
                            onClick={() => handleSpeakMessage(msg, displayedText)}
                            className="inline-flex items-center gap-1 pl-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                            title={speakingId === msg.message_id ? 'Stop speaking' : 'Listen to answer'}
                          >
                            {speakingId === msg.message_id ? (
                              <>
                                <VolumeX className="h-3.5 w-3.5" />
                                <span>{ui.stop}</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3.5 w-3.5" />
                                <span>{ui.listen}</span>
                              </>
                            )}
                          </button>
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
                    <LoadingSpinner size="sm" label={ui.thinking} />
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Input Bar with Voice Translator Mic */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAsk();
              }}
              className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-2"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1">
                <label className="inline-flex items-center gap-1.5">
                  <Mic className="h-3 w-3 text-indigo-500" />
                  <span>Voice Input:</span>
                  <select
                    aria-label="Voice input language"
                    value={speechInputLang}
                    onChange={(e) => setSpeechInputLang(e.target.value)}
                    className="rounded border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {RESPONSE_LANGUAGES.filter((l) => l.label !== 'Auto').map((opt) => (
                      <option key={`mic-${opt.label}`} value={opt.langTag}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                {selectedLanguage !== 'Auto' && (
                  <span>
                    Translating to{' '}
                    <strong className="text-indigo-600 dark:text-indigo-300">
                      {selectedLanguage}
                    </strong>
                  </span>
                )}
              </div>

              <div className="flex items-end gap-2">
                <textarea
                  rows={1}
                  value={question}
                  disabled={isSharedPreview}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleAsk();
                    }
                  }}
                  placeholder={
                    isSharedPreview
                      ? 'Shared snapshot (read-only) — upload an image to continue chatting'
                      : listening
                        ? ui.listeningPlaceholder
                        : ui.inputPlaceholder
                  }
                  className="flex-1 resize-none rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
                />
                {selectedLanguage !== 'Auto' && question.trim() && !isSharedPreview && (
                  <button
                    type="button"
                    onClick={handleTranslateDraft}
                    disabled={translatingLang || sending}
                    className="btn-3d inline-flex items-center gap-1 rounded-xl border border-indigo-200 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 px-3 py-3 text-xs font-semibold text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-50 cursor-pointer"
                    title={`Translate typed text into ${selectedLanguage}`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Translate</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleVoiceInput}
                  disabled={sending || isSharedPreview}
                  className={`btn-3d inline-flex items-center justify-center rounded-xl border px-3.5 py-3 text-sm font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                    listening
                      ? 'border-rose-400 bg-rose-500 text-white animate-pulse'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                  title={listening ? 'Stop voice input' : 'Speak to translate & ask'}
                  aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <button
                  type="submit"
                  disabled={sending || isSharedPreview || !question.trim()}
                  className="btn-3d prism-sheen-3d inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-500 px-4 py-3 text-sm font-semibold text-white hover:from-indigo-500 hover:to-pink-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  aria-label="Send message"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">{ui.send}</span>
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

      {/* 3D Share Chat Modal (outside animate-fade-slide so fixed inset-0 covers full viewport) */}
      {shareOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShareOpen(false)}
        >
          <div
            className="modal-pop-3d w-full max-w-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <Tilt3D
              maxTilt={4}
              scale={1}
              className="prism-sheen-3d rounded-3xl border border-stone-200/90 dark:border-stone-700 bg-gradient-to-br from-[#fdfaf5] via-[#faf4ea] to-teal-50/70 dark:from-stone-900 dark:via-stone-900 dark:to-indigo-950/80 p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="brand-3d h-11 w-11 rounded-2xl bg-gradient-to-br from-amber-500 via-rose-500 to-indigo-500 flex items-center justify-center text-white shadow-md">
                    <Share2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      {ui.shareChat}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Share analysis &amp; chat ({selectedLanguage}) via link, text, or Markdown file
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  className="rounded-xl p-1.5 text-slate-500 hover:bg-stone-200/60 dark:hover:bg-stone-800 cursor-pointer"
                  aria-label="Close share dialog"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white/80 dark:bg-slate-950/70 p-4 max-h-56 overflow-y-auto text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                {buildShareTranscript()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyTranscript}
                  className="btn-3d inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white/90 dark:bg-stone-800 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-amber-400 cursor-pointer"
                >
                  {shareCopied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-500" />
                      <span>Chat Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-indigo-500" />
                      <span>Copy Full Chat</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="btn-3d inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white/90 dark:bg-stone-800 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-400 cursor-pointer"
                >
                  {linkCopied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-500" />
                      <span>Share Link Copied!</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                      <span>Copy Shareable Link</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadTranscript}
                  className="btn-3d inline-flex items-center justify-center gap-2 rounded-xl border border-amber-300/80 dark:border-stone-700 bg-gradient-to-r from-[#faf4ea] to-amber-50/80 dark:from-stone-800 dark:to-stone-800 px-4 py-2.5 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:border-amber-400 cursor-pointer"
                >
                  <Download className="h-4 w-4 text-amber-700 dark:text-amber-300" />
                  <span>Download Markdown (.md)</span>
                </button>

                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="btn-3d prism-sheen-3d inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-500 px-4 py-2.5 text-xs font-semibold text-white hover:from-indigo-500 hover:to-pink-500 cursor-pointer"
                >
                  <Share2 className="h-4 w-4" />
                  <span>
                    {typeof navigator !== 'undefined' && navigator.share
                      ? 'Share via Device'
                      : 'Quick Copy & Share'}
                  </span>
                </button>
              </div>
            </Tilt3D>
          </div>
        </div>
      )}
    </>
  );
}
