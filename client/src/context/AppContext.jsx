import { createContext, useContext, useEffect, useState } from 'react';
import { api, getData } from '../api';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [unread, setUnread] = useState(0);

  async function refreshUser() {
    try {
      setUser(await getData('/auth/me'));
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }

  async function refreshUnread() {
    try {
      const notifications = await getData('/notifications', { limit: 1 });
      setUnread(notifications.unread);
    } catch {
      setUnread(0);
    }
  }

  useEffect(() => { refreshUser(); }, []);
  useEffect(() => {
    if (user) refreshUnread();
    else setUnread(0);
  }, [user]);

  async function login(details) {
    const response = await api.post('/auth/login', details);
    setUser(response.data.data);
    return response.data.data;
  }

  async function logout() {
    await api.post('/auth/logout');
    setUser(null);
  }

  return <AppContext.Provider value={{ user, authLoading, unread, refreshUnread, refreshUser, login, logout }}>{children}</AppContext.Provider>;
}

export const useApp = () => useContext(AppContext);
