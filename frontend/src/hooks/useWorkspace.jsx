import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { checkHealth } from '../services/api';

const WorkspaceContext = createContext(null);

const USER_ID_REGEX = /^[a-zA-Z0-9_-]{3,64}$/;
const PROFILE_STORAGE_KEY = 'visionrag_auth_profile';
const LANGUAGE_STORAGE_KEY = 'visionrag_language';

export function WorkspaceProvider({ children }) {
  const [userId, setUserIdState] = useState(() => {
    const saved = localStorage.getItem('visionrag_user_id');
    return saved && USER_ID_REGEX.test(saved) ? saved : 'default_user';
  });

  const [selectedLanguage, setSelectedLanguageState] = useState(() => {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY) || 'Auto';
  });

  const setSelectedLanguage = (lang) => {
    const next = (lang || 'Auto').trim() || 'Auto';
    localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    setSelectedLanguageState(next);
  };

  const [authProfile, setAuthProfile] = useState(() => {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState(null);
  const [healthLoading, setHealthLoading] = useState(true);

  const setUserId = (nextId) => {
    const trimmed = (nextId || '').trim();
    if (!USER_ID_REGEX.test(trimmed)) {
      throw new Error('User ID must be 3-64 characters using letters, numbers, _ or -.');
    }
    localStorage.setItem('visionrag_user_id', trimmed);
    setUserIdState(trimmed);
  };

  const loginUser = (username, displayName = '') => {
    setUserId(username);
    const profile = {
      username: username.trim(),
      displayName: (displayName || username).trim(),
      loggedInAt: new Date().toISOString(),
    };
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    setAuthProfile(profile);
  };

  const logoutUser = () => {
    localStorage.removeItem(PROFILE_STORAGE_KEY);
    localStorage.setItem('visionrag_user_id', 'default_user');
    setAuthProfile(null);
    setUserIdState('default_user');
  };

  const refreshHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const data = await checkHealth();
      setHealth(data);
      setHealthError(null);
    } catch (err) {
      setHealth(null);
      setHealthError(err.message || 'Backend unreachable');
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  return (
    <WorkspaceContext.Provider
      value={{
        userId,
        setUserId,
        selectedLanguage,
        setSelectedLanguage,
        authProfile,
        loginUser,
        logoutUser,
        health,
        healthError,
        healthLoading,
        refreshHealth,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
