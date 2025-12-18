const AuthenticationService = require('../services/auth-service');

const authService = new AuthenticationService();

/**
 * Authentication Middleware
 * 
 * Provides JWT token validation and user session management for protected routes
 */

/**
 * Middleware to authenticate JWT tokens
 */
const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
      return res.status(401).json({
        error: 'Access token required',
        code: 'TOKEN_MISSING'
      });
    }

    const validation = await authService.validateToken(token);

    if (!validation.valid) {
      return res.status(401).json({
        error: 'Invalid or expired token',
        code: 'TOKEN_INVALID',
        details: validation.error
      });
    }

    // Add user info to request
    req.user = validation.user;
    req.tokenData = validation.decoded;

    next();
  } catch (error) {
    console.error('Authentication middleware error:', error);
    return res.status(500).json({
      error: 'Authentication service error',
      code: 'AUTH_SERVICE_ERROR'
    });
  }
};

/**
 * Middleware to check if user has required role
 */
const requireRole = (requiredRole) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }

    if (req.user.role !== requiredRole) {
      return res.status(403).json({
        error: `Access denied. Required role: ${requiredRole}`,
        code: 'INSUFFICIENT_ROLE',
        userRole: req.user.role,
        requiredRole
      });
    }

    next();
  };
};

/**
 * Middleware to check if user has any of the required roles
 */
const requireAnyRole = (requiredRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }

    if (!requiredRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. Required roles: ${requiredRoles.join(', ')}`,
        code: 'INSUFFICIENT_ROLE',
        userRole: req.user.role,
        requiredRoles
      });
    }

    next();
  };
};

/**
 * Middleware to check if user has required permission
 */
const requirePermission = (requiredPermission) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }

    if (!req.user.permissions.includes(requiredPermission)) {
      return res.status(403).json({
        error: `Access denied. Required permission: ${requiredPermission}`,
        code: 'INSUFFICIENT_PERMISSION',
        userPermissions: req.user.permissions,
        requiredPermission
      });
    }

    next();
  };
};

/**
 * Middleware to check if user has any of the required permissions
 */
const requireAnyPermission = (requiredPermissions) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }

    const hasPermission = requiredPermissions.some(permission => 
      req.user.permissions.includes(permission)
    );

    if (!hasPermission) {
      return res.status(403).json({
        error: `Access denied. Required permissions: ${requiredPermissions.join(', ')}`,
        code: 'INSUFFICIENT_PERMISSION',
        userPermissions: req.user.permissions,
        requiredPermissions
      });
    }

    next();
  };
};

/**
 * Middleware to check if user owns the resource or has admin role
 */
const requireOwnershipOrAdmin = (userIdParam = 'userId') => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        code: 'AUTH_REQUIRED'
      });
    }

    const resourceUserId = req.params[userIdParam] || req.body[userIdParam];
    const isOwner = req.user.id === resourceUserId;
    const isAdmin = req.user.role === 'Admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        error: 'Access denied. Must be resource owner or admin',
        code: 'INSUFFICIENT_OWNERSHIP'
      });
    }

    next();
  };
};

/**
 * Optional authentication middleware - adds user info if token is present but doesn't require it
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1];

    if (token) {
      const validation = await authService.validateToken(token);
      if (validation.valid) {
        req.user = validation.user;
        req.tokenData = validation.decoded;
      }
    }

    next();
  } catch (error) {
    // Continue without authentication for optional auth
    next();
  }
};

module.exports = {
  authenticateToken,
  requireRole,
  requireAnyRole,
  requirePermission,
  requireAnyPermission,
  requireOwnershipOrAdmin,
  optionalAuth
};