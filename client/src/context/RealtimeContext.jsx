import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { connectSocket, disconnectSocket } from '../lib/socket';
import { isSoundEnabled, playAlertSound, setSoundEnabled as persistSound } from '../lib/sound';
import { useAuth } from './AuthContext';

const RealtimeContext = createContext(null);

export function RealtimeProvider({ children }) {
  const { user, branch, setSettings } = useAuth();
  const [connected, setConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);
  const [onlineMembers, setOnlineMembers] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [soundOn, setSoundOn] = useState(isSoundEnabled());
  const listenersRef = useRef(new Map());

  const pushToast = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const next = { id, severity: 'info', ...toast };
    setToasts((prev) => [next, ...prev].slice(0, 5));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toggleSound = useCallback(() => {
    setSoundOn((prev) => {
      const next = !prev;
      persistSound(next);
      return next;
    });
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const [nRes, aRes] = await Promise.all([api('/notifications'), api('/announcements')]);
      setNotifications(nRes.notifications || []);
      setAnnouncements(aRes.announcements || []);
    } catch {
      // ignore
    }
  }, [user]);

  const acknowledgeNotification = useCallback(async (id) => {
    try {
      await api(`/notifications/${id}/acknowledge`, { method: 'PATCH' });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true, acknowledged_at: new Date().toISOString() } : n))
      );
    } catch {
      // ignore
    }
  }, []);

  const acknowledgeAll = useCallback(async () => {
    try {
      await api('/notifications/acknowledge-all', { method: 'POST' });
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true, acknowledged_at: n.acknowledged_at || now })));
    } catch {
      // ignore
    }
  }, []);

  const subscribe = useCallback((event, handler) => {
    if (!listenersRef.current.has(event)) {
      listenersRef.current.set(event, new Set());
    }
    listenersRef.current.get(event).add(handler);
    return () => {
      listenersRef.current.get(event)?.delete(handler);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      disconnectSocket();
      setConnected(false);
      setNotifications([]);
      setAnnouncements([]);
      return;
    }

    refreshNotifications();
    const socket = connectSocket();
    if (!socket) return;

    const dispatch = (event, payload) => {
      const set = listenersRef.current.get(event);
      if (set) {
        for (const fn of set) {
          try {
            fn(payload);
          } catch (e) {
            console.error(`Listener error for ${event}:`, e);
          }
        }
      }
    };

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    const onPresence = (data) => {
      setOnlineCount(data?.count || 1);
      setOnlineMembers(data?.members || []);
    };
    const onNotification = (notif) => {
      setNotifications((prev) => [notif, ...prev.filter((n) => n.id !== notif.id)].slice(0, 60));
      const soundKind =
        notif.type === 'item_ready'
          ? 'ready'
          : notif.type === 'new_order'
          ? 'new_order'
          : notif.severity === 'urgent' || notif.type === 'delayed_order'
          ? 'urgent'
          : 'info';
      playAlertSound(soundKind);
      pushToast({ title: notif.title, message: notif.message, severity: notif.severity });
      dispatch('notification:new', notif);
    };
    const onAnnouncement = (ann) => {
      setAnnouncements((prev) => [ann, ...prev.filter((a) => a.id !== ann.id)].slice(0, 30));
      dispatch('announcement:created', ann);
    };
    const onSettings = (s) => {
      setSettings(s);
      dispatch('settings:updated', s);
    };

    const domainEvents = [
      'table:updated',
      'table:deleted',
      'order:created',
      'order:updated',
      'order:item:updated',
      'order:delayed',
      'order:priority',
      'menu:availability',
      'menu:updated',
      'request:created',
      'request:updated',
      'complaint:created',
      'complaint:updated',
      'inventory:low_stock',
      'notification:info',
    ];

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('staff:presence', onPresence);
    socket.on('notification:new', onNotification);
    socket.on('announcement:created', onAnnouncement);
    socket.on('settings:updated', onSettings);
    if (socket.connected) setConnected(true);

    const boundHandlers = domainEvents.map((ev) => {
      const fn = (payload) => {
        if (ev === 'notification:info' && payload?.title) {
          pushToast({ title: payload.title, message: payload.message, severity: 'info' });
        }
        dispatch(ev, payload);
      };
      socket.on(ev, fn);
      return [ev, fn];
    });

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('staff:presence', onPresence);
      socket.off('notification:new', onNotification);
      socket.off('announcement:created', onAnnouncement);
      socket.off('settings:updated', onSettings);
      for (const [ev, fn] of boundHandlers) {
        socket.off(ev, fn);
      }
    };
  }, [user, refreshNotifications, pushToast, setSettings]);

  // Switch Socket.IO room when manager/admin switches branch
  useEffect(() => {
    const socket = connectSocket();
    if (socket && connected && branch?.id) {
      socket.emit('branch:switch', branch.id);
      refreshNotifications();
    }
  }, [branch?.id, connected, refreshNotifications]);

  const unreadCount = notifications.filter((n) => !n.acknowledged_at).length;

  return (
    <RealtimeContext.Provider
      value={{
        connected,
        onlineCount,
        onlineMembers,
        notifications,
        unreadCount,
        announcements,
        toasts,
        soundOn,
        toggleSound,
        pushToast,
        dismissToast,
        subscribe,
        refreshNotifications,
        acknowledgeNotification,
        acknowledgeAll,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used inside RealtimeProvider');
  return ctx;
}
