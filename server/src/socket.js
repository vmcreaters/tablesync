import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { query } from './db.js';

let ioInstance = null;
const onlineSockets = new Map(); // socketId -> { userId, role, branchId, name }

export function initSocket(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (origin === config.clientOrigin || origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
          return callback(null, true);
        }
        return callback(null, true);
      },
      credentials: true,
    },
    pingTimeout: 20000,
    pingInterval: 10000,
  });

  ioInstance.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) return next(new Error('Authentication required'));

      const decoded = jwt.verify(token, config.jwtSecret);
      const userRes = await query(
        'SELECT id, name, role, branch_id, is_active FROM users WHERE id = $1',
        [decoded.sub]
      );
      if (!userRes.rows.length || !userRes.rows[0].is_active) {
        return next(new Error('Account inactive or not found'));
      }
      socket.user = userRes.rows[0];
      return next();
    } catch {
      return next(new Error('Invalid authentication token'));
    }
  });

  const emitPresence = (branchId) => {
    const members = [];
    const seen = new Set();
    for (const s of onlineSockets.values()) {
      if (s.branchId === branchId && !seen.has(s.userId)) {
        seen.add(s.userId);
        members.push({ userId: s.userId, name: s.name, role: s.role });
      }
    }
    ioInstance.to(`branch:${branchId}`).emit('staff:presence', { count: members.length, members });
  };

  ioInstance.on('connection', (socket) => {
    const { id: userId, role, branch_id: branchId, name } = socket.user;
    socket.join(`branch:${branchId}`);
    socket.join(`branch:${branchId}:role:${role}`);
    socket.join(`user:${userId}`);

    onlineSockets.set(socket.id, { userId, role, branchId, name });
    emitPresence(branchId);

    socket.on('branch:switch', (newBranchId) => {
      if (role !== 'admin' && role !== 'manager') return;
      const parsed = Number(newBranchId);
      if (!parsed || Number.isNaN(parsed)) return;
      socket.leave(`branch:${socket.user.branch_id}`);
      socket.leave(`branch:${socket.user.branch_id}:role:${role}`);
      socket.user.branch_id = parsed;
      socket.join(`branch:${parsed}`);
      socket.join(`branch:${parsed}:role:${role}`);
      onlineSockets.set(socket.id, { userId, role, branchId: parsed, name });
      emitPresence(parsed);
    });

    socket.on('disconnect', () => {
      const entry = onlineSockets.get(socket.id);
      onlineSockets.delete(socket.id);
      if (entry) emitPresence(entry.branchId);
    });
  });

  return ioInstance;
}

export function getIO() {
  return ioInstance;
}

export function emitToBranch(branchId, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(`branch:${branchId}`).emit(event, payload);
}

export function emitToRole(branchId, role, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(`branch:${branchId}:role:${role}`).emit(event, payload);
}

export function emitToUser(userId, event, payload) {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, payload);
}

export function getOnlineStaff(branchId) {
  const seen = new Set();
  const list = [];
  for (const s of onlineSockets.values()) {
    if (s.branchId === branchId && !seen.has(s.userId)) {
      seen.add(s.userId);
      list.push({ userId: s.userId, name: s.name, role: s.role });
    }
  }
  return list;
}
