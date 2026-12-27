import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setSelectedBranchId, setToken } from '../lib/api';
import { disconnectSocket } from '../lib/socket';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [branch, setBranch] = useState(null);
  const [branches, setBranches] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadSession = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const data = await api('/auth/me');
      setUser(data.user);
      setBranch(data.branch);
      setBranches(data.branches || (data.branch ? [data.branch] : []));
      setSettings(data.settings);
      if (data.branch?.id) setSelectedBranchId(data.branch.id);
    } catch {
      setToken(null);
      setUser(null);
      disconnectSocket();
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const login = useCallback(async (email, password, stationRole = undefined, options = {}) => {
    const data = await api('/auth/login', {
      method: 'POST',
      body: {
        email,
        password,
        ...(stationRole ? { station_role: stationRole } : {}),
        ...(options.blockAdmin ? { block_admin: true } : {}),
      },
    });
    setToken(data.token);
    if (data.branch?.id) setSelectedBranchId(data.branch.id);
    setUser(data.user);
    setBranch(data.branch);
    setSettings(data.settings);
    try {
      const me = await api('/auth/me');
      setBranches(me.branches || (data.branch ? [data.branch] : []));
    } catch {
      setBranches(data.branch ? [data.branch] : []);
    }
    return data.user;
  }, []);

  const loginWithGoogle = useCallback(async (credential) => {
    const data = await api('/auth/google', {
      method: 'POST',
      body: { credential },
    });
    setToken(data.token);
    if (data.branch?.id) setSelectedBranchId(data.branch.id);
    setUser(data.user);
    setBranch(data.branch);
    setSettings(data.settings);
    try {
      const me = await api('/auth/me');
      setBranches(me.branches || (data.branch ? [data.branch] : []));
    } catch {
      setBranches(data.branch ? [data.branch] : []);
    }
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    disconnectSocket();
    setToken(null);
    setSelectedBranchId(null);
    setUser(null);
    setBranch(null);
    setBranches([]);
    setSettings(null);
  }, []);

  const switchBranch = useCallback(async (branchId) => {
    setSelectedBranchId(branchId);
    const data = await api('/auth/me');
    setBranch(data.branch);
    setBranches(data.branches || []);
    setSettings(data.settings);
    return data.branch;
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const data = await api('/admin/settings');
      if (data.settings) setSettings(data.settings);
    } catch {
      // ignore
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        branch,
        branches,
        settings,
        loading,
        login,
        loginWithGoogle,
        logout,
        switchBranch,
        setSettings,
        refreshSettings,
        loadSession,
        currency: settings?.currency_symbol || '₹',
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
