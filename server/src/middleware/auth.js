import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db.js';

export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      branchId: user.branch_id,
      email: user.email,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const decoded = jwt.verify(token, config.jwtSecret);
    const result = await query(
      `SELECT id, branch_id, name, email, role, phone, avatar_initials, station, permissions, is_active
       FROM users WHERE id = $1`,
      [decoded.sub]
    );

    if (!result.rows.length) {
      return res.status(401).json({ error: 'User account not found' });
    }

    const user = result.rows[0];
    if (!user.is_active) {
      return res.status(403).json({ error: 'Account has been deactivated' });
    }

    // Allow admin/manager to target another branch via query/header if valid
    let activeBranchId = user.branch_id;
    const requestedBranch = req.headers['x-branch-id'] || req.query.branchId;
    if (requestedBranch && ['admin', 'manager'].includes(user.role)) {
      const parsed = Number(requestedBranch);
      if (Number.isInteger(parsed) && parsed > 0) {
        activeBranchId = parsed;
      }
    }

    req.user = user;
    req.branchId = activeBranchId;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    return res.status(401).json({ error: 'Invalid authentication token' });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: `Access restricted. Required role: ${roles.join(' or ')}` });
    }
    return next();
  };
}

export function requirePermission(permissionKey, fallbackRoles = ['admin', 'manager']) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.role === 'admin') return next();
    const perms = req.user.permissions || {};
    if (perms[permissionKey] === true || fallbackRoles.includes(req.user.role)) {
      if (perms[permissionKey] === false && !['admin'].includes(req.user.role)) {
        return res.status(403).json({ error: `Permission denied: ${permissionKey}` });
      }
      return next();
    }
    return res.status(403).json({ error: `Permission denied: ${permissionKey}` });
  };
}

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(err, req, res, _next) {
  console.error(`[API Error] ${req.method} ${req.originalUrl}:`, err);
  if (err.name === 'ZodError') {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
    });
  }
  if (err.code === '23505') {
    return res.status(409).json({ error: 'Duplicate record detected', detail: err.detail || '' });
  }
  if (err.code === '23503') {
    return res.status(400).json({ error: 'Referenced record does not exist or is still in use' });
  }
  return res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
}
