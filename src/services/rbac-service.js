const db = require('../database/connection');

/**
 * Role-Based Access Control (RBAC) Service
 * 
 * Manages roles, permissions, and access control enforcement across all system modules
 */

class RBACService {
  constructor() {
    // Define system permissions
    this.systemPermissions = {
      // User management
      'manage_users': 'Create, update, and delete user accounts',
      'view_users': 'View user information',
      
      // Course management
      'manage_courses': 'Create, update, and delete courses',
      'view_courses': 'View course information',
      'enroll_courses': 'Enroll in courses',
      
      // Exam management
      'manage_exams': 'Create, update, and delete exams',
      'view_exams': 'View exam information',
      'take_exams': 'Take exams',
      
      // Seating management
      'manage_seating': 'Create and manage seating plans',
      'generate_seating_plans': 'Generate seating arrangements',
      'export_seating_charts': 'Export seating charts',
      'manage_rooms': 'Manage examination rooms',
      
      // Hall ticket management
      'generate_hall_tickets': 'Generate hall tickets',
      'download_hall_ticket': 'Download own hall ticket',
      'verify_hall_tickets': 'Verify hall ticket authenticity',
      
      // Event management
      'submit_events': 'Submit event proposals',
      'approve_events': 'Approve or reject events',
      'manage_club': 'Manage club activities',
      'view_event_status': 'View event approval status',
      
      // Study materials
      'access_study_materials': 'Access study materials and mind maps',
      'manage_study_resources': 'Manage study resources',
      'view_progress': 'View study progress',
      
      // Calendar access
      'view_calendar': 'View academic calendar',
      'manage_calendar': 'Manage calendar events',
      
      // System administration
      'system_admin': 'Full system administration access',
      'view_reports': 'View system reports and analytics'
    };

    // Define default role permissions
    this.defaultRolePermissions = {
      'Student': [
        'view_courses', 'enroll_courses', 'view_exams', 'take_exams',
        'download_hall_ticket', 'access_study_materials', 'view_progress',
        'view_calendar'
      ],
      'Admin': [
        'manage_users', 'view_users', 'manage_courses', 'view_courses',
        'manage_exams', 'view_exams', 'approve_events', 'manage_calendar',
        'system_admin', 'view_reports', 'verify_hall_tickets'
      ],
      'SeatingManager': [
        'view_users', 'view_courses', 'view_exams', 'manage_seating',
        'generate_seating_plans', 'export_seating_charts', 'manage_rooms',
        'generate_hall_tickets', 'verify_hall_tickets', 'view_calendar'
      ],
      'ClubCoordinator': [
        'submit_events', 'manage_club', 'view_event_status', 'view_calendar',
        'view_courses'
      ]
    };
  }

  /**
   * Check if user has required permission
   * @param {string} userId - User ID
   * @param {string} permission - Required permission
   * @returns {Object} Permission check result
   */
  async hasPermission(userId, permission) {
    try {
      const userResult = await db.query(
        `SELECT u.id, u.is_active, r.name as role_name, r.permissions
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = $1`,
        [userId]
      );

      if (userResult.rows.length === 0) {
        return {
          hasPermission: false,
          reason: 'User not found'
        };
      }

      const user = userResult.rows[0];

      if (!user.is_active) {
        return {
          hasPermission: false,
          reason: 'User account is inactive'
        };
      }

      const userPermissions = JSON.parse(user.permissions || '[]');
      const hasPermission = userPermissions.includes(permission);

      return {
        hasPermission,
        userRole: user.role_name,
        userPermissions,
        reason: hasPermission ? 'Permission granted' : 'Permission denied'
      };

    } catch (error) {
      console.error('Permission check error:', error);
      return {
        hasPermission: false,
        reason: 'Permission check failed',
        error: error.message
      };
    }
  }

  /**
   * Check if user has any of the required permissions
   * @param {string} userId - User ID
   * @param {string[]} permissions - Array of required permissions
   * @returns {Object} Permission check result
   */
  async hasAnyPermission(userId, permissions) {
    try {
      const userResult = await db.query(
        `SELECT u.id, u.is_active, r.name as role_name, r.permissions
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = $1`,
        [userId]
      );

      if (userResult.rows.length === 0) {
        return {
          hasPermission: false,
          reason: 'User not found'
        };
      }

      const user = userResult.rows[0];

      if (!user.is_active) {
        return {
          hasPermission: false,
          reason: 'User account is inactive'
        };
      }

      const userPermissions = JSON.parse(user.permissions || '[]');
      const hasAnyPermission = permissions.some(permission => 
        userPermissions.includes(permission)
      );

      return {
        hasPermission: hasAnyPermission,
        userRole: user.role_name,
        userPermissions,
        matchedPermissions: permissions.filter(p => userPermissions.includes(p)),
        reason: hasAnyPermission ? 'Permission granted' : 'No matching permissions'
      };

    } catch (error) {
      console.error('Permission check error:', error);
      return {
        hasPermission: false,
        reason: 'Permission check failed',
        error: error.message
      };
    }
  }

  /**
   * Check if user has required role
   * @param {string} userId - User ID
   * @param {string} requiredRole - Required role name
   * @returns {Object} Role check result
   */
  async hasRole(userId, requiredRole) {
    try {
      const userResult = await db.query(
        `SELECT u.id, u.is_active, r.name as role_name
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = $1`,
        [userId]
      );

      if (userResult.rows.length === 0) {
        return {
          hasRole: false,
          reason: 'User not found'
        };
      }

      const user = userResult.rows[0];

      if (!user.is_active) {
        return {
          hasRole: false,
          reason: 'User account is inactive'
        };
      }

      const hasRole = user.role_name === requiredRole;

      return {
        hasRole,
        userRole: user.role_name,
        requiredRole,
        reason: hasRole ? 'Role match' : 'Role mismatch'
      };

    } catch (error) {
      console.error('Role check error:', error);
      return {
        hasRole: false,
        reason: 'Role check failed',
        error: error.message
      };
    }
  }

  /**
   * Get all permissions for a user
   * @param {string} userId - User ID
   * @returns {Object} User permissions
   */
  async getUserPermissions(userId) {
    try {
      const userResult = await db.query(
        `SELECT u.id, u.email, u.is_active, r.name as role_name, r.permissions
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = $1`,
        [userId]
      );

      if (userResult.rows.length === 0) {
        return {
          success: false,
          error: 'User not found'
        };
      }

      const user = userResult.rows[0];
      const permissions = JSON.parse(user.permissions || '[]');

      return {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          role: user.role_name,
          isActive: user.is_active,
          permissions
        }
      };

    } catch (error) {
      console.error('Get user permissions error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Create new role
   * @param {Object} roleData - Role information
   * @returns {Object} Created role or error
   */
  async createRole(roleData) {
    try {
      const { name, description, permissions } = roleData;

      // Validate permissions
      const invalidPermissions = permissions.filter(p => 
        !Object.keys(this.systemPermissions).includes(p)
      );

      if (invalidPermissions.length > 0) {
        return {
          success: false,
          error: `Invalid permissions: ${invalidPermissions.join(', ')}`
        };
      }

      const roleResult = await db.query(
        `INSERT INTO roles (name, description, permissions)
         VALUES ($1, $2, $3)
         RETURNING id, name, description, permissions, created_at`,
        [name, description, JSON.stringify(permissions)]
      );

      return {
        success: true,
        role: roleResult.rows[0]
      };

    } catch (error) {
      console.error('Create role error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Update role permissions
   * @param {string} roleId - Role ID
   * @param {string[]} permissions - New permissions array
   * @returns {Object} Update result
   */
  async updateRolePermissions(roleId, permissions) {
    try {
      // Validate permissions
      const invalidPermissions = permissions.filter(p => 
        !Object.keys(this.systemPermissions).includes(p)
      );

      if (invalidPermissions.length > 0) {
        return {
          success: false,
          error: `Invalid permissions: ${invalidPermissions.join(', ')}`
        };
      }

      await db.query(
        'UPDATE roles SET permissions = $1 WHERE id = $2',
        [JSON.stringify(permissions), roleId]
      );

      return {
        success: true,
        message: 'Role permissions updated successfully'
      };

    } catch (error) {
      console.error('Update role permissions error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Assign role to user
   * @param {string} userId - User ID
   * @param {string} roleId - Role ID
   * @returns {Object} Assignment result
   */
  async assignRole(userId, roleId) {
    try {
      await db.query(
        'UPDATE users SET role_id = $1 WHERE id = $2',
        [roleId, userId]
      );

      return {
        success: true,
        message: 'Role assigned successfully'
      };

    } catch (error) {
      console.error('Assign role error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get all roles
   * @returns {Object} All roles in the system
   */
  async getAllRoles() {
    try {
      const rolesResult = await db.query(
        'SELECT id, name, description, permissions, created_at FROM roles ORDER BY name'
      );

      const roles = rolesResult.rows.map(role => ({
        ...role,
        permissions: JSON.parse(role.permissions || '[]')
      }));

      return {
        success: true,
        roles
      };

    } catch (error) {
      console.error('Get all roles error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get all system permissions
   * @returns {Object} All available system permissions
   */
  getSystemPermissions() {
    return {
      success: true,
      permissions: this.systemPermissions
    };
  }

  /**
   * Initialize default roles if they don't exist
   * @returns {Object} Initialization result
   */
  async initializeDefaultRoles() {
    try {
      const existingRoles = await this.getAllRoles();
      
      if (!existingRoles.success) {
        throw new Error('Failed to check existing roles');
      }

      const existingRoleNames = existingRoles.roles.map(role => role.name);

      for (const [roleName, permissions] of Object.entries(this.defaultRolePermissions)) {
        if (!existingRoleNames.includes(roleName)) {
          const roleData = {
            name: roleName,
            description: `Default ${roleName} role`,
            permissions
          };

          const result = await this.createRole(roleData);
          if (!result.success) {
            console.error(`Failed to create default role ${roleName}:`, result.error);
          } else {
            console.log(`✓ Created default role: ${roleName}`);
          }
        }
      }

      return {
        success: true,
        message: 'Default roles initialized'
      };

    } catch (error) {
      console.error('Initialize default roles error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Enforce permission for API route
   * @param {string} userId - User ID
   * @param {string} resource - Resource being accessed
   * @param {string} action - Action being performed
   * @returns {Object} Enforcement result
   */
  async enforcePermission(userId, resource, action) {
    try {
      // Map resource-action to permission
      const permissionMap = {
        'users-create': 'manage_users',
        'users-read': 'view_users',
        'users-update': 'manage_users',
        'users-delete': 'manage_users',
        
        'courses-create': 'manage_courses',
        'courses-read': 'view_courses',
        'courses-update': 'manage_courses',
        'courses-delete': 'manage_courses',
        'courses-enroll': 'enroll_courses',
        
        'exams-create': 'manage_exams',
        'exams-read': 'view_exams',
        'exams-update': 'manage_exams',
        'exams-delete': 'manage_exams',
        
        'seating-create': 'manage_seating',
        'seating-read': 'manage_seating',
        'seating-generate': 'generate_seating_plans',
        'seating-export': 'export_seating_charts',
        
        'events-create': 'submit_events',
        'events-read': 'view_event_status',
        'events-approve': 'approve_events',
        'events-manage': 'manage_club'
      };

      const requiredPermission = permissionMap[`${resource}-${action}`];
      
      if (!requiredPermission) {
        return {
          allowed: false,
          reason: 'Unknown resource-action combination'
        };
      }

      const permissionCheck = await this.hasPermission(userId, requiredPermission);

      return {
        allowed: permissionCheck.hasPermission,
        reason: permissionCheck.reason,
        requiredPermission,
        userRole: permissionCheck.userRole
      };

    } catch (error) {
      console.error('Enforce permission error:', error);
      return {
        allowed: false,
        reason: 'Permission enforcement failed',
        error: error.message
      };
    }
  }
}

module.exports = RBACService;