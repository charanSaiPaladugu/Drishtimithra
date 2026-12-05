import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { checkHealth } from '../services/api';

const WorkspaceContext = createContext(null);

const USER_ID_REGEX = /^[a-zA-Z0-9_-]{3,64}$/;

export function WorkspaceProvider({ children }) {
  const [userId, setUserIdState] = useState(() => {
    const saved = localStorage.getItem('visionrag_user_id');
    return saved && USER_ID_REGEX.test(saved) ? saved : 'default_user';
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
