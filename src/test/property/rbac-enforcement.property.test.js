const fc = require('fast-check');

// Mock RBAC Service for property testing
class MockRBACService {
  constructor() {
    this.users = new Map();
    this.roles = new Map();
    
    // Initialize test roles
    this.roles.set('Student', ['view_courses', 'enroll_courses', 'download_hall_ticket', 'access_study_materials']);
    this.roles.set('Admin', ['manage_users', 'view_users', 'manage_courses', 'view_courses', 'system_admin']);
    this.roles.set('SeatingManager', ['manage_seating', 'generate_seating_plans', 'export_seating_charts', 'manage_rooms']);
    this.roles.set('ClubCoordinator', ['submit_events', 'manage_club', 'view_event_status']);
  }

  createUser(userId, roleName, isActive = true) {
    this.users.set(userId, { roleName, isActive });
  }

  async hasPermission(userId, permission) {
    const user = this.users.get(userId);
    if (!user) {
      return { hasPermission: false, reason: 'User not found' };
    }
    
    if (!user.isActive) {
      return { hasPermission: false, reason: 'User account is inactive' };
    }
    
    const rolePermissions = this.roles.get(user.roleName) || [];
    const hasPermission = rolePermissions.includes(permission);
    
    return {
      hasPermission,
      userRole: user.roleName,
      userPermissions: rolePermissions,
      reason: hasPermission ? 'Permission granted' : 'Permission denied'
    };
  }

  async hasRole(userId, requiredRole) {
    const user = this.users.get(userId);
    if (!user) {
      return { hasRole: false, reason: 'User not found' };
    }
    
    if (!user.isActive) {
      return { hasRole: false, reason: 'User account is inactive' };
    }
    
    const hasRole = user.roleName === requiredRole;
    
    return {
      hasRole,
      userRole: user.roleName,
      requiredRole,
      reason: hasRole ? 'Role match' : 'Role mismatch'
    };
  }

  async hasAnyPermission(userId, permissions) {
    const user = this.users.get(userId);
    if (!user) {
      return { hasPermission: false, reason: 'User not found' };
    }
    
    if (!user.isActive) {
      return { hasPermission: false, reason: 'User account is inactive' };
    }
    
    const rolePermissions = this.roles.get(user.roleName) || [];
    const matchedPermissions = permissions.filter(p => rolePermissions.includes(p));
    const hasAnyPermission = matchedPermissions.length > 0;
    
    return {
      hasPermission: hasAnyPermission,
      userRole: user.roleName,
      userPermissions: rolePermissions,
      matchedPermissions,
      reason: hasAnyPermission ? 'Permission granted' : 'No matching permissions'
    };
  }

  async enforcePermission(userId, resource, action) {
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
    const user = this.users.get(userId);

    return {
      allowed: permissionCheck.hasPermission,
      reason: permissionCheck.reason,
      requiredPermission,
      userRole: user ? user.roleName : undefined
    };
  }
}

let rbacService;

/**
 * **Feature: academic-management-system, Property 2: RBAC enforcement consistency**
 * **Validates: Requirements 1.2**
 * 
 * Property: For any user-resource-action combination, access should be granted if and only if 
 * the user's role permissions allow that action on that resource
 */

describe('RBAC Enforcement Property Tests', () => {
  beforeAll(async () => {
    // Initialize mock RBAC service
    rbacService = new MockRBACService();
  });

  test('Property 2: RBAC enforcement consistency - Permission-based access control', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          roleName: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          requestedPermission: fc.constantFrom(
            'view_courses', 'manage_users', 'generate_seating_plans', 'submit_events',
            'system_admin', 'manage_seating', 'access_study_materials', 'view_event_status'
          ),
          email: fc.emailAddress()
        }),
        async (testData) => {
          // Create user with specific role
          const userId = `user_${Math.random().toString(36).substr(2, 9)}`;
          rbacService.createUser(userId, testData.roleName, true);
          
          // Check permission
          const permissionResult = await rbacService.hasPermission(userId, testData.requestedPermission);
          
          // Property: Permission should be granted if and only if user's role has that permission
          const rolePermissions = rbacService.roles.get(testData.roleName) || [];
          const roleHasPermission = rolePermissions.includes(testData.requestedPermission);
          
          expect(permissionResult.hasPermission).toBe(roleHasPermission);
          expect(permissionResult.userRole).toBe(testData.roleName);
          
          if (roleHasPermission) {
            expect(permissionResult.reason).toBe('Permission granted');
          } else {
            expect(permissionResult.reason).toBe('Permission denied');
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 2: RBAC enforcement consistency - Role-based access control', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          userRole: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          requiredRole: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          email: fc.emailAddress()
        }),
        async (testData) => {
          // Create user with specific role
          const userId = `user_${Math.random().toString(36).substr(2, 9)}`;
          rbacService.createUser(userId, testData.userRole, true);
          
          // Check role
          const roleResult = await rbacService.hasRole(userId, testData.requiredRole);
          
          // Property: Role check should succeed if and only if user has the exact required role
          const hasRequiredRole = testData.userRole === testData.requiredRole;
          
          expect(roleResult.hasRole).toBe(hasRequiredRole);
          expect(roleResult.userRole).toBe(testData.userRole);
          expect(roleResult.requiredRole).toBe(testData.requiredRole);
          
          if (hasRequiredRole) {
            expect(roleResult.reason).toBe('Role match');
          } else {
            expect(roleResult.reason).toBe('Role mismatch');
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 2: RBAC enforcement consistency - Multiple permission checks', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          roleName: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          requestedPermissions: fc.array(
            fc.constantFrom('view_courses', 'manage_users', 'generate_seating_plans', 'submit_events'),
            { minLength: 1, maxLength: 4 }
          ),
          email: fc.emailAddress()
        }),
        async (testData) => {
          // Create user with specific role
          const userId = `user_${Math.random().toString(36).substr(2, 9)}`;
          rbacService.createUser(userId, testData.roleName, true);
          
          // Check if user has any of the requested permissions
          const anyPermissionResult = await rbacService.hasAnyPermission(userId, testData.requestedPermissions);
          
          // Property: Should have permission if user's role has ANY of the requested permissions
          const rolePermissions = rbacService.roles.get(testData.roleName) || [];
          const hasAnyPermission = testData.requestedPermissions.some(permission => 
            rolePermissions.includes(permission)
          );
          
          expect(anyPermissionResult.hasPermission).toBe(hasAnyPermission);
          expect(anyPermissionResult.userRole).toBe(testData.roleName);
          
          if (hasAnyPermission) {
            expect(anyPermissionResult.matchedPermissions.length).toBeGreaterThan(0);
            expect(anyPermissionResult.reason).toBe('Permission granted');
            
            // All matched permissions should be in both user's permissions and requested permissions
            anyPermissionResult.matchedPermissions.forEach(permission => {
              expect(rolePermissions).toContain(permission);
              expect(testData.requestedPermissions).toContain(permission);
            });
          } else {
            expect(anyPermissionResult.matchedPermissions).toEqual([]);
            expect(anyPermissionResult.reason).toBe('No matching permissions');
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 2: RBAC enforcement consistency - Resource-action enforcement', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          roleName: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          resource: fc.constantFrom('users', 'courses', 'exams', 'seating', 'events'),
          action: fc.constantFrom('create', 'read', 'update', 'delete', 'generate', 'approve'),
          email: fc.emailAddress()
        }),
        async (testData) => {
          // Create user with specific role
          const userId = `user_${Math.random().toString(36).substr(2, 9)}`;
          rbacService.createUser(userId, testData.roleName, true);
          
          // Check resource-action enforcement
          const enforcementResult = await rbacService.enforcePermission(
            userId, 
            testData.resource, 
            testData.action
          );
          
          // Property: Enforcement should be consistent with permission mapping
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
          
          const requiredPermission = permissionMap[`${testData.resource}-${testData.action}`];
          
          if (requiredPermission) {
            const rolePermissions = rbacService.roles.get(testData.roleName) || [];
            const shouldHaveAccess = rolePermissions.includes(requiredPermission);
            
            expect(enforcementResult.allowed).toBe(shouldHaveAccess);
            expect(enforcementResult.requiredPermission).toBe(requiredPermission);
            expect(enforcementResult.userRole).toBe(testData.roleName);
            
            if (shouldHaveAccess) {
              expect(enforcementResult.reason).toBe('Permission granted');
            } else {
              expect(enforcementResult.reason).toBe('Permission denied');
            }
          } else {
            // Unknown resource-action combination should be denied
            expect(enforcementResult.allowed).toBe(false);
            expect(enforcementResult.reason).toBe('Unknown resource-action combination');
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 2: RBAC enforcement consistency - Inactive user access denial', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          roleName: fc.constantFrom('Student', 'Admin', 'SeatingManager', 'ClubCoordinator'),
          permission: fc.constantFrom('view_courses', 'manage_users', 'generate_seating_plans'),
          email: fc.emailAddress(),
          isActive: fc.boolean()
        }),
        async (testData) => {
          // Create user with specific role and active status
          const userId = `user_${Math.random().toString(36).substr(2, 9)}`;
          rbacService.createUser(userId, testData.roleName, testData.isActive);
          
          // Check permission
          const permissionResult = await rbacService.hasPermission(userId, testData.permission);
          
          if (!testData.isActive) {
            // Property: Inactive users should always be denied access
            expect(permissionResult.hasPermission).toBe(false);
            expect(permissionResult.reason).toBe('User account is inactive');
          } else {
            // Property: Active users should follow normal permission rules
            const rolePermissions = rbacService.roles.get(testData.roleName) || [];
            const roleHasPermission = rolePermissions.includes(testData.permission);
            expect(permissionResult.hasPermission).toBe(roleHasPermission);
            expect(permissionResult.userRole).toBe(testData.roleName);
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});