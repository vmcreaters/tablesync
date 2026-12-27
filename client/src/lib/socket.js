import { io } from 'socket.io-client';
import { getToken } from './api';

let socketInstance = null;

export function connectSocket() {
  const token = getToken();
  if (!token) return null;

  if (socketInstance) {
    if (socketInstance.auth?.token !== token) {
      socketInstance.disconnect();
      socketInstance = null;
    } else {
      if (!socketInstance.connected) socketInstance.connect();
      return socketInstance;
    }
  }

  socketInstance = io('/', {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
  });

  return socketInstance;
}

export function getSocket() {
  return socketInstance;
}

export function disconnectSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
