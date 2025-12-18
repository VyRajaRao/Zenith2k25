const express = require('express');
const RBACService = require('../services/rbac-service');
const { authenticateToken, requireRole, requirePermission } = require('../middleware/auth-middleware');

const router = express.Router();
const rbacService = new RBACService();

/**
 * RBAC Management Routes
 * 
 * Provides endpoints for role and permission management
 */

/**
 * GET /rbac/permissions
 * Get all system permissions
 */
router.get('/permissions', authenticateToken, requireRole('Admin'), async (req, res) => {
  try {
    const result = rbacService.getSystemPermissions();
    res.json(result);
  } catch (error) {
    console.error('Get permissions error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * GET /rbac/roles
 * Get all roles
 */
router.get('/roles', authenticateToken, requireRole('Admin'), async (req, res) => {
  try {
    const result = await rbacService.getAllRoles();

    if (!result.success) {
      return res.status(500).json({
        error: result.error,
        code: 'GET_ROLES_FAILED'
      });
    }

    res.json({
      success: true,
      roles: result.roles
    });

  } catch (error) {
    console.error('Get roles error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * POST /rbac/roles
 * Create new role
 */
router.post('/roles', authenticateToken, requireRole('Admin'), async (req, res) => {
  try {
    const { name, description, permissions } = req.body;

    if (!name || !permissions || !Array.isArray(permissions)) {
      return res.status(400).json({
        error: 'Name and permissions array are required',
        code: 'MISSING_ROLE_DATA'
      });
    }

    const result = await rbacService.createRole({
      name,
      description: description || `${name} role`,
      permissions
    });

    if (!result.success) {
      return res.status(400).json({
        error: result.error,
        code: 'CREATE_ROLE_FAILED'
      });
    }

    res.status(201).json({
      success: true,
      message: 'Role created successfully',
      role: result.role
    });

  } catch (error) {
    console.error('Create role error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * PUT /rbac/roles/:roleId/permissions
 * Update role permissions
 */
router.put('/roles/:roleId/permissions', authenticateToken, requireRole('Admin'), async (req, res) => {
  try {
    const { roleId } = req.params;
    const { permissions } = req.body;

    if (!permissions || !Array.isArray(permissions)) {
      return res.status(400).json({
        error: 'Permissions array is required',
        code: 'MISSING_PERMISSIONS'
      });
    }

    const result = await rbacService.updateRolePermissions(roleId, permissions);

    if (!result.success) {
      return res.status(400).json({
        error: result.error,
        code: 'UPDATE_PERMISSIONS_FAILED'
      });
    }

    res.json({
      success: true,
      message: result.message
    });

  } catch (error) {
    console.error('Update role permissions error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * POST /rbac/users/:userId/role
 * Assign role to user
 */
router.post('/users/:userId/role', authenticateToken, requireRole('Admin'), async (req, res) => {
  try {
    const { userId } = req.params;
    const { roleId } = req.body;

    if (!roleId) {
      return res.status(400).json({
        error: 'Role ID is required',
        code: 'MISSING_ROLE_ID'
      });
    }

    const result = await rbacService.assignRole(userId, roleId);

    if (!result.success) {
      return res.status(400).json({
        error: result.error,
        code: 'ASSIGN_ROLE_FAILED'
      });
    }

    res.json({
      success: true,
      message: result.message
    });

  } catch (error) {
    console.error('Assign role error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * GET /rbac/users/:userId/permissions
 * Get user permissions
 */
router.get('/users/:userId/permissions', authenticateToken, async (req, res) => {
  try {
    const { userId } = req.params;

    // Users can view their own permissions, admins can view any user's permissions
    if (req.user.id !== userId && req.user.role !== 'Admin') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'INSUFFICIENT_PERMISSION'
      });
    }

    const result = await rbacService.getUserPermissions(userId);

    if (!result.success) {
      return res.status(404).json({
        error: result.error,
        code: 'USER_NOT_FOUND'
      });
    }

    res.json({
      success: true,
      user: result.user
    });

  } catch (error) {
    console.error('Get user permissions error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * POST /rbac/check-permission
 * Check if user has specific permission
 */
router.post('/check-permission', authenticateToken, async (req, res) => {
  try {
    const { permission, userId } = req.body;
    const targetUserId = userId || req.user.id;

    // Users can check their own permissions, admins can check any user's permissions
    if (req.user.id !== targetUserId && req.user.role !== 'Admin') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'INSUFFICIENT_PERMISSION'
      });
    }

    if (!permission) {
      return res.status(400).json({
        error: 'Permission is required',
        code: 'MISSING_PERMISSION'
      });
    }

    const result = await rbacService.hasPermission(targetUserId, permission);

    res.json({
      success: true,
      hasPermission: result.hasPermission,
      reason: result.reason,
      userRole: result.userRole
    });

  } catch (error) {
    console.error('Check permission error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * POST /rbac/check-role
 * Check if user has specific role
 */
router.post('/check-role', authenticateToken, async (req, res) => {
  try {
    const { role, userId } = req.body;
    const targetUserId = userId || req.user.id;

    // Users can check their own role, admins can check any user's role
    if (req.user.id !== targetUserId && req.user.role !== 'Admin') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'INSUFFICIENT_PERMISSION'
      });
    }

    if (!role) {
      return res.status(400).json({
        error: 'Role is required',
        code: 'MISSING_ROLE'
      });
    }

    const result = await rbacService.hasRole(targetUserId, role);

    res.json({
      success: true,
      hasRole: result.hasRole,
      userRole: result.userRole,
      requiredRole: result.requiredRole,
      reason: result.reason
    });

  } catch (error) {
    console.error('Check role error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * POST /rbac/enforce
 * Enforce permission for resource-action combination
 */
router.post('/enforce', authenticateToken, async (req, res) => {
  try {
    const { resource, action, userId } = req.body;
    const targetUserId = userId || req.user.id;

    // Users can check their own permissions, admins can check any user's permissions
    if (req.user.id !== targetUserId && req.user.role !== 'Admin') {
      return res.status(403).json({
        error: 'Access denied',
        code: 'INSUFFICIENT_PERMISSION'
      });
    }

    if (!resource || !action) {
      return res.status(400).json({
        error: 'Resource and action are required',
        code: 'MISSING_RESOURCE_ACTION'
      });
    }

    const result = await rbacService.enforcePermission(targetUserId, resource, action);

    res.json({
      success: true,
      allowed: result.allowed,
      reason: result.reason,
      requiredPermission: result.requiredPermission,
      userRole: result.userRole
    });

  } catch (error) {
    console.error('Enforce permission error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

/**
 * POST /rbac/initialize
 * Initialize default roles (Admin only)
 */
router.post('/initialize', authenticateToken, requireRole('Admin'), async (req, res) => {
  try {
    const result = await rbacService.initializeDefaultRoles();

    if (!result.success) {
      return res.status(500).json({
        error: result.error,
        code: 'INITIALIZATION_FAILED'
      });
    }

    res.json({
      success: true,
      message: result.message
    });

  } catch (error) {
    console.error('Initialize roles error:', error);
    res.status(500).json({
      error: 'Internal server error',
      code: 'SERVER_ERROR'
    });
  }
});

module.exports = router;