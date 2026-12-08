import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getLanguageLocale } from '../utils/languages';

export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5];

/**
 * Pick the best matching Web Speech voice for a target BCP-47 locale.
 * Falls back from exact locale (e.g. "te-IN") to base language (e.g. "te").
 */
export function selectBestVoice(voices, locale) {
  if (!Array.isArray(voices) || voices.length === 0 || !locale) return null;
  const normalizedLocale = locale.toLowerCase();
  const baseLang = normalizedLocale.split('-')[0];

  const exactMatches = voices.filter(
    (v) => (v.lang || '').toLowerCase() === normalizedLocale
  );
  if (exactMatches.length > 0) {
    return (
      exactMatches.find((v) => /natural|google|microsoft/i.test(v.name)) ||
      exactMatches[0]
    );
  }

  const prefixMatches = voices.filter((v) => {
    const lang = (v.lang || '').toLowerCase();
    return lang === baseLang || lang.startsWith(`${baseLang}-`);
  });
  if (prefixMatches.length > 0) {
    return (
      prefixMatches.find((v) => /natural|google|microsoft/i.test(v.name)) ||
      prefixMatches[0]
    );
  }

  return null;
}

/**
 * Reusable Web Speech API (speechSynthesis) controller with single-active-section
 * playback, Play/Pause/Stop, speed control, voice matching, and progress tracking.
 */
export function useSpeechSynthesis(language = 'English') {
  const isSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [voices, setVoices] = useState(() =>
    isSupported ? window.speechSynthesis.getVoices() : []
  );
  const [activeId, setActiveId] = useState(null);
  const [status, setStatus] = useState('idle'); // 'idle' | 'playing' | 'paused'
  const [rate, setRateState] = useState(1);
  const [progress, setProgress] = useState(0);
  const [ttsNotice, setTtsNotice] = useState('');

  const playbackMetaRef = useRef({
    id: null,
    fullText: '',
    offset: 0,
    lastCharIndex: 0,
    boundaryFired: false,
    startedAt: 0,
    accumulatedMs: 0,
    rate: 1,
    locale: getLanguageLocale(language),
    sessionToken: 0,
  });

  const timerRef = useRef(null);

  const locale = useMemo(() => getLanguageLocale(language), [language]);
  const matchedVoice = useMemo(
    () => selectBestVoice(voices, locale),
    [voices, locale]
  );

  useEffect(() => {
    if (!isSupported) return undefined;
    const synth = window.speechSynthesis;
    const updateVoices = () => {
      setVoices(synth.getVoices());
    };
    updateVoices();
    synth.addEventListener?.('voiceschanged', updateVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', updateVoices);
    };
  }, [isSupported]);

  const clearProgressTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    clearProgressTimer();
    playbackMetaRef.current.sessionToken += 1;
    playbackMetaRef.current.id = null;
    playbackMetaRef.current.fullText = '';
    playbackMetaRef.current.offset = 0;
    playbackMetaRef.current.lastCharIndex = 0;
    playbackMetaRef.current.boundaryFired = false;
    playbackMetaRef.current.accumulatedMs = 0;

    if (isSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel quirks
      }
    }
    setActiveId(null);
    setStatus('idle');
    setProgress(0);
  }, [clearProgressTimer, isSupported]);

  // Stop active playback when switching language or unmounting
  useEffect(() => {
    stop();
    setTtsNotice('');
  }, [language, stop]);

  useEffect(() => () => stop(), [stop]);

  const startTimer = useCallback(
    (token) => {
      clearProgressTimer();
      timerRef.current = setInterval(() => {
        const meta = playbackMetaRef.current;
        if (meta.sessionToken !== token || !meta.fullText) return;
        if (meta.boundaryFired) return;

        const elapsedMs = meta.accumulatedMs + (Date.now() - meta.startedAt);
        // Estimate ~13 chars/sec at 1x speed when browser does not emit onboundary events
        const estimatedChars = (elapsedMs / 1000) * 13 * meta.rate;
        const pct = Math.min(
          95,
          Math.max(2, Math.round(((meta.offset + estimatedChars) / meta.fullText.length) * 100))
        );
        setProgress(pct);
      }, 200);
    },
    [clearProgressTimer]
  );

  const launchUtterance = useCallback(
    (id, fullText, offset, nextRate) => {
      if (!isSupported) {
        setTtsNotice('Text-to-speech is not supported in this browser.');
        return;
      }

      const trimmed = (fullText || '').trim();
      if (!trimmed) return;

      const sliceText = offset > 0 ? trimmed.slice(offset).trimStart() : trimmed;
      if (!sliceText) {
        stop();
        return;
      }

      clearProgressTimer();
      const synth = window.speechSynthesis;
      try {
        synth.cancel();
      } catch {
        // Ignore cancel errors
      }

      const token = playbackMetaRef.current.sessionToken + 1;
      playbackMetaRef.current = {
        id,
        fullText: trimmed,
        offset,
        lastCharIndex: offset,
        boundaryFired: false,
        startedAt: Date.now(),
        accumulatedMs: 0,
        rate: nextRate,
        locale,
        sessionToken: token,
      };

      const utterance = new SpeechSynthesisUtterance(sliceText);
      utterance.lang = locale;
      utterance.rate = nextRate;

      const availableVoices = synth.getVoices();
      const voice = selectBestVoice(availableVoices, locale);
      if (voice) {
        utterance.voice = voice;
        setTtsNotice('');
      } else if (availableVoices.length > 0) {
        setTtsNotice(
          `No dedicated ${language} voice is installed in this browser; using default fallback voice (${locale}).`
        );
      } else {
        setTtsNotice('');
      }

      utterance.onstart = () => {
        if (playbackMetaRef.current.sessionToken !== token) return;
        playbackMetaRef.current.startedAt = Date.now();
        setActiveId(id);
        setStatus('playing');
        startTimer(token);
      };

      utterance.onboundary = (event) => {
        if (playbackMetaRef.current.sessionToken !== token) return;
        if (typeof event.charIndex === 'number') {
          const absoluteIdx = offset + event.charIndex;
          playbackMetaRef.current.boundaryFired = true;
          playbackMetaRef.current.lastCharIndex = absoluteIdx;
          const pct = Math.min(
            99,
            Math.max(1, Math.round((absoluteIdx / trimmed.length) * 100))
          );
          setProgress(pct);
        }
      };

      utterance.onpause = () => {
        if (playbackMetaRef.current.sessionToken !== token) return;
        playbackMetaRef.current.accumulatedMs +=
          Date.now() - playbackMetaRef.current.startedAt;
        clearProgressTimer();
        setStatus('paused');
      };

      utterance.onresume = () => {
        if (playbackMetaRef.current.sessionToken !== token) return;
        playbackMetaRef.current.startedAt = Date.now();
        setStatus('playing');
        startTimer(token);
      };

      utterance.onend = () => {
        if (playbackMetaRef.current.sessionToken !== token) return;
        clearProgressTimer();
        setProgress(100);
        setTimeout(() => {
          if (playbackMetaRef.current.sessionToken !== token) return;
          setActiveId(null);
          setStatus('idle');
          setProgress(0);
        }, 250);
      };

      utterance.onerror = (event) => {
        if (playbackMetaRef.current.sessionToken !== token) return;
        // 'interrupted' / 'canceled' happen normally when switching sections or stopping
        if (event?.error === 'interrupted' || event?.error === 'canceled') {
          return;
        }
        clearProgressTimer();
        setActiveId(null);
        setStatus('idle');
        setProgress(0);
        setTtsNotice(
          `Unable to play ${language} audio (${event?.error || 'voice unavailable'}).`
        );
      };

      setActiveId(id);
      setStatus('playing');
      if (offset === 0) setProgress(0);
      synth.speak(utterance);
      startTimer(token);
    },
    [clearProgressTimer, isSupported, language, locale, startTimer, stop]
  );

  const speak = useCallback(
    (id, text) => {
      launchUtterance(id, text, 0, rate);
    },
    [launchUtterance, rate]
  );

  const pause = useCallback(() => {
    if (!isSupported || status !== 'playing') return;
    playbackMetaRef.current.accumulatedMs +=
      Date.now() - playbackMetaRef.current.startedAt;
    clearProgressTimer();
    window.speechSynthesis.pause();
    setStatus('paused');
  }, [clearProgressTimer, isSupported, status]);

  const resume = useCallback(() => {
    if (!isSupported || status !== 'paused') return;
    playbackMetaRef.current.startedAt = Date.now();
    window.speechSynthesis.resume();
    setStatus('playing');
    startTimer(playbackMetaRef.current.sessionToken);
  }, [isSupported, startTimer, status]);

  const togglePlayPause = useCallback(
    (id, text) => {
      if (activeId === id) {
        if (status === 'playing') {
          pause();
          return;
        }
        if (status === 'paused') {
          resume();
          return;
        }
      }
      speak(id, text);
    },
    [activeId, pause, resume, speak, status]
  );

  const setRate = useCallback(
    (nextRate) => {
      setRateState(nextRate);
      const meta = playbackMetaRef.current;
      if (activeId && meta.fullText && (status === 'playing' || status === 'paused')) {
        let resumeOffset = meta.lastCharIndex || 0;
        if (!meta.boundaryFired && progress > 0 && progress < 95) {
          resumeOffset = Math.floor((progress / 100) * meta.fullText.length);
        }
        // Align to nearest word boundary so words aren't clipped mid-syllable
        if (resumeOffset > 0 && resumeOffset < meta.fullText.length) {
          const prevSpace = meta.fullText.lastIndexOf(' ', resumeOffset);
          resumeOffset = prevSpace > 0 ? prevSpace + 1 : resumeOffset;
        }
        launchUtterance(activeId, meta.fullText, resumeOffset, nextRate);
      }
    },
    [activeId, launchUtterance, progress, status]
  );

  return {
    isSupported,
    locale,
    matchedVoice,
    activeId,
    status,
    rate,
    progress,
    ttsNotice,
    speak,
    pause,
    resume,
    stop,
    togglePlayPause,
    setRate,
    dismissNotice: () => setTtsNotice(''),
  };
}
