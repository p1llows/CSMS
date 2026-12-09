import axios from 'axios';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext.jsx';

const TermContext = createContext({
  currentTerm: null,
  archivedTerms: [],
  allTerms: [],
  selectedTermId: null,
  selectedTerm: null,
  isArchivedView: false,
  selectTerm: () => {},
  resetToActiveTerm: () => {},
  refreshTerms: async () => {},
});

export const TermProvider = ({ children }) => {
  const { user } = useAuth();
  const [termsState, setTermsState] = useState({ current: null, archived: [], all: [] });
  const [selectedTermId, setSelectedTermId] = useState(null);

  const refreshTerms = useCallback(async () => {
    if (!user) return;
    try {
      const res = await axios.get('/api/settings/terms');
      const data = res.data || {};
      const current = data.current || null;
      const archived = Array.isArray(data.archived) ? data.archived : [];
      const all = Array.isArray(data.all)
        ? data.all
        : [current, ...archived].filter((t) => t && t.id);

      setTermsState({ current, archived, all });
      setSelectedTermId((prev) => {
        if (prev && all.some((t) => t.id === prev)) return prev;
        return current?.id || null;
      });
    } catch (err) {
      console.error('Failed to load terms:', err);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setTermsState({ current: null, archived: [], all: [] });
      setSelectedTermId(null);
      delete axios.defaults.headers.common['x-term-id'];
      return;
    }
    refreshTerms();
    const onUpdated = () => refreshTerms();
    window.addEventListener('settings:academic-updated', onUpdated);
    return () => window.removeEventListener('settings:academic-updated', onUpdated);
  }, [user, refreshTerms]);

  useEffect(() => {
    if (selectedTermId) {
      axios.defaults.headers.common['x-term-id'] = String(selectedTermId);
    } else {
      delete axios.defaults.headers.common['x-term-id'];
    }
  }, [selectedTermId]);

  const selectTerm = useCallback((termId) => {
    const id = Number(termId);
    if (Number.isFinite(id) && id > 0) {
      axios.defaults.headers.common['x-term-id'] = String(id);
      setSelectedTermId(id);
    }
  }, []);

  const resetToActiveTerm = useCallback(() => {
    const activeId = termsState.current?.id;
    if (activeId) {
      axios.defaults.headers.common['x-term-id'] = String(activeId);
      setSelectedTermId(activeId);
    }
  }, [termsState.current]);

  const selectedTerm =
    termsState.all.find((t) => t.id === selectedTermId) || termsState.current || null;
  const isArchivedView = Boolean(
    selectedTerm && termsState.current?.id && selectedTerm.id !== termsState.current.id
  );

  return (
    <TermContext.Provider
      value={{
        currentTerm: termsState.current,
        archivedTerms: termsState.archived,
        allTerms: termsState.all,
        selectedTermId,
        selectedTerm,
        isArchivedView,
        selectTerm,
        resetToActiveTerm,
        refreshTerms,
      }}
    >
      {children}
    </TermContext.Provider>
  );
};

export const useTerm = () => useContext(TermContext);
