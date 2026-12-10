import { createContext, useContext, useState, useEffect } from 'react';
import api from '../lib/api';
import toast from 'react-hot-toast';
import { restoreSession } from './restoreSession';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('sapphireiq_token');
    if (!token) {
      localStorage.removeItem('sapphireiq_user');
      setLoading(false);
      return undefined;
    }

    let active = true;
    let cachedUser = null;
    try {
      cachedUser = JSON.parse(localStorage.getItem('sapphireiq_user'));
    } catch (error) {
      localStorage.removeItem('sapphireiq_user');
    }

    restoreSession({
      profileRequest: () => api.get('/auth/profile'),
      cachedUser,
      onAuthenticated: (restoredUser) => {
        if (!active) return;
        setUser(restoredUser);
        if (restoredUser) {
          localStorage.setItem('sapphireiq_user', JSON.stringify(restoredUser));
        }
      },
      onUnauthenticated: () => {
        if (!active) return;
        localStorage.removeItem('sapphireiq_token');
        localStorage.removeItem('sapphireiq_user');
        setUser(null);
        toast.error('Your session expired or your account is unavailable. Please sign in again.');
      },
      onConnectionError: (message) => {
        if (active) toast.error(message);
      },
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  const login = (token, userData) => {
    localStorage.setItem('sapphireiq_token', token);
    localStorage.setItem('sapphireiq_user', JSON.stringify(userData));
    setUser(userData);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
      toast.success('You have signed out.');
    } catch (error) {
      if (error.response?.status !== 401) {
        toast.error('Signed out here, but the server could not invalidate all active sessions.');
      }
    } finally {
      localStorage.removeItem('sapphireiq_token');
      localStorage.removeItem('sapphireiq_user');
      setUser(null);
    }
  };

  const updateUser = (data) => {
    const updated = { ...user, ...data };
    localStorage.setItem('sapphireiq_user', JSON.stringify(updated));
    setUser(updated);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};