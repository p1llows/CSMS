import axios from 'axios';
import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';

const parsedIdleMinutes = Number(import.meta.env.VITE_IDLE_TIMEOUT_MINUTES);
const IDLE_TIMEOUT_MS =
  (Number.isFinite(parsedIdleMinutes) && parsedIdleMinutes > 0 ? parsedIdleMinutes : 30) * 60 * 1000;

axios.defaults.withCredentials = true;

const AuthContext = createContext();

const getStoredViewMode = () => {
  try {
    const v = localStorage.getItem('csms_view_mode');
    return v === 'admin' ? 'admin' : 'student';
  } catch {
    return 'student';
  }
};

// Ensure initial requests (including /api/auth/profile) carry the view preference
axios.defaults.headers.common['x-csms-view'] = getStoredViewMode();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState(getStoredViewMode);
  const [sessionExpired, setSessionExpired] = useState(false);
  const lastActivityRef = useRef(Date.now());
  const clearSessionExpired = useCallback(() => setSessionExpired(false), []);

  useEffect(() => {
    // Remove any legacy token left in localStorage from older versions
    try {
      localStorage.removeItem('token');
    } catch {}
    fetchUserProfile();

    // Auto-clear session when the JWT expires and any API call returns 401
    const interceptorId = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        const status = error?.response?.status;
        const url = String(error?.config?.url || '');
        const isAuthAction =
          url.includes('/api/auth/login') ||
          url.includes('/api/auth/register') ||
          url.includes('/api/auth/logout');
        if (status === 401 && !isAuthAction) {
          if (!url.includes('/api/auth/profile')) {
            setSessionExpired(true);
          }
          try {
            localStorage.removeItem('csms_view_mode');
          } catch {}
          axios.defaults.headers.common['x-csms-view'] = 'student';
          setViewMode('student');
          setUser(null);
        }
        return Promise.reject(error);
      }
    );

    return () => {
      axios.interceptors.response.eject(interceptorId);
    };
  }, []);

  const fetchUserProfile = async () => {
    try {
      const response = await axios.get('/api/auth/profile');
      const u = response.data || null;
      if (u) {
        setUser({ ...u, role: String(u.role || '').toUpperCase() });
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const login = async (email, password) => {
    try {
      setSessionExpired(false);
      const response = await axios.post('/api/auth/login', { email, password });
      const { user: userData } = response.data;
      setUser(userData ? { ...userData, role: String(userData.role || '').toUpperCase() } : null);
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.error || 'Login failed'
      };
    }
  };

  const register = async (userData) => {
    try {
      const response = await axios.post('/api/auth/register', userData);
      return { success: true, user: response.data?.user || null };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.error || 'Registration failed'
      };
    }
  };

  const toggleViewMode = () => {
    if (!user?.isSbo) return null;
    const nextMode = viewMode === 'admin' ? 'student' : 'admin';
    try {
      localStorage.setItem('csms_view_mode', nextMode);
    } catch {}
    axios.defaults.headers.common['x-csms-view'] = nextMode;
    setViewMode(nextMode);
    setUser((prev) => (prev ? { ...prev, role: nextMode === 'student' ? 'STUDENT' : 'ADMIN' } : prev));
    return nextMode;
  };

  const logout = useCallback(async () => {
    try {
      await axios.post('/api/auth/logout');
    } catch {
      // Ignore network errors during logout; clear client state regardless
    } finally {
      try {
        localStorage.removeItem('csms_view_mode');
      } catch {}
      axios.defaults.headers.common['x-csms-view'] = 'student';
      setViewMode('student');
      setUser(null);
    }
  }, []);

  useEffect(() => {
    if (!user) return undefined;

    lastActivityRef.current = Date.now();
    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const checkIdle = () => {
      if (Date.now() - lastActivityRef.current >= IDLE_TIMEOUT_MS) {
        setSessionExpired(true);
        logout();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkIdle();
      }
    };

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll', 'mousemove'];
    events.forEach((evt) => window.addEventListener(evt, markActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibilityChange);
    const intervalId = window.setInterval(checkIdle, 30 * 1000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, markActivity));
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [user, logout]);

  const value = {
    user,
    viewMode,
    toggleViewMode,
    login,
    register,
    logout,
    loading,
    sessionExpired,
    clearSessionExpired
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
